import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseConfigured } from "@/lib/db/env";
import {
  ensureUserProfile,
  isMissingDatabaseSchemaError,
} from "@/lib/db/profile";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";

function sanitizeNextPath(rawNext: string | null): string {
  if (!rawNext || !rawNext.startsWith("/") || rawNext.startsWith("//")) {
    return "/";
  }
  return rawNext;
}

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const nextPath = sanitizeNextPath(searchParams.get("next"));

  if (!isSupabaseConfigured()) {
    return NextResponse.redirect(`${origin}/login?setup=missing`);
  }

  if (!code) {
    return NextResponse.redirect(`${origin}/login?error=missing_code`);
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);

  if (error || !data.user) {
    const message = encodeURIComponent(
      error?.message ?? "Could not complete authentication."
    );
    return NextResponse.redirect(`${origin}/login?error=${message}`);
  }

  try {
    await ensureUserProfile(supabase, data.user);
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
