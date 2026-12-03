import { NextResponse, type NextRequest } from "next/server";
import {
  formatAuthActionError,
  parseOtpType,
  sanitizeNextPath,
} from "@/lib/db/auth-helpers";
import { isSupabaseConfigured } from "@/lib/db/env";
import {
  ensureUserProfile,
  isMissingDatabaseSchemaError,
} from "@/lib/db/profile";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const otpType = parseOtpType(searchParams.get("type"));
  const errorParam = searchParams.get("error");
  const errorDescription = searchParams.get("error_description");
  const nextPath = sanitizeNextPath(searchParams.get("next"));

  if (!isSupabaseConfigured()) {
    return NextResponse.redirect(`${origin}/login?setup=missing`);
  }

  if (errorParam || errorDescription) {
    const rawMsg =
      errorDescription ?? errorParam ?? "Could not complete authentication.";
    const message = encodeURIComponent(
      formatAuthActionError(rawMsg, errorParam)
    );
    return NextResponse.redirect(`${origin}/login?error=${message}`);
  }

  const supabase = await createSupabaseServerClient();

  let user = null;
  let authErrorMessage: string | null = null;

  if (tokenHash && otpType) {
    const { data, error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: otpType,
    });
    if (error || !data.user) {
      authErrorMessage =
        error?.message ?? "Verification link is invalid or has expired.";
    } else {
      user = data.user;
    }
  } else if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error || !data.user) {
      authErrorMessage =
        error?.message ?? "Could not complete authentication.";
    } else {
      user = data.user;
    }
  } else {
    return NextResponse.redirect(`${origin}/login?error=missing_code`);
  }

  if (!user || authErrorMessage) {
    const message = encodeURIComponent(
      formatAuthActionError(
        authErrorMessage ?? "Could not complete authentication."
      )
    );
    return NextResponse.redirect(`${origin}/login?error=${message}`);
  }

  try {
    await ensureUserProfile(supabase, user);
  } catch (profileError) {
    if (!isMissingDatabaseSchemaError(profileError)) {
      const message = encodeURIComponent(
        profileError instanceof Error
          ? profileError.message
          : "Failed to initialize user profile."
      );
      return NextResponse.redirect(`${origin}/login?error=${message}`);
    }
  }

  return NextResponse.redirect(`${origin}${nextPath}`);
}
