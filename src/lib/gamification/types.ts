import type { TopicStatus } from "@/lib/db/types";

export interface StreakComputationInput {
  currentStreak: number;
  lastActiveDate: string | null;
  activityDate: string;
}

export interface SessionXpInput {
  plannedMinutes: number;
  difficulty: number;
  importance: number;
  currentStreak: number;
}

export interface TopicStatusTransitionInput {
  currentTopicStatus: TopicStatus;
  topicEstimatedMinutes: number;
  totalDoneMinutesForTopic: number;
  remainingPlannedSessionsForTopic: number;
}

export interface SessionCompletionRewardsInput {
  profile: {
    xp: number;
    streak: number;
    lastActiveDate: string | null;
  };
  session: {
    plannedMinutes: number;
    difficulty: number;
    importance: number;
  };
  topic: {
    status: TopicStatus;
    estimatedMinutes: number;
    totalDoneMinutesIncludingCurrent: number;
    remainingPlannedSessionsExcludingCurrent: number;
  };
  activityDate: string;
  completedMinutesBeforeToday?: number;
}

export interface SessionCompletionRewardsResult {
  xpEarned: number;
  dailyGoalBonusXp: number;
  nextXp: number;
  nextStreak: number;
  nextLastActiveDate: string;
  nextTopicStatus: TopicStatus;
  streakIncremented: boolean;
}

export interface LevelProgress {
  level: number;
  title: string;
  xpIntoLevel: number;
  xpForNextLevel: number;
  remainingToNextLevel: number;
  percent: number;
}

export interface UnlockedAchievementSummary {
  code: string;
  title: string;
  description: string;
  xpReward: number;
  category: "focus" | "streak" | "quiz" | "revision" | "milestone";
}
