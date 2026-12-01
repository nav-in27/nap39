import type { UnlockedAchievementSummary } from "./types.ts";

export interface AchievementEvaluationMetrics {
  completedSessionsCount: number;
  completedRevisionsCount: number;
  currentStreak: number;
  totalXp: number;
  hasQuiz80Plus: boolean;
  completedSubjectsCount: number;
  hasMetDailyGoal: boolean;
}

export interface AchievementDefinition extends UnlockedAchievementSummary {
  icon: "zap" | "flame" | "brain" | "book" | "trophy" | "check";
  requirementHint: string;
  isEligible: (metrics: AchievementEvaluationMetrics) => boolean;
}

/**
 * Table-driven achievement catalog.
 * Codes are persisted in `public.achievements (user_id, code)` once unlocked.
 */
export const ACHIEVEMENT_CATALOG: readonly AchievementDefinition[] = [
  {
    code: "FIRST_SESSION",
    title: "First Focus Block",
    description: "Complete your very first scheduled study session.",
    xpReward: 20,
    category: "focus",
    icon: "zap",
    requirementHint: "Complete 1 study session",
    isEligible: (m) => m.completedSessionsCount >= 1,
  },
  {
    code: "DAILY_GOAL_MET",
    title: "Daily Target Cleared",
    description: "Hit at least 90 minutes of completed study in a single day.",
    xpReward: 30,
    category: "focus",
    icon: "check",
    requirementHint: "Complete 90+ study mins in a day",
    isEligible: (m) => m.hasMetDailyGoal,
  },
  {
    code: "STREAK_3",
    title: "3-Day Momentum",
    description: "Study on 3 consecutive days without breaking your streak.",
    xpReward: 30,
    category: "streak",
    icon: "flame",
    requirementHint: "Reach a 3-day streak",
    isEligible: (m) => m.currentStreak >= 3,
  },
  {
    code: "STREAK_7",
    title: "7-Day Consistency",
    description: "Maintain a full 7-day daily study streak.",
    xpReward: 75,
    category: "streak",
    icon: "flame",
    requirementHint: "Reach a 7-day streak",
    isEligible: (m) => m.currentStreak >= 7,
  },
  {
    code: "FIRST_REVISION",
    title: "Memory Lock",
    description: "Complete your first +1/+3/+7/+14 spaced repetition reminder.",
    xpReward: 25,
    category: "revision",
    icon: "brain",
    requirementHint: "Finish 1 spaced revision",
    isEligible: (m) => m.completedRevisionsCount >= 1,
  },
  {
    code: "QUIZ_80",
    title: "Quiz Ace (80%+)",
    description: "Score 80% or higher on a 5-question topic quiz.",
    xpReward: 40,
    category: "quiz",
    icon: "trophy",
    requirementHint: "Score 80%+ on a topic quiz",
    isEligible: (m) => m.hasQuiz80Plus,
  },
  {
    code: "SUBJECT_COMPLETED",
    title: "Subject Conqueror",
    description: "Mark every topic in a subject Done or Revised.",
    xpReward: 100,
    category: "milestone",
    icon: "book",
    requirementHint: "Finish all topics in 1 subject",
    isEligible: (m) => m.completedSubjectsCount >= 1,
  },
  {
    code: "XP_500",
    title: "Scholar 500 XP",
    description: "Earn 500 cumulative XP across sessions, revisions, and quizzes.",
    xpReward: 50,
    category: "milestone",
    icon: "trophy",
    requirementHint: "Accumulate 500 total XP",
    isEligible: (m) => m.totalXp >= 500,
  },
];

export function evaluateEligibleAchievements(
  metrics: AchievementEvaluationMetrics,
  alreadyUnlockedCodes: ReadonlySet<string>
): UnlockedAchievementSummary[] {
  return ACHIEVEMENT_CATALOG.filter(
    (def) => !alreadyUnlockedCodes.has(def.code) && def.isEligible(metrics)
  ).map((def) => ({
    code: def.code,
    title: def.title,
    description: def.description,
    xpReward: def.xpReward,
    category: def.category,
  }));
}
