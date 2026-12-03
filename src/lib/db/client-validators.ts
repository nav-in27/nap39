import type { TopicStatus } from "./types";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const CLIENT_TOPIC_STATUS_VALUES = [
  "pending",
  "in_progress",
  "done",
  "revised",
] as const;

type ValidationResult<T> =
  | { success: true; data: T }
  | { success: false; errorMessage: string };

export function isValidEmailClient(email: string): boolean {
  return EMAIL_REGEX.test(email.trim());
}

export function validateResetEmailClient(
  rawEmail: string
): ValidationResult<string> {
  const trimmed = rawEmail.trim();
  if (!EMAIL_REGEX.test(trimmed)) {
    return { success: false, errorMessage: "Please enter a valid email address." };
  }
  return { success: true, data: trimmed };
}

export function validateLoginFormClient(input: {
  email: string;
  password: string;
}): ValidationResult<{ email: string; password: string }> {
  const issues: string[] = [];
  const email = input.email.trim();
  if (!EMAIL_REGEX.test(email)) {
    issues.push("Please enter a valid email address.");
  }
  if (input.password.length < 6) {
    issues.push("Password must be at least 6 characters.");
  }
  return issues.length > 0
    ? { success: false, errorMessage: issues.join(" ") }
    : { success: true, data: { email, password: input.password } };
}

export function validateSignupFormClient(input: {
  name: string;
  email: string;
  password: string;
}): ValidationResult<{ name: string; email: string; password: string }> {
  const issues: string[] = [];
  const name = input.name.trim();
  const email = input.email.trim();
  if (name.length < 2) {
    issues.push("Full name must be at least 2 characters.");
  } else if (name.length > 80) {
    issues.push("Full name must be 80 characters or fewer.");
  }
  if (!EMAIL_REGEX.test(email)) {
    issues.push("Please enter a valid email address.");
  }
  if (input.password.length < 8) {
    issues.push("Password must be at least 8 characters.");
  } else if (input.password.length > 128) {
    issues.push("Password is too long.");
  }
  return issues.length > 0
    ? { success: false, errorMessage: issues.join(" ") }
    : { success: true, data: { name, email, password: input.password } };
}

function normalizeNullableDateClient(
  value: string | null | undefined
): { ok: true; value: string | null } | { ok: false; message: string } {
  if (value === null || value === undefined) return { ok: true, value: null };
  const trimmed = value.trim();
  if (!trimmed) return { ok: true, value: null };
  if (!DATE_REGEX.test(trimmed)) {
    return { ok: false, message: "Use YYYY-MM-DD date format." };
  }
  return { ok: true, value: trimmed };
}

export function validateCreateSubjectClient(input: {
  name: string;
  examDate?: string | null;
}): ValidationResult<{ name: string; examDate: string | null }> {
  const issues: string[] = [];
  const name = input.name.trim();
  if (name.length < 1) {
    issues.push("Subject name is required.");
  } else if (name.length > 120) {
    issues.push("Subject name must be 120 characters or fewer.");
  }
  const dateRes = normalizeNullableDateClient(input.examDate);
  if (!dateRes.ok) {
    issues.push(dateRes.message);
  }
  return issues.length > 0 || !dateRes.ok
    ? { success: false, errorMessage: issues.join(" ") }
    : { success: true, data: { name, examDate: dateRes.value } };
}

export function validateUpdateSubjectClient(input: {
  name?: string;
  examDate?: string | null;
  status?: string;
}): ValidationResult<{
  name?: string;
  examDate?: string | null;
  status?: string;
}> {
  const issues: string[] = [];
  const out: { name?: string; examDate?: string | null; status?: string } = {};

  if (input.name !== undefined) {
    const trimmed = input.name.trim();
    if (trimmed.length < 1) issues.push("Subject name cannot be empty.");
    else if (trimmed.length > 120)
      issues.push("Subject name must be 120 characters or fewer.");
    else out.name = trimmed;
  }

  if (input.examDate !== undefined) {
    const dateRes = normalizeNullableDateClient(input.examDate);
    if (!dateRes.ok) issues.push(dateRes.message);
    else out.examDate = dateRes.value;
  }

  if (input.status !== undefined) {
    const trimmed = input.status.trim();
    if (trimmed.length < 1 || trimmed.length > 40) {
      issues.push("Invalid subject status.");
    } else {
      out.status = trimmed;
    }
  }

  if (
    out.name === undefined &&
    out.examDate === undefined &&
    out.status === undefined &&
    issues.length === 0
  ) {
    issues.push("Provide at least one field to update.");
  }

  return issues.length > 0
    ? { success: false, errorMessage: issues.join(" ") }
    : { success: true, data: out };
}

export function validateCreateUnitClient(input: {
  subjectId: string;
  name: string;
  orderIndex?: number;
}): ValidationResult<{ subjectId: string; name: string; orderIndex?: number }> {
  const issues: string[] = [];
  if (!UUID_REGEX.test(input.subjectId)) issues.push("Invalid subject ID.");
  const name = input.name.trim();
  if (name.length < 1) issues.push("Unit name is required.");
  else if (name.length > 120) issues.push("Unit name must be 120 characters or fewer.");
  if (
    input.orderIndex !== undefined &&
    (!Number.isInteger(input.orderIndex) ||
      input.orderIndex < 0 ||
      input.orderIndex > 500)
  ) {
    issues.push("Invalid unit order index.");
  }

  return issues.length > 0
    ? { success: false, errorMessage: issues.join(" ") }
    : {
        success: true,
        data: {
          subjectId: input.subjectId,
          name,
          ...(input.orderIndex !== undefined ? { orderIndex: input.orderIndex } : {}),
        },
      };
}

export function validateCreateTopicClient(input: {
  subjectId: string;
  unitId?: string | null;
  name: string;
  difficulty?: number;
  importance?: number;
  confidence?: number;
  estimatedMinutes?: number;
  status?: TopicStatus;
}): ValidationResult<{
  subjectId: string;
  unitId?: string | null;
  name: string;
  difficulty: number;
  importance: number;
  confidence: number;
  estimatedMinutes: number;
  status: TopicStatus;
}> {
  const issues: string[] = [];
  if (!UUID_REGEX.test(input.subjectId)) issues.push("Invalid subject ID.");
  if (input.unitId && !UUID_REGEX.test(input.unitId)) issues.push("Invalid unit ID.");

  const name = input.name.trim();
  if (name.length < 1) issues.push("Topic name is required.");
  else if (name.length > 160) issues.push("Topic name must be 160 characters or fewer.");

  const difficulty = input.difficulty ?? 3;
  const importance = input.importance ?? 3;
  const confidence = input.confidence ?? 0;
  const estimatedMinutes = input.estimatedMinutes ?? 30;
  const status = input.status ?? "pending";

  if (!Number.isInteger(difficulty) || difficulty < 1 || difficulty > 5) {
    issues.push("Difficulty must be between 1 and 5.");
  }
  if (!Number.isInteger(importance) || importance < 1 || importance > 5) {
    issues.push("Importance must be between 1 and 5.");
  }
  if (!Number.isInteger(confidence) || confidence < 0 || confidence > 5) {
    issues.push("Confidence must be between 0 and 5.");
  }
  if (
    !Number.isInteger(estimatedMinutes) ||
    estimatedMinutes < 5 ||
    estimatedMinutes > 600
  ) {
    issues.push("Estimated minutes must be between 5 and 600.");
  }
  if (!CLIENT_TOPIC_STATUS_VALUES.includes(status)) {
    issues.push("Invalid topic status.");
  }

  return issues.length > 0
    ? { success: false, errorMessage: issues.join(" ") }
    : {
        success: true,
        data: {
          subjectId: input.subjectId,
          ...(input.unitId !== undefined ? { unitId: input.unitId } : {}),
          name,
          difficulty,
          importance,
          confidence,
          estimatedMinutes,
          status,
        },
      };
}

export function validateUpdateTopicClient(input: {
  name?: string;
  unitId?: string | null;
  difficulty?: number;
  importance?: number;
  confidence?: number;
  estimatedMinutes?: number;
  status?: TopicStatus;
}): ValidationResult<{
  name?: string;
  unitId?: string | null;
  difficulty?: number;
  importance?: number;
  confidence?: number;
  estimatedMinutes?: number;
  status?: TopicStatus;
}> {
  const issues: string[] = [];
  const out: {
    name?: string;
    unitId?: string | null;
    difficulty?: number;
    importance?: number;
    confidence?: number;
    estimatedMinutes?: number;
    status?: TopicStatus;
  } = {};

  if (input.name !== undefined) {
    const trimmed = input.name.trim();
    if (trimmed.length < 1) issues.push("Topic name cannot be empty.");
    else if (trimmed.length > 160)
      issues.push("Topic name must be 160 characters or fewer.");
    else out.name = trimmed;
  }

  if (input.unitId !== undefined) {
    if (input.unitId !== null && !UUID_REGEX.test(input.unitId)) {
      issues.push("Invalid unit ID.");
    } else {
      out.unitId = input.unitId;
    }
  }

  if (input.difficulty !== undefined) {
    if (!Number.isInteger(input.difficulty) || input.difficulty < 1 || input.difficulty > 5) {
      issues.push("Difficulty must be between 1 and 5.");
    } else out.difficulty = input.difficulty;
  }

  if (input.importance !== undefined) {
    if (!Number.isInteger(input.importance) || input.importance < 1 || input.importance > 5) {
      issues.push("Importance must be between 1 and 5.");
    } else out.importance = input.importance;
  }

  if (input.confidence !== undefined) {
    if (!Number.isInteger(input.confidence) || input.confidence < 0 || input.confidence > 5) {
      issues.push("Confidence must be between 0 and 5.");
    } else out.confidence = input.confidence;
  }

  if (input.estimatedMinutes !== undefined) {
    if (
      !Number.isInteger(input.estimatedMinutes) ||
      input.estimatedMinutes < 5 ||
      input.estimatedMinutes > 600
    ) {
      issues.push("Estimated minutes must be between 5 and 600.");
    } else out.estimatedMinutes = input.estimatedMinutes;
  }

  if (input.status !== undefined) {
    if (!CLIENT_TOPIC_STATUS_VALUES.includes(input.status)) {
      issues.push("Invalid topic status.");
    } else out.status = input.status;
  }

  if (Object.keys(out).length === 0 && issues.length === 0) {
    issues.push("Provide at least one field to update.");
  }

  return issues.length > 0
    ? { success: false, errorMessage: issues.join(" ") }
    : { success: true, data: out };
}
