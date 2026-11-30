"use client";

import { useEffect, useState } from "react";
import { IconButton, Tooltip } from "@mui/material";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import CheckIcon from "@mui/icons-material/Check";

interface CopyJoinCodeButtonProps {
  joinCode: string;
  classroomName?: string;
}

export default function CopyJoinCodeButton({ joinCode, classroomName }: CopyJoinCodeButtonProps) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    if (status === "idle") return;
    const timer = setTimeout(() => setStatus("idle"), 2000);
    return () => clearTimeout(timer);
  }, [status]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(joinCode);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
  };

  const tooltip =
    status === "copied" ? "Copied!" : status === "failed" ? "Couldn’t copy. Select the code instead." : "Copy join code";

  return (
    <Tooltip title={tooltip} open={status !== "idle" ? true : undefined}>
      <IconButton
        size="small"
        onClick={handleCopy}
        aria-label={classroomName ? `Copy join code for ${classroomName}` : "Copy join code"}
      >
        {status === "copied" ? <CheckIcon fontSize="small" color="success" /> : <ContentCopyIcon fontSize="small" />}
      </IconButton>
    </Tooltip>
  );
}

// Firestore Timestamps from server reads expose toDate(); guard against missing values.
export function formatClassroomDate(value: { toDate: () => Date } | null | undefined): string {
  if (!value || typeof value.toDate !== "function") return "—";
  return value.toDate().toLocaleDateString();
}
