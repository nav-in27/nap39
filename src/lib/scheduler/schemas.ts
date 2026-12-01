import { z } from "zod";

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;
const time24hRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

export const busyTimeWindowSchema = z.object({
  start: z
    .string()
    .trim()
    .regex(time24hRegex, "Use HH:MM 24-hour format (e.g. 09:00)."),
  end: z
    .string()
    .trim()
    .regex(time24hRegex, "Use HH:MM 24-hour format (e.g. 15:00)."),
  label: z.string().trim().max(80, "Label must be 80 characters or fewer.").optional(),
});

export const fullDayConfigSchema = z.object({
  wakeTime: z
    .string()
    .trim()
    .regex(time24hRegex, "Wake time must use HH:MM format."),
  sleepTime: z
    .string()
    .trim()
    .regex(time24hRegex, "Sleep time must use HH:MM format."),
  collegeBlocks: z.array(busyTimeWindowSchema).max(12),
  meals: z.array(busyTimeWindowSchema).max(8),
  commitments: z.array(busyTimeWindowSchema).max(12),
  breakMinutes: z.number().int().min(0).max(30).optional(),
  maxSessionMinutes: z.number().int().min(15).max(90).optional(),
});

export const generateScheduleRequestSchema = z.object({
  availableHoursPerDay: z
    .number()
    .min(0, "Available hours cannot be negative.")
    .max(16, "Available hours cannot exceed 16 hours per day."),
  blockedDays: z
    .array(
      z
        .string()
        .trim()
        .regex(isoDateRegex, "Blocked days must use YYYY-MM-DD format.")
    )
    .max(90)
    .default([]),
  todayDate: z
    .string()
    .trim()
    .regex(isoDateRegex, "Today date must use YYYY-MM-DD format.")
    .optional(),
  maxSessionMinutes: z.number().int().min(20).max(90).optional(),
  fullDay: fullDayConfigSchema.optional(),
  saveToDb: z.boolean().default(true),
});

export const studySessionStatusValues = [
  "planned",
  "done",
  "missed",
  "rescheduled",
] as const;

export const updateStudySessionSchema = z.object({
  status: z.enum(studySessionStatusValues),
});

export const sessionActionValues = ["done", "missed", "skip", "planned"] as const;

export const sessionActionSchema = z.object({
  action: z.enum(sessionActionValues),
  localDate: z
    .string()
    .trim()
    .regex(isoDateRegex, "Local date must use YYYY-MM-DD format.")
    .optional(),
  todayDate: z
    .string()
    .trim()
    .regex(isoDateRegex, "Today date must use YYYY-MM-DD format.")
    .optional(),
  availableHoursPerDay: z.number().min(0).max(16).default(4),
  blockedDays: z
    .array(
      z
        .string()
        .trim()
        .regex(isoDateRegex, "Blocked days must use YYYY-MM-DD format.")
    )
    .max(90)
    .default([]),
  maxSessionMinutes: z.number().int().min(20).max(90).optional(),
  fullDay: fullDayConfigSchema.optional(),
});

export type GenerateScheduleRequest = z.infer<
  typeof generateScheduleRequestSchema
>;
export type UpdateStudySessionRequest = z.infer<
  typeof updateStudySessionSchema
>;
export type SessionActionRequest = z.infer<typeof sessionActionSchema>;
