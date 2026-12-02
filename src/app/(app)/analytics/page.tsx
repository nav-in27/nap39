import { Suspense } from "react";
import { redirect } from "next/navigation";
import { PyqAnalyticsView } from "@/components/analytics/pyq-analytics-view";
import { PageSkeleton } from "@/components/shared/page-skeleton";
import {
  getAuthenticatedUser,
  isMissingDatabaseSchemaError,
} from "@/lib/db/profile";
import { getSubjectPyqAnalysis, type SubjectPyqAnalysis } from "@/lib/db/pyq";
import { uuidParamSchema } from "@/lib/db/schemas";
import { listSubjectsWithStats, type SubjectWithStats } from "@/lib/db/subjects";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import {
  getUserLlmUsageSummary,
  LLM_DAILY_USER_LIMIT,
  type LlmUsageAnalyticsSummary,
} from "@/lib/llm/rate-limit";

type PageProps = {
  searchParams: Promise<{ subjectId?: string }>;
};

async function AnalyticsContent({ searchParams }: PageProps) {
  const user = await getAuthenticatedUser();
  if (!user) {
    redirect("/login");
  }

  const { subjectId: requestedSubjectId } = await searchParams;
  let subjects: SubjectWithStats[] = [];
  let initialAnalysis: SubjectPyqAnalysis | null = null;
  let llmUsage: LlmUsageAnalyticsSummary = {
    dailyLimit: LLM_DAILY_USER_LIMIT,
    usedToday: 0,
    remainingToday: LLM_DAILY_USER_LIMIT,
    totalRequests: 0,
    totalCacheHits: 0,
    cacheHitRatePercent: 0,
    byDay: [],
    byProvider: [],
    recentLogs: [],
    tableAvailable: false,
  };
  let loadError: string | null = null;

  try {
    const supabase = await createSupabaseServerClient();
    const parsedRequested = requestedSubjectId
      ? uuidParamSchema.safeParse(requestedSubjectId)
      : null;
    const requestedId = parsedRequested?.success ? parsedRequested.data : null;

    const [loadedSubjects, usageSummary, preloadedRequestedAnalysis] =
      await Promise.all([
        listSubjectsWithStats(supabase, user.id),
        getUserLlmUsageSummary(supabase, user.id),
        requestedId
          ? getSubjectPyqAnalysis(supabase, user.id, requestedId, 0.5)
          : Promise.resolve(null),
      ]);
    subjects = loadedSubjects;
    llmUsage = usageSummary;

    if (preloadedRequestedAnalysis) {
      initialAnalysis = preloadedRequestedAnalysis;
    } else if (subjects[0]) {
      initialAnalysis = await getSubjectPyqAnalysis(
        supabase,
        user.id,
        subjects[0].id,
        0.5,
        {
          id: subjects[0].id,
          name: subjects[0].name,
          exam_date: subjects[0].exam_date,
        }
      );
    }
  } catch (error) {
    if (!isMissingDatabaseSchemaError(error)) {
      loadError =
        error instanceof Error
          ? error.message
          : "Failed to load PYQ analytics.";
    }
  }

  return (
    <PyqAnalyticsView
      userId={user.id}
      subjects={subjects}
      initialAnalysis={initialAnalysis}
      initialLlmUsage={llmUsage}
      loadError={loadError}
    />
  );
}

export default function AnalyticsPage({ searchParams }: PageProps) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AnalyticsContent searchParams={searchParams} />
    </Suspense>
  );
}
