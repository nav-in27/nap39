"use client";

import { useRef, useState, type ChangeEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  CloudUpload,
  FileText,
  Loader2,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/shared/empty-state";
import { KpiCard } from "@/components/shared/kpi-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { useToast } from "@/components/shared/toast-provider";
import { VirtualList } from "@/components/shared/virtual-list";
import type { SubjectPyqAnalysis } from "@/lib/db/pyq";
import type { SubjectWithStats } from "@/lib/db/subjects";
import type { LlmUsageAnalyticsSummary } from "@/lib/llm/rate-limit";
import type { KpiMetric } from "@/lib/mock";

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_EXTENSIONS = [".pdf", ".docx", ".txt"];
const BATCH_SIZE = 15;

interface PyqAnalyticsViewProps {
  userId: string;
  subjects: SubjectWithStats[];
  initialAnalysis: SubjectPyqAnalysis | null;
  initialLlmUsage: LlmUsageAnalyticsSummary;
  loadError: string | null;
}

type UploadStage = {
  label: string;
  percent: number;
};

export function PyqAnalyticsView({
  userId,
  subjects,
  initialAnalysis,
  initialLlmUsage,
  loadError,
}: PyqAnalyticsViewProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedSubjectId, setSelectedSubjectId] = useState(
    initialAnalysis?.subjectId ?? subjects[0]?.id ?? ""
  );
  const [analysis, setAnalysis] = useState<SubjectPyqAnalysis | null>(
    initialAnalysis
  );
  const [llmUsage, setLlmUsage] =
    useState<LlmUsageAnalyticsSummary>(initialLlmUsage);
  const [threshold, setThreshold] = useState(
    initialAnalysis?.similarityThreshold ?? 0.5
  );
  const [yearInput, setYearInput] = useState("2024");
  const [uploadStage, setUploadStage] = useState<UploadStage | null>(null);
  const [pendingClassifyIds, setPendingClassifyIds] = useState<string[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loadingAnalysis, setLoadingAnalysis] = useState(false);
  const [applyingImportance, setApplyingImportance] = useState(false);

  async function refreshLlmUsage() {
    try {
      const res = await fetch("/api/llm/usage");
      const payload = (await res.json()) as {
        usage?: LlmUsageAnalyticsSummary;
      };
      if (res.ok && payload.usage) {
        setLlmUsage(payload.usage);
      }
    } catch {
      // Non-blocking refresh
    }
  }

  async function fetchAnalysis(subjectId: string, simThreshold: number) {
    if (!subjectId) return;
    setLoadingAnalysis(true);
    setErrorMessage(null);

    try {
      const [res] = await Promise.all([
        fetch(
          `/api/pyq/analysis?subjectId=${encodeURIComponent(subjectId)}&threshold=${simThreshold}`
        ),
        refreshLlmUsage(),
      ]);
      const payload = (await res.json()) as {
        error?: string;
        analysis?: SubjectPyqAnalysis;
      };
      if (!res.ok || !payload.analysis) {
        throw new Error(payload.error ?? "Failed to load PYQ analysis.");
      }
      setAnalysis(payload.analysis);
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : "Could not refresh analysis.";
      setErrorMessage(msg);
      showToast({
        variant: "error",
        title: "Analysis failed",
        description: msg,
      });
    } finally {
      setLoadingAnalysis(false);
    }
  }

  async function runClassifyBatches(subjectId: string, questionIds: string[]) {
    let remaining = [...questionIds];
    const total = remaining.length;

    while (remaining.length > 0) {
      const batch = remaining.slice(0, BATCH_SIZE);
      const processedSoFar = total - remaining.length;
      const pct = Math.min(
        95,
        Math.round(40 + (processedSoFar / Math.max(1, total)) * 55)
      );
      setUploadStage({
        label: `Classifying PYQs into topics (${processedSoFar + 1}–${processedSoFar + batch.length} of ${total})...`,
        percent: pct,
      });

      const classifyRes = await fetch("/api/pyq/classify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subjectId, questionIds: batch }),
      });
      const classifyPayload = (await classifyRes.json()) as {
        error?: string;
      };

      if (!classifyRes.ok) {
        setPendingClassifyIds(remaining);
        throw new Error(
          classifyPayload.error ?? "Batch question classification failed."
        );
      }

      remaining = remaining.slice(BATCH_SIZE);
    }

    setPendingClassifyIds([]);
  }

  async function handleFileSelected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !selectedSubjectId) return;

    const lower = file.name.toLowerCase();
    if (!ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
      setErrorMessage("Unsupported format. Upload a PDF, DOCX, or TXT paper.");
      return;
    }

    if (file.size === 0 || file.size > MAX_FILE_BYTES) {
      setErrorMessage("File must be non-empty and under 10 MB.");
      return;
    }

    const parsedYear = yearInput.trim() ? Number(yearInput.trim()) : null;
    if (
      parsedYear !== null &&
      (!Number.isInteger(parsedYear) || parsedYear < 1900 || parsedYear > 2100)
    ) {
      setErrorMessage("Enter a valid 4-digit exam year (1900–2100) or leave blank.");
      return;
    }

    setErrorMessage(null);
    setPendingClassifyIds([]);
    setUploadStage({
      label: "Uploading question paper to secure storage...",
      percent: 15,
    });

    try {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const storagePath = `${userId}/pyq/${Date.now()}-${safeName}`;
      const { createSupabaseBrowserClient } = await import(
        "@/lib/db/supabase-browser"
      );
      const supabase = createSupabaseBrowserClient();

      const { error: uploadError } = await supabase.storage
        .from("uploads")
        .upload(storagePath, file, { upsert: false });

      if (uploadError) {
        throw new Error(`Storage upload failed: ${uploadError.message}`);
      }

      setUploadStage({
        label: "Extracting & normalizing individual questions...",
        percent: 32,
      });

      const extractRes = await fetch("/api/pyq/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subjectId: selectedSubjectId,
          storagePath,
          fileName: file.name,
          mimeType: file.type || undefined,
          fileSize: file.size,
          year: parsedYear,
        }),
      });

      const extractPayload = (await extractRes.json()) as {
        error?: string;
        questionsCount?: number;
        questionIds?: string[];
        splitMethod?: "heuristic" | "llm";
      };

      if (!extractRes.ok || !extractPayload.questionIds) {
        throw new Error(
          extractPayload.error ?? "Failed to extract questions from paper."
        );
      }

      await runClassifyBatches(selectedSubjectId, extractPayload.questionIds);
      setUploadStage({
        label: "Refreshing duplicate groups & topic insights...",
        percent: 100,
      });

      await fetchAnalysis(selectedSubjectId, threshold);
      showToast({
        variant: "success",
        title: "PYQ paper analyzed",
        description: `Extracted ${extractPayload.questionsCount ?? 0} questions (${extractPayload.splitMethod} split) and mapped topics.`,
      });
      router.refresh();
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : "PYQ analysis interrupted.";
      setErrorMessage(msg);
      showToast({
        variant: "error",
        title: "PYQ processing interrupted",
        description: msg,
      });
      await fetchAnalysis(selectedSubjectId, threshold);
    } finally {
      setUploadStage(null);
    }
  }

  async function handleRetryClassification() {
    if (!selectedSubjectId) return;
    const idsToClassify =
      pendingClassifyIds.length > 0
        ? pendingClassifyIds
        : (analysis?.questions
            .filter((q) => q.topicId === null)
            .map((q) => q.id) ?? []);

    if (idsToClassify.length === 0) return;

    setErrorMessage(null);
    try {
      await runClassifyBatches(selectedSubjectId, idsToClassify);
      await fetchAnalysis(selectedSubjectId, threshold);
      showToast({
        variant: "success",
        title: "Remaining questions classified",
        description: "Topic frequencies and marks breakdown updated.",
      });
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : "Classification failed.";
      setErrorMessage(msg);
      showToast({
        variant: "error",
        title: "Classification error",
        description: msg,
      });
    } finally {
      setUploadStage(null);
    }
  }

  async function handleApplyImportance() {
    if (!selectedSubjectId) return;
    setApplyingImportance(true);
    try {
      const res = await fetch("/api/pyq/apply-importance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subjectId: selectedSubjectId,
          threshold,
        }),
      });
      const payload = (await res.json()) as {
        error?: string;
        updatedCount?: number;
        analysis?: SubjectPyqAnalysis;
      };

      if (!res.ok) {
        throw new Error(payload.error ?? "Failed to apply topic importance.");
      }

      if (payload.analysis) {
        setAnalysis(payload.analysis);
      }

      showToast({
        variant: "success",
        title: "Topic importance updated",
        description:
          payload.updatedCount && payload.updatedCount > 0
            ? `Boosted ${payload.updatedCount} topic importance score(s) from PYQ frequency.`
            : "All topic importance scores already match PYQ frequency.",
      });
      router.refresh();
    } catch (error) {
      showToast({
        variant: "error",
        title: "Update failed",
        description:
          error instanceof Error ? error.message : "Could not update topics.",
      });
    } finally {
      setApplyingImportance(false);
    }
  }

  const kpis: KpiMetric[] = analysis
    ? [
        {
          id: "pyq-papers",
          label: "PAPERS UPLOADED",
          value: String(analysis.papers.length),
          unit: analysis.papers.length === 1 ? "paper" : "papers",
          pillText: analysis.papers.length >= 2 ? "Cross-year active" : "Add 2nd paper",
          pillTone: analysis.papers.length >= 2 ? "sage" : "amber",
          helper: "Normalized & stored in Postgres",
          icon: "book",
        },
        {
          id: "pyq-questions",
          label: "EXTRACTED QUESTIONS",
          value: String(analysis.questions.length),
          unit: "questions",
          pillText:
            analysis.unclassifiedCount > 0
              ? `${analysis.unclassifiedCount} unclassified`
              : "100% mapped",
          pillTone: analysis.unclassifiedCount > 0 ? "amber" : "sage",
          helper: "Heuristic split + batched LLM classification",
          icon: "list",
        },
        {
          id: "pyq-repeats",
          label: "REPEATED / SIMILAR",
          value: String(analysis.repeatedGroups.length),
          unit: "groups",
          pillText: `Threshold ${(threshold * 100).toFixed(0)}%`,
          pillTone: analysis.repeatedGroups.length > 0 ? "crimson" : "neutral",
          helper: analysis.usedPgTrgmRpc
            ? "Postgres pg_trgm + SHA-256 hash"
            : "SHA-256 hash + local trigram fallback",
          icon: "flame",
        },
        {
          id: "pyq-marks",
          label: "TAGGED PAPER MARKS",
          value: String(analysis.marksDistribution.totalTaggedMarks),
          unit: "marks",
          pillText: `${analysis.topicFrequencies.filter((t) => t.questionCount > 0).length} tested topics`,
          pillTone: "dark",
          helper: `${analysis.marksDistribution.unspecifiedMarksCount} without mark tags`,
          icon: "award",
        },
      ]
    : [];

  const maxTopicQuestions = Math.max(
    ...(analysis?.topicFrequencies.map((t) => t.questionCount) ?? [1]),
    1
  );
  const pendingUpdatesCount =
    analysis?.topicFrequencies.filter(
      (t) => t.suggestedImportance !== t.currentImportance
    ).length ?? 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-[10px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
            <span>EXAM INTELLIGENCE &amp; PAST PAPER ANALYTICS</span>
            {analysis && (
              <StatusBadge
                label={
                  analysis.usedPgTrgmRpc
                    ? "Postgres pg_trgm Active"
                    : "Local Trigram Fallback"
                }
                tone={analysis.usedPgTrgmRpc ? "sage" : "amber"}
              />
            )}
          </div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            PYQ Analysis &amp; Repeated Questions
          </h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Upload previous-year question papers (PDF/DOCX/TXT) to detect exact &amp; pg_trgm near-duplicate questions, view marks distribution, and boost syllabus topic priorities.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            render={<Link href="/schedule" />}
            variant="outline"
            size="sm"
            className="rounded-xl bg-card"
          >
            <TrendingUp className="size-3.5" />
            Open Scheduler
          </Button>
          {analysis && (
            <Button
              type="button"
              size="sm"
              disabled={applyingImportance}
              onClick={() => void handleApplyImportance()}
              className="rounded-xl bg-primary text-primary-foreground"
            >
              {applyingImportance ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Sparkles className="size-3.5" />
              )}
              {pendingUpdatesCount > 0
                ? `Apply Importance Updates (${pendingUpdatesCount})`
                : "Sync Topic Importance"}
            </Button>
          )}
        </div>
      </div>

      {/* Errors */}
      {(loadError || errorMessage) && (
        <Card className="rounded-2xl border border-destructive/30 bg-tone-crimson/20 py-4 ring-0">
          <CardContent className="flex flex-col gap-3 px-5 sm:flex-row sm:items-center sm:justify-between text-xs">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
              <div>
                <p className="font-bold text-destructive">
                  PYQ Analysis Notice
                </p>
                <p className="mt-0.5 text-muted-foreground">
                  {loadError ?? errorMessage}
                </p>
              </div>
            </div>
            {(pendingClassifyIds.length > 0 ||
              (analysis?.unclassifiedCount ?? 0) > 0) && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void handleRetryClassification()}
                className="shrink-0 rounded-xl bg-card"
              >
                <RefreshCw className="size-3.5" />
                Retry Batch Classification
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      {subjects.length === 0 ? (
        <EmptyState
          title="Create a subject first"
          description="Add a subject and syllabus topics before uploading previous-year question papers."
          actionLabel="Go to Subjects"
          onAction={() => router.push("/subjects")}
        />
      ) : (
        <>
          {/* Upload + Controls Bar */}
          <Card className="rounded-2xl border border-border bg-card py-5 ring-0">
            <CardContent className="space-y-4 px-5">
              <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_140px_220px_auto]">
                <label className="space-y-1 text-xs">
                  <span className="font-semibold">Subject</span>
                  <select
                    value={selectedSubjectId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSelectedSubjectId(nextId);
                      void fetchAnalysis(nextId, threshold);
                    }}
                    aria-label="Select subject for PYQ analysis"
                    className="h-9 w-full rounded-xl border border-border bg-surface-warm/60 px-3 text-xs font-medium"
                  >
                    {subjects.map((sub) => (
                      <option key={sub.id} value={sub.id}>
                        {sub.name} ({sub.totalTopics} topics)
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1 text-xs">
                  <span className="font-semibold">Paper Year</span>
                  <Input
                    type="number"
                    min={1900}
                    max={2100}
                    value={yearInput}
                    onChange={(e) => setYearInput(e.target.value)}
                    placeholder="2024"
                    className="h-9 rounded-xl bg-surface-warm/50 text-xs tabular-nums"
                  />
                </label>

                <label className="space-y-1 text-xs">
                  <span className="flex items-center justify-between font-semibold">
                    <span className="inline-flex items-center gap-1">
                      <SlidersHorizontal className="size-3" />
                      pg_trgm Similarity
                    </span>
                    <span className="tabular-nums">
                      {(threshold * 100).toFixed(0)}%
                    </span>
                  </span>
                  <div className="flex h-9 items-center gap-2 rounded-xl border border-border bg-surface-warm/50 px-3">
                    <input
                      type="range"
                      min={0.3}
                      max={0.85}
                      step={0.05}
                      value={threshold}
                      onChange={(e) => setThreshold(Number(e.target.value))}
                      onMouseUp={() =>
                        void fetchAnalysis(selectedSubjectId, threshold)
                      }
                      onTouchEnd={() =>
                        void fetchAnalysis(selectedSubjectId, threshold)
                      }
                      aria-label="Near-duplicate similarity threshold"
                      className="w-full accent-primary"
                    />
                  </div>
                </label>

                <div className="flex items-end gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.docx,.txt"
                    onChange={(e) => void handleFileSelected(e)}
                    className="hidden"
                  />
                  <Button
                    type="button"
                    disabled={Boolean(uploadStage) || !selectedSubjectId}
                    onClick={() => fileInputRef.current?.click()}
                    className="h-9 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground"
                  >
                    {uploadStage ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <CloudUpload className="size-3.5" />
                    )}
                    Upload Paper (PDF/DOCX)
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={loadingAnalysis}
                    onClick={() =>
                      void fetchAnalysis(selectedSubjectId, threshold)
                    }
                    className="h-9 rounded-xl bg-card"
                  >
                    <RefreshCw
                      className={cn(
                        "size-3.5",
                        loadingAnalysis && "animate-spin"
                      )}
                    />
                  </Button>
                </div>
              </div>

              {uploadStage && (
                <div className="space-y-1.5 rounded-xl border border-border bg-surface-warm/60 p-3 text-xs">
                  <div className="flex items-center justify-between font-semibold">
                    <span>{uploadStage.label}</span>
                    <span className="tabular-nums">{uploadStage.percent}%</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary transition-all"
                      style={{ width: `${uploadStage.percent}%` }}
                    />
                  </div>
                </div>
              )}

              {analysis && analysis.unclassifiedCount > 0 && !uploadStage && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-700/20 bg-tone-amber/40 px-3.5 py-2.5 text-xs">
                  <span>
                    {analysis.unclassifiedCount} question(s) are not yet mapped to a topic.
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void handleRetryClassification()}
                    className="h-7 rounded-lg bg-card text-[11px]"
                  >
                    <Sparkles className="size-3" />
                    Classify Now (15/batch)
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          {analysis && analysis.papers.length === 0 ? (
            <EmptyState
              title={`No PYQ papers uploaded for ${analysis.subjectName}`}
              description="Upload 2 or more previous-year question papers (PDF, DOCX, or TXT) above to uncover repeated questions, hot topics, and marks breakdown."
              actionLabel="Upload First Paper"
              onAction={() => fileInputRef.current?.click()}
            />
          ) : (
            analysis && (
              <>
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  {kpis.map((metric) => (
                    <KpiCard key={metric.id} metric={metric} />
                  ))}
                </div>

                {/* Repeated & Near-Duplicate Questions */}
                <Card className="rounded-2xl border border-border bg-card py-5 ring-0">
                  <CardContent className="space-y-4 px-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="text-base font-bold">
                          Repeated &amp; Near-Duplicate Questions
                        </h2>
                        <p className="text-xs text-muted-foreground">
                          Detected via normalized SHA-256 exact hashing and pg_trgm similarity &ge;{" "}
                          {(threshold * 100).toFixed(0)}%
                        </p>
                      </div>
                      <StatusBadge
                        label={`${analysis.repeatedGroups.length} Repeat Groups`}
                        tone={
                          analysis.repeatedGroups.length > 0
                            ? "crimson"
                            : "neutral"
                        }
                      />
                    </div>

                    {analysis.papers.length < 2 && (
                      <p className="rounded-xl border border-amber-700/20 bg-tone-amber/40 px-3.5 py-2.5 text-xs">
                        1 paper uploaded so far. Upload a 2nd paper from another year above to detect cross-paper repeats.
                      </p>
                    )}

                    {analysis.repeatedGroups.length === 0 ? (
                      <p className="rounded-xl bg-muted/50 px-3.5 py-3 text-xs text-muted-foreground">
                        No repeated or near-duplicate questions matched at the{" "}
                        {(threshold * 100).toFixed(0)}% similarity threshold. Try lowering the threshold slider above.
                      </p>
                    ) : (
                      <VirtualList
                        items={analysis.repeatedGroups}
                        estimateHeight={132}
                        className="space-y-3"
                        getKey={(group) => group.groupId}
                        renderItem={(group) => (
                          <div
                            className="space-y-2 rounded-xl border border-border bg-surface-warm/45 p-4 text-xs"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <StatusBadge
                                  label={
                                    group.matchType === "exact"
                                      ? "Exact Repeat"
                                      : `Near Duplicate · ${(group.maxSimilarity * 100).toFixed(0)}%`
                                  }
                                  tone={
                                    group.matchType === "exact"
                                      ? "crimson"
                                      : "amber"
                                  }
                                />
                                <StatusBadge
                                  label={`${group.occurrenceCount}× across ${group.distinctPaperCount} paper(s)`}
                                  tone="dark"
                                />
                                {group.topicName && (
                                  <StatusBadge
                                    label={group.topicName}
                                    tone="sage"
                                  />
                                )}
                              </div>
                              {group.years.length > 0 && (
                                <span className="text-[11px] font-semibold text-muted-foreground tabular-nums">
                                  Years: {group.years.join(", ")}
                                </span>
                              )}
                            </div>

                            <p className="text-sm font-bold leading-snug">
                              {group.canonicalText}
                            </p>

                            <ul className="space-y-1 border-t border-border/60 pt-2 text-[11px] text-muted-foreground">
                              {group.members.map((member) => (
                                <li
                                  key={member.id}
                                  className="flex flex-wrap items-center justify-between gap-2"
                                >
                                  <span className="truncate">
                                    • {member.text}
                                  </span>
                                  <span className="shrink-0 tabular-nums">
                                    {member.year ?? "Paper"}{" "}
                                    {member.marks ? `· ${member.marks}M` : ""}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      />
                    )}
                  </CardContent>
                </Card>

                {/* Topic Frequency + Marks Distribution Grid */}
                <div className="grid gap-5 lg:grid-cols-12">
                  {/* Frequently Tested Topics */}
                  <Card className="rounded-2xl border border-border bg-card py-5 ring-0 lg:col-span-7">
                    <CardContent className="space-y-4 px-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h2 className="text-base font-bold">
                            Frequently Tested Topics &amp; Importance Boost
                          </h2>
                          <p className="text-xs text-muted-foreground">
                            Maps question count &amp; weight directly to topic importance (1–5) for the scheduler
                          </p>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={applyingImportance}
                          onClick={() => void handleApplyImportance()}
                          className="h-8 rounded-xl bg-card text-xs"
                        >
                          <CheckCircle2 className="size-3.5" />
                          Update Topic Importance
                        </Button>
                      </div>

                      {analysis.topicFrequencies.length === 0 ? (
                        <p className="rounded-xl bg-muted/50 px-3.5 py-3 text-xs text-muted-foreground">
                          Add syllabus topics to this subject to track topic-by-topic frequency.
                        </p>
                      ) : (
                        <VirtualList
                          items={analysis.topicFrequencies}
                          estimateHeight={84}
                          className="space-y-3"
                          getKey={(item) => item.topicId}
                          renderItem={(item) => {
                            const widthPct = Math.round(
                              (item.questionCount / maxTopicQuestions) * 100
                            );
                            const boosted =
                              item.suggestedImportance > item.currentImportance;

                            return (
                              <div
                                className="space-y-1.5 rounded-xl border border-border bg-surface-warm/40 p-3 text-xs"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="font-bold">
                                    {item.topicName}
                                  </span>
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <StatusBadge
                                      label={`${item.questionCount} Qs (${item.sharePercent}%)`}
                                      tone={
                                        item.questionCount > 0 ? "dark" : "neutral"
                                      }
                                    />
                                    {item.totalMarks > 0 && (
                                      <StatusBadge
                                        label={`${item.totalMarks}M`}
                                        tone="outline"
                                      />
                                    )}
                                    <StatusBadge
                                      label={
                                        boosted
                                          ? `Imp ${item.currentImportance} → ${item.suggestedImportance}`
                                          : `Imp ${item.currentImportance}/5`
                                      }
                                      tone={boosted ? "amber" : "sage"}
                                    />
                                  </div>
                                </div>

                                <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                                  <div
                                    className="h-full rounded-full bg-primary transition-all"
                                    style={{ width: `${widthPct}%` }}
                                  />
                                </div>

                                <div className="flex flex-wrap items-center justify-between text-[11px] text-muted-foreground">
                                  <span>
                                    {item.yearsAppeared.length > 0
                                      ? `Appeared in: ${item.yearsAppeared.join(", ")}`
                                      : "Not yet matched in uploaded papers"}
                                  </span>
                                  <span className="tabular-nums">
                                    Scheduler Priority:{" "}
                                    {item.currentPriorityScore.toFixed(1)}
                                    {boosted
                                      ? ` → ${item.projectedPriorityScore.toFixed(1)}`
                                      : ""}
                                  </span>
                                </div>
                              </div>
                            );
                          }}
                        />
                      )}
                    </CardContent>
                  </Card>

                  {/* Marks Distribution & Papers */}
                  <div className="space-y-5 lg:col-span-5">
                    <Card className="rounded-2xl border border-border bg-card py-5 ring-0">
                      <CardContent className="space-y-3.5 px-5">
                        <div className="flex items-center gap-2">
                          <BarChart3 className="size-4 text-muted-foreground" />
                          <h2 className="text-base font-bold">
                            Marks Distribution
                          </h2>
                        </div>

                        {analysis.marksDistribution.byTopic.length === 0 ? (
                          <p className="rounded-xl bg-muted/50 px-3.5 py-3 text-xs text-muted-foreground">
                            No marks breakdown recorded yet.
                          </p>
                        ) : (
                          <div className="space-y-2 text-xs">
                            {analysis.marksDistribution.byTopic.map((row) => (
                              <div
                                key={row.topicId ?? "unclassified"}
                                className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface-warm/45 px-3 py-2"
                              >
                                <span className="truncate font-semibold">
                                  {row.topicName}
                                </span>
                                <span className="shrink-0 text-muted-foreground tabular-nums">
                                  {row.marks > 0 ? `${row.marks} marks · ` : ""}
                                  {row.questionCount} Qs
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </CardContent>
                    </Card>

                    <Card className="rounded-2xl border border-border bg-card py-5 ring-0">
                      <CardContent className="space-y-3 px-5">
                        <div className="flex items-center gap-2">
                          <FileText className="size-4 text-muted-foreground" />
                          <h2 className="text-base font-bold">
                            Uploaded Past Papers
                          </h2>
                        </div>

                        <div className="space-y-2 text-xs">
                          {analysis.papers.map((paper) => (
                            <div
                              key={paper.id}
                              className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2.5"
                            >
                              <div className="min-w-0">
                                <p className="truncate font-semibold">
                                  {paper.fileName}
                                </p>
                                <p className="text-[11px] text-muted-foreground tabular-nums">
                                  Year: {paper.year ?? "Unspecified"}
                                </p>
                              </div>
                              <StatusBadge
                                label={`${paper.questionCount} Qs`}
                                tone="outline"
                              />
                            </div>
                          ))}
                        </div>
                      </CardContent>
                    </Card>
                  </div>
                </div>
              </>
            )
          )}
        </>
      )}

      {/* Admin-Free Daily AI Usage & Rate Limit Log */}
      <Card className="rounded-2xl border border-border bg-card py-5 ring-0">
        <CardContent className="space-y-4 px-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold">
                  Daily AI Usage &amp; Provider Cache Log
                </h2>
                <StatusBadge
                  label={`${llmUsage.usedToday} / ${llmUsage.dailyLimit} live calls today`}
                  tone={llmUsage.remainingToday <= 3 ? "crimson" : "sage"}
                />
                <StatusBadge
                  label={`${llmUsage.cacheHitRatePercent}% cache hits`}
                  tone="amber"
                />
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Live external AI calls are capped at {llmUsage.dailyLimit}/day per user on free tiers. Cache hits do not count toward your limit.
              </p>
            </div>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void refreshLlmUsage()}
              className="h-8 rounded-xl bg-card text-xs"
            >
              <RefreshCw className="size-3.5" />
              Refresh Log
            </Button>
          </div>

          {!llmUsage.tableAvailable ? (
            <p className="rounded-xl border border-amber-700/20 bg-tone-amber/35 px-3.5 py-2.5 text-xs">
              Run{" "}
              <code className="font-mono">
                supabase/migrations/004_llm_rate_limit_and_usage.sql
              </code>{" "}
              in Supabase SQL Editor to persist daily LLM usage logs and per-user rate limits.
            </p>
          ) : llmUsage.totalRequests === 0 ? (
            <p className="rounded-xl bg-muted/50 px-3.5 py-3 text-xs text-muted-foreground">
              No AI requests logged yet for this account. Extracting a syllabus, generating notes/quizzes, or classifying PYQs will log provider and cache-hit metrics here.
            </p>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-2">
                <p className="text-xs font-bold">Usage by Day</p>
                <div className="space-y-1.5 text-xs">
                  {llmUsage.byDay.slice(0, 7).map((day) => (
                    <div
                      key={day.date}
                      className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface-warm/45 px-3 py-2 tabular-nums"
                    >
                      <span className="font-semibold">{day.date}</span>
                      <span className="text-muted-foreground">
                        {day.liveCalls} live · {day.cacheHits} cached
                        {day.failures > 0 ? ` · ${day.failures} failed` : ""}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-bold">Usage by Provider &amp; Cache</p>
                <div className="space-y-1.5 text-xs">
                  {llmUsage.byProvider.map((prov) => (
                    <div
                      key={prov.provider}
                      className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface-warm/45 px-3 py-2 tabular-nums"
                    >
                      <span className="font-semibold uppercase">
                        {prov.provider}
                      </span>
                      <span className="text-muted-foreground">
                        {prov.count} total ({prov.cacheHits} cache hits
                        {prov.failures > 0 ? ` · ${prov.failures} errors` : ""})
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
