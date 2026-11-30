/** @jest-environment jsdom */
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup, act, within } from '@testing-library/react';
import DebateStepView from '../DebateStepView';
import { getLatestDebateSession, sendDebateMessage } from '@/lib/firebase/debate';
import { DebateStep } from '@/lib/firebase/types';

jest.mock('@/lib/firebase/debate', () => ({
  getLatestDebateSession: jest.fn(),
  sendDebateMessage: jest.fn(),
}));
const step: DebateStep = { id: 'd', moduleId: 'm', type: 'debate', title: 'Discuss', modulePrompt: 'Context', startQuestion: 'Why?', maxStudentTurns: 8, order: 0, isOptional: false, createdBy: 'admin', createdAt: new Date(), updatedAt: new Date() };
const send = jest.mocked(sendDebateMessage);
const restore = jest.mocked(getLatestDebateSession);
beforeEach(() => {
  restore.mockResolvedValue(null);
  window.localStorage.clear();
});
afterEach(() => { cleanup(); jest.resetAllMocks(); jest.restoreAllMocks(); });

async function openDebate(onReadyChange = jest.fn()) {
  const opened = render(React.createElement(DebateStepView, { step, userId: 'student', onReadyChange }));
  await waitFor(() => expect(screen.queryByText('Loading debate conversation…')).toBeNull());
  return opened;
}

async function submit(text = 'My argument') {
  fireEvent.change(screen.getByLabelText('Your message'), { target: { value: text } });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Send' })); });
}

test('rejects blank messages, sends sequential session turns, and unlocks after three', async () => {
  const ready = jest.fn();
  await openDebate(ready);
  expect((screen.getByRole('button', { name: 'Send' }) as HTMLButtonElement).disabled).toBe(true);
  for (let count = 1; count <= 3; count++) {
    send.mockResolvedValueOnce({ sessionId: 'session', reply: '<b>Think again</b>', studentTurnCount: count, isComplete: false });
    await submit();
    await screen.findByText(`Turn ${count} of 8`);
  }
  expect(send.mock.calls[1][0]).toMatchObject({ moduleId: 'm', stepId: 'd', sessionId: 'session' });
  expect(send.mock.calls[0][0]).not.toHaveProperty('sessionId');
  expect(screen.getAllByText('<b>Think again</b>')).toHaveLength(3);
  expect(ready).toHaveBeenLastCalledWith(true);
});

test('disables send during requests and retries failed messages without duplicating history', async () => {
  send.mockRejectedValueOnce(new Error('offline'));
  await openDebate();
  await submit();
  await screen.findByRole('alert');
  expect(within(screen.getByRole('log')).getAllByText('My argument')).toHaveLength(1);
  send.mockResolvedValueOnce({ sessionId: 'session', reply: 'Consider fairness', studentTurnCount: 1, isComplete: false });
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect((screen.getByRole('button', { name: 'Send' }) as HTMLButtonElement).disabled).toBe(true);
  await screen.findByText('Turn 1 of 8');
  expect(within(screen.getByRole('log')).getAllByText('My argument')).toHaveLength(1);
});

test('requires confirmation to clear a session and relocks navigation', async () => {
  const ready = jest.fn();
  send.mockResolvedValue({ sessionId: 'old', reply: 'Done', studentTurnCount: 8, isComplete: true });
  await openDebate(ready);
  await submit();
  await screen.findByText('This debate is complete.');
  const confirm = jest.spyOn(window, 'confirm').mockReturnValue(false);
  fireEvent.click(screen.getByRole('button', { name: 'Start over' }));
  expect(screen.queryByText('Done')).not.toBeNull();
  confirm.mockReturnValue(true);
  fireEvent.click(screen.getByRole('button', { name: 'Start over' }));
  await waitFor(() => expect(ready).toHaveBeenLastCalledWith(false));
  expect(screen.queryByText('Done')).toBeNull();
});

test('restores the saved opening and transcript and continues with the same session', async () => {
  restore.mockResolvedValue({
    id: 'previous',
    status: 'active',
    studentTurnCount: 2,
    messages: [
      { role: 'assistant', content: 'Original opening question?' },
      { role: 'user', content: 'My reasoning' },
      { role: 'assistant', content: 'Consider a counterexample.' },
      { role: 'user', content: 'My second argument' },
      { role: 'assistant', content: 'Who bears the cost?' },
    ],
  });
  const ready = jest.fn();
  await openDebate(ready);

  expect(restore).toHaveBeenCalledWith('student', 'm', 'd');
  expect(screen.getAllByText('Original opening question?')).toHaveLength(1);
  expect(screen.getByText('Consider a counterexample.')).toBeTruthy();
  expect(screen.getByText('Turn 2 of 8')).toBeTruthy();
  expect(ready).toHaveBeenLastCalledWith(false);

  send.mockResolvedValueOnce({ sessionId: 'previous', reply: 'What else?', studentTurnCount: 3, isComplete: false });
  await submit();
  expect(send).toHaveBeenCalledWith({ moduleId: 'm', stepId: 'd', sessionId: 'previous', message: 'My argument' });
  expect(ready).toHaveBeenLastCalledWith(true);
});

test('a confirmed restart stays cleared after reopening before the next send', async () => {
  restore.mockResolvedValue({
    id: 'previous',
    status: 'complete',
    studentTurnCount: 8,
    messages: [{ role: 'assistant', content: 'Previous opening' }],
  });
  const opened = await openDebate();
  expect(screen.getByText('This debate is complete.')).toBeTruthy();
  jest.spyOn(window, 'confirm').mockReturnValue(true);
  fireEvent.click(screen.getByRole('button', { name: 'Start over' }));
  opened.unmount();

  await openDebate();
  expect(screen.queryByText('Previous opening')).toBeNull();
  expect(screen.getByText('Turn 0 of 8')).toBeTruthy();
  send.mockResolvedValueOnce({ sessionId: 'new', reply: 'A new reply', studentTurnCount: 1, isComplete: false });
  await submit();
  expect(send).toHaveBeenCalledWith({ moduleId: 'm', stepId: 'd', message: 'My argument' });
});

test('retries a session lookup before allowing a new message', async () => {
  restore.mockRejectedValueOnce(new Error('offline'));
  await openDebate();
  const sendButton = screen.getByRole<HTMLButtonElement>('button', { name: 'Send' });
  expect(sendButton.disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  expect(screen.getByLabelText<HTMLTextAreaElement>('Your message').disabled).toBe(false);
  expect(restore).toHaveBeenCalledTimes(2);
});
