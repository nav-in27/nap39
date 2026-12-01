import {
  addDaysIso,
  diffDaysIso,
  enumerateStudyDays,
} from "./date-utils.ts";
import { computeTopicPriorityScore } from "./priority.ts";
import type {
  CompressedTopicReport,
  DroppedTopicReport,
  PlannedSession,
  SchedulerSubjectInput,
  SchedulerTopicInput,
  StudyPhase,
  TopicPlannerInput,
  TopicPlannerResult,
} from "./types.ts";

const DEFAULT_NO_EXAM_HORIZON_DAYS = 14;
const DEFAULT_MAX_SESSION_MINUTES = 90;
const MIN_COMPRESSED_MINUTES = 20;
const MIN_SPLIT_REMAINDER_MINUTES = 15;
const COMPRESSION_FACTOR = 0.6;

type TopicWorkUnit = {
  topic: SchedulerTopicInput;
  subjectExamDay: string;
  priorityScore: number;
  totalMinutes: number;
  remainingMinutes: number;
  partsPlanned: number;
};

type SubjectHorizon = {
  subject: SchedulerSubjectInput;
  lastStudyDay: string;
  studyDays: string[];
  revisionStartIndex: number;
  practiceStartIndex: number;
};

function resolveSubjectHorizons(
  subjects: SchedulerSubjectInput[],
  todayDate: string,
  blockedSet: ReadonlySet<string>,
  warnings: string[]
): Map<string, SubjectHorizon> {
  const horizons = new Map<string, SubjectHorizon>();

  for (const subject of subjects) {
    let lastStudyDay: string;

    if (!subject.examDate) {
      warnings.push(
        `Subject "${subject.name}" has no exam date; using a ${DEFAULT_NO_EXAM_HORIZON_DAYS}-day default planning window.`
      );
      lastStudyDay = addDaysIso(todayDate, DEFAULT_NO_EXAM_HORIZON_DAYS - 1);
    } else {
      const daysUntil = diffDaysIso(todayDate, subject.examDate);
      if (daysUntil < 0) {
        warnings.push(
          `Subject "${subject.name}" exam date (${subject.examDate}) is in the past and was skipped.`
        );
        continue;
      }
      // Study through the day before the exam when >=1 day away; if exam is today, include today.
      lastStudyDay =
        daysUntil === 0 ? todayDate : addDaysIso(subject.examDate, -1);
    }

    const studyDays = enumerateStudyDays(todayDate, lastStudyDay, blockedSet);
    if (studyDays.length === 0) {
      warnings.push(
        `All days before "${subject.name}" exam are blocked.`
      );
      continue;
    }

    // Reserve ~20% of active days before the exam for revision and practice (learn -> revise -> practice).
    let revisionStartIndex: number;
    let practiceStartIndex: number;

    if (studyDays.length === 1) {
      // Single urgent day: learn first, final slot handles revision/practice within day.
      revisionStartIndex = 1;
      practiceStartIndex = 1;
    } else if (studyDays.length === 2) {
      // 2-day horizon: Day 1 = learn, Day 2 = revise -> practice.
      revisionStartIndex = 1;
      practiceStartIndex = 1;
    } else {
      const reservedDays = Math.max(1, Math.round(studyDays.length * 0.2));
      const reservedStart = studyDays.length - reservedDays;
      const reviseDays = Math.max(1, Math.ceil(reservedDays / 2));
      revisionStartIndex = reservedStart;
      practiceStartIndex = Math.min(
        studyDays.length - 1,
        reservedStart + reviseDays
      );
    }

    horizons.set(subject.id, {
      subject,
      lastStudyDay,
      studyDays,
      revisionStartIndex,
      practiceStartIndex,
    });
  }

  return horizons;
}

function getSubjectPhaseForDay(
  horizon: SubjectHorizon,
  day: string
): StudyPhase | null {
  const idx = horizon.studyDays.indexOf(day);
  if (idx === -1) return null;
  if (idx >= horizon.practiceStartIndex) return "practice";
  if (idx >= horizon.revisionStartIndex) return "revise";
  return "learn";
}

function buildDroppedReport(
  work: TopicWorkUnit,
  reason: string
): DroppedTopicReport {
  return {
    topicId: work.topic.id,
    topicName: work.topic.name,
    subjectId: work.topic.subjectId,
    subjectName: work.topic.subjectName,
    reason,
    originalMinutes: work.topic.estimatedMinutes,
    plannedMinutesDropped: work.remainingMinutes,
    priorityScore: work.priorityScore,
  };
}

/**
 * Generates deterministic daily study sessions across subjects until their exams.
 *
 * Key guarantees:
 * - Splits long topics so no session exceeds `maxSessionMinutes` (default 90 mins).
 * - Interleaves active subjects round-robin each day to prevent single-subject fatigue.
 * - Reserves the final ~20% of days before each exam for `revise` and `practice` phases.
 * - Compresses and/or drops lowest-priority topics when available study minutes cannot fit all topics,
 *   reporting everything dropped or compressed cleanly.
 */
export function generateTopicPlan(input: TopicPlannerInput): TopicPlannerResult {
  const maxSessionMinutes = Math.max(
    15,
    Math.min(90, input.maxSessionMinutes ?? DEFAULT_MAX_SESSION_MINUTES)
  );
  const blockedSet = new Set(input.blockedDays ?? []);
  const warnings: string[] = [];

  const activeTopics = input.topics.filter(
    (t) => t.status !== "done" && t.status !== "revised"
  );

  if (activeTopics.length === 0) {
    return {
      sessions: [],
      droppedTopics: [],
      compressedTopics: [],
      totalPlannedMinutes: 0,
      totalAvailableMinutes: 0,
      warnings: ["No pending or in-progress topics to schedule."],
    };
  }

  const dailyMinutesCap = Math.max(
    0,
    Math.round(input.availableHoursPerDay * 60)
  );

  const horizons = resolveSubjectHorizons(
    input.subjects,
    input.todayDate,
    blockedSet,
    warnings
  );

  const allStudyDaysSet = new Set<string>();
  for (const h of horizons.values()) {
    for (const d of h.studyDays) {
      allStudyDaysSet.add(d);
    }
  }
  const orderedDays = Array.from(allStudyDaysSet).sort();

  const totalAvailableMinutes = orderedDays.length * dailyMinutesCap;

  // Build scored work items for topics belonging to active horizons.
  const droppedTopics: DroppedTopicReport[] = [];
  const workItems: TopicWorkUnit[] = [];

  for (const topic of activeTopics) {
    const horizon = horizons.get(topic.subjectId);
    if (!horizon) {
      droppedTopics.push({
        topicId: topic.id,
        topicName: topic.name,
        subjectId: topic.subjectId,
        subjectName: topic.subjectName,
        reason: "No valid study days before exam",
        originalMinutes: topic.estimatedMinutes,
        plannedMinutesDropped: topic.estimatedMinutes,
        priorityScore: 0,
      });
      continue;
    }

    const examRefDate = horizon.subject.examDate ?? horizon.lastStudyDay;
    const daysUntilExam = Math.max(0, diffDaysIso(input.todayDate, examRefDate));
    const priorityScore = computeTopicPriorityScore({
      importance: topic.importance,
      difficulty: topic.difficulty,
      confidence: topic.confidence,
      daysUntilExam,
    });

    workItems.push({
      topic,
      subjectExamDay: horizon.lastStudyDay,
      priorityScore,
      totalMinutes: Math.max(15, topic.estimatedMinutes),
      remainingMinutes: Math.max(15, topic.estimatedMinutes),
      partsPlanned: 0,
    });
  }

  if (dailyMinutesCap <= 0 || orderedDays.length === 0) {
    const reason =
      dailyMinutesCap <= 0
        ? "Zero available study hours per day"
        : "No unblocked study days available before exams";
    warnings.push(reason);
    for (const item of workItems) {
      droppedTopics.push(buildDroppedReport(item, reason));
    }
    return {
      sessions: [],
      droppedTopics,
      compressedTopics: [],
      totalPlannedMinutes: 0,
      totalAvailableMinutes: 0,
      warnings,
    };
  }

  // Sort highest priority first (tie-break by earlier exam, higher importance, deterministic id).
  workItems.sort((a, b) => {
    if (b.priorityScore !== a.priorityScore) {
      return b.priorityScore - a.priorityScore;
    }
    if (a.subjectExamDay !== b.subjectExamDay) {
      return a.subjectExamDay.localeCompare(b.subjectExamDay);
    }
    if (b.topic.importance !== a.topic.importance) {
      return b.topic.importance - a.topic.importance;
    }
    return a.topic.id.localeCompare(b.topic.id);
  });

  // Estimate available learn capacity (days in learn phase; for 1-day exam, reserve ~30% for revise/practice).
  const learnCapacityByDay = new Map<string, number>();
  for (const day of orderedDays) {
    let anyLearnSubject = false;
    let allOneDayUrgent = true;
    for (const h of horizons.values()) {
      const phase = getSubjectPhaseForDay(h, day);
      if (phase === "learn") {
        anyLearnSubject = true;
        if (h.studyDays.length > 1) {
          allOneDayUrgent = false;
        }
      }
    }

    if (anyLearnSubject) {
      const learnShare =
        allOneDayUrgent && orderedDays.length === 1
          ? Math.max(15, Math.round(dailyMinutesCap * 0.7))
          : dailyMinutesCap;
      learnCapacityByDay.set(day, learnShare);
    } else {
      learnCapacityByDay.set(day, 0);
    }
  }

  const totalLearnBudget = Array.from(learnCapacityByDay.values()).reduce(
    (sum, mins) => sum + mins,
    0
  );
  const totalRequestedMinutes = workItems.reduce(
    (sum, item) => sum + item.totalMinutes,
    0
  );

  // Handle insufficient time: compress lowest-priority topics first, then drop lowest-priority if still over capacity.
  const compressedTopics: CompressedTopicReport[] = [];
  if (totalRequestedMinutes > totalLearnBudget) {
    let excess = totalRequestedMinutes - totalLearnBudget;

    // 1. Compress from lowest priority upward
    for (let i = workItems.length - 1; i >= 0 && excess > 0; i--) {
      const item = workItems[i];
      const compressedTarget = Math.max(
        MIN_COMPRESSED_MINUTES,
        Math.round(item.totalMinutes * COMPRESSION_FACTOR)
      );
      const saved = item.totalMinutes - compressedTarget;
      if (saved > 0) {
        const appliedReduction = Math.min(saved, excess);
        item.totalMinutes -= appliedReduction;
        item.remainingMinutes = item.totalMinutes;
        excess -= appliedReduction;
        compressedTopics.push({
          topicId: item.topic.id,
          topicName: item.topic.name,
          subjectId: item.topic.subjectId,
          subjectName: item.topic.subjectName,
          originalMinutes: item.topic.estimatedMinutes,
          scheduledMinutes: item.totalMinutes,
        });
      }
    }

    // 2. If still not enough time, drop lowest priority topics
    while (excess > 0 && workItems.length > 0) {
      const removed = workItems.pop()!;
      excess -= removed.totalMinutes;
      droppedTopics.push(
        buildDroppedReport(removed, "Insufficient study time before exam")
      );
    }

    if (compressedTopics.length > 0 || droppedTopics.length > 0) {
      warnings.push(
        `Capacity shortfall detected: compressed ${compressedTopics.length} and dropped ${droppedTopics.length} lower-priority topic(s).`
      );
    }
  }

  // Group queued learn items per subject for round-robin interleaving.
  const subjectOrder = Array.from(horizons.values())
    .sort((a, b) => a.lastStudyDay.localeCompare(b.lastStudyDay))
    .map((h) => h.subject.id);

  const queuesBySubject = new Map<string, TopicWorkUnit[]>();
  for (const sid of subjectOrder) {
    queuesBySubject.set(sid, []);
  }
  for (const item of workItems) {
    queuesBySubject.get(item.topic.subjectId)?.push(item);
  }

  const sessions: PlannedSession[] = [];
  let sessionSeq = 1;

  function pushSession(params: {
    date: string;
    work: TopicWorkUnit;
    minutes: number;
    phase: StudyPhase;
  }) {
    params.work.partsPlanned += 1;
    sessions.push({
      id: `sess-${sessionSeq++}`,
      date: params.date,
      subjectId: params.work.topic.subjectId,
      subjectName: params.work.topic.subjectName,
      topicId: params.work.topic.id,
      topicName: params.work.topic.name,
      plannedMinutes: params.minutes,
      phase: params.phase,
      priorityScore: params.work.priorityScore,
      partIndex: params.work.partsPlanned,
      totalParts: 1, // finalized below
    });
  }

  // Track which topics were learned per subject so revise/practice targets them cleanly.
  const learnedTopicsBySubject = new Map<string, TopicWorkUnit[]>();
  for (const sid of subjectOrder) {
    learnedTopicsBySubject.set(sid, []);
  }

  let rotationCursor = 0;

  for (const day of orderedDays) {
    let dayRemaining = dailyMinutesCap;
    const learnCapToday = learnCapacityByDay.get(day) ?? 0;
    let learnRemaining = Math.min(dayRemaining, learnCapToday);

    // Phase A: Interleave LEARN sessions across subjects whose phase today is "learn"
    while (learnRemaining >= MIN_SPLIT_REMAINDER_MINUTES) {
      const learnEligibleSubjects = subjectOrder.filter((sid) => {
        const horizon = horizons.get(sid);
        if (!horizon) return false;
        const phase = getSubjectPhaseForDay(horizon, day);
        if (phase !== "learn") return false;
        const queue = queuesBySubject.get(sid);
        return queue ? queue.some((w) => w.remainingMinutes > 0) : false;
      });

      if (learnEligibleSubjects.length === 0) break;

      const chosenSubjectId =
        learnEligibleSubjects[rotationCursor % learnEligibleSubjects.length];
      rotationCursor += 1;

      const queue = queuesBySubject.get(chosenSubjectId)!;
      const nextWork = queue.find((w) => w.remainingMinutes > 0);
      if (!nextWork) continue;

      const chunkMinutes = Math.min(
        maxSessionMinutes,
        learnRemaining,
        nextWork.remainingMinutes
      );

      if (chunkMinutes < MIN_SPLIT_REMAINDER_MINUTES) break;

      nextWork.remainingMinutes -= chunkMinutes;
      learnRemaining -= chunkMinutes;
      dayRemaining -= chunkMinutes;

      pushSession({
        date: day,
        work: nextWork,
        minutes: chunkMinutes,
        phase: "learn",
      });

      const learnedList = learnedTopicsBySubject.get(chosenSubjectId)!;
      if (!learnedList.includes(nextWork)) {
        learnedList.push(nextWork);
      }
    }

    // Phase B: Fill remaining minutes on `day` with REVISE and PRACTICE for subjects in their ~20% end window
    const reviewCandidates: {
      subjectId: string;
      phase: "revise" | "practice";
      topics: TopicWorkUnit[];
    }[] = [];

    for (const sid of subjectOrder) {
      const horizon = horizons.get(sid);
      if (!horizon) continue;
      const phase = getSubjectPhaseForDay(horizon, day);
      if (!phase) continue;

      // Single-day urgent exam still reserves end-of-day practice/revision
      const effectivePhase: "revise" | "practice" | null =
        phase === "revise" || phase === "practice"
          ? phase
          : horizon.studyDays.length === 1 && dayRemaining >= 20
            ? "practice"
            : null;

      if (!effectivePhase) continue;

      const pool =
        (learnedTopicsBySubject.get(sid)?.length ?? 0) > 0
          ? learnedTopicsBySubject.get(sid)!
          : queuesBySubject.get(sid) ?? [];

      if (pool.length > 0) {
        reviewCandidates.push({
          subjectId: sid,
          phase: effectivePhase,
          topics: pool,
        });
      }
    }

    if (reviewCandidates.length > 0 && dayRemaining >= MIN_SPLIT_REMAINDER_MINUTES) {
      let reviewTopicCursor = 0;
      let candidateIdx = 0;
      let safetyCounter = 0;

      while (
        dayRemaining >= MIN_SPLIT_REMAINDER_MINUTES &&
        safetyCounter < 40
      ) {
        safetyCounter += 1;
        const candidate =
          reviewCandidates[candidateIdx % reviewCandidates.length];
        candidateIdx += 1;

        const targetTopic =
          candidate.topics[reviewTopicCursor % candidate.topics.length];
        if (candidateIdx % reviewCandidates.length === 0) {
          reviewTopicCursor += 1;
        }

        const blockMinutes = Math.min(
          maxSessionMinutes,
          dayRemaining,
          Math.max(25, Math.min(60, Math.round(targetTopic.totalMinutes * 0.6)))
        );

        if (blockMinutes < MIN_SPLIT_REMAINDER_MINUTES) break;

        dayRemaining -= blockMinutes;
        pushSession({
          date: day,
          work: targetTopic,
          minutes: blockMinutes,
          phase: candidate.phase,
        });
      }
    }
  }

  // Any remaining learn minutes on workItems whose exam horizon closed before fitting must be reported dropped
  for (const item of workItems) {
    if (item.remainingMinutes > 0) {
      droppedTopics.push(
        buildDroppedReport(
          item,
          "Exam horizon ended before remaining topic minutes fit"
        )
      );
    }
  }

  // Finalize `totalParts` per (topicId + phase) group
  const partCounts = new Map<string, number>();
  for (const sess of sessions) {
    const k = `${sess.topicId}:${sess.phase}`;
    partCounts.set(k, (partCounts.get(k) ?? 0) + 1);
  }
  const partSeen = new Map<string, number>();
  for (const sess of sessions) {
    const k = `${sess.topicId}:${sess.phase}`;
    const idx = (partSeen.get(k) ?? 0) + 1;
    partSeen.set(k, idx);
    sess.partIndex = idx;
    sess.totalParts = partCounts.get(k) ?? 1;
  }

  const totalPlannedMinutes = sessions.reduce(
    (sum, s) => sum + s.plannedMinutes,
    0
  );

  return {
    sessions,
    droppedTopics,
    compressedTopics,
    totalPlannedMinutes,
    totalAvailableMinutes,
    warnings,
  };
}
