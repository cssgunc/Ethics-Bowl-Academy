import assert from "node:assert/strict";
import {test} from "node:test";
import {
  blockedCategories,
  buildInstructions,
  turnCap,
  validateTurnRequest,
} from "../debateTurn";

const valid = {moduleId: "m1", stepId: "s1", message: "  I think so.  "};

test("validateTurnRequest trims and ignores extra fields", () => {
  const req = validateTurnRequest({...valid, modulePrompt: "evil"});
  assert.deepEqual(req, {
    moduleId: "m1", stepId: "s1", sessionId: undefined, message: "I think so.",
  });
});

test("validateTurnRequest rejects bad input", () => {
  const bad = [
    null,
    {...valid, moduleId: ""},
    {...valid, stepId: "a/b"},
    {...valid, sessionId: 5},
    {...valid, moduleId: "x".repeat(201)},
    {...valid, message: "   "},
    {...valid, message: 42},
    {...valid, message: "x".repeat(2001)},
  ];
  for (const data of bad) {
    assert.throws(() => validateTurnRequest(data), {code: "invalid-argument"});
  }
  assert.equal(
    validateTurnRequest({...valid, message: "x".repeat(2000)}).message.length,
    2000);
});

test("blockedCategories ignores generic violence", () => {
  assert.deepEqual(blockedCategories({
    "violence": true, "violence/graphic": true, "harassment": true,
  }), []);
  assert.deepEqual(blockedCategories({
    "violence": true, "self-harm/intent": true, "illicit/violent": null,
  }), ["self-harm/intent"]);
});

test("buildInstructions appends trusted step context", () => {
  const s = buildInstructions("Trolley problem.", "Pull the lever?");
  assert.ok(s.startsWith("You are a rigorous but respectful ethics debate"));
  assert.ok(s.endsWith("\n\nMODULE-SPECIFIC DEBATE CONTEXT:\n\n" +
    "Trolley problem.\n\nSTARTING QUESTION:\n\nPull the lever?"));
});

test("turnCap defaults to 8 and caps at 10", () => {
  assert.equal(turnCap(undefined), 8);
  assert.equal(turnCap("5"), 8);
  assert.equal(turnCap(5), 5);
  assert.equal(turnCap(25), 10);
});
