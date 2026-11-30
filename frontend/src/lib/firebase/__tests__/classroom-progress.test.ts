jest.mock("../firebaseConfig", () => ({ app: {} }));

const callable = jest.fn();
jest.mock("firebase/functions", () => ({
  getFunctions: jest.fn(() => "FUNCTIONS"),
  httpsCallable: jest.fn(() => callable),
}));

import { httpsCallable } from "firebase/functions";
import { getClassroomProgress, getOverallProgress } from "../classroomProgress";

const moduleProgress = (completedSteps: number, totalSteps: number) => ({
  moduleId: `m${completedSteps}-${totalSteps}`,
  title: "Module",
  completedSteps,
  totalSteps,
  completedAt: null,
  lastViewedAt: null,
});

describe("classroom progress", () => {
  beforeEach(() => jest.clearAllMocks());

  it("totals steps across modules and rounds the percent", () => {
    expect(getOverallProgress([moduleProgress(2, 4), moduleProgress(0, 2), moduleProgress(0, 0)])).toEqual({
      completedSteps: 2, totalSteps: 6, percent: 33,
    });
    expect(getOverallProgress([])).toEqual({ completedSteps: 0, totalSteps: 0, percent: 0 });
  });

  it("calls the getClassroomProgress callable with the classroom ID", async () => {
    callable.mockResolvedValueOnce({ data: { classroomId: "c1", students: [] } });
    await expect(getClassroomProgress("c1")).resolves.toEqual({ classroomId: "c1", students: [] });
    expect(httpsCallable).toHaveBeenCalledWith("FUNCTIONS", "getClassroomProgress");
    expect(callable).toHaveBeenCalledWith({ classroomId: "c1" });
  });

  it("keeps intentional messages and hides internal errors", async () => {
    callable.mockRejectedValueOnce({ code: "functions/permission-denied", message: "You don't have access to this classroom." });
    await expect(getClassroomProgress("c1")).rejects.toThrow("You don't have access to this classroom.");

    callable.mockRejectedValueOnce({ code: "functions/not-found", message: "NOT_FOUND" });
    await expect(getClassroomProgress("c1")).rejects.toThrow("Unable to load student progress. Please try again.");
  });
});
