import type { RevisionInsert, TopicStatus } from "@/lib/db/types";
import { addDaysIso } from "./date-utils.ts";

export const SPACED_REPETITION_INTERVALS = [1, 3, 7, 14] as const;

export interface ExistingRevisionCheck {
  interval_days: number;
  done: boolean;
}

export interface RevisionWithTopicContext {
  id: string;
  topicId: string;
  topicName: string;
  subjectId: string;
  subjectName: string;
  dueDate: string;
  intervalDays: number;
  stage: number;
  done: boolean;
  confidence: number;
}

export interface WeakTopicCandidate {
  id: string;
  name: string;
  subjectId: string;
  subjectName: string;
  difficulty: number;
  importance: number;
  confidence: number;
  status: TopicStatus;
  estimatedMinutes: number;
  latestQuizScore: number | null;
  latestQuizTotal: number | null;
  attemptCount: number;
}

export interface WeakTopicReport extends WeakTopicCandidate {
  weakReason: string;
  urgencyRank: number;
}

/**
 * Generates `+1, +3, +7, +14` day spaced-repetition entries for a newly completed topic.
 * Any interval that already has an active (incomplete) revision row is skipped so
 * toggling topic completion remains idempotent.
 */
export function buildSpacedRevisionEntries(params: {
  topicId: string;
  userId: string;
  completedDate: string;
  existingRevisions?: ExistingRevisionCheck[];
}): RevisionInsert[] {
  const existingIncompleteIntervals = new Set(
    (params.existingRevisions ?? [])
      .filter((r) => !r.done)
      .map((r) => r.interval_days)
  );

  const entries: RevisionInsert[] = [];

  SPACED_REPETITION_INTERVALS.forEach((intervalDays, index) => {
    if (existingIncompleteIntervals.has(intervalDays)) {
      return;
    }

    entries.push({
      topic_id: params.topicId,
      user_id: params.userId,
      due_date: addDaysIso(params.completedDate, intervalDays),
      interval_days: intervalDays,
      stage: index + 1,
      done: false,
    });
  });

  return entries;
}

/**
 * Returns incomplete spaced revisions due on or before `todayDate`, ordered earliest due date first.
 */
export function filterDueRevisions<T extends { dueDate: string; done: boolean; stage: number }>(
  revisions: T[],
  todayDate: string
): T[] {
  return revisions
    .filter((rev) => !rev.done && rev.dueDate <= todayDate)
    .sort((a, b) => {
      if (a.dueDate !== b.dueDate) {
        return a.dueDate.localeCompare(b.dueDate);
      }
      return a.stage - b.stage;
    });
}

/**
 * Deterministic mapping from quiz score ratio (`0..1`) to topic confidence (`0..5`):
 *   >= 95% -> 5 | >= 75% -> 4 | >= 55% -> 3 | >= 35% -> 2 | >= 15% -> 1 | < 15% -> 0
 */
export function computeConfidenceFromQuizScore(
  score: number,
  total: number
): number {
  if (total <= 0) return 0;
  const clampedScore = Math.max(0, Math.min(total, score));
  const ratio = clampedScore / total;

  if (ratio >= 0.95) return 5;
  if (ratio >= 0.75) return 4;
  if (ratio >= 0.55) return 3;
  if (ratio >= 0.35) return 2;
  if (ratio >= 0.15) return 1;
  return 0;
}

/**
 * Updates topic confidence and status after a quiz attempt.
 * Topics scoring < 60% (`nextConfidence <= 2`) are marked weak (`isWeak: true`) and,
 * if previously marked `done` or `revised`, reopen to `in_progress` so the scheduler
 * automatically allocates study time for them again.
 */
export function computeTopicStateAfterQuiz(params: {
  currentStatus: TopicStatus;
  score: number;
  total: number;
}): {
  nextConfidence: number;
  nextStatus: TopicStatus;
  isWeak: boolean;
} {
  const nextConfidence = computeConfidenceFromQuizScore(
    params.score,
    params.total
  );
  const isWeak = nextConfidence <= 2;

  let nextStatus = params.currentStatus;
  if (
    isWeak &&
    (params.currentStatus === "done" || params.currentStatus === "revised")
  ) {
    nextStatus = "in_progress";
  }

  return {
    nextConfidence,
    nextStatus,
    isWeak,
  };
}

/**
 * Identifies topics needing further study ("Weak topics, study again"):
 * - Attempted a quiz with low confidence (`<= 2` / score < 60%), OR
 * - Explicitly low rated confidence (`1` or `2`).
 * Brand-new untouched topics defaulting to `confidence = 0` with no quiz attempts are excluded.
 */
export function identifyWeakTopics(
  candidates: WeakTopicCandidate[]
): WeakTopicReport[] {
  const weak: WeakTopicReport[] = [];

  for (const topic of candidates) {
    const hasAttempt = topic.attemptCount > 0;
    const lowQuiz =
      hasAttempt &&
      topic.latestQuizScore !== null &&
      topic.latestQuizTotal !== null &&
      topic.latestQuizTotal > 0 &&
      topic.latestQuizScore / topic.latestQuizTotal < 0.6;
    const lowConfidenceAfterWork =
      topic.confidence <= 2 && (hasAttempt || topic.confidence > 0);

    if (!lowQuiz && !lowConfidenceAfterWork) {
      continue;
    }

    const urgencyRank =
      topic.importance * topic.difficulty * (1 - topic.confidence / 5);

    const weakReason =
      hasAttempt &&
      topic.latestQuizScore !== null &&
      topic.latestQuizTotal !== null
        ? `Scored ${topic.latestQuizScore}/${topic.latestQuizTotal} on quiz (confidence ${topic.confidence}/5)`
        : `Low confidence (${topic.confidence}/5)`;

    weak.push({
      ...topic,
      weakReason,
      urgencyRank: Number(urgencyRank.toFixed(2)),
    });
  }

  return weak.sort((a, b) => {
    if (b.urgencyRank !== a.urgencyRank) {
      return b.urgencyRank - a.urgencyRank;
    }
    return a.confidence - b.confidence;
  });
}
