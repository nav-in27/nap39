"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  AlertTriangle,
  BarChart3,
  Bell,
  BookOpen,
  BookOpenCheck,
  Calendar,
  CheckSquare,
  CloudUpload,
  Database,
  GraduationCap,
  History,
  LayoutGrid,
  Loader2,
  LogOut,
  Menu,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sun,
  Trophy,
  X,
} from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SidebarProfileCard } from "@/components/layout/sidebar-profile-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { useToast } from "@/components/shared/toast-provider";
import type { AuthenticatedProfile } from "@/lib/db/profile";
import type { AppShellData, NavIconKey } from "@/lib/mock";

const navIcons: Record<NavIconKey, typeof LayoutGrid> = {
  dashboard: LayoutGrid,
  subjects: BookOpen,
  upload: CloudUpload,
  schedule: Calendar,
  tasks: CheckSquare,
  analytics: BarChart3,
  rewards: Trophy,
  history: History,
};

interface AppShellProps {
  data: AppShellData;
  profile: AuthenticatedProfile | null;
  schemaMissing?: boolean;
  children: ReactNode;
}

export function AppShell({
  data,
  profile,
  schemaMissing = false,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { showToast } = useToast();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [isDark, setIsDark] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const isAuthPage =
    pathname === "/login" ||
    pathname === "/signup" ||
    pathname.startsWith("/auth/") ||
    pathname.startsWith("/share/");

  if (isAuthPage) {
    return <>{children}</>;
  }

  function toggleTheme() {
    const next = !isDark;
    setIsDark(next);
    document.documentElement.classList.toggle("dark", next);
  }

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      router.push("/tasks");
      return;
    }
    router.push(`/tasks?q=${encodeURIComponent(trimmed)}`);
  }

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
      setSettingsOpen(false);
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

  const sidebarBody = (
    <div className="flex h-full flex-col justify-between px-3.5 py-4">
      <div className="space-y-6">
        <Link
          href="/"
          onClick={() => setMobileMenuOpen(false)}
          className="flex items-center gap-2.5 px-1.5"
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-warm text-foreground shadow-2xs">
            <BookOpenCheck className="size-4.5" />
          </span>
          <div className="min-w-0">
            <p className="text-base leading-none font-bold tracking-tight">
              {data.brandName}
            </p>
            <p className="mt-0.5 truncate text-[9px] font-semibold tracking-[0.09em] text-muted-foreground uppercase">
              {data.brandSubtitle}
            </p>
          </div>
        </Link>

        <div className="space-y-1.5">
          <p className="px-2.5 text-[10px] font-semibold tracking-[0.1em] text-muted-foreground uppercase">
            {data.academicSectionLabel}
          </p>
          <nav aria-label="Primary navigation" className="space-y-1">
            {data.navItems.map((item) => {
              const Icon = navIcons[item.icon];
              const isActive =
                item.href === "/"
                  ? pathname === "/"
                  : pathname.startsWith(item.href);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={cn(
                    "flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-[13px] font-medium transition-colors",
                    isActive
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-foreground/75 hover:bg-muted hover:text-foreground"
                  )}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon className="size-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge && (
                    <StatusBadge
                      label={item.badge}
                      tone={isActive ? "outline" : item.badgeTone ?? "neutral"}
                      className={cn(
                        "h-4.5 px-2 text-[10px]",
                        isActive &&
                          "border-primary-foreground/20 bg-primary-foreground/15 text-primary-foreground"
                      )}
                    />
                  )}
                </Link>
              );
            })}
          </nav>
        </div>
      </div>

      <div className="space-y-3 border-t border-border pt-3">
        <div className="flex items-center justify-between px-1.5">
          <button
            type="button"
            onClick={toggleTheme}
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            {isDark ? <Moon className="size-3.5" /> : <Sun className="size-3.5" />}
            <span>Theme</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSettingsOpen(true);
              setMobileMenuOpen(false);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <Settings className="size-3.5" />
            <span>Settings</span>
          </button>
        </div>

        <SidebarProfileCard
          profile={profile}
          fallbackName={data.user.name}
          fallbackSubtitle={data.user.subtitle}
          fallbackStreak={data.user.streakDays}
        />
      </div>
    </div>
  );

  const mobileBottomItems = data.navItems.slice(0, 4);

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      {/* Desktop Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-[236px] shrink-0 border-r border-border bg-sidebar lg:block">
        {sidebarBody}
      </aside>

      {/* Mobile Slide-Out Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <button
            type="button"
            aria-label="Close navigation menu"
            className="fixed inset-0 bg-black/35 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 h-full w-68 max-w-[85vw] border-r border-border bg-sidebar shadow-xl">
            <button
              type="button"
              aria-label="Close menu"
              onClick={() => setMobileMenuOpen(false)}
              className="absolute top-3 right-3 rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
            >
              <X className="size-4" />
            </button>
            {sidebarBody}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-15 items-center justify-between gap-3 border-b border-border bg-background/95 px-4 backdrop-blur sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="lg:hidden"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
            >
              <Menu className="size-4.5" />
            </Button>

            <form
              onSubmit={handleSearchSubmit}
              className="relative w-full max-w-sm"
            >
              <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={data.searchPlaceholder}
                aria-label="Global search"
                className="h-9 rounded-xl border-border bg-card pl-8.5 text-xs placeholder:text-muted-foreground/80"
              />
            </form>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-full border border-border bg-surface-warm px-3 py-1 text-[11px] font-medium text-foreground/85 xl:inline-flex">
              <GraduationCap className="size-3.5 text-muted-foreground" />
              {data.semesterLabel}
            </span>

            <StatusBadge
              label={data.syncLabel}
              tone="sage"
              dot
              className="hidden sm:inline-flex"
            />

            <div className="relative">
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                aria-label="Notifications"
                onClick={() => setNotificationsOpen((prev) => !prev)}
                className="relative rounded-full bg-card"
              >
                <Bell className="size-3.5" />
                <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-destructive" />
              </Button>

              {notificationsOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-2xl border border-border bg-card p-3 shadow-lg">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-semibold">Notifications</span>
                    <button
                      type="button"
                      onClick={() => setNotificationsOpen(false)}
                      className="text-[11px] text-muted-foreground hover:text-foreground"
                    >
                      Close
                    </button>
                  </div>
                  <div className="space-y-2">
                    {data.notifications.map((notif) => (
                      <div
                        key={notif.id}
                        className="rounded-xl border border-border/60 bg-muted/40 p-2.5 text-xs"
                      >
                        <p className="font-medium leading-snug">{notif.title}</p>
                        <p className="mt-1 text-[10px] text-muted-foreground">
                          {notif.time}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <Button
              render={<Link href="/subjects" />}
              size="sm"
              className="h-8.5 rounded-xl bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
            >
              <Plus className="size-3.5" />
              <span className="hidden sm:inline">Add Subject</span>
            </Button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1380px] flex-1 px-4 pt-6 pb-24 sm:px-6 lg:pb-10">
          {schemaMissing && (
            <div
              role="alert"
              className="mb-6 rounded-2xl border border-amber-700/30 bg-tone-amber/75 p-4 text-xs text-tone-amber-foreground shadow-xs"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl bg-amber-950/10">
                    <Database className="size-4" />
                  </span>
                  <div className="space-y-1.5">
                    <p className="flex items-center gap-1.5 text-sm font-semibold">
                      <AlertTriangle className="size-3.5 shrink-0" />
                      Supabase database migrations required
                    </p>
                    <p className="leading-relaxed opacity-90">
                      Connected to Supabase Auth, but core tables (such as{" "}
                      <code className="font-mono font-semibold">
                        public.profiles
                      </code>{" "}
                      and{" "}
                      <code className="font-mono font-semibold">
                        public.subjects
                      </code>
                      ) do not exist yet. Paste{" "}
                      <code className="font-mono font-semibold">
                        supabase/setup_all_tables.sql
                      </code>{" "}
                      (or run these 4 migrations in order) in Supabase Dashboard
                      &rarr; <strong>SQL Editor</strong>:
                    </p>
                    <ol className="list-inside list-decimal space-y-0.5 font-mono text-[11px] opacity-95">
                      <li>supabase/migrations/001_init.sql</li>
                      <li>supabase/migrations/002_pyq_trgm.sql</li>
                      <li>supabase/migrations/003_share_links.sql</li>
                      <li>supabase/migrations/004_llm_rate_limit_and_usage.sql</li>
                    </ol>
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => router.refresh()}
                  className="shrink-0 rounded-xl border-amber-900/20 bg-background/85 text-xs font-semibold hover:bg-background"
                >
                  <RefreshCw className="size-3.5" />
                  Recheck Connection
                </Button>
              </div>
            </div>
          )}
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile bottom navigation"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-border bg-card/95 px-1 py-1.5 backdrop-blur lg:hidden"
      >
        {mobileBottomItems.map((item) => {
          const Icon = navIcons[item.icon];
          const isActive =
            item.href === "/"
              ? pathname === "/"
              : pathname.startsWith(item.href);

          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex flex-col items-center justify-center gap-0.5 rounded-xl py-1 text-[10px] font-medium transition-colors",
                isActive
                  ? "bg-primary/10 font-semibold text-foreground"
                  : "text-muted-foreground"
              )}
            >
              <Icon className="size-4" />
              <span>{item.shortLabel}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="flex flex-col items-center justify-center gap-0.5 rounded-xl py-1 text-[10px] font-medium text-muted-foreground"
        >
          <Menu className="size-4" />
          <span>More</span>
        </button>
      </nav>

      {/* Settings Modal */}
      {settingsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold">Workspace Settings</h2>
                <p className="text-xs text-muted-foreground">
                  Account &amp; appearance controls for MOT.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close settings"
                onClick={() => setSettingsOpen(false)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-xs">
              <div className="flex items-center justify-between rounded-xl border border-border bg-muted/40 p-3">
                <div>
                  <p className="font-medium">Appearance Theme</p>
                  <p className="text-muted-foreground">
                    Current: {isDark ? "Dark Espresso" : "Warm Alabaster"}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={toggleTheme}
                  className="rounded-xl"
                >
                  Toggle
                </Button>
              </div>
            </div>
            <div className="mt-4 flex justify-between gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => void handleLogout()}
                disabled={loggingOut}
                className="rounded-xl text-destructive"
              >
                {loggingOut ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <LogOut className="size-3.5" />
                )}
                Log out
              </Button>
              <Button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="rounded-xl"
              >
                Done
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
