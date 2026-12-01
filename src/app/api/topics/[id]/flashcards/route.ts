import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/db/api-auth";
import {
  splitFlashcardRows,
  TOPIC_SHORT_NOTES_MARKER,
} from "@/lib/db/revisions";
import { formatZodError, uuidParamSchema } from "@/lib/db/schemas";
import type { FlashcardInsert } from "@/lib/db/types";
import { checkAndPrepareUserLlmDeps } from "@/lib/llm/rate-limit";
import {
  formatFriendlyLlmError,
  generateTopicNotesAndFlashcards,
} from "@/lib/llm/study-generators";
import { formatUtcDateIso } from "@/lib/scheduler";

type RouteContext = {
  params: Promise<{ id: string }>;
};

const flashcardRequestSchema = z.object({
  forceRegenerate: z.boolean().optional().default(false),
});

export async function POST(request: Request, context: RouteContext) {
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

  let rawBody: unknown = {};
  try {
    const text = await request.text();
    rawBody = text.trim() ? JSON.parse(text) : {};
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsedBody = flashcardRequestSchema.safeParse(rawBody);
  if (!parsedBody.success) {
    return NextResponse.json(
      { error: formatZodError(parsedBody.error) },
      { status: 400 }
    );
  }

  const forceRegenerate = parsedBody.data.forceRegenerate;

  const { data: topic, error: topicError } = await auth.supabase
    .from("topics")
    .select("id, subject_id, name, difficulty, importance")
    .eq("id", parsedId.data)
    .eq("user_id", auth.user.id)
    .maybeSingle();

  if (topicError) {
    return NextResponse.json({ error: topicError.message }, { status: 500 });
  }
  if (!topic) {
    return NextResponse.json({ error: "Topic not found." }, { status: 404 });
  }

  // Return stored notes/flashcards immediately without calling LLM unless explicitly confirmed.
  const { data: existingRows, error: existingError } = await auth.supabase
    .from("flashcards")
    .select("id, topic_id, question, answer, next_review_date, created_at")
    .eq("topic_id", topic.id)
    .order("created_at", { ascending: true });

  if (existingError) {
    return NextResponse.json({ error: existingError.message }, { status: 500 });
  }

  if ((existingRows ?? []).length > 0 && !forceRegenerate) {
    const existingSplit = splitFlashcardRows(existingRows ?? []);
    return NextResponse.json({
      ok: true,
      regenerated: false,
      shortNotes: existingSplit.shortNotes,
      flashcards: existingSplit.flashcards,
    });
  }

  const quota = await checkAndPrepareUserLlmDeps(auth.supabase, auth.user.id);
  if (quota.errorResponse) return quota.errorResponse;

  const { data: subject } = await auth.supabase
    .from("subjects")
    .select("name")
    .eq("id", topic.subject_id)
    .maybeSingle();

  let generated;
  try {
    generated = await generateTopicNotesAndFlashcards(
      {
        subjectName: subject?.name ?? "Course Subject",
        topicName: topic.name,
        difficulty: topic.difficulty,
        importance: topic.importance,
        variationHint: forceRegenerate ? new Date().toISOString() : undefined,
      },
      quota.llmDeps
    );
  } catch (error) {
    return NextResponse.json(
      {
        error: formatFriendlyLlmError(error),
        retryable: true,
      },
      { status: 503 }
    );
  }

  if (forceRegenerate && (existingRows ?? []).length > 0) {
    const { error: deleteError } = await auth.supabase
      .from("flashcards")
      .delete()
      .eq("topic_id", topic.id);

    if (deleteError) {
      return NextResponse.json(
        { error: `Failed to replace existing flashcards: ${deleteError.message}` },
        { status: 500 }
      );
    }
  }

  const todayDate = formatUtcDateIso(new Date());
  const rowsToInsert: FlashcardInsert[] = [
    {
      topic_id: topic.id,
      question: TOPIC_SHORT_NOTES_MARKER,
      answer: generated.shortNotes,
      next_review_date: todayDate,
    },
    ...generated.flashcards.map((card) => ({
      topic_id: topic.id,
      question: card.question,
      answer: card.answer,
      next_review_date: todayDate,
    })),
  ];

  const { data: insertedRows, error: insertError } = await auth.supabase
    .from("flashcards")
    .insert(rowsToInsert)
    .select("id, topic_id, question, answer, next_review_date, created_at");

  if (insertError) {
    return NextResponse.json(
      { error: `Failed to save flashcards: ${insertError.message}` },
      { status: 500 }
    );
  }

  const splitSaved = splitFlashcardRows(insertedRows ?? []);
  return NextResponse.json({
    ok: true,
    regenerated: true,
    shortNotes: splitSaved.shortNotes,
    flashcards: splitSaved.flashcards,
  });
}
