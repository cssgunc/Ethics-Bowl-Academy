import * as admin from "firebase-admin";
import {logger} from "firebase-functions";
import {HttpsError, onCall} from "firebase-functions/v2/https";

// Matches Object.values(STEP_COLLECTIONS) in the frontend's
// lib/firebase/types.ts, which getStepsByModuleId and the module page use to
// count steps.
export const STEP_COLLECTIONS = [
  "videos",
  "quizzes",
  "flashcards",
  "freeResponses",
  "sorting",
  "polls",
  "additionalResources",
  "debates",
] as const;

const MAX_ID_CHARS = 200;

export interface ModuleSummary {
  moduleId: string;
  title: string;
  stepIds: Set<string>;
}

export interface ModuleProgressSummary {
  moduleId: string;
  title: string;
  completedSteps: number;
  totalSteps: number;
  completedAt: string | null;
  lastViewedAt: string | null;
}

export interface StudentProgressSummary {
  userId: string;
  displayName: string;
  email: string;
  modules: ModuleProgressSummary[];
}

export interface ClassroomProgressResponse {
  classroomId: string;
  students: StudentProgressSummary[];
}

/**
 * Validates the callable payload. Unknown fields are ignored.
 * @param {unknown} data Raw request.data.
 * @return {string} The classroom ID.
 */
export function validateProgressRequest(data: unknown): string {
  const id = ((data ?? {}) as Record<string, unknown>).classroomId;
  if (typeof id !== "string" || id.length === 0 ||
    id.length > MAX_ID_CHARS || id.includes("/")) {
    throw new HttpsError("invalid-argument", "Invalid classroom.");
  }
  return id;
}

/**
 * Only the classroom's teacher may see its progress. A missing classroom
 * gets the same error so callers can't probe which IDs exist.
 * @param {admin.firestore.DocumentData | undefined} classroom Classroom data.
 * @param {string} uid Caller UID.
 */
export function assertClassroomOwner(
  classroom: admin.firestore.DocumentData | undefined,
  uid: string,
): void {
  if (!classroom || classroom.teacherId !== uid) {
    throw new HttpsError("permission-denied",
      "You don't have access to this classroom.");
  }
}

/**
 * Converts a stored Timestamp or Date to an ISO string for the response.
 * @param {unknown} value Stored value.
 * @return {string | null} ISO string, or null when absent or invalid.
 */
export function toIso(value: unknown): string | null {
  if (value instanceof admin.firestore.Timestamp) {
    return value.toDate().toISOString();
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }
  return null;
}

/**
 * Summarizes one student's progress across the given modules. Only step
 * counts and dates are returned: never quiz scores, votes or transcripts.
 * Completed IDs for deleted steps are ignored, so progress can't exceed 100%.
 * @param {ModuleSummary[]} modules Modules the student can access.
 * @param {Map<string, admin.firestore.DocumentData>} progress Progress docs
 *   keyed by module ID.
 * @return {ModuleProgressSummary[]} One entry per module, in module order.
 */
export function summarizeModules(
  modules: ModuleSummary[],
  progress: Map<string, admin.firestore.DocumentData>,
): ModuleProgressSummary[] {
  return modules.map((module) => {
    const data = progress.get(module.moduleId);
    const stored: unknown = data?.completedStepIds;
    const completedIds: unknown[] = Array.isArray(stored) ? stored : [];
    const completedSteps = new Set(completedIds.filter((id): id is string =>
      typeof id === "string" && module.stepIds.has(id))).size;
    return {
      moduleId: module.moduleId,
      title: module.title,
      completedSteps,
      totalSteps: module.stepIds.size,
      completedAt: toIso(data?.completedAt),
      lastViewedAt: toIso(data?.lastViewedAt),
    };
  });
}

/**
 * Loads public modules in display order with their current step IDs.
 * @param {admin.firestore.Firestore} db Firestore instance.
 * @return {Promise<ModuleSummary[]>} Public modules.
 */
async function loadPublicModules(
  db: admin.firestore.Firestore,
): Promise<ModuleSummary[]> {
  const snapshot = await db.collection("modules")
    .where("isPublic", "==", true).get();
  const docs = [...snapshot.docs].sort((a, b) =>
    (Number(a.get("order")) || 0) - (Number(b.get("order")) || 0) ||
    a.id.localeCompare(b.id));
  return Promise.all(docs.map(async (moduleDoc) => {
    const stepSnapshots = await Promise.all(STEP_COLLECTIONS.map((name) =>
      moduleDoc.ref.collection(name).select().get()));
    const stepIds = new Set(
      stepSnapshots.flatMap((steps) => steps.docs.map((step) => step.id)));
    const title = moduleDoc.get("title");
    return {
      moduleId: moduleDoc.id,
      title: typeof title === "string" ? title : "Untitled module",
      stepIds,
    };
  }));
}

export const getClassroomProgress = onCall(
  {timeoutSeconds: 60},
  async (request): Promise<ClassroomProgressResponse> => {
    const uid = request.auth?.uid;
    if (!uid) {
      throw new HttpsError("unauthenticated",
        "Please sign in to view classroom progress.");
    }
    const classroomId = validateProgressRequest(request.data);
    const db = admin.firestore();
    const started = Date.now();

    try {
      const classroomRef = db.collection("classrooms").doc(classroomId);
      assertClassroomOwner((await classroomRef.get()).data(), uid);

      const [membersSnapshot, modules] = await Promise.all([
        classroomRef.collection("members").get(),
        loadPublicModules(db),
      ]);
      const members = membersSnapshot.docs
        .filter((member) => member.get("status") === "active");

      const students = await Promise.all(members.map(async (member) => {
        const progressRefs = modules.map((module) => db.collection("users")
          .doc(member.id).collection("progress").doc(module.moduleId));
        const progressDocs = progressRefs.length > 0 ?
          await db.getAll(...progressRefs) : [];
        const progress = new Map<string, admin.firestore.DocumentData>();
        for (const progressDoc of progressDocs) {
          const data = progressDoc.data();
          if (data) progress.set(progressDoc.id, data);
        }
        const displayName = member.get("displayName");
        const email = member.get("email");
        return {
          userId: member.id,
          displayName: typeof displayName === "string" ? displayName : "",
          email: typeof email === "string" ? email : "",
          modules: summarizeModules(modules, progress),
        };
      }));
      students.sort((a, b) =>
        (a.displayName || a.email).localeCompare(b.displayName || b.email) ||
        a.userId.localeCompare(b.userId));

      logger.info("getClassroomProgress", {
        uid, classroomId, students: students.length,
        modules: modules.length, latencyMs: Date.now() - started,
      });
      return {classroomId, students};
    } catch (err) {
      const log = err instanceof HttpsError ? logger.warn : logger.error;
      log("getClassroomProgress failed", {
        uid, classroomId,
        code: err instanceof HttpsError ? err.code :
          (err as {code?: unknown})?.code,
        latencyMs: Date.now() - started,
      });
      if (err instanceof HttpsError) throw err;
      throw new HttpsError("internal",
        "Unable to load classroom progress. Please try again.");
    }
  },
);
