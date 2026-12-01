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
