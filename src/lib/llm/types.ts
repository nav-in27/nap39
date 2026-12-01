import type { z } from "zod";
import type { Json } from "@/lib/db/types";

export type LlmProviderName = "groq" | "gemini" | "openrouter";

export interface CallLLMParams<TSchema extends z.ZodType> {
  task: string;
  system: string;
  user: string;
  schema: TSchema;
  maxTokens?: number;
}

export interface LlmCacheStore {
  get: (key: string) => Promise<Json | null>;
  set: (key: string, response: Json) => Promise<void>;
}

export interface LlmUsageEvent {
  task: string;
  provider: LlmProviderName | "cache";
  cacheHit: boolean;
  latencyMs: number;
  success: boolean;
}

export interface CallLLMDeps {
  fetchImpl?: typeof fetch;
  cache?: LlmCacheStore;
  env?: NodeJS.ProcessEnv;
  sleep?: (ms: number) => Promise<void>;
  timeoutMs?: number;
  baseBackoffMs?: number;
  onUsage?: (event: LlmUsageEvent) => void | Promise<void>;
}

export interface ProviderAdapter {
  name: LlmProviderName;
  model: string;
  invoke: (args: {
    system: string;
    user: string;
    maxTokens: number;
    signal: AbortSignal;
    fetchImpl: typeof fetch;
  }) => Promise<string>;
}

export class LlmHttpError extends Error {
  readonly status: number;
  readonly retryable: boolean;

  constructor(status: number, message: string) {
    super(message);
    this.name = "LlmHttpError";
    this.status = status;
    this.retryable = status === 429 || status === 408 || status >= 500;
  }
}

export class LlmExhaustedError extends Error {
  readonly failures: string[];

  constructor(failures: string[]) {
    super(`All LLM providers failed: ${failures.join(" | ")}`);
    this.name = "LlmExhaustedError";
    this.failures = failures;
  }
}
