import { NextResponse } from "next/server";
import { z } from "zod";
import { parseJsonBody, requireApiUser } from "@/lib/db/api-auth";
import { awardXpAndCheckAchievements } from "@/lib/db/gamification";
import { mapQuizQuestionRows } from "@/lib/db/revisions";
import { formatZodError, uuidParamSchema } from "@/lib/db/schemas";
import { calculateQuizXp } from "@/lib/gamification";
import { computeTopicStateAfterQuiz } from "@/lib/scheduler";

type RouteContext = {
  params: Promise<{ id: string }>;
};

const quizAttemptRequestSchema = z.object({
  answers: z.array(z.number().int().min(0).max(3)).min(1).max(20),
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

  const parsedBody = await parseJsonBody(request, quizAttemptRequestSchema);
  if (parsedBody.errorResponse) return parsedBody.errorResponse;

  const { data: topic, error: topicError } = await auth.supabase
    .from("topics")
    .select("id, status, confidence")
    .eq("id", parsedId.data)
    .eq("user_id", auth.user.id)
    .maybeSingle();

  if (topicError) {
    return NextResponse.json({ error: topicError.message }, { status: 500 });
  }
  if (!topic) {
    return NextResponse.json({ error: "Topic not found." }, { status: 404 });
  }

  const { data: quiz, error: quizError } = await auth.supabase
    .from("quizzes")
    .select("id")
    .eq("user_id", auth.user.id)
    .eq("topic_id", topic.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (quizError) {
    return NextResponse.json({ error: quizError.message }, { status: 500 });
  }
  if (!quiz) {
    return NextResponse.json(
      { error: "Generate a quiz for this topic before submitting an attempt." },
      { status: 400 }
    );
  }

  const { data: rawQuestions, error: questionsError } = await auth.supabase
    .from("quiz_questions")
    .select("id, quiz_id, question, options, correct_index, explanation, created_at")
    .eq("quiz_id", quiz.id)
    .order("created_at", { ascending: true });

  if (questionsError) {
    return NextResponse.json(
      { error: questionsError.message },
      { status: 500 }
    );
  }

  const questions = mapQuizQuestionRows(rawQuestions ?? []);
  if (questions.length === 0) {
    return NextResponse.json(
      { error: "No quiz questions stored for this topic." },
      { status: 400 }
    );
  }

  if (parsedBody.data.answers.length !== questions.length) {
    return NextResponse.json(
      {
        error: `Expected ${questions.length} answers, received ${parsedBody.data.answers.length}.`,
      },
      { status: 400 }
    );
  }

  let score = 0;
  const gradedQuestions = questions.map((question, idx) => {
    const selectedIndex = parsedBody.data.answers[idx];
    const isCorrect = selectedIndex === question.correct_index;
    if (isCorrect) score += 1;
    return {
      questionId: question.id,
      selectedIndex,
      correctIndex: question.correct_index,
      isCorrect,
      explanation: question.explanation,
    };
  });

  const total = questions.length;

  const { data: attempt, error: attemptError } = await auth.supabase
    .from("quiz_attempts")
    .insert({
      user_id: auth.user.id,
      quiz_id: quiz.id,
      score,
      total,
    })
    .select("id, user_id, quiz_id, score, total, created_at")
    .single();

  if (attemptError || !attempt) {
    return NextResponse.json(
      { error: `Failed to save quiz attempt: ${attemptError?.message ?? "Unknown"}` },
      { status: 500 }
    );
  }

  const nextState = computeTopicStateAfterQuiz({
    currentStatus: topic.status,
    score,
    total,
  });

  const { error: topicUpdateError } = await auth.supabase
    .from("topics")
    .update({
      confidence: nextState.nextConfidence,
      status: nextState.nextStatus,
    })
    .eq("id", topic.id)
    .eq("user_id", auth.user.id);

  if (topicUpdateError) {
    return NextResponse.json(
      { error: `Attempt saved, but failed to update confidence: ${topicUpdateError.message}` },
      { status: 500 }
    );
  }

  const quizXp = calculateQuizXp({ score, total });
  const xpOutcome = await awardXpAndCheckAchievements(auth.supabase, {
    userId: auth.user.id,
    xpDelta: quizXp,
  });

  return NextResponse.json({
    ok: true,
    attempt,
    results: gradedQuestions,
    nextConfidence: nextState.nextConfidence,
    nextStatus: nextState.nextStatus,
    isWeak: nextState.isWeak,
    xpEarned: xpOutcome.xpEarned,
    nextXp: xpOutcome.nextXp,
    unlockedAchievements: xpOutcome.unlockedAchievements,
  });
}
