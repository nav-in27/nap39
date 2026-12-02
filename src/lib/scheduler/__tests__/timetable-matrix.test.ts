import { describe, expect, it } from "vitest";
import {
  buildHorizonDays,
  buildSafeFullDayPlan,
  buildTimetableMatrixRows,
  buildWeeklyOverviews,
  formatCompactTimeRange,
} from "@/components/schedule/schedule-adapters";
import type { StudySessionWithDetails } from "@/lib/db/schedule";
import type { FullDayConfig } from "@/lib/scheduler";

const SAMPLE_CONFIG: FullDayConfig = {
  wakeTime: "07:00",
  sleepTime: "16:00",
  collegeBlocks: [{ start: "09:00", end: "12:00", label: "Lectures" }],
  meals: [
    { start: "08:00", end: "08:30", label: "Breakfast" },
    { start: "12:00", end: "13:00", label: "Lunch" },
  ],
  commitments: [],
  breakMinutes: 10,
  maxSessionMinutes: 90,
};

function makeSession(
  overrides: Partial<StudySessionWithDetails>
): StudySessionWithDetails {
  return {
    id: "sess-1",
    user_id: "u1",
    topic_id: "t1",
    planned_date: "2026-12-02",
    planned_minutes: 60,
    status: "planned",
    created_at: "2026-12-02T00:00:00Z",
    topicName: "B+ Trees",
    subjectId: "s1",
    subjectName: "DBMS",
    difficulty: 3,
    importance: 4,
    confidence: 2,
    estimatedMinutes: 60,
    topicStatus: "pending",
    examDate: "2026-12-20",
    ...overrides,
  };
}

describe("buildTimetableMatrixRows", () => {
  it("formats compact clock ranges without leading zeros", () => {
    expect(formatCompactTimeRange("07:00", "08:00")).toBe("7:00-8:00");
    expect(formatCompactTimeRange("09:20", "10:20")).toBe("9:20-10:20");
    expect(formatCompactTimeRange("14:00", "14:45")).toBe("14:00-14:45");
  });

  it("aligns time windows horizontally across all 7 days and labels vacant/blocked slots", () => {
    const sessions = [
      makeSession({ id: "s1", planned_date: "2026-12-02", planned_minutes: 60 }),
      makeSession({
        id: "s2",
        planned_date: "2026-12-03",
        planned_minutes: 60,
        subjectName: "NLP",
        topicName: "POS Tagging",
      }),
    ];

    const horizonDays = buildHorizonDays({
      startDate: "2026-12-02",
      todayDate: "2026-12-02",
      sessions,
      subjects: [],
      blockedDays: ["2026-12-05"],
    });
    const fullDayPlan = buildSafeFullDayPlan(
      sessions,
      "2026-12-02",
      SAMPLE_CONFIG
    );
    const weeklyOverviews = buildWeeklyOverviews({ horizonDays, fullDayPlan });

    const rows = buildTimetableMatrixRows({
      weeklyOverviews,
      fullDayPlan,
      fullDayConfig: SAMPLE_CONFIG,
    });

    const morningRow = rows.find((r) => r.timeLabel === "7:00-8:00");
    expect(morningRow).toBeDefined();
    expect(morningRow!.cells).toHaveLength(7);
    expect(morningRow!.cells[0]).toMatchObject({
      kind: "study",
      primaryLabel: "DBMS",
      secondaryLabel: "B+ Trees",
    });
    expect(morningRow!.cells[1]).toMatchObject({
      kind: "study",
      primaryLabel: "NLP",
      secondaryLabel: "POS Tagging",
    });
    // Open unblocked day shows VACANT; blocked rest day shows OFF DAY
    expect(morningRow!.cells[2]).toMatchObject({
      kind: "free",
      primaryLabel: "VACANT",
    });
    expect(morningRow!.cells[3]).toMatchObject({
      kind: "free",
      primaryLabel: "OFF DAY",
    });

    const collegeRow = rows.find((r) => r.timeLabel === "9:00-12:00");
    expect(collegeRow).toBeDefined();
    expect(collegeRow!.cells.every((c) => c.kind === "college" && c.primaryLabel === "Lectures")).toBe(true);
  });
});
