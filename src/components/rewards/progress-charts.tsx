"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { cn } from "cn";
import { Card, CardContent } from "@/components/ui/card";
import { StatusBadge } from "@/components/shared/status-badge";
import type {
  ConfidenceHeatmapGroup,
  DailyProgressPoint,
  SubjectCompletionProgress,
  WeeklyProgressPoint,
} from "@/lib/db/gamification";

const emptySubscribe = () => () => {};

function useIsClient(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

function getHeatmapCellStyle(confidence: number): string {
  if (confidence >= 4) {
    return "border-tone-sage-foreground/25 bg-tone-sage text-tone-sage-foreground";
  }
  if (confidence === 3) {
    return "border-surface-sand bg-surface-sand/75 text-surface-sand-foreground";
  }
  if (confidence >= 1) {
    return "border-amber-700/25 bg-tone-amber/70 text-tone-amber-foreground";
  }
  return "border-destructive/25 bg-tone-crimson/35 text-tone-crimson-foreground";
}

interface ProgressChartsProps {
  dailyChart: DailyProgressPoint[];
  weeklyChart: WeeklyProgressPoint[];
  subjectProgress: SubjectCompletionProgress[];
  confidenceHeatmap: ConfidenceHeatmapGroup[];
  dailyGoalMinutes: number;
}

export function ProgressCharts({
  dailyChart,
  weeklyChart,
  subjectProgress,
  confidenceHeatmap,
  dailyGoalMinutes,
}: ProgressChartsProps) {
  const isClient = useIsClient();

  return (
    <div className="space-y-6">
      {/* Daily & Weekly Charts Row (Recharts) */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="rounded-2xl border border-border bg-card py-5 ring-0">
          <CardContent className="space-y-4 px-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold">
                  Daily Study Focus (Last 7 Days)
                </h2>
                <p className="text-xs text-muted-foreground">
                  Completed vs planned minutes against your {dailyGoalMinutes}m daily goal
                </p>
              </div>
              <StatusBadge label={`Goal ${dailyGoalMinutes}m/day`} tone="amber" />
            </div>

            <div className="h-60 w-full">
              {isClient ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={dailyChart}
                    margin={{ top: 10, right: 8, left: -16, bottom: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke="rgba(120, 113, 108, 0.18)"
                    />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: "#78716c" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: "#78716c" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        borderRadius: 12,
                        border: "1px solid #e7e2d8",
                        fontSize: 12,
                      }}
                    />
                    <ReferenceLine
                      y={dailyGoalMinutes}
                      stroke="#b45309"
                      strokeDasharray="4 4"
                    />
                    <Bar
                      dataKey="plannedMinutes"
                      name="Planned (m)"
                      fill="#e5dcc9"
                      radius={[6, 6, 0, 0]}
                    />
                    <Bar
                      dataKey="completedMinutes"
                      name="Completed (m)"
                      fill="#221f1a"
                      radius={[6, 6, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full w-full animate-pulse rounded-xl bg-muted/40" />
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border border-border bg-card py-5 ring-0">
          <CardContent className="space-y-4 px-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold">
                  Weekly Consistency Trend (4 Weeks)
                </h2>
                <p className="text-xs text-muted-foreground">
                  Total completed study hours per 7-day rolling block
                </p>
              </div>
              <StatusBadge label="Weekly Hours" tone="sage" />
            </div>

            <div className="h-60 w-full">
              {isClient ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={weeklyChart}
                    margin={{ top: 10, right: 8, left: -16, bottom: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke="rgba(120, 113, 108, 0.18)"
                    />
                    <XAxis
                      dataKey="weekLabel"
                      tick={{ fontSize: 11, fill: "#78716c" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: "#78716c" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        borderRadius: 12,
                        border: "1px solid #e7e2d8",
                        fontSize: 12,
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="completedHours"
                      name="Hours Studied"
                      stroke="#3f6212"
                      strokeWidth={2.5}
                      fill="#d9e3cb"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full w-full animate-pulse rounded-xl bg-muted/40" />
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Syllabus Completion % per Subject */}
      <Card className="rounded-2xl border border-border bg-card py-5 ring-0">
        <CardContent className="space-y-4 px-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold">
                Syllabus Completion % by Subject
              </h2>
              <p className="text-xs text-muted-foreground">
                Live proportion of syllabus topics marked Done or Revised
              </p>
            </div>
            <StatusBadge
              label={`${subjectProgress.length} Subjects`}
              tone="neutral"
            />
          </div>

          {subjectProgress.length === 0 ? (
            <p className="rounded-xl bg-muted/50 px-3.5 py-3 text-xs text-muted-foreground">
              Add a subject and syllabus topics to track per-subject syllabus completion.
            </p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {subjectProgress.map((sub) => (
                <Link
                  key={sub.subjectId}
                  href={`/subjects/${sub.subjectId}`}
                  className="space-y-2 rounded-xl border border-border bg-surface-warm/45 p-3.5 transition-colors hover:border-ring/60"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-bold">{sub.subjectName}</span>
                    <StatusBadge
                      label={`${sub.completionPercent}%`}
                      tone={sub.completionPercent === 100 ? "sage" : "dark"}
                    />
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary transition-all"
                      style={{ width: `${sub.completionPercent}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
                    <span>
                      {sub.completedTopics} / {sub.totalTopics} topics completed
                    </span>
                    <span>
                      {(sub.completedMinutes / 60).toFixed(1)}h /{" "}
                      {(sub.totalMinutes / 60).toFixed(1)}h est.
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Topic Confidence Heatmap */}
      <Card className="rounded-2xl border border-border bg-card py-5 ring-0">
        <CardContent className="space-y-4 px-5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-bold">Topic Confidence Heatmap</h2>
              <p className="text-xs text-muted-foreground">
                Click any tile to practice flashcards or take a quiz and boost mastery confidence (0–5)
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[10px] font-semibold">
              <span className="rounded-md border border-destructive/25 bg-tone-crimson/35 px-2 py-0.5 text-tone-crimson-foreground">
                0 Unfamiliar
              </span>
              <span className="rounded-md border border-amber-700/25 bg-tone-amber/70 px-2 py-0.5 text-tone-amber-foreground">
                1–2 Weak
              </span>
              <span className="rounded-md border border-surface-sand bg-surface-sand/75 px-2 py-0.5 text-surface-sand-foreground">
                3 Fair
              </span>
              <span className="rounded-md border border-tone-sage-foreground/25 bg-tone-sage px-2 py-0.5 text-tone-sage-foreground">
                4–5 Strong
              </span>
            </div>
          </div>

          {confidenceHeatmap.every((g) => g.topics.length === 0) ? (
            <p className="rounded-xl bg-muted/50 px-3.5 py-3 text-xs text-muted-foreground">
              No syllabus topics available yet for confidence mapping.
            </p>
          ) : (
            <div className="space-y-4">
              {confidenceHeatmap
                .filter((group) => group.topics.length > 0)
                .map((group) => (
                  <div key={group.subjectId} className="space-y-2">
                    <p className="text-xs font-bold text-foreground">
                      {group.subjectName}
                    </p>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                      {group.topics.map((topic) => (
                        <Link
                          key={topic.id}
                          href={`/study/${topic.id}`}
                          className={cn(
                            "flex flex-col justify-between rounded-xl border p-2.5 text-[11px] transition-transform hover:-translate-y-0.5",
                            getHeatmapCellStyle(topic.confidence)
                          )}
                        >
                          <span className="line-clamp-2 font-semibold leading-snug">
                            {topic.name}
                          </span>
                          <span className="mt-1.5 flex items-center justify-between text-[10px] opacity-85 tabular-nums">
                            <span>Conf {topic.confidence}/5</span>
                            <span>Imp {topic.importance}</span>
                          </span>
                        </Link>
                      ))}
                    </div>
                  </div>
                ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
