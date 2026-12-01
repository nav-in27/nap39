import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/db/api-auth";
import { mapQuizQuestionRows } from "@/lib/db/revisions";
import { formatZodError, uuidParamSchema } from "@/lib/db/schemas";
import type { QuizQuestionInsert } from "@/lib/db/types";
import { checkAndPrepareUserLlmDeps } from "@/lib/llm/rate-limit";
import {
  formatFriendlyLlmError,
  generateTopicQuizQuestions,
} from "@/lib/llm/study-generators";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(_request: Request, context: RouteContext) {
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

  // Reuse stored quiz & questions across all attempts when already present.
  const { data: existingQuiz, error: quizLookupError } = await auth.supabase
    .from("quizzes")
    .select("id")
    .eq("user_id", auth.user.id)
    .eq("topic_id", topic.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (quizLookupError) {
    return NextResponse.json({ error: quizLookupError.message }, { status: 500 });
  }

  if (existingQuiz) {
    const { data: existingQuestions, error: qError } = await auth.supabase
      .from("quiz_questions")
      .select("id, quiz_id, question, options, correct_index, explanation, created_at")
      .eq("quiz_id", existingQuiz.id)
      .order("created_at", { ascending: true });

    if (qError) {
      return NextResponse.json({ error: qError.message }, { status: 500 });
    }

    const mapped = mapQuizQuestionRows(existingQuestions ?? []);
    if (mapped.length > 0) {
      return NextResponse.json({
        ok: true,
        reused: true,
        quizId: existingQuiz.id,
        questions: mapped,
      });
    }
  }

  const quota = await checkAndPrepareUserLlmDeps(auth.supabase, auth.user.id);
  if (quota.errorResponse) return quota.errorResponse;

  const { data: subject } = await auth.supabase
    .from("subjects")
    .select("name")
    .eq("id", topic.subject_id)
    .maybeSingle();

  let generatedQuiz;
  try {
    generatedQuiz = await generateTopicQuizQuestions(
      {
        subjectName: subject?.name ?? "Course Subject",
        topicName: topic.name,
        difficulty: topic.difficulty,
        importance: topic.importance,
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

  let quizId = existingQuiz?.id;
  if (!quizId) {
    const { data: newQuiz, error: createQuizError } = await auth.supabase
      .from("quizzes")
      .insert({
        topic_id: topic.id,
        user_id: auth.user.id,
      })
      .select("id")
      .single();

    if (createQuizError || !newQuiz) {
      return NextResponse.json(
        { error: `Failed to create quiz record: ${createQuizError?.message ?? "Unknown"}` },
        { status: 500 }
      );
    }
    quizId = newQuiz.id;
  }

  const questionInserts: QuizQuestionInsert[] = generatedQuiz.questions.map(
    (q) => ({
      quiz_id: quizId,
      question: q.question,
      options: q.options,
      correct_index: q.correct_index,
      explanation: q.explanation,
    })
  );

  const { data: savedQuestions, error: saveQuestionsError } = await auth.supabase
    .from("quiz_questions")
    .insert(questionInserts)
    .select("id, quiz_id, question, options, correct_index, explanation, created_at");

  if (saveQuestionsError) {
    return NextResponse.json(
      { error: `Failed to store quiz questions: ${saveQuestionsError.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    reused: false,
    quizId,
    questions: mapQuizQuestionRows(savedQuestions ?? []),
  });
}
