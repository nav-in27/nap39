import { describe, expect, it } from "vitest";
import {
  recalculatePlanAfterMiss,
  type ExistingStudySessionInput,
  type SchedulerSubjectInput,
  type SchedulerTopicInput,
} from "@/lib/scheduler";

function makeTopic(
  overrides: Partial<SchedulerTopicInput> & Pick<SchedulerTopicInput, "id" | "subjectId">
): SchedulerTopicInput {
  return {
    subjectName: overrides.subjectName ?? "Algorithms",
    name: overrides.name ?? `Topic ${overrides.id}`,
    difficulty: overrides.difficulty ?? 3,
    importance: overrides.importance ?? 3,
    confidence: overrides.confidence ?? 1,
    estimatedMinutes: overrides.estimatedMinutes ?? 90,
    status: overrides.status ?? "pending",
    ...overrides,
  };
}

describe("recalculatePlanAfterMiss", () => {
  it("recalculates cleanly after a missed day mid-plan and preserves completed work", () => {
    const subjects: SchedulerSubjectInput[] = [
      { id: "sub-1", name: "Operating Systems", examDate: "2026-05-07" },
    ];
    const topics: SchedulerTopicInput[] = [
      makeTopic({
        id: "t-done-part",
        subjectId: "sub-1",
        subjectName: "Operating Systems",
        name: "Process Scheduling",
        importance: 5,
        difficulty: 4,
        estimatedMinutes: 120,
        status: "in_progress",
      }),
      makeTopic({
        id: "t-crit",
        subjectId: "sub-1",
        subjectName: "Operating Systems",
        name: "Virtual Memory & Paging",
        importance: 5,
        difficulty: 5,
        confidence: 0,
        estimatedMinutes: 180,
      }),
      makeTopic({
        id: "t-low",
        subjectId: "sub-1",
        subjectName: "Operating Systems",
        name: "Device I/O History",
        importance: 1,
        difficulty: 1,
        confidence: 4,
        estimatedMinutes: 180,
      }),
    ];

    const existingSessions: ExistingStudySessionInput[] = [
      {
        id: "s-1",
        topicId: "t-done-part",
        topicName: "Process Scheduling",
        subjectId: "sub-1",
        subjectName: "Operating Systems",
        plannedDate: "2026-05-01",
        plannedMinutes: 60,
        status: "done",
      },
      {
        id: "s-2",
        topicId: "t-crit",
        topicName: "Virtual Memory & Paging",
        subjectId: "sub-1",
        subjectName: "Operating Systems",
        plannedDate: "2026-05-02",
        plannedMinutes: 120,
        status: "missed", // Missed Day 2 mid-plan!
      },
      {
        id: "s-3",
        topicId: "t-low",
        topicName: "Device I/O History",
        subjectId: "sub-1",
        subjectName: "Operating Systems",
        plannedDate: "2026-05-03",
        plannedMinutes: 180,
        status: "planned",
      },
    ];

    // Recalculate from 2026-05-03 onward (days: May 3, 4, 5, 6 = 4 days before May 7 exam)
    // At 2 hrs/day -> 480 total minutes with final 20% reserved for revise/practice
    const result = recalculatePlanAfterMiss({
      subjects,
      topics,
      existingSessions,
      recalcStartDate: "2026-05-03",
      availableHoursPerDay: 2,
    });

    expect(result.summary.missedSessionsCount).toBe(1);
    expect(result.summary.missedDates).toEqual(["2026-05-02"]);
    expect(result.summary.completedMinutesPreserved).toBe(60);

    // Every new session stays strictly on/before 2026-05-06 (exam is 2026-05-07)
    for (const s of result.newPlan.sessions) {
      expect(s.date >= "2026-05-03").toBe(true);
      expect(s.date <= "2026-05-06").toBe(true);
    }

    // "Process Scheduling" only needed 60 more learn mins (120 - 60 done)
    const schedLearnMins = result.newPlan.sessions
      .filter((s) => s.topicId === "t-done-part" && s.phase === "learn")
      .reduce((sum, s) => sum + s.plannedMinutes, 0);
    expect(schedLearnMins).toBeLessThanOrEqual(60);

    // High priority "Virtual Memory" must remain scheduled
    expect(
      result.newPlan.sessions.some((s) => s.topicId === "t-crit")
    ).toBe(true);
    expect(result.summary.explanationLines.length).toBeGreaterThan(0);
  });

  it("compresses or drops low-priority topics after missing multiple days", () => {
    const subjects: SchedulerSubjectInput[] = [
      { id: "sub-1", name: "DBMS", examDate: "2026-05-07" },
    ];
    const topics: SchedulerTopicInput[] = [
      makeTopic({
        id: "t-high",
        subjectId: "sub-1",
        subjectName: "DBMS",
        name: "Transactions & Concurrency",
        importance: 5,
        difficulty: 5,
        confidence: 0,
        estimatedMinutes: 180,
      }),
      makeTopic({
        id: "t-med",
        subjectId: "sub-1",
        subjectName: "DBMS",
        name: "SQL Joins & Views",
        importance: 4,
        difficulty: 3,
        confidence: 1,
        estimatedMinutes: 120,
      }),
      makeTopic({
        id: "t-low",
        subjectId: "sub-1",
        subjectName: "DBMS",
        name: "Legacy Hierarchical Model",
        importance: 1,
        difficulty: 1,
        confidence: 4,
        estimatedMinutes: 180,
      }),
    ];

    const existingSessions: ExistingStudySessionInput[] = [
      {
        id: "m-1",
        topicId: "t-high",
        topicName: "Transactions & Concurrency",
        subjectId: "sub-1",
        subjectName: "DBMS",
        plannedDate: "2026-05-01",
        plannedMinutes: 120,
        status: "missed",
      },
      {
        id: "m-2",
        topicId: "t-med",
        topicName: "SQL Joins & Views",
        subjectId: "sub-1",
        subjectName: "DBMS",
        plannedDate: "2026-05-02",
        plannedMinutes: 120,
        status: "missed",
      },
      {
        id: "m-3",
        topicId: "t-low",
        topicName: "Legacy Hierarchical Model",
        subjectId: "sub-1",
        subjectName: "DBMS",
        plannedDate: "2026-05-03",
        plannedMinutes: 120,
        status: "missed",
      },
    ];

    // Missed May 1-3 -> only May 4, 5, 6 left at 2 hrs/day (360 min total, learn budget = 240 min)
    const result = recalculatePlanAfterMiss({
      subjects,
      topics,
      existingSessions,
      recalcStartDate: "2026-05-04",
      availableHoursPerDay: 2,
    });

    expect(result.summary.missedSessionsCount).toBe(3);
    expect(result.summary.missedDates).toEqual([
      "2026-05-01",
      "2026-05-02",
      "2026-05-03",
    ]);

    // Low priority topic must be dropped or compressed rather than dropping t-high
    const scheduledIds = new Set(result.newPlan.sessions.map((s) => s.topicId));
    expect(scheduledIds.has("t-high")).toBe(true);
    expect(
      result.summary.droppedTopics.length +
        result.summary.compressedTopics.length
    ).toBeGreaterThan(0);

    const lowDroppedOrCompressed =
      result.summary.droppedTopics.some((d) => d.topicId === "t-low") ||
      result.summary.compressedTopics.some((c) => c.topicId === "t-low");
    expect(lowDroppedOrCompressed).toBe(true);
    expect(result.summary.summaryHeadline).toContain("recalculated");
  });

  it("handles exam tomorrow after missing a week without overflowing exam deadline", () => {
    const subjects: SchedulerSubjectInput[] = [
      { id: "sub-1", name: "Computer Networks", examDate: "2026-05-09" },
    ];
    const topics: SchedulerTopicInput[] = [
      makeTopic({
        id: "t-must",
        subjectId: "sub-1",
        subjectName: "Computer Networks",
        name: "TCP Congestion Control",
        importance: 5,
        difficulty: 5,
        confidence: 0,
        estimatedMinutes: 180,
      }),
      makeTopic({
        id: "t-sec",
        subjectId: "sub-1",
        subjectName: "Computer Networks",
        name: "Subnetting & CIDR",
        importance: 4,
        difficulty: 3,
        confidence: 2,
        estimatedMinutes: 120,
      }),
      makeTopic({
        id: "t-trivial",
        subjectId: "sub-1",
        subjectName: "Computer Networks",
        name: "OSI Cables History",
        importance: 1,
        difficulty: 1,
        confidence: 4,
        estimatedMinutes: 120,
      }),
    ];

    // Missed 7 consecutive days May 1 .. May 7; today is May 8 and exam is tomorrow (May 9)!
    const existingSessions: ExistingStudySessionInput[] = Array.from(
      { length: 7 },
      (_, i) => ({
        id: `missed-${i}`,
        topicId: i % 2 === 0 ? "t-must" : "t-sec",
        topicName: i % 2 === 0 ? "TCP Congestion Control" : "Subnetting & CIDR",
        subjectId: "sub-1",
        subjectName: "Computer Networks",
        plannedDate: `2026-05-0${i + 1}`,
        plannedMinutes: 90,
        status: "missed" as const,
      })
    );

    // 4 hrs available today (2026-05-08) = 240 min max before May 9 exam
    const result = recalculatePlanAfterMiss({
      subjects,
      topics,
      existingSessions,
      recalcStartDate: "2026-05-08",
      availableHoursPerDay: 4,
    });

    expect(result.summary.missedSessionsCount).toBe(7);
    expect(result.newPlan.sessions.length).toBeGreaterThan(0);

    // Never schedules on or past exam date (2026-05-09)!
    for (const sess of result.newPlan.sessions) {
      expect(sess.date).toBe("2026-05-08");
    }

    // Total day load respects 240 min cap
    expect(result.newPlan.totalPlannedMinutes).toBeLessThanOrEqual(240);

    // Highest-priority topic gets scheduled; lowest-priority work is compressed/dropped
    expect(
      result.newPlan.sessions.some((s) => s.topicId === "t-must")
    ).toBe(true);
    expect(result.summary.droppedTopics.some((d) => d.topicId === "t-trivial")).toBe(
      true
    );
    expect(
      result.summary.explanationLines.some((line) => line.includes("Dropped"))
    ).toBe(true);
  });
});
