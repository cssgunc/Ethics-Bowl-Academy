"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  LinearProgress,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import KeyboardArrowDownIcon from "@mui/icons-material/KeyboardArrowDown";
import KeyboardArrowUpIcon from "@mui/icons-material/KeyboardArrowUp";
import { getClassroomMembers } from "../../lib/firebase/db-operations";
import {
  getClassroomProgress,
  getOverallProgress,
  type ModuleProgressSummary,
  type StudentProgressSummary,
} from "../../lib/firebase/classroomProgress";
import type { Classroom, ClassroomMember } from "../../lib/firebase/classrooms/types";
import { formatClassroomDate } from "./CopyJoinCodeButton";

interface ClassroomRosterModalProps {
  teacherId: string;
  classroom: Classroom;
  onClose: () => void;
}

function formatIsoDate(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString();
}

function ProgressBar({ completed, total, label }: { completed: number; total: number; label: string }) {
  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
  return (
    <Box sx={{ minWidth: 160 }}>
      <Typography variant="body2" sx={{ mb: 0.5 }}>
        {completed} of {total} steps · {percent}%
      </Typography>
      <LinearProgress
        variant="determinate"
        value={percent}
        aria-label={`${label}: ${percent}%`}
        sx={{ height: 8, borderRadius: 4, "& .MuiLinearProgress-bar": { backgroundColor: "#2563eb" } }}
      />
    </Box>
  );
}

function ModuleBreakdown({ modules, studentName }: { modules: ModuleProgressSummary[]; studentName: string }) {
  if (modules.length === 0) {
    return <Typography variant="body2" color="text.secondary">No modules are published yet.</Typography>;
  }
  return (
    <Table size="small" aria-label={`Module progress for ${studentName}`}>
      <TableHead>
        <TableRow>
          <TableCell>Module</TableCell>
          <TableCell>Progress</TableCell>
          <TableCell>Last viewed</TableCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {modules.map((module) => (
          <TableRow key={module.moduleId}>
            <TableCell>
              {module.title}
              {module.totalSteps > 0 && module.completedSteps >= module.totalSteps && (
                <Typography component="span" variant="caption" sx={{ ml: 1, color: "success.main", fontWeight: 600 }}>
                  Completed
                </Typography>
              )}
            </TableCell>
            <TableCell>
              <ProgressBar
                completed={module.completedSteps}
                total={module.totalSteps}
                label={`${studentName}, ${module.title}`}
              />
            </TableCell>
            <TableCell>{formatIsoDate(module.lastViewedAt)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export default function ClassroomRosterModal({ teacherId, classroom, onClose }: ClassroomRosterModalProps) {
  const [members, setMembers] = useState<ClassroomMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState<Record<string, StudentProgressSummary>>({});
  const [progressLoading, setProgressLoading] = useState(true);
  const [progressError, setProgressError] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);

  const loadMembers = useCallback(async () => {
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

  // Progress comes from a Cloud Function and loads separately, so the roster
  // still shows if progress is slow or fails.
  const loadProgress = useCallback(async () => {
    setProgressLoading(true);
    setProgressError("");
    try {
      const result = await getClassroomProgress(classroom.id);
      setProgress(Object.fromEntries(result.students.map((student) => [student.userId, student])));
    } catch (loadError) {
      setProgressError((loadError as Error).message);
    } finally {
      setProgressLoading(false);
    }
  }, [classroom.id]);

  useEffect(() => {
    void loadMembers();
    void loadProgress();
  }, [loadMembers, loadProgress]);

  const renderProgressCell = (member: ClassroomMember) => {
    if (progressLoading) return <CircularProgress size={18} aria-label="Loading progress" />;
    if (progressError) return <Typography variant="body2" color="text.secondary">—</Typography>;
    const student = progress[member.userId];
    if (!student) return <Typography variant="body2" color="text.secondary">No progress yet</Typography>;
    const overall = getOverallProgress(student.modules);
    return (
      <ProgressBar
        completed={overall.completedSteps}
        total={overall.totalSteps}
        label={`Overall progress for ${member.displayName || member.email}`}
      />
    );
  };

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
            action={<Button color="inherit" size="small" onClick={() => void loadMembers()}>Retry</Button>}
          >
            {error}
          </Alert>
        ) : members.length === 0 ? (
          <Typography color="text.secondary">
            No students have joined yet. Share the join code{" "}
            <Box component="span" sx={{ fontFamily: "monospace", fontWeight: 700 }}>{classroom.joinCode}</Box>{" "}
            with your class. Their progress will show up here.
          </Typography>
        ) : (
          <>
            {progressError && (
              <Alert
                severity="warning"
                sx={{ mb: 2 }}
                action={<Button color="inherit" size="small" onClick={() => void loadProgress()}>Retry</Button>}
              >
                {progressError}
              </Alert>
            )}
            <TableContainer>
              <Table size="small" aria-label={`Students in ${classroom.name}`}>
                <TableHead>
                  <TableRow>
                    <TableCell padding="checkbox" />
                    <TableCell>Name</TableCell>
                    <TableCell>Email</TableCell>
                    <TableCell>Joined</TableCell>
                    <TableCell>Overall progress</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {members.map((member) => {
                    const student = progress[member.userId];
                    const name = member.displayName || member.email || "Student";
                    const isOpen = expanded === member.userId;
                    const canExpand = Boolean(student) && !progressLoading && !progressError;
                    return (
                      <Fragment key={member.userId}>
                        <TableRow sx={{ "& > *": { borderBottom: isOpen ? "unset" : undefined } }}>
                          <TableCell padding="checkbox">
                            <IconButton
                              size="small"
                              disabled={!canExpand}
                              onClick={() => setExpanded(isOpen ? null : member.userId)}
                              aria-expanded={isOpen}
                              aria-label={isOpen ? `Hide module progress for ${name}` : `Show module progress for ${name}`}
                            >
                              {isOpen ? <KeyboardArrowUpIcon /> : <KeyboardArrowDownIcon />}
                            </IconButton>
                          </TableCell>
                          <TableCell>{member.displayName || "—"}</TableCell>
                          <TableCell>{member.email || "—"}</TableCell>
                          <TableCell>{formatClassroomDate(member.joinedAt)}</TableCell>
                          <TableCell>{renderProgressCell(member)}</TableCell>
                        </TableRow>
                        <TableRow>
                          <TableCell colSpan={5} sx={{ py: 0 }}>
                            <Collapse in={isOpen && canExpand} timeout="auto" unmountOnExit>
                              <Box sx={{ py: 2, pl: 6 }}>
                                {student && <ModuleBreakdown modules={student.modules} studentName={name} />}
                              </Box>
                            </Collapse>
                          </TableCell>
                        </TableRow>
                      </Fragment>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>
          </>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}
