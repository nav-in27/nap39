import { createServerClient } from "@supabase/ssr";
import type { AuthModeWithKey, SupabaseContext } from "@supabase/server";
import {
  createAdminClient,
  createContextClient,
  verifyCredentials,
} from "@supabase/server/core";
import { cookies } from "next/headers";
import { resolveSupabaseServerEnv } from "./supabase-admin";
import type { Database } from "./types";

function getServerCookieEnv() {
  const serverEnv = resolveSupabaseServerEnv(process.env);
  const url = serverEnv?.url ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    serverEnv?.publishableKeys?.default ??
    (serverEnv?.publishableKeys
      ? Object.values(serverEnv.publishableKeys)[0]
      : undefined) ??
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key) {
    throw new Error(
      "Missing SUPABASE_URL/NEXT_PUBLIC_SUPABASE_URL or publishable key."
    );
  }

  return { url, key, serverEnv };
}

export async function createSupabaseServerClient() {
  const { url, key } = getServerCookieEnv();
  const cookieStore = await cookies();

  return createServerClient<Database>(url, key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Called inside a Server Component; middleware/proxy refreshes session cookies.
        }
      },
    },
  });
}

/**
 * Composes `@supabase/ssr` session cookies with `@supabase/server/core`
 * cryptographic JWKS verification and typed RLS + admin clients.
 */
export async function createVerifiedSupabaseContext(
  options: { auth?: AuthModeWithKey | AuthModeWithKey[] } = { auth: "user" }
): Promise<
  { data: SupabaseContext<Database>; error: null } | { data: null; error: Error }
> {
  const { serverEnv } = getServerCookieEnv();
  const ssrClient = await createSupabaseServerClient();
  const {
    data: { session },
  } = await ssrClient.auth.getSession();
  const token = session?.access_token ?? null;

  const { data: auth, error } = await verifyCredentials(
    { token, apikey: null },
    { auth: options.auth ?? "user", env: serverEnv ?? undefined }
  );

  if (error || !auth) {
    return {
      data: null,
      error: error ?? new Error("Credential verification failed."),
    };
  }

  const supabase = createContextClient<Database>({
    auth: { token: auth.token, keyName: auth.keyName },
    env: serverEnv ?? undefined,
  });
  const supabaseAdmin = createAdminClient<Database>({
    env: serverEnv ?? undefined,
  });

  return {
    data: {
      supabase,
      supabaseAdmin,
      userClaims: auth.userClaims,
      jwtClaims: auth.jwtClaims,
      authMode: auth.authMode,
      ...(auth.keyName ? { authKeyName: auth.keyName } : {}),
    },
    error: null,
  };
}
