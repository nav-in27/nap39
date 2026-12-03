import type { SupabaseClient, User } from "@supabase/supabase-js";
import type { Database } from "./types";

function isMetadataRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/**
 * Verifies the active Supabase user from signed JWT claims (cached JWKS in RAM, ~0.5ms)
 * rather than performing a remote `/auth/v1/user` HTTPS roundtrip on every request.
 * Falls back to `supabase.auth.getUser()` if a session token is missing/expired or
 * within 120s of expiry when `allowRefresh` is enabled.
 */
export async function getVerifiedServerUser(
  supabase: SupabaseClient<Database>,
  options: { allowRefresh?: boolean } = {}
): Promise<User | null> {
  try {
    const { data, error } = await supabase.auth.getClaims();

    if (!error && data?.claims?.sub) {
      const claims = data.claims;
      const exp = typeof claims.exp === "number" ? claims.exp : 0;
      const secondsRemaining = exp - Math.floor(Date.now() / 1000);

      if (!options.allowRefresh || secondsRemaining >= 120) {
        return {
          id: claims.sub,
          aud: typeof claims.aud === "string" ? claims.aud : "authenticated",
          role: typeof claims.role === "string" ? claims.role : "authenticated",
          email: typeof claims.email === "string" ? claims.email : undefined,
          phone: typeof claims.phone === "string" ? claims.phone : undefined,
          app_metadata: isMetadataRecord(claims.app_metadata)
            ? claims.app_metadata
            : {},
          user_metadata: isMetadataRecord(claims.user_metadata)
            ? claims.user_metadata
            : {},
          created_at:
            typeof claims.iat === "number"
              ? new Date(claims.iat * 1000).toISOString()
              : "",
        } as User;
      }
    }

    // No session cookie present: skip remote Auth call completely.
    if (!error && !data) {
      return null;
    }

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return null;
    }

    return user;
  } catch {
    return null;
  }
}
