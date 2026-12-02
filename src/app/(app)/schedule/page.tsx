import { Suspense } from "react";
import { redirect } from "next/navigation";
import { PageSkeleton } from "@/components/shared/page-skeleton";
import { ScheduleView } from "@/components/schedule/schedule-view";
import { getAuthenticatedProfile, getAuthenticatedUser } from "@/lib/db/profile";
import {
  buildDetailedStudySessions,
  type StudySessionWithDetails,
} from "@/lib/db/schedule";
import {
  listSubjectsAndTopics,
  type SubjectWithStats,
  type TopicWithSubject,
} from "@/lib/db/subjects";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { formatUtcDateIso } from "@/lib/scheduler";

async function ScheduleContent() {
  const user = await getAuthenticatedUser();
  if (!user) {
    redirect("/login");
  }

  let subjects: SubjectWithStats[] = [];
  let topics: TopicWithSubject[] = [];
  let sessions: StudySessionWithDetails[] = [];
  let profileXp = 0;
  let profileStreak = 0;
  let loadError: string | null = null;

  try {
    const supabase = await createSupabaseServerClient();
    const [authProfile, loaded, sessionsRes] = await Promise.all([
      getAuthenticatedProfile(),
      listSubjectsAndTopics(supabase, user.id),
      supabase
        .from("study_sessions")
        .select("id, user_id, topic_id, planned_date, planned_minutes, status, created_at")
        .eq("user_id", user.id)
        .order("planned_date", { ascending: true })
        .order("created_at", { ascending: true }),
    ]);

    if (authProfile) {
      profileXp = authProfile.profile.xp;
      profileStreak = authProfile.profile.streak;
    }

    if (!authProfile?.schemaMissing) {
      if (sessionsRes.error) {
        throw new Error(
          `Failed to load study sessions: ${sessionsRes.error.message}`
        );
      }

      subjects = loaded.subjects;
      topics = loaded.topics;
      sessions = buildDetailedStudySessions(
        sessionsRes.data ?? [],
        topics,
        subjects
      );
    }
  } catch (error) {
    loadError =
      error instanceof Error
        ? error.message
        : "Failed to load schedule data.";
  }

  const todayDate = formatUtcDateIso(new Date());

  return (
    <ScheduleView
      subjects={subjects}
      topics={topics}
      initialSessions={sessions}
      todayDate={todayDate}
      profileXp={profileXp}
      profileStreak={profileStreak}
      loadError={loadError}
    />
  );
}

export default function SchedulePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ScheduleContent />
    </Suspense>
  );
}
