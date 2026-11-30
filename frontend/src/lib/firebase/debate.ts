import { collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { app, db } from './firebaseConfig';

export interface DebateMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface DebateSession {
  id: string;
  messages: DebateMessage[];
  studentTurnCount: number;
  status: 'active' | 'complete';
}

export interface DebateMessageRequest {
  moduleId: string;
  stepId: string;
  sessionId?: string;
  message: string;
}

export interface DebateMessageResponse {
  sessionId: string;
  reply: string;
  studentTurnCount: number;
  isComplete: boolean;
}

export async function getLatestDebateSession(userId: string, moduleId: string, stepId: string): Promise<DebateSession | null> {
  if (!db) throw new Error('Debate service is unavailable. Please try again later.');

  const sessions = collection(db, 'users', userId, 'debateSessions');
  const latest = query(
    sessions,
    where('moduleId', '==', moduleId),
    where('stepId', '==', stepId),
    orderBy('updatedAt', 'desc'),
    limit(1),
  );
  const [session] = (await getDocs(latest)).docs;
  return session ? { ...session.data(), id: session.id } as DebateSession : null;
}

export async function sendDebateMessage(request: DebateMessageRequest): Promise<DebateMessageResponse> {
  if (!request.message.trim()) throw new Error('Enter a message.');
  if (request.message.length > 2000) throw new Error('Messages must be 2,000 characters or fewer.');
  if (!app) throw new Error('Debate service is unavailable. Please try again later.');
  const send = httpsCallable<DebateMessageRequest, DebateMessageResponse>(getFunctions(app), 'debateTurn');
  const result = await send({ ...request, message: request.message.trim() });
  return result.data;
}
