import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { parseJsonBody } from "@/lib/db/api-auth";
import {
  ensureProfileIfSchemaReady,
  verifyAndConfirmPendingUser,
} from "@/lib/db/auth-admin";
import {
  formatAuthActionError,
  isEmailAlreadyExistsError,
  isEmailVerificationRequired,
  sanitizeNextPath,
} from "@/lib/db/auth-helpers";
import { isSupabaseConfigured } from "@/lib/db/env";
import { signupFormSchema } from "@/lib/db/schemas";
import { createSupabaseAdminClient } from "@/lib/db/supabase-admin";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";

const signupRequestSchema = signupFormSchema.extend({
  next: z.string().optional(),
});

export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase environment variables are not configured." },
      { status: 503 }
    );
  }

  const parsed = await parseJsonBody(request, signupRequestSchema);
  if (parsed.errorResponse) return parsed.errorResponse;

  const { name, password } = parsed.data;
  const normalizedEmail = parsed.data.email.trim().toLowerCase();
  const nextPath = sanitizeNextPath(parsed.data.next);
  const requireEmailVerification = isEmailVerificationRequired();
  const supabaseAdmin = !requireEmailVerification
    ? createSupabaseAdminClient()
    : null;

  // When email verification is NOT explicitly opted into via Custom SMTP, create the
  // user through the Admin API with `email_confirm: true` so Supabase's built-in
  // mailer limits / non-delivery never block new users from logging in.
  if (supabaseAdmin) {
    const { data: createdData, error: createError } =
      await supabaseAdmin.auth.admin.createUser({
        email: normalizedEmail,
        password,
        email_confirm: true,
        user_metadata: { full_name: name },
      });

    if (createError) {
      if (isEmailAlreadyExistsError(createError)) {
        const supabase = await createSupabaseServerClient();
        const recovered = await verifyAndConfirmPendingUser({
          supabase,
          supabaseAdmin,
          email: normalizedEmail,
          password,
          preferredName: name,
          allowSignInWhenAlreadyConfirmed: false,
        });

        if (recovered.status === "confirmed") {
          return NextResponse.json(
            {
              user: { id: recovered.user.id, email: recovered.user.email },
              requiresEmailConfirmation: false,
              signedIn: recovered.signedIn,
            },
            { status: 200 }
          );
        }

        return NextResponse.json(
          {
            error: "An account with this email already exists. Please log in instead.",
            code: "email_exists",
          },
          { status: 409 }
        );
      }

      const status =
        createError.status && createError.status >= 400
          ? createError.status
          : 400;
      return NextResponse.json(
        { error: formatAuthActionError(createError.message, createError.code) },
        { status }
      );
    }

    if (!createdData.user) {
      return NextResponse.json(
        { error: "Failed to create account." },
        { status: 500 }
      );
    }

    await ensureProfileIfSchemaReady(supabaseAdmin, createdData.user, name);

    const supabase = await createSupabaseServerClient();
    const { data: signInData, error: signInError } =
      await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });

    return NextResponse.json(
      {
        user: { id: createdData.user.id, email: createdData.user.email },
        requiresEmailConfirmation: false,
        signedIn: !signInError && Boolean(signInData.session),
      },
      { status: 201 }
    );
  }

  // Fallback path when AUTH_REQUIRE_EMAIL_VERIFICATION=true or admin key is absent.
  const supabase = await createSupabaseServerClient();
  const emailRedirectTo = `${request.nextUrl.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`;
  const { data, error } = await supabase.auth.signUp({
    email: normalizedEmail,
    password,
    options: {
      data: { full_name: name },
      emailRedirectTo,
    },
  });

  if (error) {
    const status = error.status && error.status >= 400 ? error.status : 400;
    return NextResponse.json(
      { error: formatAuthActionError(error.message, error.code) },
      { status }
    );
  }

  // Supabase returns an empty `identities` array when email enumeration protection
  // hides an already-confirmed account (and sends no verification email).
  if (
    data.user &&
    Array.isArray(data.user.identities) &&
    data.user.identities.length === 0
  ) {
    return NextResponse.json(
      {
        error: "An account with this email already exists. Please log in instead.",
        code: "email_exists",
      },
      { status: 409 }
    );
  }

  if (data.session && data.user) {
    await ensureProfileIfSchemaReady(supabase, data.user, name);
    return NextResponse.json(
      {
        user: { id: data.user.id, email: data.user.email },
        requiresEmailConfirmation: false,
        signedIn: true,
      },
      { status: 201 }
    );
  }

  return NextResponse.json(
    {
      user: data.user ? { id: data.user.id, email: data.user.email } : null,
      requiresEmailConfirmation: true,
      signedIn: false,
    },
    { status: 201 }
  );
}
