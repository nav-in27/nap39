import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, SubjectRow, TopicRow, UnitRow } from "./types";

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
        .select("*")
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

  const statsMap = new Map<
    string,
    { total: number; done: number; minutes: number }
  >();

  for (const topic of topics ?? []) {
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

  return (subjects ?? []).map((subject) => {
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

/**
 * Fetches a single subject along with its ordered units and topics for the authenticated user.
 */
export async function getSubjectDetail(
  supabase: SupabaseClient<Database>,
  userId: string,
  subjectId: string
): Promise<SubjectDetailData | null> {
  const { data: subject, error: subjectError } = await supabase
    .from("subjects")
    .select("*")
    .eq("id", subjectId)
    .eq("user_id", userId)
    .maybeSingle();

  if (subjectError) {
    throw new Error(`Unable to load subject: ${subjectError.message}`);
  }
  if (!subject) {
    return null;
  }

  const [{ data: units, error: unitsError }, { data: topics, error: topicsError }] =
    await Promise.all([
      supabase
        .from("units")
        .select("*")
        .eq("subject_id", subjectId)
        .order("order_index", { ascending: true })
        .order("created_at", { ascending: true }),
      supabase
        .from("topics")
        .select("*")
        .eq("subject_id", subjectId)
        .eq("user_id", userId)
        .order("created_at", { ascending: true }),
    ]);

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

export type TopicWithSubject = TopicRow & {
  subjectName: string;
};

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
        .select("*")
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

  const subjectNames = new Map<string, string>();
  for (const s of subjects ?? []) {
    subjectNames.set(s.id, s.name);
  }

  return (topics ?? []).map((topic) => ({
    ...topic,
    subjectName: subjectNames.get(topic.subject_id) ?? "Subject",
  }));
}
