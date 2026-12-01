import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createSubjectSchema,
  createTopicSchema,
  createUnitSchema,
  loginFormSchema,
  signupFormSchema,
  updateTopicSchema,
  uuidParamSchema,
} from "../schemas.ts";

test("createSubjectSchema accepts valid subject with empty or ISO exam date", () => {
  const withDate = createSubjectSchema.parse({
    name: "  Operating Systems  ",
    examDate: "2026-12-18",
  });
  assert.equal(withDate.name, "Operating Systems");
  assert.equal(withDate.examDate, "2026-12-18");

  const withoutDate = createSubjectSchema.parse({
    name: "Algorithms",
    examDate: "",
  });
  assert.equal(withoutDate.examDate, null);
});

test("createSubjectSchema rejects blank name or malformed date", () => {
  assert.equal(createSubjectSchema.safeParse({ name: "   " }).success, false);
  assert.equal(
    createSubjectSchema.safeParse({
      name: "Algorithms",
      examDate: "18-12-2026",
    }).success,
    false
  );
});

test("createTopicSchema applies defaults and enforces ranges", () => {
  const subjectId = "550e8400-e29b-41d4-a716-446655440000";
  const parsed = createTopicSchema.parse({
    subjectId,
    name: "Deadlock Avoidance",
  });
  assert.equal(parsed.difficulty, 3);
  assert.equal(parsed.importance, 3);
  assert.equal(parsed.confidence, 0);
  assert.equal(parsed.estimatedMinutes, 30);
  assert.equal(parsed.status, "pending");

  assert.equal(
    createTopicSchema.safeParse({
      subjectId,
      name: "Bad difficulty",
      difficulty: 6,
    }).success,
    false
  );
});

test("updateTopicSchema rejects empty update payloads and invalid status", () => {
  assert.equal(updateTopicSchema.safeParse({}).success, false);
  assert.equal(
    updateTopicSchema.safeParse({ status: "archived" }).success,
    false
  );
  const valid = updateTopicSchema.parse({ status: "done", confidence: 4 });
  assert.equal(valid.status, "done");
  assert.equal(valid.confidence, 4);
});

test("createUnitSchema, uuidParamSchema, loginFormSchema, and signupFormSchema validate inputs", () => {
  const validUnit = createUnitSchema.safeParse({
    subjectId: "550e8400-e29b-41d4-a716-446655440000",
    name: "Unit 1",
  });
  assert.equal(validUnit.success, true);
  assert.equal(uuidParamSchema.safeParse("not-a-uuid").success, false);
  assert.equal(
    loginFormSchema.safeParse({ email: "bad", password: "123" }).success,
    false
  );
  assert.equal(
    signupFormSchema.safeParse({
      name: "Aria Chen",
      email: "aria@university.edu",
      password: "strongpassword1",
    }).success,
    true
  );
});
