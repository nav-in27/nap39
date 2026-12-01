import { describe, expect, it } from "vitest";
import {
  applySessionCompletionRewards,
  calculateDailyGoalBonusXp,
  calculateQuizXp,
  calculateRevisionXp,
  calculateSessionXp,
  computeNextStreak,
  computeTopicStatusOnSessionDone,
  DAILY_GOAL_BONUS_XP,
  formatLocalDateIso,
  getEffectiveStreak,
} from "@/lib/gamification";

describe("XP rules (session, revision, quiz score, daily goal)", () => {
  it("rewards session duration, difficulty, importance, and streak capped at 25", () => {
    const low = calculateSessionXp({
      plannedMinutes: 30,
      difficulty: 1,
      importance: 1,
      currentStreak: 0,
    });
    expect(low).toBe(15);

    const high = calculateSessionXp({
      plannedMinutes: 90, // 45
      difficulty: 5, // +20
      importance: 5, // +12
      currentStreak: 20, // capped at 25
    });
    expect(high).toBe(102);
  });

  it("awards revision XP scaled by spaced repetition interval", () => {
    expect(calculateRevisionXp(1)).toBe(17);
    expect(calculateRevisionXp(3)).toBe(21);
    expect(calculateRevisionXp(7)).toBe(29);
    expect(calculateRevisionXp(14)).toBe(43);
  });

  it("awards quiz XP from score ratio plus mastery bonus at 80%+", () => {
    expect(calculateQuizXp({ score: 0, total: 5 })).toBe(10);
    expect(calculateQuizXp({ score: 3, total: 5 })).toBe(34);
    expect(calculateQuizXp({ score: 4, total: 5 })).toBe(57); // 10 + 32 + 15 mastery
    expect(calculateQuizXp({ score: 5, total: 5 })).toBe(65); // 10 + 40 + 15 mastery
  });

  it("awards daily goal bonus XP only on the transition crossing 90 minutes in a day", () => {
    expect(
      calculateDailyGoalBonusXp({
        completedMinutesBeforeToday: 30,
        sessionMinutes: 45,
      })
    ).toBe(0);

    expect(
      calculateDailyGoalBonusXp({
        completedMinutesBeforeToday: 45,
        sessionMinutes: 45,
      })
    ).toBe(DAILY_GOAL_BONUS_XP);

    // Already passed 90 mins earlier today -> no duplicate daily bonus
    expect(
      calculateDailyGoalBonusXp({
        completedMinutesBeforeToday: 90,
        sessionMinutes: 60,
      })
    ).toBe(0);
  });
});

describe("local-date streak logic", () => {
  it("formats local calendar dates safely as YYYY-MM-DD", () => {
    const formatted = formatLocalDateIso(new Date(2026, 4, 7, 23, 45, 0));
    expect(formatted).toBe("2026-05-07");
  });

  it("starts streak at 1 when no previous activity exists", () => {
    expect(
      computeNextStreak({
        currentStreak: 0,
        lastActiveDate: null,
        activityDate: "2026-05-01",
      })
    ).toEqual({
      nextStreak: 1,
      nextLastActiveDate: "2026-05-01",
      streakIncremented: true,
    });
  });

  it("increments once per day on any completed session and ignores second session same day", () => {
    const firstToday = computeNextStreak({
      currentStreak: 3,
      lastActiveDate: "2026-05-01",
      activityDate: "2026-05-02",
    });
    expect(firstToday).toEqual({
      nextStreak: 4,
      nextLastActiveDate: "2026-05-02",
      streakIncremented: true,
    });

    const secondToday = computeNextStreak({
      currentStreak: firstToday.nextStreak,
      lastActiveDate: firstToday.nextLastActiveDate,
      activityDate: "2026-05-02",
    });
    expect(secondToday).toEqual({
      nextStreak: 4,
      nextLastActiveDate: "2026-05-02",
      streakIncremented: false,
    });
  });

  it("resets streak after a missed day and reports effective streak as 0 on stale local dates", () => {
    expect(
      getEffectiveStreak({
        storedStreak: 5,
        lastActiveDate: "2026-05-02",
        localDate: "2026-05-03",
      })
    ).toBe(5);

    expect(
      getEffectiveStreak({
        storedStreak: 5,
        lastActiveDate: "2026-05-02",
        localDate: "2026-05-04",
      })
    ).toBe(0);

    expect(
      computeNextStreak({
        currentStreak: 5,
        lastActiveDate: "2026-05-02",
        activityDate: "2026-05-04",
      })
    ).toEqual({
      nextStreak: 1,
      nextLastActiveDate: "2026-05-04",
      streakIncremented: false,
    });
  });

  it("preserves streak when logging a past missed/backfilled session", () => {
    expect(
      computeNextStreak({
        currentStreak: 7,
        lastActiveDate: "2026-05-08",
        activityDate: "2026-05-06",
      })
    ).toEqual({
      nextStreak: 7,
      nextLastActiveDate: "2026-05-08",
      streakIncremented: false,
    });
  });
});

describe("computeTopicStatusOnSessionDone & combined rewards", () => {
  it("transitions pending -> in_progress -> done -> revised cleanly", () => {
    expect(
      computeTopicStatusOnSessionDone({
        currentTopicStatus: "pending",
        topicEstimatedMinutes: 180,
        totalDoneMinutesForTopic: 60,
        remainingPlannedSessionsForTopic: 2,
      })
    ).toBe("in_progress");

    expect(
      computeTopicStatusOnSessionDone({
        currentTopicStatus: "in_progress",
        topicEstimatedMinutes: 180,
        totalDoneMinutesForTopic: 180,
        remainingPlannedSessionsForTopic: 1,
      })
    ).toBe("done");

    expect(
      computeTopicStatusOnSessionDone({
        currentTopicStatus: "done",
        topicEstimatedMinutes: 120,
        totalDoneMinutesForTopic: 180,
        remainingPlannedSessionsForTopic: 0,
      })
    ).toBe("revised");
  });

  it("computes combined session XP + daily goal bonus + streak + topic status", () => {
    const result = applySessionCompletionRewards({
      profile: {
        xp: 120,
        streak: 3,
        lastActiveDate: "2026-05-01",
      },
      session: {
        plannedMinutes: 60,
        difficulty: 4,
        importance: 5,
      },
      topic: {
        status: "pending",
        estimatedMinutes: 120,
        totalDoneMinutesIncludingCurrent: 60,
        remainingPlannedSessionsExcludingCurrent: 1,
      },
      activityDate: "2026-05-02",
      completedMinutesBeforeToday: 45, // 45 + 60 = 105 >= 90 -> +30 XP daily goal bonus!
    });

    // sessionXp (65) + dailyGoalBonusXp (30) = 95
    expect(result.nextStreak).toBe(4);
    expect(result.streakIncremented).toBe(true);
    expect(result.nextLastActiveDate).toBe("2026-05-02");
    expect(result.dailyGoalBonusXp).toBe(30);
    expect(result.xpEarned).toBe(95);
    expect(result.nextXp).toBe(215);
    expect(result.nextTopicStatus).toBe("in_progress");
  });
});
