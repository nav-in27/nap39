import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database, Json } from "@/lib/db/types";
import type { LlmCacheStore } from "./types.ts";

const serviceRoleEnvSchema = z.object({
  url: z.url(),
  serviceRoleKey: z.string().min(1),
});

function createAdminClient(env: NodeJS.ProcessEnv): SupabaseClient<Database> | null {
  const parsed = serviceRoleEnvSchema.safeParse({
    url: env.NEXT_PUBLIC_SUPABASE_URL,
    serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY,
  });

  if (!parsed.success) {
    return null;
  }

  return createClient<Database>(parsed.data.url, parsed.data.serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

/**
 * Creates a server-only cache store backed by `public.llm_cache`.
 * Gracefully degrades to a no-op store when service-role Supabase config is absent.
 */
export function createSupabaseLlmCache(env: NodeJS.ProcessEnv): LlmCacheStore {
  const client = createAdminClient(env);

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
