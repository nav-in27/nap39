import type { SupabaseEnv } from "@supabase/server";
import {
  createAdminClient as createServerAdminClient,
  createContextClient as createServerContextClient,
  resolveEnv,
} from "@supabase/server/core";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "./types.ts";

const urlSchema = z.url();

function parseNamedKeys(raw: string | undefined): Record<string, string> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const keys: Record<string, string> = {};
    for (const [name, value] of Object.entries(parsed)) {
      if (typeof value === "string" && value.length > 0) {
        keys[name] = value;
      }
    }
    return keys;
  } catch {
    return {};
  }
}

function resolveKeyMap(
  env: NodeJS.ProcessEnv,
  pluralKey: string,
  singularKeys: readonly string[]
): Record<string, string> {
  const pluralValue = env[pluralKey]?.trim();
  if (pluralValue) {
    const parsed = parseNamedKeys(pluralValue);
    if (Object.keys(parsed).length > 0) {
      return parsed;
    }
  }

  for (const keyName of singularKeys) {
    const value = env[keyName]?.trim();
    if (value) {
      return { default: value };
    }
  }

  return {};
}

function resolveJwksOverride(env: NodeJS.ProcessEnv): SupabaseEnv["jwks"] | undefined {
  const rawJwksUrl = env.SUPABASE_JWKS_URL?.trim();
  if (!rawJwksUrl || !urlSchema.safeParse(rawJwksUrl).success) {
    return undefined;
  }

  try {
    const parsed = new URL(rawJwksUrl);
    if (
      parsed.protocol === "https:" ||
      (parsed.protocol === "http:" &&
        (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1"))
    ) {
      return parsed;
    }
  } catch {
    return undefined;
  }

  return undefined;
}

/**
 * Resolves `@supabase/server` environment config from either modern
 * `SUPABASE_*` vars or Next.js/legacy fallbacks (`NEXT_PUBLIC_*`, `SUPABASE_SERVICE_ROLE_KEY`).
 * When a custom `env` object is passed (e.g. `{}` in tests), reads exclusively from it.
 */
export function resolveSupabaseServerEnv(
  env: NodeJS.ProcessEnv = process.env
): Partial<SupabaseEnv> | null {
  const rawUrl = (env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL)?.trim();
  if (!rawUrl || !urlSchema.safeParse(rawUrl).success) {
    return null;
  }

  const overrides: Partial<SupabaseEnv> = {
    url: rawUrl,
    publishableKeys: resolveKeyMap(env, "SUPABASE_PUBLISHABLE_KEYS", [
      "SUPABASE_PUBLISHABLE_KEY",
      "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    ]),
    secretKeys: resolveKeyMap(env, "SUPABASE_SECRET_KEYS", [
      "SUPABASE_SECRET_KEY",
      "SUPABASE_SERVICE_ROLE_KEY",
    ]),
  };

  const jwksOverride = resolveJwksOverride(env);
  if (jwksOverride) {
    overrides.jwks = jwksOverride;
  }

  if (env === process.env) {
    const { data } = resolveEnv(overrides);
    return data ?? overrides;
  }

  return overrides;
}

/**
 * Creates a stateless server-only admin Supabase client via `@supabase/server/core`
 * (`SUPABASE_SECRET_KEY` / `SUPABASE_SECRET_KEYS` / legacy `SUPABASE_SERVICE_ROLE_KEY`).
 */
export function createSupabaseAdminClient(
  env: NodeJS.ProcessEnv = process.env
): SupabaseClient<Database> | null {
  const resolved = resolveSupabaseServerEnv(env);
  if (
    !resolved?.url ||
    !resolved.secretKeys ||
    Object.keys(resolved.secretKeys).length === 0
  ) {
    return null;
  }

  return createServerAdminClient<Database>({ env: resolved });
}

/**
 * Creates a stateless publishable Supabase client via `@supabase/server/core`
 * for server endpoints without user cookies (e.g., `/api/keepalive`).
 */
export function createSupabasePublicServerClient(
  env: NodeJS.ProcessEnv = process.env
): SupabaseClient<Database> | null {
  const resolved = resolveSupabaseServerEnv(env);
  if (
    !resolved?.url ||
    !resolved.publishableKeys ||
    Object.keys(resolved.publishableKeys).length === 0
  ) {
    return null;
  }

  return createServerContextClient<Database>({ env: resolved });
}
