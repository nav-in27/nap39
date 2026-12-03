"use client";

import { useState, useSyncExternalStore, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Mail,
  User,
} from "lucide-react";
import { cn } from "cn";
import { useToast } from "@/components/shared/toast-provider";
import {
  formatAuthActionError,
  isEmailNotConfirmedError,
  sanitizeNextPath,
} from "@/lib/db/auth-helpers";
import {
  validateLoginFormClient,
  validateResetEmailClient,
  validateSignupFormClient,
} from "@/lib/db/client-validators";
import { isSupabaseConfigured } from "@/lib/db/env";
import {
  AppleMonochromeGlyph,
  CompassRoseDivider,
  GoogleMonochromeGlyph,
  MicrosoftMonochromeGlyph,
  MountainMottoArtwork,
  VintageButterfly,
  VintageLockIcon,
  VintagePostageStamp,
} from "./vintage-ornaments";

interface AuthFormProps {
  mode: "login" | "signup";
  brandName: string;
  brandSubtitle: string;
}

type OAuthProvider = "google" | "apple" | "azure";

const REMEMBER_EMAIL_STORAGE_KEY = "nap39_remembered_email";

const OAUTH_LABELS: Record<OAuthProvider, string> = {
  google: "Google",
  apple: "Apple",
  azure: "Microsoft",
};

function subscribeClientState(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener("popstate", callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener("popstate", callback);
  };
}

function getRememberedEmailSnapshot(): string {
  try {
    return window.localStorage.getItem(REMEMBER_EMAIL_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

function getLocationSearchSnapshot(): string {
  try {
    return window.location.search ?? "";
  } catch {
    return "";
  }
}

function getEmptyServerSnapshot(): string {
  return "";
}

function safeDecodeQueryParam(value: string | null): string | null {
  if (!value) return null;
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function getSafeNextFromBrowser(): string {
  if (typeof window === "undefined") return "/";
  const params = new URLSearchParams(window.location.search);
  return sanitizeNextPath(params.get("next"));
}

function formatCallbackUrlError(rawError: string | null): string | null {
  if (!rawError) return null;
  if (rawError === "missing_code") {
    return "The verification link is missing or incomplete. Try logging in or requesting a new confirmation email.";
  }
  return formatAuthActionError(rawError);
}

function AuthUrlNotices({
  supabaseReady,
  locationSearch,
}: {
  supabaseReady: boolean;
  locationSearch: string;
}) {
  const searchParams = new URLSearchParams(locationSearch);
  const setupMissing = searchParams.get("setup") === "missing";
  const urlError = formatCallbackUrlError(
    safeDecodeQueryParam(searchParams.get("error"))
  );

  return (
    <>
      {(!supabaseReady || setupMissing) && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-[4px] border border-[#7b4d1d]/45 bg-[#d5a95d]/25 px-3 py-2 text-[11.5px] leading-snug text-[#3a240e]"
        >
          <AlertCircle className="mt-0.5 size-3.5 shrink-0 text-[#6e3e12]" />
          <div>
            <p className="font-semibold">Supabase config needed</p>
            <p className="mt-0.5 opacity-90">
              Add <code className="font-mono text-[10.5px]">NEXT_PUBLIC_SUPABASE_URL</code>{" "}
              and{" "}
              <code className="font-mono text-[10.5px]">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>{" "}
              to <code className="font-mono text-[10.5px]">.env.local</code>.
            </p>
          </div>
        </div>
      )}

      {urlError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-[4px] border border-[#7c2520]/45 bg-[#b23a33]/15 px-3 py-2 text-[11.5px] leading-snug text-[#5f1814]"
        >
          <AlertCircle className="mt-0.5 size-3.5 shrink-0 text-[#7c2520]" />
          <span>{urlError}</span>
        </div>
      )}
    </>
  );
}

export function AuthForm({ mode, brandName, brandSubtitle }: AuthFormProps) {
  const router = useRouter();
  const { showToast } = useToast();

  const supabaseReady = isSupabaseConfigured();
  const isSignup = mode === "signup";
  const rememberedEmail = useSyncExternalStore(
    subscribeClientState,
    getRememberedEmailSnapshot,
    getEmptyServerSnapshot
  );
  const locationSearch = useSyncExternalStore(
    subscribeClientState,
    getLocationSearchSnapshot,
    getEmptyServerSnapshot
  );

  const [name, setName] = useState("");
  const [emailOverride, setEmailOverride] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberOverride, setRememberOverride] = useState<boolean | null>(null);
  const [resetMode, setResetMode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [oauthProvider, setOauthProvider] = useState<OAuthProvider | null>(
    null
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmationSentTo, setConfirmationSentTo] = useState<string | null>(
    null
  );
  const [pendingConfirmationEmail, setPendingConfirmationEmail] = useState<
    string | null
  >(null);
  const [resendingConfirmation, setResendingConfirmation] = useState(false);
  const [resetSentTo, setResetSentTo] = useState<string | null>(null);

  const email = emailOverride ?? (isSignup ? "" : rememberedEmail);
  const rememberMe = rememberOverride ?? Boolean(rememberedEmail);
  const isBusy = submitting || oauthProvider !== null;

  function persistRememberedEmail(value: string) {
    try {
      if (rememberMe) {
        window.localStorage.setItem(REMEMBER_EMAIL_STORAGE_KEY, value);
      } else {
        window.localStorage.removeItem(REMEMBER_EMAIL_STORAGE_KEY);
      }
      window.dispatchEvent(new Event("storage"));
    } catch {
      // Ignore storage access failures in restricted browsing modes.
    }
  }

  async function ensureProfile(preferredName?: string) {
    const res = await fetch("/api/profile/ensure", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: preferredName }),
    });
    if (!res.ok) {
      const payload = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      throw new Error(payload?.error ?? "Could not initialize user profile.");
    }
  }

  function showConfigMissingError() {
    const msg =
      "Supabase URL and Anon Key are not configured in .env.local yet.";
    setErrorMessage(msg);
    showToast({
      variant: "error",
      title: "Supabase Not Configured",
      description: msg,
    });
  }

  async function handlePasswordResetSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setResetSentTo(null);

    if (!supabaseReady) {
      showConfigMissingError();
      return;
    }

    const parsed = validateResetEmailClient(email);
    if (!parsed.success) {
      const msg = parsed.errorMessage;
      setErrorMessage(msg);
      showToast({
        variant: "error",
        title: "Validation Error",
        description: msg,
      });
      return;
    }

    setSubmitting(true);
    try {
      const { createSupabaseBrowserClient } = await import(
        "@/lib/db/supabase-browser"
      );
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.resetPasswordForEmail(parsed.data, {
        redirectTo: `${window.location.origin}/auth/callback?next=/`,
      });

      if (error) {
        const msg = formatAuthActionError(error.message, error.code);
        setErrorMessage(msg);
        showToast({
          variant: "error",
          title: "Reset Failed",
          description: msg,
        });
        return;
      }

      setResetSentTo(parsed.data);
      showToast({
        variant: "success",
        title: "Reset link sent",
        description: `Check ${parsed.data} for password reset instructions.`,
      });
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message
          : "Failed to send password reset email.";
      setErrorMessage(msg);
      showToast({
        variant: "error",
        title: "Reset Error",
        description: msg,
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResendConfirmation(targetEmail: string) {
    if (!supabaseReady || resendingConfirmation) return;
    setResendingConfirmation(true);
    setErrorMessage(null);

    try {
      const nextPath = getSafeNextFromBrowser();
      const { createSupabaseBrowserClient } = await import(
        "@/lib/db/supabase-browser"
      );
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: targetEmail.trim().toLowerCase(),
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`,
        },
      });

      if (error) {
        const msg = formatAuthActionError(error.message, error.code);
        setErrorMessage(msg);
        showToast({
          variant: "error",
          title: "Could Not Resend Email",
          description: msg,
        });
        return;
      }

      setConfirmationSentTo(targetEmail);
      showToast({
        variant: "success",
        title: "Verification email resent",
        description: `Check ${targetEmail} for your confirmation link.`,
      });
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message
          : "Failed to resend verification email.";
      setErrorMessage(msg);
    } finally {
      setResendingConfirmation(false);
    }
  }

  async function completeSignedInNavigation(params: {
    nextPath: string;
    title: string;
    description: string;
    rememberEmail?: string;
    preferredName?: string;
    skipProfileEnsure?: boolean;
  }) {
    if (params.rememberEmail) {
      persistRememberedEmail(params.rememberEmail);
    }
    if (!params.skipProfileEnsure) {
      await ensureProfile(params.preferredName);
    }
    showToast({
      variant: "success",
      title: params.title,
      description: params.description,
    });
    router.push(params.nextPath);
    router.refresh();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    if (resetMode && !isSignup) {
      await handlePasswordResetSubmit(event);
      return;
    }

    event.preventDefault();
    setErrorMessage(null);
    setConfirmationSentTo(null);
    setPendingConfirmationEmail(null);

    if (!supabaseReady) {
      showConfigMissingError();
      return;
    }

    const nextPath = getSafeNextFromBrowser();

    if (isSignup) {
      const parsed = validateSignupFormClient({ name, email, password });
      if (!parsed.success) {
        const msg = parsed.errorMessage;
        setErrorMessage(msg);
        showToast({
          variant: "error",
          title: "Validation Error",
          description: msg,
        });
        return;
      }

      const normalizedEmail = parsed.data.email.trim().toLowerCase();
      setSubmitting(true);
      try {
        const res = await fetch("/api/auth/signup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: parsed.data.name,
            email: normalizedEmail,
            password: parsed.data.password,
            next: nextPath,
          }),
        });

        const payload = (await res.json().catch(() => null)) as {
          error?: string;
          requiresEmailConfirmation?: boolean;
          signedIn?: boolean;
        } | null;

        if (!res.ok) {
          const msg = payload?.error ?? "Failed to sign up.";
          setErrorMessage(msg);
          showToast({
            variant: "error",
            title: "Sign Up Failed",
            description: msg,
          });
          return;
        }

        if (payload?.requiresEmailConfirmation) {
          setConfirmationSentTo(normalizedEmail);
          setPendingConfirmationEmail(normalizedEmail);
          showToast({
            variant: "success",
            title: "Verification email sent",
            description: `Check ${normalizedEmail} to confirm your account.`,
          });
          return;
        }

        if (!payload?.signedIn) {
          const { createSupabaseBrowserClient } = await import(
            "@/lib/db/supabase-browser"
          );
          const supabase = createSupabaseBrowserClient();
          const { error: signInError } = await supabase.auth.signInWithPassword(
            {
              email: normalizedEmail,
              password: parsed.data.password,
            }
          );
          if (signInError) {
            const msg = formatAuthActionError(
              signInError.message,
              signInError.code
            );
            setErrorMessage(msg);
            showToast({
              variant: "error",
              title: "Sign In Failed",
              description: msg,
            });
            return;
          }
        }

        await completeSignedInNavigation({
          nextPath,
          title: "Account created",
          description: `Welcome to ${brandName}!`,
          preferredName: parsed.data.name,
          skipProfileEnsure: Boolean(payload?.signedIn),
        });
      } catch (error) {
        const msg =
          error instanceof Error ? error.message : "Failed to sign up.";
        setErrorMessage(msg);
        showToast({
          variant: "error",
          title: "Sign Up Error",
          description: msg,
        });
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const parsed = validateLoginFormClient({ email, password });
    if (!parsed.success) {
      const msg = parsed.errorMessage;
      setErrorMessage(msg);
      showToast({
        variant: "error",
        title: "Validation Error",
        description: msg,
      });
      return;
    }

    const normalizedEmail = parsed.data.email.trim().toLowerCase();
    setSubmitting(true);
    try {
      const { createSupabaseBrowserClient } = await import(
        "@/lib/db/supabase-browser"
      );
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password: parsed.data.password,
      });

      if (error) {
        if (isEmailNotConfirmedError(error)) {
          const confirmRes = await fetch("/api/auth/confirm-pending", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              email: normalizedEmail,
              password: parsed.data.password,
            }),
          });

          const confirmPayload = (await confirmRes.json().catch(() => null)) as {
            confirmed?: boolean;
            signedIn?: boolean;
            error?: string;
          } | null;

          if (confirmRes.ok && confirmPayload?.confirmed) {
            if (!confirmPayload.signedIn) {
              const { error: retryError } =
                await supabase.auth.signInWithPassword({
                  email: normalizedEmail,
                  password: parsed.data.password,
                });
              if (retryError) {
                const msg = formatAuthActionError(
                  retryError.message,
                  retryError.code
                );
                setErrorMessage(msg);
                showToast({
                  variant: "error",
                  title: "Sign In Failed",
                  description: msg,
                });
                return;
              }
            }

            await completeSignedInNavigation({
              nextPath,
              title: "Signed in",
              description: `${brandName} study workspace is ready.`,
              rememberEmail: normalizedEmail,
              skipProfileEnsure: Boolean(confirmPayload.signedIn),
            });
            return;
          }

          const msg =
            confirmPayload?.error ??
            formatAuthActionError(error.message, error.code);
          setPendingConfirmationEmail(normalizedEmail);
          setErrorMessage(msg);
          showToast({
            variant: "error",
            title: "Email Not Confirmed",
            description: msg,
          });
          return;
        }

        const msg = formatAuthActionError(error.message, error.code);
        setErrorMessage(msg);
        showToast({
          variant: "error",
          title: "Sign In Failed",
          description: msg,
        });
        return;
      }

      await completeSignedInNavigation({
        nextPath,
        title: "Signed in",
        description: `${brandName} study workspace is ready.`,
        rememberEmail: normalizedEmail,
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Failed to sign in.";
      setErrorMessage(msg);
      showToast({
        variant: "error",
        title: "Sign In Error",
        description: msg,
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleOAuthLogin(provider: OAuthProvider) {
    setErrorMessage(null);
    if (!supabaseReady) {
      showConfigMissingError();
      return;
    }

    const nextPath = getSafeNextFromBrowser();
    const providerLabel = OAUTH_LABELS[provider];
    setOauthProvider(provider);

    try {
      const { createSupabaseBrowserClient } = await import(
        "@/lib/db/supabase-browser"
      );
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`,
        },
      });
      if (error) {
        setErrorMessage(error.message);
        showToast({
          variant: "error",
          title: `${providerLabel} Login Failed`,
          description: error.message,
        });
        setOauthProvider(null);
      }
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message
          : `${providerLabel} sign-in failed.`;
      setErrorMessage(msg);
      showToast({
        variant: "error",
        title: `${providerLabel} Login Error`,
        description: msg,
      });
      setOauthProvider(null);
    }
  }

  const headingTitle = resetMode
    ? "Reset Password"
    : isSignup
      ? "Begin Journey"
      : "Welcome Back";

  const headingLines = resetMode
    ? ["Lost your key along the way?", "Enter your email to receive a reset link."]
    : isSignup
      ? ["Good to have you here.", "Create an account to chart your studies."]
      : ["Good to see you again.", "Log in to continue your journey."];

  return (
    <main className="auth-vintage-shell relative min-h-screen w-full overflow-x-hidden bg-[#14100b]">
      {/* Full-bleed golden-hour vintage study desk scene */}
      <div className="pointer-events-none fixed inset-0 z-0 select-none">
        <Image
          src="/images/login-desk-bg.jpg"
          alt="Warm sunlit study desk with typewriter, books, compass, and brass lantern"
          fill
          priority
          quality={78}
          sizes="100vw"
          className="object-cover object-[36%_center] md:object-[42%_center] lg:object-center"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(12,8,5,0.06)_38%,rgba(10,7,4,0.48)_100%)]"
        />
      </div>

      {/* Foreground positioning over open study wall & desk */}
      <div className="relative z-10 flex min-h-screen w-full items-center justify-center px-4 py-6 sm:px-8 sm:py-10 lg:justify-end lg:pr-[10.5%] xl:pr-[12%]">
        <section
          aria-label={`${brandName} — ${brandSubtitle}`}
          className="auth-parchment-card relative w-full max-w-[392px] overflow-hidden px-6 pt-14 pb-6 sm:px-8 sm:pt-14 sm:pb-7"
        >
          {/* Paper texture & weathered sepia edge layers */}
          <div aria-hidden="true" className="auth-parchment-grain" />
          <div aria-hidden="true" className="auth-parchment-edges" />

          {/* Top-right postage stamp & wavy cancellation lines */}
          <VintagePostageStamp className="pointer-events-none absolute top-3.5 right-4 z-10 w-[112px] select-none sm:top-4 sm:right-5 sm:w-[122px]" />

          {/* Card content */}
          <div className="relative z-10 space-y-4">
            {/* Title & subtitle */}
            <header className="space-y-1.5 text-center">
              <h1 className="auth-vintage-heading text-[1.85rem] leading-tight font-bold tracking-tight text-[#1c140d] sm:text-[2rem]">
                {headingTitle}
              </h1>
              <p className="text-[12.5px] leading-[1.45] text-[#2f2318]">
                {headingLines[0]}
                <br />
                {headingLines[1]}
              </p>
            </header>

            <CompassRoseDivider className="pt-0.5" />

            <AuthUrlNotices
              supabaseReady={supabaseReady}
              locationSearch={locationSearch}
            />

            {confirmationSentTo && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-[4px] border border-[#3c5432]/45 bg-[#5a7649]/15 px-3 py-2 text-[11.5px] leading-snug text-[#27381f]"
              >
                <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-[#3c5432]" />
                <div>
                  <p className="font-semibold">Check your email</p>
                  <p className="mt-0.5">
                    Verification link sent to{" "}
                    <strong>{confirmationSentTo}</strong>.
                  </p>
                  {pendingConfirmationEmail && (
                    <button
                      type="button"
                      disabled={resendingConfirmation}
                      onClick={() =>
                        void handleResendConfirmation(pendingConfirmationEmail)
                      }
                      className="mt-1.5 font-semibold text-[#1f3018] underline decoration-[#1f3018]/65 underline-offset-2 hover:text-[#121d0d] disabled:opacity-60"
                    >
                      {resendingConfirmation
                        ? "Sending..."
                        : "Resend verification email"}
                    </button>
                  )}
                </div>
              </div>
            )}

            {resetSentTo && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-[4px] border border-[#3c5432]/45 bg-[#5a7649]/15 px-3 py-2 text-[11.5px] leading-snug text-[#27381f]"
              >
                <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-[#3c5432]" />
                <div>
                  <p className="font-semibold">Reset instructions sent</p>
                  <p className="mt-0.5">
                    If an account exists for <strong>{resetSentTo}</strong>, a
                    password reset link is on its way.
                  </p>
                </div>
              </div>
            )}

            {errorMessage && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-[4px] border border-[#7c2520]/45 bg-[#b23a33]/15 px-3 py-2 text-[11.5px] leading-snug text-[#5f1814]"
              >
                <AlertCircle className="mt-0.5 size-3.5 shrink-0 text-[#7c2520]" />
                <div>
                  <span>{errorMessage}</span>
                  {pendingConfirmationEmail && !confirmationSentTo && (
                    <button
                      type="button"
                      disabled={resendingConfirmation}
                      onClick={() =>
                        void handleResendConfirmation(pendingConfirmationEmail)
                      }
                      className="mt-1.5 block font-semibold text-[#4f120e] underline decoration-[#4f120e]/65 underline-offset-2 hover:text-[#2f0806] disabled:opacity-60"
                    >
                      {resendingConfirmation
                        ? "Sending..."
                        : "Resend verification email"}
                    </button>
                  )}
                </div>
              </div>
            )}

            <form
              onSubmit={(e) => void handleSubmit(e)}
              className="space-y-3"
            >
              {isSignup && !resetMode && (
                <div>
                  <label htmlFor="auth-name" className="sr-only">
                    Full name
                  </label>
                  <div className="relative">
                    <User
                      aria-hidden="true"
                      className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#2d2116]"
                    />
                    <input
                      id="auth-name"
                      name="name"
                      type="text"
                      autoComplete="name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Full name"
                      required
                      className="auth-vintage-input h-10 w-full rounded-[4px] pr-3 pl-9 text-[13.5px]"
                    />
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="auth-email" className="sr-only">
                  Email address
                </label>
                <div className="relative">
                  <Mail
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#2d2116]"
                  />
                  <input
                    id="auth-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmailOverride(e.target.value)}
                    placeholder="Email address"
                    required
                    className="auth-vintage-input h-10 w-full rounded-[4px] pr-3 pl-9 text-[13.5px]"
                  />
                </div>
              </div>

              {!resetMode && (
                <div>
                  <label htmlFor="auth-password" className="sr-only">
                    Password
                  </label>
                  <div className="relative">
                    <VintageLockIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#261b12]" />
                    <input
                      id="auth-password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete={
                        isSignup ? "new-password" : "current-password"
                      }
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={
                        isSignup ? "Password (8+ characters)" : "Password"
                      }
                      required
                      className="auth-vintage-input h-10 w-full rounded-[4px] pr-9 pl-9 text-[13.5px]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={
                        showPassword ? "Hide password" : "Show password"
                      }
                      aria-pressed={showPassword}
                      className="absolute top-1/2 right-2.5 flex size-6 -translate-y-1/2 items-center justify-center rounded text-[#2f2318]/85 transition-colors hover:text-[#160f09] focus-visible:ring-2 focus-visible:ring-[#4a321b]/45 focus-visible:outline-none"
                    >
                      {showPassword ? (
                        <EyeOff className="size-4" />
                      ) : (
                        <Eye className="size-4" />
                      )}
                    </button>
                  </div>
                </div>
              )}

              {!isSignup && !resetMode && (
                <div className="flex items-center justify-between pt-0.5 text-[11.5px] text-[#2a1f15]">
                  <label className="inline-flex cursor-pointer items-center gap-2 select-none">
                    <span className="relative flex size-3.5 items-center justify-center">
                      <input
                        id="auth-remember"
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberOverride(e.target.checked)}
                        className="peer sr-only"
                      />
                      <span
                        aria-hidden="true"
                        className="flex size-3.5 items-center justify-center rounded-[2px] border border-[#3c2c1d]/75 bg-[#efe0c4]/30 transition-colors peer-checked:border-[#241b13] peer-checked:bg-[#241b13] peer-focus-visible:ring-2 peer-focus-visible:ring-[#4a321b]/45"
                      >
                        {rememberMe && (
                          <Check className="size-2.5 stroke-[3] text-[#efe2c8]" />
                        )}
                      </span>
                    </span>
                    <span>Remember me</span>
                  </label>

                  <button
                    type="button"
                    onClick={() => {
                      setErrorMessage(null);
                      setResetSentTo(null);
                      setResetMode(true);
                    }}
                    className="underline decoration-[#2a1f15]/60 underline-offset-2 transition-colors hover:text-[#140d07] focus-visible:ring-2 focus-visible:ring-[#4a321b]/45 focus-visible:outline-none"
                  >
                    Forgot password?
                  </button>
                </div>
              )}

              {resetMode && !isSignup && (
                <div className="flex justify-end pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMessage(null);
                      setResetSentTo(null);
                      setResetMode(false);
                    }}
                    className="text-[11.5px] text-[#2a1f15] underline decoration-[#2a1f15]/60 underline-offset-2 transition-colors hover:text-[#140d07] focus-visible:ring-2 focus-visible:ring-[#4a321b]/45 focus-visible:outline-none"
                  >
                    Back to Log In
                  </button>
                </div>
              )}

              <button
                type="submit"
                disabled={isBusy}
                className="auth-ink-button auth-vintage-heading mt-1 flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-[4px] text-[14px] font-normal tracking-[0.02em] focus-visible:ring-2 focus-visible:ring-[#4a321b]/60 focus-visible:ring-offset-1 focus-visible:ring-offset-[#dfc398] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-65"
              >
                {submitting && <Loader2 className="size-4 animate-spin" />}
                {resetMode
                  ? "Send Reset Link"
                  : isSignup
                    ? "Sign Up"
                    : "Log In"}
              </button>
            </form>

            {!resetMode && (
              <>
                {/* "or" divider */}
                <div className="flex items-center gap-3 pt-0.5 text-[11.5px] text-[#352619]">
                  <span className="h-px flex-1 bg-[#3e2d1e]/40" />
                  <span>or</span>
                  <span className="h-px flex-1 bg-[#3e2d1e]/40" />
                </div>

                {/* Social OAuth providers: Google, Apple, Microsoft */}
                <div className="grid grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleOAuthLogin("google")}
                    disabled={isBusy}
                    aria-label="Continue with Google"
                    className="auth-social-button flex h-9 cursor-pointer items-center justify-center rounded-[4px] focus-visible:ring-2 focus-visible:ring-[#4a321b]/45 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {oauthProvider === "google" ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <GoogleMonochromeGlyph className="size-4" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleOAuthLogin("apple")}
                    disabled={isBusy}
                    aria-label="Continue with Apple"
                    className="auth-social-button flex h-9 cursor-pointer items-center justify-center rounded-[4px] focus-visible:ring-2 focus-visible:ring-[#4a321b]/45 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {oauthProvider === "apple" ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <AppleMonochromeGlyph className="size-4" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleOAuthLogin("azure")}
                    disabled={isBusy}
                    aria-label="Continue with Microsoft"
                    className="auth-social-button flex h-9 cursor-pointer items-center justify-center rounded-[4px] focus-visible:ring-2 focus-visible:ring-[#4a321b]/45 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {oauthProvider === "azure" ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <MicrosoftMonochromeGlyph className="size-3.5" />
                    )}
                  </button>
                </div>
              </>
            )}

            {/* Toggle link between login & signup */}
            <p className="pt-1 text-center text-[11.5px] text-[#2f2318]">
              {isSignup
                ? "Already have an account?"
                : "Don't have an account?"}{" "}
              <Link
                href={isSignup ? "/login" : "/signup"}
                className={cn(
                  "font-semibold text-[#1c140d] underline decoration-[#1c140d]/70 underline-offset-2 transition-colors hover:text-[#0d0804]"
                )}
              >
                {isSignup ? "Log in" : "Sign up"}
              </Link>
            </p>

            {/* Bottom mountain engraving & motto */}
            <footer className="flex flex-col items-center pt-1.5 pb-1 text-center">
              <MountainMottoArtwork className="h-9 w-28 opacity-90" />
              <p className="mt-1 text-[12px] font-medium tracking-[0.01em] text-[#281e15]">
                Small steps. Big dreams.
              </p>
            </footer>
          </div>

          {/* Bottom-right vintage butterfly ornament */}
          <VintageButterfly className="pointer-events-none absolute right-3.5 bottom-3 z-10 w-11 opacity-85 select-none sm:right-4 sm:bottom-3.5 sm:w-12" />
        </section>
      </div>
    </main>
  );
}
