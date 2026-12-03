import { cacheLife, cacheTag } from "next/cache";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { shareTag, subjectTag, topicTag, userTag } from "./cache-tags";
import {
  getPublicSharedStudyPlan,
  getUserProgressDashboardData,
  type ProgressDashboardPayload,
  type PublicSharedPlanPayload,
} from "./gamification";
import { getUserHistoryData } from "./history";
import {
  buildRevisionsWithContext,
  buildWeakTopicReports,
  getTopicStudyBundle,
  type TopicStudyBundle,
} from "./revisions";
import {
  buildDetailedStudySessions,
  listUserStudySessions,
  type StudySessionWithDetails,
} from "./schedule";
import {
  buildSubjectsWithStats,
  buildTopicsWithSubject,
  getSubjectDetail,
  listSubjectsAndTopics,
  listSubjectsWithStats,
  listUserTopics,
  SUBJECT_COLUMNS,
  TOPIC_COLUMNS,
  type SubjectDetailData,
  type SubjectWithStats,
  type TopicWithSubject,
} from "./subjects";
import { createSupabaseAdminClient } from "./supabase-admin";
import type { Database, ProfileRow } from "./types";
import { getSubjectPyqAnalysis, type SubjectPyqAnalysis } from "./pyq";
import {
  getUserLlmUsageSummary,
  type LlmUsageAnalyticsSummary,
} from "@/lib/llm/rate-limit";
import type { HistoryData } from "@/lib/mock";
import type { RevisionWithTopicContext, WeakTopicReport } from "@/lib/scheduler";

const SHORT_CACHE_LIFE = {
  stale: 30,
  revalidate: 60,
  expire: 300,
} as const;

export interface DashboardPagePayload {
  profile: ProfileRow | null;
  subjects: SubjectWithStats[];
  topics: TopicWithSubject[];
  sessions: StudySessionWithDetails[];
  dueRevisions: RevisionWithTopicContext[];
  weakTopics: WeakTopicReport[];
}

async function readProfileRowCached(
  userId: string
): Promise<ProfileRow | null | undefined> {
  "use cache";
  cacheLife(SHORT_CACHE_LIFE);
  cacheTag(userTag(userId), userTag(userId, "profile"));

  const admin = createSupabaseAdminClient();
  if (!admin) return undefined;

  const { data, error } = await admin
    .from("profiles")
    .select("id, name, xp, streak, last_active_date, created_at")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    throw error;
  }
  return data ?? null;
}

export async function getCachedUserProfileRow(
  userId: string
): Promise<ProfileRow | null | undefined> {
  try {
    return await readProfileRowCached(userId);
  } catch {
    return undefined;
  }
}

async function loadDashboardUncached(
  client: SupabaseClient<Database>,
  userId: string,
  todayDate: string
): Promise<DashboardPagePayload> {
  const [
    profileRes,
    subjectsRes,
    topicsRes,
    sessionsRes,
    revisionsRes,
    quizzesRes,
    attemptsRes,
  ] = await Promise.all([
    client
      .from("profiles")
      .select("id, name, xp, streak, last_active_date, created_at")
      .eq("id", userId)
      .maybeSingle(),
    client
      .from("subjects")
      .select(SUBJECT_COLUMNS)
      .eq("user_id", userId)
      .order("exam_date", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: false }),
    client
      .from("topics")
      .select(TOPIC_COLUMNS)
      .eq("user_id", userId)
      .order("importance", { ascending: false })
      .order("created_at", { ascending: false }),
    client
      .from("study_sessions")
      .select("id, user_id, topic_id, planned_date, planned_minutes, status, created_at")
      .eq("user_id", userId)
      .order("planned_date", { ascending: true })
      .order("created_at", { ascending: true }),
    client
      .from("revisions")
      .select("id, topic_id, user_id, due_date, interval_days, stage, done, created_at")
      .eq("user_id", userId)
      .order("due_date", { ascending: true })
      .order("stage", { ascending: true }),
    client.from("quizzes").select("id, topic_id").eq("user_id", userId),
    client
      .from("quiz_attempts")
      .select("id, quiz_id, score, total, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
  ]);

  if (subjectsRes.error) throw new Error(`Unable to load subjects: ${subjectsRes.error.message}`);
  if (topicsRes.error) throw new Error(`Unable to load topics: ${topicsRes.error.message}`);
  if (sessionsRes.error) throw new Error(`Failed to load study sessions: ${sessionsRes.error.message}`);
  if (revisionsRes.error) throw new Error(`Failed to load revisions: ${revisionsRes.error.message}`);
  if (quizzesRes.error) throw new Error(`Failed to load quizzes: ${quizzesRes.error.message}`);
  if (attemptsRes.error) throw new Error(`Failed to load quiz attempts: ${attemptsRes.error.message}`);

  const subjectRows = subjectsRes.data ?? [];
  const topicRows = topicsRes.data ?? [];
  const subjects = buildSubjectsWithStats(subjectRows, topicRows);
  const topics = buildTopicsWithSubject(topicRows, subjectRows);
  const sessions = buildDetailedStudySessions(
    sessionsRes.data ?? [],
    topics,
    subjectRows
  );
  const dueRevisions = buildRevisionsWithContext(
    revisionsRes.data ?? [],
    topics,
    todayDate
  ).dueRevisions;
  const weakTopics = buildWeakTopicReports(
    topics,
    quizzesRes.data ?? [],
    attemptsRes.data ?? []
  );

  return {
    profile: profileRes.data ?? null,
    subjects,
    topics,
    sessions,
    dueRevisions,
    weakTopics,
  };
}

async function readDashboardCached(
  userId: string,
  todayDate: string
): Promise<DashboardPagePayload | null> {
  "use cache";
  cacheLife(SHORT_CACHE_LIFE);
  cacheTag(
    userTag(userId),
    userTag(userId, "dashboard"),
    userTag(userId, "profile"),
    userTag(userId, "subjects"),
    userTag(userId, "topics"),
    userTag(userId, "sessions"),
    userTag(userId, "revisions"),
    userTag(userId, "quizzes")
  );

  const admin = createSupabaseAdminClient();
  if (!admin) return null;
  return loadDashboardUncached(admin, userId, todayDate);
}

export async function getCachedDashboardPayload(
  fallbackSupabase: SupabaseClient<Database>,
  userId: string,
  todayDate: string
): Promise<DashboardPagePayload> {
  const cached = await readDashboardCached(userId, todayDate);
  if (cached) return cached;
  return loadDashboardUncached(fallbackSupabase, userId, todayDate);
}

async function readSubjectsWithStatsCached(
  userId: string
): Promise<SubjectWithStats[] | null> {
  "use cache";
  cacheLife(SHORT_CACHE_LIFE);
  cacheTag(userTag(userId), userTag(userId, "subjects"), userTag(userId, "topics"));

  const admin = createSupabaseAdminClient();
  if (!admin) return null;
  return listSubjectsWithStats(admin, userId);
}

export async function getCachedSubjectsWithStats(
  fallbackSupabase: SupabaseClient<Database>,
  userId: string
): Promise<SubjectWithStats[]> {
  const cached = await readSubjectsWithStatsCached(userId);
  if (cached) return cached;
  return listSubjectsWithStats(fallbackSupabase, userId);
}

async function readSubjectsAndTopicsCached(userId: string): Promise<{
  subjects: SubjectWithStats[];
  topics: TopicWithSubject[];
} | null> {
  "use cache";
  cacheLife(SHORT_CACHE_LIFE);
  cacheTag(userTag(userId), userTag(userId, "subjects"), userTag(userId, "topics"));

  const admin = createSupabaseAdminClient();
  if (!admin) return null;
  return listSubjectsAndTopics(admin, userId);
}

export async function getCachedSubjectsAndTopics(
  fallbackSupabase: SupabaseClient<Database>,
  userId: string
): Promise<{
  subjects: SubjectWithStats[];
  topics: TopicWithSubject[];
}> {
  const cached = await readSubjectsAndTopicsCached(userId);
  if (cached) return cached;
  return listSubjectsAndTopics(fallbackSupabase, userId);
}

async function readUserTopicsCached(
  userId: string
): Promise<TopicWithSubject[] | null> {
  "use cache";
  cacheLife(SHORT_CACHE_LIFE);
  cacheTag(userTag(userId), userTag(userId, "topics"), userTag(userId, "subjects"));

  const admin = createSupabaseAdminClient();
  if (!admin) return null;
  return listUserTopics(admin, userId);
}

export async function getCachedUserTopics(
  fallbackSupabase: SupabaseClient<Database>,
  userId: string
): Promise<TopicWithSubject[]> {
  const cached = await readUserTopicsCached(userId);
  if (cached) return cached;
  return listUserTopics(fallbackSupabase, userId);
}

async function readUserStudySessionsCached(
  userId: string
): Promise<StudySessionWithDetails[] | null> {
  "use cache";
  cacheLife(SHORT_CACHE_LIFE);
  cacheTag(
    userTag(userId),
    userTag(userId, "sessions"),
    userTag(userId, "schedule"),
    userTag(userId, "topics"),
    userTag(userId, "subjects")
  );

  const admin = createSupabaseAdminClient();
  if (!admin) return null;
  return listUserStudySessions(admin, userId);
}

export async function getCachedUserStudySessions(
  fallbackSupabase: SupabaseClient<Database>,
  userId: string
): Promise<StudySessionWithDetails[]> {
  const cached = await readUserStudySessionsCached(userId);
  if (cached) return cached;
  return listUserStudySessions(fallbackSupabase, userId);
}

async function readSubjectDetailCached(
  userId: string,
  subjectId: string
): Promise<SubjectDetailData | null | undefined> {
  "use cache";
  cacheLife(SHORT_CACHE_LIFE);
  cacheTag(
    userTag(userId),
    userTag(userId, "subjects"),
    userTag(userId, "topics"),
    subjectTag(subjectId)
  );

  const admin = createSupabaseAdminClient();
  if (!admin) return undefined;
  return getSubjectDetail(admin, userId, subjectId);
}

export async function getCachedSubjectDetail(
  fallbackSupabase: SupabaseClient<Database>,
  userId: string,
  subjectId: string
): Promise<SubjectDetailData | null> {
  const cached = await readSubjectDetailCached(userId, subjectId);
  if (cached !== undefined) return cached;
  return getSubjectDetail(fallbackSupabase, userId, subjectId);
}

async function readTopicStudyBundleCached(
  userId: string,
  topicId: string
): Promise<TopicStudyBundle | null | undefined> {
  "use cache";
  cacheLife(SHORT_CACHE_LIFE);
  cacheTag(
    userTag(userId),
    userTag(userId, "topics"),
    userTag(userId, "revisions"),
    userTag(userId, "quizzes"),
    topicTag(topicId)
  );

  const admin = createSupabaseAdminClient();
  if (!admin) return undefined;
  return getTopicStudyBundle(admin, userId, topicId);
}

export async function getCachedTopicStudyBundle(
  fallbackSupabase: SupabaseClient<Database>,
  userId: string,
  topicId: string
): Promise<TopicStudyBundle | null> {
  const cached = await readTopicStudyBundleCached(userId, topicId);
  if (cached !== undefined) return cached;
  return getTopicStudyBundle(fallbackSupabase, userId, topicId);
}

async function readHistoryDataCached(
  userId: string,
  todayDate: string
): Promise<HistoryData | null> {
  "use cache";
  cacheLife(SHORT_CACHE_LIFE);
  cacheTag(
    userTag(userId),
    userTag(userId, "history"),
    userTag(userId, "subjects"),
    userTag(userId, "topics"),
    userTag(userId, "sessions"),
    userTag(userId, "revisions"),
    userTag(userId, "quizzes"),
    userTag(userId, "pyq")
  );

  const admin = createSupabaseAdminClient();
  if (!admin) return null;
  return getUserHistoryData(admin, userId, todayDate);
}

export async function getCachedHistoryData(
  fallbackSupabase: SupabaseClient<Database>,
  userId: string,
  todayDate: string
): Promise<HistoryData> {
  const cached = await readHistoryDataCached(userId, todayDate);
  if (cached) return cached;
  return getUserHistoryData(fallbackSupabase, userId, todayDate);
}

async function readProgressDashboardCached(
  userId: string,
  localDate: string
): Promise<ProgressDashboardPayload | null> {
  "use cache";
  cacheLife(SHORT_CACHE_LIFE);
  cacheTag(
    userTag(userId),
    userTag(userId, "rewards"),
    userTag(userId, "profile"),
    userTag(userId, "subjects"),
    userTag(userId, "topics"),
    userTag(userId, "sessions"),
    userTag(userId, "revisions"),
    userTag(userId, "quizzes")
  );

  const admin = createSupabaseAdminClient();
  if (!admin) return null;
  return getUserProgressDashboardData(admin, userId, localDate);
}

export async function getCachedProgressDashboardData(
  fallbackSupabase: SupabaseClient<Database>,
  userId: string,
  localDate: string,
  preloadedProfile?: {
    xp: number;
    streak: number;
    lastActiveDate: string | null;
  }
): Promise<ProgressDashboardPayload> {
  const cached = await readProgressDashboardCached(userId, localDate);
  if (cached) return cached;
  return getUserProgressDashboardData(
    fallbackSupabase,
    userId,
    localDate,
    preloadedProfile
  );
}

async function readLlmUsageCached(
  userId: string
): Promise<LlmUsageAnalyticsSummary | null> {
  "use cache";
  cacheLife(SHORT_CACHE_LIFE);
  cacheTag(userTag(userId), userTag(userId, "llm-usage"));

  const admin = createSupabaseAdminClient();
  if (!admin) return null;
  return getUserLlmUsageSummary(admin, userId);
}

export async function getCachedLlmUsageSummary(
  fallbackSupabase: SupabaseClient<Database>,
  userId: string
): Promise<LlmUsageAnalyticsSummary> {
  const cached = await readLlmUsageCached(userId);
  if (cached) return cached;
  return getUserLlmUsageSummary(fallbackSupabase, userId);
}

async function readSubjectPyqAnalysisCached(
  userId: string,
  subjectId: string,
  threshold: number
): Promise<SubjectPyqAnalysis | null | undefined> {
  "use cache";
  cacheLife(SHORT_CACHE_LIFE);
  cacheTag(
    userTag(userId),
    userTag(userId, "pyq"),
    userTag(userId, "topics"),
    subjectTag(subjectId)
  );

  const admin = createSupabaseAdminClient();
  if (!admin) return undefined;
  return getSubjectPyqAnalysis(admin, userId, subjectId, threshold);
}

export async function getCachedSubjectPyqAnalysis(
  fallbackSupabase: SupabaseClient<Database>,
  userId: string,
  subjectId: string,
  threshold = 0.5,
  preloadedSubject?: { id: string; name: string; exam_date: string | null }
): Promise<SubjectPyqAnalysis | null> {
  const cached = await readSubjectPyqAnalysisCached(userId, subjectId, threshold);
  if (cached !== undefined) return cached;
  return getSubjectPyqAnalysis(
    fallbackSupabase,
    userId,
    subjectId,
    threshold,
    preloadedSubject
  );
}

export async function getCachedPublicSharedPlan(
  token: string
): Promise<PublicSharedPlanPayload> {
  "use cache";
  cacheLife({ stale: 60, revalidate: 120, expire: 600 });
  cacheTag("share", shareTag(token));

  return getPublicSharedStudyPlan(token);
}

/**
 * Helper to resolve display name safely from a Supabase User without needing an extra DB hit.
 */
export function resolveDisplayNameFromUser(user: User, preferred?: string): string {
  if (preferred && preferred.trim()) return preferred.trim().slice(0, 80);
  const full =
    typeof user.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name.trim()
      : "";
  if (full) return full.slice(0, 80);
  const metaName =
    typeof user.user_metadata?.name === "string"
      ? user.user_metadata.name.trim()
      : "";
  if (metaName) return metaName.slice(0, 80);
  return user.email?.split("@")[0]?.slice(0, 80) || "Student";
}
