'use client';

import { useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, CircularProgress, TextField, Typography } from '@mui/material';
import { DebateStep } from '@/lib/firebase/types';
import { type DebateMessage, getLatestDebateSession, sendDebateMessage } from '@/lib/firebase/debate';

interface Props {
  step: DebateStep;
  userId: string;
  onReadyChange: (ready: boolean) => void;
}

interface Conversation {
  sessionId: string;
  openingQuestion: string;
  messages: DebateMessage[];
  turnCount: number;
  complete: boolean;
}

export default function DebateStepView({ step, userId, onReadyChange }: Props) {
  const [conversation, setConversation] = useState<Conversation>();
  const [input, setInput] = useState('');
  const [pendingMessage, setPendingMessage] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [restoreState, setRestoreState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [restoreAttempt, setRestoreAttempt] = useState(0);
  const busy = useRef(false);
  const mounted = useRef(true);
  const turnCount = conversation?.turnCount ?? 0;
  const complete = conversation?.complete || turnCount >= step.maxStudentTurns;
  const storageKey = `debate-restart:${JSON.stringify([userId, step.moduleId, step.id])}`;

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setRestoreState('loading');

    async function restoreConversation() {
      try {
        const session = await getLatestDebateSession(userId, step.moduleId, step.id);
        if (cancelled) return;

        let restartedSessionId: string | null = null;
        try {
          restartedSessionId = window.localStorage.getItem(storageKey);
        } catch {
          // Storage can be disabled by browser settings.
        }
        if (session && session.id !== restartedSessionId) {
          const [opening, ...messages] = session.messages;
          setConversation({
            sessionId: session.id,
            openingQuestion: opening?.role === 'assistant' ? opening.content : step.startQuestion,
            messages: opening?.role === 'assistant' ? messages : session.messages,
            turnCount: session.studentTurnCount,
            complete: session.status === 'complete',
          });
        }
        setRestoreState('ready');
      } catch {
        if (!cancelled) setRestoreState('failed');
      }
    }

    void restoreConversation();
    return () => { cancelled = true; };
  }, [userId, step.moduleId, step.id, step.startQuestion, storageKey, restoreAttempt]);

  useEffect(() => {
    onReadyChange(turnCount >= 3 || !!complete);
  }, [turnCount, complete, onReadyChange]);

  const send = async (value: string) => {
    if (busy.current || complete || restoreState !== 'ready') return;
    const message = value.trim();
    if (!message || value.length > 2000) {
      setError('Enter a message of 1–2,000 characters.');
      return;
    }
    busy.current = true;
    setLoading(true);
    setError('');
    setPendingMessage(message);
    try {
      const result = await sendDebateMessage({
        moduleId: step.moduleId,
        stepId: step.id,
        ...(conversation ? { sessionId: conversation.sessionId } : {}),
        message,
      });
      if (!mounted.current) return;
      setConversation(previous => ({
        sessionId: result.sessionId,
        openingQuestion: previous?.openingQuestion ?? step.startQuestion,
        messages: [
          ...(previous?.messages ?? []),
          { role: 'user', content: message },
          { role: 'assistant', content: result.reply },
        ],
        turnCount: result.studentTurnCount,
        complete: result.isComplete,
      }));
      setPendingMessage(undefined);
      setInput('');
    } catch {
      if (mounted.current) setError('Unable to get an AI response. Please retry your message.');
    } finally {
      busy.current = false;
      if (mounted.current) setLoading(false);
    }
  };

  const startOver = () => {
    if (!window.confirm('Start over with a new debate conversation?')) return;
    if (conversation) {
      try {
        window.localStorage.setItem(storageKey, conversation.sessionId);
      } catch {
        // The current view can still restart when browser storage is unavailable.
      }
    }
    setConversation(undefined);
    setInput('');
    setPendingMessage(undefined);
    setError('');
  };

  return (
    <Box sx={{ width: '100%', maxWidth: 800, mx: 'auto', p: 3 }}>
      <Typography variant="h4" gutterBottom>{step.title}</Typography>
      <Typography color="text.secondary" gutterBottom>This is an AI reasoning partner and may make mistakes.</Typography>
      <Typography sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', my: 3 }}>{conversation?.openingQuestion ?? step.startQuestion}</Typography>
      {restoreState === 'loading' && <Typography role="status">Loading debate conversation…</Typography>}
      {restoreState === 'failed' && <Alert severity="error" action={
        <Button onClick={() => setRestoreAttempt(attempt => attempt + 1)}>Retry</Button>
      }>Unable to load your debate conversation.</Alert>}
      <Typography role="status">Turn {turnCount} of {step.maxStudentTurns}</Typography>
      <Box role="log" aria-label="Debate conversation" aria-live="polite" sx={{ my: 2 }}>
        {conversation?.messages.map((message, index) => <Box key={index} sx={{ mb: 2 }}>
          <Typography fontWeight="bold">{message.role === 'user' ? 'Student' : 'AI'}</Typography>
          <Typography sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{message.content}</Typography>
        </Box>)}
        {pendingMessage && <Box><Typography fontWeight="bold">Student</Typography><Typography sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{pendingMessage}</Typography></Box>}
      </Box>
      {loading && <Box role="status" sx={{ display: 'flex', gap: 2, alignItems: 'center', my: 2 }}><CircularProgress size={20} />Waiting for the AI…</Box>}
      {error && <Alert severity="error" action={pendingMessage ? <>
        <Button disabled={loading} onClick={() => void send(pendingMessage)}>Retry</Button>
        <Button disabled={loading} onClick={() => {
          setPendingMessage(undefined);
          setError('');
        }}>Edit message</Button>
      </> : undefined}>{error}</Alert>}
      {complete ? <Typography sx={{ my: 2 }}>This debate is complete.</Typography> : <Box component="form" onSubmit={event => { event.preventDefault(); void send(input); }} sx={{ my: 2 }}>
        <TextField label="Your message" multiline minRows={3} fullWidth value={input} onChange={event => setInput(event.target.value)} disabled={restoreState !== 'ready' || loading || !!pendingMessage} inputProps={{ maxLength: 2000 }} helperText={`${input.length}/2,000 characters`} />
        <Button type="submit" variant="contained" sx={{ mt: 2 }} disabled={restoreState !== 'ready' || loading || !!pendingMessage || !input.trim() || input.length > 2000}>Send</Button>
      </Box>}
      <Button disabled={restoreState !== 'ready' || loading} onClick={startOver}>Start over</Button>
    </Box>
  );
}
