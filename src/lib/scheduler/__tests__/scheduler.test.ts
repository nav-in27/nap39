import { describe, expect, it } from "vitest";
import {
  computeFreeBlocks,
  computeTopicPriorityScore,
  generateFullDayPlan,
  generateTopicPlan,
  type FullDayConfig,
  type SchedulerSubjectInput,
  type SchedulerTopicInput,
} from "@/lib/scheduler";

function makeTopic(
  overrides: Partial<SchedulerTopicInput> & Pick<SchedulerTopicInput, "id" | "subjectId">
): SchedulerTopicInput {
  return {
    subjectName: overrides.subjectName ?? "Subject",
    name: overrides.name ?? `Topic ${overrides.id}`,
    difficulty: overrides.difficulty ?? 3,
    importance: overrides.importance ?? 3,
    confidence: overrides.confidence ?? 1,
    estimatedMinutes: overrides.estimatedMinutes ?? 60,
    status: overrides.status ?? "pending",
    ...overrides,
  };
}

describe("computeTopicPriorityScore", () => {
  it("computes importance * difficulty * (1 - confidence/5) with urgency boost", () => {
    const score = computeTopicPriorityScore({
      importance: 4,
      difficulty: 5,
      confidence: 0,
      daysUntilExam: 10,
    });
    // base = 4 * 5 * 1 = 20; urgencyBoost = 1 + 1.5/10 = 1.15 -> 23
    expect(score).toBe(23);
  });

  it("reduces priority as confidence reaches 5", () => {
    const lowConf = computeTopicPriorityScore({
      importance: 5,
      difficulty: 5,
      confidence: 1,
      daysUntilExam: 5,
    });
    const highConf = computeTopicPriorityScore({
      importance: 5,
      difficulty: 5,
      confidence: 4,
      daysUntilExam: 5,
    });
    const mastered = computeTopicPriorityScore({
      importance: 5,
      difficulty: 5,
      confidence: 5,
      daysUntilExam: 5,
    });

    expect(lowConf).toBeGreaterThan(highConf);
    expect(mastered).toBe(0);
  });

  it("boosts priority significantly as the exam gets closer", () => {
    const farExam = computeTopicPriorityScore({
      importance: 3,
      difficulty: 3,
      confidence: 2,
      daysUntilExam: 30,
    });
    const imminentExam = computeTopicPriorityScore({
      importance: 3,
      difficulty: 3,
      confidence: 2,
      daysUntilExam: 1,
    });

    expect(imminentExam).toBeGreaterThan(farExam * 2);
  });
});

describe("generateTopicPlan", () => {
  it("splits long topics (<= 90 min), fills daily capacity, interleaves subjects, and reserves last ~20% for revise/practice", () => {
    const subjects: SchedulerSubjectInput[] = [
      { id: "sub-a", name: "Algorithms", examDate: "2026-05-11" }, // 10 days from 2026-05-01
      { id: "sub-b", name: "Databases", examDate: "2026-05-11" },
    ];

    const topics: SchedulerTopicInput[] = [
      makeTopic({
        id: "t-a1",
        subjectId: "sub-a",
        subjectName: "Algorithms",
        name: "Dynamic Programming",
        difficulty: 5,
        importance: 5,
        confidence: 0,
        estimatedMinutes: 180,
      }),
      makeTopic({
        id: "t-b1",
        subjectId: "sub-b",
        subjectName: "Databases",
        name: "B+ Trees & Indexing",
        difficulty: 4,
        importance: 5,
        confidence: 1,
        estimatedMinutes: 150,
      }),
      makeTopic({
        id: "t-a2",
        subjectId: "sub-a",
        subjectName: "Algorithms",
        name: "Graph Shortest Paths",
        difficulty: 4,
        importance: 4,
        confidence: 1,
        estimatedMinutes: 120,
      }),
      makeTopic({
        id: "t-done",
        subjectId: "sub-a",
        subjectName: "Algorithms",
        name: "Asymptotic Notation",
        status: "done",
        estimatedMinutes: 60,
      }),
    ];

    const result = generateTopicPlan({
      topics,
      subjects,
      todayDate: "2026-05-01",
      availableHoursPerDay: 3, // 180 min/day
      maxSessionMinutes: 90,
    });

    expect(result.droppedTopics).toHaveLength(0);
    expect(result.sessions.length).toBeGreaterThan(0);

    // Every individual session respects maxSessionMinutes (<= 90m)
    for (const s of result.sessions) {
      expect(s.plannedMinutes).toBeLessThanOrEqual(90);
      expect(s.topicId).not.toBe("t-done");
    }

    // No single day exceeds available capacity (180 min)
    const minutesByDate = new Map<string, number>();
    for (const s of result.sessions) {
      minutesByDate.set(
        s.date,
        (minutesByDate.get(s.date) ?? 0) + s.plannedMinutes
      );
    }
    for (const total of minutesByDate.values()) {
      expect(total).toBeLessThanOrEqual(180);
    }

    // Both subjects appear in the early learn phase (interleaving)
    const firstDaySubjects = new Set(
      result.sessions
        .filter((s) => s.date === "2026-05-01")
        .map((s) => s.subjectId)
    );
    expect(firstDaySubjects.size).toBe(2);

    // Last ~20% (days 9 and 10 -> 2026-05-09 & 2026-05-10) should contain revise and practice phases
    const phases = new Set(result.sessions.map((s) => s.phase));
    expect(phases.has("learn")).toBe(true);
    expect(phases.has("revise")).toBe(true);
    expect(phases.has("practice")).toBe(true);

    const latePhases = new Set(
      result.sessions
        .filter((s) => s.date >= "2026-05-09")
        .map((s) => s.phase)
    );
    expect(latePhases.has("learn")).toBe(false);
    expect(
      latePhases.has("revise") || latePhases.has("practice")
    ).toBe(true);
  });

  it("skips blocked days completely", () => {
    const result = generateTopicPlan({
      subjects: [{ id: "sub-1", name: "OS", examDate: "2026-05-06" }],
      topics: [
        makeTopic({
          id: "t-1",
          subjectId: "sub-1",
          subjectName: "OS",
          estimatedMinutes: 120,
        }),
      ],
      todayDate: "2026-05-01",
      availableHoursPerDay: 2,
      blockedDays: ["2026-05-02", "2026-05-03"],
    });

    const dates = new Set(result.sessions.map((s) => s.date));
    expect(dates.has("2026-05-02")).toBe(false);
    expect(dates.has("2026-05-03")).toBe(false);
    expect(result.sessions.length).toBeGreaterThan(0);
  });

  it("edge case: not enough time compresses first and drops lowest priority topics with report", () => {
    const subjects: SchedulerSubjectInput[] = [
      { id: "sub-1", name: "DBMS", examDate: "2026-05-04" }, // 3 days before exam (day 1-3)
    ];
    // 3 days * 2 hrs = 360 total min; with 1 day reserved for revise/practice -> 240 learn min max
    const topics: SchedulerTopicInput[] = [
      makeTopic({
        id: "high",
        subjectId: "sub-1",
        subjectName: "DBMS",
        name: "Transactions & ACID",
        importance: 5,
        difficulty: 5,
        confidence: 0,
        estimatedMinutes: 180,
      }),
      makeTopic({
        id: "medium",
        subjectId: "sub-1",
        subjectName: "DBMS",
        name: "Query Optimization",
        importance: 4,
        difficulty: 4,
        confidence: 1,
        estimatedMinutes: 120,
      }),
      makeTopic({
        id: "low",
        subjectId: "sub-1",
        subjectName: "DBMS",
        name: "Legacy Network Model",
        importance: 1,
        difficulty: 1,
        confidence: 4,
        estimatedMinutes: 180,
      }),
    ];

    const result = generateTopicPlan({
      subjects,
      topics,
      todayDate: "2026-05-01",
      availableHoursPerDay: 2,
    });

    // High-priority topic must survive; lowest priority gets compressed or dropped
    const scheduledIds = new Set(result.sessions.map((s) => s.topicId));
    expect(scheduledIds.has("high")).toBe(true);
    expect(
      result.droppedTopics.length + result.compressedTopics.length
    ).toBeGreaterThan(0);

    const droppedIds = new Set(result.droppedTopics.map((d) => d.topicId));
    const compressedIds = new Set(result.compressedTopics.map((c) => c.topicId));
    expect(droppedIds.has("low") || compressedIds.has("low")).toBe(true);
  });

  it("edge case: exam within 1-2 days produces learn + revise/practice plan cleanly", () => {
    const oneDayPlan = generateTopicPlan({
      subjects: [{ id: "sub-1", name: "CN", examDate: "2026-05-02" }],
      topics: [
        makeTopic({
          id: "t-cn",
          subjectId: "sub-1",
          subjectName: "CN",
          name: "TCP Congestion Control",
          estimatedMinutes: 90,
        }),
      ],
      todayDate: "2026-05-01",
      availableHoursPerDay: 3,
    });

    expect(oneDayPlan.sessions.length).toBeGreaterThan(0);
    expect(oneDayPlan.sessions.every((s) => s.date === "2026-05-01")).toBe(true);

    const twoDayPlan = generateTopicPlan({
      subjects: [{ id: "sub-1", name: "CN", examDate: "2026-05-03" }],
      topics: [
        makeTopic({
          id: "t-cn-2",
          subjectId: "sub-1",
          subjectName: "CN",
          name: "Routing Protocols",
          estimatedMinutes: 90,
        }),
      ],
      todayDate: "2026-05-01",
      availableHoursPerDay: 2,
    });

    const phases = new Set(twoDayPlan.sessions.map((s) => s.phase));
    expect(phases.has("learn")).toBe(true);
    expect(phases.has("revise") || phases.has("practice")).toBe(true);
  });

  it("edge case: multiple exams on close dates prioritize sooner exam and interleave cleanly", () => {
    const subjects: SchedulerSubjectInput[] = [
      { id: "sub-early", name: "Math III", examDate: "2026-05-04" },
      { id: "sub-next", name: "Compiler Design", examDate: "2026-05-06" },
    ];
    const topics: SchedulerTopicInput[] = [
      makeTopic({
        id: "t-early",
        subjectId: "sub-early",
        subjectName: "Math III",
        name: "Laplace Transforms",
        importance: 4,
        difficulty: 4,
        confidence: 1,
        estimatedMinutes: 120,
      }),
      makeTopic({
        id: "t-next",
        subjectId: "sub-next",
        subjectName: "Compiler Design",
        name: "LR Parsing",
        importance: 4,
        difficulty: 4,
        confidence: 1,
        estimatedMinutes: 120,
      }),
    ];

    const result = generateTopicPlan({
      subjects,
      topics,
      todayDate: "2026-05-01",
      availableHoursPerDay: 3,
    });

    const firstSession = result.sessions[0];
    expect(firstSession.subjectId).toBe("sub-early");

    const scheduledSubjects = new Set(result.sessions.map((s) => s.subjectId));
    expect(scheduledSubjects.has("sub-early")).toBe(true);
    expect(scheduledSubjects.has("sub-next")).toBe(true);

    // Early subject should never have sessions scheduled after its own exam date - 1
    for (const s of result.sessions) {
      if (s.subjectId === "sub-early") {
        expect(s.date <= "2026-05-03").toBe(true);
      }
      if (s.subjectId === "sub-next") {
        expect(s.date <= "2026-05-05").toBe(true);
      }
    }
  });

  it("edge case: zero available hours returns empty sessions, warnings, and reports dropped topics", () => {
    const result = generateTopicPlan({
      subjects: [{ id: "sub-1", name: "Physics", examDate: "2026-05-05" }],
      topics: [
        makeTopic({
          id: "t-1",
          subjectId: "sub-1",
          subjectName: "Physics",
          name: "Quantum Mechanics",
          estimatedMinutes: 90,
        }),
      ],
      todayDate: "2026-05-01",
      availableHoursPerDay: 0,
    });

    expect(result.sessions).toHaveLength(0);
    expect(result.totalAvailableMinutes).toBe(0);
    expect(result.warnings.length).toBeGreaterThan(0);
    expect(result.droppedTopics).toHaveLength(1);
    expect(result.droppedTopics[0].topicId).toBe("t-1");
  });

  it("edge case: all active days before exam are blocked reports dropped topics", () => {
    const result = generateTopicPlan({
      subjects: [{ id: "sub-1", name: "Physics", examDate: "2026-05-03" }],
      topics: [
        makeTopic({
          id: "t-1",
          subjectId: "sub-1",
          subjectName: "Physics",
          estimatedMinutes: 60,
        }),
      ],
      todayDate: "2026-05-01",
      availableHoursPerDay: 3,
      blockedDays: ["2026-05-01", "2026-05-02"],
    });

    expect(result.sessions).toHaveLength(0);
    expect(result.warnings.length).toBeGreaterThan(0);
    expect(result.droppedTopics).toHaveLength(1);
  });
});

describe("Full-Day Planner", () => {
  const sampleConfig: FullDayConfig = {
    wakeTime: "07:00",
    sleepTime: "23:00",
    collegeBlocks: [{ start: "09:00", end: "15:00", label: "Classes & Lab" }],
    meals: [
      { start: "08:00", end: "08:30", label: "Breakfast" },
      { start: "12:30", end: "13:15", label: "Lunch" }, // overlaps college block
      { start: "20:00", end: "20:45", label: "Dinner" },
    ],
    commitments: [{ start: "17:30", end: "18:30", label: "Gym" }],
    breakMinutes: 10,
    maxSessionMinutes: 90,
  };

  it("computeFreeBlocks subtracts and merges overlapping busy intervals cleanly", () => {
    const { freeBlocks } = computeFreeBlocks(sampleConfig);

    expect(freeBlocks).toEqual([
      {
        startMinute: 420,
        endMinute: 480,
        startTime: "07:00",
        endTime: "08:00",
        durationMinutes: 60,
      },
      {
        startMinute: 510,
        endMinute: 540,
        startTime: "08:30",
        endTime: "09:00",
        durationMinutes: 30,
      },
      {
        startMinute: 900,
        endMinute: 1050,
        startTime: "15:00",
        endTime: "17:30",
        durationMinutes: 150,
      },
      {
        startMinute: 1110,
        endMinute: 1200,
        startTime: "18:30",
        endTime: "20:00",
        durationMinutes: 90,
      },
      {
        startMinute: 1245,
        endMinute: 1380,
        startTime: "20:45",
        endTime: "23:00",
        durationMinutes: 135,
      },
    ]);
  });

  it("places sessions into free blocks with short breaks and enforces <= 90 minute study blocks", () => {
    const plan = generateTopicPlan({
      subjects: [{ id: "sub-1", name: "DBMS", examDate: "2026-05-03" }],
      topics: [
        makeTopic({
          id: "t-1",
          subjectId: "sub-1",
          subjectName: "DBMS",
          name: "Normalization",
          estimatedMinutes: 180,
        }),
        makeTopic({
          id: "t-2",
          subjectId: "sub-1",
          subjectName: "DBMS",
          name: "Indexing & B-Trees",
          estimatedMinutes: 60,
        }),
      ],
      todayDate: "2026-05-01",
      availableHoursPerDay: 4,
    });

    const fullDay = generateFullDayPlan(plan.sessions, sampleConfig);

    expect(fullDay.placedSessions.length).toBeGreaterThan(0);
    for (const placed of fullDay.placedSessions) {
      expect(placed.plannedMinutes).toBeLessThanOrEqual(90);
      expect(placed.endMinute - placed.startMinute).toBe(placed.plannedMinutes);
      // Must not overlap any busy interval
      expect(
        placed.startMinute >= 9 * 60 && placed.endMinute <= 15 * 60
      ).toBe(false);
    }

    const dayBlocks = fullDay.dailyTimeline["2026-05-01"] ?? [];
    expect(dayBlocks.some((b) => b.kind === "college")).toBe(true);
    expect(dayBlocks.some((b) => b.kind === "meal")).toBe(true);
    expect(dayBlocks.some((b) => b.kind === "study")).toBe(true);
    expect(dayBlocks.some((b) => b.kind === "break")).toBe(true);

    // Verify chronological non-overlapping study/break order
    const studyAndBreaks = dayBlocks.filter(
      (b) => b.kind === "study" || b.kind === "break"
    );
    for (let i = 1; i < studyAndBreaks.length; i += 1) {
      expect(studyAndBreaks[i].startMinute).toBeGreaterThanOrEqual(
        studyAndBreaks[i - 1].endMinute
      );
    }
  });

  it("reports overflow sessions in unplacedSessions when free blocks are exhausted", () => {
    const tightConfig: FullDayConfig = {
      wakeTime: "08:00",
      sleepTime: "10:00",
      collegeBlocks: [{ start: "08:30", end: "10:00", label: "Morning Class" }],
      meals: [],
      commitments: [],
      breakMinutes: 10,
      maxSessionMinutes: 90,
    };

    const fullDay = generateFullDayPlan(
      [
        {
          id: "s-1",
          date: "2026-05-01",
          subjectId: "sub-1",
          subjectName: "OS",
          topicId: "t-1",
          topicName: "Deadlocks",
          plannedMinutes: 90,
          phase: "learn",
          priorityScore: 20,
          partIndex: 1,
          totalParts: 1,
        },
      ],
      tightConfig
    );

    // Free block is only 30m (08:00-08:30), so 60m overflows into unplacedSessions
    expect(fullDay.placedSessions).toHaveLength(1);
    expect(fullDay.placedSessions[0].plannedMinutes).toBe(30);
    expect(fullDay.unplacedSessions).toHaveLength(1);
    expect(fullDay.unplacedSessions[0].plannedMinutes).toBe(60);
  });
});
