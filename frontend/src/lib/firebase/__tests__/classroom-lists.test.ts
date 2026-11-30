jest.mock("../firebaseConfig", () => ({
  db: {},
  auth: { currentUser: { uid: "user-1" } },
}));

jest.mock("firebase/firestore", () => ({
  doc: jest.fn((_db, ...parts) => parts.join("/")),
  collection: jest.fn((_db, ...parts) => parts.join("/")),
  where: jest.fn((field, op, value) => ({ field, op, value })),
  query: jest.fn((path, ...constraints) => ({ path, constraints })),
  getDocsFromServer: jest.fn(),
  getDocFromServer: jest.fn(),
}));

import { getDocFromServer, getDocsFromServer, query, where } from "firebase/firestore";
import { getClassroomMembers, getEnrolledClassrooms } from "../db-operations";

const docs: Record<string, any> = {};
const collections: Record<string, Array<{ id: string; data: any }>> = {};

const snapshotOf = (entries: Array<{ id: string; data: any }>) => ({
  docs: entries.map((entry) => ({ id: entry.id, data: () => entry.data })),
});

const timestamp = (millis: number) => ({ toMillis: () => millis, toDate: () => new Date(millis) });

describe("classroom list helpers", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Object.keys(docs).forEach((key) => delete docs[key]);
    Object.keys(collections).forEach((key) => delete collections[key]);
    (getDocsFromServer as jest.Mock).mockImplementation(async (ref: any) => {
      const path = typeof ref === "string" ? ref : ref.path;
      return snapshotOf(collections[path] ?? []);
    });
    (getDocFromServer as jest.Mock).mockImplementation(async (ref: string) => ({
      id: ref.split("/").pop(),
      exists: () => Boolean(docs[ref]),
      data: () => docs[ref],
    }));
  });

  describe("getClassroomMembers", () => {
    it("lists members sorted by display name", async () => {
      collections["classrooms/class-1/members"] = [
        { id: "s2", data: { userId: "s2", role: "student", displayName: "Zoe", email: "z@example.com", joinedAt: timestamp(2) } },
        { id: "s1", data: { userId: "s1", role: "student", displayName: "Ana", email: "a@example.com", joinedAt: timestamp(1) } },
        { id: "s3", data: { userId: "s3", role: "student", displayName: "", email: "m@example.com", joinedAt: timestamp(3) } },
      ];

      const members = await getClassroomMembers("user-1", "class-1");

      expect(members.map((member) => member.userId)).toEqual(["s1", "s3", "s2"]);
      expect(members[0]).toMatchObject({ displayName: "Ana", email: "a@example.com" });
    });

    it("returns an empty roster for a classroom nobody has joined", async () => {
      await expect(getClassroomMembers("user-1", "class-1")).resolves.toEqual([]);
    });

    it("refuses to act for a different signed-in user", async () => {
      await expect(getClassroomMembers("someone-else", "class-1")).rejects.toThrow(
        "Please sign in again to manage your classrooms.",
      );
      expect(getDocsFromServer).not.toHaveBeenCalled();
    });

    it("maps permission errors to a friendly message", async () => {
      (getDocsFromServer as jest.Mock).mockRejectedValueOnce({ code: "permission-denied" });
      await expect(getClassroomMembers("user-1", "class-1")).rejects.toThrow(
        "Your session may have expired. Please sign in again.",
      );
    });
  });

  describe("getEnrolledClassrooms", () => {
    it("queries only student memberships and adds the teacher's name from the classroom", async () => {
      collections["users/user-1/classrooms"] = [
        { id: "class-b", data: { classroomId: "class-b", classroomName: "Old name", role: "student", teacherId: "t2", joinedAt: timestamp(5) } },
        { id: "class-a", data: { classroomId: "class-a", classroomName: "Applied Ethics", role: "student", teacherId: "t1", joinedAt: timestamp(4) } },
      ];
      docs["classrooms/class-a"] = { name: "Applied Ethics", teacherId: "t1", teacherDisplayName: "Ms. Rivera" };
      docs["classrooms/class-b"] = { name: "Bioethics", teacherId: "t2", teacherDisplayName: "Mr. Chen" };

      const classrooms = await getEnrolledClassrooms("user-1");

      expect(where).toHaveBeenCalledWith("role", "==", "student");
      expect(query).toHaveBeenCalledWith("users/user-1/classrooms", { field: "role", op: "==", value: "student" });
      expect(classrooms).toEqual([
        { classroomId: "class-a", classroomName: "Applied Ethics", teacherDisplayName: "Ms. Rivera", joinedAt: expect.anything() },
        { classroomId: "class-b", classroomName: "Bioethics", teacherDisplayName: "Mr. Chen", joinedAt: expect.anything() },
      ]);
    });

    it("falls back to the index name when the classroom document is missing", async () => {
      collections["users/user-1/classrooms"] = [
        { id: "gone", data: { classroomId: "gone", classroomName: "Archived class", role: "student", teacherId: "t1", joinedAt: timestamp(1) } },
      ];

      await expect(getEnrolledClassrooms("user-1")).resolves.toEqual([
        { classroomId: "gone", classroomName: "Archived class", teacherDisplayName: "", joinedAt: expect.anything() },
      ]);
    });

    it("maps connectivity failures to a friendly message", async () => {
      (getDocsFromServer as jest.Mock).mockRejectedValueOnce({ code: "unavailable" });
      await expect(getEnrolledClassrooms("user-1")).rejects.toThrow(
        "Unable to connect. Check your connection and try again.",
      );
    });
  });
});
