import type { SupabaseClient, User } from "@supabase/supabase-js";
import { z } from "zod";
import { isSupabaseConfigured } from "./env";
import { createSupabaseServerClient } from "./supabase-server";
import type { Database, ProfileRow } from "./types";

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
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (selectError) {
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
    .select("*")
    .single();

  if (upsertError || !inserted) {
    throw new Error(
      `Failed to initialize profile: ${upsertError?.message ?? "Unknown error"}`
    );
  }

  return inserted;
}

/**
 * Resolves the authenticated Supabase user and profile for Server Components and Route Handlers.
 */
export async function getAuthenticatedProfile(): Promise<{
  user: User;
  profile: AuthenticatedProfile;
} | null> {
  if (!isSupabaseConfigured()) {
    return null;
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return null;
  }

  const row = await ensureUserProfile(supabase, user);

  return {
    user,
    profile: {
      id: row.id,
      email: user.email ?? null,
      name: row.name ?? deriveProfileName(user),
      xp: row.xp,
      streak: row.streak,
      lastActiveDate: row.last_active_date,
    },
  };
}
