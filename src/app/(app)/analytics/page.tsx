import { Suspense } from "react";
import { redirect } from "next/navigation";
import { PyqAnalyticsView } from "@/components/analytics/pyq-analytics-view";
import { PageSkeleton } from "@/components/shared/page-skeleton";
import { getAuthenticatedProfile } from "@/lib/db/profile";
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
  const auth = await getAuthenticatedProfile();
  if (!auth) {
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

  if (!auth.schemaMissing) {
    try {
      const supabase = await createSupabaseServerClient();
      const [loadedSubjects, usageSummary] = await Promise.all([
        listSubjectsWithStats(supabase, auth.user.id),
        getUserLlmUsageSummary(supabase, auth.user.id),
      ]);
      subjects = loadedSubjects;
      llmUsage = usageSummary;

      const parsedRequested = requestedSubjectId
        ? uuidParamSchema.safeParse(requestedSubjectId)
        : null;

      const targetSubjectId =
        parsedRequested?.success &&
        subjects.some((s) => s.id === parsedRequested.data)
          ? parsedRequested.data
          : subjects[0]?.id ?? null;

      if (targetSubjectId) {
        initialAnalysis = await getSubjectPyqAnalysis(
          supabase,
          auth.user.id,
          targetSubjectId,
          0.5
        );
      }
    } catch (error) {
      loadError =
        error instanceof Error
          ? error.message
          : "Failed to load PYQ analytics.";
    }
  }

  return (
    <PyqAnalyticsView
      userId={auth.user.id}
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
