import {
  Award,
  BookOpenCheck,
  Brain,
  CheckCircle2,
  Clock,
  Flame,
  ListChecks,
  Zap,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { StatusBadge } from "@/components/shared/status-badge";
import type { KpiMetric } from "@/lib/mock";

const iconMap = {
  clock: Clock,
  book: BookOpenCheck,
  check: CheckCircle2,
  list: ListChecks,
  award: Award,
  flame: Flame,
  zap: Zap,
  brain: Brain,
};

interface KpiCardProps {
  metric: KpiMetric;
}

export function KpiCard({ metric }: KpiCardProps) {
  const Icon = iconMap[metric.icon];

  return (
    <Card className="rounded-2xl border border-border bg-card py-4 shadow-[0_1px_2px_rgba(34,31,26,0.03)] ring-0">
      <CardContent className="flex flex-col justify-between gap-3 px-4">
        <div className="flex items-start justify-between gap-2">
          <span className="text-[10px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
            {metric.label}
          </span>
          <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/70 text-muted-foreground">
            <Icon className="size-3.5" />
          </span>
        </div>

        <div className="flex flex-wrap items-baseline gap-1.5">
          <span className="text-2xl font-bold tracking-tight tabular-nums sm:text-[26px]">
            {metric.value}
          </span>
          {metric.unit && (
            <span className="text-xs font-medium text-muted-foreground">
              {metric.unit}
            </span>
          )}
          {metric.pillText && (
            <StatusBadge
              label={metric.pillText}
              tone={metric.pillTone ?? "sage"}
              className="ml-auto"
            />
          )}
        </div>

        <div className="space-y-1.5">
          {typeof metric.progressPercent === "number" && (
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-primary transition-all"
                style={{ width: `${Math.min(100, Math.max(0, metric.progressPercent))}%` }}
              />
            </div>
          )}

          {metric.progressSegments && (
            <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full bg-primary"
                style={{ width: `${metric.progressSegments.donePercent}%` }}
              />
              <div
                className="h-full bg-surface-sand"
                style={{ width: `${metric.progressSegments.pendingPercent}%` }}
              />
              <div
                className="h-full bg-destructive"
                style={{ width: `${metric.progressSegments.missedPercent}%` }}
              />
            </div>
          )}

          <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
            <span className="truncate">{metric.helper}</span>
            {metric.sparkline ? (
              <svg
                viewBox="0 0 70 18"
                className="h-4 w-14 shrink-0 text-primary"
                fill="none"
                aria-hidden="true"
              >
                <polyline
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={metric.sparkline
                    .map((val, idx) => {
                      const x = (idx / (metric.sparkline!.length - 1)) * 66 + 2;
                      const y = 16 - (val / 100) * 14;
                      return `${x},${y}`;
                    })
                    .join(" ")}
                />
              </svg>
            ) : (
              metric.helperRight && (
                <span className="shrink-0 font-medium text-foreground/80 tabular-nums">
                  {metric.helperRight}
                </span>
              )
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
