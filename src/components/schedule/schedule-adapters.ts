import type { StudySessionWithDetails } from "@/lib/db/schedule";
import type { SubjectWithStats } from "@/lib/db/subjects";
import type { KpiMetric } from "@/lib/mock";
import {
  addDaysIso,
  computeTopicPriorityScore,
  diffDaysIso,
  generateFullDayPlan,
  parseIsoDateUtc,
  type FullDayConfig,
  type FullDayPlanResult,
  type PlannedSession,
  type StudyPhase,
  type TimedFullDayBlock,
  type TimelineBlockKind,
} from "@/lib/scheduler";

export interface HorizonDaySummary {
  date: string;
  dayShort: string;
  dateNum: string;
  monthShort: string;
  isToday: boolean;
  isBlocked: boolean;
  examSubjects: string[];
  sessionCount: number;
  doneCount: number;
  totalMinutes: number;
  hoursLabel: string;
}

export interface WeeklyDayOverview {
  date: string;
  dayShort: string;
  dateLabel: string;
  isToday: boolean;
  isBlocked: boolean;
  examNames: string[];
  totalMinutes: number;
  blocks: TimedFullDayBlock[];
}

export interface TimetableMatrixCell {
  date: string;
  kind: TimelineBlockKind;
  primaryLabel: string;
  secondaryLabel: string | null;
  tooltip: string;
  phase?: StudyPhase;
  isBlocked: boolean;
  isContinuation: boolean;
}

export interface TimetableMatrixRow {
  id: string;
  startMinute: number;
  endMinute: number;
  timeLabel: string;
  cells: TimetableMatrixCell[];
}

const WEEKDAY_SHORT = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"] as const;
const MONTH_SHORT = [
  "JAN",
  "FEB",
  "MAR",
  "APR",
  "MAY",
  "JUN",
  "JUL",
  "AUG",
  "SEP",
  "OCT",
  "NOV",
  "DEC",
] as const;

export function formatMinutesLabel(minutes: number): string {
  if (minutes <= 0) return "0m";
  const hrs = minutes / 60;
  if (hrs >= 1) {
    return `${hrs % 1 === 0 ? hrs.toFixed(0) : hrs.toFixed(1)}h`;
  }
  return `${minutes}m`;
}

export function formatIsoShortLabel(dateStr: string): {
  dayShort: string;
  dateNum: string;
  monthShort: string;
} {
  const dt = parseIsoDateUtc(dateStr);
  return {
    dayShort: WEEKDAY_SHORT[dt.getUTCDay()],
    dateNum: String(dt.getUTCDate()).padStart(2, "0"),
    monthShort: MONTH_SHORT[dt.getUTCMonth()],
  };
}

export function inferSessionPhase(
  plannedDate: string,
  examDate: string | null
): StudyPhase {
  if (!examDate) return "learn";
  const daysRemaining = diffDaysIso(plannedDate, examDate);
  if (daysRemaining <= 1) return "practice";
  if (daysRemaining <= 3) return "revise";
  return "learn";
}

export function toPlannedSessions(
  sessions: StudySessionWithDetails[],
  todayDate: string,
  phaseMap?: Map<string, StudyPhase>
): PlannedSession[] {
  return sessions.map((session, idx) => {
    const daysUntilExam = session.examDate
      ? Math.max(0, diffDaysIso(todayDate, session.examDate))
      : 14;
    const priorityScore = computeTopicPriorityScore({
      importance: session.importance,
      difficulty: session.difficulty,
      confidence: session.confidence,
      daysUntilExam,
    });
    const phaseKey = `${session.planned_date}:${session.topic_id}`;

    return {
      id: session.id,
      date: session.planned_date,
      subjectId: session.subjectId,
      subjectName: session.subjectName,
      topicId: session.topic_id,
      topicName: session.topicName,
      plannedMinutes: session.planned_minutes,
      phase:
        phaseMap?.get(phaseKey) ??
        inferSessionPhase(session.planned_date, session.examDate),
      priorityScore,
      partIndex: idx + 1,
      totalParts: 1,
    };
  });
}

export function buildSafeFullDayPlan(
  sessions: StudySessionWithDetails[],
  todayDate: string,
  config: FullDayConfig,
  phaseMap?: Map<string, StudyPhase>
): FullDayPlanResult {
  const planned = toPlannedSessions(sessions, todayDate, phaseMap);
  try {
    return generateFullDayPlan(planned, config);
  } catch {
    return {
      freeBlocks: [],
      totalFreeMinutesPerDay: 0,
      placedSessions: [],
      unplacedSessions: planned,
      dailyTimeline: {},
    };
  }
}

export function buildHorizonDays(params: {
  startDate: string;
  todayDate: string;
  sessions: StudySessionWithDetails[];
  subjects: SubjectWithStats[];
  blockedDays: string[];
}): HorizonDaySummary[] {
  const blockedSet = new Set(params.blockedDays);
  const examsByDate = new Map<string, string[]>();
  for (const subject of params.subjects) {
    if (subject.exam_date) {
      const existing = examsByDate.get(subject.exam_date) ?? [];
      existing.push(subject.name);
      examsByDate.set(subject.exam_date, existing);
    }
  }

  const days: HorizonDaySummary[] = [];
  for (let offset = 0; offset < 7; offset += 1) {
    const date = addDaysIso(params.startDate, offset);
    const daySessions = params.sessions.filter((s) => s.planned_date === date);
    const totalMinutes = daySessions.reduce(
      (sum, s) => sum + s.planned_minutes,
      0
    );
    const doneCount = daySessions.filter((s) => s.status === "done").length;
    const labels = formatIsoShortLabel(date);

    days.push({
      date,
      dayShort: labels.dayShort,
      dateNum: labels.dateNum,
      monthShort: labels.monthShort,
      isToday: date === params.todayDate,
      isBlocked: blockedSet.has(date),
      examSubjects: examsByDate.get(date) ?? [],
      sessionCount: daySessions.length,
      doneCount,
      totalMinutes,
      hoursLabel: formatMinutesLabel(totalMinutes),
    });
  }

  return days;
}

export function buildWeeklyOverviews(params: {
  horizonDays: HorizonDaySummary[];
  fullDayPlan: FullDayPlanResult;
}): WeeklyDayOverview[] {
  return params.horizonDays.map((day) => {
    const allBlocks = params.fullDayPlan.dailyTimeline[day.date] ?? [];
    return {
      date: day.date,
      dayShort: day.dayShort,
      dateLabel: `${day.monthShort} ${day.dateNum}`,
      isToday: day.isToday,
      isBlocked: day.isBlocked,
      examNames: day.examSubjects,
      totalMinutes: day.totalMinutes,
      blocks: allBlocks,
    };
  });
}

function parseClockMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : 0;
}

export function formatCompactClock(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(":");
  if (!hStr || !mStr) return hhmm;
  return `${Number(hStr)}:${mStr}`;
}

export function formatCompactTimeRange(startTime: string, endTime: string): string {
  return `${formatCompactClock(startTime)}-${formatCompactClock(endTime)}`;
}

const BLOCK_KIND_PRIORITY: Record<TimelineBlockKind, number> = {
  study: 5,
  commitment: 4,
  college: 3,
  meal: 2,
  free: 1,
  break: 0,
};

function buildBaselineDayBlocks(
  day: WeeklyDayOverview,
  config: FullDayConfig,
  freeBlocks: FullDayPlanResult["freeBlocks"]
): TimedFullDayBlock[] {
  const baseline: TimedFullDayBlock[] = [];
  const pushBusy = (
    items: FullDayConfig["collegeBlocks"],
    kind: "college" | "meal" | "commitment",
    fallbackLabel: string
  ) => {
    items.forEach((item, idx) => {
      const startMinute = parseClockMinutes(item.start);
      const endMinute = parseClockMinutes(item.end);
      if (endMinute > startMinute) {
        baseline.push({
          id: `${kind}-${day.date}-${idx}`,
          date: day.date,
          startTime: item.start,
          endTime: item.end,
          startMinute,
          endMinute,
          durationMinutes: endMinute - startMinute,
          kind,
          label: item.label?.trim() || fallbackLabel,
        });
      }
    });
  };

  pushBusy(config.collegeBlocks, "college", "College");
  pushBusy(config.meals, "meal", "Meal");
  pushBusy(config.commitments, "commitment", "Commitment");

  freeBlocks.forEach((fb, idx) => {
    baseline.push({
      id: `free-${day.date}-${idx}`,
      date: day.date,
      startTime: fb.startTime,
      endTime: fb.endTime,
      startMinute: fb.startMinute,
      endMinute: fb.endMinute,
      durationMinutes: fb.durationMinutes,
      kind: "free",
      label: day.isBlocked ? "OFF DAY" : "VACANT",
    });
  });

  baseline.sort((a, b) => a.startMinute - b.startMinute);
  return baseline;
}

function formatMinutesAsClock(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/**
 * Converts 7-day schedules into horizontal time-slot rows (`TIME` x `DAY`) matching
 * the minimalist class-schedule matrix aesthetic while preserving every scheduled block.
 */
export function buildTimetableMatrixRows(params: {
  weeklyOverviews: WeeklyDayOverview[];
  fullDayPlan: FullDayPlanResult;
  fullDayConfig: FullDayConfig;
}): TimetableMatrixRow[] {
  const { weeklyOverviews, fullDayPlan, fullDayConfig } = params;
  if (weeklyOverviews.length === 0) return [];

  const resolvedDayBlocks = weeklyOverviews.map((day) => {
    const nonBreak = day.blocks.filter((b) => b.kind !== "break");
    return {
      day,
      blocks:
        nonBreak.length > 0
          ? nonBreak
          : buildBaselineDayBlocks(day, fullDayConfig, fullDayPlan.freeBlocks),
    };
  });

  const boundarySet = new Set<number>();
  for (const { blocks } of resolvedDayBlocks) {
    for (const b of blocks) {
      if (b.endMinute > b.startMinute) {
        boundarySet.add(b.startMinute);
        boundarySet.add(b.endMinute);
      }
    }
  }

  const boundaries = Array.from(boundarySet).sort((a, b) => a - b);
  const rows: TimetableMatrixRow[] = [];

  for (let i = 0; i < boundaries.length - 1; i += 1) {
    const startMinute = boundaries[i];
    const endMinute = boundaries[i + 1];
    const duration = endMinute - startMinute;
    if (duration <= 0) continue;

    let hasScheduledContent = false;
    let hasSubstantialFree = false;

    const cells: TimetableMatrixCell[] = resolvedDayBlocks.map(({ day, blocks }) => {
      const candidates = blocks.filter(
        (b) => b.startMinute < endMinute && b.endMinute > startMinute
      );
      candidates.sort(
        (a, b) => BLOCK_KIND_PRIORITY[b.kind] - BLOCK_KIND_PRIORITY[a.kind]
      );
      const best = candidates[0];

      if (!best || best.kind === "free") {
        if (duration >= 25) hasSubstantialFree = true;
        return {
          date: day.date,
          kind: "free",
          primaryLabel: day.isBlocked ? "OFF DAY" : "VACANT",
          secondaryLabel: null,
          tooltip: `${day.dayShort} ${day.dateLabel}: ${day.isBlocked ? "Blocked Rest Day" : "Vacant Study Slot"}`,
          isBlocked: day.isBlocked,
          isContinuation: false,
        };
      }

      hasScheduledContent = true;
      const isContinuation = best.startMinute < startMinute;
      const primaryLabel =
        best.kind === "study"
          ? best.subjectName?.trim() || best.label
          : best.label;
      const secondaryLabel =
        best.kind === "study" ? (best.topicName?.trim() ?? null) : null;

      return {
        date: day.date,
        kind: best.kind,
        primaryLabel,
        secondaryLabel,
        tooltip: `${day.dayShort} ${day.dateLabel} · ${best.startTime}–${best.endTime} · ${best.label}`,
        phase: best.phase,
        isBlocked: day.isBlocked,
        isContinuation,
      };
    });

    if (!hasScheduledContent && (!hasSubstantialFree || duration < 30)) {
      continue;
    }

    rows.push({
      id: `slot-${startMinute}-${endMinute}`,
      startMinute,
      endMinute,
      timeLabel: formatCompactTimeRange(
        formatMinutesAsClock(startMinute),
        formatMinutesAsClock(endMinute)
      ),
      cells,
    });
  }

  return rows;
}

export function buildScheduleKpis(params: {
  sessions: StudySessionWithDetails[];
  subjects: SubjectWithStats[];
  fullDayPlan: FullDayPlanResult;
  todayDate: string;
}): KpiMetric[] {
  const totalMinutes = params.sessions.reduce(
    (sum, s) => sum + s.planned_minutes,
    0
  );
  const doneSessions = params.sessions.filter((s) => s.status === "done");
  const doneMinutes = doneSessions.reduce(
    (sum, s) => sum + s.planned_minutes,
    0
  );
  const completionPercent =
    params.sessions.length > 0
      ? Math.round((doneSessions.length / params.sessions.length) * 100)
      : 0;

  const upcomingExams = params.subjects
    .filter((s) => s.exam_date && diffDaysIso(params.todayDate, s.exam_date) >= 0)
    .sort((a, b) => (a.exam_date ?? "").localeCompare(b.exam_date ?? ""));

  const nearestExam = upcomingExams[0];
  const nearestDays = nearestExam?.exam_date
    ? diffDaysIso(params.todayDate, nearestExam.exam_date)
    : null;

  return [
    {
      id: "planned-hours",
      label: "PLANNED STUDY LOAD",
      value: (totalMinutes / 60).toFixed(1),
      unit: "hrs",
      pillText: `${params.sessions.length} blocks`,
      pillTone: "dark",
      helper: `${(doneMinutes / 60).toFixed(1)} hrs completed so far`,
      icon: "clock",
    },
    {
      id: "session-completion",
      label: "SESSION ADHERENCE",
      value: `${completionPercent}%`,
      unit: `${doneSessions.length}/${params.sessions.length}`,
      progressPercent: completionPercent,
      helper:
        params.sessions.length > 0
          ? "Check off sessions below as you finish"
          : "Generate a plan to start tracking",
      icon: "check",
    },
    {
      id: "free-window",
      label: "DAILY FREE WINDOW",
      value: (params.fullDayPlan.totalFreeMinutesPerDay / 60).toFixed(1),
      unit: "hrs/day",
      pillText: `${params.fullDayPlan.freeBlocks.length} slots`,
      pillTone: "sage",
      helper:
        params.fullDayPlan.unplacedSessions.length > 0
          ? `${params.fullDayPlan.unplacedSessions.length} overflow blocks unplaced`
          : "All planned sessions fit inside free blocks",
      icon: "list",
    },
    {
      id: "nearest-exam",
      label: "NEAREST EXAM HORIZON",
      value: nearestDays === null ? "—" : `${nearestDays}`,
      unit: nearestDays === null ? "" : nearestDays === 1 ? "day left" : "days left",
      pillText: nearestExam ? nearestExam.name : "No Exam Date",
      pillTone:
        nearestDays !== null && nearestDays <= 3 ? "crimson" : "amber",
      helper: `${upcomingExams.length} upcoming exam subjects`,
      icon: "book",
    },
  ];
}
