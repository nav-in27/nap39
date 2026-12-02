import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, SubjectRow, TopicRow, UnitRow } from "./types";

export const SUBJECT_COLUMNS =
  "id, user_id, name, exam_date, syllabus_hash, status, created_at" as const;

export const UNIT_COLUMNS =
  "id, subject_id, name, order_index, created_at" as const;

export const TOPIC_COLUMNS =
  "id, unit_id, subject_id, user_id, name, difficulty, importance, confidence, status, estimated_minutes, created_at" as const;

export type SubjectWithStats = SubjectRow & {
  totalTopics: number;
  completedTopics: number;
  totalEstimatedMinutes: number;
};

export type SubjectDetailData = {
  subject: SubjectRow;
  units: UnitRow[];
  topics: TopicRow[];
};

export type TopicWithSubject = TopicRow & {
  subjectName: string;
};

type TopicStatsSlice = Pick<
  TopicRow,
  "id" | "subject_id" | "status" | "estimated_minutes"
>;

export function buildSubjectsWithStats(
  subjects: readonly SubjectRow[],
  topics: readonly TopicStatsSlice[]
): SubjectWithStats[] {
  const statsMap = new Map<
    string,
    { total: number; done: number; minutes: number }
  >();

  for (const topic of topics) {
    const current = statsMap.get(topic.subject_id) ?? {
      total: 0,
      done: 0,
      minutes: 0,
    };
    current.total += 1;
    if (topic.status === "done" || topic.status === "revised") {
      current.done += 1;
    }
    current.minutes += topic.estimated_minutes;
    statsMap.set(topic.subject_id, current);
  }

  return subjects.map((subject) => {
    const stats = statsMap.get(subject.id) ?? {
      total: 0,
      done: 0,
      minutes: 0,
    };
    return {
      ...subject,
      totalTopics: stats.total,
      completedTopics: stats.done,
      totalEstimatedMinutes: stats.minutes,
    };
  });
}

export function buildTopicsWithSubject(
  topics: readonly TopicRow[],
  subjects: readonly Pick<SubjectRow, "id" | "name">[]
): TopicWithSubject[] {
  const subjectNames = new Map<string, string>();
  for (const s of subjects) {
    subjectNames.set(s.id, s.name);
  }

  return topics.map((topic) => ({
    ...topic,
    subjectName: subjectNames.get(topic.subject_id) ?? "Subject",
  }));
}

/**
 * Fetches subjects and full topics once in parallel and derives both aggregated subject stats
 * and subject-annotated topics without duplicate database queries.
 */
export async function listSubjectsAndTopics(
  supabase: SupabaseClient<Database>,
  userId: string
): Promise<{
  subjects: SubjectWithStats[];
  topics: TopicWithSubject[];
}> {
  const [{ data: subjects, error: subjectsError }, { data: topics, error: topicsError }] =
    await Promise.all([
      supabase
        .from("subjects")
        .select(SUBJECT_COLUMNS)
        .eq("user_id", userId)
        .order("exam_date", { ascending: true, nullsFirst: false })
        .order("created_at", { ascending: false }),
      supabase
        .from("topics")
        .select(TOPIC_COLUMNS)
        .eq("user_id", userId)
        .order("importance", { ascending: false })
        .order("created_at", { ascending: false }),
    ]);

  if (subjectsError) {
    throw new Error(`Unable to load subjects: ${subjectsError.message}`);
  }
  if (topicsError) {
    throw new Error(`Unable to load topics: ${topicsError.message}`);
  }

  const subjectRows = subjects ?? [];
  const topicRows = topics ?? [];

  return {
    subjects: buildSubjectsWithStats(subjectRows, topicRows),
    topics: buildTopicsWithSubject(topicRows, subjectRows),
  };
}

/**
 * Lists all subjects belonging to the authenticated user with aggregated topic progress.
 */
export async function listSubjectsWithStats(
  supabase: SupabaseClient<Database>,
  userId: string
): Promise<SubjectWithStats[]> {
  const [{ data: subjects, error: subjectsError }, { data: topics, error: topicsError }] =
    await Promise.all([
      supabase
        .from("subjects")
        .select(SUBJECT_COLUMNS)
        .eq("user_id", userId)
        .order("exam_date", { ascending: true, nullsFirst: false })
        .order("created_at", { ascending: false }),
      supabase
        .from("topics")
        .select("id, subject_id, status, estimated_minutes")
        .eq("user_id", userId),
    ]);

  if (subjectsError) {
    throw new Error(`Unable to load subjects: ${subjectsError.message}`);
  }
  if (topicsError) {
    throw new Error(`Unable to load topic counts: ${topicsError.message}`);
  }

  return buildSubjectsWithStats(subjects ?? [], topics ?? []);
}

/**
 * Fetches a single subject along with its ordered units and topics in one parallel batch.
 */
export async function getSubjectDetail(
  supabase: SupabaseClient<Database>,
  userId: string,
  subjectId: string
): Promise<SubjectDetailData | null> {
  const [
    { data: subject, error: subjectError },
    { data: units, error: unitsError },
    { data: topics, error: topicsError },
  ] = await Promise.all([
    supabase
      .from("subjects")
      .select(SUBJECT_COLUMNS)
      .eq("id", subjectId)
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("units")
      .select(UNIT_COLUMNS)
      .eq("subject_id", subjectId)
      .order("order_index", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("topics")
      .select(TOPIC_COLUMNS)
      .eq("subject_id", subjectId)
      .eq("user_id", userId)
      .order("created_at", { ascending: true }),
  ]);

  if (subjectError) {
    throw new Error(`Unable to load subject: ${subjectError.message}`);
  }
  if (!subject) {
    return null;
  }
  if (unitsError) {
    throw new Error(`Unable to load units: ${unitsError.message}`);
  }
  if (topicsError) {
    throw new Error(`Unable to load topics: ${topicsError.message}`);
  }

  return {
    subject,
    units: units ?? [],
    topics: topics ?? [],
  };
}

/**
 * Lists all topics across all subjects owned by the authenticated user.
 */
export async function listUserTopics(
  supabase: SupabaseClient<Database>,
  userId: string
): Promise<TopicWithSubject[]> {
  const [{ data: subjects, error: subjectsError }, { data: topics, error: topicsError }] =
    await Promise.all([
      supabase.from("subjects").select("id, name").eq("user_id", userId),
      supabase
        .from("topics")
        .select(TOPIC_COLUMNS)
        .eq("user_id", userId)
        .order("importance", { ascending: false })
        .order("created_at", { ascending: false }),
    ]);

  if (subjectsError) {
    throw new Error(`Unable to load subjects: ${subjectsError.message}`);
  }
  if (topicsError) {
    throw new Error(`Unable to load topics: ${topicsError.message}`);
  }

  return buildTopicsWithSubject(topics ?? [], subjects ?? []);
}
