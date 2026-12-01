import { describe, expect, it } from "vitest";
import {
  buildSpacedRevisionEntries,
  computeConfidenceFromQuizScore,
  computeTopicPriorityScore,
  computeTopicStateAfterQuiz,
  filterDueRevisions,
  generateTopicPlan,
  identifyWeakTopics,
} from "@/lib/scheduler";

describe("spaced repetition scheduling", () => {
  it("creates +1, +3, +7, and +14 day revision entries when a topic completes", () => {
    const entries = buildSpacedRevisionEntries({
      topicId: "topic-1",
      userId: "user-1",
      completedDate: "2026-05-01",
    });

    expect(entries).toHaveLength(4);
    expect(entries.map((e) => e.interval_days)).toEqual([1, 3, 7, 14]);
    expect(entries.map((e) => e.due_date)).toEqual([
      "2026-05-02",
      "2026-05-04",
      "2026-05-08",
      "2026-05-15",
    ]);
    expect(entries.map((e) => e.stage)).toEqual([1, 2, 3, 4]);
    expect(entries.every((e) => e.done === false)).toBe(true);
  });

  it("skips intervals that already have incomplete revisions for the topic", () => {
    const entries = buildSpacedRevisionEntries({
      topicId: "topic-1",
      userId: "user-1",
      completedDate: "2026-05-01",
      existingRevisions: [
        { interval_days: 1, done: true },
        { interval_days: 3, done: false },
        { interval_days: 7, done: false },
      ],
    });

    expect(entries.map((e) => e.interval_days)).toEqual([1, 14]);
  });

  it("filters revisions due today or overdue and ignores future or completed items", () => {
    const revisions = [
      { id: "r1", dueDate: "2026-05-05", done: false, stage: 2 },
      { id: "r2", dueDate: "2026-05-03", done: false, stage: 1 },
      { id: "r3", dueDate: "2026-05-02", done: true, stage: 1 },
      { id: "r4", dueDate: "2026-05-06", done: false, stage: 3 },
      { id: "r5", dueDate: "2026-05-05", done: false, stage: 1 },
    ];

    const due = filterDueRevisions(revisions, "2026-05-05");
    expect(due.map((r) => r.id)).toEqual(["r2", "r5", "r1"]);
  });
});

describe("quiz confidence and weak topic feedback loop", () => {
  it("maps quiz score ratios deterministically to confidence 0..5", () => {
    expect(computeConfidenceFromQuizScore(0, 5)).toBe(0);
    expect(computeConfidenceFromQuizScore(1, 5)).toBe(1);
    expect(computeConfidenceFromQuizScore(2, 5)).toBe(2);
    expect(computeConfidenceFromQuizScore(3, 5)).toBe(3);
    expect(computeConfidenceFromQuizScore(4, 5)).toBe(4);
    expect(computeConfidenceFromQuizScore(5, 5)).toBe(5);
  });

  it("reopens a previously done topic when quiz score indicates weakness (< 60%)", () => {
    const weak = computeTopicStateAfterQuiz({
      currentStatus: "done",
      score: 1,
      total: 5,
    });
    expect(weak.nextConfidence).toBe(1);
    expect(weak.isWeak).toBe(true);
    expect(weak.nextStatus).toBe("in_progress");

    const strong = computeTopicStateAfterQuiz({
      currentStatus: "done",
      score: 4,
      total: 5,
    });
    expect(strong.nextConfidence).toBe(4);
    expect(strong.isWeak).toBe(false);
    expect(strong.nextStatus).toBe("done");
  });

  it("identifies weak topics, skips untouched zero-confidence topics, and feeds higher scheduler priority", () => {
    const weakList = identifyWeakTopics([
      {
        id: "t-untouched",
        name: "Brand New Untouched",
        subjectId: "s1",
        subjectName: "OS",
        difficulty: 5,
        importance: 5,
        confidence: 0,
        status: "pending",
        estimatedMinutes: 60,
        latestQuizScore: null,
        latestQuizTotal: null,
        attemptCount: 0,
      },
      {
        id: "t-weak",
        name: "Deadlock Avoidance",
        subjectId: "s1",
        subjectName: "OS",
        difficulty: 5,
        importance: 5,
        confidence: 1,
        status: "in_progress",
        estimatedMinutes: 60,
        latestQuizScore: 1,
        latestQuizTotal: 5,
        attemptCount: 1,
      },
      {
        id: "t-strong",
        name: "CPU Scheduling",
        subjectId: "s1",
        subjectName: "OS",
        difficulty: 3,
        importance: 3,
        confidence: 4,
        status: "done",
        estimatedMinutes: 60,
        latestQuizScore: 4,
        latestQuizTotal: 5,
        attemptCount: 1,
      },
    ]);

    expect(weakList.map((w) => w.id)).toEqual(["t-weak"]);
    expect(weakList[0].weakReason).toContain("1/5");

    // Verify weak confidence feeds directly into scheduler priority & active sessions
    const weakPriority = computeTopicPriorityScore({
      importance: 5,
      difficulty: 5,
      confidence: 1,
      daysUntilExam: 5,
    });
    const highConfPriority = computeTopicPriorityScore({
      importance: 5,
      difficulty: 5,
      confidence: 4,
      daysUntilExam: 5,
    });
    expect(weakPriority).toBeGreaterThan(highConfPriority);

    const replanned = generateTopicPlan({
      subjects: [{ id: "s1", name: "OS", examDate: "2026-05-06" }],
      topics: [
        {
          id: "t-weak",
          subjectId: "s1",
          subjectName: "OS",
          name: "Deadlock Avoidance",
          difficulty: 5,
          importance: 5,
          confidence: 1,
          status: "in_progress",
          estimatedMinutes: 60,
        },
      ],
      todayDate: "2026-05-01",
      availableHoursPerDay: 2,
    });

    expect(replanned.sessions.some((s) => s.topicId === "t-weak")).toBe(true);
  });
});
