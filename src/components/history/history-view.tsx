"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Award,
  BookOpen,
  Calendar,
  Check,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Flame,
  Layers,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Wand2,
  X,
} from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { KpiCard } from "@/components/shared/kpi-card";
import { StaggerGrid, StaggerItem } from "@/components/shared/motion";
import { StatusBadge } from "@/components/shared/status-badge";
import { EmptyState } from "@/components/shared/empty-state";
import { VirtualList } from "@/components/shared/virtual-list";
import type { HistoryData, HistoryRecord } from "@/lib/mock";

interface HistoryViewProps {
  data: HistoryData;
  loadError?: string | null;
}

type DateScope = "all" | "today" | "week" | "month";

export function HistoryView({ data, loadError = null }: HistoryViewProps) {
  const [semester, setSemester] = useState(data.semesterOptions[0]);
  const [searchQuery, setSearchQuery] = useState("");
  const [dateScope, setDateScope] = useState<DateScope>("all");
  const [selectedSubject, setSelectedSubject] = useState<string>("");
  const [sortNewestFirst, setSortNewestFirst] = useState(true);
  const [selectedRecordId, setSelectedRecordId] = useState<string>(
    data.records[0]?.id ?? ""
  );
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const filteredRecords = useMemo<HistoryRecord[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = data.records.filter((record) => {
      const matchesDate =
        dateScope === "all" ||
        (dateScope === "today" && record.groupId === "today") ||
        dateScope === "week" ||
        dateScope === "month";

      const matchesSubject =
        !selectedSubject || record.subjectCode === selectedSubject;

      const matchesQuery =
        !q ||
        record.title.toLowerCase().includes(q) ||
        record.description.toLowerCase().includes(q) ||
        record.subjectCode.toLowerCase().includes(q) ||
        record.typeLabel.toLowerCase().includes(q);

      return matchesDate && matchesSubject && matchesQuery;
    });

    return sortNewestFirst ? list : [...list].reverse();
  }, [data.records, dateScope, searchQuery, selectedSubject, sortNewestFirst]);

  const activeRecord =
    filteredRecords.find((r) => r.id === selectedRecordId) ??
    filteredRecords[0] ??
    data.records[0];

  function clearFilters() {
    setSearchQuery("");
    setDateScope("all");
    setSelectedSubject("");
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="max-w-2xl space-y-1.5">
          <p className="text-[10px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
            {data.eyebrow}
          </p>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            {data.title}
          </h1>
          <p className="text-sm text-muted-foreground">{data.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={semester}
            onChange={(e) => setSemester(e.target.value)}
            aria-label="Select semester"
            className="h-9 rounded-xl border border-border bg-card px-3 text-xs font-medium"
          >
            {data.semesterOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>

          <Button
            type="button"
            size="sm"
            onClick={() => {
              const blob = new Blob([JSON.stringify(filteredRecords, null, 2)], {
                type: "application/json",
              });
              const url = URL.createObjectURL(blob);
              const link = document.createElement("a");
              link.href = url;
              link.download = "nap39-study-history.json";
              link.click();
              URL.revokeObjectURL(url);
              setExportNotice(
                `Exported ${filteredRecords.length} history record${filteredRecords.length === 1 ? "" : "s"} to nap39-study-history.json.`
              );
            }}
            className="h-9 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground"
          >
            <Download className="size-3.5" />
            Export Audit Log
          </Button>
        </div>
      </div>

      {loadError && (
        <div
          role="alert"
          className="rounded-xl border border-destructive/25 bg-tone-crimson px-4 py-3 text-xs font-medium text-tone-crimson-foreground"
        >
          {loadError}
        </div>
      )}

      {exportNotice && (
        <div className="rounded-xl border border-border bg-tone-sage px-4 py-2 text-xs font-medium text-tone-sage-foreground">
          {exportNotice}
        </div>
      )}

      {/* 4 KPI Cards */}
      <StaggerGrid className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {data.kpis.map((metric) => (
          <StaggerItem key={metric.id} className="h-full">
            <KpiCard metric={metric} />
          </StaggerItem>
        ))}
      </StaggerGrid>

      {/* Search & Filter Card */}
      <Card className="rounded-2xl border border-border bg-card py-4 ring-0">
        <CardContent className="space-y-3 px-5">
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search study logs, PDFs, or badges..."
                aria-label="Search history logs"
                className="h-9.5 rounded-xl bg-muted/40 pr-9 pl-9.5 text-xs"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear search query"
                  onClick={() => setSearchQuery("")}
                  className="absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                SORT:
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSortNewestFirst((prev) => !prev)}
                className="rounded-xl bg-card text-xs"
              >
                {sortNewestFirst
                  ? "Chronological (Newest First)"
                  : "Chronological (Oldest First)"}
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {[
              { key: "all" as const, label: "All Time" },
              { key: "today" as const, label: "Today" },
              { key: "week" as const, label: "This Week" },
              { key: "month" as const, label: "Past 30 Days" },
            ].map((pill) => (
              <button
                key={pill.key}
                type="button"
                onClick={() => setDateScope(pill.key)}
                className={cn(
                  "rounded-full border px-3 py-1 text-[11px] font-medium transition-colors",
                  dateScope === pill.key
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-muted-foreground hover:text-foreground"
                )}
              >
                {pill.label}
              </button>
            ))}

            <span className="h-4 w-px bg-border" />

            {data.subjectFilters.map((sub) => {
              const active = selectedSubject === sub;
              return (
                <button
                  key={sub}
                  type="button"
                  onClick={() => setSelectedSubject(active ? "" : sub)}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[11px] font-medium transition-colors",
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-muted-foreground hover:text-foreground"
                  )}
                >
                  <span>{sub}</span>
                  {active && <X className="size-3" />}
                </button>
              );
            })}

            <button
              type="button"
              onClick={clearFilters}
              className="ml-auto inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
            >
              <RefreshCw className="size-3" />
              Clear
            </button>
          </div>
        </CardContent>
      </Card>

      {/* Main 2-Column Chronology + Sticky Inspector */}
      <div className="grid gap-5 xl:grid-cols-12">
        {/* Left Timeline */}
        <div className="space-y-6 xl:col-span-8">
          {filteredRecords.length === 0 ? (
            <EmptyState
              title="No matching historical events"
              description="Clear your active search or subject chip to inspect the full Fall Semester archive."
              actionLabel="Show All Events"
              onAction={clearFilters}
            />
          ) : (
            data.groups.map((group) => {
              const groupItems = filteredRecords.filter(
                (r) => r.groupId === group.id
              );
              if (groupItems.length === 0) return null;

              return (
                <section key={group.id} className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-baseline gap-2">
                      <h2 className="text-sm font-bold">{group.label}</h2>
                      <span className="text-xs text-muted-foreground">
                        — {group.dateLabel}
                      </span>
                    </div>
                    <StatusBadge label={group.summaryPill} tone="sage" />
                  </div>

                  <div className="relative border-l-2 border-border pl-5">
                    <VirtualList
                      items={groupItems}
                      estimateHeight={136}
                      className="space-y-3"
                      getKey={(record) => record.id}
                      renderItem={(record) => {
                      const isSelected = activeRecord?.id === record.id;

                      return (
                        <button
                          type="button"
                          onClick={() => setSelectedRecordId(record.id)}
                          className={cn(
                            "relative block w-full rounded-2xl border bg-card p-4 text-left transition-all",
                            isSelected
                              ? "border-primary shadow-sm ring-1 ring-primary"
                              : "border-border hover:border-ring/60"
                          )}
                        >
                          <span
                            className={cn(
                              "absolute top-5 -left-[27px] size-3 rounded-full border-2 border-background",
                              isSelected ? "bg-primary" : "bg-surface-sand"
                            )}
                          />

                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="flex flex-wrap items-center gap-2">
                              <StatusBadge
                                label={record.subjectCode}
                                tone="outline"
                              />
                              <StatusBadge
                                label={record.typeLabel}
                                tone={
                                  record.type === "Streak" ||
                                  record.type === "Tier"
                                    ? "amber"
                                    : record.type === "Reschedule"
                                      ? "sage"
                                      : "neutral"
                                }
                              />
                              <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                                <Clock className="size-3" />
                                {record.time}
                              </span>
                            </div>
                            <span className="inline-flex items-center gap-1.5">
                              <StatusBadge
                                label={record.rightTag}
                                tone={record.rightTagTone}
                              />
                              <ArrowRight className="size-3.5 text-muted-foreground" />
                            </span>
                          </div>

                          <div className="mt-2.5 flex items-start gap-3">
                            {record.type === "Streak" && (
                              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-tone-amber text-tone-amber-foreground">
                                <Flame className="size-4" />
                              </span>
                            )}
                            {record.type === "Badge" && (
                              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-muted text-foreground">
                                <Award className="size-4" />
                              </span>
                            )}
                            {record.type === "Tier" && (
                              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-tone-amber font-bold text-tone-amber-foreground">
                                7
                              </span>
                            )}
                            <div className="min-w-0 flex-1 space-y-1">
                              <h3 className="text-sm font-bold sm:text-base">
                                {record.title}
                              </h3>
                              <p className="text-xs leading-relaxed text-muted-foreground">
                                {record.description}
                              </p>
                            </div>
                          </div>

                          {record.verifiedCriteria && (
                            <div className="mt-3 rounded-xl border border-border bg-surface-warm/65 p-3">
                              <div className="mb-2 flex items-center justify-between text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                                <span>
                                  VERIFIED CRITERIA ({record.verifiedCriteria.length} /{" "}
                                  {record.verifiedCriteria.length} COMPLETE)
                                </span>
                                <span className="inline-flex items-center gap-1 text-tone-sage-foreground">
                                  <ShieldCheck className="size-3" />
                                  Verified &amp; Synced
                                </span>
                              </div>
                              <div className="grid gap-1.5 sm:grid-cols-2">
                                {record.verifiedCriteria.map((criterion) => (
                                  <span
                                    key={criterion}
                                    className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground line-through"
                                  >
                                    <Check className="size-3 shrink-0 text-primary" />
                                    {criterion}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}

                          {record.attachments && (
                            <div className="mt-3 flex flex-wrap gap-2">
                              {record.attachments.map((file) => (
                                <span
                                  key={file.name}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-muted/60 px-2.5 py-1 text-[11px]"
                                >
                                  <FileText className="size-3 text-rose-700" />
                                  <span className="font-medium">{file.name}</span>
                                  <span className="text-muted-foreground">
                                    ({file.size})
                                  </span>
                                </span>
                              ))}
                            </div>
                          )}

                          {record.alertNote && (
                            <p className="mt-2.5 text-[11px] font-medium text-destructive">
                              {record.alertNote}
                            </p>
                          )}

                          {record.footerNote && (
                            <p className="mt-2.5 text-[11px] text-muted-foreground">
                              {record.footerNote}
                            </p>
                          )}
                        </button>
                      );
                    }}
                  />
                </div>
                </section>
              );
            })
          )}

          {/* Footer Archive Control */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-2">
              <Layers className="size-3.5" />
              Showing {filteredRecords.length} of {data.totalArchiveCount}{" "}
              historical records across {semester}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={clearFilters}
              className="rounded-xl bg-card text-foreground"
            >
              <RefreshCw className="size-3.5" />
              Load Full Semester Archive
            </Button>
          </div>
        </div>

        {/* Right Sticky Audit Inspector */}
        <div className="space-y-4 xl:col-span-4">
          {activeRecord && (
            <div className="space-y-4 xl:sticky xl:top-20">
              <Card className="rounded-2xl border border-border bg-card py-5 ring-0">
                <CardContent className="space-y-4 px-5">
                  <div className="flex items-center justify-between gap-2 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="size-2 rounded-full bg-primary" />
                      AUDIT INSPECTION
                    </span>
                    <StatusBadge label={activeRecord.logId} tone="outline" />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge
                        label={activeRecord.subjectCode}
                        tone="sage"
                      />
                      <span className="text-xs text-muted-foreground">
                        {activeRecord.unitLabel}
                      </span>
                    </div>
                    <h2 className="text-lg font-bold leading-snug">
                      {activeRecord.title}
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      {activeRecord.completedDateTime}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-3 rounded-2xl border border-border bg-surface-warm/60 p-3.5">
                    <div>
                      <p className="text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                        DURATION
                      </p>
                      <p className="mt-0.5 text-sm font-bold">
                        {activeRecord.duration}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {activeRecord.durationSub}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                        COGNITIVE SCORE
                      </p>
                      <p className="mt-0.5 text-sm font-bold">
                        {activeRecord.cognitiveScore}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {activeRecord.cognitiveSub}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                        VERIFICATION
                      </p>
                      <p className="mt-0.5 text-sm font-bold">
                        {activeRecord.verification}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {activeRecord.verificationSub}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                        TOTAL HONOR YIELD
                      </p>
                      <p className="mt-0.5 text-sm font-bold">
                        {activeRecord.totalYield}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {activeRecord.yieldSub}
                      </p>
                    </div>
                  </div>

                  {activeRecord.linkedResource && (
                    <div className="space-y-1.5">
                      <p className="text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                        LINKED ACADEMIC RESOURCE
                      </p>
                      <Link
                        href="/upload"
                        className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card p-3 transition-colors hover:bg-muted/40"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <FileText className="size-4 shrink-0 text-muted-foreground" />
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold">
                              {activeRecord.linkedResource.name}
                            </p>
                            <p className="truncate text-[10px] text-muted-foreground">
                              {activeRecord.linkedResource.subtitle}
                            </p>
                          </div>
                        </div>
                        <ExternalLink className="size-3.5 shrink-0 text-muted-foreground" />
                      </Link>
                    </div>
                  )}

                  <div className="rounded-2xl border border-border bg-surface-warm/75 p-3.5 text-xs">
                    <p className="flex items-center gap-1.5 font-bold">
                      <Sparkles className="size-3.5 text-tone-amber-foreground" />
                      AI Copilot Pedagogical Audit
                    </p>
                    <p className="mt-1.5 leading-relaxed text-muted-foreground">
                      {activeRecord.aiAuditNote}
                    </p>
                  </div>

                  <div className="space-y-2 pt-1">
                    <Button
                      render={<Link href="/tasks" />}
                      className="w-full rounded-xl bg-primary text-xs font-semibold text-primary-foreground"
                    >
                      <SlidersHorizontal className="size-3.5" />
                      Revisit Checklist &amp; Formulae
                    </Button>
                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        render={<Link href="/schedule" />}
                        variant="outline"
                        size="sm"
                        className="rounded-xl text-xs"
                      >
                        <Calendar className="size-3.5" />
                        View in Schedule
                      </Button>
                      <Button
                        render={<Link href="/rewards" />}
                        variant="outline"
                        size="sm"
                        className="rounded-xl text-xs"
                      >
                        <BookOpen className="size-3.5" />
                        Flashcard Notes
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card className="rounded-2xl border border-border bg-card py-3.5 ring-0">
                <CardContent className="flex items-center justify-between gap-3 px-5">
                  <div className="flex items-center gap-2.5 text-xs">
                    <Wand2 className="size-4 text-tone-sage-foreground" />
                    <div>
                      <p className="font-bold">Full Semester Integrity</p>
                      <p className="text-[11px] text-muted-foreground">
                        Zero unverified self-reports
                      </p>
                    </div>
                  </div>
                  <StatusBadge label="High Trust" tone="amber" />
                </CardContent>
              </Card>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
