import { describe, expect, it } from "vitest";
import {
  ACHIEVEMENT_CATALOG,
  computeLevelFromXp,
  evaluateEligibleAchievements,
} from "@/lib/gamification";

describe("table-driven achievements and levels", () => {
  it("computes user level progression deterministically", () => {
    expect(computeLevelFromXp(0)).toEqual({
      level: 1,
      title: "Focused Starter",
      xpIntoLevel: 0,
      xpForNextLevel: 250,
      remainingToNextLevel: 250,
      percent: 0,
    });

    const lvl3 = computeLevelFromXp(575);
    expect(lvl3.level).toBe(3);
    expect(lvl3.title).toBe("Deep-Work Tactician");
    expect(lvl3.xpIntoLevel).toBe(75);
    expect(lvl3.remainingToNextLevel).toBe(175);
  });

  it("evaluates achievement catalog codes cleanly and skips already unlocked codes", () => {
    expect(ACHIEVEMENT_CATALOG.length).toBeGreaterThanOrEqual(6);

    const firstUnlock = evaluateEligibleAchievements(
      {
        completedSessionsCount: 1,
        completedRevisionsCount: 0,
        currentStreak: 1,
        totalXp: 80,
        hasQuiz80Plus: false,
        completedSubjectsCount: 0,
        hasMetDailyGoal: false,
      },
      new Set()
    );

    expect(firstUnlock.map((a) => a.code)).toEqual(["FIRST_SESSION"]);

    // Subsequent evaluation with more milestones should NOT re-emit FIRST_SESSION
    const secondUnlock = evaluateEligibleAchievements(
      {
        completedSessionsCount: 12,
        completedRevisionsCount: 2,
        currentStreak: 7,
        totalXp: 610,
        hasQuiz80Plus: true,
        completedSubjectsCount: 1,
        hasMetDailyGoal: true,
      },
      new Set(["FIRST_SESSION"])
    );

    expect(secondUnlock.map((a) => a.code)).toEqual([
      "DAILY_GOAL_MET",
      "STREAK_3",
      "STREAK_7",
      "FIRST_REVISION",
      "QUIZ_80",
      "SUBJECT_COMPLETED",
      "XP_500",
    ]);
  });
});
