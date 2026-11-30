import assert from "node:assert/strict";
import {test} from "node:test";
import * as admin from "firebase-admin";
import {
  STEP_COLLECTIONS,
  assertClassroomOwner,
  summarizeModules,
  toIso,
  validateProgressRequest,
} from "../classroomProgress";

const modules = [
  {moduleId: "m1", title: "Trolley", stepIds: new Set(["a", "b", "c", "d"])},
  {moduleId: "m2", title: "Lying", stepIds: new Set(["x", "y"])},
  {moduleId: "m3", title: "Empty", stepIds: new Set<string>()},
];

test("validateProgressRequest accepts an ID and rejects bad input", () => {
  assert.equal(validateProgressRequest({classroomId: "c1", x: 1}), "c1");
  const bad = [
    null, {}, {classroomId: ""}, {classroomId: 5}, {classroomId: "a/b"},
    {classroomId: "x".repeat(201)},
  ];
  for (const data of bad) {
    assert.throws(() => validateProgressRequest(data),
      {code: "invalid-argument"});
  }
});

test("assertClassroomOwner allows only the classroom's teacher", () => {
  assert.doesNotThrow(() => assertClassroomOwner({teacherId: "t1"}, "t1"));
  assert.throws(() => assertClassroomOwner({teacherId: "t1"}, "student"),
    {code: "permission-denied"});
  // A missing classroom looks the same as someone else's.
  assert.throws(() => assertClassroomOwner(undefined, "t1"),
    {code: "permission-denied"});
});

test("STEP_COLLECTIONS covers all 8 step types", () => {
  assert.deepEqual([...STEP_COLLECTIONS].sort(), [
    "additionalResources", "debates", "flashcards", "freeResponses",
    "polls", "quizzes", "sorting", "videos",
  ]);
});

test("toIso handles Timestamps, Dates and missing values", () => {
  const date = new Date("2026-11-30T15:00:00.000Z");
  assert.equal(toIso(admin.firestore.Timestamp.fromDate(date)),
    "2026-11-30T15:00:00.000Z");
  assert.equal(toIso(date), "2026-11-30T15:00:00.000Z");
  assert.equal(toIso(null), null);
  assert.equal(toIso(undefined), null);
  assert.equal(toIso("2026-11-30"), null);
  assert.equal(toIso(new Date("invalid")), null);
});

test("summarizeModules counts current steps and returns no answers", () => {
  const viewed = admin.firestore.Timestamp.fromDate(
    new Date("2026-11-30T15:00:00.000Z"));
  const progress = new Map<string, admin.firestore.DocumentData>([
    ["m1", {
      // "gone" was deleted from the module; "a" is duplicated.
      completedStepIds: ["a", "b", "a", "gone"],
      lastViewedAt: viewed,
      completedAt: null,
      quizScores: {b: 100},
      pollVotes: {c: ["opt"]},
    }],
  ]);

  const result = summarizeModules(modules, progress);

  assert.deepEqual(result, [
    {
      moduleId: "m1", title: "Trolley", completedSteps: 2, totalSteps: 4,
      completedAt: null, lastViewedAt: "2026-11-30T15:00:00.000Z",
    },
    {
      moduleId: "m2", title: "Lying", completedSteps: 0, totalSteps: 2,
      completedAt: null, lastViewedAt: null,
    },
    {
      moduleId: "m3", title: "Empty", completedSteps: 0, totalSteps: 0,
      completedAt: null, lastViewedAt: null,
    },
  ]);
  assert.ok(!JSON.stringify(result).includes("quizScores"));
  assert.ok(!JSON.stringify(result).includes("opt"));
});

test("summarizeModules tolerates malformed progress docs", () => {
  const progress = new Map<string, admin.firestore.DocumentData>([
    ["m1", {completedStepIds: "a"}],
    ["m2", {completedStepIds: ["x", 7, null, "y"]}],
  ]);
  const [m1, m2] = summarizeModules(modules, progress);
  assert.equal(m1.completedSteps, 0);
  assert.equal(m2.completedSteps, 2);
});
