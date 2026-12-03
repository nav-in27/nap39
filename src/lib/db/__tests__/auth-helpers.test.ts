import assert from "node:assert/strict";
import { test } from "node:test";
import {
  formatAuthActionError,
  isEmailAlreadyExistsError,
  isEmailNotConfirmedError,
  isEmailVerificationRequired,
  parseOtpType,
  sanitizeNextPath,
} from "../auth-helpers.ts";

test("isEmailVerificationRequired defaults to false and honors explicit opt-in", () => {
  assert.equal(isEmailVerificationRequired({}), false);
  assert.equal(
    isEmailVerificationRequired({ AUTH_REQUIRE_EMAIL_VERIFICATION: "false" }),
    false
  );
  assert.equal(
    isEmailVerificationRequired({ AUTH_REQUIRE_EMAIL_VERIFICATION: "true" }),
    true
  );
  assert.equal(
    isEmailVerificationRequired({
      NEXT_PUBLIC_AUTH_REQUIRE_EMAIL_VERIFICATION: "1",
    }),
    true
  );
});

test("sanitizeNextPath allows only safe relative in-app paths", () => {
  assert.equal(sanitizeNextPath(null), "/");
  assert.equal(sanitizeNextPath(""), "/");
  assert.equal(sanitizeNextPath("https://evil.example"), "/");
  assert.equal(sanitizeNextPath("//evil.example"), "/");
  assert.equal(sanitizeNextPath("/schedule?tab=matrix"), "/schedule?tab=matrix");
});

test("parseOtpType validates supported Supabase OTP link types", () => {
  assert.equal(parseOtpType("signup"), "signup");
  assert.equal(parseOtpType("email"), "email");
  assert.equal(parseOtpType("recovery"), "recovery");
  assert.equal(parseOtpType("magiclink"), "magiclink");
  assert.equal(parseOtpType("unknown_type"), null);
  assert.equal(parseOtpType(null), null);
});

test("error classifiers detect unconfirmed and duplicate-email errors", () => {
  assert.equal(
    isEmailNotConfirmedError({ code: "email_not_confirmed", message: "Email not confirmed" }),
    true
  );
  assert.equal(
    isEmailNotConfirmedError({ message: "Email not confirmed" }),
    true
  );
  assert.equal(
    isEmailNotConfirmedError({ code: "invalid_credentials", message: "Invalid login credentials" }),
    false
  );

  assert.equal(
    isEmailAlreadyExistsError({ code: "email_exists", message: "Already exists" }),
    true
  );
  assert.equal(
    isEmailAlreadyExistsError({
      message: "A user with this email address has already been registered",
    }),
    true
  );
  assert.equal(isEmailAlreadyExistsError(null), false);
});

test("formatAuthActionError explains Supabase email delivery and rate-limit failures", () => {
  assert.match(
    formatAuthActionError("email rate limit exceeded", "over_email_send_rate_limit"),
    /Custom SMTP/
  );
  assert.match(
    formatAuthActionError("Error sending confirmation email"),
    /Configure Custom SMTP/
  );
  assert.equal(
    formatAuthActionError("Invalid login credentials", "invalid_credentials"),
    "Invalid login credentials"
  );
});
