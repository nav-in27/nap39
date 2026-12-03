import { Suspense } from "react";
import { redirect } from "next/navigation";
import { ScheduleSkeleton } from "@/components/shared/page-skeleton";
import { ScheduleView } from "@/components/schedule/schedule-view";
import {
  getCachedSubjectsAndTopics,
  getCachedUserStudySessions,
} from "@/lib/db/cached-reads";
import { getAuthenticatedProfile, getAuthenticatedUser } from "@/lib/db/profile";
import { type StudySessionWithDetails } from "@/lib/db/schedule";
import {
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
    const [authProfile, loaded, loadedSessions] = await Promise.all([
      getAuthenticatedProfile(),
      getCachedSubjectsAndTopics(supabase, user.id),
      getCachedUserStudySessions(supabase, user.id),
    ]);

    if (authProfile) {
      profileXp = authProfile.profile.xp;
      profileStreak = authProfile.profile.streak;
    }

    if (!authProfile?.schemaMissing) {
      subjects = loaded.subjects;
      topics = loaded.topics;
      sessions = loadedSessions;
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
    <Suspense fallback={<ScheduleSkeleton />}>
      <ScheduleContent />
    </Suspense>
  );
}
