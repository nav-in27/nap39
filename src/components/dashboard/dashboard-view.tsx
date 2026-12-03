"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  GraduationCap,
  Loader2,
  MoreHorizontal,
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trophy,
} from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { KpiCard } from "@/components/shared/kpi-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { EmptyState } from "@/components/shared/empty-state";
import { notifyUnlockedAchievements } from "@/components/shared/achievement-toast";
import { StudyHeroArt } from "@/components/dashboard/study-hero-art";
import {
  AnimatedProgressBar,
  StaggerGrid,
  StaggerItem,
} from "@/components/shared/motion";
import { useToast } from "@/components/shared/toast-provider";
import { SWR_KEYS, useInvalidateStudyCaches } from "@/lib/swr/use-study-data";
import type { StudySessionWithDetails } from "@/lib/db/schedule";
import type { SubjectWithStats, TopicWithSubject } from "@/lib/db/subjects";
import type { TopicStatus } from "@/lib/db/types";
import type { UnlockedAchievementSummary } from "@/lib/gamification";
import type { DashboardData, KpiMetric } from "@/lib/mock";
import {
  addDaysIso,
  parseIsoDateUtc,
  type RevisionWithTopicContext,
  type WeakTopicReport,
} from "@/lib/scheduler";

interface DashboardViewProps {
  data: DashboardData;
  userName: string;
  profileXp: number;
  profileStreak: number;
  subjects: SubjectWithStats[];
  topics: TopicWithSubject[];
  sessions: StudySessionWithDetails[];
  initialDueRevisions: RevisionWithTopicContext[];
  weakTopics: WeakTopicReport[];
  todayDate: string;
  loadError?: string | null;
}

type TopicFilterTab = "pending" | "high" | "done";

function daysUntil(dateStr: string | null, todayDate: string): number | null {
  if (!dateStr) return null;
  const today = new Date(`${todayDate}T00:00:00Z`);
  const target = new Date(`${dateStr}T00:00:00Z`);
  return Math.ceil(
    (target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
  );
}

export function DashboardView({
  data,
  userName,
  profileXp,
  profileStreak,
  subjects,
  topics: initialTopics,
  sessions,
  initialDueRevisions,
  weakTopics,
  todayDate,
  loadError = null,
}: DashboardViewProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const invalidateStudyCaches = useInvalidateStudyCaches();

  const [activeTab, setActiveTab] = useState<TopicFilterTab>("pending");
  const [topics, setTopics] = useState<TopicWithSubject[]>(initialTopics);
  const [dueRevisions, setDueRevisions] =
    useState<RevisionWithTopicContext[]>(initialDueRevisions);
  const [busyRevisionId, setBusyRevisionId] = useState<string | null>(null);
  const [busyTopicId, setBusyTopicId] = useState<string | null>(null);

  const firstName = userName.split(/\s+/)[0] || "Student";

  const completedTopics = useMemo(
    () =>
      topics.filter((t) => t.status === "done" || t.status === "revised"),
    [topics]
  );
  const pendingTopics = useMemo(
    () =>
      topics.filter(
        (t) => t.status === "pending" || t.status === "in_progress"
      ),
    [topics]
  );

  const filteredTopics = useMemo(() => {
    if (activeTab === "done") return completedTopics;
    if (activeTab === "high") {
      return pendingTopics.filter((t) => t.importance >= 4);
    }
    return pendingTopics;
  }, [activeTab, completedTopics, pendingTopics]);

  const upcomingSubjects = useMemo(
    () =>
      subjects.filter((s) => {
        const d = daysUntil(s.exam_date, todayDate);
        return d !== null && d >= 0;
      }),
    [subjects, todayDate]
  );
  const primarySubject = upcomingSubjects[0] ?? subjects[0] ?? null;
  const nextSubject = upcomingSubjects[1] ?? subjects[1] ?? null;
  const primaryDaysLeft = primarySubject
    ? daysUntil(primarySubject.exam_date, todayDate)
    : null;

  const liveKpis: KpiMetric[] = useMemo(() => {
    const total = topics.length;
    const done = completedTopics.length;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    const plannedHrs = (
      topics.reduce((acc, t) => acc + t.estimated_minutes, 0) / 60
    ).toFixed(1);
    const doneSessionsCount = sessions.filter((s) => s.status === "done").length;

    return [
      {
        ...data.kpis[0],
        value: plannedHrs,
        unit: "hrs queued",
        helper: `${subjects.length} subject${subjects.length === 1 ? "" : "s"} tracked`,
        helperRight: `${pct}%`,
        progressPercent: pct,
      },
      {
        ...data.kpis[1],
        label: "Study Streak & XP",
        value: `${profileStreak}`,
        unit: "days",
        helper: `${profileXp} total XP`,
        helperRight: `${doneSessionsCount} sessions done`,
      },
      {
        ...data.kpis[2],
        value: String(done),
        unit: `/ ${total}`,
        helper: "Topic mastery",
        helperRight: `${pct}%`,
        progressPercent: pct,
      },
      {
        ...data.kpis[3],
        value: String(total),
        unit: "topics",
        helper: `${dueRevisions.length} rev due · ${weakTopics.length} weak`,
        helperRight: `${completedTopics.length} completed`,
      },
    ];
  }, [
    completedTopics.length,
    data.kpis,
    dueRevisions.length,
    profileStreak,
    profileXp,
    sessions,
    subjects.length,
    topics,
    weakTopics.length,
  ]);

  const liveRemainingTime = useMemo(() => {
    const doneMinutes = sessions
      .filter((s) => s.status === "done")
      .reduce((sum, s) => sum + s.planned_minutes, 0);
    const plannedMinutes = sessions
      .filter((s) => s.status === "planned")
      .reduce((sum, s) => sum + s.planned_minutes, 0);
    const missedMinutes = sessions
      .filter((s) => s.status === "missed")
      .reduce((sum, s) => sum + s.planned_minutes, 0);

    const topicFallbackMinutes = topics.reduce(
      (sum, t) => sum + t.estimated_minutes,
      0
    );
    const completedTopicMinutes = completedTopics.reduce(
      (sum, t) => sum + t.estimated_minutes,
      0
    );

    const completedHours =
      sessions.length > 0 ? doneMinutes / 60 : completedTopicMinutes / 60;
    const totalTargetHours =
      sessions.length > 0
        ? (doneMinutes + plannedMinutes) / 60
        : topicFallbackMinutes / 60;
    const leftHours = Math.max(0, totalTargetHours - completedHours);

    return {
      completedHours,
      leftHours: Number(leftHours.toFixed(1)),
      targetHours: Number(totalTargetHours.toFixed(1)),
      segments: [
        {
          label: "Completed",
          detail: `${(doneMinutes / 60).toFixed(1)}h`,
          tone: "muted" as const,
        },
        {
          label: "Planned",
          detail: `${(plannedMinutes / 60).toFixed(1)}h`,
          tone: "amber" as const,
        },
        {
          label: "Missed",
          detail: `${(missedMinutes / 60).toFixed(1)}h`,
          tone: "muted" as const,
        },
      ],
    };
  }, [completedTopics, sessions, topics]);

  const liveWeeklyAnalytics = useMemo(() => {
    const weekdayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const minutesByDate = new Map<string, number>();
    for (const session of sessions) {
      const prev = minutesByDate.get(session.planned_date) ?? 0;
      minutesByDate.set(session.planned_date, prev + session.planned_minutes);
    }

    const days = Array.from({ length: 7 }, (_, idx) => {
      const iso = addDaysIso(todayDate, idx - 6);
      const dt = parseIsoDateUtc(iso);
      const dayLabel = weekdayNames[dt.getUTCDay()] ?? iso.slice(5);
      const hrs = Number(((minutesByDate.get(iso) ?? 0) / 60).toFixed(1));
      return {
        day: dayLabel,
        fullDay: iso,
        hours: hrs,
        isProjected: false,
      };
    });

    const maxHours = Math.max(...days.map((d) => d.hours), 0);
    const bars = days.map((d) => ({
      ...d,
      isPeak: maxHours > 0 && d.hours === maxHours,
    }));

    const totalHrs = days.reduce((sum, d) => sum + d.hours, 0);
    const peak = bars.find((d) => d.isPeak);

    return {
      bars,
      totalHours: `${totalHrs.toFixed(1)}h this week`,
      dailyAvg: `Avg ${(totalHrs / 7).toFixed(1)}h / day`,
      peakDay: peak ? `Peak: ${peak.day} (${peak.hours}h)` : "No sessions yet",
    };
  }, [sessions, todayDate]);

  const liveAiSuggestion = useMemo(() => {
    if (weakTopics.length > 0) {
      const top = weakTopics[0];
      return {
        badge: "Weak Topic Focus",
        title: "Priority Action",
        body: `Revisit "${top.name}" (${top.subjectName}) — current confidence is ${top.confidence}/5. Open flashcards or take a 5-question quiz.`,
      };
    }
    if (dueRevisions.length > 0) {
      const nextRev = dueRevisions[0];
      return {
        badge: `${dueRevisions.length} Due Today`,
        title: "Spaced Repetition",
        body: `Complete your Day +${nextRev.intervalDays} review for "${nextRev.topicName}" to keep retention sharp.`,
      };
    }
    if (primarySubject && primaryDaysLeft !== null && primaryDaysLeft >= 0) {
      return {
        badge: `${primaryDaysLeft}d to Exam`,
        title: "Exam Readiness",
        body: `Generate or update your study sessions in Schedule for ${primarySubject.name} (${primarySubject.completedTopics}/${primarySubject.totalTopics} topics done).`,
      };
    }
    return {
      badge: "Getting Started",
      title: "Next Step",
      body: "Create a subject and upload a syllabus PDF to auto-extract units, topics, and an adaptive exam schedule.",
    };
  }, [dueRevisions, primaryDaysLeft, primarySubject, weakTopics]);

  async function toggleTopicDone(topic: TopicWithSubject) {
    const isDone = topic.status === "done" || topic.status === "revised";
    const nextStatus: TopicStatus = isDone ? "pending" : "done";
    const previousStatus = topic.status;

    setTopics((prev) =>
      prev.map((item) =>
        item.id === topic.id ? { ...item, status: nextStatus } : item
      )
    );
    setBusyTopicId(topic.id);

    try {
      const res = await fetch(`/api/topics/${topic.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const payload = (await res.json().catch(() => null)) as {
        topic?: TopicWithSubject;
        createdRevisionsCount?: number;
        unlockedAchievements?: UnlockedAchievementSummary[];
        error?: string;
      } | null;
      if (!res.ok || !payload?.topic) {
        throw new Error(payload?.error ?? "Could not update topic status.");
      }

      setTopics((prev) =>
        prev.map((item) =>
          item.id === topic.id
            ? { ...item, status: payload.topic!.status }
            : item
        )
      );
      const revNote =
        nextStatus === "done" && (payload.createdRevisionsCount ?? 0) > 0
          ? `${topic.name} — +1, +3, +7, +14 day revisions scheduled`
          : topic.name;
      showToast({
        variant: "success",
        title: nextStatus === "done" ? "Topic completed" : "Topic reopened",
        description: revNote,
      });
      notifyUnlockedAchievements(showToast, payload.unlockedAchievements);
      invalidateStudyCaches([SWR_KEYS.topics, SWR_KEYS.subjects, SWR_KEYS.sessions]);
      router.refresh();
    } catch (error) {
      setTopics((prev) =>
        prev.map((item) =>
          item.id === topic.id ? { ...item, status: previousStatus } : item
        )
      );
      showToast({
        variant: "error",
        title: "Update Failed",
        description:
          error instanceof Error ? error.message : "Could not update topic.",
      });
    } finally {
      setBusyTopicId(null);
    }
  }

  async function handleCompleteRevision(rev: RevisionWithTopicContext) {
    const previousDue = dueRevisions;
    const previousTopics = topics;
    setDueRevisions((prev) => prev.filter((item) => item.id !== rev.id));
    setBusyRevisionId(rev.id);
    try {
      const res = await fetch(`/api/revisions/${rev.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ done: true }),
      });
      const payload = (await res.json().catch(() => null)) as {
        error?: string;
        topicPromotedToRevised?: boolean;
        xpEarned?: number;
        unlockedAchievements?: UnlockedAchievementSummary[];
      } | null;

      if (!res.ok) {
        throw new Error(payload?.error ?? "Could not complete revision.");
      }

      if (payload?.topicPromotedToRevised) {
        setTopics((prev) =>
          prev.map((t) =>
            t.id === rev.topicId ? { ...t, status: "revised" } : t
          )
        );
      }

      showToast({
        variant: "success",
        title: `Day +${rev.intervalDays} revision completed`,
        description:
          payload?.xpEarned && payload.xpEarned > 0
            ? `${rev.topicName} (+${payload.xpEarned} XP)`
            : rev.topicName,
      });
      notifyUnlockedAchievements(showToast, payload?.unlockedAchievements);
      router.refresh();
    } catch (error) {
      setDueRevisions(previousDue);
      setTopics(previousTopics);
      showToast({
        variant: "error",
        title: "Revision update failed",
        description:
          error instanceof Error ? error.message : "Could not complete revision.",
      });
    } finally {
      setBusyRevisionId(null);
    }
  }

  const remainingRatio =
    liveRemainingTime.targetHours > 0
      ? liveRemainingTime.completedHours / liveRemainingTime.targetHours
      : 0;
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - remainingRatio);
  const maxBarHours = Math.max(
    ...liveWeeklyAnalytics.bars.map((b) => b.hours),
    1
  );

  return (
    <div className="space-y-6">
      {loadError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-destructive/25 bg-tone-crimson p-4 text-xs text-tone-crimson-foreground"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {/* Hero Row */}
      <div className="grid gap-5 xl:grid-cols-12">
        <Card className="rounded-2xl border border-border bg-card py-5 ring-0 xl:col-span-7">
          <CardContent className="flex flex-col gap-5 px-5 sm:flex-row sm:items-center">
            <StudyHeroArt label={data.hero.imageLabel} />

            <div className="min-w-0 flex-1 space-y-3">
              <StatusBadge
                label={data.hero.tag}
                tone="amber"
                dot
                className="bg-surface-warm text-surface-sand-foreground"
              />
              <div className="space-y-1.5">
                <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
                  Welcome back, {firstName}!{" "}
                  <span aria-hidden="true" className="text-amber-500">
                    ✨
                  </span>
                </h1>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {topics.length > 0
                    ? `You have ${completedTopics.length} of ${topics.length} syllabus topics completed across ${subjects.length} active subject${subjects.length === 1 ? "" : "s"}.`
                    : "Create your first exam subject and add syllabus topics to kick off your study plan."}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <Button
                  render={<Link href="/subjects" />}
                  className="h-9.5 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
                >
                  <Play className="size-3.5 fill-current" />
                  Manage Subjects &amp; Topics
                </Button>
                <Button
                  render={<Link href="/schedule" />}
                  variant="outline"
                  className="h-9.5 rounded-xl bg-surface-warm/60 px-4 text-xs font-medium"
                >
                  <SlidersHorizontal className="size-3.5" />
                  {data.hero.secondaryAction}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border border-border bg-surface-warm/65 py-5 ring-0 xl:col-span-5">
          <CardContent className="flex h-full flex-col justify-between gap-4 px-5">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <p className="inline-flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                  <Clock className="size-3" />
                  {data.milestone.eyebrow}
                </p>
                <h2 className="text-lg font-bold leading-snug">
                  {primarySubject
                    ? primarySubject.name
                    : "No upcoming exam added yet"}
                </h2>
                <p className="text-xs text-muted-foreground">
                  {primarySubject?.exam_date
                    ? `Exam Date: ${primarySubject.exam_date} · ${primarySubject.completedTopics}/${primarySubject.totalTopics} topics ready`
                    : "Add a subject with an exam date to start tracking your countdown."}
                </p>
              </div>
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground">
                <GraduationCap className="size-4.5" />
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              {[
                {
                  value:
                    primaryDaysLeft !== null && primaryDaysLeft >= 0
                      ? primaryDaysLeft
                      : "—",
                  label: "DAYS",
                },
                {
                  value: primarySubject ? primarySubject.totalTopics : 0,
                  label: "TOPICS",
                },
                {
                  value: primarySubject ? primarySubject.completedTopics : 0,
                  label: "DONE",
                },
              ].map((unit) => (
                <div
                  key={unit.label}
                  className="rounded-xl border border-border bg-card px-3 py-3 text-center shadow-2xs"
                >
                  <p className="text-xl font-bold tracking-tight tabular-nums sm:text-2xl">
                    {unit.value}
                  </p>
                  <p className="mt-0.5 text-[9px] font-semibold tracking-wider text-muted-foreground uppercase">
                    {unit.label}
                  </p>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between gap-2 rounded-xl border border-border/80 bg-card/80 px-3 py-2 text-xs">
              <span className="flex items-center gap-2 truncate text-muted-foreground">
                <span className="size-1.5 shrink-0 rounded-full bg-amber-600" />
                <span className="truncate font-medium text-foreground">
                  {nextSubject
                    ? `Next: ${nextSubject.name}`
                    : "Open Subjects to add or inspect courses"}
                </span>
              </span>
              <Link
                href={primarySubject ? `/subjects/${primarySubject.id}` : "/subjects"}
                className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-foreground hover:bg-accent"
              >
                {primarySubject ? "Inspect →" : "+ Add"}
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 4 KPI Cards */}
      <section aria-label="Study key performance metrics">
        <StaggerGrid className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {liveKpis.map((metric) => (
            <StaggerItem key={metric.id} className="h-full">
              <KpiCard metric={metric} />
            </StaggerItem>
          ))}
        </StaggerGrid>
      </section>

      {/* Main Content Columns */}
      <div className="grid gap-5 xl:grid-cols-12">
        {/* Left Column: Subjects Snapshot + Real Priority Topics */}
        <div className="space-y-5 xl:col-span-8">
          <Card className="rounded-2xl border border-border bg-card py-5 ring-0">
            <CardContent className="space-y-4 px-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold">Your Subjects</h2>
                  <p className="text-xs text-muted-foreground">
                    Real subjects saved in your Supabase workspace
                  </p>
                </div>
                <Button
                  render={<Link href="/subjects" />}
                  variant="outline"
                  size="sm"
                  className="rounded-xl text-xs"
                >
                  <Plus className="size-3.5" />
                  Add / Manage Subjects
                </Button>
              </div>

              {subjects.length === 0 ? (
                <EmptyState
                  title="No subjects added yet"
                  description="Create your first subject with an exam date to start adding topics."
                />
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {subjects.slice(0, 4).map((subject) => {
                    const pct =
                      subject.totalTopics > 0
                        ? Math.round(
                            (subject.completedTopics / subject.totalTopics) * 100
                          )
                        : 0;
                    return (
                      <Link
                        key={subject.id}
                        href={`/subjects/${subject.id}`}
                        className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-surface-warm/45 p-3.5 transition-colors hover:border-ring/60"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold">
                              {subject.name}
                            </p>
                            <p className="mt-0.5 text-[11px] text-muted-foreground">
                              {subject.exam_date
                                ? `Exam: ${subject.exam_date}`
                                : "No exam date"}
                            </p>
                          </div>
                          <BookOpen className="size-4 shrink-0 text-muted-foreground" />
                        </div>
                        <div className="space-y-1">
                          <div className="flex justify-between text-[11px] text-muted-foreground">
                            <span>
                              {subject.completedTopics}/{subject.totalTopics} topics
                            </span>
                            <span className="font-semibold text-foreground tabular-nums">
                              {pct}%
                            </span>
                          </div>
                          <AnimatedProgressBar
                            percent={pct}
                            trackClassName="h-1.5 bg-card"
                          />
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="rounded-2xl border border-border bg-card py-5 ring-0">
            <CardContent className="space-y-4 px-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-base font-bold">Your Priority Topics</h2>
                  <p className="text-xs text-muted-foreground">
                    Live topics from your subjects — check off items as you study
                  </p>
                </div>

                <div className="inline-flex w-fit items-center gap-1 rounded-xl border border-border bg-muted/60 p-1">
                  {[
                    {
                      key: "pending" as const,
                      label: `Active (${pendingTopics.length})`,
                    },
                    {
                      key: "high" as const,
                      label: "High Importance",
                    },
                    {
                      key: "done" as const,
                      label: `Done (${completedTopics.length})`,
                    },
                  ].map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setActiveTab(tab.key)}
                      className={cn(
                        "rounded-lg px-2.5 py-1 text-xs font-medium transition-colors",
                        activeTab === tab.key
                          ? "bg-primary text-primary-foreground shadow-2xs"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredTopics.length === 0 ? (
                <EmptyState
                  title={
                    topics.length === 0
                      ? "No study topics yet"
                      : "No topics in this filter"
                  }
                  description={
                    topics.length === 0
                      ? "Open a subject to add topics manually."
                      : "Switch tabs to inspect other topics."
                  }
                  actionLabel={
                    topics.length === 0 ? "Go to Subjects" : "Show Active Topics"
                  }
                  onAction={() => {
                    if (topics.length === 0) {
                      router.push("/subjects");
                    } else {
                      setActiveTab("pending");
                    }
                  }}
                />
              ) : (
                <div className="space-y-2.5">
                  {filteredTopics.slice(0, 6).map((topic) => {
                    const isDone =
                      topic.status === "done" || topic.status === "revised";
                    const importanceLabel =
                      topic.importance >= 4
                        ? "High Priority"
                        : topic.importance === 3
                          ? "Medium Priority"
                          : "Low Priority";
                    const priorityTone =
                      topic.importance >= 4
                        ? "dark"
                        : topic.importance === 3
                          ? "amber"
                          : "neutral";

                    return (
                      <div
                        key={topic.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-3.5 transition-colors hover:border-ring/50"
                      >
                        <div className="flex min-w-0 items-start gap-3">
                          <input
                            type="checkbox"
                            checked={isDone}
                            disabled={busyTopicId === topic.id}
                            onChange={() => void toggleTopicDone(topic)}
                            aria-label={`Mark ${topic.name} complete`}
                            className="mt-0.5 size-4 shrink-0 rounded border-border accent-primary"
                          />
                          <div className="min-w-0 space-y-1">
                            <p
                              className={cn(
                                "truncate text-sm font-semibold",
                                isDone && "text-muted-foreground line-through"
                              )}
                            >
                              {topic.name}
                            </p>
                            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                              <StatusBadge
                                label={topic.subjectName}
                                tone="amber"
                              />
                              <span className="inline-flex items-center gap-1">
                                <Clock className="size-3" />
                                {topic.estimated_minutes}m · Diff{" "}
                                {topic.difficulty}/5
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <Button
                            render={<Link href={`/study/${topic.id}`} />}
                            variant="outline"
                            size="sm"
                            className="h-7 rounded-lg bg-surface-warm/70 px-2 text-[11px]"
                          >
                            <BookOpen className="size-3" />
                            Notes &amp; Quiz
                          </Button>
                          <StatusBadge
                            label={importanceLabel}
                            tone={priorityTone}
                          />
                          <Link
                            href={`/subjects/${topic.subject_id}`}
                            aria-label={`Open ${topic.subjectName}`}
                            className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                          >
                            <ChevronRight className="size-4" />
                          </Link>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Spaced Repetition Due Today */}
          <Card className="rounded-2xl border border-border bg-card py-5 ring-0">
            <CardContent className="space-y-3.5 px-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold">
                    Revision Due Today (+1 / +3 / +7 / +14 Days)
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Spaced repetition reminders triggered when topics are marked Done
                  </p>
                </div>
                <StatusBadge
                  label={`${dueRevisions.length} due today`}
                  tone={dueRevisions.length > 0 ? "amber" : "sage"}
                />
              </div>

              {dueRevisions.length === 0 ? (
                <p className="rounded-xl bg-muted/50 px-3.5 py-3 text-xs text-muted-foreground">
                  All caught up! Mark any topic Done to automatically schedule +1, +3, +7, and +14 day revision reminders.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {dueRevisions.map((rev) => {
                    const isOverdue = rev.dueDate < todayDate;
                    const isBusy = busyRevisionId === rev.id;
                    return (
                      <div
                        key={rev.id}
                        className="flex flex-col gap-3 rounded-xl border border-border bg-surface-warm/50 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <StatusBadge
                              label={rev.subjectName}
                              tone="outline"
                            />
                            <StatusBadge
                              label={`Day +${rev.intervalDays}`}
                              tone="amber"
                            />
                            {isOverdue && (
                              <StatusBadge label="Overdue" tone="crimson" />
                            )}
                            <span className="text-[11px] text-muted-foreground tabular-nums">
                              Due {rev.dueDate}
                            </span>
                          </div>
                          <p className="truncate text-sm font-semibold">
                            {rev.topicName}
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <Button
                            render={<Link href={`/study/${rev.topicId}`} />}
                            variant="outline"
                            size="sm"
                            className="h-8 rounded-xl bg-card text-xs"
                          >
                            <BookOpen className="size-3.5" />
                            Review Deck &amp; Quiz
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => void handleCompleteRevision(rev)}
                            className="h-8 rounded-xl bg-primary text-xs text-primary-foreground"
                          >
                            {isBusy ? (
                              <Loader2 className="size-3.5 animate-spin" />
                            ) : (
                              <Check className="size-3.5" />
                            )}
                            Mark Revised
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Weak Topics - Study Again */}
          <Card className="rounded-2xl border border-border bg-card py-5 ring-0">
            <CardContent className="space-y-3.5 px-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold">
                    Weak Topics — Study Again
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Topics with low quiz confidence that automatically receive priority in your scheduler
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge
                    label={`${weakTopics.length} flagged`}
                    tone={weakTopics.length > 0 ? "crimson" : "sage"}
                  />
                  {weakTopics.length > 0 && (
                    <Button
                      render={<Link href="/schedule" />}
                      variant="outline"
                      size="sm"
                      className="h-8 rounded-xl bg-card text-xs"
                    >
                      <Calendar className="size-3.5" />
                      Re-plan in Schedule
                    </Button>
                  )}
                </div>
              </div>

              {weakTopics.length === 0 ? (
                <p className="rounded-xl bg-muted/50 px-3.5 py-3 text-xs text-muted-foreground">
                  No weak topics detected yet. Take a 5-question topic quiz to measure confidence and uncover gaps.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {weakTopics.slice(0, 5).map((weak) => (
                    <div
                      key={weak.id}
                      className="flex flex-col gap-3 rounded-xl border border-amber-700/20 bg-tone-amber/35 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <StatusBadge
                            label={weak.subjectName}
                            tone="outline"
                          />
                          <StatusBadge
                            label={`Confidence ${weak.confidence}/5`}
                            tone="crimson"
                          />
                          <span className="text-[11px] text-muted-foreground">
                            {weak.weakReason}
                          </span>
                        </div>
                        <p className="truncate text-sm font-bold">
                          {weak.name}
                        </p>
                      </div>

                      <Button
                        render={<Link href={`/study/${weak.id}`} />}
                        size="sm"
                        className="h-8 shrink-0 rounded-xl bg-primary text-xs text-primary-foreground"
                      >
                        <RotateCcw className="size-3.5" />
                        Study &amp; Quiz Again
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="rounded-2xl border border-border bg-card py-5 ring-0">
            <CardContent className="space-y-3.5 px-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold">
                    Recently Completed Topics
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Topics marked Done or Revised
                  </p>
                </div>
                <StatusBadge
                  label={`${completedTopics.length} completed`}
                  tone="sage"
                />
              </div>

              {completedTopics.length === 0 ? (
                <p className="rounded-xl bg-muted/50 px-3.5 py-3 text-xs text-muted-foreground">
                  No completed topics yet. Check off a topic above once you finish studying it.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {completedTopics.slice(0, 4).map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-warm/50 px-3.5 py-3"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <CheckCircle2 className="size-4.5 shrink-0 text-tone-sage-foreground" />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-muted-foreground line-through">
                            {item.name}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {item.subjectName} · {item.estimated_minutes}m
                          </p>
                        </div>
                      </div>
                      <StatusBadge label={item.status} tone="sage" />
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right Column (Study pacing visuals retained cleanly) */}
        <div className="space-y-5 xl:col-span-4">
          <Card className="rounded-2xl border border-border bg-card py-5 ring-0">
            <CardContent className="space-y-4 px-5">
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-base font-bold">Remaining Study Time</h2>
                  <p className="text-xs text-muted-foreground">
                    Daily pacing tracker
                  </p>
                </div>
                <Link
                  href="/schedule"
                  aria-label="Open schedule"
                  className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
                >
                  <MoreHorizontal className="size-4" />
                </Link>
              </div>

              <div className="flex items-center justify-between gap-4 py-1">
                <div className="relative flex size-28 shrink-0 items-center justify-center">
                  <svg className="size-28 -rotate-90" viewBox="0 0 104 104">
                    <circle
                      cx="52"
                      cy="52"
                      r={radius}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="9"
                      className="text-muted"
                    />
                    <circle
                      cx="52"
                      cy="52"
                      r={radius}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="9"
                      strokeDasharray={circumference}
                      strokeDashoffset={strokeDashoffset}
                      strokeLinecap="round"
                      className="text-tone-olive"
                    />
                  </svg>
                  <div className="absolute text-center">
                    <p className="text-xl font-bold leading-none tabular-nums">
                      {liveRemainingTime.leftHours}
                    </p>
                    <p className="mt-1 text-[9px] font-semibold tracking-wider text-muted-foreground uppercase">
                      HRS LEFT
                    </p>
                  </div>
                </div>

                <div className="flex-1 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                      <span className="size-2 rounded-full bg-tone-olive" />
                      Completed
                    </span>
                    <span className="font-semibold tabular-nums">
                      {liveRemainingTime.completedHours.toFixed(1)} hrs
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                      <span className="size-2 rounded-full bg-surface-sand" />
                      Remaining
                    </span>
                    <span className="font-semibold tabular-nums">
                      {liveRemainingTime.leftHours.toFixed(1)} hrs
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                      <span className="size-2 rounded-full bg-muted-foreground/40" />
                      Target Total
                    </span>
                    <span className="font-semibold tabular-nums">
                      {liveRemainingTime.targetHours.toFixed(1)} hrs
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-[10px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                  SESSION BREAKDOWN
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {liveRemainingTime.segments.map((seg) => (
                    <div
                      key={seg.label}
                      className={cn(
                        "rounded-xl border border-border px-2.5 py-2 text-center",
                        seg.tone === "amber"
                          ? "bg-tone-amber/70 text-tone-amber-foreground"
                          : "bg-muted/60"
                      )}
                    >
                      <p className="text-[10px] font-medium text-muted-foreground">
                        {seg.label}
                      </p>
                      <p className="mt-0.5 text-xs font-bold">{seg.detail}</p>
                    </div>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="rounded-2xl border border-border bg-card py-5 ring-0">
            <CardContent className="space-y-4 px-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold">Weekly Study Analytics</h2>
                  <p className="text-xs text-muted-foreground">
                    Logged &amp; planned hours per day
                  </p>
                </div>
                <StatusBadge
                  label={liveWeeklyAnalytics.totalHours}
                  tone="neutral"
                />
              </div>

              <div className="flex h-36 items-end justify-between gap-2 pt-5">
                {liveWeeklyAnalytics.bars.map((bar, idx) => {
                  const heightPercent = Math.round(
                    (bar.hours / maxBarHours) * 100
                  );

                  return (
                    <div
                      key={`${bar.day}-${idx}`}
                      className="flex flex-1 flex-col items-center gap-1.5"
                    >
                      <div className="relative flex h-24 w-full items-end justify-center">
                        {bar.isPeak && (
                          <span className="absolute -top-6 rounded-md bg-primary px-1.5 py-0.5 text-[9px] font-semibold text-primary-foreground">
                            Peak
                          </span>
                        )}
                        <div
                          className={cn(
                            "w-full max-w-7 rounded-t-lg transition-all",
                            bar.isPeak
                              ? "bg-primary"
                              : bar.isProjected
                                ? "border border-dashed border-border bg-muted/60"
                                : "bg-surface-sand/65"
                          )}
                          style={{ height: `${heightPercent}%` }}
                          title={`${bar.fullDay}: ${bar.hours}h`}
                        />
                      </div>
                      <span className="text-[10px] font-medium text-muted-foreground">
                        {bar.day}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-between border-t border-border pt-3 text-[11px] text-muted-foreground">
                <span>{liveWeeklyAnalytics.dailyAvg}</span>
                <span className="inline-flex items-center gap-1 font-medium text-foreground">
                  <Trophy className="size-3 text-tone-amber-foreground" />
                  {liveWeeklyAnalytics.peakDay}
                </span>
              </div>
            </CardContent>
          </Card>

          <Card className="rounded-2xl border border-border bg-surface-warm py-4 ring-0">
            <CardContent className="flex items-start gap-3 px-4">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-border bg-card text-foreground">
                <Sparkles className="size-4" />
              </span>
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-bold tracking-wider uppercase">
                    {liveAiSuggestion.title}
                  </span>
                  <StatusBadge label={liveAiSuggestion.badge} tone="sage" />
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {liveAiSuggestion.body}
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
