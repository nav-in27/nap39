import { z } from "zod";

const datePattern = /^\d{4}-\d{2}-\d{2}$/;

export const topicStatusValues = [
  "pending",
  "in_progress",
  "done",
  "revised",
] as const;

export const topicStatusSchema = z.enum(topicStatusValues);

export const uuidParamSchema = z.uuid("Invalid resource ID.");

export const loginFormSchema = z.object({
  email: z.email("Please enter a valid email address.").trim(),
  password: z
    .string()
    .min(6, "Password must be at least 6 characters."),
});

export const signupFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters.")
    .max(80, "Full name must be 80 characters or fewer."),
  email: z.email("Please enter a valid email address.").trim(),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(128, "Password is too long."),
});

export const ensureProfileSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
});

const nullableDateSchema = z
  .union([
    z.string().trim().regex(datePattern, "Use YYYY-MM-DD date format."),
    z.literal(""),
    z.null(),
  ])
  .optional()
  .transform((val) => {
    if (!val) return null;
    return val;
  });

export const createSubjectSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Subject name is required.")
    .max(120, "Subject name must be 120 characters or fewer."),
  examDate: nullableDateSchema,
});

export const updateSubjectSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Subject name cannot be empty.")
      .max(120, "Subject name must be 120 characters or fewer.")
      .optional(),
    examDate: nullableDateSchema,
    status: z.string().trim().min(1).max(40).optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.examDate !== undefined ||
      data.status !== undefined,
    { message: "Provide at least one field to update." }
  );

export const createUnitSchema = z.object({
  subjectId: z.uuid("Invalid subject ID."),
  name: z
    .string()
    .trim()
    .min(1, "Unit name is required.")
    .max(120, "Unit name must be 120 characters or fewer."),
  orderIndex: z.number().int().min(0).max(500).optional(),
});

export const createTopicSchema = z.object({
  subjectId: z.uuid("Invalid subject ID."),
  unitId: z.union([z.uuid("Invalid unit ID."), z.null()]).optional(),
  name: z
    .string()
    .trim()
    .min(1, "Topic name is required.")
    .max(160, "Topic name must be 160 characters or fewer."),
  difficulty: z.number().int().min(1).max(5).default(3),
  importance: z.number().int().min(1).max(5).default(3),
  confidence: z.number().int().min(0).max(5).default(0),
  estimatedMinutes: z.number().int().min(5).max(600).default(30),
  status: topicStatusSchema.default("pending"),
});

export const updateTopicSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Topic name cannot be empty.")
      .max(160, "Topic name must be 160 characters or fewer.")
      .optional(),
    unitId: z.union([z.uuid("Invalid unit ID."), z.null()]).optional(),
    difficulty: z.number().int().min(1).max(5).optional(),
    importance: z.number().int().min(1).max(5).optional(),
    confidence: z.number().int().min(0).max(5).optional(),
    estimatedMinutes: z.number().int().min(5).max(600).optional(),
    status: topicStatusSchema.optional(),
  })
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: "Provide at least one field to update.",
  });

export function formatZodError(error: z.ZodError): string {
  return error.issues.map((issue) => issue.message).join(" ");
}
