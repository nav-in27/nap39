"use client";

import {
  useRef,
  useState,
  useSyncExternalStore,
  type DragEvent,
  type FormEvent,
} from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  BookOpen,
  ChevronRight,
  CloudUpload,
  FileText,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/shared/status-badge";
import { EmptyState } from "@/components/shared/empty-state";
import { useToast } from "@/components/shared/toast-provider";
import { validateCreateSubjectClient } from "@/lib/db/client-validators";

const SyllabusReview = dynamic(() =>
  import("@/components/upload/syllabus-review").then(
    (mod) => mod.SyllabusReview
  )
);
import type { SubjectWithStats } from "@/lib/db/subjects";
import {
  analyzeSyllabusCoverage,
  buildMissedSyllabusChunkText,
  type SyllabusCoverageReport,
} from "@/lib/parsers/coverage";
import type { ExtractedUnit, SyllabusExtraction } from "@/lib/parsers/merge-syllabus";
import type { UploadData } from "@/lib/mock";

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_EXTENSIONS = [".pdf", ".docx", ".txt"];
const PENDING_REVIEW_STORAGE_KEY = "nap39_pending_syllabus_review_v1";
const MAX_RECOVERY_PASSES = 2;

type PreparedReview = {
  subjectId: string;
  subjectName: string;
  syllabusHash: string;
  reused: boolean;
  units: ExtractedUnit[];
  extractedText?: string | null;
  coverage?: SyllabusCoverageReport | null;
};

let cachedRawDraft: string | null = null;
let cachedParsedDraft: PreparedReview | null = null;

function subscribePendingReview(callback: () => void) {
  window.addEventListener("nap39-pending-review", callback);
  return () => window.removeEventListener("nap39-pending-review", callback);
}

function getPendingReviewSnapshot(): PreparedReview | null {
  try {
    const raw = window.sessionStorage.getItem(PENDING_REVIEW_STORAGE_KEY);
    if (raw === cachedRawDraft) {
      return cachedParsedDraft;
    }
    cachedRawDraft = raw;
    if (!raw) {
      cachedParsedDraft = null;
      return null;
    }
    const parsed = JSON.parse(raw) as PreparedReview;
    cachedParsedDraft =
      parsed?.subjectId && Array.isArray(parsed.units) ? parsed : null;
    return cachedParsedDraft;
  } catch {
    return null;
  }
}

interface UploadViewProps {
  userId: string;
  initialSubjects: SubjectWithStats[];
  template: UploadData;
  loadError?: string | null;
}

type ExtractionProgress = {
  stage: "uploading" | "preparing" | "extracting" | "merging";
  label: string;
  percent: number;
};

export function UploadView({
  userId,
  initialSubjects,
  template,
  loadError = null,
}: UploadViewProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [subjects, setSubjects] = useState<SubjectWithStats[]>(initialSubjects);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(
    initialSubjects[0]?.id ?? ""
  );
  const [newSubjectOpen, setNewSubjectOpen] = useState(
    initialSubjects.length === 0
  );
  const [newSubjectName, setNewSubjectName] = useState("");
  const [newSubjectExamDate, setNewSubjectExamDate] = useState("");
  const [creatingSubject, setCreatingSubject] = useState(false);

  const [isDragging, setIsDragging] = useState(false);
  const [progress, setProgress] = useState<ExtractionProgress | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pendingChunks, setPendingChunks] = useState<{
    subjectId: string;
    subjectName: string;
    hash: string;
    extractedText?: string;
    chunks: string[];
    completed: SyllabusExtraction[];
    nextIndex: number;
  } | null>(null);

  const [reviewData, setReviewData] = useState<PreparedReview | null>(null);
  const reviewRef = useRef<HTMLDivElement | null>(null);
  const storedReview = useSyncExternalStore(
    subscribePendingReview,
    getPendingReviewSnapshot,
    () => null
  );
  const activeReview =
    reviewData ??
    (storedReview && initialSubjects.some((s) => s.id === storedReview.subjectId)
      ? storedReview
      : null);

  function updatePendingReview(next: PreparedReview | null) {
    setReviewData(next);
    try {
      if (next) {
        window.sessionStorage.setItem(
          PENDING_REVIEW_STORAGE_KEY,
          JSON.stringify(next)
        );
        requestAnimationFrame(() => {
          reviewRef.current?.scrollIntoView({
            behavior: "smooth",
            block: "start",
          });
        });
      } else {
        window.sessionStorage.removeItem(PENDING_REVIEW_STORAGE_KEY);
      }
      window.dispatchEvent(new Event("nap39-pending-review"));
    } catch {
      // Ignore storage quota errors
    }
  }

  async function handleCreateSubject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = validateCreateSubjectClient({
      name: newSubjectName,
      examDate: newSubjectExamDate || null,
    });

    if (!parsed.success) {
      showToast({
        variant: "error",
        title: "Invalid Subject",
        description: parsed.errorMessage,
      });
      return;
    }

    setCreatingSubject(true);
    try {
      const res = await fetch("/api/subjects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const payload = (await res.json().catch(() => null)) as {
        subject?: SubjectWithStats;
        error?: string;
      } | null;

      if (!res.ok || !payload?.subject) {
        throw new Error(payload?.error ?? "Could not create subject.");
      }

      const created: SubjectWithStats = {
        ...payload.subject,
        totalTopics: 0,
        completedTopics: 0,
        totalEstimatedMinutes: 0,
      };
      setSubjects((prev) => [created, ...prev]);
      setSelectedSubjectId(created.id);
      setNewSubjectName("");
      setNewSubjectExamDate("");
      setNewSubjectOpen(false);
      showToast({
        variant: "success",
        title: "Subject ready",
        description: `Now upload your syllabus for ${created.name}.`,
      });
      router.refresh();
    } catch (error) {
      showToast({
        variant: "error",
        title: "Create Failed",
        description:
          error instanceof Error ? error.message : "Could not create subject.",
      });
    } finally {
      setCreatingSubject(false);
    }
  }

  async function runChunkExtractionLoop(state: {
    subjectId: string;
    subjectName: string;
    hash: string;
    extractedText?: string;
    chunks: string[];
    completed: SyllabusExtraction[];
    nextIndex: number;
  }) {
    const collected = [...state.completed];

    for (let i = state.nextIndex; i < state.chunks.length; i++) {
      const pct = Math.round(35 + ((i + 1) / state.chunks.length) * 45);
      setProgress({
        stage: "extracting",
        label: `Extracting syllabus topics (chunk ${i + 1} of ${state.chunks.length})...`,
        percent: pct,
      });

      const chunkRes = await fetch("/api/syllabus/extract-chunk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subjectName: state.subjectName,
          chunkText: state.chunks[i],
          chunkIndex: i,
          totalChunks: state.chunks.length,
          mode: "chunk",
        }),
      });

      const chunkPayload = (await chunkRes.json().catch(() => null)) as {
        units?: ExtractedUnit[];
        error?: string;
      } | null;

      if (!chunkRes.ok || !chunkPayload?.units) {
        setPendingChunks({
          ...state,
          completed: collected,
          nextIndex: i,
        });
        throw new Error(
          chunkPayload?.error ??
            `Chunk ${i + 1} extraction failed. Click Retry Remaining Chunks.`
        );
      }

      collected.push({ units: chunkPayload.units });
    }

    setProgress({
      stage: "merging",
      label: "Merging units and checking syllabus coverage...",
      percent: 84,
    });

    const { mergeSyllabusChunks } = await import(
      "@/lib/parsers/merge-syllabus"
    );
    let merged = mergeSyllabusChunks(collected);
    let coverage: SyllabusCoverageReport | null = state.extractedText
      ? analyzeSyllabusCoverage(state.extractedText, merged)
      : null;

    if (state.extractedText && coverage) {
      for (
        let pass = 0;
        pass < MAX_RECOVERY_PASSES &&
        coverage.uncoveredLines.length > 0 &&
        coverage.coveragePercent < 100;
        pass++
      ) {
        const missedText = buildMissedSyllabusChunkText(
          coverage.uncoveredLines,
          2500
        );
        if (!missedText) break;

        const missingPhrases = coverage.uncoveredItems
          .slice(0, 60)
          .map((item) => item.phrase);

        setProgress({
          stage: "extracting",
          label: `Second pass recovery (${pass + 1}/${MAX_RECOVERY_PASSES}): checking ${missingPhrases.length} missed phrase(s)...`,
          percent: Math.min(96, 88 + pass * 4),
        });

        const recoveryRes = await fetch("/api/syllabus/extract-chunk", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            subjectName: state.subjectName,
            chunkText: missedText,
            chunkIndex: pass,
            totalChunks: MAX_RECOVERY_PASSES,
            mode: "missed",
            missingPhrases,
          }),
        });

        const recoveryPayload = (await recoveryRes.json().catch(() => null)) as {
          units?: ExtractedUnit[];
          error?: string;
        } | null;

        if (!recoveryRes.ok || !recoveryPayload?.units) {
          throw new Error(
            recoveryPayload?.error ??
              `Recovery pass ${pass + 1} failed. Please retry extraction.`
          );
        }

        const nextMerged = mergeSyllabusChunks([
          merged,
          { units: recoveryPayload.units },
        ]);
        const nextCoverage = analyzeSyllabusCoverage(
          state.extractedText,
          nextMerged
        );

        const improved =
          nextCoverage.coveredPhrases > coverage.coveredPhrases ||
          nextCoverage.extractedTopicCount > coverage.extractedTopicCount;

        merged = nextMerged;
        coverage = nextCoverage;

        if (!improved) {
          break;
        }
      }
    }

    setPendingChunks(null);
    setProgress(null);
    updatePendingReview({
      subjectId: state.subjectId,
      subjectName: state.subjectName,
      syllabusHash: state.hash,
      reused: false,
      units: merged.units,
      extractedText: state.extractedText ?? null,
      coverage,
    });

    const totalTopics = merged.units.reduce((acc, u) => acc + u.topics.length, 0);
    showToast({
      variant: "success",
      title: "Extraction complete",
      description: coverage
        ? `Extracted ${totalTopics} topics across ${merged.units.length} unit(s) (${coverage.coveragePercent}% coverage).`
        : `Found ${merged.units.length} unit(s) and ${totalTopics} topics. Review before saving.`,
    });
  }

  async function handleFileSelected(file: File | undefined) {
    if (!file) return;
    setErrorMessage(null);
    setPendingChunks(null);

    if (!selectedSubjectId) {
      const msg = "Please create or select a target subject first.";
      setErrorMessage(msg);
      setNewSubjectOpen(true);
      showToast({ variant: "error", title: "Select Subject", description: msg });
      return;
    }

    const lower = file.name.toLowerCase();
    const hasValidExt = ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
    if (!hasValidExt) {
      const msg = "Unsupported format. Upload a .pdf, .docx, or .txt syllabus.";
      setErrorMessage(msg);
      showToast({ variant: "error", title: "Invalid File", description: msg });
      return;
    }

    if (file.size === 0 || file.size > MAX_FILE_BYTES) {
      const msg = "Syllabus file must be between 1 byte and 10 MB.";
      setErrorMessage(msg);
      showToast({ variant: "error", title: "Invalid Size", description: msg });
      return;
    }

    const targetSubject = subjects.find((s) => s.id === selectedSubjectId);
    const subjectName = targetSubject?.name ?? "Subject";

    try {
      setProgress({
        stage: "uploading",
        label: `Uploading ${file.name} to private storage...`,
        percent: 15,
      });

      const { createSupabaseBrowserClient } = await import(
        "@/lib/db/supabase-browser"
      );
      const supabase = createSupabaseBrowserClient();
      const safeFileName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const storagePath = `${userId}/syllabi/${Date.now()}-${safeFileName}`;

      const { error: uploadError } = await supabase.storage
        .from("uploads")
        .upload(storagePath, file, {
          contentType: file.type || undefined,
          upsert: false,
        });

      if (uploadError) {
        throw new Error(
          `Storage upload failed: ${uploadError.message}. Verify the private "uploads" bucket and storage policies from 001_init.sql.`
        );
      }

      setProgress({
        stage: "preparing",
        label: "Extracting document text & checking syllabus hash...",
        percent: 32,
      });

      const prepRes = await fetch("/api/syllabus/prepare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subjectId: selectedSubjectId,
          storagePath,
          fileName: file.name,
          mimeType: file.type || undefined,
          fileSize: file.size,
        }),
      });

      const prepPayload = (await prepRes.json().catch(() => null)) as {
        reused?: boolean;
        hash?: string;
        subjectName?: string;
        units?: ExtractedUnit[];
        chunks?: string[];
        extractedText?: string;
        coverage?: SyllabusCoverageReport | null;
        error?: string;
      } | null;

      if (!prepRes.ok || !prepPayload?.hash) {
        throw new Error(
          prepPayload?.error ?? "Failed to extract text from syllabus."
        );
      }

      if (prepPayload.reused && prepPayload.units) {
        setProgress(null);
        updatePendingReview({
          subjectId: selectedSubjectId,
          subjectName,
          syllabusHash: prepPayload.hash,
          reused: true,
          units: prepPayload.units,
          extractedText: prepPayload.extractedText ?? null,
          coverage: prepPayload.coverage ?? null,
        });
        showToast({
          variant: "success",
          title: "Duplicate syllabus detected",
          description:
            "Reused previously extracted units & topics with zero LLM calls.",
        });
        return;
      }

      const chunks = prepPayload.chunks ?? [];
      if (chunks.length === 0) {
        throw new Error("No extractable chunks found in this syllabus.");
      }

      await runChunkExtractionLoop({
        subjectId: selectedSubjectId,
        subjectName,
        hash: prepPayload.hash,
        extractedText: prepPayload.extractedText,
        chunks,
        completed: [],
        nextIndex: 0,
      });
    } catch (error) {
      setProgress(null);
      const msg =
        error instanceof Error ? error.message : "Syllabus processing failed.";
      setErrorMessage(msg);
      showToast({
        variant: "error",
        title: "Extraction Error",
        description: msg,
      });
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }

  async function handleRetryPending() {
    if (!pendingChunks) return;
    setErrorMessage(null);
    try {
      await runChunkExtractionLoop(pendingChunks);
    } catch (error) {
      setProgress(null);
      const msg =
        error instanceof Error ? error.message : "Chunk retry failed.";
      setErrorMessage(msg);
      showToast({ variant: "error", title: "Retry Failed", description: msg });
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    void handleFileSelected(file);
  }

  const indexedSubjectsCount = subjects.filter((s) => Boolean(s.syllabus_hash)).length;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl space-y-1.5">
          <p className="text-[10px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
            {template.eyebrow}
          </p>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            {template.title}
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Upload a text-based PDF, DOCX, or TXT syllabus (max 10 MB) to
            extract units and topics into your subjects.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <div className="flex items-center gap-2.5 rounded-2xl border border-border bg-card px-4 py-2.5">
            <BookOpen className="size-4 text-muted-foreground" />
            <div>
              <p className="text-[9px] font-semibold tracking-wider text-muted-foreground uppercase">
                YOUR SUBJECTS
              </p>
              <p className="text-sm font-bold">{subjects.length} Active</p>
            </div>
          </div>
          <div className="flex items-center gap-2.5 rounded-2xl border border-border bg-card px-4 py-2.5">
            <Sparkles className="size-4 text-tone-sage-foreground" />
            <div>
              <p className="text-[9px] font-semibold tracking-wider text-muted-foreground uppercase">
                HASH INDEXED
              </p>
              <p className="text-sm font-bold">
                {indexedSubjectsCount} Syllabi
              </p>
            </div>
          </div>
        </div>
      </div>

      {loadError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-destructive/25 bg-tone-crimson p-4 text-xs text-tone-crimson-foreground"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {/* Editable Review Screen (shown once extraction finishes) */}
      {activeReview && (
        <div ref={reviewRef} id="syllabus-review-panel">
          <SyllabusReview
            subjectId={activeReview.subjectId}
            subjectName={activeReview.subjectName}
            syllabusHash={activeReview.syllabusHash}
            reused={activeReview.reused}
            initialUnits={activeReview.units}
            extractedText={activeReview.extractedText ?? null}
            initialCoverage={activeReview.coverage ?? null}
            onSaved={() => updatePendingReview(null)}
            onDiscard={() => updatePendingReview(null)}
          />
        </div>
      )}

      {/* Category 01 (Real Syllabus Upload) & Category 02 (PYQs - upcoming) */}
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Category 01: Real Syllabus Upload */}
        <Card className="rounded-2xl border border-border bg-card py-5 ring-0">
          <CardContent className="space-y-4 px-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex size-8 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                  <BookOpen className="size-4" />
                </span>
                <div>
                  <p className="text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                    CATEGORY 01 · REAL SUPABASE STORAGE
                  </p>
                  <h2 className="text-sm font-bold">
                    Syllabus &amp; Lesson Modules
                  </h2>
                </div>
              </div>
              <Button
                type="button"
                size="sm"
                onClick={() => setNewSubjectOpen((prev) => !prev)}
                className="h-8 rounded-xl bg-primary px-3 text-xs font-semibold text-primary-foreground"
              >
                <Plus className="size-3.5" />
                New Subject
              </Button>
            </div>

            {newSubjectOpen && (
              <form
                onSubmit={(e) => void handleCreateSubject(e)}
                className="grid gap-2.5 rounded-2xl border border-border bg-surface-warm/60 p-3.5 sm:grid-cols-[1fr_150px_auto]"
              >
                <Input
                  value={newSubjectName}
                  onChange={(e) => setNewSubjectName(e.target.value)}
                  placeholder="Subject name (e.g., Computer Networks)"
                  required
                  className="h-9 rounded-xl bg-card text-xs"
                />
                <Input
                  type="date"
                  value={newSubjectExamDate}
                  onChange={(e) => setNewSubjectExamDate(e.target.value)}
                  aria-label="Exam date"
                  className="h-9 rounded-xl bg-card text-xs"
                />
                <Button
                  type="submit"
                  size="sm"
                  disabled={creatingSubject}
                  className="h-9 rounded-xl bg-primary text-xs text-primary-foreground"
                >
                  {creatingSubject && (
                    <Loader2 className="size-3.5 animate-spin" />
                  )}
                  Save Subject
                </Button>
              </form>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="target-subject"
                className="text-xs font-semibold"
              >
                Target Subject
              </label>
              <select
                id="target-subject"
                value={selectedSubjectId}
                onChange={(e) => setSelectedSubjectId(e.target.value)}
                disabled={Boolean(progress)}
                className="h-9.5 w-full rounded-xl border border-border bg-surface-warm/50 px-3 text-xs font-medium"
              >
                {subjects.length === 0 ? (
                  <option value="">Create a subject first...</option>
                ) : (
                  subjects.map((sub) => (
                    <option key={sub.id} value={sub.id}>
                      {sub.name}{" "}
                      {sub.exam_date ? `(Exam ${sub.exam_date})` : ""}
                    </option>
                  ))
                )}
              </select>
            </div>

            {/* Dropzone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={cn(
                "flex flex-col items-center justify-center gap-2.5 rounded-2xl border-2 border-dashed px-4 py-7 text-center transition-colors",
                isDragging
                  ? "border-primary bg-surface-warm"
                  : "border-border bg-muted/40"
              )}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
                onChange={(e) => void handleFileSelected(e.target.files?.[0])}
                className="hidden"
              />

              <span className="flex size-10 items-center justify-center rounded-full border border-border bg-card text-muted-foreground">
                {progress ? (
                  <Loader2 className="size-4.5 animate-spin text-primary" />
                ) : (
                  <CloudUpload className="size-4.5" />
                )}
              </span>

              <div className="space-y-1">
                <p className="text-xs font-semibold">
                  Drag &amp; drop a syllabus file here, or choose from disk
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Text-based PDF, DOCX, or TXT · Maximum 10 MB
                </p>
              </div>

              <div className="flex flex-wrap justify-center gap-1.5">
                <StatusBadge label="PDF" tone="outline" />
                <StatusBadge label="DOCX" tone="outline" />
                <StatusBadge label="TXT" tone="outline" />
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={Boolean(progress)}
                onClick={() => fileInputRef.current?.click()}
                className="mt-1 rounded-xl bg-card text-xs font-semibold"
              >
                Choose Syllabus File
              </Button>
            </div>

            {/* Step-by-Step Progress */}
            {progress && (
              <div
                role="status"
                className="space-y-2 rounded-2xl border border-border bg-surface-warm/70 p-3.5"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-2 font-semibold">
                    <Loader2 className="size-3.5 animate-spin" />
                    {progress.label}
                  </span>
                  <span className="font-bold tabular-nums">
                    {progress.percent}%
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-card">
                  <div
                    className="h-full rounded-full bg-primary transition-all duration-300"
                    style={{ width: `${progress.percent}%` }}
                  />
                </div>
              </div>
            )}

            {/* Extraction Errors (including Scanned PDF / Rate Limit Retry) */}
            {errorMessage && (
              <div
                role="alert"
                className="space-y-2.5 rounded-2xl border border-destructive/25 bg-tone-crimson p-3.5 text-xs text-tone-crimson-foreground"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 size-4 shrink-0" />
                  <span>{errorMessage}</span>
                </div>
                {pendingChunks && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void handleRetryPending()}
                    className="rounded-xl bg-card text-xs text-foreground"
                  >
                    <RefreshCw className="size-3.5" />
                    Retry Remaining Chunks ({pendingChunks.nextIndex + 1}/
                    {pendingChunks.chunks.length})
                  </Button>
                )}
              </div>
            )}

            {/* Real Subjects List */}
            <div className="flex items-center justify-between text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
              <span>YOUR SUBJECTS ({subjects.length})</span>
              <span>{indexedSubjectsCount} Syllabus Indexed</span>
            </div>

            {subjects.length === 0 ? (
              <EmptyState
                title="No subjects created yet"
                description="Create your first subject above, then drop a PDF, DOCX, or TXT syllabus to extract units and topics."
              />
            ) : (
              <div className="space-y-2.5">
                {subjects.map((subject) => (
                  <Link
                    key={subject.id}
                    href={`/subjects/${subject.id}`}
                    className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-warm/45 px-3.5 py-3 transition-colors hover:border-ring/60"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold">
                        {subject.name}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {subject.totalTopics} topics ·{" "}
                        {subject.exam_date
                          ? `Exam ${subject.exam_date}`
                          : "No exam date"}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <StatusBadge
                        label={
                          subject.syllabus_hash ? "Syllabus Indexed" : "Manual"
                        }
                        tone={subject.syllabus_hash ? "sage" : "neutral"}
                      />
                      <ChevronRight className="size-4 text-muted-foreground" />
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Category 02: PYQ Analysis Live Entry */}
        <Card className="rounded-2xl border border-border bg-card py-5 ring-0">
          <CardContent className="space-y-4 px-5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex size-8 items-center justify-center rounded-xl bg-tone-olive text-tone-olive-foreground">
                  <FileText className="size-4" />
                </span>
                <div>
                  <p className="text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                    CATEGORY 02 · LIVE PYQ INTELLIGENCE
                  </p>
                  <h2 className="text-sm font-bold">
                    Previous-Year Question Papers
                  </h2>
                </div>
              </div>
              <StatusBadge label="Stage 10 Live" tone="sage" />
            </div>

            <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border bg-surface-warm/60 px-4 py-8 text-center">
              <span className="flex size-10 items-center justify-center rounded-full border border-border bg-card text-tone-olive-foreground">
                <Sparkles className="size-4.5" />
              </span>
              <div className="space-y-1">
                <p className="text-xs font-semibold">
                  Upload 2+ past papers to detect repeated questions &amp; hot topics
                </p>
                <p className="max-w-sm text-[11px] text-muted-foreground">
                  Uses normalized SHA-256 hashing, Postgres pg_trgm similarity matching, and batched LLM topic classification to boost exam priorities.
                </p>
              </div>
              <Button
                render={
                  <Link
                    href={
                      selectedSubjectId
                        ? `/analytics?subjectId=${selectedSubjectId}`
                        : "/analytics"
                    }
                  />
                }
                size="sm"
                className="rounded-xl bg-primary text-xs text-primary-foreground"
              >
                <FileText className="size-3.5" />
                Open PYQ Paper Analyzer ({template.pyqPapers.length > 0 ? "Upload Papers" : "Go"})
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
