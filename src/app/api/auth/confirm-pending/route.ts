import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/db/api-auth";
import { verifyAndConfirmPendingUser } from "@/lib/db/auth-admin";
import { isEmailVerificationRequired } from "@/lib/db/auth-helpers";
import { isSupabaseConfigured } from "@/lib/db/env";
import { loginFormSchema } from "@/lib/db/schemas";
import { createSupabaseAdminClient } from "@/lib/db/supabase-admin";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase environment variables are not configured." },
      { status: 503 }
    );
  }

  if (isEmailVerificationRequired()) {
    return NextResponse.json(
      {
        error:
          "Email confirmation is required. Please check your inbox or resend the verification email.",
      },
      { status: 403 }
    );
  }

  const parsed = await parseJsonBody(request, loginFormSchema);
  if (parsed.errorResponse) return parsed.errorResponse;

  const supabaseAdmin = createSupabaseAdminClient();
  if (!supabaseAdmin) {
    return NextResponse.json(
      {
        error:
          "Email confirmation is required in Supabase. Check your inbox or configure SUPABASE_SECRET_KEY / disable Confirm Email.",
      },
      { status: 503 }
    );
  }

  const supabase = await createSupabaseServerClient();
  const result = await verifyAndConfirmPendingUser({
    supabase,
    supabaseAdmin,
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (result.status === "invalid_credentials") {
    return NextResponse.json({ error: result.error }, { status: 401 });
  }

  if (result.status === "error") {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  return NextResponse.json({
    confirmed: true,
    signedIn: result.signedIn,
  });
}
