import {
  formatMinutesToTime,
  parseTimeToMinutes,
} from "./date-utils.ts";
import type {
  BusyTimeWindow,
  FreeBlock,
  FullDayConfig,
  FullDayPlanResult,
  PlacedStudySession,
  PlannedSession,
  TimedFullDayBlock,
  TimelineBlockKind,
} from "./types.ts";

const DEFAULT_BREAK_MINUTES = 10;
const HARD_MAX_SESSION_MINUTES = 90;
const MIN_USEFUL_FREE_MINUTES = 15;

type BusyInterval = {
  startMinute: number;
  endMinute: number;
  kind: Exclude<TimelineBlockKind, "study" | "break" | "free">;
  label: string;
};

function normalizeBusyIntervals(
  windows: BusyTimeWindow[],
  kind: BusyInterval["kind"],
  defaultLabel: string,
  wakeMin: number,
  sleepMin: number
): BusyInterval[] {
  const result: BusyInterval[] = [];

  for (const win of windows) {
    const start = parseTimeToMinutes(win.start);
    let end = parseTimeToMinutes(win.end);

    if (end <= start) {
      end += 1440;
    }

    const clippedStart = Math.max(wakeMin, start);
    const clippedEnd = Math.min(sleepMin, end);

    if (clippedEnd > clippedStart) {
      result.push({
        startMinute: clippedStart,
        endMinute: clippedEnd,
        kind,
        label: win.label?.trim() || defaultLabel,
      });
    }
  }

  return result;
}

/**
 * Computes free time blocks between `wakeTime` and `sleepTime` after subtracting
 * college hours, meals, and other fixed daily commitments.
 */
export function computeFreeBlocks(config: FullDayConfig): {
  freeBlocks: FreeBlock[];
  busyIntervals: BusyInterval[];
  wakeMinute: number;
  sleepMinute: number;
} {
  const wakeMinute = parseTimeToMinutes(config.wakeTime);
  let sleepMinute = parseTimeToMinutes(config.sleepTime);
  if (sleepMinute <= wakeMinute) {
    sleepMinute += 1440;
  }

  const rawBusy: BusyInterval[] = [
    ...normalizeBusyIntervals(
      config.collegeBlocks,
      "college",
      "College / Classes",
      wakeMinute,
      sleepMinute
    ),
    ...normalizeBusyIntervals(
      config.meals,
      "meal",
      "Meal Break",
      wakeMinute,
      sleepMinute
    ),
    ...normalizeBusyIntervals(
      config.commitments,
      "commitment",
      "Commitment",
      wakeMinute,
      sleepMinute
    ),
  ].sort((a, b) => a.startMinute - b.startMinute);

  // Merge overlapping spans for free-block subtraction while keeping raw intervals for timeline display.
  const mergedSpans: { start: number; end: number }[] = [];
  for (const interval of rawBusy) {
    const last = mergedSpans[mergedSpans.length - 1];
    if (!last || interval.startMinute > last.end) {
      mergedSpans.push({
        start: interval.startMinute,
        end: interval.endMinute,
      });
    } else {
      last.end = Math.max(last.end, interval.endMinute);
    }
  }

  const freeBlocks: FreeBlock[] = [];
  let cursor = wakeMinute;

  for (const span of mergedSpans) {
    if (span.start > cursor) {
      const duration = span.start - cursor;
      if (duration >= MIN_USEFUL_FREE_MINUTES) {
        freeBlocks.push({
          startMinute: cursor,
          endMinute: span.start,
          startTime: formatMinutesToTime(cursor),
          endTime: formatMinutesToTime(span.start),
          durationMinutes: duration,
        });
      }
    }
    cursor = Math.max(cursor, span.end);
  }

  if (sleepMinute > cursor) {
    const duration = sleepMinute - cursor;
    if (duration >= MIN_USEFUL_FREE_MINUTES) {
      freeBlocks.push({
        startMinute: cursor,
        endMinute: sleepMinute,
        startTime: formatMinutesToTime(cursor),
        endTime: formatMinutesToTime(sleepMinute),
        durationMinutes: duration,
      });
    }
  }

  return { freeBlocks, busyIntervals: rawBusy, wakeMinute, sleepMinute };
}

function splitSessionsToMaxLength(
  sessions: PlannedSession[],
  maxMinutes: number
): PlannedSession[] {
  const expanded: PlannedSession[] = [];
  for (const sess of sessions) {
    if (sess.plannedMinutes <= maxMinutes) {
      expanded.push(sess);
      continue;
    }

    let remaining = sess.plannedMinutes;
    let subPart = 1;
    const totalSubParts = Math.ceil(sess.plannedMinutes / maxMinutes);
    while (remaining > 0) {
      const piece = Math.min(maxMinutes, remaining);
      expanded.push({
        ...sess,
        id: `${sess.id}-p${subPart}`,
        plannedMinutes: piece,
        partIndex: subPart,
        totalParts: totalSubParts,
      });
      remaining -= piece;
      subPart += 1;
    }
  }
  return expanded;
}

/**
 * Places daily planned study sessions into computed free blocks with short recovery breaks,
 * guaranteeing that no placed study block exceeds 90 minutes.
 */
export function generateFullDayPlan(
  sessions: PlannedSession[],
  config: FullDayConfig
): FullDayPlanResult {
  const breakMinutes = Math.max(
    0,
    Math.min(30, config.breakMinutes ?? DEFAULT_BREAK_MINUTES)
  );
  const maxSessionMinutes = Math.max(
    15,
    Math.min(
      HARD_MAX_SESSION_MINUTES,
      config.maxSessionMinutes ?? HARD_MAX_SESSION_MINUTES
    )
  );

  const { freeBlocks, busyIntervals } = computeFreeBlocks(config);
  const totalFreeMinutesPerDay = freeBlocks.reduce(
    (sum, b) => sum + b.durationMinutes,
    0
  );

  const sessionsByDate = new Map<string, PlannedSession[]>();
  for (const session of sessions) {
    const list = sessionsByDate.get(session.date) ?? [];
    list.push(session);
    sessionsByDate.set(session.date, list);
  }

  const placedSessions: PlacedStudySession[] = [];
  const unplacedSessions: PlannedSession[] = [];
  const dailyTimeline: Record<string, TimedFullDayBlock[]> = {};

  for (const [date, rawDaySessions] of sessionsByDate.entries()) {
    const daySessions = splitSessionsToMaxLength(
      rawDaySessions,
      maxSessionMinutes
    );

    const blockCursors = freeBlocks.map((b) => ({
      startMinute: b.startMinute,
      endMinute: b.endMinute,
      hasStudyInBlock: false,
    }));

    const dayTimeline: TimedFullDayBlock[] = busyIntervals.map((busy, idx) => ({
      id: `busy-${date}-${idx}`,
      date,
      startTime: formatMinutesToTime(busy.startMinute),
      endTime: formatMinutesToTime(busy.endMinute),
      startMinute: busy.startMinute,
      endMinute: busy.endMinute,
      durationMinutes: busy.endMinute - busy.startMinute,
      kind: busy.kind,
      label: busy.label,
    }));

    let blockIdx = 0;

    for (const session of daySessions) {
      let remainingMinutes = session.plannedMinutes;

      while (remainingMinutes > 0 && blockIdx < blockCursors.length) {
        const slot = blockCursors[blockIdx];
        const neededBreak = slot.hasStudyInBlock ? breakMinutes : 0;
        const available = slot.endMinute - slot.startMinute;

        if (available < neededBreak + MIN_USEFUL_FREE_MINUTES) {
          blockIdx += 1;
          continue;
        }

        if (neededBreak > 0) {
          const breakStart = slot.startMinute;
          const breakEnd = breakStart + neededBreak;
          dayTimeline.push({
            id: `break-${date}-${breakStart}`,
            date,
            startTime: formatMinutesToTime(breakStart),
            endTime: formatMinutesToTime(breakEnd),
            startMinute: breakStart,
            endMinute: breakEnd,
            durationMinutes: neededBreak,
            kind: "break",
            label: "Short Recovery Break",
          });
          slot.startMinute = breakEnd;
        }

        const usable = slot.endMinute - slot.startMinute;
        const placedDuration = Math.min(
          maxSessionMinutes,
          usable,
          remainingMinutes
        );

        const studyStart = slot.startMinute;
        const studyEnd = studyStart + placedDuration;

        const placed: PlacedStudySession = {
          ...session,
          id:
            placedDuration < session.plannedMinutes
              ? `${session.id}-${studyStart}`
              : session.id,
          plannedMinutes: placedDuration,
          startMinute: studyStart,
          endMinute: studyEnd,
          startTime: formatMinutesToTime(studyStart),
          endTime: formatMinutesToTime(studyEnd),
        };

        placedSessions.push(placed);
        dayTimeline.push({
          id: placed.id,
          date,
          startTime: placed.startTime,
          endTime: placed.endTime,
          startMinute: studyStart,
          endMinute: studyEnd,
          durationMinutes: placedDuration,
          kind: "study",
          label: `${placed.subjectName}: ${placed.topicName}`,
          subjectId: placed.subjectId,
          subjectName: placed.subjectName,
          topicId: placed.topicId,
          topicName: placed.topicName,
          phase: placed.phase,
          status: "planned",
        });

        slot.startMinute = studyEnd;
        slot.hasStudyInBlock = true;
        remainingMinutes -= placedDuration;

        if (slot.endMinute - slot.startMinute < MIN_USEFUL_FREE_MINUTES) {
          blockIdx += 1;
        }
      }

      if (remainingMinutes > 0) {
        unplacedSessions.push({
          ...session,
          plannedMinutes: remainingMinutes,
        });
      }
    }

    // Add leftover free blocks >= MIN_USEFUL_FREE_MINUTES
    for (const slot of blockCursors) {
      const leftover = slot.endMinute - slot.startMinute;
      if (leftover >= MIN_USEFUL_FREE_MINUTES) {
        dayTimeline.push({
          id: `free-${date}-${slot.startMinute}`,
          date,
          startTime: formatMinutesToTime(slot.startMinute),
          endTime: formatMinutesToTime(slot.endMinute),
          startMinute: slot.startMinute,
          endMinute: slot.endMinute,
          durationMinutes: leftover,
          kind: "free",
          label: "Vacant Buffer",
        });
      }
    }

    dayTimeline.sort((a, b) => a.startMinute - b.startMinute);
    dailyTimeline[date] = dayTimeline;
  }

  return {
    freeBlocks,
    totalFreeMinutesPerDay,
    placedSessions,
    unplacedSessions,
    dailyTimeline,
  };
}
