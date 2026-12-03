import { after, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/db/api-auth";
import { invalidateUserDataTags, topicTag } from "@/lib/db/cache-tags";
import { mapQuizQuestionRows } from "@/lib/db/revisions";
import { formatZodError, uuidParamSchema } from "@/lib/db/schemas";
import type { Json, QuizQuestionInsert } from "@/lib/db/types";
import {
  createAsyncLlmJob,
  getBackgroundSupabaseClient,
  updateAsyncLlmJob,
} from "@/lib/llm/async-jobs";
import { checkAndPrepareUserLlmDeps } from "@/lib/llm/rate-limit";
import {
  formatFriendlyLlmError,
  generateTopicQuizQuestions,
} from "@/lib/llm/study-generators";

type RouteContext = {
  params: Promise<{ id: string }>;
};

const quizRequestSchema = z.object({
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

  const parsedBody = quizRequestSchema.safeParse(rawBody);
  if (!parsedBody.success) {
    return NextResponse.json(
      { error: formatZodError(parsedBody.error) },
      { status: 400 }
    );
  }

  const runInBackground = parsedBody.data.async;

  // Fetch topic (+ subject name) and latest stored quiz (+ questions) in ONE roundtrip.
  const [topicRes, existingQuizRes] = await Promise.all([
    auth.supabase
      .from("topics")
      .select("id, subject_id, name, difficulty, importance, subjects(name)")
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
  ]);

  if (topicRes.error) {
    return NextResponse.json({ error: topicRes.error.message }, { status: 500 });
  }
  const topic = topicRes.data;
  if (!topic) {
    return NextResponse.json({ error: "Topic not found." }, { status: 404 });
  }

  if (existingQuizRes.error) {
    return NextResponse.json(
      { error: existingQuizRes.error.message },
      { status: 500 }
    );
  }

  const existingQuiz = existingQuizRes.data;
  if (existingQuiz) {
    const rawQuestions = Array.isArray(existingQuiz.quiz_questions)
      ? [...existingQuiz.quiz_questions].sort((a, b) =>
          a.created_at.localeCompare(b.created_at)
        )
      : [];
    const mapped = mapQuizQuestionRows(rawQuestions);
    if (mapped.length > 0) {
      return NextResponse.json({
        ok: true,
        reused: true,
        quizId: existingQuiz.id,
        questions: mapped,
      });
    }
  }

  const bgSupabase = getBackgroundSupabaseClient(auth.supabase);
  const quota = await checkAndPrepareUserLlmDeps(bgSupabase, auth.user.id);
  if (quota.errorResponse) return quota.errorResponse;

  const joinedSubject = Array.isArray(topic.subjects)
    ? topic.subjects[0]
    : topic.subjects;
  const subjectName = joinedSubject?.name ?? "Course Subject";

  const executeQuizGeneration = async () => {
    const generatedQuiz = await generateTopicQuizQuestions(
      {
        subjectName,
        topicName: topic.name,
        difficulty: topic.difficulty,
        importance: topic.importance,
      },
      quota.llmDeps
    );

    let quizId = existingQuiz?.id;
    if (!quizId) {
      const { data: newQuiz, error: createQuizError } = await bgSupabase
        .from("quizzes")
        .insert({
          topic_id: topic.id,
          user_id: auth.user.id,
        })
        .select("id")
        .single();

      if (createQuizError || !newQuiz) {
        throw new Error(
          `Failed to create quiz record: ${createQuizError?.message ?? "Unknown"}`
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

    const { data: savedQuestions, error: saveQuestionsError } = await bgSupabase
      .from("quiz_questions")
      .insert(questionInserts)
      .select("id, quiz_id, question, options, correct_index, explanation, created_at");

    if (saveQuestionsError) {
      throw new Error(
        `Failed to store quiz questions: ${saveQuestionsError.message}`
      );
    }

    invalidateUserDataTags(
      auth.user.id,
      ["quizzes", "topics", "history", "llm-usage"],
      [topicTag(topic.id)]
    );

    return {
      ok: true,
      reused: false,
      quizId,
      questions: mapQuizQuestionRows(savedQuestions ?? []),
    };
  };

  if (runInBackground) {
    let job = await createAsyncLlmJob({
      userId: auth.user.id,
      kind: "topic_quiz",
      step: "Queued practice quiz generation...",
      percent: 15,
    });

    after(async () => {
      try {
        job = await updateAsyncLlmJob(job, {
          status: "running",
          step: "Writing 5 exam-style MCQs with explanations...",
          percent: 45,
        });
        const payload = await executeQuizGeneration();
        await updateAsyncLlmJob(job, {
          status: "completed",
          step: "Practice quiz ready",
          percent: 100,
          result: payload as unknown as Json,
        });
      } catch (error) {
        await updateAsyncLlmJob(job, {
          status: "failed",
          step: "Quiz generation failed",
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
    const payload = await executeQuizGeneration();
    return NextResponse.json(payload);
  } catch (error) {
    return NextResponse.json(
      {
        error: formatFriendlyLlmError(error),
        retryable: true,
      },
      { status: 503 }
    );
  }
}
