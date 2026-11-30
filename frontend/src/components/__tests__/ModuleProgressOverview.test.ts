/** @jest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Timestamp } from "firebase/firestore";
import { getModuleById, getStepsByModuleId, getUserProgress } from "@/lib/firebase/db-operations";
import type { Module, VideoStep } from "@/lib/firebase/types";
import ModuleContentMUI from "../ModuleContentMUI";

jest.mock("@/lib/firebase/db-operations", () => ({
  getModuleById: jest.fn(),
  getStepsByModuleId: jest.fn(),
  getUserProgress: jest.fn(),
}));
jest.mock("@/lib/firebase/debate", () => ({
  getLatestDebateSession: jest.fn(),
  sendDebateMessage: jest.fn(),
}));
jest.mock("../VideoStepView", () => ({
  __esModule: true,
  default: ({ step }: { step: VideoStep }) => React.createElement("h2", null, step.title),
}));

const date = new Date();
const steps: VideoStep[] = ["first", "second", "third"].map((id, order) => ({
  id,
  moduleId: "module",
  type: "video",
  title: `Video ${order + 1}`,
  youtubeUrl: "https://youtu.be/example",
  order,
  isOptional: false,
  createdBy: "owner",
  createdAt: date,
  updatedAt: date,
}));

async function openOverview(completedStepIds: string[], moduleSteps = steps) {
  jest.mocked(getModuleById).mockResolvedValue({ id: "module", title: "Test module" } as Module);
  jest.mocked(getStepsByModuleId).mockResolvedValue(moduleSteps);
  jest.mocked(getUserProgress).mockResolvedValue({
    completedStepIds,
    quizScores: {},
    pollVotes: {},
    startedAt: date,
    lastViewedAt: Timestamp.fromDate(date),
    completedAt: null,
  });
  render(React.createElement(ModuleContentMUI, { moduleId: "module", userId: "student", index: 0 }));
  await screen.findByRole("button", { name: "Continue Module" });
}

afterEach(() => {
  cleanup();
  jest.resetAllMocks();
});

test("shows the module checkmark when every current step is complete, even with a deleted step in progress", async () => {
  await openOverview(["deleted", "first", "second", "third"]);

  expect(screen.getAllByRole("button", { name: /Step \d, complete/ })).toHaveLength(3);
  expect(screen.getByRole("img", { name: "Module complete" })).toBeTruthy();
});

test("uses individual step IDs for completion and navigation after a module changes", async () => {
  await openOverview(["deleted", "second", "second"]);

  expect(screen.queryByRole("img", { name: "Module complete" })).toBeNull();
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Step 2, complete" }).disabled).toBe(false);
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Step 3" }).disabled).toBe(true);

  const nextStep = screen.getByRole<HTMLButtonElement>("button", { name: "Step 1" });
  expect(nextStep.disabled).toBe(false);
  fireEvent.click(nextStep);
  expect(await screen.findByRole("heading", { name: "Video 1" })).toBeTruthy();
});

test("keeps the module checkmark hidden when there are no current steps", async () => {
  await openOverview(["deleted"], []);

  expect(screen.queryByRole("img", { name: "Module complete" })).toBeNull();
});
