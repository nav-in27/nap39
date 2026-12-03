import { NextResponse } from "next/server";
import { z } from "zod";
import { parseJsonBody, requireApiUser } from "@/lib/db/api-auth";
import { invalidateUserDataTags, topicTag } from "@/lib/db/cache-tags";
import { previewAchievementsForState } from "@/lib/db/gamification";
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

  const [
    topicRes,
    quizRes,
    profileRes,
    sessionsRes,
    revisionsRes,
    attemptsRes,
    subjectsRes,
    topicsListRes,
    existingAchRes,
  ] = await Promise.all([
    auth.supabase
      .from("topics")
      .select("id, status, confidence")
      .eq("id", parsedId.data)
      .eq("user_id", auth.user.id)
      .maybeSingle(),
    auth.supabase
      .from("quizzes")
      .select(
        "id, quiz_questions(id, quiz_id, question, options, correct_index, explanation, created_at)"
      )
      .eq("user_id", auth.user.id)
      .eq("topic_id", parsedId.data)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    auth.supabase
      .from("profiles")
      .select("xp, streak")
      .eq("id", auth.user.id)
      .maybeSingle(),
    auth.supabase
      .from("study_sessions")
      .select("planned_date, planned_minutes, status")
      .eq("user_id", auth.user.id),
    auth.supabase
      .from("revisions")
      .select("id")
      .eq("user_id", auth.user.id)
      .eq("done", true),
    auth.supabase
      .from("quiz_attempts")
      .select("score, total")
      .eq("user_id", auth.user.id),
    auth.supabase.from("subjects").select("id").eq("user_id", auth.user.id),
    auth.supabase
      .from("topics")
      .select("id, subject_id, status")
      .eq("user_id", auth.user.id),
    auth.supabase.from("achievements").select("code").eq("user_id", auth.user.id),
  ]);

  if (topicRes.error) {
    return NextResponse.json({ error: topicRes.error.message }, { status: 500 });
  }
  const topic = topicRes.data;
  if (!topic) {
    return NextResponse.json({ error: "Topic not found." }, { status: 404 });
  }

  if (quizRes.error) {
    return NextResponse.json({ error: quizRes.error.message }, { status: 500 });
  }
  const quiz = quizRes.data;
  if (!quiz) {
    return NextResponse.json(
      { error: "Generate a quiz for this topic before submitting an attempt." },
      { status: 400 }
    );
  }

  const rawQuestions = Array.isArray(quiz.quiz_questions)
    ? [...quiz.quiz_questions].sort((a, b) =>
        a.created_at.localeCompare(b.created_at)
      )
    : [];

  const questions = mapQuizQuestionRows(rawQuestions);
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
  const nextState = computeTopicStateAfterQuiz({
    currentStatus: topic.status,
    score,
    total,
  });

  const quizXp = calculateQuizXp({ score, total });
  const baseXp = profileRes.data?.xp ?? 0;
  const baseStreak = profileRes.data?.streak ?? 0;
  const nextXpBeforeBadges = baseXp + Math.max(0, Math.round(quizXp));

  const updatedTopicsForSnapshot = (topicsListRes.data ?? []).map((t) =>
    t.id === topic.id ? { ...t, status: nextState.nextStatus } : t
  );
  const updatedAttemptsForSnapshot = [
    ...(attemptsRes.data ?? []),
    { score, total },
  ];

  const achPreview = await previewAchievementsForState(auth.supabase, auth.user.id, {
    xp: nextXpBeforeBadges,
    streak: baseStreak,
    sessions: sessionsRes.data ?? [],
    doneRevisionsCount: (revisionsRes.data ?? []).length,
    attempts: updatedAttemptsForSnapshot,
    subjects: subjectsRes.data ?? [],
    topics: updatedTopicsForSnapshot,
    existingCodes: new Set((existingAchRes.data ?? []).map((a) => a.code)),
  });

  const finalXp = nextXpBeforeBadges + achPreview.candidateBadgeXp;
  const safeQuizXp = Math.max(0, Math.round(quizXp));

  const [attemptRes, topicUpdateRes, profileUpsertRes, achInsertRes] =
    await Promise.all([
      auth.supabase
        .from("quiz_attempts")
        .insert({
          user_id: auth.user.id,
          quiz_id: quiz.id,
          score,
          total,
        })
        .select("id, user_id, quiz_id, score, total, created_at")
        .single(),
      auth.supabase
        .from("topics")
        .update({
          confidence: nextState.nextConfidence,
          status: nextState.nextStatus,
        })
        .eq("id", topic.id)
        .eq("user_id", auth.user.id),
      safeQuizXp + achPreview.candidateBadgeXp > 0
        ? auth.supabase
            .from("profiles")
            .upsert({ id: auth.user.id, xp: finalXp }, { onConflict: "id" })
        : Promise.resolve({ error: null }),
      achPreview.newlyUnlocked.length > 0
        ? auth.supabase.from("achievements").insert(
            achPreview.newlyUnlocked.map((ach) => ({
              user_id: auth.user.id,
              code: ach.code,
            }))
          )
        : Promise.resolve({ error: null }),
    ]);

  const { data: attempt, error: attemptError } = attemptRes;
  if (attemptError || !attempt) {
    return NextResponse.json(
      { error: `Failed to save quiz attempt: ${attemptError?.message ?? "Unknown"}` },
      { status: 500 }
    );
  }

  if (topicUpdateRes.error) {
    return NextResponse.json(
      { error: `Attempt saved, but failed to update confidence: ${topicUpdateRes.error.message}` },
      { status: 500 }
    );
  }
  if (profileUpsertRes.error) {
    return NextResponse.json(
      { error: `Attempt saved, but failed to update XP: ${profileUpsertRes.error.message}` },
      { status: 500 }
    );
  }

  const unlockedAchievements =
    achInsertRes && !achInsertRes.error ? achPreview.newlyUnlocked : [];
  const badgeXpAwarded = unlockedAchievements.reduce(
    (sum, a) => sum + a.xpReward,
    0
  );

  invalidateUserDataTags(
    auth.user.id,
    ["quizzes", "topics", "dashboard", "rewards", "history", "profile"],
    [topicTag(topic.id)]
  );

  return NextResponse.json({
    ok: true,
    attempt,
    results: gradedQuestions,
    nextConfidence: nextState.nextConfidence,
    nextStatus: nextState.nextStatus,
    isWeak: nextState.isWeak,
    xpEarned: safeQuizXp + badgeXpAwarded,
    nextXp: nextXpBeforeBadges + badgeXpAwarded,
    unlockedAchievements,
  });
}
