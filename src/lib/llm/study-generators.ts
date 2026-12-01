import { z } from "zod";
import { callLLM, LlmExhaustedError, type CallLLMDeps } from "./index";

export const generatedFlashcardItemSchema = z.object({
  question: z.string().trim().min(5).max(400),
  answer: z.string().trim().min(3).max(800),
});

export const generatedStudyDeckSchema = z.object({
  shortNotes: z.string().trim().min(20).max(2500),
  flashcards: z.array(generatedFlashcardItemSchema).min(4).max(10),
});

export const generatedQuizQuestionSchema = z.object({
  question: z.string().trim().min(5).max(500),
  options: z.array(z.string().trim().min(1).max(250)).length(4),
  correct_index: z.number().int().min(0).max(3),
  explanation: z.string().trim().min(5).max(600),
});

export const generatedQuizSchema = z.object({
  questions: z.array(generatedQuizQuestionSchema).length(5),
});

export type GeneratedStudyDeck = z.infer<typeof generatedStudyDeckSchema>;
export type GeneratedQuiz = z.infer<typeof generatedQuizSchema>;

export async function generateTopicNotesAndFlashcards(
  params: {
    subjectName: string;
    topicName: string;
    difficulty: number;
    importance: number;
    variationHint?: string;
  },
  deps?: CallLLMDeps
): Promise<GeneratedStudyDeck> {
  const regenNote = params.variationHint
    ? `\nFresh variation request (${params.variationHint}): emphasize different exam angles and examples.`
    : "";

  return callLLM(
    {
      task: "topic_notes_flashcards",
      system: [
        "You are an expert college exam tutor creating concise revision material.",
        "Generate crisp exam-focused shortNotes (key concepts, formulas/definitions, and common pitfalls in clean markdown bullets) AND 5 to 7 high-yield active-recall flashcards.",
        "Return ONLY JSON matching: { \"shortNotes\": string, \"flashcards\": [{ \"question\": string, \"answer\": string }] }.",
      ].join(" "),
      user: `Subject: ${params.subjectName}\nTopic: ${params.topicName}\nDifficulty: ${params.difficulty}/5\nImportance: ${params.importance}/5${regenNote}\n\nGenerate concise short notes and 5-7 Q&A flashcards for exam preparation.`,
      schema: generatedStudyDeckSchema,
      maxTokens: 1600,
    },
    deps
  );
}

export async function generateTopicQuizQuestions(
  params: {
    subjectName: string;
    topicName: string;
    difficulty: number;
    importance: number;
  },
  deps?: CallLLMDeps
): Promise<GeneratedQuiz> {
  return callLLM(
    {
      task: "topic_quiz",
      system: [
        "You are an expert college professor writing exam-level multiple-choice questions.",
        "Generate EXACTLY 5 conceptual and problem-solving MCQs.",
        "Each item MUST have: question (string), options (array of EXACTLY 4 distinct option strings), correct_index (integer 0-3), and explanation (clear 1-2 sentence explanation of why the correct option is right).",
        "Return ONLY JSON matching: { \"questions\": [{ \"question\": string, \"options\": [string, string, string, string], \"correct_index\": number, \"explanation\": string }] }.",
      ].join(" "),
      user: `Subject: ${params.subjectName}\nTopic: ${params.topicName}\nDifficulty: ${params.difficulty}/5\nImportance: ${params.importance}/5\n\nGenerate 5 multiple-choice questions with 4 options each.`,
      schema: generatedQuizSchema,
      maxTokens: 1800,
    },
    deps
  );
}

export function formatFriendlyLlmError(error: unknown): string {
  if (error instanceof LlmExhaustedError) {
    return "Our AI study assistant is temporarily busy or rate-limited across providers. Please wait a few seconds and click Retry.";
  }
  if (error instanceof Error && error.message.trim().length > 0) {
    return `Could not generate study content right now (${error.message.slice(0, 120)}). Please click Retry.`;
  }
  return "AI study generation failed unexpectedly. Please click Retry.";
}
