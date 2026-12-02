"use client";

import { useState } from "react";
import {
  Clock,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/shared/status-badge";
import {
  computeFreeBlocks,
  type BusyTimeWindow,
  type FullDayConfig,
} from "@/lib/scheduler";

export interface PlannerFormState {
  availableHoursPerDay: number;
  maxSessionMinutes: number;
  blockedDays: string[];
  fullDay: FullDayConfig;
}

interface PlannerConfigPanelProps {
  value: PlannerFormState;
  todayDate: string;
  topicCount: number;
  isGenerating: boolean;
  onChange: (next: PlannerFormState) => void;
  onGenerate: () => void;
}

type WindowListKey = "collegeBlocks" | "meals" | "commitments";

function BusyWindowEditor({
  title,
  emptyLabel,
  defaultLabel,
  windows,
  onAdd,
  onUpdate,
  onRemove,
}: {
  title: string;
  emptyLabel: string;
  defaultLabel: string;
  windows: BusyTimeWindow[];
  onAdd: () => void;
  onUpdate: (index: number, patch: Partial<BusyTimeWindow>) => void;
  onRemove: (index: number) => void;
}) {
  return (
    <div className="space-y-2 rounded-xl border border-border bg-surface-warm/45 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold">{title}</span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onAdd}
          className="h-7 rounded-lg bg-card px-2 text-[11px]"
        >
          <Plus className="size-3" />
          Add
        </Button>
      </div>

      {windows.length === 0 ? (
        <p className="text-[11px] text-muted-foreground">{emptyLabel}</p>
      ) : (
        <div className="space-y-2">
          {windows.map((win, idx) => (
            <div
              key={`${title}-${idx}`}
              className="grid grid-cols-[minmax(0,1fr)_88px_88px_32px] items-center gap-1.5"
            >
              <Input
                value={win.label ?? ""}
                onChange={(e) => onUpdate(idx, { label: e.target.value })}
                placeholder={defaultLabel}
                aria-label={`${title} label ${idx + 1}`}
                className="h-8 rounded-lg bg-card text-xs"
              />
              <Input
                type="time"
                value={win.start}
                onChange={(e) => onUpdate(idx, { start: e.target.value })}
                aria-label={`${title} start ${idx + 1}`}
                className="h-8 rounded-lg bg-card px-2 text-xs tabular-nums"
              />
              <Input
                type="time"
                value={win.end}
                onChange={(e) => onUpdate(idx, { end: e.target.value })}
                aria-label={`${title} end ${idx + 1}`}
                className="h-8 rounded-lg bg-card px-2 text-xs tabular-nums"
              />
              <button
                type="button"
                aria-label={`Remove ${title} row ${idx + 1}`}
                onClick={() => onRemove(idx)}
                className="flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-card hover:text-destructive"
              >
                <Trash2 className="size-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function getSafeFreeSummary(config: FullDayConfig): {
  freeMinutes: number;
  blockCount: number;
  error: string | null;
} {
  try {
    const { freeBlocks } = computeFreeBlocks(config);
    const freeMinutes = freeBlocks.reduce(
      (sum, b) => sum + b.durationMinutes,
      0
    );
    return { freeMinutes, blockCount: freeBlocks.length, error: null };
  } catch (error) {
    return {
      freeMinutes: 0,
      blockCount: 0,
      error: error instanceof Error ? error.message : "Invalid time window",
    };
  }
}

export function PlannerConfigPanel({
  value,
  todayDate,
  topicCount,
  isGenerating,
  onChange,
  onGenerate,
}: PlannerConfigPanelProps) {
  const [newBlockedDate, setNewBlockedDate] = useState(todayDate);

  const freeSummary = getSafeFreeSummary(value.fullDay);
  const requestedMinutesPerDay = Math.round(value.availableHoursPerDay * 60);
  const exceedsFreeTime =
    !freeSummary.error && requestedMinutesPerDay > freeSummary.freeMinutes;

  function updateFullDay(patch: Partial<FullDayConfig>) {
    onChange({
      ...value,
      fullDay: {
        ...value.fullDay,
        ...patch,
      },
    });
  }

  function addWindow(key: WindowListKey, defaultWindow: BusyTimeWindow) {
    updateFullDay({
      [key]: [...value.fullDay[key], defaultWindow],
    });
  }

  function updateWindow(
    key: WindowListKey,
    index: number,
    patch: Partial<BusyTimeWindow>
  ) {
    updateFullDay({
      [key]: value.fullDay[key].map((item, idx) =>
        idx === index ? { ...item, ...patch } : item
      ),
    });
  }

  function removeWindow(key: WindowListKey, index: number) {
    updateFullDay({
      [key]: value.fullDay[key].filter((_, idx) => idx !== index),
    });
  }

  function addBlockedDay() {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(newBlockedDate)) return;
    if (value.blockedDays.includes(newBlockedDate)) return;
    onChange({
      ...value,
      blockedDays: [...value.blockedDays, newBlockedDate].sort(),
    });
  }

  function removeBlockedDay(dateStr: string) {
    onChange({
      ...value,
      blockedDays: value.blockedDays.filter((d) => d !== dateStr),
    });
  }

  return (
    <Card className="rounded-2xl border border-border bg-card py-5 ring-0">
      <CardContent className="space-y-5 px-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold">
                Deterministic Study Scheduler &amp; Full-Day Constraints
              </h2>
              <StatusBadge
                label={
                  topicCount === 0
                    ? "0 Topics Saved"
                    : `${topicCount} Topics Ready`
                }
                tone={topicCount === 0 ? "amber" : "sage"}
              />
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Balances exam urgency, topic difficulty &amp; confidence with your daily college schedule and breaks (max 90m per block).
            </p>
          </div>

          <Button
            type="button"
            size="sm"
            disabled={isGenerating}
            onClick={onGenerate}
            className="shrink-0 rounded-xl bg-primary text-primary-foreground"
          >
            {isGenerating ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Sparkles className="size-3.5" />
            )}
            {isGenerating ? "Generating Plan..." : "Generate & Save Plan"}
          </Button>
        </div>

        {/* Topic Planner Settings Row */}
        <div className="grid gap-3 md:grid-cols-4">
          <label className="space-y-1.5 text-xs">
            <span className="font-semibold text-foreground">
              Study Hours / Day
            </span>
            <Input
              type="number"
              min={0}
              max={16}
              step={0.5}
              value={value.availableHoursPerDay}
              onChange={(e) => {
                const num = Number(e.target.value);
                onChange({
                  ...value,
                  availableHoursPerDay: Number.isFinite(num)
                    ? Math.max(0, Math.min(16, num))
                    : 0,
                });
              }}
              className="h-9 rounded-xl bg-surface-warm/45 tabular-nums"
            />
          </label>

          <label className="space-y-1.5 text-xs">
            <span className="font-semibold text-foreground">
              Max Session Length (min)
            </span>
            <Input
              type="number"
              min={30}
              max={90}
              step={15}
              value={value.maxSessionMinutes}
              onChange={(e) => {
                const num = Number(e.target.value);
                const clamped = Number.isFinite(num)
                  ? Math.max(30, Math.min(90, num))
                  : 90;
                onChange({
                  ...value,
                  maxSessionMinutes: clamped,
                  fullDay: {
                    ...value.fullDay,
                    maxSessionMinutes: clamped,
                  },
                });
              }}
              className="h-9 rounded-xl bg-surface-warm/45 tabular-nums"
            />
          </label>

          <label className="space-y-1.5 text-xs">
            <span className="font-semibold text-foreground">Wake Time</span>
            <Input
              type="time"
              value={value.fullDay.wakeTime}
              onChange={(e) => updateFullDay({ wakeTime: e.target.value })}
              className="h-9 rounded-xl bg-surface-warm/45 tabular-nums"
            />
          </label>

          <label className="space-y-1.5 text-xs">
            <span className="font-semibold text-foreground">Sleep Time</span>
            <Input
              type="time"
              value={value.fullDay.sleepTime}
              onChange={(e) => updateFullDay({ sleepTime: e.target.value })}
              className="h-9 rounded-xl bg-surface-warm/45 tabular-nums"
            />
          </label>
        </div>

        {/* Break & Blocked Days Row */}
        <div className="grid gap-3 md:grid-cols-[200px_minmax(0,1fr)]">
          <label className="space-y-1.5 text-xs">
            <span className="font-semibold text-foreground">
              Break Between Sessions (min)
            </span>
            <Input
              type="number"
              min={0}
              max={30}
              step={5}
              value={value.fullDay.breakMinutes ?? 10}
              onChange={(e) => {
                const num = Number(e.target.value);
                updateFullDay({
                  breakMinutes: Number.isFinite(num)
                    ? Math.max(0, Math.min(30, num))
                    : 10,
                });
              }}
              className="h-9 rounded-xl bg-surface-warm/45 tabular-nums"
            />
          </label>

          <div className="space-y-1.5 text-xs">
            <span className="font-semibold text-foreground">
              Optional Blocked Days (No Study Scheduled)
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                type="date"
                value={newBlockedDate}
                onChange={(e) => setNewBlockedDate(e.target.value)}
                aria-label="Blocked day date picker"
                className="h-9 w-44 rounded-xl bg-surface-warm/45 tabular-nums"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addBlockedDay}
                className="h-9 rounded-xl bg-card"
              >
                <Plus className="size-3.5" />
                Block Day
              </Button>
              {value.blockedDays.map((day) => (
                <span
                  key={day}
                  className="inline-flex items-center gap-1 rounded-full border border-border bg-tone-amber/60 px-2.5 py-1 text-[11px] font-medium text-tone-amber-foreground tabular-nums"
                >
                  {day}
                  <button
                    type="button"
                    aria-label={`Remove blocked day ${day}`}
                    onClick={() => removeBlockedDay(day)}
                    className="rounded-full p-0.5 hover:bg-card"
                  >
                    <X className="size-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Full-Day Busy Windows */}
        <div className="grid gap-3 lg:grid-cols-3">
          <BusyWindowEditor
            title="College / Classes"
            emptyLabel="No college blocks added."
            defaultLabel="Lectures & Labs"
            windows={value.fullDay.collegeBlocks}
            onAdd={() =>
              addWindow("collegeBlocks", {
                start: "09:00",
                end: "13:00",
                label: "Lectures",
              })
            }
            onUpdate={(idx, patch) => updateWindow("collegeBlocks", idx, patch)}
            onRemove={(idx) => removeWindow("collegeBlocks", idx)}
          />

          <BusyWindowEditor
            title="Meals"
            emptyLabel="No meal windows added."
            defaultLabel="Meal Break"
            windows={value.fullDay.meals}
            onAdd={() =>
              addWindow("meals", {
                start: "13:00",
                end: "13:45",
                label: "Lunch",
              })
            }
            onUpdate={(idx, patch) => updateWindow("meals", idx, patch)}
            onRemove={(idx) => removeWindow("meals", idx)}
          />

          <BusyWindowEditor
            title="Other Commitments"
            emptyLabel="No extra commitments (gym, commute, clubs)."
            defaultLabel="Commitment"
            windows={value.fullDay.commitments}
            onAdd={() =>
              addWindow("commitments", {
                start: "18:00",
                end: "19:00",
                label: "Evening Break / Gym",
              })
            }
            onUpdate={(idx, patch) => updateWindow("commitments", idx, patch)}
            onRemove={(idx) => removeWindow("commitments", idx)}
          />
        </div>

        {/* Free Capacity Summary Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/40 px-4 py-2.5 text-xs">
          <div className="flex items-center gap-2">
            <Clock className="size-3.5 text-muted-foreground" />
            {freeSummary.error ? (
              <span className="text-destructive">{freeSummary.error}</span>
            ) : (
              <span>
                Free study window today:{" "}
                <strong className="tabular-nums">
                  {(freeSummary.freeMinutes / 60).toFixed(1)} hrs
                </strong>{" "}
                across {freeSummary.blockCount} blocks · Requested:{" "}
                <strong className="tabular-nums">
                  {value.availableHoursPerDay} hrs/day
                </strong>
              </span>
            )}
          </div>
          {exceedsFreeTime && (
            <StatusBadge
              label="Requested hours exceed free blocks — extra sessions will overflow"
              tone="amber"
            />
          )}
        </div>
      </CardContent>
    </Card>
  );
}
