import { cache } from "react";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { connection } from "next/server";
import { z } from "zod";
import { getCachedUserProfileRow } from "./cached-reads";
import { isSupabaseConfigured } from "./env";
import { getVerifiedServerUser } from "./fast-auth";
import { createSupabaseServerClient } from "./supabase-server";
import type { Database, ProfileRow } from "./types";

const PROFILE_COLUMNS =
  "id, name, xp, streak, last_active_date, created_at" as const;

const userMetadataNameSchema = z.object({
  full_name: z.string().trim().min(1).optional(),
  name: z.string().trim().min(1).optional(),
});

export type AuthenticatedProfile = {
  id: string;
  email: string | null;
  name: string;
  xp: number;
  streak: number;
  lastActiveDate: string | null;
};

export class MissingDatabaseSchemaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MissingDatabaseSchemaError";
  }
}

export function isMissingDatabaseSchemaError(error: unknown): boolean {
  if (error instanceof MissingDatabaseSchemaError) {
    return true;
  }
  if (!error || typeof error !== "object") {
    return false;
  }

  const record = error as { code?: unknown; message?: unknown };
  const code = typeof record.code === "string" ? record.code : "";
  const message =
    typeof record.message === "string" ? record.message.toLowerCase() : "";

  return (
    code === "PGRST205" ||
    code === "PGRST204" ||
    code === "42P01" ||
    message.includes("schema cache") ||
    message.includes("does not exist")
  );
}

function deriveProfileName(user: User, preferredName?: string): string {
  if (preferredName && preferredName.trim().length > 0) {
    return preferredName.trim().slice(0, 80);
  }

  const parsedMeta = userMetadataNameSchema.safeParse(user.user_metadata);
  if (parsedMeta.success) {
    const candidate = parsedMeta.data.full_name ?? parsedMeta.data.name;
    if (candidate) return candidate.slice(0, 80);
  }

  if (user.email) {
    const localPart = user.email.split("@")[0]?.trim();
    if (localPart) return localPart.slice(0, 80);
  }

  return "Student";
}

/**
 * Ensures a row exists in `public.profiles` for the authenticated user on first login.
 */
export async function ensureUserProfile(
  supabase: SupabaseClient<Database>,
  user: User,
  preferredName?: string
): Promise<ProfileRow> {
  const { data: existing, error: selectError } = await supabase
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .eq("id", user.id)
    .maybeSingle();

  if (selectError) {
    if (isMissingDatabaseSchemaError(selectError)) {
      throw new MissingDatabaseSchemaError(
        `Supabase database tables are not initialized yet (${selectError.message}). Run the SQL migrations in supabase/migrations/.`
      );
    }
    throw new Error(`Failed to check profile: ${selectError.message}`);
  }

  if (existing) {
    return existing;
  }

  const fallbackName = deriveProfileName(user, preferredName);

  const { data: inserted, error: upsertError } = await supabase
    .from("profiles")
    .upsert(
      {
        id: user.id,
        name: fallbackName,
        xp: 0,
        streak: 0,
      },
      { onConflict: "id" }
    )
    .select(PROFILE_COLUMNS)
    .single();

  if (upsertError || !inserted) {
    if (isMissingDatabaseSchemaError(upsertError)) {
      throw new MissingDatabaseSchemaError(
        `Supabase database tables are not initialized yet (${upsertError?.message ?? "schema missing"}). Run the SQL migrations in supabase/migrations/.`
      );
    }
    throw new Error(
      `Failed to initialize profile: ${upsertError?.message ?? "Unknown error"}`
    );
  }

  return inserted;
}

const resolveRequestUser = cache(async (): Promise<User | null> => {
  if (!isSupabaseConfigured()) {
    return null;
  }

  try {
    const supabase = await createSupabaseServerClient();
    return await getVerifiedServerUser(supabase);
  } catch {
    return null;
  }
});

const resolveRequestProfile = cache(
  async (): Promise<{
    user: User;
    profile: AuthenticatedProfile;
    schemaMissing: boolean;
  } | null> => {
    const user = await resolveRequestUser();
    if (!user) {
      return null;
    }

    const cachedProfile = await getCachedUserProfileRow(user.id);
    if (cachedProfile) {
      return {
        user,
        schemaMissing: false,
        profile: {
          id: cachedProfile.id,
          email: user.email ?? null,
          name: cachedProfile.name ?? deriveProfileName(user),
          xp: cachedProfile.xp,
          streak: cachedProfile.streak,
          lastActiveDate: cachedProfile.last_active_date,
        },
      };
    }

    const supabase = await createSupabaseServerClient();

    try {
      const row = await ensureUserProfile(supabase, user);

      return {
        user,
        schemaMissing: false,
        profile: {
          id: row.id,
          email: user.email ?? null,
          name: row.name ?? deriveProfileName(user),
          xp: row.xp,
          streak: row.streak,
          lastActiveDate: row.last_active_date,
        },
      };
    } catch (profileError) {
      if (isMissingDatabaseSchemaError(profileError)) {
        return {
          user,
          schemaMissing: true,
          profile: {
            id: user.id,
            email: user.email ?? null,
            name: deriveProfileName(user),
            xp: 0,
            streak: 0,
            lastActiveDate: null,
          },
        };
      }

      throw profileError;
    }
  }
);

/**
 * Resolves the authenticated Supabase user and profile for Server Components.
 * Awaits `connection()` first so Cache Components prerendering defers auth/time checks to request time,
 * then shares a single per-request resolution via React `cache()`.
 */
export async function getAuthenticatedUser(): Promise<User | null> {
  await connection();
  return resolveRequestUser();
}

export async function getAuthenticatedProfile(): Promise<{
  user: User;
  profile: AuthenticatedProfile;
  schemaMissing: boolean;
} | null> {
  await connection();
  return resolveRequestProfile();
}
