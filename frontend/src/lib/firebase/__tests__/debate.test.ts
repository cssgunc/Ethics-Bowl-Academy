import { getLatestDebateSession, sendDebateMessage } from '../debate';
import { collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';

jest.mock('../firebaseConfig', () => ({ app: {}, db: {} }));
jest.mock('firebase/firestore', () => ({
  collection: jest.fn(), getDocs: jest.fn(), limit: jest.fn(),
  orderBy: jest.fn(), query: jest.fn(), where: jest.fn(),
}));
jest.mock('firebase/functions', () => ({ getFunctions: jest.fn(), httpsCallable: jest.fn() }));
const call = jest.fn();
beforeEach(() => { jest.clearAllMocks(); (httpsCallable as jest.Mock).mockReturnValue(call); });
const request = { moduleId: 'm', stepId: 's', message: 'An argument' };
test.each(['', '   ', 'x'.repeat(2001)])('rejects invalid messages before calling Firebase', async message => {
  await expect(sendDebateMessage({ ...request, message })).rejects.toThrow();
  expect(httpsCallable).not.toHaveBeenCalled();
});
test('calls the debate service with session identity and returns the complete response', async () => {
  const response = { sessionId: 'session', reply: 'Consider fairness.', studentTurnCount: 2, isComplete: false };
  call.mockResolvedValue({ data: response });
  expect(await sendDebateMessage({ ...request, sessionId: 'session' })).toEqual(response);
  expect(httpsCallable).toHaveBeenCalledWith(undefined, 'debateTurn');
  expect(call).toHaveBeenCalledWith({ ...request, sessionId: 'session' });
});
test('propagates service failures for retry', async () => {
  call.mockRejectedValue(new Error('offline'));
  await expect(sendDebateMessage(request)).rejects.toThrow('offline');
});

test('loads at most one session for this user, module, and step, most recent first', async () => {
  const data = { messages: [], studentTurnCount: 0, status: 'active' };
  jest.mocked(getDocs).mockResolvedValue({ docs: [{ id: 'latest', data: () => data }] } as never);

  await expect(getLatestDebateSession('student', 'm', 's')).resolves.toEqual({ ...data, id: 'latest' });
  expect(collection).toHaveBeenCalledWith({}, 'users', 'student', 'debateSessions');
  expect(where).toHaveBeenNthCalledWith(1, 'moduleId', '==', 'm');
  expect(where).toHaveBeenNthCalledWith(2, 'stepId', '==', 's');
  expect(orderBy).toHaveBeenCalledWith('updatedAt', 'desc');
  expect(limit).toHaveBeenCalledWith(1);
  expect(getDocs).toHaveBeenCalledWith(jest.mocked(query).mock.results[0].value);
});
