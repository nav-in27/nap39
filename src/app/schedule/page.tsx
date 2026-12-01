import { Suspense } from "react";
import { redirect } from "next/navigation";
import { PageSkeleton } from "@/components/shared/page-skeleton";
import { ScheduleView } from "@/components/schedule/schedule-view";
import { getAuthenticatedProfile } from "@/lib/db/profile";
import {
  listUserStudySessions,
  type StudySessionWithDetails,
} from "@/lib/db/schedule";
import {
  listSubjectsWithStats,
  listUserTopics,
  type SubjectWithStats,
  type TopicWithSubject,
} from "@/lib/db/subjects";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { formatUtcDateIso } from "@/lib/scheduler";

async function ScheduleContent() {
  const auth = await getAuthenticatedProfile();
  if (!auth) {
    redirect("/login");
  }

  let subjects: SubjectWithStats[] = [];
  let topics: TopicWithSubject[] = [];
  let sessions: StudySessionWithDetails[] = [];
  let loadError: string | null = null;

  if (!auth.schemaMissing) {
    try {
      const supabase = await createSupabaseServerClient();
      const [loadedSubjects, loadedTopics, loadedSessions] = await Promise.all([
        listSubjectsWithStats(supabase, auth.user.id),
        listUserTopics(supabase, auth.user.id),
        listUserStudySessions(supabase, auth.user.id),
      ]);
      subjects = loadedSubjects;
      topics = loadedTopics;
      sessions = loadedSessions;
    } catch (error) {
      loadError =
        error instanceof Error
          ? error.message
          : "Failed to load schedule data.";
    }
  }

  const todayDate = formatUtcDateIso(new Date());

  return (
    <ScheduleView
      subjects={subjects}
      topics={topics}
      initialSessions={sessions}
      todayDate={todayDate}
      profileXp={auth.profile.xp}
      profileStreak={auth.profile.streak}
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
