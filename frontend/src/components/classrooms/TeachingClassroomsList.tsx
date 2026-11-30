"use client";

import { useEffect, useState } from "react";
import { Alert, Box, Button, CircularProgress, Typography } from "@mui/material";
import { getOwnedClassrooms } from "../../lib/firebase/db-operations";
import type { Classroom } from "../../lib/firebase/classrooms/types";
import CopyJoinCodeButton, { formatClassroomDate } from "./CopyJoinCodeButton";
import ClassroomRosterModal from "./ClassroomRosterModal";

interface TeachingClassroomsListProps {
  userId: string;
  // Bump to reload, e.g. after a classroom is created.
  refreshKey: number;
}

export default function TeachingClassroomsList({ userId, refreshKey }: TeachingClassroomsListProps) {
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retryKey, setRetryKey] = useState(0);
  const [rosterClassroom, setRosterClassroom] = useState<Classroom | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    getOwnedClassrooms(userId)
      .then((result) => {
        if (!cancelled) setClassrooms(result);
      })
      .catch((loadError: Error) => {
        if (!cancelled) setError(loadError.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [userId, refreshKey, retryKey]);

  return (
    <Box sx={{ mb: 3 }}>
      <Box component="h3" sx={{ fontSize: "1.15rem", fontWeight: 600, mb: 1 }}>
        My classrooms (teaching)
      </Box>
      {loading ? (
        <CircularProgress size={24} />
      ) : error ? (
        <Alert
          severity="error"
          action={<Button color="inherit" size="small" onClick={() => setRetryKey((key) => key + 1)}>Retry</Button>}
        >
          {error}
        </Alert>
      ) : classrooms.length === 0 ? (
        <Typography color="text.secondary">You haven’t created any classrooms yet.</Typography>
      ) : (
        <ul className="space-y-3">
          {classrooms.map((classroom) => (
            <li
              key={classroom.id}
              className="border border-gray-200 rounded-xl p-4 bg-white flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
            >
              <div className="text-left">
                <p className="text-lg font-semibold text-gray-800">{classroom.name}</p>
                <div className="flex items-center text-sm text-gray-700">
                  <span className="font-medium mr-1">Join code:</span>
                  <span className="font-mono font-bold tracking-widest">{classroom.joinCode}</span>
                  <CopyJoinCodeButton joinCode={classroom.joinCode} classroomName={classroom.name} />
                </div>
                <p className="text-sm text-gray-600">
                  {classroom.studentCount} {classroom.studentCount === 1 ? "student" : "students"} · Created{" "}
                  {formatClassroomDate(classroom.createdAt)}
                </p>
              </div>
              <Button variant="outlined" size="small" onClick={() => setRosterClassroom(classroom)}>
                View roster
              </Button>
            </li>
          ))}
        </ul>
      )}
      {rosterClassroom && (
        <ClassroomRosterModal
          teacherId={userId}
          classroom={rosterClassroom}
          onClose={() => setRosterClassroom(null)}
        />
      )}
    </Box>
  );
}
