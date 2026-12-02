import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildTopicsWithSubject,
  TOPIC_COLUMNS,
  type TopicWithSubject,
} from "./subjects";
import type { Database, SubjectRow, StudySessionRow, TopicStatus } from "./types";

export interface StudySessionWithDetails extends StudySessionRow {
  topicName: string;
  subjectId: string;
  subjectName: string;
  difficulty: number;
  importance: number;
  confidence: number;
  estimatedMinutes: number;
  topicStatus: TopicStatus;
  examDate: string | null;
}

export function buildDetailedStudySessions(
  sessionRows: readonly StudySessionRow[],
  topics: readonly TopicWithSubject[],
  subjectExams: readonly Pick<SubjectRow, "id" | "exam_date">[]
): StudySessionWithDetails[] {
  const topicMap = new Map(topics.map((topic) => [topic.id, topic]));
  const examMap = new Map(subjectExams.map((sub) => [sub.id, sub.exam_date]));

  return sessionRows.map((row) => {
    const topic = topicMap.get(row.topic_id);
    const subjectId = topic?.subject_id ?? "";
    return {
      ...row,
      topicName: topic?.name ?? "Study Topic",
      subjectId,
      subjectName: topic?.subjectName ?? "Subject",
      difficulty: topic?.difficulty ?? 3,
      importance: topic?.importance ?? 3,
      confidence: topic?.confidence ?? 0,
      estimatedMinutes: topic?.estimated_minutes ?? row.planned_minutes,
      topicStatus: topic?.status ?? "pending",
      examDate: subjectId ? (examMap.get(subjectId) ?? null) : null,
    };
  });
}

export async function listUserStudySessions(
  supabase: SupabaseClient<Database>,
  userId: string,
  preloaded?: {
    topics?: readonly TopicWithSubject[];
    subjectExams?: readonly Pick<SubjectRow, "id" | "exam_date">[];
  }
): Promise<StudySessionWithDetails[]> {
  if (preloaded?.topics && preloaded?.subjectExams) {
    const sessionsRes = await supabase
      .from("study_sessions")
      .select("id, user_id, topic_id, planned_date, planned_minutes, status, created_at")
      .eq("user_id", userId)
      .order("planned_date", { ascending: true })
      .order("created_at", { ascending: true });

    if (sessionsRes.error) {
      throw new Error(
        `Failed to load study sessions: ${sessionsRes.error.message}`
      );
    }

    return buildDetailedStudySessions(
      sessionsRes.data ?? [],
      preloaded.topics,
      preloaded.subjectExams
    );
  }

  const [sessionsRes, topicsRes, subjectsRes] = await Promise.all([
    supabase
      .from("study_sessions")
      .select("id, user_id, topic_id, planned_date, planned_minutes, status, created_at")
      .eq("user_id", userId)
      .order("planned_date", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("topics")
      .select(TOPIC_COLUMNS)
      .eq("user_id", userId),
    supabase
      .from("subjects")
      .select("id, name, exam_date")
      .eq("user_id", userId),
  ]);

  if (sessionsRes.error) {
    throw new Error(
      `Failed to load study sessions: ${sessionsRes.error.message}`
    );
  }
  if (topicsRes.error) {
    throw new Error(`Failed to load topics: ${topicsRes.error.message}`);
  }
  if (subjectsRes.error) {
    throw new Error(
      `Failed to load subject exam dates: ${subjectsRes.error.message}`
    );
  }

  const subjects = subjectsRes.data ?? [];
  const topics = buildTopicsWithSubject(topicsRes.data ?? [], subjects);
  return buildDetailedStudySessions(sessionsRes.data ?? [], topics, subjects);
}
