import type { SupabaseClient } from "@supabase/supabase-js";
import { TOPIC_COLUMNS } from "./subjects";
import type { Database, PyqPaperRow, TopicRow } from "./types";
import {
  analyzePyqInsights,
  findSimilarPairsInMemory,
  groupDuplicateAndSimilarQuestions,
  type MarksDistributionSummary,
  type RepeatedPyqGroup,
  type SimilarPyqPair,
  type StoredPyqQuestionRecord,
  type TopicFrequencyInsight,
} from "@/lib/parsers";
import { formatUtcDateIso } from "@/lib/scheduler";

export interface PyqPaperWithCount extends PyqPaperRow {
  questionCount: number;
  fileName: string;
}

export interface PyqQuestionDisplayRecord extends StoredPyqQuestionRecord {
  topicName: string | null;
}

export interface SubjectPyqAnalysis {
  subjectId: string;
  subjectName: string;
  examDate: string | null;
  similarityThreshold: number;
  usedPgTrgmRpc: boolean;
  papers: PyqPaperWithCount[];
  questions: PyqQuestionDisplayRecord[];
  unclassifiedCount: number;
  repeatedGroups: RepeatedPyqGroup[];
  topicFrequencies: TopicFrequencyInsight[];
  marksDistribution: MarksDistributionSummary;
}

function extractFileNameFromPath(filePath: string): string {
  const parts = filePath.split("/");
  const last = parts[parts.length - 1] ?? filePath;
  return last.replace(/^\d+-/, "");
}

export async function getSubjectPyqAnalysis(
  supabase: SupabaseClient<Database>,
  userId: string,
  subjectId: string,
  similarityThreshold = 0.5,
  preloadedSubject?: { id: string; name: string; exam_date: string | null }
): Promise<SubjectPyqAnalysis | null> {
  const clampedThreshold = Math.max(0.1, Math.min(0.99, similarityThreshold));

  const [subjectRes, papersRes, questionsRes, topicsRes, rpcRes] =
    await Promise.all([
      preloadedSubject
        ? Promise.resolve({ data: preloadedSubject, error: null })
        : supabase
            .from("subjects")
            .select("id, name, exam_date")
            .eq("id", subjectId)
            .eq("user_id", userId)
            .maybeSingle(),
      supabase
        .from("pyq_papers")
        .select("id, user_id, subject_id, file_path, year, created_at")
        .eq("user_id", userId)
        .eq("subject_id", subjectId)
        .order("year", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false }),
      supabase
        .from("pyq_questions")
        .select("id, paper_id, subject_id, text, normalized_hash, topic_id, marks, created_at")
        .eq("subject_id", subjectId)
        .order("created_at", { ascending: true }),
      supabase
        .from("topics")
        .select(TOPIC_COLUMNS)
        .eq("user_id", userId)
        .eq("subject_id", subjectId)
        .order("created_at", { ascending: true }),
      supabase.rpc("find_similar_pyq_pairs", {
        p_subject_id: subjectId,
        p_threshold: clampedThreshold,
      }),
    ]);

  if (subjectRes.error) {
    throw new Error(`Failed to load subject: ${subjectRes.error.message}`);
  }
  const subject = subjectRes.data;
  if (!subject) {
    return null;
  }

  if (papersRes.error) {
    throw new Error(`Failed to load PYQ papers: ${papersRes.error.message}`);
  }
  if (questionsRes.error) {
    throw new Error(
      `Failed to load PYQ questions: ${questionsRes.error.message}`
    );
  }
  if (topicsRes.error) {
    throw new Error(`Failed to load subject topics: ${topicsRes.error.message}`);
  }

  const rawPapers = papersRes.data ?? [];
  const rawQuestions = questionsRes.data ?? [];
  const rawTopics: TopicRow[] = topicsRes.data ?? [];

  const paperYearById = new Map(rawPapers.map((p) => [p.id, p.year]));
  const questionCountByPaper = new Map<string, number>();
  for (const q of rawQuestions) {
    questionCountByPaper.set(
      q.paper_id,
      (questionCountByPaper.get(q.paper_id) ?? 0) + 1
    );
  }

  const papers: PyqPaperWithCount[] = rawPapers.map((paper) => ({
    ...paper,
    questionCount: questionCountByPaper.get(paper.id) ?? 0,
    fileName: extractFileNameFromPath(paper.file_path),
  }));

  const topicNameById = new Map(rawTopics.map((t) => [t.id, t.name]));
  const storedQuestions: StoredPyqQuestionRecord[] = rawQuestions.map((q) => ({
    id: q.id,
    paperId: q.paper_id,
    year: paperYearById.get(q.paper_id) ?? null,
    subjectId: q.subject_id,
    text: q.text,
    normalizedHash: q.normalized_hash,
    topicId: q.topic_id,
    marks: q.marks,
  }));

  let usedPgTrgmRpc = false;
  let similarityPairs: SimilarPyqPair[] = [];

  if (storedQuestions.length >= 2) {
    if (!rpcRes.error && Array.isArray(rpcRes.data)) {
      usedPgTrgmRpc = true;
      similarityPairs = rpcRes.data.map((row) => ({
        q1Id: row.q1_id,
        q2Id: row.q2_id,
        similarity: row.similarity,
      }));
    } else {
      // Fallback when migration 002_pyq_trgm.sql has not been executed yet in Supabase
      similarityPairs = findSimilarPairsInMemory(
        storedQuestions,
        clampedThreshold
      );
    }
  } else if (!rpcRes.error) {
    usedPgTrgmRpc = true;
  }

  const repeatedGroups = groupDuplicateAndSimilarQuestions({
    questions: storedQuestions,
    similarityPairs,
    similarityThreshold: clampedThreshold,
    topicNameById,
  });

  const todayDate = formatUtcDateIso(new Date());
  const { topicFrequencies, marksDistribution } = analyzePyqInsights({
    topics: rawTopics.map((t) => ({
      id: t.id,
      name: t.name,
      difficulty: t.difficulty,
      importance: t.importance,
      confidence: t.confidence,
    })),
    questions: storedQuestions,
    repeatedGroups,
    subjectExamDate: subject.exam_date,
    todayDate,
  });

  const questions: PyqQuestionDisplayRecord[] = storedQuestions.map((q) => ({
    ...q,
    topicName: q.topicId ? (topicNameById.get(q.topicId) ?? null) : null,
  }));

  return {
    subjectId: subject.id,
    subjectName: subject.name,
    examDate: subject.exam_date,
    similarityThreshold: clampedThreshold,
    usedPgTrgmRpc,
    papers,
    questions,
    unclassifiedCount: storedQuestions.filter((q) => q.topicId === null).length,
    repeatedGroups,
    topicFrequencies,
    marksDistribution,
  };
}
