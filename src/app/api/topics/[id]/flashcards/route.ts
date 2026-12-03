import { after, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/db/api-auth";
import { invalidateUserDataTags, topicTag } from "@/lib/db/cache-tags";
import {
  splitFlashcardRows,
  TOPIC_SHORT_NOTES_MARKER,
} from "@/lib/db/revisions";
import { formatZodError, uuidParamSchema } from "@/lib/db/schemas";
import type { FlashcardInsert, Json } from "@/lib/db/types";
import {
  createAsyncLlmJob,
  getBackgroundSupabaseClient,
  updateAsyncLlmJob,
} from "@/lib/llm/async-jobs";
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
  async: z.boolean().optional().default(false),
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

  const { forceRegenerate, async: runInBackground } = parsedBody.data;

  // Fetch topic (with subject name join) and existing flashcards in ONE roundtrip.
  const [topicRes, existingRes] = await Promise.all([
    auth.supabase
      .from("topics")
      .select("id, subject_id, name, difficulty, importance, subjects(name)")
      .eq("id", parsedId.data)
      .eq("user_id", auth.user.id)
      .maybeSingle(),
    auth.supabase
      .from("flashcards")
      .select("id, topic_id, question, answer, next_review_date, created_at")
      .eq("topic_id", parsedId.data)
      .order("created_at", { ascending: true }),
  ]);

  if (topicRes.error) {
    return NextResponse.json({ error: topicRes.error.message }, { status: 500 });
  }
  const topic = topicRes.data;
  if (!topic) {
    return NextResponse.json({ error: "Topic not found." }, { status: 404 });
  }

  if (existingRes.error) {
    return NextResponse.json({ error: existingRes.error.message }, { status: 500 });
  }
  const existingRows = existingRes.data ?? [];

  // Return stored notes/flashcards immediately without calling LLM unless explicitly regenerated.
  if (existingRows.length > 0 && !forceRegenerate) {
    const existingSplit = splitFlashcardRows(existingRows);
    return NextResponse.json({
      ok: true,
      regenerated: false,
      shortNotes: existingSplit.shortNotes,
      flashcards: existingSplit.flashcards,
    });
  }

  const bgSupabase = getBackgroundSupabaseClient(auth.supabase);
  const quota = await checkAndPrepareUserLlmDeps(bgSupabase, auth.user.id);
  if (quota.errorResponse) return quota.errorResponse;

  const joinedSubject = Array.isArray(topic.subjects)
    ? topic.subjects[0]
    : topic.subjects;
  const subjectName = joinedSubject?.name ?? "Course Subject";

  const executeGeneration = async () => {
    const generated = await generateTopicNotesAndFlashcards(
      {
        subjectName,
        topicName: topic.name,
        difficulty: topic.difficulty,
        importance: topic.importance,
        variationHint: forceRegenerate ? new Date().toISOString() : undefined,
      },
      quota.llmDeps
    );

    if (forceRegenerate && existingRows.length > 0) {
      const { error: deleteError } = await bgSupabase
        .from("flashcards")
        .delete()
        .eq("topic_id", topic.id);

      if (deleteError) {
        throw new Error(
          `Failed to replace existing flashcards: ${deleteError.message}`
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

    const { data: insertedRows, error: insertError } = await bgSupabase
      .from("flashcards")
      .insert(rowsToInsert)
      .select("id, topic_id, question, answer, next_review_date, created_at");

    if (insertError) {
      throw new Error(`Failed to save flashcards: ${insertError.message}`);
    }

    invalidateUserDataTags(
      auth.user.id,
      ["topics", "history", "llm-usage"],
      [topicTag(topic.id)]
    );

    const splitSaved = splitFlashcardRows(insertedRows ?? []);
    return {
      ok: true,
      regenerated: true,
      shortNotes: splitSaved.shortNotes,
      flashcards: splitSaved.flashcards,
    };
  };

  if (runInBackground) {
    let job = await createAsyncLlmJob({
      userId: auth.user.id,
      kind: "topic_flashcards",
      step: "Queued AI study deck generation...",
      percent: 15,
    });

    after(async () => {
      try {
        job = await updateAsyncLlmJob(job, {
          status: "running",
          step: "Generating concise exam notes & flashcards...",
          percent: 45,
        });
        const payload = await executeGeneration();
        await updateAsyncLlmJob(job, {
          status: "completed",
          step: "Study notes & flashcards ready",
          percent: 100,
          result: payload as unknown as Json,
        });
      } catch (error) {
        await updateAsyncLlmJob(job, {
          status: "failed",
          step: "Generation failed",
          percent: 100,
          error: formatFriendlyLlmError(error),
          retryable: true,
        });
      }
    });

    return NextResponse.json(
      {
        ok: true,
        async: true,
        jobId: job.jobId,
        status: job.status,
        step: job.step,
        percent: job.percent,
      },
      { status: 202 }
    );
  }

  try {
    const payload = await executeGeneration();
    return NextResponse.json(payload);
  } catch (error) {
    const message = formatFriendlyLlmError(error);
    return NextResponse.json(
      {
        error: message,
        retryable: true,
      },
      { status: 503 }
    );
  }
}
