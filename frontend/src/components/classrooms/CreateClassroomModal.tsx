"use client";

import { useRef, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField,
  Typography,
} from "@mui/material";
import { createClassroom, createClassroomAttemptId } from "../../lib/firebase/db-operations";
import type { Classroom } from "../../lib/firebase/classrooms/types";
import type { User } from "../../lib/firebase/types";
import CopyJoinCodeButton from "./CopyJoinCodeButton";

export const MAX_CLASSROOM_NAME_LENGTH = 80;

export function validateClassroomName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length === 0) return "Enter a classroom name.";
  if (trimmed.length > MAX_CLASSROOM_NAME_LENGTH) {
    return `Classroom names must be ${MAX_CLASSROOM_NAME_LENGTH} characters or fewer.`;
  }
  return "";
}

function getErrorMessage(error: unknown): string {
  const message = (error as { message?: string } | null)?.message;
  // The one backend message written for developers rather than users: an earlier
  // submission from this dialog already created a classroom under another name.
  if (message === "Conflicting classroom creation attempt") {
    return "A classroom from your earlier attempt was already created. Close this dialog to find it in your list.";
  }
  return message || "Unable to create your classroom. Please try again.";
}

interface CreateClassroomModalProps {
  user: User;
  onClose: () => void;
  // Called after a classroom is saved, and after a failure that may have saved one.
  onChanged: () => void;
}

export default function CreateClassroomModal({ user, onClose, onChanged }: CreateClassroomModalProps) {
  const [name, setName] = useState("");
  const [touched, setTouched] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<Classroom | null>(null);
  // One attempt ID per dialog: retries and double clicks resolve to the same classroom.
  const attemptIdRef = useRef<string | null>(null);
  const inFlightRef = useRef(false);

  const validationError = validateClassroomName(name);

  const handleCreate = async () => {
    setTouched(true);
    if (validationError || inFlightRef.current) return;
    inFlightRef.current = true;
    setCreating(true);
    setError("");
    try {
      attemptIdRef.current ??= createClassroomAttemptId(user.id);
      const classroom = await createClassroom(
        user.id,
        user.displayName || user.email,
        name,
        attemptIdRef.current,
      );
      setCreated(classroom);
      onChanged();
    } catch (createError) {
      setError(getErrorMessage(createError));
      // A failure after commit still leaves a classroom to show in the list.
      onChanged();
    } finally {
      inFlightRef.current = false;
      setCreating(false);
    }
  };

  return (
    <Dialog open onClose={creating ? undefined : onClose} fullWidth maxWidth="sm" aria-labelledby="create-classroom-title">
      <DialogTitle id="create-classroom-title">
        {created ? "Classroom created" : "Create a classroom"}
      </DialogTitle>
      <DialogContent>
        {created ? (
          <>
            <Typography variant="h6" sx={{ mb: 1 }}>{created.name}</Typography>
            <Typography sx={{ mb: 1 }}>Share this join code with your students:</Typography>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <Typography
                component="span"
                sx={{ fontFamily: "monospace", fontSize: "1.75rem", fontWeight: 700, letterSpacing: "0.2em" }}
              >
                {created.joinCode}
              </Typography>
              <CopyJoinCodeButton joinCode={created.joinCode} classroomName={created.name} />
            </Box>
          </>
        ) : (
          <>
            <Typography sx={{ mb: 2 }}>
              Give your classroom a name. Students join it with a code you’ll get next.
            </Typography>
            <TextField
              autoFocus
              fullWidth
              label="Classroom name"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setError("");
              }}
              onBlur={() => setTouched(true)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void handleCreate();
                }
              }}
              error={touched && Boolean(validationError)}
              helperText={
                touched && validationError
                  ? validationError
                  : `${name.trim().length}/${MAX_CLASSROOM_NAME_LENGTH}`
              }
              disabled={creating}
            />
            {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
          </>
        )}
      </DialogContent>
      <DialogActions>
        {created ? (
          <Button onClick={onClose}>Done</Button>
        ) : (
          <>
            <Button onClick={onClose} disabled={creating}>Cancel</Button>
            <Button variant="contained" onClick={handleCreate} disabled={creating || Boolean(validationError)}>
              {creating ? "Creating…" : "Create Classroom"}
            </Button>
          </>
        )}
      </DialogActions>
    </Dialog>
  );
}
