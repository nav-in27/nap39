import { Suspense } from "react";
import { redirect } from "next/navigation";
import { DashboardView } from "@/components/dashboard/dashboard-view";
import { PageSkeleton } from "@/components/shared/page-skeleton";
import { getAuthenticatedProfile, getAuthenticatedUser } from "@/lib/db/profile";
import {
  buildRevisionsWithContext,
  buildWeakTopicReports,
} from "@/lib/db/revisions";
import {
  buildDetailedStudySessions,
  type StudySessionWithDetails,
} from "@/lib/db/schedule";
import {
  buildSubjectsWithStats,
  buildTopicsWithSubject,
  SUBJECT_COLUMNS,
  TOPIC_COLUMNS,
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
    const [
      authProfile,
      subjectsRes,
      topicsRes,
      sessionsRes,
      revisionsRes,
      quizzesRes,
      attemptsRes,
    ] = await Promise.all([
      getAuthenticatedProfile(),
      supabase
        .from("subjects")
        .select(SUBJECT_COLUMNS)
        .eq("user_id", user.id)
        .order("exam_date", { ascending: true, nullsFirst: false })
        .order("created_at", { ascending: false }),
      supabase
        .from("topics")
        .select(TOPIC_COLUMNS)
        .eq("user_id", user.id)
        .order("importance", { ascending: false })
        .order("created_at", { ascending: false }),
      supabase
        .from("study_sessions")
        .select("id, user_id, topic_id, planned_date, planned_minutes, status, created_at")
        .eq("user_id", user.id)
        .order("planned_date", { ascending: true })
        .order("created_at", { ascending: true }),
      supabase
        .from("revisions")
        .select("id, topic_id, user_id, due_date, interval_days, stage, done, created_at")
        .eq("user_id", user.id)
        .order("due_date", { ascending: true })
        .order("stage", { ascending: true }),
      supabase
        .from("quizzes")
        .select("id, topic_id")
        .eq("user_id", user.id),
      supabase
        .from("quiz_attempts")
        .select("id, quiz_id, score, total, created_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false }),
    ]);

    if (authProfile) {
      userName = authProfile.profile.name;
      profileXp = authProfile.profile.xp;
      profileStreak = authProfile.profile.streak;
    }

    if (!authProfile?.schemaMissing) {
      if (subjectsRes.error) {
        throw new Error(`Unable to load subjects: ${subjectsRes.error.message}`);
      }
      if (topicsRes.error) {
        throw new Error(`Unable to load topics: ${topicsRes.error.message}`);
      }
      if (sessionsRes.error) {
        throw new Error(`Failed to load study sessions: ${sessionsRes.error.message}`);
      }
      if (revisionsRes.error) {
        throw new Error(`Failed to load revisions: ${revisionsRes.error.message}`);
      }
      if (quizzesRes.error) {
        throw new Error(`Failed to load quizzes: ${quizzesRes.error.message}`);
      }
      if (attemptsRes.error) {
        throw new Error(`Failed to load quiz attempts: ${attemptsRes.error.message}`);
      }

      const subjectRows = subjectsRes.data ?? [];
      const topicRows = topicsRes.data ?? [];

      subjects = buildSubjectsWithStats(subjectRows, topicRows);
      topics = buildTopicsWithSubject(topicRows, subjectRows);
      sessions = buildDetailedStudySessions(
        sessionsRes.data ?? [],
        topics,
        subjectRows
      );
      dueRevisions = buildRevisionsWithContext(
        revisionsRes.data ?? [],
        topics,
        todayDate
      ).dueRevisions;
      weakTopics = buildWeakTopicReports(
        topics,
        quizzesRes.data ?? [],
        attemptsRes.data ?? []
      );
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
