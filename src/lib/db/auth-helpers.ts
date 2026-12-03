export const SUPPORTED_OTP_TYPES = [
  "signup",
  "email",
  "recovery",
  "invite",
  "magiclink",
  "email_change",
] as const;

export type SupportedOtpType = (typeof SUPPORTED_OTP_TYPES)[number];

export interface AuthErrorLike {
  code?: string | null;
  message?: string | null;
}

/**
 * Only enforce mandatory email confirmation links before login when explicitly
 * opted in via `AUTH_REQUIRE_EMAIL_VERIFICATION=true` (for projects with Custom SMTP).
 */
export function isEmailVerificationRequired(
  env: Record<string, string | undefined> = process.env
): boolean {
  const flag = (
    env.AUTH_REQUIRE_EMAIL_VERIFICATION ??
    env.NEXT_PUBLIC_AUTH_REQUIRE_EMAIL_VERIFICATION ??
    ""
  )
    .trim()
    .toLowerCase();
  return flag === "true" || flag === "1" || flag === "yes";
}

/**
 * Restricts post-auth redirects to safe in-app relative paths.
 */
export function sanitizeNextPath(rawNext: string | null | undefined): string {
  if (!rawNext || !rawNext.startsWith("/") || rawNext.startsWith("//")) {
    return "/";
  }
  return rawNext;
}

/**
 * Validates Supabase OTP callback types used in email confirmation / recovery links.
 */
export function parseOtpType(
  rawType: string | null | undefined
): SupportedOtpType | null {
  if (!rawType) return null;
  return (SUPPORTED_OTP_TYPES as readonly string[]).includes(rawType)
    ? (rawType as SupportedOtpType)
    : null;
}

/**
 * Detects Supabase errors caused by trying to sign in before email confirmation.
 */
export function isEmailNotConfirmedError(
  error: AuthErrorLike | null | undefined
): boolean {
  if (!error) return false;
  if (error.code === "email_not_confirmed") return true;
  const msg = typeof error.message === "string" ? error.message : "";
  return /email not confirmed/i.test(msg);
}

/**
 * Detects Supabase Auth errors indicating an email is already registered.
 */
export function isEmailAlreadyExistsError(
  error: AuthErrorLike | null | undefined
): boolean {
  if (!error) return false;
  if (error.code === "email_exists" || error.code === "user_already_exists") {
    return true;
  }
  const msg = typeof error.message === "string" ? error.message : "";
  return /already (been )?registered|already exists/i.test(msg);
}

/**
 * Maps opaque Supabase Auth mailer/rate-limit errors into actionable user messages.
 */
export function formatAuthActionError(
  message: string,
  code?: string | null
): string {
  const normalizedCode = (code ?? "").toLowerCase();
  if (
    normalizedCode === "over_email_send_rate_limit" ||
    /email rate limit exceeded|over_email_send_rate_limit/i.test(message)
  ) {
    return "Too many email requests were sent recently. Wait a few minutes or configure Custom SMTP in Supabase Authentication settings.";
  }

  if (
    /error sending (confirmation|recovery|magic link) email/i.test(message) ||
    normalizedCode === "unexpected_failure"
  ) {
    return "Supabase could not send the email. Configure Custom SMTP in Supabase Authentication settings or disable email verification.";
  }

  return message;
}
