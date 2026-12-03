import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { isEmailNotConfirmedError } from "./auth-helpers";
import { ensureUserProfile, isMissingDatabaseSchemaError } from "./profile";
import { resolveSupabaseServerEnv } from "./supabase-admin";
import type { Database } from "./types";

const MAX_ADMIN_LIST_PAGES = 20;
const ADMIN_PAGE_SIZE = 1000;

export type PendingConfirmResult =
  | { status: "signed_in"; user: User; signedIn: true }
  | { status: "already_confirmed"; user: User; signedIn: false }
  | { status: "confirmed"; user: User; signedIn: boolean }
  | { status: "invalid_credentials"; error: string }
  | { status: "error"; error: string };

function createStatelessAuthClient(): SupabaseClient<Database> | null {
  const resolved = resolveSupabaseServerEnv(process.env);
  const url = resolved?.url;
  const key = resolved?.publishableKeys
    ? (resolved.publishableKeys.default ?? Object.values(resolved.publishableKeys)[0])
    : undefined;
  if (!url || !key) return null;

  return createClient<Database>(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

/**
 * Safely ensures a `public.profiles` row exists without failing auth if migrations are pending.
 */
export async function ensureProfileIfSchemaReady(
  supabase: SupabaseClient<Database>,
  user: User,
  preferredName?: string
): Promise<boolean> {
  try {
    await ensureUserProfile(supabase, user, preferredName);
    return true;
  } catch (error) {
    if (isMissingDatabaseSchemaError(error)) {
      return false;
    }
    // Never block authentication over a non-blocking profile init glitch; AppShell retries on load.
    return false;
  }
}

/**
 * Locates a Supabase Auth user by normalized email using paginated Admin API listing.
 */
export async function findAuthUserByEmail(
  supabaseAdmin: SupabaseClient<Database>,
  email: string
): Promise<User | null> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;

  for (let page = 1; page <= MAX_ADMIN_LIST_PAGES; page++) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({
      page,
      perPage: ADMIN_PAGE_SIZE,
    });

    if (error || !data?.users) {
      return null;
    }

    const match = data.users.find(
      (candidate) => candidate.email?.toLowerCase() === normalized
    );
    if (match) {
      return match;
    }

    if (data.users.length < ADMIN_PAGE_SIZE) {
      break;
    }
  }

  return null;
}

/**
 * Verifies the user's password via Supabase first; only when Supabase rejects solely
 * with `email_not_confirmed` (meaning credentials already matched) does it confirm
 * the pending account via the Admin API and complete sign-in.
 */
export async function verifyAndConfirmPendingUser(params: {
  supabase: SupabaseClient<Database>;
  supabaseAdmin: SupabaseClient<Database>;
  email: string;
  password: string;
  preferredName?: string;
  allowSignInWhenAlreadyConfirmed?: boolean;
}): Promise<PendingConfirmResult> {
  const {
    supabase,
    supabaseAdmin,
    password,
    preferredName,
    allowSignInWhenAlreadyConfirmed = true,
  } = params;
  const normalizedEmail = params.email.trim().toLowerCase();

  // Probe password without mutating response cookies first so 409/error responses stay stateless.
  const probeClient = createStatelessAuthClient() ?? supabase;
  const { data: initialData, error: initialError } =
    await probeClient.auth.signInWithPassword({
      email: normalizedEmail,
      password,
    });

  if (!initialError && initialData.session && initialData.user) {
    if (!allowSignInWhenAlreadyConfirmed) {
      return { status: "already_confirmed", user: initialData.user, signedIn: false };
    }
    await ensureProfileIfSchemaReady(supabaseAdmin, initialData.user, preferredName);
    const { error: sessionErr } = await supabase.auth.signInWithPassword({
      email: normalizedEmail,
      password,
    });
    if (sessionErr) {
      return { status: "error", error: sessionErr.message };
    }
    return { status: "signed_in", user: initialData.user, signedIn: true };
  }

  if (!isEmailNotConfirmedError(initialError)) {
    return {
      status: "invalid_credentials",
      error: initialError?.message ?? "Invalid login credentials.",
    };
  }

  const pendingUser = await findAuthUserByEmail(supabaseAdmin, normalizedEmail);
  if (!pendingUser) {
    return { status: "error", error: "Account could not be located." };
  }

  let confirmedUser = pendingUser;
  if (!pendingUser.email_confirmed_at) {
    const metadataUpdate = preferredName
      ? {
          user_metadata: {
            ...(pendingUser.user_metadata ?? {}),
            full_name: preferredName,
          },
        }
      : {};

    const { data: updated, error: updateError } =
      await supabaseAdmin.auth.admin.updateUserById(pendingUser.id, {
        email_confirm: true,
        ...metadataUpdate,
      });

    if (updateError || !updated.user) {
      return {
        status: "error",
        error: updateError?.message ?? "Could not confirm account.",
      };
    }
    confirmedUser = updated.user;
  }

  await ensureProfileIfSchemaReady(supabaseAdmin, confirmedUser, preferredName);

  const { data: retryData, error: retryError } =
    await supabase.auth.signInWithPassword({
      email: normalizedEmail,
      password,
    });

  return {
    status: "confirmed",
    user: retryData.user ?? confirmedUser,
    signedIn: !retryError && Boolean(retryData.session),
  };
}
