import { getFunctions, httpsCallable } from 'firebase/functions';
import { app } from './firebaseConfig';

// Mirrors the response of getClassroomProgress in backend/functions/src/classroomProgress.ts.
// Dates arrive as ISO strings because callable responses are JSON.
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

export interface OverallProgress {
  completedSteps: number;
  totalSteps: number;
  percent: number;
}

// Totals across modules, like the profile page's overall progress bar.
export function getOverallProgress(modules: ModuleProgressSummary[]): OverallProgress {
  const completedSteps = modules.reduce((sum, module) => sum + module.completedSteps, 0);
  const totalSteps = modules.reduce((sum, module) => sum + module.totalSteps, 0);
  const percent = totalSteps > 0 ? Math.round((completedSteps / totalSteps) * 100) : 0;
  return { completedSteps, totalSteps, percent };
}

export async function getClassroomProgress(classroomId: string): Promise<ClassroomProgressResponse> {
  if (!app) throw new Error('Classroom progress is unavailable. Please try again later.');
  const load = httpsCallable<{ classroomId: string }, ClassroomProgressResponse>(
    getFunctions(app),
    'getClassroomProgress',
  );
  try {
    const result = await load({ classroomId });
    return result.data;
  } catch (error) {
    const code = (error as { code?: string } | null)?.code;
    // HttpsErrors thrown on purpose carry a user-facing message; anything else
    // (including a function that isn't deployed yet) gets a generic one.
    if (code === 'functions/permission-denied' || code === 'functions/unauthenticated'
      || code === 'functions/invalid-argument') {
      throw new Error((error as Error).message);
    }
    throw new Error('Unable to load student progress. Please try again.');
  }
}
