import type { StudySessionStatus } from "@/lib/db/types";
import { generateTopicPlan } from "./topic-planner.ts";
import type {
  CompressedTopicReport,
  DroppedTopicReport,
  SchedulerSubjectInput,
  SchedulerTopicInput,
  TopicPlannerResult,
} from "./types.ts";

export interface ExistingStudySessionInput {
  id: string;
  topicId: string;
  topicName: string;
  subjectId: string;
  subjectName: string;
  plannedDate: string;
  plannedMinutes: number;
  status: StudySessionStatus;
}

export interface SubjectDeltaReport {
  subjectId: string;
  subjectName: string;
  previousMinutes: number;
  newMinutes: number;
  deltaMinutes: number;
}

export interface RecalculationInput {
  subjects: SchedulerSubjectInput[];
  topics: SchedulerTopicInput[];
  existingSessions: ExistingStudySessionInput[];
  recalcStartDate: string;
  availableHoursPerDay: number;
  blockedDays?: string[];
  maxSessionMinutes?: number;
  triggerReason?: "missed" | "skip";
}

export interface RecalculationSummary {
  recalcStartDate: string;
  triggerReason: "missed" | "skip";
  missedSessionsCount: number;
  skippedSessionsCount: number;
  missedDates: string[];
  previousFutureMinutes: number;
  completedMinutesPreserved: number;
  newPlannedMinutes: number;
  compressedTopics: CompressedTopicReport[];
  droppedTopics: DroppedTopicReport[];
  subjectDeltas: SubjectDeltaReport[];
  summaryHeadline: string;
  explanationLines: string[];
}

export interface RecalculationResult {
  newPlan: TopicPlannerResult;
  summary: RecalculationSummary;
}

/**
 * Deterministically recalculates remaining study time after missed or skipped sessions.
 * Rather than blindly shifting missed tasks onto future days (which overflows deadlines),
 * completed session minutes are credited toward each topic and `generateTopicPlan` re-runs
 * from `recalcStartDate` onward, compressing or dropping lowest-priority work when tight.
 */
export function recalculatePlanAfterMiss(
  input: RecalculationInput
): RecalculationResult {
  const triggerReason = input.triggerReason ?? "missed";

  const missedSessions = input.existingSessions.filter(
    (s) => s.status === "missed"
  );
  const skippedSessions = input.existingSessions.filter(
    (s) => s.status === "rescheduled"
  );

  const missedDatesSet = new Set<string>();
  for (const s of missedSessions) {
    missedDatesSet.add(s.plannedDate);
  }

  const doneMinutesByTopic = new Map<string, number>();
  let completedMinutesPreserved = 0;
  let completedTopicsCount = 0;

  for (const s of input.existingSessions) {
    if (s.status === "done") {
      completedMinutesPreserved += s.plannedMinutes;
      doneMinutesByTopic.set(
        s.topicId,
        (doneMinutesByTopic.get(s.topicId) ?? 0) + s.plannedMinutes
      );
    }
  }

  const previousFutureBySubject = new Map<string, number>();
  let previousFutureMinutes = 0;
  for (const s of input.existingSessions) {
    if (s.status === "planned" && s.plannedDate >= input.recalcStartDate) {
      previousFutureMinutes += s.plannedMinutes;
      previousFutureBySubject.set(
        s.subjectId,
        (previousFutureBySubject.get(s.subjectId) ?? 0) + s.plannedMinutes
      );
    }
  }

  const adjustedTopics: SchedulerTopicInput[] = input.topics.map((topic) => {
    const doneMin = doneMinutesByTopic.get(topic.id) ?? 0;
    if (doneMin > 0) {
      completedTopicsCount += 1;
    }

    if (topic.status === "done" || topic.status === "revised") {
      return topic;
    }

    const remainingMin = Math.max(0, topic.estimatedMinutes - doneMin);
    if (remainingMin === 0) {
      return {
        ...topic,
        status: "done",
        estimatedMinutes: 0,
      };
    }

    return {
      ...topic,
      estimatedMinutes: remainingMin,
    };
  });

  const newPlan = generateTopicPlan({
    subjects: input.subjects,
    topics: adjustedTopics,
    todayDate: input.recalcStartDate,
    availableHoursPerDay: input.availableHoursPerDay,
    blockedDays: input.blockedDays,
    maxSessionMinutes: input.maxSessionMinutes,
  });

  const newMinutesBySubject = new Map<string, number>();
  for (const sess of newPlan.sessions) {
    newMinutesBySubject.set(
      sess.subjectId,
      (newMinutesBySubject.get(sess.subjectId) ?? 0) + sess.plannedMinutes
    );
  }

  const subjectDeltas: SubjectDeltaReport[] = input.subjects.map((subject) => {
    const previousMinutes = previousFutureBySubject.get(subject.id) ?? 0;
    const newMinutes = newMinutesBySubject.get(subject.id) ?? 0;
    return {
      subjectId: subject.id,
      subjectName: subject.name,
      previousMinutes,
      newMinutes,
      deltaMinutes: newMinutes - previousMinutes,
    };
  });

  const explanationLines: string[] = [
    `Recalculated remaining study time starting ${input.recalcStartDate} using ${input.availableHoursPerDay}h/day (${newPlan.totalAvailableMinutes}m total budget).`,
  ];

  if (completedMinutesPreserved > 0) {
    explanationLines.push(
      `Preserved ${completedMinutesPreserved}m of completed work across ${completedTopicsCount} ${completedTopicsCount === 1 ? "topic" : "topics"}.`
    );
  }

  for (const compressed of newPlan.compressedTopics) {
    explanationLines.push(
      `Compressed "${compressed.topicName}" (${compressed.subjectName}) from ${compressed.originalMinutes}m to ${compressed.scheduledMinutes}m to fit before the exam.`
    );
  }

  for (const dropped of newPlan.droppedTopics) {
    explanationLines.push(
      `Dropped "${dropped.topicName}" (${dropped.subjectName}, priority ${dropped.priorityScore.toFixed(1)}) — ${dropped.reason}.`
    );
  }

  for (const warning of newPlan.warnings) {
    explanationLines.push(warning);
  }

  const triggerWord =
    triggerReason === "skip" ? "skipping a session" : "missed session(s)";
  let summaryHeadline: string;

  if (
    newPlan.droppedTopics.length > 0 ||
    newPlan.compressedTopics.length > 0
  ) {
    summaryHeadline = `Plan recalculated from ${input.recalcStartDate} after ${triggerWord}: compressed ${newPlan.compressedTopics.length} topic(s) and dropped ${newPlan.droppedTopics.length} lower-priority topic(s) to protect critical exam prep.`;
  } else {
    summaryHeadline = `Plan recalculated from ${input.recalcStartDate} after ${triggerWord}: ${newPlan.sessions.length} study blocks re-balanced without dropping any topics.`;
  }

  return {
    newPlan,
    summary: {
      recalcStartDate: input.recalcStartDate,
      triggerReason,
      missedSessionsCount: missedSessions.length,
      skippedSessionsCount: skippedSessions.length,
      missedDates: Array.from(missedDatesSet).sort(),
      previousFutureMinutes,
      completedMinutesPreserved,
      newPlannedMinutes: newPlan.totalPlannedMinutes,
      compressedTopics: newPlan.compressedTopics,
      droppedTopics: newPlan.droppedTopics,
      subjectDeltas,
      summaryHeadline,
      explanationLines,
    },
  };
}
