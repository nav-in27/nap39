import type { z } from "zod";
import type { Json } from "@/lib/db/types";
import { createSupabaseLlmCache } from "./cache.ts";
import { computePromptHash, parseJsonPayload } from "./json-utils.ts";
import { buildConfiguredProviders } from "./providers.ts";
import {
  LlmExhaustedError,
  LlmHttpError,
  type CallLLMDeps,
  type CallLLMParams,
  type ProviderAdapter,
} from "./types.ts";

const DEFAULT_TIMEOUT_MS = 25_000;
const DEFAULT_MAX_TOKENS = 1024;
const MAX_RETRIES_PER_PROVIDER = 2;
const DEFAULT_BACKOFF_MS = 500;

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildJsonOnlySystemPrompt(system: string): string {
  return `${system.trim()}\n\nReturn ONLY valid JSON. Do not include markdown code fences, commentary, or extra prose.`;
}

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof Error && error.name === "AbortError") ||
    (error instanceof DOMException && error.name === "AbortError")
  );
}

function toSafeErrorReason(error: unknown): string {
  if (isAbortError(error)) {
    return "Request timed out";
  }
  if (error instanceof Error) {
    return error.message.slice(0, 200);
  }
  return "Unknown error";
}

async function callSingleProviderWithRetries<TSchema extends z.ZodType>(args: {
  provider: ProviderAdapter;
  system: string;
  user: string;
  schema: TSchema;
  maxTokens: number;
  fetchImpl: typeof fetch;
  sleep: (ms: number) => Promise<void>;
  timeoutMs: number;
  baseBackoffMs: number;
}): Promise<z.infer<TSchema>> {
  let retriesRemaining = MAX_RETRIES_PER_PROVIDER;
  let retryAttemptIndex = 0;
  let validationRetries = 0;
  let currentUserPrompt = args.user;

  while (true) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), args.timeoutMs);

    try {
      const rawText = await args.provider.invoke({
        system: args.system,
        user: currentUserPrompt,
        maxTokens: args.maxTokens,
        signal: controller.signal,
        fetchImpl: args.fetchImpl,
      });

      clearTimeout(timer);

      let parsedJson: unknown;
      try {
        parsedJson = parseJsonPayload(rawText);
      } catch (parseError) {
        const parseMsg =
          parseError instanceof Error
            ? parseError.message
            : "Malformed JSON output";

        if (validationRetries < MAX_RETRIES_PER_PROVIDER && retriesRemaining > 0) {
          validationRetries += 1;
          retriesRemaining -= 1;
          currentUserPrompt = `${args.user}\n\nPrevious output was invalid JSON (${parseMsg}). Respond ONLY with valid JSON.`;
          continue;
        }
        throw new Error(`Invalid JSON from ${args.provider.name}: ${parseMsg}`);
      }

      const validated = args.schema.safeParse(parsedJson);
      if (!validated.success) {
        const zodMsg = validated.error.issues
          .map((issue) => `${issue.path.join(".") || "root"}: ${issue.message}`)
          .join("; ");

        if (validationRetries < MAX_RETRIES_PER_PROVIDER && retriesRemaining > 0) {
          validationRetries += 1;
          retriesRemaining -= 1;
          currentUserPrompt = `${args.user}\n\nPrevious JSON failed schema validation (${zodMsg}). Fix these errors and return ONLY valid JSON.`;
          continue;
        }
        throw new Error(
          `Schema validation failed on ${args.provider.name}: ${zodMsg}`
        );
      }

      return validated.data;
    } catch (error) {
      clearTimeout(timer);

      if (error instanceof LlmHttpError) {
        if (error.retryable && retriesRemaining > 0) {
          const delay = args.baseBackoffMs * 2 ** retryAttemptIndex;
          retriesRemaining -= 1;
          retryAttemptIndex += 1;
          await args.sleep(delay);
          continue;
        }
        throw error;
      }

      const isTransientNetworkOrTimeout =
        isAbortError(error) || error instanceof TypeError;

      if (isTransientNetworkOrTimeout && retriesRemaining > 0) {
        const delay = args.baseBackoffMs * 2 ** retryAttemptIndex;
        retriesRemaining -= 1;
        retryAttemptIndex += 1;
        await args.sleep(delay);
        continue;
      }

      throw error;
    }
  }
}

/**
 * Calls configured LLM providers in fallback order (`LLM_PROVIDER_ORDER`),
 * returning `zod`-validated JSON cached in `llm_cache` by `sha256(task + system + user)`.
 */
export async function callLLM<TSchema extends z.ZodType>(
  params: CallLLMParams<TSchema>,
  deps: CallLLMDeps = {}
): Promise<z.infer<TSchema>> {
  const startedAt = Date.now();
  const env = deps.env ?? process.env;
  const fetchImpl = deps.fetchImpl ?? fetch;
  const sleep = deps.sleep ?? defaultSleep;
  const timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const baseBackoffMs = deps.baseBackoffMs ?? DEFAULT_BACKOFF_MS;
  const maxTokens = params.maxTokens ?? DEFAULT_MAX_TOKENS;
  const cache = deps.cache ?? createSupabaseLlmCache(env);

  const cacheKey = computePromptHash(params.task, params.system, params.user);
  const cachedRaw = await cache.get(cacheKey);

  if (cachedRaw !== null) {
    const validatedCache = params.schema.safeParse(cachedRaw);
    if (validatedCache.success) {
      const latencyMs = Date.now() - startedAt;
      console.info(
        `[llm] task="${params.task}" provider=cache cacheHit=true latencyMs=${latencyMs}`
      );
      if (deps.onUsage) {
        try {
          await deps.onUsage({
            task: params.task,
            provider: "cache",
            cacheHit: true,
            latencyMs,
            success: true,
          });
        } catch {
          // Telemetry must never interrupt cached response delivery.
        }
      }
      return validatedCache.data;
    }
  }

  const providers = buildConfiguredProviders(env);
  if (providers.length === 0) {
    throw new Error(
      "No configured LLM providers available. Check API keys and model env vars."
    );
  }

  const jsonSystem = buildJsonOnlySystemPrompt(params.system);
  const failures: string[] = [];

  for (const provider of providers) {
    const providerStart = Date.now();
    try {
      const result = await callSingleProviderWithRetries({
        provider,
        system: jsonSystem,
        user: params.user,
        schema: params.schema,
        maxTokens,
        fetchImpl,
        sleep,
        timeoutMs,
        baseBackoffMs,
      });

      await cache.set(cacheKey, result as Json);

      const latencyMs = Date.now() - providerStart;
      console.info(
        `[llm] task="${params.task}" provider=${provider.name} model=${provider.model} cacheHit=false latencyMs=${latencyMs}`
      );
      if (deps.onUsage) {
        try {
          await deps.onUsage({
            task: params.task,
            provider: provider.name,
            cacheHit: false,
            latencyMs,
            success: true,
          });
        } catch {
          // Ignore non-fatal usage logging errors.
        }
      }
      return result;
    } catch (error) {
      const reason = toSafeErrorReason(error);
      const latencyMs = Date.now() - providerStart;
      console.warn(
        `[llm] task="${params.task}" provider=${provider.name} failed latencyMs=${latencyMs} reason="${reason}"`
      );
      if (deps.onUsage) {
        try {
          await deps.onUsage({
            task: params.task,
            provider: provider.name,
            cacheHit: false,
            latencyMs,
            success: false,
          });
        } catch {
          // Ignore telemetry error on failure path.
        }
      }
      failures.push(`${provider.name}: ${reason}`);
    }
  }

  throw new LlmExhaustedError(failures);
}

export {
  computePromptHash,
  parseJsonPayload,
  stripMarkdownFences,
} from "./json-utils.ts";
export { buildConfiguredProviders, resolveProviderOrder } from "./providers.ts";
export type {
  CallLLMDeps,
  CallLLMParams,
  LlmCacheStore,
  LlmProviderName,
} from "./types.ts";
export { LlmExhaustedError, LlmHttpError } from "./types.ts";
