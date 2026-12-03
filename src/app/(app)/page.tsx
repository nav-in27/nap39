import { Suspense } from "react";
import { redirect } from "next/navigation";
import { DashboardView } from "@/components/dashboard/dashboard-view";
import { PageSkeleton } from "@/components/shared/page-skeleton";
import { getCachedDashboardPayload } from "@/lib/db/cached-reads";
import { getAuthenticatedProfile, getAuthenticatedUser } from "@/lib/db/profile";
import {
  type StudySessionWithDetails,
} from "@/lib/db/schedule";
import {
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
  const user = await getAuthenticatedUser();
  if (!user) {
    redirect("/login");
  }

  const todayDate = formatUtcDateIso(new Date());
  let userName =
    typeof user.user_metadata?.name === "string" && user.user_metadata.name
      ? user.user_metadata.name
      : user.email?.split("@")[0] || "Student";
  let profileXp = 0;
  let profileStreak = 0;
  let subjects: SubjectWithStats[] = [];
  let topics: TopicWithSubject[] = [];
  let sessions: StudySessionWithDetails[] = [];
  let dueRevisions: RevisionWithTopicContext[] = [];
  let weakTopics: WeakTopicReport[] = [];
  let loadError: string | null = null;

  try {
    const supabase = await createSupabaseServerClient();
    const [authProfile, dashboardPayload] = await Promise.all([
      getAuthenticatedProfile(),
      getCachedDashboardPayload(supabase, user.id, todayDate),
    ]);

    if (authProfile) {
      userName = authProfile.profile.name;
      profileXp = authProfile.profile.xp;
      profileStreak = authProfile.profile.streak;
    } else if (dashboardPayload.profile) {
      userName = dashboardPayload.profile.name ?? userName;
      profileXp = dashboardPayload.profile.xp;
      profileStreak = dashboardPayload.profile.streak;
    }

    if (!authProfile?.schemaMissing) {
      subjects = dashboardPayload.subjects;
      topics = dashboardPayload.topics;
      sessions = dashboardPayload.sessions;
      dueRevisions = dashboardPayload.dueRevisions;
      weakTopics = dashboardPayload.weakTopics;
    }
  } catch (error) {
    loadError =
      error instanceof Error ? error.message : "Failed to load study data.";
  }

  return (
    <DashboardView
      data={dashboardData}
      userName={userName}
      profileXp={profileXp}
      profileStreak={profileStreak}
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
