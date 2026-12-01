import type { TopicStatus } from "@/lib/db/types";
import { diffDaysIso } from "@/lib/scheduler/date-utils.ts";
import type {
  LevelProgress,
  SessionCompletionRewardsInput,
  SessionCompletionRewardsResult,
  SessionXpInput,
  StreakComputationInput,
  TopicStatusTransitionInput,
} from "./types.ts";

export const DAILY_GOAL_MINUTES = 90;
export const DAILY_GOAL_BONUS_XP = 30;
export const XP_PER_LEVEL = 250;

const LEVEL_TITLES = [
  "Focused Starter",
  "Consistent Scholar",
  "Deep-Work Tactician",
  "Exam Strategist",
  "Syllabus Master",
  "Peak Performer",
] as const;

/**
 * Formats a `Date` in the caller's LOCAL timezone as `"YYYY-MM-DD"`.
 * Used client-side so streaks respect midnight in the user's own timezone.
 */
export function formatLocalDateIso(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * XP Rule 1 — Study Session Completed:
 *   durationXp  = max(10, round(plannedMinutes / 2))        // 1 XP per 2 min, floor 10
 *   challengeXp = (difficulty - 1) * 5 + (importance - 1) * 3
 *   streakBonus = min(25, currentStreak * 2)                // +2 XP/day streak, capped at 25
 *   totalXp     = durationXp + challengeXp + streakBonus
 */
export function calculateSessionXp(input: SessionXpInput): number {
  const safeMinutes = Math.max(0, input.plannedMinutes);
  const clampedDiff = Math.max(1, Math.min(5, input.difficulty));
  const clampedImp = Math.max(1, Math.min(5, input.importance));
  const safeStreak = Math.max(0, input.currentStreak);

  const durationXp = Math.max(10, Math.round(safeMinutes / 2));
  const challengeXp = (clampedDiff - 1) * 5 + (clampedImp - 1) * 3;
  const streakBonus = Math.min(25, safeStreak * 2);

  return durationXp + challengeXp + streakBonus;
}

/**
 * XP Rule 2 — Spaced Revision Completed:
 *   revisionXp = 15 + intervalDays * 2
 * Longer retention intervals earn higher XP (+1d -> 17, +3d -> 21, +7d -> 29, +14d -> 43 XP).
 */
export function calculateRevisionXp(intervalDays: number): number {
  const safeInterval = Math.max(1, Math.min(60, Math.round(intervalDays)));
  return 15 + safeInterval * 2;
}

/**
 * XP Rule 3 — Topic Quiz Attempt Scored:
 *   baseXp      = 10
 *   accuracyXp  = round((score / total) * 40)                // 0..40 XP by score %
 *   masteryXp   = score / total >= 0.8 ? 15 : 0              // +15 XP bonus for 80%+
 */
export function calculateQuizXp(params: {
  score: number;
  total: number;
}): number {
  if (params.total <= 0) return 0;
  const clampedScore = Math.max(0, Math.min(params.total, params.score));
  const ratio = clampedScore / params.total;
  const accuracyXp = Math.round(ratio * 40);
  const masteryBonus = ratio >= 0.8 ? 15 : 0;
  return 10 + accuracyXp + masteryBonus;
}

/**
 * XP Rule 4 — Daily Goal Bonus (+30 XP once per local day):
 * Awarded when completing a study session pushes today's completed focus minutes
 * across `DAILY_GOAL_MINUTES` (90 minutes).
 */
export function calculateDailyGoalBonusXp(params: {
  completedMinutesBeforeToday: number;
  sessionMinutes: number;
  dailyGoalMinutes?: number;
}): number {
  const goal = params.dailyGoalMinutes ?? DAILY_GOAL_MINUTES;
  const before = Math.max(0, params.completedMinutesBeforeToday);
  const after = before + Math.max(0, params.sessionMinutes);
  return before < goal && after >= goal ? DAILY_GOAL_BONUS_XP : 0;
}

/**
 * Computes the user's display streak on `localDate`: if `lastActiveDate` is more than
 * 1 day behind `localDate`, the streak has broken and displays as 0 until restarted today.
 */
export function getEffectiveStreak(params: {
  storedStreak: number;
  lastActiveDate: string | null;
  localDate: string;
}): number {
  if (!params.lastActiveDate || params.storedStreak <= 0) return 0;
  const gap = diffDaysIso(params.lastActiveDate, params.localDate);
  if (gap > 1) return 0;
  return params.storedStreak;
}

/**
 * Updates daily streak deterministically based on local calendar day difference:
 * - No prior activity date -> streak starts at max(1, currentStreak).
 * - Same day (diff == 0)   -> keeps max(1, currentStreak), no double-increment.
 * - Next day (diff == 1)   -> increments currentStreak + 1.
 * - Gap > 1 day (diff > 1) -> resets streak to 1 after missed day(s).
 * - Past backfill (diff < 0) -> preserves currentStreak and later lastActiveDate.
 */
export function computeNextStreak(input: StreakComputationInput): {
  nextStreak: number;
  nextLastActiveDate: string;
  streakIncremented: boolean;
} {
  const safeCurrent = Math.max(0, input.currentStreak);

  if (!input.lastActiveDate) {
    const started = safeCurrent > 0 ? safeCurrent : 1;
    return {
      nextStreak: started,
      nextLastActiveDate: input.activityDate,
      streakIncremented: safeCurrent === 0,
    };
  }

  const dayDiff = diffDaysIso(input.lastActiveDate, input.activityDate);

  if (dayDiff === 0) {
    const maintained = Math.max(1, safeCurrent);
    return {
      nextStreak: maintained,
      nextLastActiveDate: input.lastActiveDate,
      streakIncremented: maintained > safeCurrent,
    };
  }

  if (dayDiff === 1) {
    return {
      nextStreak: safeCurrent + 1,
      nextLastActiveDate: input.activityDate,
      streakIncremented: true,
    };
  }

  if (dayDiff > 1) {
    return {
      nextStreak: 1,
      nextLastActiveDate: input.activityDate,
      streakIncremented: false,
    };
  }

  return {
    nextStreak: safeCurrent,
    nextLastActiveDate: input.lastActiveDate,
    streakIncremented: false,
  };
}

export function computeLevelFromXp(xp: number): LevelProgress {
  const safeXp = Math.max(0, Math.floor(xp));
  const levelIndex = Math.floor(safeXp / XP_PER_LEVEL);
  const level = levelIndex + 1;
  const xpIntoLevel = safeXp % XP_PER_LEVEL;
  const remainingToNextLevel = XP_PER_LEVEL - xpIntoLevel;
  const percent = Math.round((xpIntoLevel / XP_PER_LEVEL) * 100);
  const title =
    LEVEL_TITLES[Math.min(LEVEL_TITLES.length - 1, levelIndex)];

  return {
    level,
    title,
    xpIntoLevel,
    xpForNextLevel: XP_PER_LEVEL,
    remainingToNextLevel,
    percent,
  };
}

export function computeTopicStatusOnSessionDone(
  input: TopicStatusTransitionInput
): TopicStatus {
  if (input.currentTopicStatus === "revised") {
    return "revised";
  }

  if (input.currentTopicStatus === "done") {
    return "revised";
  }

  const reachedEstimate =
    input.topicEstimatedMinutes > 0 &&
    input.totalDoneMinutesForTopic >= input.topicEstimatedMinutes;

  if (input.remainingPlannedSessionsForTopic <= 0 || reachedEstimate) {
    return "done";
  }

  return "in_progress";
}

export function applySessionCompletionRewards(
  input: SessionCompletionRewardsInput
): SessionCompletionRewardsResult {
  const streakResult = computeNextStreak({
    currentStreak: input.profile.streak,
    lastActiveDate: input.profile.lastActiveDate,
    activityDate: input.activityDate,
  });

  const sessionXp = calculateSessionXp({
    plannedMinutes: input.session.plannedMinutes,
    difficulty: input.session.difficulty,
    importance: input.session.importance,
    currentStreak: streakResult.nextStreak,
  });

  const dailyGoalBonusXp = calculateDailyGoalBonusXp({
    completedMinutesBeforeToday: input.completedMinutesBeforeToday ?? 0,
    sessionMinutes: input.session.plannedMinutes,
  });

  const xpEarned = sessionXp + dailyGoalBonusXp;

  const nextTopicStatus = computeTopicStatusOnSessionDone({
    currentTopicStatus: input.topic.status,
    topicEstimatedMinutes: input.topic.estimatedMinutes,
    totalDoneMinutesForTopic: input.topic.totalDoneMinutesIncludingCurrent,
    remainingPlannedSessionsForTopic:
      input.topic.remainingPlannedSessionsExcludingCurrent,
  });

  return {
    xpEarned,
    dailyGoalBonusXp,
    nextXp: Math.max(0, input.profile.xp) + xpEarned,
    nextStreak: streakResult.nextStreak,
    nextLastActiveDate: streakResult.nextLastActiveDate,
    nextTopicStatus,
    streakIncremented: streakResult.streakIncremented,
  };
}
