import { SidebarProfileCard } from "@/components/layout/sidebar-profile-card";
import { getAuthenticatedProfile } from "@/lib/db/profile";
import { appShellData } from "@/lib/mock";

/**
 * Compact placeholder preserving sidebar footer dimensions while the user profile streams in.
 */
export function SidebarProfileFallback() {
  return (
    <div
      aria-hidden="true"
      className="space-y-2 rounded-2xl border border-border bg-surface-warm/70 p-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="size-8 shrink-0 animate-pulse rounded-full bg-surface-sand/70" />
          <div className="min-w-0 space-y-1">
            <div className="h-3 w-20 animate-pulse rounded bg-muted" />
            <div className="h-2.5 w-28 animate-pulse rounded bg-muted/80" />
          </div>
        </div>
        <span className="h-5 w-10 shrink-0 animate-pulse rounded-full bg-tone-amber/50" />
      </div>
      <div className="h-7 w-full animate-pulse rounded-xl border border-border bg-card/80" />
    </div>
  );
}

/**
 * Streams the authenticated student profile card without blocking route children.
 */
export async function SidebarProfileSlot() {
  let authContext = null;
  try {
    authContext = await getAuthenticatedProfile();
  } catch {
    authContext = null;
  }

  return (
    <SidebarProfileCard
      profile={authContext?.profile ?? null}
      fallbackName={appShellData.user.name}
      fallbackSubtitle={appShellData.user.subtitle}
      fallbackStreak={appShellData.user.streakDays}
    />
  );
}
