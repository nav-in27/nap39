export type {
  LevelProgress,
  SessionCompletionRewardsInput,
  SessionCompletionRewardsResult,
  SessionXpInput,
  StreakComputationInput,
  TopicStatusTransitionInput,
  UnlockedAchievementSummary,
} from "./types.ts";

export type {
  AchievementDefinition,
  AchievementEvaluationMetrics,
} from "./achievements.ts";

export {
  ACHIEVEMENT_CATALOG,
  evaluateEligibleAchievements,
} from "./achievements.ts";

export {
  applySessionCompletionRewards,
  calculateDailyGoalBonusXp,
  calculateQuizXp,
  calculateRevisionXp,
  calculateSessionXp,
  computeLevelFromXp,
  computeNextStreak,
  computeTopicStatusOnSessionDone,
  DAILY_GOAL_BONUS_XP,
  DAILY_GOAL_MINUTES,
  formatLocalDateIso,
  getEffectiveStreak,
  XP_PER_LEVEL,
} from "./streaks.ts";
