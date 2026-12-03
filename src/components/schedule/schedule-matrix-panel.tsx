"use client";

import { useMemo } from "react";
import { cn } from "cn";
import type { FullDayConfig, FullDayPlanResult } from "@/lib/scheduler";
import {
  buildTimetableMatrixRows,
  type HorizonDaySummary,
  type WeeklyDayOverview,
} from "./schedule-adapters";

interface ScheduleMatrixPanelProps {
  horizonDays: HorizonDaySummary[];
  weeklyOverviews: WeeklyDayOverview[];
  fullDayPlan: FullDayPlanResult;
  fullDayConfig: FullDayConfig;
  selectedDate: string;
  selectedDateLabel: { dayShort: string; dateNum: string };
  onSelectDate: (date: string) => void;
}

export function ScheduleMatrixPanel({
  horizonDays,
  weeklyOverviews,
  fullDayPlan,
  fullDayConfig,
  selectedDate,
  selectedDateLabel,
  onSelectDate,
}: ScheduleMatrixPanelProps) {
  const timetableMatrixRows = useMemo(
    () =>
      buildTimetableMatrixRows({
        weeklyOverviews,
        fullDayPlan,
        fullDayConfig,
      }),
    [fullDayConfig, fullDayPlan, weeklyOverviews]
  );

  return (
    <section
      aria-label="Full-Day Timetable Matrix"
      className="rounded-3xl border border-border/70 bg-[#dfe2d7]/75 px-4 py-6 shadow-[0_1px_3px_rgba(34,31,26,0.04)] sm:px-8 sm:py-8 dark:bg-surface-warm/75"
    >
      <div className="flex flex-col items-center gap-1.5 text-center">
        <h2 className="font-serif text-3xl italic tracking-tight text-[#4c513e] sm:text-[34px] dark:text-foreground">
          study schedule
        </h2>
        <p className="text-[11px] font-semibold tracking-[0.2em] text-[#757464] uppercase dark:text-muted-foreground">
          {horizonDays[0]?.monthShort ?? ""} {horizonDays[0]?.dateNum ?? ""} –{" "}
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
                    onClick={() => onSelectDate(day.date)}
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
                          onClick={() => onSelectDate(cell.date)}
                          className={cn(
                            "flex min-h-[44px] flex-col items-center justify-center rounded-lg px-1.5 py-2 text-center transition-colors hover:bg-black/[0.035] dark:hover:bg-white/[0.04]"
                          )}
                        >
                          {cell.kind === "study" ? (
                            <>
                              <span
                                className={cn(
                                  "line-clamp-2 text-[11px] leading-tight font-bold tracking-[0.04em] text-[#26251d] uppercase dark:text-foreground",
                                  isSelectedCol &&
                                    "underline decoration-[#494c3b]/45 underline-offset-2",
                                  cell.isContinuation && "opacity-65"
                                )}
                              >
                                {cell.primaryLabel}
                              </span>
                              {!cell.isContinuation && cell.secondaryLabel && (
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
  );
}
