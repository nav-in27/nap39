import { Suspense } from "react";
import { redirect } from "next/navigation";
import { DashboardView } from "@/components/dashboard/dashboard-view";
import { PageSkeleton } from "@/components/shared/page-skeleton";
import { getAuthenticatedProfile } from "@/lib/db/profile";
import {
  listUserRevisionsWithContext,
  listUserWeakTopics,
} from "@/lib/db/revisions";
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
import { dashboardData } from "@/lib/mock";
import {
  formatUtcDateIso,
  type RevisionWithTopicContext,
  type WeakTopicReport,
} from "@/lib/scheduler";

async function DashboardContent() {
  const auth = await getAuthenticatedProfile();
  if (!auth) {
    redirect("/login");
  }

  const todayDate = formatUtcDateIso(new Date());
  let subjects: SubjectWithStats[] = [];
  let topics: TopicWithSubject[] = [];
  let sessions: StudySessionWithDetails[] = [];
  let dueRevisions: RevisionWithTopicContext[] = [];
  let weakTopics: WeakTopicReport[] = [];
  let loadError: string | null = null;

  if (!auth.schemaMissing) {
    try {
      const supabase = await createSupabaseServerClient();
      const [
        loadedSubjects,
        loadedTopics,
        loadedSessions,
        revSummary,
        loadedWeak,
      ] = await Promise.all([
        listSubjectsWithStats(supabase, auth.user.id),
        listUserTopics(supabase, auth.user.id),
        listUserStudySessions(supabase, auth.user.id),
        listUserRevisionsWithContext(supabase, auth.user.id, todayDate),
        listUserWeakTopics(supabase, auth.user.id),
      ]);
      subjects = loadedSubjects;
      topics = loadedTopics;
      sessions = loadedSessions;
      dueRevisions = revSummary.dueRevisions;
      weakTopics = loadedWeak;
    } catch (error) {
      loadError =
        error instanceof Error ? error.message : "Failed to load study data.";
    }
  }

  return (
    <DashboardView
      data={dashboardData}
      userName={auth.profile.name}
      profileXp={auth.profile.xp}
      profileStreak={auth.profile.streak}
      subjects={subjects}
      topics={topics}
      sessions={sessions}
      initialDueRevisions={dueRevisions}
      weakTopics={weakTopics}
      todayDate={todayDate}
      loadError={loadError}
    />
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <DashboardContent />
    </Suspense>
  );
}
