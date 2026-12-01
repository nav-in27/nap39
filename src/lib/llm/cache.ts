import type { Json } from "../db/types.ts";
import { createSupabaseAdminClient } from "../db/supabase-admin.ts";
import type { LlmCacheStore } from "./types.ts";

/**
 * Creates a server-only cache store backed by `public.llm_cache`.
 * Gracefully degrades to a no-op store when secret/service-role Supabase config is absent.
 */
export function createSupabaseLlmCache(env: NodeJS.ProcessEnv): LlmCacheStore {
  const client = createSupabaseAdminClient(env);

  if (!client) {
    return {
      async get() {
        return null;
      },
      async set() {
        // Supabase service role is not configured yet; skip persistence silently.
      },
    };
  }

  return {
    async get(key: string): Promise<Json | null> {
      try {
        const { data, error } = await client
          .from("llm_cache")
          .select("response")
          .eq("key", key)
          .maybeSingle();

        if (error) {
          console.warn(`[llm] cache read warning: ${error.message}`);
          return null;
        }

        return data?.response ?? null;
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Unknown cache error";
        console.warn(`[llm] cache read error: ${message}`);
        return null;
      }
    },

    async set(key: string, response: Json): Promise<void> {
      try {
        const { error } = await client
          .from("llm_cache")
          .upsert({ key, response }, { onConflict: "key" });

        if (error) {
          console.warn(`[llm] cache write warning: ${error.message}`);
        }
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Unknown cache error";
        console.warn(`[llm] cache write error: ${message}`);
      }
    },
  };
}
