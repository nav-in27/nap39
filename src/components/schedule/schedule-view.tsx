"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { m, useReducedMotion } from "framer-motion";
import {
  AlertCircle,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Flame,
  LayoutGrid,
  Loader2,
  Play,
  Share2,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
  Zap,
} from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/empty-state";
import { notifyUnlockedAchievements } from "@/components/shared/achievement-toast";
import { KpiCard } from "@/components/shared/kpi-card";
import {
  AnimatedNumber,
  StaggerGrid,
  StaggerItem,
} from "@/components/shared/motion";
import { StatusBadge } from "@/components/shared/status-badge";
import { useToast } from "@/components/shared/toast-provider";
import {
  fireDayCompleteCelebration,
  fireDoneButtonConfetti,
} from "@/lib/animations/confetti";
import type { StudySessionWithDetails } from "@/lib/db/schedule";
import type { SubjectWithStats, TopicWithSubject } from "@/lib/db/subjects";
import type {
  StudySessionRow,
  StudySessionStatus,
  TopicStatus,
} from "@/lib/db/types";
import {
  formatLocalDateIso,
  type SessionCompletionRewardsResult,
  type UnlockedAchievementSummary,
} from "@/lib/gamification";
import {
  addDaysIso,
  type FullDayPlanResult,
  type PlannedSession,
  type RecalculationResult,
  type RecalculationSummary,
  type StudyPhase,
  type TopicPlannerResult,
} from "@/lib/scheduler";
import {
  PlannerConfigPanel,
  type PlannerFormState,
} from "./planner-config-panel";
import {
  buildHorizonDays,
  buildSafeFullDayPlan,
  buildScheduleKpis,
  buildTimetableMatrixRows,
  buildWeeklyOverviews,
  formatIsoShortLabel,
  formatMinutesLabel,
} from "./schedule-adapters";

type SessionActionKind = "done" | "missed" | "skip" | "planned";

function mapSavedRowsToDetailed(
  rows: StudySessionRow[],
  topics: TopicWithSubject[],
  subjects: SubjectWithStats[],
  topicStatusOverrides?: Map<string, TopicStatus>
): StudySessionWithDetails[] {
  const topicMap = new Map(topics.map((t) => [t.id, t]));
  const subjectExamMap = new Map(subjects.map((s) => [s.id, s.exam_date]));

  return rows.map((row) => {
    const topic = topicMap.get(row.topic_id);
    const subjectId = topic?.subject_id ?? "";
    const statusOverride = topicStatusOverrides?.get(row.topic_id);
    return {
      ...row,
      topicName: topic?.name ?? "Study Topic",
      subjectId,
      subjectName: topic?.subjectName ?? "Subject",
      difficulty: topic?.difficulty ?? 3,
      importance: topic?.importance ?? 3,
      confidence: topic?.confidence ?? 0,
      estimatedMinutes: topic?.estimated_minutes ?? row.planned_minutes,
      topicStatus: statusOverride ?? topic?.status ?? "pending",
      examDate: subjectId ? (subjectExamMap.get(subjectId) ?? null) : null,
    };
  });
}

function buildPhaseMap(sessions: PlannedSession[]): Map<string, StudyPhase> {
  const map = new Map<string, StudyPhase>();
  for (const s of sessions) {
    map.set(`${s.date}:${s.topicId}`, s.phase);
  }
  return map;
}

interface ScheduleViewProps {
  subjects: SubjectWithStats[];
  topics: TopicWithSubject[];
  initialSessions: StudySessionWithDetails[];
  todayDate: string;
  profileXp: number;
  profileStreak: number;
  loadError: string | null;
}

type ScheduleTab = "weekly" | "matrix" | "planner";

const phaseToneMap: Record<StudyPhase, "dark" | "amber" | "crimson"> = {
  learn: "dark",
  revise: "amber",
  practice: "crimson",
};

const DEFAULT_PLANNER_STATE: PlannerFormState = {
  availableHoursPerDay: 4,
  maxSessionMinutes: 90,
  blockedDays: [],
  fullDay: {
    wakeTime: "07:00",
    sleepTime: "23:00",
    collegeBlocks: [
      { start: "09:00", end: "14:00", label: "College Lectures & Lab" },
    ],
    meals: [
      { start: "08:00", end: "08:30", label: "Breakfast" },
      { start: "14:00", end: "14:45", label: "Lunch" },
      { start: "20:00", end: "20:45", label: "Dinner" },
    ],
    commitments: [],
    breakMinutes: 10,
    maxSessionMinutes: 90,
  },
};

export function ScheduleView({
  subjects,
  topics,
  initialSessions,
  todayDate,
  profileXp,
  profileStreak,
  loadError,
}: ScheduleViewProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const reducedMotion = useReducedMotion();

  const [activeTab, setActiveTab] = useState<ScheduleTab>("weekly");
  const [showConfigurator, setShowConfigurator] = useState(
    initialSessions.length === 0
  );
  const [plannerForm, setPlannerForm] = useState<PlannerFormState>(
    DEFAULT_PLANNER_STATE
  );
  const [sessions, setSessions] =
    useState<StudySessionWithDetails[]>(initialSessions);
  const [horizonStart, setHorizonStart] = useState(todayDate);
  const [selectedDate, setSelectedDate] = useState(todayDate);
  const [matrixExpanded, setMatrixExpanded] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [togglingSessionId, setTogglingSessionId] = useState<string | null>(
    null
  );
  const [xp, setXp] = useState(profileXp);
  const [streak, setStreak] = useState(profileStreak);
  const [topicStatusOverrides, setTopicStatusOverrides] = useState<
    Map<string, TopicStatus>
  >(() => new Map());
  const [recalcSummary, setRecalcSummary] =
    useState<RecalculationSummary | null>(null);
  const [lastPlanReport, setLastPlanReport] =
    useState<TopicPlannerResult | null>(null);
  const [phaseOverrides, setPhaseOverrides] = useState<
    Map<string, StudyPhase>
  >(() => new Map());
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [scheduleNotice, setScheduleNotice] = useState<string | null>(null);

  const [shareOpen, setShareOpen] = useState(false);
  const [shareLoading, setShareLoading] = useState(false);
  const [activeShareToken, setActiveShareToken] = useState<string | null>(null);
  const [shareError, setShareError] = useState<string | null>(null);

  const horizonDays = useMemo(
    () =>
      buildHorizonDays({
        startDate: horizonStart,
        todayDate,
        sessions,
        subjects,
        blockedDays: plannerForm.blockedDays,
      }),
    [horizonStart, plannerForm.blockedDays, sessions, subjects, todayDate]
  );

  const fullDayPlan: FullDayPlanResult = useMemo(
    () =>
      buildSafeFullDayPlan(
        sessions,
        todayDate,
        plannerForm.fullDay,
        phaseOverrides
      ),
    [phaseOverrides, plannerForm.fullDay, sessions, todayDate]
  );

  const weeklyOverviews = useMemo(
    () =>
      buildWeeklyOverviews({
        horizonDays,
        fullDayPlan,
      }),
    [fullDayPlan, horizonDays]
  );

  const timetableMatrixRows = useMemo(
    () =>
      buildTimetableMatrixRows({
        weeklyOverviews,
        fullDayPlan,
        fullDayConfig: plannerForm.fullDay,
      }),
    [fullDayPlan, plannerForm.fullDay, weeklyOverviews]
  );

  const kpis = useMemo(
    () =>
      buildScheduleKpis({
        sessions,
        subjects,
        fullDayPlan,
        todayDate,
      }),
    [fullDayPlan, sessions, subjects, todayDate]
  );

  const selectedDaySessions = useMemo(
    () => sessions.filter((s) => s.planned_date === selectedDate),
    [selectedDate, sessions]
  );
  const selectedDayPlaced = useMemo(
    () =>
      (fullDayPlan.dailyTimeline[selectedDate] ?? []).filter(
        (b) => b.kind === "study"
      ),
    [fullDayPlan.dailyTimeline, selectedDate]
  );

  const hasPlanAlerts =
    !bannerDismissed &&
    ((lastPlanReport &&
      (lastPlanReport.droppedTopics.length > 0 ||
        lastPlanReport.compressedTopics.length > 0 ||
        lastPlanReport.warnings.length > 0)) ||
      fullDayPlan.unplacedSessions.length > 0);

  async function handleGenerateSchedule() {
    if (topics.length === 0) {
      const msg =
        subjects.length > 0
          ? `Your subject (${subjects[0].name}) has 0 saved topics yet. Upload & confirm a syllabus or add topics directly before generating a schedule.`
          : "No subjects or topics saved yet. Create a subject and add topics (or upload a syllabus) first.";
      setScheduleNotice(msg);
      showToast({
        variant: "error",
        title: "No saved topics to schedule",
        description: msg,
      });
      return;
    }

    setScheduleNotice(null);
    setIsGenerating(true);
    setBannerDismissed(false);

    try {
      const response = await fetch("/api/schedule/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          availableHoursPerDay: plannerForm.availableHoursPerDay,
          blockedDays: plannerForm.blockedDays,
          todayDate,
          maxSessionMinutes: plannerForm.maxSessionMinutes,
          fullDay: plannerForm.fullDay,
          saveToDb: true,
        }),
      });

      const payload = (await response.json()) as {
        error?: string;
        topicPlan?: TopicPlannerResult;
        savedSessions?: StudySessionRow[];
      };

      if (!response.ok || !payload.topicPlan) {
        throw new Error(payload.error ?? "Could not generate schedule.");
      }

      const savedRows = payload.savedSessions ?? [];
      const preservedPast = sessions.filter(
        (s) => s.status !== "planned" || s.planned_date < todayDate
      );

      const newDetailed = mapSavedRowsToDetailed(
        savedRows,
        topics,
        subjects,
        topicStatusOverrides
      );

      setPhaseOverrides(buildPhaseMap(payload.topicPlan.sessions));
      setLastPlanReport(payload.topicPlan);
      setRecalcSummary(null);
      setSessions([...preservedPast, ...newDetailed]);
      setHorizonStart(todayDate);
      setSelectedDate(newDetailed[0]?.planned_date ?? todayDate);

      if (newDetailed.length === 0) {
        const warningText =
          payload.topicPlan.warnings.join(" ") ||
          "0 sessions could be scheduled under your current exam dates and daily hours.";
        setScheduleNotice(warningText);
      }

      showToast({
        variant: newDetailed.length > 0 ? "success" : "info",
        title:
          newDetailed.length > 0
            ? "Study schedule generated & saved"
            : "0 study blocks scheduled",
        description:
          newDetailed.length > 0
            ? `${newDetailed.length} study blocks scheduled across your active horizon.`
            : payload.topicPlan.warnings[0] ??
              "Check exam dates, topic statuses, or daily study hours.",
      });

      router.refresh();
    } catch (error) {
      showToast({
        variant: "error",
        title: "Schedule generation failed",
        description:
          error instanceof Error ? error.message : "Unexpected server error.",
      });
    } finally {
      setIsGenerating(false);
    }
  }

  async function handleSessionAction(
    session: StudySessionWithDetails,
    action: SessionActionKind,
    triggerElement?: HTMLElement | null
  ) {
    setTogglingSessionId(session.id);

    try {
      const localDate = formatLocalDateIso(new Date());
      const response = await fetch(`/api/schedule/sessions/${session.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          localDate,
          todayDate,
          availableHoursPerDay: plannerForm.availableHoursPerDay,
          blockedDays: plannerForm.blockedDays,
          maxSessionMinutes: plannerForm.maxSessionMinutes,
          fullDay: plannerForm.fullDay,
        }),
      });

      const payload = (await response.json()) as {
        error?: string;
        session?: StudySessionRow;
        rewards?: SessionCompletionRewardsResult;
        unlockedAchievements?: UnlockedAchievementSummary[];
        recalcStartDate?: string;
        recalculation?: RecalculationResult;
        insertedSessions?: StudySessionRow[];
      };

      if (!response.ok || !payload.session) {
        throw new Error(payload.error ?? "Failed to update session.");
      }

      const updatedStatus: StudySessionStatus = payload.session.status;

      if (action === "done") {
        void fireDoneButtonConfetti(triggerElement);
        const daySessionsAfter = sessions
          .filter((item) => item.planned_date === session.planned_date)
          .map((item) =>
            item.id === session.id ? { ...item, status: updatedStatus } : item
          );
        if (
          daySessionsAfter.length > 0 &&
          daySessionsAfter.every((item) => item.status === "done")
        ) {
          void fireDayCompleteCelebration();
        }

        const nextStatusMap = new Map(topicStatusOverrides);
        if (payload.rewards) {
          setXp(payload.rewards.nextXp);
          setStreak(payload.rewards.nextStreak);
          nextStatusMap.set(session.topic_id, payload.rewards.nextTopicStatus);
          setTopicStatusOverrides(nextStatusMap);
        }

        setSessions((prev) =>
          prev.map((item) => {
            if (item.id === session.id) {
              return {
                ...item,
                status: updatedStatus,
                topicStatus:
                  payload.rewards?.nextTopicStatus ?? item.topicStatus,
              };
            }
            if (item.topic_id === session.topic_id && payload.rewards) {
              return {
                ...item,
                topicStatus: payload.rewards.nextTopicStatus,
              };
            }
            return item;
          })
        );

        const goalNote =
          payload.rewards && payload.rewards.dailyGoalBonusXp > 0
            ? ` (includes +${payload.rewards.dailyGoalBonusXp} Daily Goal bonus!)`
            : "";

        const xpNotice =
          payload.rewards && payload.rewards.xpEarned > 0
            ? `+${payload.rewards.xpEarned} XP${goalNote} · ${payload.rewards.nextStreak}d streak · Topic: ${payload.rewards.nextTopicStatus.replace("_", " ")}`
            : `${session.subjectName}: ${session.topicName}`;

        showToast({
          variant: "success",
          title: "Session completed",
          description: xpNotice,
        });
        notifyUnlockedAchievements(showToast, payload.unlockedAchievements);
      } else if (action === "planned") {
        setSessions((prev) =>
          prev.map((item) =>
            item.id === session.id ? { ...item, status: "planned" } : item
          )
        );
        showToast({
          variant: "info",
          title: "Session reset to planned",
          description: `${session.subjectName}: ${session.topicName}`,
        });
      } else if (payload.recalculation) {
        const recalcStart = payload.recalcStartDate ?? todayDate;
        const replacementRows = mapSavedRowsToDetailed(
          payload.insertedSessions ?? [],
          topics,
          subjects,
          topicStatusOverrides
        );

        setSessions((prev) => {
          const kept = prev
            .map((item) =>
              item.id === session.id ? { ...item, status: updatedStatus } : item
            )
            .filter(
              (item) =>
                item.status !== "planned" || item.planned_date < recalcStart
            );
          return [...kept, ...replacementRows];
        });

        setPhaseOverrides(
          buildPhaseMap(payload.recalculation.newPlan.sessions)
        );
        setLastPlanReport(payload.recalculation.newPlan);
        setRecalcSummary(payload.recalculation.summary);
        setBannerDismissed(false);

        showToast({
          variant: action === "missed" ? "error" : "info",
          title:
            action === "missed"
              ? "Session missed — plan recalculated"
              : "Session skipped — plan recalculated",
          description: payload.recalculation.summary.summaryHeadline,
        });
      }

      router.refresh();
    } catch (error) {
      showToast({
        variant: "error",
        title: "Update failed",
        description:
          error instanceof Error ? error.message : "Could not save status.",
      });
    } finally {
      setTogglingSessionId(null);
    }
  }

  function handleExportCsv() {
    if (sessions.length === 0) {
      showToast({
        variant: "info",
        title: "Nothing to export yet",
        description: "Generate a study schedule before exporting.",
      });
      return;
    }

    const header = [
      "Date",
      "Subject",
      "Topic",
      "Planned Minutes",
      "Status",
    ].join(",");
    const rows = sessions.map((s) =>
      [
        s.planned_date,
        `"${s.subjectName.replaceAll('"', '""')}"`,
        `"${s.topicName.replaceAll('"', '""')}"`,
        s.planned_minutes,
        s.status,
      ].join(",")
    );

    const blob = new Blob([[header, ...rows].join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `mot-study-schedule-${todayDate}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function handleToggleSharePanel() {
    const nextOpen = !shareOpen;
    setShareOpen(nextOpen);
    if (!nextOpen) return;

    setShareLoading(true);
    setShareError(null);
    try {
      const res = await fetch("/api/schedule/share");
      const payload = (await res.json()) as {
        error?: string;
        share?: { token: string } | null;
      };
      if (!res.ok) {
        throw new Error(payload.error ?? "Failed to load share status.");
      }
      setActiveShareToken(payload.share?.token ?? null);
    } catch (error) {
      setShareError(
        error instanceof Error ? error.message : "Could not check share link."
      );
    } finally {
      setShareLoading(false);
    }
  }

  async function handleCreateShareLink() {
    setShareLoading(true);
    setShareError(null);
    try {
      const res = await fetch("/api/schedule/share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "My AI Study Plan" }),
      });
      const payload = (await res.json()) as {
        error?: string;
        share?: { token: string };
      };
      if (!res.ok || !payload.share) {
        throw new Error(payload.error ?? "Could not create share link.");
      }
      setActiveShareToken(payload.share.token);
      showToast({
        variant: "success",
        title: "Read-only share link created",
        description: "Anyone with this link can view your study schedule.",
      });
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : "Failed to create share link.";
      setShareError(msg);
      showToast({
        variant: "error",
        title: "Share error",
        description: msg,
      });
    } finally {
      setShareLoading(false);
    }
  }

  async function handleRevokeShareLink() {
    setShareLoading(true);
    setShareError(null);
    try {
      const res = await fetch("/api/schedule/share", { method: "DELETE" });
      const payload = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(payload.error ?? "Could not revoke share link.");
      }
      setActiveShareToken(null);
      showToast({
        variant: "info",
        title: "Share link revoked",
        description: "The previous public link is no longer accessible.",
      });
    } catch (error) {
      setShareError(
        error instanceof Error ? error.message : "Failed to revoke share link."
      );
    } finally {
      setShareLoading(false);
    }
  }

  async function handleCopyShareUrl(sharePath: string) {
    try {
      const fullUrl =
        typeof window !== "undefined"
          ? `${window.location.origin}${sharePath}`
          : sharePath;
      await navigator.clipboard.writeText(fullUrl);
      showToast({
        variant: "success",
        title: "Share URL copied",
        description: fullUrl,
      });
    } catch {
      showToast({
        variant: "info",
        title: "Copy URL manually",
        description: sharePath,
      });
    }
  }

  const selectedDateLabel = formatIsoShortLabel(selectedDate);

  return (
    <div className="space-y-6">
      {/* Header + Mode Switcher */}
      <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[10px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
              SCHEDULING ENGINE &amp; FULL-DAY RHYTHM
            </p>
            <span className="inline-flex items-center gap-1 rounded-full bg-tone-sage px-2 py-0.5 text-[10px] font-semibold text-tone-sage-foreground tabular-nums">
              <Zap className="size-3" />
              <AnimatedNumber value={xp} /> XP
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-tone-amber px-2 py-0.5 text-[10px] font-semibold text-tone-amber-foreground tabular-nums">
              <Flame className="size-3" />
              <AnimatedNumber value={streak} />d streak
            </span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Study Schedule &amp; Timetable
          </h1>
          <p className="max-w-xl text-sm text-muted-foreground">
            Deterministic planner combining exam urgency, difficulty, subject interleaving, spaced 20% revision/practice windows, and your college hours.
          </p>
        </div>

        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-border bg-card p-1.5">
            {[
              {
                key: "weekly" as const,
                label: "Weekly Overview Cards",
                icon: LayoutGrid,
              },
              {
                key: "matrix" as const,
                label: "Full-Day Timetable Matrix",
                icon: Calendar,
              },
              {
                key: "planner" as const,
                label: "Topic Planner",
                icon: Clock,
              },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors",
                    isActive
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  <Icon className="size-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 xl:justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void handleToggleSharePanel()}
              className="rounded-xl bg-card"
            >
              <Share2 className="size-3.5" />
              Share Plan
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              className="rounded-xl bg-card"
            >
              <Download className="size-3.5" />
              Export CSV
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowConfigurator((prev) => !prev)}
              className="rounded-xl bg-surface-warm"
            >
              <SlidersHorizontal className="size-3.5" />
              {showConfigurator ? "Hide Constraints" : "Configure Constraints"}
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isGenerating}
              onClick={handleGenerateSchedule}
              className="rounded-xl bg-primary text-primary-foreground"
            >
              {isGenerating ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Wand2 className="size-3.5" />
              )}
              {isGenerating ? "Generating..." : "Generate & Save Plan"}
            </Button>
          </div>
        </div>
      </div>

      {/* Read-Only Share Link Drawer */}
      {shareOpen && (
        <Card className="rounded-2xl border border-border bg-surface-warm/70 py-4 ring-0">
          <CardContent className="space-y-3 px-5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold">
                  Read-Only Study Plan Share Link
                </h2>
                <p className="text-[11px] text-muted-foreground">
                  Random token URL displaying only subject exam dates and study session blocks. Revocable at any time.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close share panel"
                onClick={() => setShareOpen(false)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-card"
              >
                <X className="size-4" />
              </button>
            </div>

            {shareError && (
              <p className="text-destructive">{shareError}</p>
            )}

            {shareLoading ? (
              <div className="flex items-center gap-2 text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" />
                <span>Checking active share token...</span>
              </div>
            ) : activeShareToken ? (
              <div className="flex flex-wrap items-center gap-2">
                <code className="rounded-xl border border-border bg-card px-3 py-1.5 text-[11px]">
                  /share/{activeShareToken}
                </code>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    void handleCopyShareUrl(`/share/${activeShareToken}`)
                  }
                  className="h-8 rounded-xl bg-card"
                >
                  <Copy className="size-3.5" />
                  Copy Link
                </Button>
                <Button
                  render={<Link href={`/share/${activeShareToken}`} />}
                  size="sm"
                  variant="outline"
                  className="h-8 rounded-xl bg-card"
                >
                  <ExternalLink className="size-3.5" />
                  Preview
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void handleRevokeShareLink()}
                  className="h-8 rounded-xl border-destructive/30 bg-card text-destructive hover:bg-tone-crimson/20"
                >
                  <Trash2 className="size-3.5" />
                  Revoke Link
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                size="sm"
                onClick={() => void handleCreateShareLink()}
                className="rounded-xl bg-primary text-primary-foreground"
              >
                <Share2 className="size-3.5" />
                Generate Read-Only Share Link
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      {/* Load Error Banner */}
      {loadError && (
        <Card className="rounded-2xl border border-destructive/30 bg-tone-crimson/20 py-4 ring-0">
          <CardContent className="flex items-start gap-3 px-5 text-xs">
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
            <div>
              <p className="font-bold text-destructive">
                Unable to load saved schedule data
              </p>
              <p className="mt-0.5 text-muted-foreground">{loadError}</p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Actionable Missing Topics / Zero-Session Guidance Above Configurator */}
      {(topics.length === 0 || scheduleNotice) && (
        <Card className="rounded-2xl border border-amber-700/30 bg-tone-amber/65 py-4 ring-0">
          <CardContent className="flex flex-col gap-3 px-5 text-xs text-tone-amber-foreground sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              <div className="space-y-1">
                <p className="font-bold">
                  {topics.length === 0
                    ? subjects.length > 0
                      ? `${subjects[0].name} has 0 saved topics yet`
                      : "Add a subject & topics to generate a schedule"
                    : "Schedule check"}
                </p>
                <p className="leading-relaxed opacity-90">
                  {scheduleNotice ??
                    (subjects.length > 0
                      ? `The scheduler builds daily blocks from saved topics. If you uploaded a syllabus on Upload & Extraction, make sure you clicked "Confirm & Save Topics", or add topics directly to ${subjects[0].name}.`
                      : "Create a subject with an exam date and add topics (or upload & save a syllabus PDF/DOCX) before generating your study timetable.")}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Button
                render={<Link href="/upload" />}
                size="sm"
                className="rounded-xl bg-primary text-xs text-primary-foreground"
              >
                <Upload className="size-3.5" />
                Upload &amp; Save Syllabus
              </Button>
              <Button
                render={
                  <Link
                    href={
                      subjects.length > 0
                        ? `/subjects/${subjects[0].id}`
                        : "/subjects"
                    }
                  />
                }
                variant="outline"
                size="sm"
                className="rounded-xl bg-card text-xs text-foreground"
              >
                {subjects.length > 0
                  ? `Add Topics to ${subjects[0].name}`
                  : "Create Subject"}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Planner Configurator Drawer / Card */}
      {showConfigurator && (
        <PlannerConfigPanel
          value={plannerForm}
          todayDate={todayDate}
          topicCount={topics.length}
          isGenerating={isGenerating}
          onChange={setPlannerForm}
          onGenerate={handleGenerateSchedule}
        />
      )}

      {/* Automatic Recalculation Summary Banner */}
      {recalcSummary && !bannerDismissed && (
        <Card className="rounded-2xl border border-amber-700/25 bg-surface-warm py-4 ring-0">
          <CardContent className="flex flex-col gap-3 px-5 lg:flex-row lg:items-start lg:justify-between">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-card text-tone-amber-foreground">
                <Wand2 className="size-4" />
              </span>
              <div className="space-y-1.5 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge
                    label={
                      recalcSummary.triggerReason === "skip"
                        ? "Skipped & Recalculated"
                        : "Missed & Recalculated"
                    }
                    tone="amber"
                  />
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    From {recalcSummary.recalcStartDate} ·{" "}
                    {recalcSummary.newPlannedMinutes}m scheduled
                  </span>
                </div>

                <p className="font-semibold leading-relaxed">
                  {recalcSummary.summaryHeadline}
                </p>

                <ul className="list-disc space-y-1 pl-4 text-muted-foreground">
                  {recalcSummary.explanationLines.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>

                {recalcSummary.subjectDeltas.some(
                  (d) => d.deltaMinutes !== 0
                ) && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {recalcSummary.subjectDeltas
                      .filter((d) => d.previousMinutes > 0 || d.newMinutes > 0)
                      .map((d) => (
                        <StatusBadge
                          key={d.subjectId}
                          label={`${d.subjectName}: ${d.previousMinutes}m → ${d.newMinutes}m`}
                          tone={d.deltaMinutes < 0 ? "amber" : "outline"}
                        />
                      ))}
                  </div>
                )}
              </div>
            </div>

            <button
              type="button"
              aria-label="Dismiss recalculation summary"
              onClick={() => setBannerDismissed(true)}
              className="self-end rounded-lg p-1.5 text-muted-foreground hover:bg-card lg:self-start"
            >
              <X className="size-4" />
            </button>
          </CardContent>
        </Card>
      )}

      {/* Schedule Compression / Dropped / Overflow Report Banner */}
      {!recalcSummary && hasPlanAlerts && (
        <Card className="rounded-2xl border border-amber-700/20 bg-tone-amber/55 py-4 ring-0">
          <CardContent className="flex flex-col gap-3 px-5 lg:flex-row lg:items-start lg:justify-between">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-card text-tone-amber-foreground">
                <Sparkles className="size-4" />
              </span>
              <div className="space-y-1.5 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge label="Capacity Notice" tone="amber" />
                  {lastPlanReport && lastPlanReport.compressedTopics.length > 0 && (
                    <StatusBadge
                      label={`${lastPlanReport.compressedTopics.length} Compressed`}
                      tone="outline"
                    />
                  )}
                  {lastPlanReport && lastPlanReport.droppedTopics.length > 0 && (
                    <StatusBadge
                      label={`${lastPlanReport.droppedTopics.length} Dropped`}
                      tone="crimson"
                    />
                  )}
                  {fullDayPlan.unplacedSessions.length > 0 && (
                    <StatusBadge
                      label={`${fullDayPlan.unplacedSessions.length} Full-Day Overflow`}
                      tone="amber"
                    />
                  )}
                </div>

                {lastPlanReport?.warnings.map((warning) => (
                  <p key={warning} className="leading-relaxed">
                    {warning}
                  </p>
                ))}

                {lastPlanReport && lastPlanReport.droppedTopics.length > 0 && (
                  <p className="leading-relaxed text-muted-foreground">
                    <strong className="text-foreground">Dropped topics:</strong>{" "}
                    {lastPlanReport.droppedTopics
                      .map(
                        (d) =>
                          `${d.subjectName}: ${d.topicName} (${d.plannedMinutesDropped}m)`
                      )
                      .join(" · ")}
                  </p>
                )}

                {lastPlanReport &&
                  lastPlanReport.compressedTopics.length > 0 && (
                    <p className="leading-relaxed text-muted-foreground">
                      <strong className="text-foreground">
                        Compressed to fit exam deadline:
                      </strong>{" "}
                      {lastPlanReport.compressedTopics
                        .map(
                          (c) =>
                            `${c.topicName} (${c.originalMinutes}m → ${c.scheduledMinutes}m)`
                        )
                        .join(" · ")}
                    </p>
                  )}

                {fullDayPlan.unplacedSessions.length > 0 && (
                  <p className="leading-relaxed text-muted-foreground">
                    <strong className="text-foreground">
                      Daily time-block overflow:
                    </strong>{" "}
                    Requested daily study hours exceed today&apos;s free blocks ({(fullDayPlan.totalFreeMinutesPerDay / 60).toFixed(1)}h free). Lower daily study hours or adjust wake/sleep/commitments.
                  </p>
                )}
              </div>
            </div>

            <button
              type="button"
              aria-label="Dismiss capacity notice"
              onClick={() => setBannerDismissed(true)}
              className="self-end rounded-lg p-1.5 text-muted-foreground hover:bg-card lg:self-start"
            >
              <X className="size-4" />
            </button>
          </CardContent>
        </Card>
      )}

      {/* No Topics Empty State */}
      {topics.length === 0 ? (
        <Card className="rounded-2xl border border-dashed border-border bg-card/80 py-10 ring-0">
          <CardContent className="flex flex-col items-center justify-center gap-4 text-center">
            <EmptyState
              title="No subjects or topics to schedule yet"
              description="Upload a course syllabus or manually add a subject with an exam date and study topics before running the scheduler."
            />
            <div className="flex flex-wrap justify-center gap-2">
              <Button
                render={<Link href="/upload" />}
                size="sm"
                className="rounded-xl bg-primary text-primary-foreground"
              >
                <Upload className="size-3.5" />
                Upload Syllabus
              </Button>
              <Button
                render={<Link href="/subjects" />}
                variant="outline"
                size="sm"
                className="rounded-xl bg-card"
              >
                Add Subject Manually
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : sessions.length === 0 ? (
        <EmptyState
          title="Ready to build your personalized study timetable"
          description="Set your daily study hours, blocked days, and college commitments above, then click Generate & Save Plan."
          actionLabel={isGenerating ? "Generating..." : "Generate Study Plan"}
          onAction={handleGenerateSchedule}
        />
      ) : (
        <>
          {/* KPI Summary Row */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {kpis.map((metric) => (
              <KpiCard key={metric.id} metric={metric} />
            ))}
          </div>

          {/* 7-Day Target Horizon Strip */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-bold tracking-wider uppercase">
                  7-DAY TARGET HORIZON
                </span>
                <span className="text-muted-foreground tabular-nums">
                  · {horizonStart} → {addDaysIso(horizonStart, 6)}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setHorizonStart(addDaysIso(horizonStart, -7))}
                  className="h-7 rounded-lg bg-card px-2 text-xs"
                >
                  <ChevronLeft className="size-3.5" />
                  Prev
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setHorizonStart(todayDate);
                    setSelectedDate(todayDate);
                  }}
                  className="h-7 rounded-lg bg-card px-2.5 text-xs"
                >
                  Today
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setHorizonStart(addDaysIso(horizonStart, 7))}
                  className="h-7 rounded-lg bg-card px-2 text-xs"
                >
                  Next
                  <ChevronRight className="size-3.5" />
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
              {horizonDays.map((day) => {
                const isSelected = selectedDate === day.date;
                const hasExam = day.examSubjects.length > 0;
                return (
                  <button
                    key={day.date}
                    type="button"
                    onClick={() => setSelectedDate(day.date)}
                    className={cn(
                      "flex flex-col justify-between rounded-2xl border p-3 text-left transition-all",
                      isSelected
                        ? "border-primary bg-primary text-primary-foreground shadow-sm"
                        : hasExam
                          ? "border-destructive/40 bg-card text-foreground"
                          : "border-border bg-card hover:border-ring/60"
                    )}
                  >
                    <div className="flex items-center justify-between gap-1 text-[10px] font-semibold">
                      <span>{day.dayShort}</span>
                      {day.isToday ? (
                        <StatusBadge
                          label="TODAY"
                          tone={isSelected ? "outline" : "dark"}
                          className={cn(
                            "h-4 px-1.5 text-[9px]",
                            isSelected &&
                              "border-white/20 bg-white/15 text-white"
                          )}
                        />
                      ) : hasExam ? (
                        <StatusBadge
                          label="EXAM"
                          tone="crimson"
                          className="h-4 px-1.5 text-[9px]"
                        />
                      ) : day.isBlocked ? (
                        <StatusBadge
                          label="BLOCKED"
                          tone="amber"
                          className="h-4 px-1.5 text-[9px]"
                        />
                      ) : (
                        <span className="opacity-70">{day.monthShort}</span>
                      )}
                    </div>

                    <p className="mt-1 text-xl font-bold tabular-nums">
                      {day.dateNum}
                    </p>

                    <div className="mt-2 flex items-center justify-between text-[11px]">
                      <span
                        className={cn(
                          "truncate",
                          hasExam && !isSelected
                            ? "font-semibold text-destructive"
                            : isSelected
                              ? "text-primary-foreground/85"
                              : "text-muted-foreground"
                        )}
                      >
                        {day.sessionCount === 0
                          ? day.isBlocked
                            ? "Off Day"
                            : "Open"
                          : `${day.sessionCount} ${day.sessionCount === 1 ? "block" : "blocks"}`}
                      </span>
                      {day.totalMinutes > 0 && (
                        <span className="font-semibold tabular-nums">
                          {day.hoursLabel}
                        </span>
                      )}
                    </div>

                    <div
                      className={cn(
                        "mt-2 h-1 w-full rounded-full",
                        hasExam
                          ? "bg-destructive"
                          : isSelected
                            ? "bg-white/40"
                            : day.totalMinutes > 0
                              ? "bg-primary/25"
                              : "bg-muted"
                      )}
                    />
                  </button>
                );
              })}
            </div>
          </section>

          {/* Weekly Overview Cards */}
          {activeTab === "weekly" && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="text-xs font-semibold">
                    Daily Study &amp; Commitment Cards
                  </span>
                  <StatusBadge
                    label={`${sessions.length} Saved Study Blocks`}
                    tone="amber"
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setMatrixExpanded((prev) => !prev)}
                  className="rounded-xl bg-card"
                >
                  {matrixExpanded
                    ? "Hide Full-Day Matrix"
                    : "Expand Full-Day Matrix"}
                </Button>
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                {weeklyOverviews.map((dayCard) => {
                  const studyBlocks = dayCard.blocks.filter(
                    (b) => b.kind === "study"
                  );
                  return (
                    <Card
                      key={dayCard.date}
                      onClick={() => setSelectedDate(dayCard.date)}
                      className={cn(
                        "cursor-pointer overflow-hidden rounded-2xl border bg-card p-0 ring-0 transition-colors",
                        selectedDate === dayCard.date
                          ? "border-primary"
                          : "border-border hover:border-ring/50"
                      )}
                    >
                      <div className="flex h-full flex-col sm:flex-row">
                        <div
                          className={cn(
                            "flex shrink-0 flex-row items-center justify-between px-4 py-3 sm:w-24 sm:flex-col sm:justify-center sm:py-5",
                            dayCard.isToday
                              ? "bg-primary text-primary-foreground"
                              : "bg-surface-warm text-foreground"
                          )}
                        >
                          <span className="text-base font-extrabold tracking-wide">
                            {dayCard.dayShort}
                          </span>
                          <span className="text-[11px] opacity-75">
                            {dayCard.dateLabel}
                          </span>
                        </div>

                        <div className="flex flex-1 flex-col justify-center gap-2 p-4">
                          {dayCard.examNames.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {dayCard.examNames.map((exam) => (
                                <StatusBadge
                                  key={exam}
                                  label={`EXAM: ${exam}`}
                                  tone="crimson"
                                />
                              ))}
                            </div>
                          )}

                          {studyBlocks.length === 0 ? (
                            <p className="text-xs text-muted-foreground">
                              {dayCard.isBlocked
                                ? "Blocked rest day — no sessions scheduled."
                                : "No planned study blocks on this day."}
                            </p>
                          ) : (
                            <div className="space-y-2">
                              {studyBlocks.slice(0, 4).map((block) => (
                                <div
                                  key={block.id}
                                  className="flex items-center justify-between gap-2 text-xs"
                                >
                                  <div className="min-w-0">
                                    <span className="font-bold">
                                      {block.subjectName}
                                    </span>{" "}
                                    <span className="text-muted-foreground">
                                      · {block.topicName}
                                    </span>
                                    <div className="text-[11px] text-muted-foreground tabular-nums">
                                      {block.startTime} – {block.endTime} (
                                      {block.durationMinutes}m)
                                    </div>
                                  </div>
                                  {block.phase && (
                                    <StatusBadge
                                      label={block.phase}
                                      tone={phaseToneMap[block.phase]}
                                    />
                                  )}
                                </div>
                              ))}
                              {studyBlocks.length > 4 && (
                                <p className="text-[11px] text-muted-foreground">
                                  +{studyBlocks.length - 4} more blocks
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </Card>
                  );
                })}
              </div>
            </section>
          )}

          {/* Full-Day Timetable Matrix */}
          {((activeTab === "weekly" && matrixExpanded) ||
            activeTab === "matrix") && (
            <section
              aria-label="Full-Day Timetable Matrix"
              className="rounded-3xl border border-border/70 bg-[#dfe2d7]/75 px-4 py-6 shadow-[0_1px_3px_rgba(34,31,26,0.04)] sm:px-8 sm:py-8 dark:bg-surface-warm/75"
            >
              <div className="flex flex-col items-center gap-1.5 text-center">
                <h2 className="font-serif text-3xl italic tracking-tight text-[#4c513e] sm:text-[34px] dark:text-foreground">
                  study schedule
                </h2>
                <p className="text-[11px] font-semibold tracking-[0.2em] text-[#757464] uppercase dark:text-muted-foreground">
                  {horizonDays[0]?.monthShort ?? ""}{" "}
                  {horizonDays[0]?.dateNum ?? ""} –{" "}
                  {horizonDays[horizonDays.length - 1]?.monthShort ?? ""}{" "}
                  {horizonDays[horizonDays.length - 1]?.dateNum ?? ""} · FOCUS:{" "}
                  {selectedDateLabel.dayShort} {selectedDateLabel.dateNum}
                </p>
              </div>

              <div className="mt-5 rounded-[28px] bg-[#edefe8]/95 px-3 py-5 shadow-[0_1px_2px_rgba(34,31,26,0.03)] sm:px-7 sm:py-7 dark:bg-card/90">
                <div className="overflow-x-auto pb-1">
                  <div className="min-w-[780px]">
                    {/* Day Capsule Headers */}
                    <div className="grid grid-cols-[108px_repeat(7,minmax(92px,1fr))] items-center gap-x-2 pb-4">
                      <div />
                      {weeklyOverviews.map((day) => {
                        const isSelected = selectedDate === day.date;
                        return (
                          <button
                            key={day.date}
                            type="button"
                            onClick={() => setSelectedDate(day.date)}
                            className={cn(
                              "flex flex-col items-center justify-center rounded-full px-3 py-2 text-center transition-[transform,background-color,box-shadow] duration-150 hover:-translate-y-[0.5px] active:scale-[0.98]",
                              isSelected
                                ? "bg-primary text-primary-foreground ring-2 ring-primary/30 ring-offset-2 ring-offset-[#edefe8] dark:ring-offset-card"
                                : "bg-[#494c3b] text-[#f5f3ec] hover:bg-[#3c3f30] dark:bg-tone-olive dark:text-tone-olive-foreground"
                            )}
                          >
                            <span className="text-xs leading-none font-bold tracking-[0.06em] uppercase">
                              {day.dayShort}
                            </span>
                            <span className="mt-0.5 text-[9px] leading-none font-medium tracking-wider opacity-80">
                              {day.dateLabel}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Time-Aligned Rows with Continuous Vertical Divider */}
                    {timetableMatrixRows.length === 0 ? (
                      <p className="py-6 text-center text-xs text-muted-foreground">
                        No timetable slots available. Adjust your wake/sleep window in Configure Constraints.
                      </p>
                    ) : (
                      <div>
                        {timetableMatrixRows.map((row) => (
                          <div
                            key={row.id}
                            className="grid grid-cols-[108px_repeat(7,minmax(92px,1fr))] items-stretch gap-x-2"
                          >
                            <div className="flex items-center justify-center border-r border-[#8d8d7a]/55 py-2.5 pr-3 text-xs font-medium text-[#2c2c23] tabular-nums sm:text-[13px] dark:border-border dark:text-foreground/90">
                              {row.timeLabel}
                            </div>

                            {row.cells.map((cell) => {
                              const isSelectedCol = selectedDate === cell.date;
                              return (
                                <button
                                  key={`${row.id}-${cell.date}`}
                                  type="button"
                                  title={cell.tooltip}
                                  onClick={() => setSelectedDate(cell.date)}
                                  className={cn(
                                    "flex min-h-[44px] flex-col items-center justify-center rounded-lg px-1.5 py-2 text-center transition-colors hover:bg-black/[0.035] dark:hover:bg-white/[0.04]"
                                  )}
                                >
                                  {cell.kind === "study" ? (
                                    <>
                                      <span
                                        className={cn(
                                          "line-clamp-2 text-[11px] leading-tight font-bold tracking-[0.04em] text-[#26251d] uppercase dark:text-foreground",
                                          isSelectedCol && "underline decoration-[#494c3b]/45 underline-offset-2",
                                          cell.isContinuation && "opacity-65"
                                        )}
                                      >
                                        {cell.primaryLabel}
                                      </span>
                                      {!cell.isContinuation &&
                                        cell.secondaryLabel && (
                                          <span className="mt-0.5 line-clamp-1 text-[10px] leading-tight text-muted-foreground">
                                            {cell.secondaryLabel}
                                          </span>
                                        )}
                                    </>
                                  ) : cell.kind === "college" ? (
                                    <span className="line-clamp-2 text-[11px] font-semibold tracking-[0.04em] text-[#494c3b] uppercase dark:text-tone-sage-foreground">
                                      {cell.primaryLabel}
                                    </span>
                                  ) : cell.kind === "commitment" ? (
                                    <span className="line-clamp-2 text-[11px] font-semibold tracking-[0.03em] text-tone-amber-foreground">
                                      {cell.primaryLabel}
                                    </span>
                                  ) : cell.kind === "meal" ? (
                                    <span className="line-clamp-1 text-[11px] font-medium text-muted-foreground">
                                      {cell.primaryLabel}
                                    </span>
                                  ) : (
                                    <span className="text-[11px] font-medium tracking-[0.06em] text-[#757566] uppercase dark:text-muted-foreground/70">
                                      {cell.primaryLabel}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Selected Day Topic-Wise Sessions */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold">
                  {selectedDateLabel.dayShort}, {selectedDateLabel.monthShort}{" "}
                  {selectedDateLabel.dateNum} Study Blocks
                </h2>
                <StatusBadge
                  label={`${selectedDaySessions.length} Scheduled Sessions`}
                  tone="sage"
                />
              </div>
              <span className="text-xs text-muted-foreground">
                Mark Done (XP + streak), Missed, or Skip to update &amp; recalculate
              </span>
            </div>

            {selectedDaySessions.length === 0 ? (
              <EmptyState
                title="No sessions planned on this date"
                description="Select another highlighted day in the 7-day horizon strip or adjust blocked days and regenerate your schedule."
              />
            ) : (
              <StaggerGrid key={selectedDate} className="space-y-3">
                {selectedDaySessions.map((session, idx) => {
                  const placedBlock = selectedDayPlaced[idx];
                  const isDone = session.status === "done";
                  const isMissed = session.status === "missed";
                  const isSkipped = session.status === "rescheduled";
                  const isBusy = togglingSessionId === session.id;
                  const phase = placedBlock?.phase ?? "learn";

                  const statusBadgeLabel = isDone
                    ? "Completed"
                    : isMissed
                      ? "Missed"
                      : isSkipped
                        ? "Skipped"
                        : "Planned";
                  const statusBadgeTone = isDone
                    ? "sage"
                    : isMissed
                      ? "crimson"
                      : isSkipped
                        ? "amber"
                        : "neutral";

                  return (
                    <StaggerItem key={session.id}>
                      <m.div
                        animate={{ opacity: isDone ? 0.86 : 1 }}
                        transition={{ duration: reducedMotion ? 0.14 : 0.24 }}
                      >
                        <Card
                          className={cn(
                            "rounded-2xl border py-4 ring-0 transition-[border-color,background-color] duration-200",
                            isDone
                              ? "border-tone-sage-foreground/25 bg-tone-sage/20"
                              : "border-border bg-card"
                          )}
                        >
                          <CardContent className="flex flex-col gap-3 px-5 sm:flex-row sm:items-center sm:justify-between">
                            <div className="flex min-w-0 items-start gap-3">
                              <m.span
                                animate={
                                  isDone
                                    ? reducedMotion
                                      ? { opacity: 1 }
                                      : { scale: [0.6, 1.18, 1] }
                                    : { scale: 1 }
                                }
                                transition={{ duration: reducedMotion ? 0.14 : 0.24 }}
                                className={cn(
                                  "mt-1 flex size-5 shrink-0 items-center justify-center rounded-md border",
                                  isDone
                                    ? "border-primary bg-primary text-primary-foreground"
                                    : isMissed
                                      ? "border-destructive bg-tone-crimson/30 text-destructive"
                                      : isSkipped
                                        ? "border-amber-700/40 bg-tone-amber/60 text-tone-amber-foreground"
                                        : "border-border bg-surface-warm/60 text-muted-foreground"
                                )}
                              >
                                {isDone ? (
                                  <Check className="size-3.5" />
                                ) : isMissed ? (
                                  <X className="size-3.5" />
                                ) : isSkipped ? (
                                  <SkipForward className="size-3" />
                                ) : (
                                  <Clock className="size-3" />
                                )}
                              </m.span>
                          <div className="min-w-0 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <StatusBadge
                                label={session.subjectName}
                                tone="outline"
                              />
                              <StatusBadge
                                label={phase.toUpperCase()}
                                tone={phaseToneMap[phase]}
                              />
                              <StatusBadge
                                label={statusBadgeLabel}
                                tone={statusBadgeTone}
                              />
                              <span className="text-muted-foreground tabular-nums">
                                {placedBlock
                                  ? `${placedBlock.startTime} – ${placedBlock.endTime}`
                                  : formatMinutesLabel(session.planned_minutes)}
                              </span>
                            </div>
                            <h3
                              className={cn(
                                "text-sm font-bold",
                                (isDone || isSkipped) &&
                                  "line-through opacity-65"
                              )}
                            >
                              {session.topicName}
                            </h3>
                            <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-muted-foreground">
                              <StatusBadge
                                label={`${session.planned_minutes} mins`}
                                tone="neutral"
                              />
                              <span>
                                Topic: {session.topicStatus.replace("_", " ")} · Difficulty {session.difficulty}/5 · Confidence {session.confidence}/5
                              </span>
                              {session.confidence >= 1 &&
                                session.confidence <= 2 && (
                                  <StatusBadge
                                    label="Weak Topic Boost"
                                    tone="amber"
                                  />
                                )}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap shrink-0 items-center gap-1.5 self-end sm:self-center">
                          <Button
                            type="button"
                            size="sm"
                            variant={isDone ? "secondary" : "default"}
                            disabled={isBusy || isDone}
                            onClick={(e) =>
                              handleSessionAction(
                                session,
                                "done",
                                e.currentTarget
                              )
                            }
                            className="h-8 rounded-xl px-2.5 text-xs"
                          >
                            {isBusy ? (
                              <Loader2 className="size-3 animate-spin" />
                            ) : (
                              <Check className="size-3" />
                            )}
                            Done
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isBusy || isMissed}
                            onClick={() =>
                              handleSessionAction(session, "missed")
                            }
                            className="h-8 rounded-xl border-destructive/30 bg-card px-2.5 text-xs text-destructive hover:bg-tone-crimson/20"
                          >
                            <X className="size-3" />
                            Missed
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isBusy || isSkipped}
                            onClick={() => handleSessionAction(session, "skip")}
                            className="h-8 rounded-xl bg-card px-2.5 text-xs"
                          >
                            <SkipForward className="size-3" />
                            Skip
                          </Button>
                          <Button
                            render={<Link href={`/study/${session.topic_id}`} />}
                            variant="outline"
                            size="sm"
                            className="h-8 rounded-xl bg-surface-warm/70 px-2.5 text-xs"
                          >
                            <Sparkles className="size-3" />
                            Notes &amp; Quiz
                          </Button>
                          <Button
                            render={
                              <Link href={`/subjects/${session.subjectId}`} />
                            }
                            variant="outline"
                            size="sm"
                            className="h-8 rounded-xl bg-card px-2.5 text-xs"
                          >
                            <Play className="size-3 fill-current" />
                            Subject
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                      </m.div>
                    </StaggerItem>
                  );
                })}
              </StaggerGrid>
            )}
          </section>
        </>
      )}
    </div>
  );
}
