import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import type { Database, LlmUsageLogRow } from "@/lib/db/types";
import { formatUtcDateIso } from "@/lib/scheduler/date-utils.ts";
import type { CallLLMDeps, LlmUsageEvent } from "./types.ts";

export const LLM_DAILY_USER_LIMIT = 30;

export interface DailyQuotaCheck {
  allowed: boolean;
  usedToday: number;
  remainingToday: number;
  limit: number;
  message: string | null;
}

export interface DailyLlmDayRow {
  date: string;
  totalCalls: number;
  liveCalls: number;
  cacheHits: number;
  failures: number;
}

export interface ProviderUsageRow {
  provider: string;
  count: number;
  cacheHits: number;
  failures: number;
}

export interface LlmUsageAnalyticsSummary {
  dailyLimit: number;
  usedToday: number;
  remainingToday: number;
  totalRequests: number;
  totalCacheHits: number;
  cacheHitRatePercent: number;
  byDay: DailyLlmDayRow[];
  byProvider: ProviderUsageRow[];
  recentLogs: Array<{
    id: string;
    task: string;
    provider: string;
    cacheHit: boolean;
    latencyMs: number;
    success: boolean;
    usageDate: string;
    createdAt: string;
  }>;
  tableAvailable: boolean;
}

/**
 * Pure deterministic quota evaluator: counts only live external provider calls
 * (`cache_hit = false`), leaving cached DB/prompt hits unmetered.
 */
export function evaluateDailyQuota(params: {
  usedLiveCallsToday: number;
  dailyLimit?: number;
}): DailyQuotaCheck {
  const limit = params.dailyLimit ?? LLM_DAILY_USER_LIMIT;
  const usedToday = Math.max(0, params.usedLiveCallsToday);
  const remainingToday = Math.max(0, limit - usedToday);
  const allowed = usedToday < limit;

  return {
    allowed,
    usedToday,
    remainingToday,
    limit,
    message: allowed
      ? null
      : `Daily AI limit reached (${usedToday}/${limit} AI calls used today). Saved notes, flashcards, quizzes, PYQs, and deterministic scheduling stay unlocked — your quota resets tomorrow.`,
  };
}

export function summarizeDailyLlmUsage(
  logs: LlmUsageLogRow[],
  todayDate: string,
  dailyLimit = LLM_DAILY_USER_LIMIT
): Omit<LlmUsageAnalyticsSummary, "tableAvailable"> {
  const byDayMap = new Map<string, DailyLlmDayRow>();
  const byProviderMap = new Map<string, ProviderUsageRow>();

  let totalCacheHits = 0;
  let usedToday = 0;

  for (const log of logs) {
    if (log.cache_hit) {
      totalCacheHits += 1;
    } else if (log.usage_date === todayDate && log.success) {
      usedToday += 1;
    }

    const dayBucket = byDayMap.get(log.usage_date) ?? {
      date: log.usage_date,
      totalCalls: 0,
      liveCalls: 0,
      cacheHits: 0,
      failures: 0,
    };
    dayBucket.totalCalls += 1;
    if (log.cache_hit) dayBucket.cacheHits += 1;
    else if (log.success) dayBucket.liveCalls += 1;
    else dayBucket.failures += 1;
    byDayMap.set(log.usage_date, dayBucket);

    const provBucket = byProviderMap.get(log.provider) ?? {
      provider: log.provider,
      count: 0,
      cacheHits: 0,
      failures: 0,
    };
    provBucket.count += 1;
    if (log.cache_hit) provBucket.cacheHits += 1;
    if (!log.success) provBucket.failures += 1;
    byProviderMap.set(log.provider, provBucket);
  }

  const totalRequests = logs.length;
  const cacheHitRatePercent =
    totalRequests > 0 ? Math.round((totalCacheHits / totalRequests) * 100) : 0;

  return {
    dailyLimit,
    usedToday,
    remainingToday: Math.max(0, dailyLimit - usedToday),
    totalRequests,
    totalCacheHits,
    cacheHitRatePercent,
    byDay: Array.from(byDayMap.values()).sort((a, b) =>
      b.date.localeCompare(a.date)
    ),
    byProvider: Array.from(byProviderMap.values()).sort(
      (a, b) => b.count - a.count
    ),
    recentLogs: logs.slice(0, 12).map((l) => ({
      id: l.id,
      task: l.task,
      provider: l.provider,
      cacheHit: l.cache_hit,
      latencyMs: l.latency_ms,
      success: l.success,
      usageDate: l.usage_date,
      createdAt: l.created_at,
    })),
  };
}

/**
 * Checks per-user daily LLM quota in `public.llm_usage_logs` and returns `llmDeps`
 * configured with an `onUsage` logger for every provider/cache outcome.
 */
export async function checkAndPrepareUserLlmDeps(
  supabase: SupabaseClient<Database>,
  userId: string
): Promise<
  | {
      allowed: true;
      llmDeps: CallLLMDeps;
      errorResponse?: undefined;
      remainingToday: number;
    }
  | {
      allowed: false;
      llmDeps?: undefined;
      errorResponse: NextResponse;
      remainingToday: 0;
    }
> {
  const todayDate = formatUtcDateIso(new Date());

  const { count, error } = await supabase
    .from("llm_usage_logs")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("usage_date", todayDate)
    .eq("cache_hit", false)
    .eq("success", true);

  let usedToday = 0;
  if (error) {
    // Gracefully allow calls if migration 004_llm_rate_limit_and_usage.sql has not been applied yet.
    console.warn(`[llm] rate-limit lookup skipped: ${error.message}`);
  } else {
    usedToday = count ?? 0;
  }

  const decision = evaluateDailyQuota({ usedLiveCallsToday: usedToday });
  if (!decision.allowed) {
    return {
      allowed: false,
      remainingToday: 0,
      errorResponse: NextResponse.json(
        {
          error: decision.message,
          rateLimited: true,
          usedToday: decision.usedToday,
          dailyLimit: decision.limit,
        },
        { status: 429 }
      ),
    };
  }

  const onUsage = async (event: LlmUsageEvent) => {
    const { error: insertError } = await supabase
      .from("llm_usage_logs")
      .insert({
        user_id: userId,
        task: event.task,
        provider: event.provider,
        cache_hit: event.cacheHit,
        latency_ms: Math.max(0, Math.round(event.latencyMs)),
        success: event.success,
        usage_date: todayDate,
      });

    if (insertError) {
      console.warn(`[llm] usage log skipped: ${insertError.message}`);
    }
  };

  return {
    allowed: true,
    llmDeps: { onUsage },
    remainingToday: decision.remainingToday,
  };
}

export async function getUserLlmUsageSummary(
  supabase: SupabaseClient<Database>,
  userId: string
): Promise<LlmUsageAnalyticsSummary> {
  const todayDate = formatUtcDateIso(new Date());
  const { data, error } = await supabase
    .from("llm_usage_logs")
    .select("id, user_id, task, provider, cache_hit, latency_ms, success, usage_date, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) {
    return {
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
  }

  return {
    ...summarizeDailyLlmUsage(data ?? [], todayDate),
    tableAvailable: true,
  };
}
