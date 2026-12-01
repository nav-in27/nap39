"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  BookOpenCheck,
  CheckCircle2,
  Loader2,
  Lock,
  Mail,
  User,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/shared/toast-provider";
import { isSupabaseConfigured } from "@/lib/db/env";
import { loginFormSchema, signupFormSchema } from "@/lib/db/schemas";
import { createSupabaseBrowserClient } from "@/lib/db/supabase-browser";

interface AuthFormProps {
  mode: "login" | "signup";
  brandName: string;
  brandSubtitle: string;
}

function sanitizeNext(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) {
    return "/";
  }
  return raw;
}

function getSafeNextFromBrowser(): string {
  if (typeof window === "undefined") return "/";
  const params = new URLSearchParams(window.location.search);
  return sanitizeNext(params.get("next"));
}

function AuthUrlNotices({ supabaseReady }: { supabaseReady: boolean }) {
  const searchParams = useSearchParams();
  const setupMissing = searchParams.get("setup") === "missing";
  const urlError = searchParams.get("error");

  return (
    <>
      {(!supabaseReady || setupMissing) && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-amber-700/25 bg-tone-amber/70 p-3 text-xs text-tone-amber-foreground"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <div>
            <p className="font-semibold">Supabase config needed</p>
            <p className="mt-0.5 opacity-90">
              Add <code className="font-mono">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
              <code className="font-mono">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> to{" "}
              <code className="font-mono">.env.local</code>, then restart the dev
              server.
            </p>
          </div>
        </div>
      )}

      {urlError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-destructive/25 bg-tone-crimson p-3 text-xs text-tone-crimson-foreground"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{decodeURIComponent(urlError)}</span>
        </div>
      )}
    </>
  );
}

export function AuthForm({ mode, brandName, brandSubtitle }: AuthFormProps) {
  const router = useRouter();
  const { showToast } = useToast();

  const supabaseReady = isSupabaseConfigured();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmationSentTo, setConfirmationSentTo] = useState<string | null>(
    null
  );

  const isSignup = mode === "signup";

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

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setConfirmationSentTo(null);

    if (!supabaseReady) {
      const msg =
        "Supabase URL and Anon Key are not configured in .env.local yet.";
      setErrorMessage(msg);
      showToast({
        variant: "error",
        title: "Supabase Not Configured",
        description: msg,
      });
      return;
    }

    const nextPath = getSafeNextFromBrowser();

    if (isSignup) {
      const parsed = signupFormSchema.safeParse({ name, email, password });
      if (!parsed.success) {
        const msg = parsed.error.issues.map((i) => i.message).join(" ");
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
        const supabase = createSupabaseBrowserClient();
        const { data, error } = await supabase.auth.signUp({
          email: parsed.data.email,
          password: parsed.data.password,
          options: {
            data: { full_name: parsed.data.name },
            emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`,
          },
        });

        if (error) {
          setErrorMessage(error.message);
          showToast({
            variant: "error",
            title: "Sign Up Failed",
            description: error.message,
          });
          return;
        }

        if (data.session) {
          await ensureProfile(parsed.data.name);
          showToast({
            variant: "success",
            title: "Account created",
            description: `Welcome to ${brandName}!`,
          });
          router.push(nextPath);
          router.refresh();
          return;
        }

        setConfirmationSentTo(parsed.data.email);
        showToast({
          variant: "success",
          title: "Verification email sent",
          description: `Check ${parsed.data.email} to confirm your account.`,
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

    const parsed = loginFormSchema.safeParse({ email, password });
    if (!parsed.success) {
      const msg = parsed.error.issues.map((i) => i.message).join(" ");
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
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.signInWithPassword({
        email: parsed.data.email,
        password: parsed.data.password,
      });

      if (error) {
        setErrorMessage(error.message);
        showToast({
          variant: "error",
          title: "Sign In Failed",
          description: error.message,
        });
        return;
      }

      await ensureProfile();
      showToast({
        variant: "success",
        title: "Signed in",
        description: "Your study workspace is ready.",
      });
      router.push(nextPath);
      router.refresh();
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

  async function handleGoogleLogin() {
    setErrorMessage(null);
    if (!supabaseReady) {
      const msg =
        "Supabase URL and Anon Key are not configured in .env.local yet.";
      setErrorMessage(msg);
      showToast({
        variant: "error",
        title: "Supabase Not Configured",
        description: msg,
      });
      return;
    }

    const nextPath = getSafeNextFromBrowser();
    setGoogleLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`,
        },
      });
      if (error) {
        setErrorMessage(error.message);
        showToast({
          variant: "error",
          title: "Google Login Failed",
          description: error.message,
        });
        setGoogleLoading(false);
      }
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : "Google sign-in failed.";
      setErrorMessage(msg);
      showToast({
        variant: "error",
        title: "Google Login Error",
        description: msg,
      });
      setGoogleLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center gap-2 text-center">
          <span className="flex size-11 items-center justify-center rounded-2xl border border-border bg-surface-warm text-foreground shadow-2xs">
            <BookOpenCheck className="size-5" />
          </span>
          <div>
            <p className="text-xl font-bold tracking-tight">{brandName}</p>
            <p className="text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
              {brandSubtitle}
            </p>
          </div>
        </div>

        <Card className="rounded-2xl border border-border bg-card py-6 shadow-sm ring-0">
          <CardContent className="space-y-5 px-6">
            <div className="space-y-1">
              <h1 className="text-xl font-bold tracking-tight">
                {isSignup ? "Create your study account" : "Welcome back"}
              </h1>
              <p className="text-xs text-muted-foreground">
                {isSignup
                  ? "Sign up to sync your subjects, exam dates, and study topics."
                  : "Sign in to access your exam subjects, schedule, and progress."}
              </p>
            </div>

            <Suspense fallback={null}>
              <AuthUrlNotices supabaseReady={supabaseReady} />
            </Suspense>

            {confirmationSentTo && (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-xl border border-tone-sage-foreground/20 bg-tone-sage p-3 text-xs text-tone-sage-foreground"
              >
                <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
                <div>
                  <p className="font-semibold">Check your email</p>
                  <p className="mt-0.5">
                    We sent a verification link to{" "}
                    <strong>{confirmationSentTo}</strong>. Open it to finish
                    signing in.
                  </p>
                </div>
              </div>
            )}

            {errorMessage && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-destructive/25 bg-tone-crimson p-3 text-xs text-tone-crimson-foreground"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            <Button
              type="button"
              variant="outline"
              onClick={() => void handleGoogleLogin()}
              disabled={googleLoading || submitting}
              className="h-10 w-full rounded-xl bg-surface-warm/60 text-xs font-semibold"
            >
              {googleLoading ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
              )}
              Continue with Google
            </Button>

            <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
              <span className="h-px flex-1 bg-border" />
              <span>or continue with email</span>
              <span className="h-px flex-1 bg-border" />
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
              {isSignup && (
                <div className="space-y-1.5">
                  <label htmlFor="auth-name" className="text-xs font-semibold">
                    Full Name
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="auth-name"
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Aria Chen"
                      required
                      className="h-10 rounded-xl pl-9 text-xs"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="auth-email" className="text-xs font-semibold">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="auth-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@university.edu"
                    required
                    className="h-10 rounded-xl pl-9 text-xs"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="auth-password" className="text-xs font-semibold">
                  Password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="auth-password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      isSignup ? "At least 8 characters" : "Enter your password"
                    }
                    required
                    className="h-10 rounded-xl pl-9 text-xs"
                  />
                </div>
              </div>

              <Button
                type="submit"
                disabled={submitting || googleLoading}
                className="h-10 w-full rounded-xl bg-primary text-xs font-semibold text-primary-foreground hover:bg-primary/90"
              >
                {submitting && <Loader2 className="size-4 animate-spin" />}
                {isSignup ? "Create Account" : "Sign In"}
              </Button>
            </form>

            <p className="text-center text-xs text-muted-foreground">
              {isSignup ? "Already have an account?" : "New to MOT?"}{" "}
              <Link
                href={isSignup ? "/login" : "/signup"}
                className="font-semibold text-foreground hover:underline"
              >
                {isSignup ? "Sign in" : "Create an account"}
              </Link>
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
