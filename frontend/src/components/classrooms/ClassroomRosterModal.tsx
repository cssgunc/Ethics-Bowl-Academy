"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { getClassroomMembers } from "../../lib/firebase/db-operations";
import type { Classroom, ClassroomMember } from "../../lib/firebase/classrooms/types";
import { formatClassroomDate } from "./CopyJoinCodeButton";

interface ClassroomRosterModalProps {
  teacherId: string;
  classroom: Classroom;
  onClose: () => void;
}

export default function ClassroomRosterModal({ teacherId, classroom, onClose }: ClassroomRosterModalProps) {
  const [members, setMembers] = useState<ClassroomMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setMembers(await getClassroomMembers(teacherId, classroom.id));
    } catch (loadError) {
      setError((loadError as Error).message);
    } finally {
      setLoading(false);
    }
  }, [teacherId, classroom.id]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md" aria-labelledby="classroom-roster-title">
      <DialogTitle id="classroom-roster-title">{classroom.name} — Roster</DialogTitle>
      <DialogContent>
        {loading ? (
          <Box sx={{ display: "flex", justifyContent: "center", py: 4 }}>
            <CircularProgress size={32} />
          </Box>
        ) : error ? (
          <Alert
            severity="error"
            action={<Button color="inherit" size="small" onClick={() => void load()}>Retry</Button>}
          >
            {error}
          </Alert>
        ) : members.length === 0 ? (
          <Typography color="text.secondary">
            No students have joined yet. Share the join code{" "}
            <Box component="span" sx={{ fontFamily: "monospace", fontWeight: 700 }}>{classroom.joinCode}</Box>{" "}
            with your class.
          </Typography>
        ) : (
          <TableContainer>
            <Table size="small" aria-label={`Students in ${classroom.name}`}>
              <TableHead>
                <TableRow>
                  <TableCell>Name</TableCell>
                  <TableCell>Email</TableCell>
                  <TableCell>Joined</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {members.map((member) => (
                  <TableRow key={member.userId}>
                    <TableCell>{member.displayName || "—"}</TableCell>
                    <TableCell>{member.email || "—"}</TableCell>
                    <TableCell>{formatClassroomDate(member.joinedAt)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}
