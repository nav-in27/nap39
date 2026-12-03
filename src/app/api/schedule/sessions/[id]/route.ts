import { NextResponse } from "next/server";
import { z } from "zod";
import { parseJsonBody, requireApiUser } from "@/lib/db/api-auth";
import { invalidateUserDataTags, topicTag } from "@/lib/db/cache-tags";
import { previewAchievementsForState } from "@/lib/db/gamification";
import { ensureSpacedRevisionsForTopic } from "@/lib/db/revisions";
import {
  buildDetailedStudySessions,
} from "@/lib/db/schedule";
import { formatZodError, uuidParamSchema } from "@/lib/db/schemas";
import { listSubjectsAndTopics } from "@/lib/db/subjects";
import type { StudySessionInsert, StudySessionRow, StudySessionStatus } from "@/lib/db/types";
import { applySessionCompletionRewards } from "@/lib/gamification";
import {
  addDaysIso,
  formatUtcDateIso,
  generateFullDayPlan,
  recalculatePlanAfterMiss,
  type FullDayConfig,
} from "@/lib/scheduler";
import {
  sessionActionSchema,
  updateStudySessionSchema,
} from "@/lib/scheduler/schemas";

type RouteContext = {
  params: Promise<{ id: string }>;
};

const requestPayloadSchema = z.union([
  sessionActionSchema,
  updateStudySessionSchema,
]);

const DEFAULT_FULL_DAY_CONFIG: FullDayConfig = {
  wakeTime: "07:00",
  sleepTime: "23:00",
  collegeBlocks: [{ start: "09:00", end: "14:00", label: "College Lectures & Lab" }],
  meals: [
    { start: "08:00", end: "08:30", label: "Breakfast" },
    { start: "14:00", end: "14:45", label: "Lunch" },
    { start: "20:00", end: "20:45", label: "Dinner" },
  ],
  commitments: [],
  breakMinutes: 10,
  maxSessionMinutes: 90,
};

function mapActionToStatus(action: "done" | "missed" | "skip" | "planned"): StudySessionStatus {
  if (action === "skip") return "rescheduled";
  return action;
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  const parsedId = uuidParamSchema.safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json(
      { error: formatZodError(parsedId.error) },
      { status: 400 }
    );
  }

  const parsedBody = await parseJsonBody(request, requestPayloadSchema);
  if (parsedBody.errorResponse) return parsedBody.errorResponse;

  const actionPayload =
    "action" in parsedBody.data
      ? parsedBody.data
      : {
          action:
            parsedBody.data.status === "rescheduled"
              ? ("skip" as const)
              : parsedBody.data.status,
          todayDate: undefined,
          availableHoursPerDay: 4,
          blockedDays: [] as string[],
          maxSessionMinutes: undefined,
          fullDay: undefined,
        };

  const action = actionPayload.action;
  const localDate =
    "localDate" in actionPayload && actionPayload.localDate
      ? actionPayload.localDate
      : undefined;
  const todayDate =
    actionPayload.todayDate ?? localDate ?? formatUtcDateIso(new Date());
  const activityDate = localDate ?? todayDate;

  // 1. Load target session + linked topic in one joined roundtrip
  const { data: existingSession, error: fetchError } = await auth.supabase
    .from("study_sessions")
    .select(
      "id, user_id, topic_id, planned_date, planned_minutes, status, created_at, topics(id, difficulty, importance, status, estimated_minutes)"
    )
    .eq("id", parsedId.data)
    .eq("user_id", auth.user.id)
    .maybeSingle();

  if (fetchError) {
    return NextResponse.json(
      { error: `Failed to fetch study session: ${fetchError.message}` },
      { status: 500 }
    );
  }

  if (!existingSession) {
    return NextResponse.json(
      { error: "Study session not found." },
      { status: 404 }
    );
  }

  const joinedTopic = Array.isArray(existingSession.topics)
    ? (existingSession.topics[0] ?? null)
    : existingSession.topics;

  const nextStatus = mapActionToStatus(action);

  // 2. Handle "done": update session + topic status + XP + daily streak + achievements
  if (action === "done") {
    const [
      profileRes,
      userSessionsRes,
      revisionsRes,
      attemptsRes,
      subjectsRes,
      topicsRes,
      existingAchRes,
    ] = await Promise.all([
      auth.supabase
        .from("profiles")
        .select("id, xp, streak, last_active_date")
        .eq("id", auth.user.id)
        .maybeSingle(),
      auth.supabase
        .from("study_sessions")
        .select("id, topic_id, planned_date, planned_minutes, status")
        .eq("user_id", auth.user.id),
      auth.supabase
        .from("revisions")
        .select("topic_id, interval_days, done")
        .eq("user_id", auth.user.id),
      auth.supabase
        .from("quiz_attempts")
        .select("score, total")
        .eq("user_id", auth.user.id),
      auth.supabase.from("subjects").select("id").eq("user_id", auth.user.id),
      auth.supabase
        .from("topics")
        .select("id, subject_id, status")
        .eq("user_id", auth.user.id),
      auth.supabase.from("achievements").select("code").eq("user_id", auth.user.id),
    ]);

    if (
      profileRes.error ||
      userSessionsRes.error ||
      revisionsRes.error ||
      attemptsRes.error ||
      subjectsRes.error ||
      topicsRes.error ||
      existingAchRes.error
    ) {
      const msg =
        profileRes.error?.message ??
        userSessionsRes.error?.message ??
        revisionsRes.error?.message ??
        attemptsRes.error?.message ??
        subjectsRes.error?.message ??
        topicsRes.error?.message ??
        existingAchRes.error?.message ??
        "Database error";
      return NextResponse.json({ error: msg }, { status: 500 });
    }

    const topicRow = joinedTopic;
    const profileRow = profileRes.data;
    const allUserSessions = userSessionsRes.data ?? [];

    // Avoid granting duplicate XP if the session was already marked done
    if (existingSession.status === "done") {
      const { data: updatedSession, error: updateSessError } = await auth.supabase
        .from("study_sessions")
        .update({ status: "done" })
        .eq("id", existingSession.id)
        .eq("user_id", auth.user.id)
        .select("id, user_id, topic_id, planned_date, planned_minutes, status, created_at")
        .single();

      if (updateSessError || !updatedSession) {
        return NextResponse.json(
          { error: `Failed to complete study session: ${updateSessError?.message ?? "Unknown"}` },
          { status: 500 }
        );
      }

      invalidateUserDataTags(
        auth.user.id,
        ["sessions", "schedule", "dashboard"],
        [topicTag(existingSession.topic_id)]
      );

      return NextResponse.json({
        ok: true,
        action,
        session: updatedSession,
        rewards: {
          xpEarned: 0,
          dailyGoalBonusXp: 0,
          nextXp: profileRow?.xp ?? 0,
          nextStreak: profileRow?.streak ?? 0,
          nextLastActiveDate: profileRow?.last_active_date ?? activityDate,
          nextTopicStatus: topicRow?.status ?? "done",
          streakIncremented: false,
        },
        unlockedAchievements: [],
      });
    }

    const completedMinutesBeforeToday = allUserSessions
      .filter(
        (row) =>
          row.status === "done" &&
          row.planned_date === activityDate &&
          row.id !== existingSession.id
      )
      .reduce((sum, row) => sum + row.planned_minutes, 0);

    const allTopicSessions = allUserSessions.filter(
      (row) => row.topic_id === existingSession.topic_id
    );
    const doneMinutesIncludingCurrent = allTopicSessions.reduce(
      (sum, row) => {
        if (row.id === existingSession.id || row.status === "done") {
          return sum + row.planned_minutes;
        }
        return sum;
      },
      0
    );
    const remainingPlannedCount = allTopicSessions.filter(
      (row) => row.id !== existingSession.id && row.status === "planned"
    ).length;

    const rewards = applySessionCompletionRewards({
      profile: {
        xp: profileRow?.xp ?? 0,
        streak: profileRow?.streak ?? 0,
        lastActiveDate: profileRow?.last_active_date ?? null,
      },
      session: {
        plannedMinutes: existingSession.planned_minutes,
        difficulty: topicRow?.difficulty ?? 3,
        importance: topicRow?.importance ?? 3,
      },
      topic: {
        status: topicRow?.status ?? "pending",
        estimatedMinutes: topicRow?.estimated_minutes ?? existingSession.planned_minutes,
        totalDoneMinutesIncludingCurrent: doneMinutesIncludingCurrent,
        remainingPlannedSessionsExcludingCurrent: remainingPlannedCount,
      },
      activityDate,
      completedMinutesBeforeToday,
    });

    const shouldCreateRevisions =
      Boolean(topicRow) &&
      rewards.nextTopicStatus === "done" &&
      topicRow!.status !== "done";

    const allRevisions = revisionsRes.data ?? [];
    const topicExistingRevisions = allRevisions.filter(
      (r) => r.topic_id === existingSession.topic_id
    );
    const doneRevisionsCount = allRevisions.filter((r) => r.done).length;

    const updatedSnapshotSessions = allUserSessions.map((s) =>
      s.id === existingSession.id ? { ...s, status: "done" as const } : s
    );
    const updatedSnapshotTopics = (topicsRes.data ?? []).map((t) =>
      topicRow && t.id === topicRow.id ? { ...t, status: rewards.nextTopicStatus } : t
    );

    const achPreview = await previewAchievementsForState(auth.supabase, auth.user.id, {
      xp: rewards.nextXp,
      streak: rewards.nextStreak,
      sessions: updatedSnapshotSessions,
      doneRevisionsCount,
      attempts: attemptsRes.data ?? [],
      subjects: subjectsRes.data ?? [],
      topics: updatedSnapshotTopics,
      existingCodes: new Set((existingAchRes.data ?? []).map((a) => a.code)),
    });

    const finalXp = rewards.nextXp + achPreview.candidateBadgeXp;

    const [sessionUpdateRes, topicUpdateRes, profileUpdateRes, achInsertRes] =
      await Promise.all([
        auth.supabase
          .from("study_sessions")
          .update({ status: "done" })
          .eq("id", existingSession.id)
          .eq("user_id", auth.user.id)
          .select("id, user_id, topic_id, planned_date, planned_minutes, status, created_at")
          .single(),
        topicRow
          ? auth.supabase
              .from("topics")
              .update({ status: rewards.nextTopicStatus })
              .eq("id", topicRow.id)
              .eq("user_id", auth.user.id)
          : Promise.resolve({ error: null }),
        auth.supabase.from("profiles").upsert(
          {
            id: auth.user.id,
            xp: finalXp,
            streak: rewards.nextStreak,
            last_active_date: rewards.nextLastActiveDate,
          },
          { onConflict: "id" }
        ),
        achPreview.newlyUnlocked.length > 0
          ? auth.supabase.from("achievements").insert(
              achPreview.newlyUnlocked.map((ach) => ({
                user_id: auth.user.id,
                code: ach.code,
              }))
            )
          : Promise.resolve({ error: null }),
        shouldCreateRevisions
          ? ensureSpacedRevisionsForTopic(auth.supabase, {
              userId: auth.user.id,
              topicId: topicRow!.id,
              completedDate: activityDate,
              existingRevisions: topicExistingRevisions,
            }).catch(() => [])
          : Promise.resolve([]),
      ]);

    const { data: updatedSession, error: updateSessError } = sessionUpdateRes;
    if (updateSessError || !updatedSession) {
      return NextResponse.json(
        { error: `Failed to complete study session: ${updateSessError?.message ?? "Unknown"}` },
        { status: 500 }
      );
    }
    if (topicUpdateRes.error) {
      return NextResponse.json(
        { error: `Session saved, but failed to update topic status: ${topicUpdateRes.error.message}` },
        { status: 500 }
      );
    }
    if (profileUpdateRes.error) {
      return NextResponse.json(
        { error: `Session saved, but failed to update XP/streak: ${profileUpdateRes.error.message}` },
        { status: 500 }
      );
    }

    const unlockedAchievements =
      achInsertRes && !achInsertRes.error ? achPreview.newlyUnlocked : [];
    const badgeXpAwarded = unlockedAchievements.reduce(
      (sum, a) => sum + a.xpReward,
      0
    );

    invalidateUserDataTags(
      auth.user.id,
      [
        "sessions",
        "schedule",
        "dashboard",
        "topics",
        "revisions",
        "rewards",
        "history",
        "profile",
      ],
      [topicTag(existingSession.topic_id)]
    );

    return NextResponse.json({
      ok: true,
      action,
      session: updatedSession,
      rewards: {
        ...rewards,
        xpEarned: rewards.xpEarned + badgeXpAwarded,
        nextXp: rewards.nextXp + badgeXpAwarded,
      },
      unlockedAchievements,
    });
  }

  // 3. Handle "planned" (simple status revert without automatic recalculation)
  if (action === "planned") {
    const { data: updatedSession, error: updateError } = await auth.supabase
      .from("study_sessions")
      .update({ status: "planned" })
      .eq("id", existingSession.id)
      .eq("user_id", auth.user.id)
      .select("id, user_id, topic_id, planned_date, planned_minutes, status, created_at")
      .single();

    if (updateError || !updatedSession) {
      return NextResponse.json(
        { error: `Failed to update study session: ${updateError?.message ?? "Unknown"}` },
        { status: 500 }
      );
    }

    invalidateUserDataTags(
      auth.user.id,
      ["sessions", "schedule", "dashboard", "rewards", "history"],
      [topicTag(existingSession.topic_id)]
    );

    return NextResponse.json({
      ok: true,
      action,
      session: updatedSession,
    });
  }

  // 4. Handle "missed" or "skip": mark session and load recalculation state in parallel
  try {
    const [markRes, subjectTopics, sessionsRes] = await Promise.all([
      auth.supabase
        .from("study_sessions")
        .update({ status: nextStatus })
        .eq("id", existingSession.id)
        .eq("user_id", auth.user.id)
        .select("id, user_id, topic_id, planned_date, planned_minutes, status, created_at")
        .single(),
      listSubjectsAndTopics(auth.supabase, auth.user.id),
      auth.supabase
        .from("study_sessions")
        .select("id, user_id, topic_id, planned_date, planned_minutes, status, created_at")
        .eq("user_id", auth.user.id)
        .order("planned_date", { ascending: true })
        .order("created_at", { ascending: true }),
    ]);

    if (markRes.error || !markRes.data) {
      return NextResponse.json(
        { error: `Failed to update study session: ${markRes.error?.message ?? "Unknown"}` },
        { status: 500 }
      );
    }

    if (sessionsRes.error) {
      throw new Error(
        `Failed to load study sessions: ${sessionsRes.error.message}`
      );
    }

    const updatedSession = markRes.data;
    const { subjects, topics } = subjectTopics;
    const mergedSessionRows = (sessionsRes.data ?? []).map((row) =>
      row.id === updatedSession.id ? updatedSession : row
    );

    const allSessions = buildDetailedStudySessions(
      mergedSessionRows,
      topics,
      subjects
    );

    const recalcStartDate =
      existingSession.planned_date < todayDate
        ? todayDate
        : addDaysIso(existingSession.planned_date, 1);

    // Deduct untouched same-day planned minutes on [todayDate .. recalcStartDate - 1]
    // so they are neither duplicated nor wiped out.
    const sameDayKeptMinutes = new Map<string, number>();
    for (const s of allSessions) {
      if (
        s.status === "planned" &&
        s.planned_date >= todayDate &&
        s.planned_date < recalcStartDate
      ) {
        sameDayKeptMinutes.set(
          s.topic_id,
          (sameDayKeptMinutes.get(s.topic_id) ?? 0) + s.planned_minutes
        );
      }
    }

    const recalcResult = recalculatePlanAfterMiss({
      subjects: subjects.map((subject) => ({
        id: subject.id,
        name: subject.name,
        examDate: subject.exam_date,
      })),
      topics: topics.map((topic) => {
        const keptToday = sameDayKeptMinutes.get(topic.id) ?? 0;
        const remainingEstimate = Math.max(0, topic.estimated_minutes - keptToday);
        return {
          id: topic.id,
          subjectId: topic.subject_id,
          subjectName: topic.subjectName,
          name: topic.name,
          difficulty: topic.difficulty,
          importance: topic.importance,
          confidence: topic.confidence,
          estimatedMinutes: remainingEstimate,
          status:
            remainingEstimate === 0 &&
            (topic.status === "pending" || topic.status === "in_progress")
              ? "done"
              : topic.status,
        };
      }),
      existingSessions: allSessions.map((s) => ({
        id: s.id,
        topicId: s.topic_id,
        topicName: s.topicName,
        subjectId: s.subjectId,
        subjectName: s.subjectName,
        plannedDate: s.planned_date,
        plannedMinutes: s.planned_minutes,
        status: s.status,
      })),
      recalcStartDate,
      availableHoursPerDay: actionPayload.availableHoursPerDay,
      blockedDays: actionPayload.blockedDays,
      maxSessionMinutes:
        actionPayload.maxSessionMinutes ??
        actionPayload.fullDay?.maxSessionMinutes ??
        90,
      triggerReason: action === "skip" ? "skip" : "missed",
    });

    // Replace future "planned" sessions from recalcStartDate onward with recalculated sessions
    const { error: deleteError } = await auth.supabase
      .from("study_sessions")
      .delete()
      .eq("user_id", auth.user.id)
      .eq("status", "planned")
      .gte("planned_date", recalcStartDate);

    if (deleteError) {
      return NextResponse.json(
        { error: `Failed to clear outdated future sessions: ${deleteError.message}` },
        { status: 500 }
      );
    }

    let insertedSessions: StudySessionRow[] = [];
    if (recalcResult.newPlan.sessions.length > 0) {
      const rowsToInsert: StudySessionInsert[] = recalcResult.newPlan.sessions.map(
        (s) => ({
          user_id: auth.user.id,
          topic_id: s.topicId,
          planned_date: s.date,
          planned_minutes: s.plannedMinutes,
          status: "planned",
        })
      );

      const { data: inserted, error: insertError } = await auth.supabase
        .from("study_sessions")
        .insert(rowsToInsert)
        .select(
          "id, user_id, topic_id, planned_date, planned_minutes, status, created_at"
        );

      if (insertError) {
        return NextResponse.json(
          { error: `Failed to save recalculated sessions: ${insertError.message}` },
          { status: 500 }
        );
      }
      insertedSessions = inserted ?? [];
    }

    const fullDayConfig: FullDayConfig = actionPayload.fullDay ?? {
      ...DEFAULT_FULL_DAY_CONFIG,
      maxSessionMinutes: actionPayload.maxSessionMinutes ?? 90,
    };

    const fullDayPlan = generateFullDayPlan(
      recalcResult.newPlan.sessions,
      fullDayConfig
    );

    invalidateUserDataTags(auth.user.id, [
      "sessions",
      "schedule",
      "dashboard",
      "rewards",
      "history",
    ]);

    return NextResponse.json({
      ok: true,
      action,
      session: updatedSession,
      recalcStartDate,
      recalculation: recalcResult,
      fullDayPlan,
      insertedSessions,
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to recalculate schedule.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
