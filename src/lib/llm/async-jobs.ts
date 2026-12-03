import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseAdminClient } from "@/lib/db/supabase-admin";
import type { Database, Json } from "@/lib/db/types";
import { createSupabaseLlmCache } from "./cache";

export type AsyncLlmJobKind =
  | "topic_flashcards"
  | "topic_quiz"
  | "syllabus_extract"
  | "pyq_classify";

export type AsyncLlmJobStatus = "queued" | "running" | "completed" | "failed";

export interface AsyncLlmJobRecord {
  jobId: string;
  userId: string;
  kind: AsyncLlmJobKind;
  status: AsyncLlmJobStatus;
  step: string;
  percent: number;
  createdAt: string;
  updatedAt: string;
  result?: Json | null;
  error?: string | null;
  retryable?: boolean;
}

const MAX_MEMORY_JOBS = 250;

const globalStore = globalThis as typeof globalThis & {
  __nap39AsyncJobs?: Map<string, AsyncLlmJobRecord>;
};

function getJobMemoryStore(): Map<string, AsyncLlmJobRecord> {
  if (!globalStore.__nap39AsyncJobs) {
    globalStore.__nap39AsyncJobs = new Map<string, AsyncLlmJobRecord>();
  }
  return globalStore.__nap39AsyncJobs;
}

function buildJobCacheKey(userId: string, jobId: string): string {
  return `job:${userId}:${jobId}`;
}

function setInMemoryJob(record: AsyncLlmJobRecord): void {
  const store = getJobMemoryStore();
  const key = buildJobCacheKey(record.userId, record.jobId);
  if (store.has(key)) {
    store.delete(key);
  }
  store.set(key, record);
  while (store.size > MAX_MEMORY_JOBS) {
    const oldestKey = store.keys().next().value;
    if (!oldestKey) break;
    store.delete(oldestKey);
  }
}

export async function createAsyncLlmJob(params: {
  userId: string;
  kind: AsyncLlmJobKind;
  step: string;
  percent?: number;
}): Promise<AsyncLlmJobRecord> {
  const now = new Date().toISOString();
  const record: AsyncLlmJobRecord = {
    jobId: randomUUID(),
    userId: params.userId,
    kind: params.kind,
    status: "queued",
    step: params.step,
    percent: Math.max(0, Math.min(100, Math.round(params.percent ?? 15))),
    createdAt: now,
    updatedAt: now,
    result: null,
    error: null,
    retryable: false,
  };

  setInMemoryJob(record);
  const cache = createSupabaseLlmCache(process.env);
  await cache.set(
    buildJobCacheKey(record.userId, record.jobId),
    record as unknown as Json
  );
  return record;
}

export async function updateAsyncLlmJob(
  current: AsyncLlmJobRecord,
  patch: Partial<
    Pick<
      AsyncLlmJobRecord,
      "status" | "step" | "percent" | "result" | "error" | "retryable"
    >
  >
): Promise<AsyncLlmJobRecord> {
  const next: AsyncLlmJobRecord = {
    ...current,
    ...patch,
    percent:
      patch.percent !== undefined
        ? Math.max(0, Math.min(100, Math.round(patch.percent)))
        : current.percent,
    updatedAt: new Date().toISOString(),
  };

  setInMemoryJob(next);
  const cache = createSupabaseLlmCache(process.env);
  await cache.set(
    buildJobCacheKey(next.userId, next.jobId),
    next as unknown as Json
  );
  return next;
}

export async function getAsyncLlmJob(
  userId: string,
  jobId: string
): Promise<AsyncLlmJobRecord | null> {
  const key = buildJobCacheKey(userId, jobId);
  const mem = getJobMemoryStore().get(key);
  if (mem && mem.userId === userId) {
    return mem;
  }

  const cache = createSupabaseLlmCache(process.env);
  const raw = await cache.get(key);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }

  const parsed = raw as unknown as AsyncLlmJobRecord;
  if (parsed.userId !== userId || parsed.jobId !== jobId) {
    return null;
  }

  setInMemoryJob(parsed);
  return parsed;
}

export function getBackgroundSupabaseClient(
  fallback: SupabaseClient<Database>
): SupabaseClient<Database> {
  return createSupabaseAdminClient() ?? fallback;
}
