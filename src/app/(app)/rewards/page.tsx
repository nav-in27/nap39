import { Suspense } from "react";
import { redirect } from "next/navigation";
import { RewardsView } from "@/components/rewards/rewards-view";
import { PageSkeleton } from "@/components/shared/page-skeleton";
import {
  buildUserAchievementStatuses,
  getUserProgressDashboardData,
  type ProgressDashboardPayload,
} from "@/lib/db/gamification";
import { getAuthenticatedProfile } from "@/lib/db/profile";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { computeLevelFromXp, DAILY_GOAL_MINUTES } from "@/lib/gamification";
import { formatUtcDateIso } from "@/lib/scheduler";

async function RewardsContent() {
  const auth = await getAuthenticatedProfile();
  if (!auth) {
    redirect("/login");
  }

  const todayDate = formatUtcDateIso(new Date());
  let progress: ProgressDashboardPayload = {
    xp: auth.profile.xp,
    storedStreak: auth.profile.streak,
    effectiveStreak: auth.profile.streak,
    lastActiveDate: auth.profile.lastActiveDate,
    level: computeLevelFromXp(auth.profile.xp),
    completedMinutesToday: 0,
    dailyGoalMinutes: DAILY_GOAL_MINUTES,
    dailyChart: [],
    weeklyChart: [],
    subjectProgress: [],
    confidenceHeatmap: [],
    achievements: buildUserAchievementStatuses(),
    totals: {
      sessionsDone: 0,
      revisionsDone: 0,
      quizAttempts: 0,
    },
  };
  let loadError: string | null = null;

  if (!auth.schemaMissing) {
    try {
      const supabase = await createSupabaseServerClient();
      progress = await getUserProgressDashboardData(
        supabase,
        auth.user.id,
        todayDate
      );
    } catch (error) {
      loadError =
        error instanceof Error
          ? error.message
          : "Failed to load progress and achievements.";
    }
  }

  return <RewardsView progress={progress} loadError={loadError} />;
}

export default function RewardsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <RewardsContent />
    </Suspense>
  );
}
