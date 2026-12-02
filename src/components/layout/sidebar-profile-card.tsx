"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Flame, Loader2, LogOut } from "lucide-react";
import { AnimatedNumber } from "@/components/shared/motion";
import { useToast } from "@/components/shared/toast-provider";
import type { AuthenticatedProfile } from "@/lib/db/profile";

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
  }
  return (name.slice(0, 2) || "ST").toUpperCase();
}

interface SidebarProfileCardProps {
  profile: AuthenticatedProfile | null;
  fallbackName: string;
  fallbackSubtitle: string;
  fallbackStreak: number;
}

export function SidebarProfileCard({
  profile,
  fallbackName,
  fallbackSubtitle,
  fallbackStreak,
}: SidebarProfileCardProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const [loggingOut, setLoggingOut] = useState(false);

  const displayName = profile?.name ?? fallbackName;
  const displaySub = profile?.email ?? fallbackSubtitle;
  const displayInitials = getInitials(displayName);
  const displayStreak = profile?.streak ?? fallbackStreak;

  async function handleLogout() {
    setLoggingOut(true);
    try {
      const res = await fetch("/api/auth/logout", { method: "POST" });
      if (!res.ok) {
        const payload = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(payload?.error ?? "Unable to sign out.");
      }
      showToast({
        variant: "success",
        title: "Signed out",
        description: "See you at your next study block.",
      });
      router.push("/login");
      router.refresh();
    } catch (error) {
      showToast({
        variant: "error",
        title: "Logout failed",
        description:
          error instanceof Error ? error.message : "Could not sign out.",
      });
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <div className="space-y-2 rounded-2xl border border-border bg-surface-warm/70 p-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-sand text-xs font-bold text-surface-sand-foreground">
            {displayInitials}
          </span>
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold">{displayName}</p>
            <p className="truncate text-[10px] text-muted-foreground">
              {displaySub}
            </p>
          </div>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-tone-amber px-2 py-0.5 text-[10px] font-semibold text-tone-amber-foreground">
          <Flame className="size-3" />
          <AnimatedNumber value={displayStreak} />d
        </span>
      </div>

      <button
        type="button"
        onClick={() => void handleLogout()}
        disabled={loggingOut}
        className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-2.5 py-1.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        {loggingOut ? (
          <Loader2 className="size-3 animate-spin" />
        ) : (
          <LogOut className="size-3" />
        )}
        <span>Log out</span>
      </button>
    </div>
  );
}
