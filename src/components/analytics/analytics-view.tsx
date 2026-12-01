"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Award,
  Calendar,
  CheckCircle2,
  Download,
  Flame,
  Lightbulb,
  Plus,
  RefreshCw,
  Zap,
} from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { KpiCard } from "@/components/shared/kpi-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { PageSkeleton } from "@/components/shared/page-skeleton";
import type { AnalyticsData } from "@/lib/mock";

interface AnalyticsViewProps {
  data: AnalyticsData;
}

export function AnalyticsView({ data }: AnalyticsViewProps) {
  const [objectives, setObjectives] = useState(data.consistency.objectives);
  const [isRecalculating, setIsRecalculating] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  function toggleObjective(id: string) {
    setObjectives((prev) =>
      prev.map((obj) => (obj.id === id ? { ...obj, done: !obj.done } : obj))
    );
  }

  function handleRecalculate() {
    setIsRecalculating(true);
    setTimeout(() => {
      setIsRecalculating(false);
      setActionNotice("Analytics recalculated against mock telemetry.");
    }, 350);
  }

  if (isRecalculating) {
    return <PageSkeleton />;
  }

  const maxDayHours = Math.max(
    ...data.dailyChart.days.map((d) => d.deepFocus + d.reviewDrills),
    6
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-[10px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
            <span>{data.eyebrow}</span>
            <StatusBadge label={data.modelVersion} tone="sage" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            {data.title}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="rounded-xl bg-card"
          >
            <Calendar className="size-3.5" />
            {data.weekLabel}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleRecalculate}
            className="rounded-xl bg-card"
          >
            <RefreshCw className="size-3.5" />
            Recalculate Metrics
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() =>
              setActionNotice(
                "PDF Report export preview ready (Stage 3 mock mode)."
              )
            }
            className="rounded-xl bg-primary text-primary-foreground"
          >
            <Download className="size-3.5" />
            Export PDF Report
          </Button>
        </div>
      </div>

      {actionNotice && (
        <div className="rounded-xl border border-border bg-tone-sage px-4 py-2 text-xs font-medium text-tone-sage-foreground">
          {actionNotice}
        </div>
      )}

      {/* 4 KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {data.kpis.map((metric) => (
          <KpiCard key={metric.id} metric={metric} />
        ))}
      </div>

      {/* Middle Row: Stacked Bar Chart + Consistency */}
      <div className="grid gap-5 xl:grid-cols-12">
        <Card className="rounded-2xl border border-border bg-card py-5 ring-0 xl:col-span-8">
          <CardContent className="space-y-5 px-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h2 className="text-base font-bold">{data.dailyChart.title}</h2>
                <p className="text-xs text-muted-foreground">
                  {data.dailyChart.subtitle}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2.5 rounded-xs bg-primary" />
                  Deep Focus
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2.5 rounded-xs bg-surface-sand" />
                  Review &amp; Drills
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-0.5 w-3 border-t-2 border-dashed border-muted-foreground" />
                  Target ({data.dailyChart.targetHours}h)
                </span>
              </div>
            </div>

            {/* Stacked Bar Area */}
            <div className="relative pt-8">
              {/* Target Line */}
              <div
                className="pointer-events-none absolute inset-x-0 border-t border-dashed border-muted-foreground/45"
                style={{
                  bottom: `${Math.round((data.dailyChart.targetHours / maxDayHours) * 190) + 34}px`,
                }}
              >
                <span className="absolute -top-4 right-2 text-[10px] font-medium text-muted-foreground">
                  {data.dailyChart.targetHours}h Target
                </span>
              </div>

              <div className="grid grid-cols-7 items-end gap-2 sm:gap-4">
                {data.dailyChart.days.map((day) => {
                  const total = day.deepFocus + day.reviewDrills;
                  const deepHeight = Math.round(
                    (day.deepFocus / maxDayHours) * 190
                  );
                  const drillHeight = Math.round(
                    (day.reviewDrills / maxDayHours) * 190
                  );

                  return (
                    <div
                      key={day.day}
                      className="flex flex-col items-center gap-2"
                    >
                      <div className="relative flex h-[196px] w-full max-w-12 flex-col items-center justify-end">
                        {day.isToday && (
                          <StatusBadge
                            label="Today"
                            tone="amber"
                            className="mb-1.5"
                          />
                        )}
                        <div
                          className={cn(
                            "flex w-full flex-col overflow-hidden rounded-t-xl",
                            day.isToday &&
                              "ring-2 ring-tone-sage-foreground/50 ring-offset-2 ring-offset-card"
                          )}
                        >
                          <div
                            className="w-full bg-surface-sand"
                            style={{ height: `${drillHeight}px` }}
                            title={`${day.day} Review & Drills: ${day.reviewDrills}h`}
                          />
                          <div
                            className={cn(
                              "w-full",
                              day.isToday ? "bg-tone-olive" : "bg-primary"
                            )}
                            style={{ height: `${deepHeight}px` }}
                            title={`${day.day} Deep Focus: ${day.deepFocus}h`}
                          />
                        </div>
                      </div>
                      <div className="text-center">
                        <p className="text-xs font-semibold">{day.day}</p>
                        <p className="text-[11px] text-muted-foreground tabular-nums">
                          {total.toFixed(1)}h
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col gap-2 rounded-xl border border-border bg-surface-warm/70 px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between">
              <span className="flex items-center gap-2 font-medium">
                <Zap className="size-3.5 text-tone-amber-foreground" />
                {data.dailyChart.projectionTitle}
              </span>
              <span className="text-muted-foreground">
                {data.dailyChart.projectionRecommendation}
              </span>
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border border-border bg-card py-5 ring-0 xl:col-span-4">
          <CardContent className="flex h-full flex-col justify-between gap-4 px-5">
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold">
                    Consistency &amp; Velocity
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Circadian adherence and cognitive discipline track
                  </p>
                </div>
                <Award className="size-4 text-muted-foreground" />
              </div>

              <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-surface-warm/65 p-3.5">
                <div className="flex items-center gap-3">
                  <span className="flex size-10 items-center justify-center rounded-xl bg-tone-amber text-tone-amber-foreground">
                    <Flame className="size-5" />
                  </span>
                  <div>
                    <p className="text-lg font-bold leading-none">
                      {data.consistency.streakDays}{" "}
                      <span className="text-xs font-medium">Days Active</span>
                    </p>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      Current streak record
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-[9px] font-semibold tracking-wider text-muted-foreground uppercase">
                    MILESTONE
                  </p>
                  <p className="text-xs font-semibold">
                    {data.consistency.milestoneHint}
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium">Circadian Regularity Score</span>
                  <span className="font-bold tabular-nums">
                    {data.consistency.circadianScore}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  <div className="h-full w-[94%] rounded-full bg-primary" />
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {data.consistency.varianceNote}
                </p>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                    WEEKLY OBJECTIVES
                  </span>
                  <StatusBadge
                    label={data.consistency.completedCountLabel}
                    tone="neutral"
                  />
                </div>
                <div className="space-y-2">
                  {objectives.map((obj) => (
                    <label
                      key={obj.id}
                      className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2 text-xs"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <input
                          type="checkbox"
                          checked={obj.done}
                          onChange={() => toggleObjective(obj.id)}
                          className="size-3.5 shrink-0 rounded accent-primary"
                        />
                        <span
                          className={cn(
                            "truncate",
                            obj.done && "text-muted-foreground line-through"
                          )}
                        >
                          {obj.label}
                        </span>
                      </span>
                      <span className="shrink-0 font-semibold text-muted-foreground tabular-nums">
                        {obj.progress}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-border pt-3 text-[11px] text-muted-foreground">
              <span>{data.consistency.updatedLabel}</span>
              <Link
                href="/rewards"
                className="font-semibold text-foreground hover:underline"
              >
                View Milestones →
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Bottom Row: Subject Readiness + Cognitive Window */}
      <div className="grid gap-5 xl:grid-cols-12">
        <Card className="rounded-2xl border border-border bg-card py-5 ring-0 xl:col-span-7">
          <CardContent className="space-y-4 px-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-bold">
                  Subject-Wise Progress &amp; Exam Readiness
                </h2>
                <p className="text-xs text-muted-foreground">
                  Curriculum pacing benchmarked against final examination calendar
                </p>
              </div>
              <StatusBadge
                label={`${data.subjectReadiness.length} Core Modules`}
                tone="neutral"
              />
            </div>

            <div className="space-y-3">
              {data.subjectReadiness.map((sub) => (
                <div
                  key={sub.id}
                  className="space-y-3 rounded-2xl border border-border bg-surface-warm/35 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge label={sub.code} tone="dark" />
                        <h3 className="text-sm font-bold">{sub.name}</h3>
                      </div>
                      <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Calendar className="size-3.5 text-destructive" />
                        {sub.examMeta}
                      </p>
                    </div>

                    <div className="text-right">
                      <StatusBadge
                        label={sub.readinessLabel}
                        tone={sub.readinessTone}
                      />
                      <p className="mt-1 text-lg font-bold tabular-nums">
                        {sub.percent}%
                      </p>
                    </div>
                  </div>

                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${sub.percent}%` }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                      <Lightbulb className="size-3.5 text-tone-amber-foreground" />
                      {sub.focusVector}
                    </span>
                    <Button
                      render={<Link href="/schedule" />}
                      variant="outline"
                      size="sm"
                      className="h-7 rounded-xl bg-card text-xs"
                    >
                      <Plus className="size-3" />
                      Add Focus Block
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border border-border bg-card py-5 ring-0 xl:col-span-5">
          <CardContent className="flex h-full flex-col justify-between gap-4 px-5">
            <div className="space-y-4">
              <div>
                <h2 className="text-base font-bold">
                  Cognitive Window Distribution
                </h2>
                <p className="text-xs text-muted-foreground">
                  Real-time mental energy and cognitive load mapping
                </p>
              </div>

              <div className="flex flex-col items-center gap-5 sm:flex-row">
                <div className="relative flex size-28 shrink-0 items-center justify-center">
                  <svg className="size-28 -rotate-90" viewBox="0 0 100 100">
                    <circle
                      cx="50"
                      cy="50"
                      r="38"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="12"
                      className="text-surface-sand"
                    />
                    <circle
                      cx="50"
                      cy="50"
                      r="38"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="12"
                      strokeDasharray="239"
                      strokeDashoffset="65"
                      className="text-tone-olive"
                    />
                  </svg>
                  <div className="absolute text-center">
                    <p className="text-lg font-bold leading-none tabular-nums">
                      {data.cognitiveWindow.totalWeeklyHours}
                    </p>
                    <p className="mt-0.5 text-[10px] text-muted-foreground">
                      hrs/wk
                    </p>
                  </div>
                </div>

                <div className="w-full flex-1 space-y-2.5 text-xs">
                  {data.cognitiveWindow.slices.map((slice) => (
                    <div
                      key={slice.label}
                      className="flex items-center justify-between gap-2"
                    >
                      <span className="flex items-center gap-2 text-muted-foreground">
                        <span
                          className={cn(
                            "size-2 rounded-full",
                            slice.tone === "dark"
                              ? "bg-primary"
                              : slice.tone === "sand"
                                ? "bg-surface-sand"
                                : "bg-tone-sage-foreground"
                          )}
                        />
                        {slice.label}
                      </span>
                      <span className="font-semibold tabular-nums">
                        {slice.percent}{" "}
                        <span className="font-normal text-muted-foreground">
                          {slice.hours}
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-border bg-surface-warm p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold tracking-wider uppercase">
                    CHRONOBIOLOGY SYNTHESIS
                  </span>
                  <StatusBadge
                    label={data.cognitiveWindow.synthesisConfidence}
                    tone="sage"
                    dot
                  />
                </div>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                  {data.cognitiveWindow.synthesisText}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs">
              <span>
                Optimal slot tomorrow:{" "}
                <strong>{data.cognitiveWindow.optimalSlot}</strong>
              </span>
              <Button
                render={<Link href="/schedule" />}
                size="sm"
                className="rounded-xl bg-primary text-primary-foreground"
              >
                <CheckCircle2 className="size-3.5" />
                Auto-Schedule Window
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
