import type { SupabaseClient } from "@supabase/supabase-js";
import { listUserTopics, TOPIC_COLUMNS, type TopicWithSubject } from "./subjects";
import type {
  Database,
  FlashcardRow,
  Json,
  QuizAttemptRow,
  QuizQuestionRow,
  RevisionRow,
} from "./types";
import {
  buildSpacedRevisionEntries,
  filterDueRevisions,
  identifyWeakTopics,
  type RevisionWithTopicContext,
  type WeakTopicCandidate,
  type WeakTopicReport,
} from "@/lib/scheduler";

export const TOPIC_SHORT_NOTES_MARKER = "__TOPIC_SHORT_NOTES__";

export interface StoredFlashcardItem {
  id: string;
  question: string;
  answer: string;
  next_review_date: string;
  created_at: string;
}

export interface ParsedQuizQuestion {
  id: string;
  question: string;
  options: [string, string, string, string];
  correct_index: number;
  explanation: string;
}

export interface TopicStudyBundle {
  topic: TopicWithSubject;
  revisions: RevisionRow[];
  shortNotes: string | null;
  flashcards: StoredFlashcardItem[];
  quizId: string | null;
  quizQuestions: ParsedQuizQuestion[];
  quizAttempts: QuizAttemptRow[];
}

export function splitFlashcardRows(rows: FlashcardRow[]): {
  shortNotes: string | null;
  flashcards: StoredFlashcardItem[];
} {
  let shortNotes: string | null = null;
  const flashcards: StoredFlashcardItem[] = [];

  for (const row of rows) {
    if (row.question === TOPIC_SHORT_NOTES_MARKER) {
      shortNotes = row.answer;
      continue;
    }
    flashcards.push({
      id: row.id,
      question: row.question,
      answer: row.answer,
      next_review_date: row.next_review_date,
      created_at: row.created_at,
    });
  }

  return { shortNotes, flashcards };
}

export function normalizeQuizOptions(
  raw: Json
): [string, string, string, string] | null {
  if (!Array.isArray(raw) || raw.length !== 4) return null;
  const strs: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") return null;
    strs.push(item);
  }
  return [strs[0], strs[1], strs[2], strs[3]];
}

export function mapQuizQuestionRows(
  rows: QuizQuestionRow[]
): ParsedQuizQuestion[] {
  const result: ParsedQuizQuestion[] = [];
  for (const row of rows) {
    const opts = normalizeQuizOptions(row.options);
    if (!opts) continue;
    const clampedIdx = Math.max(0, Math.min(3, row.correct_index));
    result.push({
      id: row.id,
      question: row.question,
      options: opts,
      correct_index: clampedIdx,
      explanation: row.explanation,
    });
  }
  return result;
}

export async function ensureSpacedRevisionsForTopic(
  supabase: SupabaseClient<Database>,
  params: {
    userId: string;
    topicId: string;
    completedDate: string;
    existingRevisions?: ReadonlyArray<{ interval_days: number; done: boolean }>;
  }
): Promise<RevisionRow[]> {
  let existing = params.existingRevisions;
  if (!existing) {
    const { data: fetched, error: fetchError } = await supabase
      .from("revisions")
      .select("interval_days, done")
      .eq("user_id", params.userId)
      .eq("topic_id", params.topicId);

    if (fetchError) {
      throw new Error(`Failed to check spaced revisions: ${fetchError.message}`);
    }
    existing = fetched ?? [];
  }

  const inserts = buildSpacedRevisionEntries({
    topicId: params.topicId,
    userId: params.userId,
    completedDate: params.completedDate,
    existingRevisions: [...existing],
  });

  if (inserts.length === 0) {
    return [];
  }

  const { data: created, error: insertError } = await supabase
    .from("revisions")
    .insert(inserts)
    .select("id, topic_id, user_id, due_date, interval_days, stage, done, created_at");

  if (insertError) {
    throw new Error(`Failed to create spaced revisions: ${insertError.message}`);
  }

  return created ?? [];
}

export function buildRevisionsWithContext(
  revisionRows: readonly RevisionRow[],
  topics: readonly TopicWithSubject[],
  todayDate: string
): {
  dueRevisions: RevisionWithTopicContext[];
  allRevisions: RevisionWithTopicContext[];
} {
  const topicMap = new Map(topics.map((t) => [t.id, t]));
  const allRevisions: RevisionWithTopicContext[] = [];

  for (const rev of revisionRows) {
    const topic = topicMap.get(rev.topic_id);
    if (!topic) continue;
    allRevisions.push({
      id: rev.id,
      topicId: rev.topic_id,
      topicName: topic.name,
      subjectId: topic.subject_id,
      subjectName: topic.subjectName,
      dueDate: rev.due_date,
      intervalDays: rev.interval_days,
      stage: rev.stage,
      done: rev.done,
      confidence: topic.confidence,
    });
  }

  return {
    dueRevisions: filterDueRevisions(allRevisions, todayDate),
    allRevisions,
  };
}

export async function listUserRevisionsWithContext(
  supabase: SupabaseClient<Database>,
  userId: string,
  todayDate: string,
  preloadedTopics?: readonly TopicWithSubject[]
): Promise<{
  dueRevisions: RevisionWithTopicContext[];
  allRevisions: RevisionWithTopicContext[];
}> {
  const [revisionsRes, topics] = await Promise.all([
    supabase
      .from("revisions")
      .select("id, topic_id, user_id, due_date, interval_days, stage, done, created_at")
      .eq("user_id", userId)
      .order("due_date", { ascending: true })
      .order("stage", { ascending: true }),
    preloadedTopics
      ? Promise.resolve(preloadedTopics)
      : listUserTopics(supabase, userId),
  ]);

  if (revisionsRes.error) {
    throw new Error(`Failed to load revisions: ${revisionsRes.error.message}`);
  }

  return buildRevisionsWithContext(revisionsRes.data ?? [], topics, todayDate);
}

export function buildWeakTopicReports(
  topics: readonly TopicWithSubject[],
  quizzes: ReadonlyArray<{ id: string; topic_id: string }>,
  attempts: ReadonlyArray<{
    id: string;
    quiz_id: string;
    score: number;
    total: number;
    created_at: string;
  }>
): WeakTopicReport[] {
  const quizToTopic = new Map(quizzes.map((q) => [q.id, q.topic_id]));
  const attemptsByTopic = new Map<
    string,
    { latestScore: number; latestTotal: number; count: number }
  >();

  for (const attempt of attempts) {
    const topicId = quizToTopic.get(attempt.quiz_id);
    if (!topicId) continue;
    const prev = attemptsByTopic.get(topicId);
    if (!prev) {
      attemptsByTopic.set(topicId, {
        latestScore: attempt.score,
        latestTotal: attempt.total,
        count: 1,
      });
    } else {
      prev.count += 1;
    }
  }

  const candidates: WeakTopicCandidate[] = topics.map((topic) => {
    const stats = attemptsByTopic.get(topic.id);
    return {
      id: topic.id,
      name: topic.name,
      subjectId: topic.subject_id,
      subjectName: topic.subjectName,
      difficulty: topic.difficulty,
      importance: topic.importance,
      confidence: topic.confidence,
      status: topic.status,
      estimatedMinutes: topic.estimated_minutes,
      latestQuizScore: stats?.latestScore ?? null,
      latestQuizTotal: stats?.latestTotal ?? null,
      attemptCount: stats?.count ?? 0,
    };
  });

  return identifyWeakTopics(candidates);
}

export async function listUserWeakTopics(
  supabase: SupabaseClient<Database>,
  userId: string,
  preloadedTopics?: readonly TopicWithSubject[]
): Promise<WeakTopicReport[]> {
  const [topics, quizzesRes, attemptsRes] = await Promise.all([
    preloadedTopics
      ? Promise.resolve(preloadedTopics)
      : listUserTopics(supabase, userId),
    supabase
      .from("quizzes")
      .select("id, topic_id")
      .eq("user_id", userId),
    supabase
      .from("quiz_attempts")
      .select("id, quiz_id, score, total, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
  ]);

  if (quizzesRes.error) {
    throw new Error(`Failed to load quizzes: ${quizzesRes.error.message}`);
  }
  if (attemptsRes.error) {
    throw new Error(
      `Failed to load quiz attempts: ${attemptsRes.error.message}`
    );
  }

  return buildWeakTopicReports(
    topics,
    quizzesRes.data ?? [],
    attemptsRes.data ?? []
  );
}

export async function getTopicStudyBundle(
  supabase: SupabaseClient<Database>,
  userId: string,
  topicId: string
): Promise<TopicStudyBundle | null> {
  const [topicRes, revisionsRes, flashcardsRes, quizRes] = await Promise.all([
    supabase
      .from("topics")
      .select(`${TOPIC_COLUMNS}, subjects(name)`)
      .eq("id", topicId)
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("revisions")
      .select("id, topic_id, user_id, due_date, interval_days, stage, done, created_at")
      .eq("user_id", userId)
      .eq("topic_id", topicId)
      .order("stage", { ascending: true }),
    supabase
      .from("flashcards")
      .select("id, topic_id, question, answer, next_review_date, created_at")
      .eq("topic_id", topicId)
      .order("created_at", { ascending: true }),
    supabase
      .from("quizzes")
      .select(
        "id, topic_id, user_id, created_at, quiz_questions(id, quiz_id, question, options, correct_index, explanation, created_at), quiz_attempts(id, user_id, quiz_id, score, total, created_at)"
      )
      .eq("user_id", userId)
      .eq("topic_id", topicId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  if (topicRes.error) {
    throw new Error(`Failed to load topic: ${topicRes.error.message}`);
  }
  if (!topicRes.data) {
    return null;
  }
  if (revisionsRes.error) {
    throw new Error(`Failed to load topic revisions: ${revisionsRes.error.message}`);
  }
  if (flashcardsRes.error) {
    throw new Error(`Failed to load topic flashcards: ${flashcardsRes.error.message}`);
  }
  if (quizRes.error) {
    throw new Error(`Failed to load topic quiz: ${quizRes.error.message}`);
  }

  const rawTopic = topicRes.data as typeof topicRes.data & {
    subjects?: { name: string } | { name: string }[] | null;
  };
  const joinedSubject = Array.isArray(rawTopic.subjects)
    ? rawTopic.subjects[0]
    : rawTopic.subjects;
  const topic: TopicWithSubject = {
    id: rawTopic.id,
    unit_id: rawTopic.unit_id,
    subject_id: rawTopic.subject_id,
    user_id: rawTopic.user_id,
    name: rawTopic.name,
    difficulty: rawTopic.difficulty,
    importance: rawTopic.importance,
    confidence: rawTopic.confidence,
    status: rawTopic.status,
    estimated_minutes: rawTopic.estimated_minutes,
    created_at: rawTopic.created_at,
    subjectName: joinedSubject?.name ?? "Subject",
  };

  const { shortNotes, flashcards } = splitFlashcardRows(
    flashcardsRes.data ?? []
  );

  const quizRow = quizRes.data as
    | (Record<string, unknown> & {
        id: string;
        quiz_questions?: QuizQuestionRow[];
        quiz_attempts?: QuizAttemptRow[];
      })
    | null;

  let quizQuestions: ParsedQuizQuestion[] = [];
  let quizAttempts: QuizAttemptRow[] = [];

  if (quizRow) {
    const rawQuestions = [...(quizRow.quiz_questions ?? [])].sort((a, b) =>
      a.created_at.localeCompare(b.created_at)
    );
    const rawAttempts = [...(quizRow.quiz_attempts ?? [])]
      .filter((a) => a.user_id === userId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    quizQuestions = mapQuizQuestionRows(rawQuestions);
    quizAttempts = rawAttempts;
  }

  return {
    topic,
    revisions: revisionsRes.data ?? [],
    shortNotes,
    flashcards,
    quizId: quizRow?.id ?? null,
    quizQuestions,
    quizAttempts,
  };
}
