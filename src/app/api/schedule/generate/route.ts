import { NextResponse } from "next/server";
import { parseJsonBody, requireApiUser } from "@/lib/db/api-auth";
import { invalidateUserDataTags } from "@/lib/db/cache-tags";
import { listSubjectsAndTopics } from "@/lib/db/subjects";
import type { StudySessionInsert, StudySessionRow } from "@/lib/db/types";
import {
  formatUtcDateIso,
  generateFullDayPlan,
  generateTopicPlan,
  type FullDayConfig,
  type FullDayPlanResult,
} from "@/lib/scheduler";
import { generateScheduleRequestSchema } from "@/lib/scheduler/schemas";

const DEFAULT_FULL_DAY_CONFIG: FullDayConfig = {
  wakeTime: "07:00",
  sleepTime: "23:00",
  collegeBlocks: [{ start: "09:00", end: "14:00", label: "College Lectures" }],
  meals: [
    { start: "08:00", end: "08:30", label: "Breakfast" },
    { start: "14:00", end: "14:45", label: "Lunch" },
    { start: "20:00", end: "20:45", label: "Dinner" },
  ],
  commitments: [],
  breakMinutes: 10,
  maxSessionMinutes: 90,
};

export async function POST(request: Request) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const parsed = await parseJsonBody(request, generateScheduleRequestSchema);
  if (parsed.errorResponse) return parsed.errorResponse;

  const {
    availableHoursPerDay,
    blockedDays,
    todayDate: requestedToday,
    maxSessionMinutes,
    fullDay,
    saveToDb,
  } = parsed.data;

  const todayDate = requestedToday ?? formatUtcDateIso(new Date());

  try {
    const { subjects, topics } = await listSubjectsAndTopics(
      auth.supabase,
      auth.user.id
    );

    if (topics.length === 0) {
      return NextResponse.json(
        {
          error:
            "No saved topics found under your subjects yet. Add topics to a subject or confirm an extracted syllabus on Upload first.",
        },
        { status: 400 }
      );
    }

    const topicPlan = generateTopicPlan({
      todayDate,
      availableHoursPerDay,
      blockedDays,
      maxSessionMinutes: maxSessionMinutes ?? fullDay?.maxSessionMinutes ?? 90,
      subjects: subjects.map((subject) => ({
        id: subject.id,
        name: subject.name,
        examDate: subject.exam_date,
      })),
      topics: topics.map((topic) => ({
        id: topic.id,
        subjectId: topic.subject_id,
        subjectName: topic.subjectName,
        name: topic.name,
        difficulty: topic.difficulty,
        importance: topic.importance,
        confidence: topic.confidence,
        estimatedMinutes: topic.estimated_minutes,
        status: topic.status,
      })),
    });

    const fullDayConfig: FullDayConfig = fullDay ?? {
      ...DEFAULT_FULL_DAY_CONFIG,
      maxSessionMinutes: maxSessionMinutes ?? 90,
    };

    let fullDayPlan: FullDayPlanResult;
    try {
      fullDayPlan = generateFullDayPlan(topicPlan.sessions, fullDayConfig);
    } catch (configError) {
      const msg =
        configError instanceof Error
          ? configError.message
          : "Invalid full-day time window configuration.";
      return NextResponse.json({ error: msg }, { status: 400 });
    }

    let savedSessions: StudySessionRow[] = [];

    if (saveToDb) {
      const { error: deleteError } = await auth.supabase
        .from("study_sessions")
        .delete()
        .eq("user_id", auth.user.id)
        .eq("status", "planned")
        .gte("planned_date", todayDate);

      if (deleteError) {
        return NextResponse.json(
          { error: `Failed to clear previous planned sessions: ${deleteError.message}` },
          { status: 500 }
        );
      }

      if (topicPlan.sessions.length > 0) {
        const rowsToInsert: StudySessionInsert[] = topicPlan.sessions.map(
          (session) => ({
            user_id: auth.user.id,
            topic_id: session.topicId,
            planned_date: session.date,
            planned_minutes: session.plannedMinutes,
            status: "planned",
          })
        );

        const { data: inserted, error: insertError } = await auth.supabase
          .from("study_sessions")
          .insert(rowsToInsert)
          .select(
            "id, user_id, topic_id, planned_date, planned_minutes, status, created_at"
          );

        if (insertError) {
          return NextResponse.json(
            { error: `Failed to save study sessions: ${insertError.message}` },
            { status: 500 }
          );
        }

        savedSessions = inserted ?? [];
      }

      invalidateUserDataTags(auth.user.id, [
        "sessions",
        "schedule",
        "dashboard",
        "rewards",
        "history",
      ]);
    }

    return NextResponse.json({
      ok: true,
      todayDate,
      topicPlan,
      fullDayPlan,
      savedSessions,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to generate schedule.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
