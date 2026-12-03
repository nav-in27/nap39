import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseAdminClient } from "./supabase-admin";
import type { Database, StudySessionStatus, TopicStatus } from "./types";
import {
  ACHIEVEMENT_CATALOG,
  computeLevelFromXp,
  DAILY_GOAL_MINUTES,
  evaluateEligibleAchievements,
  getEffectiveStreak,
  type AchievementDefinition,
  type AchievementEvaluationMetrics,
  type LevelProgress,
  type UnlockedAchievementSummary,
} from "@/lib/gamification";
import { addDaysIso, parseIsoDateUtc } from "@/lib/scheduler";

export interface DailyProgressPoint {
  date: string;
  label: string;
  completedMinutes: number;
  plannedMinutes: number;
  goalMinutes: number;
}

export interface WeeklyProgressPoint {
  weekLabel: string;
  completedHours: number;
  sessionsDone: number;
  revisionsDone: number;
}

export interface SubjectCompletionProgress {
  subjectId: string;
  subjectName: string;
  examDate: string | null;
  totalTopics: number;
  completedTopics: number;
  completionPercent: number;
  totalMinutes: number;
  completedMinutes: number;
}

export interface ConfidenceHeatmapGroup {
  subjectId: string;
  subjectName: string;
  topics: Array<{
    id: string;
    name: string;
    confidence: number;
    difficulty: number;
    importance: number;
    status: TopicStatus;
  }>;
}

export interface UserAchievementStatus
  extends Omit<AchievementDefinition, "isEligible"> {
  unlocked: boolean;
  unlockedAt: string | null;
}

/**
 * Serializes catalog achievements without non-serializable predicate functions
 * so payloads cross the React Server -> Client Component boundary cleanly.
 */
export function buildUserAchievementStatuses(
  unlockedMap: ReadonlyMap<string, string> = new Map()
): UserAchievementStatus[] {
  return ACHIEVEMENT_CATALOG.map((def) => ({
    code: def.code,
    title: def.title,
    description: def.description,
    xpReward: def.xpReward,
    category: def.category,
    icon: def.icon,
    requirementHint: def.requirementHint,
    unlocked: unlockedMap.has(def.code),
    unlockedAt: unlockedMap.get(def.code) ?? null,
  }));
}

export interface ProgressDashboardPayload {
  xp: number;
  storedStreak: number;
  effectiveStreak: number;
  lastActiveDate: string | null;
  level: LevelProgress;
  completedMinutesToday: number;
  dailyGoalMinutes: number;
  dailyChart: DailyProgressPoint[];
  weeklyChart: WeeklyProgressPoint[];
  subjectProgress: SubjectCompletionProgress[];
  confidenceHeatmap: ConfidenceHeatmapGroup[];
  achievements: UserAchievementStatus[];
  totals: {
    sessionsDone: number;
    revisionsDone: number;
    quizAttempts: number;
  };
}

export interface PublicSharedPlanPayload {
  status: "active" | "invalid_or_revoked" | "unconfigured";
  title?: string;
  ownerFirstName?: string;
  createdAt?: string;
  subjects?: Array<{
    id: string;
    name: string;
    examDate: string | null;
  }>;
  sessions?: Array<{
    id: string;
    plannedDate: string;
    plannedMinutes: number;
    status: StudySessionStatus;
    topicName: string;
    subjectName: string;
  }>;
}

const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

interface AchievementEvalSnapshot {
  currentXp: number;
  currentStreak: number;
  sessions: ReadonlyArray<{
    planned_date: string;
    planned_minutes: number;
    status: StudySessionStatus;
  }>;
  doneRevisionsCount: number;
  attempts: ReadonlyArray<{ score: number; total: number }>;
  subjects: ReadonlyArray<{ id: string }>;
  topics: ReadonlyArray<{ subject_id: string; status: TopicStatus }>;
  existingCodes: Set<string>;
}

export interface AchievementEvalOverrides {
  xp?: number;
  streak?: number;
  sessions?: ReadonlyArray<{
    planned_date: string;
    planned_minutes: number;
    status: StudySessionStatus;
  }>;
  doneRevisionsCount?: number;
  attempts?: ReadonlyArray<{ score: number; total: number }>;
  subjects?: ReadonlyArray<{ id: string }>;
  topics?: ReadonlyArray<{ subject_id: string; status: TopicStatus }>;
  existingCodes?: Set<string>;
}

async function loadAchievementEvalSnapshot(
  supabase: SupabaseClient<Database>,
  userId: string,
  overrides?: AchievementEvalOverrides
): Promise<AchievementEvalSnapshot> {
  const skipProfileQuery =
    overrides?.xp !== undefined && overrides?.streak !== undefined;

  const [
    profileRes,
    sessionsRes,
    revisionsRes,
    attemptsRes,
    subjectsRes,
    topicsRes,
    existingAchRes,
  ] = await Promise.all([
    skipProfileQuery
      ? Promise.resolve({
          data: { xp: overrides.xp!, streak: overrides.streak! },
          error: null,
        })
      : supabase
          .from("profiles")
          .select("xp, streak")
          .eq("id", userId)
          .maybeSingle(),
    overrides?.sessions !== undefined
      ? Promise.resolve({ data: overrides.sessions, error: null })
      : supabase
          .from("study_sessions")
          .select("planned_date, planned_minutes, status")
          .eq("user_id", userId),
    overrides?.doneRevisionsCount !== undefined
      ? Promise.resolve({ data: null, error: null })
      : supabase
          .from("revisions")
          .select("id")
          .eq("user_id", userId)
          .eq("done", true),
    overrides?.attempts !== undefined
      ? Promise.resolve({ data: overrides.attempts, error: null })
      : supabase
          .from("quiz_attempts")
          .select("score, total")
          .eq("user_id", userId),
    overrides?.subjects !== undefined
      ? Promise.resolve({ data: overrides.subjects, error: null })
      : supabase.from("subjects").select("id").eq("user_id", userId),
    overrides?.topics !== undefined
      ? Promise.resolve({ data: overrides.topics, error: null })
      : supabase.from("topics").select("subject_id, status").eq("user_id", userId),
    overrides?.existingCodes !== undefined
      ? Promise.resolve({ data: null, error: null })
      : supabase.from("achievements").select("code").eq("user_id", userId),
  ]);

  return {
    currentXp: overrides?.xp ?? profileRes.data?.xp ?? 0,
    currentStreak: overrides?.streak ?? profileRes.data?.streak ?? 0,
    sessions: overrides?.sessions ?? sessionsRes.data ?? [],
    doneRevisionsCount:
      overrides?.doneRevisionsCount ?? (revisionsRes.data ?? []).length,
    attempts: overrides?.attempts ?? attemptsRes.data ?? [],
    subjects: overrides?.subjects ?? subjectsRes.data ?? [],
    topics: overrides?.topics ?? topicsRes.data ?? [],
    existingCodes:
      overrides?.existingCodes ??
      new Set((existingAchRes.data ?? []).map((r) => r.code)),
  };
}

function computeNewlyUnlockedFromSnapshot(
  snapshot: AchievementEvalSnapshot
): UnlockedAchievementSummary[] {
  const doneSessions = snapshot.sessions.filter((s) => s.status === "done");

  const dailyDoneMins = new Map<string, number>();
  for (const s of doneSessions) {
    dailyDoneMins.set(
      s.planned_date,
      (dailyDoneMins.get(s.planned_date) ?? 0) + s.planned_minutes
    );
  }
  const hasMetDailyGoal = Array.from(dailyDoneMins.values()).some(
    (mins) => mins >= DAILY_GOAL_MINUTES
  );

  const hasQuiz80Plus = snapshot.attempts.some(
    (a) => a.total > 0 && a.score / a.total >= 0.8
  );

  const topicsBySubject = new Map<string, { total: number; done: number }>();
  for (const t of snapshot.topics) {
    const bucket = topicsBySubject.get(t.subject_id) ?? { total: 0, done: 0 };
    bucket.total += 1;
    if (t.status === "done" || t.status === "revised") {
      bucket.done += 1;
    }
    topicsBySubject.set(t.subject_id, bucket);
  }

  let completedSubjectsCount = 0;
  for (const sub of snapshot.subjects) {
    const stats = topicsBySubject.get(sub.id);
    if (stats && stats.total > 0 && stats.done === stats.total) {
      completedSubjectsCount += 1;
    }
  }

  const metrics: AchievementEvaluationMetrics = {
    completedSessionsCount: doneSessions.length,
    completedRevisionsCount: snapshot.doneRevisionsCount,
    currentStreak: snapshot.currentStreak,
    totalXp: snapshot.currentXp,
    hasQuiz80Plus,
    completedSubjectsCount,
    hasMetDailyGoal,
  };

  return evaluateEligibleAchievements(metrics, snapshot.existingCodes);
}

export async function evaluateAndUnlockAchievements(
  supabase: SupabaseClient<Database>,
  userId: string,
  knownProfile?: AchievementEvalOverrides
): Promise<{
  unlockedAchievements: UnlockedAchievementSummary[];
  badgeXpAwarded: number;
  totalXp: number;
}> {
  const snapshot = await loadAchievementEvalSnapshot(
    supabase,
    userId,
    knownProfile
  );
  const newlyUnlocked = computeNewlyUnlockedFromSnapshot(snapshot);

  let badgeXpAwarded = 0;
  if (newlyUnlocked.length > 0) {
    const { error: insertErr } = await supabase.from("achievements").insert(
      newlyUnlocked.map((ach) => ({
        user_id: userId,
        code: ach.code,
      }))
    );

    if (!insertErr) {
      badgeXpAwarded = newlyUnlocked.reduce((sum, a) => sum + a.xpReward, 0);
      if (badgeXpAwarded > 0) {
        await supabase
          .from("profiles")
          .upsert(
            { id: userId, xp: snapshot.currentXp + badgeXpAwarded },
            { onConflict: "id" }
          );
      }
    }
  }

  return {
    unlockedAchievements: newlyUnlocked,
    badgeXpAwarded,
    totalXp: snapshot.currentXp + badgeXpAwarded,
  };
}

export async function previewAchievementsForState(
  supabase: SupabaseClient<Database>,
  userId: string,
  overrides?: AchievementEvalOverrides
): Promise<{
  currentXp: number;
  newlyUnlocked: UnlockedAchievementSummary[];
  candidateBadgeXp: number;
}> {
  const snapshot = await loadAchievementEvalSnapshot(supabase, userId, overrides);
  const newlyUnlocked = computeNewlyUnlockedFromSnapshot(snapshot);
  const candidateBadgeXp = newlyUnlocked.reduce((sum, a) => sum + a.xpReward, 0);
  return {
    currentXp: snapshot.currentXp,
    newlyUnlocked,
    candidateBadgeXp,
  };
}

/**
 * Shared helper to credit XP from non-session events (revisions, quizzes) and
 * immediately check/unlock any eligible achievements in minimal parallel DB roundtrips.
 */
export async function awardXpAndCheckAchievements(
  supabase: SupabaseClient<Database>,
  params: {
    userId: string;
    xpDelta: number;
    overrides?: AchievementEvalOverrides;
  }
): Promise<{
  xpEarned: number;
  nextXp: number;
  unlockedAchievements: UnlockedAchievementSummary[];
}> {
  const snapshot = await loadAchievementEvalSnapshot(
    supabase,
    params.userId,
    params.overrides
  );
  const safeDelta = Math.max(0, Math.round(params.xpDelta));
  const nextXpBeforeBadges = snapshot.currentXp + safeDelta;
  snapshot.currentXp = nextXpBeforeBadges;

  const newlyUnlocked = computeNewlyUnlockedFromSnapshot(snapshot);
  const candidateBadgeXp = newlyUnlocked.reduce((sum, a) => sum + a.xpReward, 0);

  let badgeXpAwarded = 0;
  if (newlyUnlocked.length > 0) {
    const { error: achErr } = await supabase.from("achievements").insert(
      newlyUnlocked.map((ach) => ({
        user_id: params.userId,
        code: ach.code,
      }))
    );
    if (!achErr) {
      badgeXpAwarded = candidateBadgeXp;
    }
  }

  const finalXp = nextXpBeforeBadges + badgeXpAwarded;
  if (safeDelta + badgeXpAwarded > 0) {
    await supabase
      .from("profiles")
      .upsert({ id: params.userId, xp: finalXp }, { onConflict: "id" });
  }

  return {
    xpEarned: safeDelta + badgeXpAwarded,
    nextXp: finalXp,
    unlockedAchievements: badgeXpAwarded > 0 ? newlyUnlocked : [],
  };
}

export async function getUserProgressDashboardData(
  supabase: SupabaseClient<Database>,
  userId: string,
  localDate: string,
  preloadedProfile?: {
    xp: number;
    streak: number;
    lastActiveDate: string | null;
  }
): Promise<ProgressDashboardPayload> {
  const [
    profileRes,
    subjectsRes,
    topicsRes,
    sessionsRes,
    revisionsRes,
    attemptsRes,
    achRes,
  ] = await Promise.all([
    preloadedProfile
      ? Promise.resolve({
          data: {
            xp: preloadedProfile.xp,
            streak: preloadedProfile.streak,
            last_active_date: preloadedProfile.lastActiveDate,
          },
          error: null,
        })
      : supabase
          .from("profiles")
          .select("xp, streak, last_active_date")
          .eq("id", userId)
          .maybeSingle(),
    supabase
      .from("subjects")
      .select("id, name, exam_date")
      .eq("user_id", userId)
      .order("exam_date", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("topics")
      .select("id, subject_id, name, confidence, difficulty, importance, status, estimated_minutes")
      .eq("user_id", userId),
    supabase
      .from("study_sessions")
      .select("id, topic_id, planned_date, planned_minutes, status")
      .eq("user_id", userId),
    supabase
      .from("revisions")
      .select("id, due_date, done")
      .eq("user_id", userId),
    supabase
      .from("quiz_attempts")
      .select("id")
      .eq("user_id", userId),
    supabase
      .from("achievements")
      .select("code, unlocked_at")
      .eq("user_id", userId),
  ]);

  const subjects = subjectsRes.data ?? [];
  const topics = topicsRes.data ?? [];
  const xp = profileRes.data?.xp ?? 0;
  const storedStreak = profileRes.data?.streak ?? 0;
  const lastActiveDate = profileRes.data?.last_active_date ?? null;
  const effectiveStreak = getEffectiveStreak({
    storedStreak,
    lastActiveDate,
    localDate,
  });

  const sessions = sessionsRes.data ?? [];
  const revisions = revisionsRes.data ?? [];

  // Pre-group sessions by planned_date and topics by subject_id in single linear passes
  const topicsBySubjectId = new Map<string, typeof topics>();
  for (const t of topics) {
    const arr = topicsBySubjectId.get(t.subject_id);
    if (arr) arr.push(t);
    else topicsBySubjectId.set(t.subject_id, [t]);
  }

  // 1. Last 7 local days daily bar data
  const dailyChart: DailyProgressPoint[] = [];
  for (let offset = -6; offset <= 0; offset += 1) {
    const dayIso = addDaysIso(localDate, offset);
    const dt = parseIsoDateUtc(dayIso);
    const daySessions = sessions.filter((s) => s.planned_date === dayIso);
    const completedMinutes = daySessions
      .filter((s) => s.status === "done")
      .reduce((sum, s) => sum + s.planned_minutes, 0);
    const plannedMinutes = daySessions.reduce(
      (sum, s) => sum + s.planned_minutes,
      0
    );

    dailyChart.push({
      date: dayIso,
      label: WEEKDAY_LABELS[dt.getUTCDay()],
      completedMinutes,
      plannedMinutes,
      goalMinutes: DAILY_GOAL_MINUTES,
    });
  }

  // 2. Last 4 weekly blocks
  const weeklyChart: WeeklyProgressPoint[] = [];
  for (let weekIdx = 3; weekIdx >= 0; weekIdx -= 1) {
    const endDate = addDaysIso(localDate, -weekIdx * 7);
    const startDate = addDaysIso(endDate, -6);

    const weekDoneSessions = sessions.filter(
      (s) =>
        s.status === "done" &&
        s.planned_date >= startDate &&
        s.planned_date <= endDate
    );
    const weekDoneMinutes = weekDoneSessions.reduce(
      (sum, s) => sum + s.planned_minutes,
      0
    );
    const weekDoneRevs = revisions.filter(
      (r) => r.done && r.due_date >= startDate && r.due_date <= endDate
    ).length;

    weeklyChart.push({
      weekLabel:
        weekIdx === 0 ? "This Week" : weekIdx === 1 ? "Last Week" : `${weekIdx + 1}w Ago`,
      completedHours: Number((weekDoneMinutes / 60).toFixed(1)),
      sessionsDone: weekDoneSessions.length,
      revisionsDone: weekDoneRevs,
    });
  }

  // 3. Per-subject syllabus completion %
  const subjectProgress: SubjectCompletionProgress[] = subjects.map((sub) => {
    const subTopics = topicsBySubjectId.get(sub.id) ?? [];
    const completedTopics = subTopics.filter(
      (t) => t.status === "done" || t.status === "revised"
    ).length;
    const totalMinutes = subTopics.reduce(
      (sum, t) => sum + t.estimated_minutes,
      0
    );
    const completedMinutes = subTopics
      .filter((t) => t.status === "done" || t.status === "revised")
      .reduce((sum, t) => sum + t.estimated_minutes, 0);
    const completionPercent =
      subTopics.length > 0
        ? Math.round((completedTopics / subTopics.length) * 100)
        : 0;

    return {
      subjectId: sub.id,
      subjectName: sub.name,
      examDate: sub.exam_date,
      totalTopics: subTopics.length,
      completedTopics,
      completionPercent,
      totalMinutes,
      completedMinutes,
    };
  });

  // 4. Confidence heatmap grouped by subject
  const confidenceHeatmap: ConfidenceHeatmapGroup[] = subjects.map((sub) => ({
    subjectId: sub.id,
    subjectName: sub.name,
    topics: (topicsBySubjectId.get(sub.id) ?? []).map((t) => ({
      id: t.id,
      name: t.name,
      confidence: t.confidence,
      difficulty: t.difficulty,
      importance: t.importance,
      status: t.status,
    })),
  }));

  // 5. Table-driven achievements merged with user unlock rows
  const unlockedMap = new Map(
    (achRes.data ?? []).map((row) => [row.code, row.unlocked_at])
  );
  const achievements = buildUserAchievementStatuses(unlockedMap);

  const completedMinutesToday = sessions
    .filter((s) => s.status === "done" && s.planned_date === localDate)
    .reduce((sum, s) => sum + s.planned_minutes, 0);

  return {
    xp,
    storedStreak,
    effectiveStreak,
    lastActiveDate,
    level: computeLevelFromXp(xp),
    completedMinutesToday,
    dailyGoalMinutes: DAILY_GOAL_MINUTES,
    dailyChart,
    weeklyChart,
    subjectProgress,
    confidenceHeatmap,
    achievements,
    totals: {
      sessionsDone: sessions.filter((s) => s.status === "done").length,
      revisionsDone: revisions.filter((r) => r.done).length,
      quizAttempts: (attemptsRes.data ?? []).length,
    },
  };
}

export async function getPublicSharedStudyPlan(
  token: string
): Promise<PublicSharedPlanPayload> {
  const admin = createSupabaseAdminClient();

  if (!admin) {
    return { status: "unconfigured" };
  }

  const { data: shareRow, error: shareError } = await admin
    .from("study_plan_shares")
    .select("user_id, title, revoked_at, created_at")
    .eq("token", token)
    .is("revoked_at", null)
    .maybeSingle();

  if (shareError || !shareRow) {
    return { status: "invalid_or_revoked" };
  }

  const [profileRes, subjectsRes, topicsRes, sessionsRes] = await Promise.all([
    admin
      .from("profiles")
      .select("name")
      .eq("id", shareRow.user_id)
      .maybeSingle(),
    admin
      .from("subjects")
      .select("id, name, exam_date")
      .eq("user_id", shareRow.user_id)
      .order("exam_date", { ascending: true, nullsFirst: false }),
    admin
      .from("topics")
      .select("id, name, subject_id")
      .eq("user_id", shareRow.user_id),
    admin
      .from("study_sessions")
      .select("id, topic_id, planned_date, planned_minutes, status")
      .eq("user_id", shareRow.user_id)
      .order("planned_date", { ascending: true }),
  ]);

  const subjectMap = new Map(
    (subjectsRes.data ?? []).map((s) => [s.id, s.name])
  );
  const topicMap = new Map(
    (topicsRes.data ?? []).map((t) => [t.id, t])
  );

  const firstName =
    (profileRes.data?.name ?? "Student").split(/\s+/)[0] || "Student";

  return {
    status: "active",
    title: shareRow.title,
    ownerFirstName: firstName,
    createdAt: shareRow.created_at,
    subjects: (subjectsRes.data ?? []).map((s) => ({
      id: s.id,
      name: s.name,
      examDate: s.exam_date,
    })),
    sessions: (sessionsRes.data ?? []).map((sess) => {
      const topic = topicMap.get(sess.topic_id);
      return {
        id: sess.id,
        plannedDate: sess.planned_date,
        plannedMinutes: sess.planned_minutes,
        status: sess.status,
        topicName: topic?.name ?? "Study Topic",
        subjectName: topic
          ? (subjectMap.get(topic.subject_id) ?? "Subject")
          : "Subject",
      };
    }),
  };
}
