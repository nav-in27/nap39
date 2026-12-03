"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  AlertCircle,
  Award,
  BookOpen,
  Brain,
  Check,
  CheckCircle2,
  Flame,
  Lock,
  Sparkles,
  TrendingUp,
  Trophy,
  Zap,
} from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/empty-state";
import {
  AnimatedNumber,
  AnimatedProgressBar,
  StaggerGrid,
  StaggerItem,
} from "@/components/shared/motion";
import { StatusBadge } from "@/components/shared/status-badge";
import type {
  ProgressDashboardPayload,
  UserAchievementStatus,
} from "@/lib/db/gamification";
import { DAILY_GOAL_BONUS_XP } from "@/lib/gamification";

const ProgressCharts = dynamic(
  () =>
    import("@/components/rewards/progress-charts").then(
      (mod) => mod.ProgressCharts
    ),
  {
    ssr: false,
    loading: () => (
      <div
        aria-hidden="true"
        className="grid gap-4 lg:grid-cols-2"
      >
        <div className="h-64 animate-pulse rounded-2xl border border-border bg-card/70" />
        <div className="h-64 animate-pulse rounded-2xl border border-border bg-card/70" />
      </div>
    ),
  }
);

interface RewardsViewProps {
  progress: ProgressDashboardPayload;
  loadError: string | null;
}

type AchievementFilter = "all" | "earned" | "locked";

const iconMap = {
  zap: Zap,
  flame: Flame,
  brain: Brain,
  book: BookOpen,
  trophy: Trophy,
  check: Check,
};

export function RewardsView({ progress, loadError }: RewardsViewProps) {
  const [filter, setFilter] = useState<AchievementFilter>("all");
  const [mountCharts, setMountCharts] = useState(false);
  const chartsAnchorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (mountCharts) return;
    let cancelled = false;
    let idleTimer: ReturnType<typeof setTimeout> | null = null;
    const node = chartsAnchorRef.current;

    const enableCharts = () => {
      if (!cancelled) setMountCharts(true);
    };

    let observer: IntersectionObserver | null = null;
    if (node && typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            enableCharts();
            observer?.disconnect();
          }
        },
        { rootMargin: "120px" }
      );
      observer.observe(node);
    }

    if (typeof window !== "undefined" && "requestIdleCallback" in window) {
      const idleId = window.requestIdleCallback(() => {
        idleTimer = setTimeout(enableCharts, 300);
      });
      return () => {
        cancelled = true;
        observer?.disconnect();
        if (idleTimer) clearTimeout(idleTimer);
        window.cancelIdleCallback(idleId);
      };
    }

    idleTimer = setTimeout(enableCharts, 350);
    return () => {
      cancelled = true;
      observer?.disconnect();
      if (idleTimer) clearTimeout(idleTimer);
    };
  }, [mountCharts]);

  const earnedCount = progress.achievements.filter((a) => a.unlocked).length;
  const lockedCount = progress.achievements.length - earnedCount;

  const filteredAchievements = useMemo<UserAchievementStatus[]>(() => {
    if (filter === "earned") {
      return progress.achievements.filter((a) => a.unlocked);
    }
    if (filter === "locked") {
      return progress.achievements.filter((a) => !a.unlocked);
    }
    return progress.achievements;
  }, [filter, progress.achievements]);

  const dailyGoalPercent = Math.min(
    100,
    Math.round(
      (progress.completedMinutesToday / Math.max(1, progress.dailyGoalMinutes)) *
        100
    )
  );

  return (
    <div className="space-y-6">
      {/* Header + Top Summary Pills */}
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="space-y-1">
          <p className="text-[10px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
            • GAMIFICATION, ACHIEVEMENTS &amp; PROGRESS ANALYTICS
          </p>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            XP, Streaks &amp; Exam Progress
          </h1>
          <p className="text-sm text-muted-foreground">
            Deterministic rewards across completed sessions, spaced revisions, topic quizzes, and daily focus targets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2.5 rounded-2xl border border-border bg-card px-3.5 py-2">
            <span className="flex size-7 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Sparkles className="size-3.5" />
            </span>
            <div>
              <p className="text-sm font-bold leading-none tabular-nums">
                <AnimatedNumber
                  value={progress.xp}
                  format={(n) => n.toLocaleString()}
                />{" "}
                <span className="text-[10px] font-normal text-muted-foreground">
                  XP
                </span>
              </p>
              <p className="mt-0.5 text-[10px] text-muted-foreground">
                Level {progress.level.level} · {progress.level.title}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 rounded-2xl border border-border bg-card px-3.5 py-2">
            <TrendingUp className="size-4 text-tone-sage-foreground" />
            <div>
              <p className="text-xs font-bold tabular-nums">
                Next: Level {progress.level.level + 1}
              </p>
              <p className="text-[10px] text-muted-foreground tabular-nums">
                <AnimatedNumber value={progress.level.remainingToNextLevel} /> XP to go
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-2xl border border-amber-700/20 bg-tone-amber/70 px-3.5 py-2 text-tone-amber-foreground">
            <Flame className="size-4" />
            <div>
              <p className="text-xs font-bold leading-none tabular-nums">
                <AnimatedNumber value={progress.effectiveStreak} />{" "}
                {progress.effectiveStreak === 1 ? "Day" : "Days"}
              </p>
              <p className="mt-0.5 text-[9px] font-semibold tracking-wider uppercase">
                ACTIVE STREAK
              </p>
            </div>
          </div>
        </div>
      </div>

      {loadError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-destructive/25 bg-tone-crimson/25 p-4 text-xs text-tone-crimson-foreground"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
          <span>{loadError}</span>
        </div>
      )}

      {/* Hero Milestone & Daily Goal + XP Rules */}
      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="rounded-2xl border border-border bg-surface-warm/75 py-5 ring-0 lg:col-span-8">
          <CardContent className="flex flex-col gap-5 px-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex-1 space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge
                  label={`${earnedCount}/${progress.achievements.length} Badges Unlocked`}
                  tone="sage"
                />
                <span className="text-xs text-muted-foreground tabular-nums">
                  {progress.totals.sessionsDone} sessions ·{" "}
                  {progress.totals.revisionsDone} revisions ·{" "}
                  {progress.totals.quizAttempts} quizzes
                </span>
              </div>

              <div className="space-y-2 rounded-2xl border border-border bg-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold">
                    Level {progress.level.level} Progress ({progress.level.title})
                  </span>
                  <span className="font-bold tabular-nums">
                    {progress.level.xpIntoLevel} /{" "}
                    {progress.level.xpForNextLevel} XP ({progress.level.percent}
                    %)
                  </span>
                </div>
                <AnimatedProgressBar percent={progress.level.percent} />
              </div>

              <div className="space-y-2 rounded-2xl border border-border bg-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold">
                    Today&apos;s Daily Study Goal (+{DAILY_GOAL_BONUS_XP} XP Bonus)
                  </span>
                  <span className="font-bold tabular-nums">
                    {progress.completedMinutesToday} /{" "}
                    {progress.dailyGoalMinutes} min ({dailyGoalPercent}%)
                  </span>
                </div>
                <AnimatedProgressBar
                  percent={dailyGoalPercent}
                  barClassName="bg-tone-olive-foreground"
                />
              </div>
            </div>

            <div className="flex shrink-0 flex-col items-center gap-3 sm:w-44">
              <div className="relative flex size-24 flex-col items-center justify-center rounded-2xl border border-border bg-card shadow-sm">
                <span className="absolute -top-2 -right-2 flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground">
                  <Award className="size-3.5" />
                </span>
                <Trophy className="size-6 text-foreground" />
                <span className="mt-1 text-[11px] font-bold tracking-wider uppercase tabular-nums">
                  LVL {progress.level.level}
                </span>
              </div>

              <Button
                render={<Link href="/schedule" />}
                className="w-full rounded-xl bg-primary text-xs font-semibold text-primary-foreground"
              >
                Earn More XP
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Deterministic XP Rules Reference */}
        <Card className="rounded-2xl border border-border bg-card py-5 ring-0 lg:col-span-4">
          <CardContent className="space-y-3 px-5 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold">Deterministic XP Rules</h2>
              <StatusBadge label="Server Verified" tone="outline" />
            </div>
            <div className="space-y-2">
              {[
                {
                  label: "Session Done",
                  rule: "1 XP / 2m (min 10) + difficulty/importance + streak bonus",
                },
                {
                  label: "Revision Done",
                  rule: "15 + intervalDays × 2 (up to +43 XP on Day +14)",
                },
                {
                  label: "Quiz Score",
                  rule: "10 base + up to 40 score XP + 15 bonus at 80%+",
                },
                {
                  label: "Daily Goal",
                  rule: `+${DAILY_GOAL_BONUS_XP} XP once/day on crossing ${progress.dailyGoalMinutes}m focus`,
                },
              ].map((item) => (
                <div
                  key={item.label}
                  className="rounded-xl border border-border bg-surface-warm/45 px-3 py-2"
                >
                  <p className="font-bold">{item.label}</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {item.rule}
                  </p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Recharts Daily/Weekly + Syllabus Completion % + Confidence Heatmap */}
      <div ref={chartsAnchorRef} className="min-h-[260px]">
        {mountCharts ? (
          <ProgressCharts
            dailyChart={progress.dailyChart}
            weeklyChart={progress.weeklyChart}
            subjectProgress={progress.subjectProgress}
            confidenceHeatmap={progress.confidenceHeatmap}
            dailyGoalMinutes={progress.dailyGoalMinutes}
          />
        ) : (
          <div aria-hidden="true" className="grid gap-4 lg:grid-cols-2">
            <div className="h-64 animate-pulse rounded-2xl border border-border bg-card/70" />
            <div className="h-64 animate-pulse rounded-2xl border border-border bg-card/70" />
          </div>
        )}
      </div>

      {/* Table-Driven Achievements Catalog */}
      <Card className="rounded-2xl border border-border bg-card py-5 ring-0">
        <CardContent className="space-y-4 px-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-bold">
                Achievement Badges ({earnedCount} / {progress.achievements.length})
              </h2>
              <p className="text-xs text-muted-foreground">
                Table-driven milestones automatically evaluated and persisted when you study
              </p>
            </div>

            <div className="flex items-center gap-1.5 rounded-xl border border-border bg-surface-warm/60 p-1">
              {(
                [
                  { key: "all", label: `All (${progress.achievements.length})` },
                  { key: "earned", label: `Earned (${earnedCount})` },
                  { key: "locked", label: `Locked (${lockedCount})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setFilter(tab.key)}
                  className={cn(
                    "rounded-lg px-3 py-1 text-xs font-medium transition-colors",
                    filter === tab.key
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {filteredAchievements.length === 0 ? (
            <EmptyState
              title="No achievements in this filter"
              description="Complete sessions, spaced revisions, or 80%+ quizzes to unlock milestones."
              actionLabel="Show All"
              onAction={() => setFilter("all")}
            />
          ) : (
            <StaggerGrid className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              {filteredAchievements.map((ach) => {
                const Icon = iconMap[ach.icon];
                return (
                  <StaggerItem key={ach.code} className="h-full">
                    <div
                      className={cn(
                        "flex h-full flex-col justify-between space-y-3 rounded-2xl border p-4 text-xs transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-xs motion-reduce:transform-none motion-reduce:transition-none",
                        ach.unlocked
                          ? "border-tone-sage-foreground/25 bg-tone-sage/35"
                          : "border-border bg-surface-warm/45 opacity-80"
                      )}
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={cn(
                              "flex size-9 items-center justify-center rounded-xl border",
                              ach.unlocked
                                ? "border-primary bg-primary text-primary-foreground"
                                : "border-border bg-card text-muted-foreground"
                            )}
                          >
                            {ach.unlocked ? (
                              <Icon className="size-4" />
                            ) : (
                              <Lock className="size-4" />
                            )}
                          </span>
                          <StatusBadge
                            label={`+${ach.xpReward} XP`}
                            tone={ach.unlocked ? "sage" : "neutral"}
                          />
                        </div>

                        <div>
                          <p className="text-sm font-bold">{ach.title}</p>
                          <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                            {ach.description}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between border-t border-border/60 pt-2 text-[10px]">
                        <span className="font-semibold text-muted-foreground">
                          {ach.requirementHint}
                        </span>
                        {ach.unlocked ? (
                          <span className="inline-flex items-center gap-1 font-bold text-tone-sage-foreground">
                            <CheckCircle2 className="size-3" />
                            Earned
                          </span>
                        ) : (
                          <span className="text-muted-foreground">Locked</span>
                        )}
                      </div>
                    </div>
                  </StaggerItem>
                );
              })}
            </StaggerGrid>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
