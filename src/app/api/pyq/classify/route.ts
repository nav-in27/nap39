import { NextResponse } from "next/server";
import { z } from "zod";
import { parseJsonBody, requireApiUser } from "@/lib/db/api-auth";
import { invalidateUserDataTags, subjectTag } from "@/lib/db/cache-tags";
import {
  classifyPyqQuestionsBatch,
  PYQ_CLASSIFY_BATCH_SIZE,
} from "@/lib/llm/pyq-classifier";
import { checkAndPrepareUserLlmDeps } from "@/lib/llm/rate-limit";
import { formatFriendlyLlmError } from "@/lib/llm/study-generators";

const classifyPyqSchema = z.object({
  subjectId: z.uuid("Invalid subject ID."),
  questionIds: z
    .array(z.uuid("Invalid question ID."))
    .min(1, "Provide at least 1 question ID to classify.")
    .max(PYQ_CLASSIFY_BATCH_SIZE),
});

export async function POST(request: Request) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const parsed = await parseJsonBody(request, classifyPyqSchema);
  if (parsed.errorResponse) return parsed.errorResponse;

  const { subjectId, questionIds } = parsed.data;

  const [subjectRes, topicsRes, questionsRes] = await Promise.all([
    auth.supabase
      .from("subjects")
      .select("id, name")
      .eq("id", subjectId)
      .eq("user_id", auth.user.id)
      .maybeSingle(),
    auth.supabase
      .from("topics")
      .select("id, name")
      .eq("subject_id", subjectId)
      .eq("user_id", auth.user.id),
    auth.supabase
      .from("pyq_questions")
      .select("id, text")
      .eq("subject_id", subjectId)
      .in("id", questionIds),
  ]);

  if (subjectRes.error || topicsRes.error || questionsRes.error) {
    const msg =
      subjectRes.error?.message ??
      topicsRes.error?.message ??
      questionsRes.error?.message ??
      "Failed to load classification data.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }

  if (!subjectRes.data) {
    return NextResponse.json({ error: "Subject not found." }, { status: 404 });
  }

  const topics = topicsRes.data ?? [];
  if (topics.length === 0) {
    return NextResponse.json(
      {
        error:
          "No syllabus topics exist in this subject yet. Add topics first so questions can be mapped.",
      },
      { status: 400 }
    );
  }

  const questions = questionsRes.data ?? [];
  if (questions.length === 0) {
    return NextResponse.json(
      { error: "No matching PYQ questions found in this batch." },
      { status: 404 }
    );
  }

  const quota = await checkAndPrepareUserLlmDeps(auth.supabase, auth.user.id);
  if (quota.errorResponse) return quota.errorResponse;

  let assignments;
  try {
    assignments = await classifyPyqQuestionsBatch(
      {
        subjectName: subjectRes.data.name,
        topics,
        questions,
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

  // Persist classified topic assignments cleanly in Postgres (batched parallel)
  const assignedItems = assignments.filter((a) => a.topicId !== null);
  if (assignedItems.length > 0) {
    const updateResults = await Promise.all(
      assignedItems.map((item) =>
        auth.supabase
          .from("pyq_questions")
          .update({ topic_id: item.topicId })
          .eq("id", item.questionId)
          .eq("subject_id", subjectId)
      )
    );

    const failed = updateResults.find((r) => r.error);
    if (failed?.error) {
      return NextResponse.json(
        { error: `Failed to save topic classification: ${failed.error.message}` },
        { status: 500 }
      );
    }
  }

  invalidateUserDataTags(
    auth.user.id,
    ["pyq", "history", "llm-usage"],
    [subjectTag(subjectId)]
  );

  return NextResponse.json({
    ok: true,
    processedCount: questions.length,
    assignedCount: assignedItems.length,
    assignments,
  });
}
