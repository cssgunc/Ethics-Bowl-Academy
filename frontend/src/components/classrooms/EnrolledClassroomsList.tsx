"use client";

import { useEffect, useState } from "react";
import { Alert, Box, Button, CircularProgress, Typography } from "@mui/material";
import { getEnrolledClassrooms } from "../../lib/firebase/db-operations";
import type { EnrolledClassroom } from "../../lib/firebase/classrooms/types";

interface EnrolledClassroomsListProps {
  userId: string;
  // Bump to reload, e.g. after joining a classroom.
  refreshKey: number;
}

export default function EnrolledClassroomsList({ userId, refreshKey }: EnrolledClassroomsListProps) {
  const [classrooms, setClassrooms] = useState<EnrolledClassroom[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    getEnrolledClassrooms(userId)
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
        My classrooms (enrolled)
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
        <Typography color="text.secondary">You haven’t joined any classrooms yet.</Typography>
      ) : (
        <ul className="space-y-3">
          {classrooms.map((classroom) => (
            <li key={classroom.classroomId} className="border border-gray-200 rounded-xl p-4 bg-white text-left">
              <p className="text-lg font-semibold text-gray-800">{classroom.classroomName}</p>
              {classroom.teacherDisplayName && (
                <p className="text-sm text-gray-600">Teacher: {classroom.teacherDisplayName}</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </Box>
  );
}
