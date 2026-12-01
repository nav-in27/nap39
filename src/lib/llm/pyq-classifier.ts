import { z } from "zod";
import { callLLM, type CallLLMDeps } from "./index";
import type { ExtractedPyqQuestion } from "@/lib/parsers";

export const PYQ_CLASSIFY_BATCH_SIZE = 15;

export const llmSplitQuestionsSchema = z.object({
  questions: z
    .array(
      z.object({
        text: z.string().trim().min(10).max(1000),
        marks: z.number().int().min(1).max(100).nullable().default(null),
      })
    )
    .min(1)
    .max(60),
});

export const pyqBatchClassificationSchema = z.object({
  classifications: z.array(
    z.object({
      index: z.number().int().min(0),
      topicId: z.string().nullable(),
    })
  ),
});

/**
 * LLM fallback used ONLY when deterministic regex/line heuristics extract fewer
 * than 2 questions from an irregular question paper layout.
 */
export async function splitPyqQuestionsWithLLM(
  rawText: string,
  deps?: CallLLMDeps
): Promise<ExtractedPyqQuestion[]> {
  const snippet = rawText.slice(0, 8000);
  const result = await callLLM(
    {
      task: "pyq_split_fallback",
      system: [
        "You extract individual exam questions from previous-year college question paper text.",
        "Ignore headers, page numbers, university boilerplate, and generic instructions.",
        "Preserve each standalone question's wording cleanly and extract integer marks if mentioned (else null).",
        'Return ONLY JSON matching: { "questions": [{ "text": string, "marks": number | null }] }.',
      ].join(" "),
      user: `Extract individual exam questions from this question paper text:\n\n${snippet}`,
      schema: llmSplitQuestionsSchema,
      maxTokens: 2000,
    },
    deps
  );

  return result.questions.map((q) => ({
    text: q.text,
    marks: q.marks,
  }));
}

/**
 * Classifies up to 15 exam questions against the subject's syllabus topics in a single
 * cached `callLLM` call, validating every assigned `topicId` against real subject topics.
 */
export async function classifyPyqQuestionsBatch(
  params: {
    subjectName: string;
    topics: Array<{ id: string; name: string }>;
    questions: Array<{ id: string; text: string }>;
  },
  deps?: CallLLMDeps
): Promise<Array<{ questionId: string; topicId: string | null }>> {
  if (params.questions.length === 0 || params.topics.length === 0) {
    return params.questions.map((q) => ({
      questionId: q.id,
      topicId: null,
    }));
  }

  const batch = params.questions.slice(0, PYQ_CLASSIFY_BATCH_SIZE);
  const validTopicIds = new Set(params.topics.map((t) => t.id));

  // Stable sorted catalog ensures identical batches always hit llm_cache consistently.
  const sortedTopics = [...params.topics].sort((a, b) =>
    a.id.localeCompare(b.id)
  );
  const topicCatalogText = sortedTopics
    .map((t) => `- ${t.id}: ${t.name}`)
    .join("\n");

  const questionsText = batch
    .map((q, idx) => `${idx}. ${q.text}`)
    .join("\n");

  const response = await callLLM(
    {
      task: "pyq_classify_batch",
      system: [
        "You map previous-year college exam questions to the closest syllabus topic ID.",
        "Pick ONLY an exact topicId from the provided Subject Topics list, or null if unrelated.",
        'Return ONLY JSON matching: { "classifications": [{ "index": number, "topicId": string | null }] }.',
      ].join(" "),
      user: `Subject: ${params.subjectName}\n\nSubject Topics:\n${topicCatalogText}\n\nQuestions to classify:\n${questionsText}`,
      schema: pyqBatchClassificationSchema,
      maxTokens: 1200,
    },
    deps
  );

  const mappedByIndex = new Map<number, string | null>();
  for (const item of response.classifications) {
    const safeTopicId =
      item.topicId && validTopicIds.has(item.topicId) ? item.topicId : null;
    mappedByIndex.set(item.index, safeTopicId);
  }

  return batch.map((q, idx) => ({
    questionId: q.id,
    topicId: mappedByIndex.get(idx) ?? null,
  }));
}
