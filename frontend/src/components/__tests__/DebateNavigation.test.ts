/** @jest-environment jsdom */
import React from 'react';
import { Timestamp } from 'firebase/firestore';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { getModuleById, getStepsByModuleId, getUserProgress, markStepCompleted } from '@/lib/firebase/db-operations';
import { getLatestDebateSession, sendDebateMessage } from '@/lib/firebase/debate';
import type { DebateStep, Module, UserProgress } from '@/lib/firebase/types';
import ModuleContentMUI from '../ModuleContentMUI';

jest.mock('@/lib/firebase/db-operations', () => ({
  getModuleById: jest.fn(), getStepsByModuleId: jest.fn(), getUserProgress: jest.fn(),
  markStepCompleted: jest.fn(), startUserProgress: jest.fn(),
}));
jest.mock('@/lib/firebase/debate', () => ({
  getLatestDebateSession: jest.fn(), sendDebateMessage: jest.fn(),
}));

const date = new Date();
const debate: DebateStep = {
  id: 'debate', moduleId: 'module', type: 'debate', title: 'Discuss',
  modulePrompt: 'Context', startQuestion: 'Why?', maxStudentTurns: 8,
  createdBy: 'owner', createdAt: date, updatedAt: date, order: 0, isOptional: false,
};
const progress: UserProgress = {
  completedStepIds: [], quizScores: {}, pollVotes: {}, startedAt: date,
  lastViewedAt: Timestamp.fromDate(date), completedAt: null,
};

beforeEach(() => {
  jest.mocked(getModuleById).mockResolvedValue({ title: 'Module' } as Module);
  jest.mocked(getUserProgress).mockResolvedValue(progress);
  jest.mocked(getLatestDebateSession).mockResolvedValue(null);
});
afterEach(() => { cleanup(); jest.resetAllMocks(); });

function renderModule(first: DebateStep) {
  jest.mocked(getStepsByModuleId).mockResolvedValue([
    first, { ...debate, id: 'second', order: 1, title: 'Second debate' },
  ]);
  render(React.createElement(ModuleContentMUI, { moduleId: 'module', userId: 'student', index: 0 }));
}

test.each([
  { name: 'optional', optional: true, completed: [] },
  { name: 'completed', optional: false, completed: ['debate'] },
])('lets the student advance from an $name debate and gates the next required debate', async ({ optional, completed }) => {
  jest.mocked(getUserProgress).mockResolvedValue({ ...progress, completedStepIds: completed });
  renderModule({ ...debate, isOptional: optional });
  fireEvent.click(await screen.findByRole('button', { name: 'Continue Module' }));

  const next = await screen.findByRole<HTMLButtonElement>('button', { name: 'Next' });
  expect(next.disabled).toBe(false);
  fireEvent.click(next);
  await screen.findByRole('heading', { name: 'Second debate' });
  expect(markStepCompleted).toHaveBeenCalledWith('student', 'module', 'debate');
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Finish' }).disabled).toBe(true);
});

test('keeps Next disabled until the required debate reaches three student turns', async () => {
  jest.mocked(getLatestDebateSession).mockResolvedValue({
    id: 'session', status: 'active', studentTurnCount: 2,
    messages: [
      { role: 'assistant', content: 'Why?' },
      { role: 'user', content: 'First argument' },
      { role: 'assistant', content: 'Consider fairness.' },
      { role: 'user', content: 'Second argument' },
      { role: 'assistant', content: 'Consider the outcome.' },
    ],
  });
  jest.mocked(sendDebateMessage).mockResolvedValue({
    sessionId: 'session', reply: 'Would another case change your answer?', studentTurnCount: 3, isComplete: false,
  });
  renderModule(debate);
  fireEvent.click(await screen.findByRole('button', { name: 'Continue Module' }));

  await screen.findByText('Turn 2 of 8');
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Next' }).disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Third argument' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  await waitFor(() => expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Next' }).disabled).toBe(false));
});
