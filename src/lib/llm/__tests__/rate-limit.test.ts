import { describe, expect, it } from "vitest";
import type { LlmUsageLogRow } from "@/lib/db/types";
import {
  evaluateDailyQuota,
  LLM_DAILY_USER_LIMIT,
  summarizeDailyLlmUsage,
} from "@/lib/llm/rate-limit";

describe("per-user daily LLM rate limit", () => {
  it("allows calls below daily limit and blocks at >= 30 with friendly guidance", () => {
    const ok = evaluateDailyQuota({ usedLiveCallsToday: 29 });
    expect(ok.allowed).toBe(true);
    expect(ok.remainingToday).toBe(1);
    expect(ok.message).toBeNull();

    const blocked = evaluateDailyQuota({ usedLiveCallsToday: LLM_DAILY_USER_LIMIT });
    expect(blocked.allowed).toBe(false);
    expect(blocked.remainingToday).toBe(0);
    expect(blocked.message).toContain("30/30");
  });

  it("summarizes daily LLM usage excluding cache hits from usedToday quota", () => {
    const logs: LlmUsageLogRow[] = [
      {
        id: "1",
        user_id: "u1",
        task: "topic_quiz",
        provider: "groq",
        cache_hit: false,
        latency_ms: 420,
        success: true,
        usage_date: "2026-05-10",
        created_at: "2026-05-10T10:00:00Z",
      },
      {
        id: "2",
        user_id: "u1",
        task: "topic_notes_flashcards",
        provider: "cache",
        cache_hit: true,
        latency_ms: 2,
        success: true,
        usage_date: "2026-05-10",
        created_at: "2026-05-10T09:50:00Z",
      },
      {
        id: "3",
        user_id: "u1",
        task: "pyq_classify_batch",
        provider: "gemini",
        cache_hit: false,
        latency_ms: 850,
        success: false,
        usage_date: "2026-05-10",
        created_at: "2026-05-10T09:40:00Z",
      },
      {
        id: "4",
        user_id: "u1",
        task: "syllabus_extract_chunk",
        provider: "groq",
        cache_hit: false,
        latency_ms: 510,
        success: true,
        usage_date: "2026-05-09",
        created_at: "2026-05-09T12:00:00Z",
      },
    ];

    const summary = summarizeDailyLlmUsage(logs, "2026-05-10");
    // Only 1 live successful call on 2026-05-10 (cache hit & failure don't consume daily limit)
    expect(summary.usedToday).toBe(1);
    expect(summary.remainingToday).toBe(29);
    expect(summary.totalRequests).toBe(4);
    expect(summary.totalCacheHits).toBe(1);
    expect(summary.cacheHitRatePercent).toBe(25);
    expect(summary.byDay).toHaveLength(2);
    expect(summary.byDay[0]).toEqual({
      date: "2026-05-10",
      totalCalls: 3,
      liveCalls: 1,
      cacheHits: 1,
      failures: 1,
    });
    expect(summary.byProvider[0].provider).toBe("groq");
  });
});
