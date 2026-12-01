import type { StudySessionStatus, TopicStatus } from "@/lib/db/types";

export type StudyPhase = "learn" | "revise" | "practice";

export interface SchedulerSubjectInput {
  id: string;
  name: string;
  examDate: string | null;
}

export interface SchedulerTopicInput {
  id: string;
  subjectId: string;
  subjectName: string;
  name: string;
  difficulty: number;
  importance: number;
  confidence: number;
  estimatedMinutes: number;
  status: TopicStatus;
}

export interface TopicPlannerInput {
  topics: SchedulerTopicInput[];
  subjects: SchedulerSubjectInput[];
  todayDate: string;
  availableHoursPerDay: number;
  blockedDays?: string[];
  maxSessionMinutes?: number;
}

export interface PlannedSession {
  id: string;
  date: string;
  subjectId: string;
  subjectName: string;
  topicId: string;
  topicName: string;
  plannedMinutes: number;
  phase: StudyPhase;
  priorityScore: number;
  partIndex: number;
  totalParts: number;
}

export interface DroppedTopicReport {
  topicId: string;
  topicName: string;
  subjectId: string;
  subjectName: string;
  reason: string;
  originalMinutes: number;
  plannedMinutesDropped: number;
  priorityScore: number;
}

export interface CompressedTopicReport {
  topicId: string;
  topicName: string;
  subjectId: string;
  subjectName: string;
  originalMinutes: number;
  scheduledMinutes: number;
}

export interface TopicPlannerResult {
  sessions: PlannedSession[];
  droppedTopics: DroppedTopicReport[];
  compressedTopics: CompressedTopicReport[];
  totalPlannedMinutes: number;
  totalAvailableMinutes: number;
  warnings: string[];
}

export interface BusyTimeWindow {
  start: string;
  end: string;
  label?: string;
}

export interface FullDayConfig {
  wakeTime: string;
  sleepTime: string;
  collegeBlocks: BusyTimeWindow[];
  meals: BusyTimeWindow[];
  commitments: BusyTimeWindow[];
  breakMinutes?: number;
  maxSessionMinutes?: number;
}

export interface FreeBlock {
  startMinute: number;
  endMinute: number;
  startTime: string;
  endTime: string;
  durationMinutes: number;
}

export interface PlacedStudySession extends PlannedSession {
  startTime: string;
  endTime: string;
  startMinute: number;
  endMinute: number;
}

export type TimelineBlockKind =
  | "study"
  | "break"
  | "college"
  | "meal"
  | "commitment"
  | "free";

export interface TimedFullDayBlock {
  id: string;
  date: string;
  startTime: string;
  endTime: string;
  startMinute: number;
  endMinute: number;
  durationMinutes: number;
  kind: TimelineBlockKind;
  label: string;
  subjectId?: string;
  subjectName?: string;
  topicId?: string;
  topicName?: string;
  phase?: StudyPhase;
  status?: StudySessionStatus;
}

export interface FullDayPlanResult {
  freeBlocks: FreeBlock[];
  totalFreeMinutesPerDay: number;
  placedSessions: PlacedStudySession[];
  unplacedSessions: PlannedSession[];
  dailyTimeline: Record<string, TimedFullDayBlock[]>;
}
