"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  HelpCircle,
  Layers,
  Loader2,
  RefreshCw,
  RotateCcw,
  Sparkles,
  XCircle,
} from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/empty-state";
import { notifyUnlockedAchievements } from "@/components/shared/achievement-toast";
import { StatusBadge } from "@/components/shared/status-badge";
import { useToast } from "@/components/shared/toast-provider";
import type { AsyncLlmJobRecord } from "@/lib/llm/async-jobs";
import { SWR_KEYS, topicsBySubjectKey, useInvalidateStudyCaches } from "@/lib/swr/use-study-data";
import type {
  ParsedQuizQuestion,
  StoredFlashcardItem,
  TopicStudyBundle,
} from "@/lib/db/revisions";
import type { QuizAttemptRow, RevisionRow, TopicStatus } from "@/lib/db/types";
import type { UnlockedAchievementSummary } from "@/lib/gamification";

interface TopicStudyStudioProps {
  bundle: TopicStudyBundle;
}

type StudioTab = "notes_cards" | "quiz";

interface GradedQuestionResult {
  questionId: string;
  selectedIndex: number;
  correctIndex: number;
  isCorrect: boolean;
  explanation: string;
}

interface QuizSubmissionFeedback {
  attempt: QuizAttemptRow;
  results: GradedQuestionResult[];
  nextConfidence: number;
  nextStatus: TopicStatus;
  isWeak: boolean;
}

const OPTION_LABELS = ["A", "B", "C", "D"] as const;

const statusTones: Record<
  TopicStatus,
  "neutral" | "amber" | "sage" | "dark"
> = {
  pending: "neutral",
  in_progress: "amber",
  done: "sage",
  revised: "dark",
};

async function pollLlmJobResult<T>(
  jobId: string,
  onProgress: (info: { step: string; percent: number }) => void
): Promise<T> {
  const maxAttempts = 120;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 650));
    const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}`, {
      cache: "no-store",
    });
    const payload = (await res.json().catch(() => null)) as {
      ok?: boolean;
      error?: string;
      job?: AsyncLlmJobRecord;
    } | null;

    if (!res.ok || !payload?.job) {
      throw new Error(payload?.error ?? "Lost track of background AI job.");
    }

    const { job } = payload;
    onProgress({ step: job.step, percent: job.percent });

    if (job.status === "completed") {
      return job.result as T;
    }
    if (job.status === "failed") {
      throw new Error(job.error ?? "AI generation failed. Please click Retry.");
    }
  }
  throw new Error("AI generation timed out. Please try again.");
}

export function TopicStudyStudio({ bundle }: TopicStudyStudioProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const invalidateStudyCaches = useInvalidateStudyCaches();

  const [activeTab, setActiveTab] = useState<StudioTab>("notes_cards");
  const [topicStatus, setTopicStatus] = useState<TopicStatus>(
    bundle.topic.status
  );
  const [confidence, setConfidence] = useState<number>(bundle.topic.confidence);
  const [revisions, setRevisions] = useState<RevisionRow[]>(bundle.revisions);

  const [shortNotes, setShortNotes] = useState<string | null>(
    bundle.shortNotes
  );
  const [flashcards, setFlashcards] = useState<StoredFlashcardItem[]>(
    bundle.flashcards
  );
  const [cardIndex, setCardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [showAllCards, setShowAllCards] = useState(false);
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);

  const [quizQuestions, setQuizQuestions] = useState<ParsedQuizQuestion[]>(
    bundle.quizQuestions
  );
  const [quizAttempts, setQuizAttempts] = useState<QuizAttemptRow[]>(
    bundle.quizAttempts
  );
  const [selectedAnswers, setSelectedAnswers] = useState<
    Record<number, number>
  >({});
  const [quizFeedback, setQuizFeedback] =
    useState<QuizSubmissionFeedback | null>(null);

  const [markingTopicDone, setMarkingTopicDone] = useState(false);
  const [busyRevisionId, setBusyRevisionId] = useState<string | null>(null);
  const [loadingDeck, setLoadingDeck] = useState(false);
  const [deckProgress, setDeckProgress] = useState<{
    step: string;
    percent: number;
  } | null>(null);
  const [deckError, setDeckError] = useState<string | null>(null);
  const [loadingQuiz, setLoadingQuiz] = useState(false);
  const [quizProgress, setQuizProgress] = useState<{
    step: string;
    percent: number;
  } | null>(null);
  const [quizError, setQuizError] = useState<string | null>(null);
  const [submittingQuiz, setSubmittingQuiz] = useState(false);

  const hasDeck = Boolean(shortNotes) || flashcards.length > 0;
  const activeCard = flashcards[cardIndex] ?? null;

  async function handleMarkTopicDone() {
    const previousStatus = topicStatus;
    setTopicStatus("done");
    setMarkingTopicDone(true);
    try {
      const response = await fetch(`/api/topics/${bundle.topic.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "done" }),
      });

      const payload = (await response.json()) as {
        error?: string;
        topic?: { status: TopicStatus };
        createdRevisionsCount?: number;
        unlockedAchievements?: UnlockedAchievementSummary[];
      };

      if (!response.ok || !payload.topic) {
        throw new Error(payload.error ?? "Could not update topic status.");
      }

      setTopicStatus(payload.topic.status);
      invalidateStudyCaches([
        SWR_KEYS.topics,
        SWR_KEYS.subjects,
        SWR_KEYS.sessions,
        topicsBySubjectKey(bundle.topic.subject_id),
      ]);
      showToast({
        variant: "success",
        title: "Topic marked Done",
        description:
          payload.createdRevisionsCount && payload.createdRevisionsCount > 0
            ? `Scheduled ${payload.createdRevisionsCount} spaced revision reminders (+1, +3, +7, +14 days).`
            : "Spaced repetition reminders are active.",
      });
      notifyUnlockedAchievements(showToast, payload.unlockedAchievements);
      router.refresh();
    } catch (error) {
      setTopicStatus(previousStatus);
      showToast({
        variant: "error",
        title: "Action failed",
        description:
          error instanceof Error ? error.message : "Could not mark topic done.",
      });
    } finally {
      setMarkingTopicDone(false);
    }
  }

  async function handleToggleRevision(rev: RevisionRow) {
    const nextDone = !rev.done;
    const previousRevisions = revisions;
    const previousStatus = topicStatus;

    const optimisticList = previousRevisions.map((item) =>
      item.id === rev.id ? { ...item, done: nextDone } : item
    );
    setRevisions(optimisticList);
    if (
      nextDone &&
      previousStatus === "done" &&
      optimisticList.every((item) => item.done)
    ) {
      setTopicStatus("revised");
    }
    setBusyRevisionId(rev.id);

    try {
      const response = await fetch(`/api/revisions/${rev.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ done: nextDone }),
      });

      const payload = (await response.json()) as {
        error?: string;
        revision?: RevisionRow;
        topicPromotedToRevised?: boolean;
        xpEarned?: number;
        unlockedAchievements?: UnlockedAchievementSummary[];
      };

      if (!response.ok || !payload.revision) {
        throw new Error(payload.error ?? "Failed to update revision.");
      }

      setRevisions((prev) =>
        prev.map((item) => (item.id === rev.id ? payload.revision! : item))
      );

      if (payload.topicPromotedToRevised) {
        setTopicStatus("revised");
      }

      invalidateStudyCaches([
        SWR_KEYS.topics,
        SWR_KEYS.subjects,
        topicsBySubjectKey(bundle.topic.subject_id),
      ]);
      showToast({
        variant: "success",
        title: nextDone
          ? `Day +${rev.interval_days} revision completed`
          : "Revision reopened",
        description:
          payload.xpEarned && payload.xpEarned > 0
            ? `${bundle.topic.name} (+${payload.xpEarned} XP)`
            : bundle.topic.name,
      });
      notifyUnlockedAchievements(showToast, payload.unlockedAchievements);
      router.refresh();
    } catch (error) {
      setRevisions(previousRevisions);
      setTopicStatus(previousStatus);
      showToast({
        variant: "error",
        title: "Revision update failed",
        description:
          error instanceof Error ? error.message : "Could not save revision.",
      });
    } finally {
      setBusyRevisionId(null);
    }
  }

  async function handleGenerateDeck(forceRegenerate: boolean) {
    setLoadingDeck(true);
    setDeckProgress({
      step: "Checking saved study notes & flashcards...",
      percent: 10,
    });
    setDeckError(null);
    setConfirmRegenerate(false);

    try {
      const response = await fetch(
        `/api/topics/${bundle.topic.id}/flashcards`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ forceRegenerate, async: true }),
        }
      );

      const initialPayload = (await response.json()) as {
        error?: string;
        async?: boolean;
        jobId?: string;
        step?: string;
        percent?: number;
        shortNotes?: string | null;
        flashcards?: StoredFlashcardItem[];
      };

      if (!response.ok) {
        throw new Error(
          initialPayload.error ?? "Could not generate notes and flashcards."
        );
      }

      let resolved = initialPayload;
      if (
        (response.status === 202 || initialPayload.async) &&
        initialPayload.jobId
      ) {
        setDeckProgress({
          step: initialPayload.step ?? "Generating AI study deck...",
          percent: initialPayload.percent ?? 15,
        });
        resolved = await pollLlmJobResult<{
          shortNotes?: string | null;
          flashcards?: StoredFlashcardItem[];
        }>(initialPayload.jobId, setDeckProgress);
      }

      setShortNotes(resolved.shortNotes ?? null);
      setFlashcards(resolved.flashcards ?? []);
      setCardIndex(0);
      setFlipped(false);

      showToast({
        variant: "success",
        title: forceRegenerate
          ? "Notes & flashcards regenerated"
          : "Notes & flashcards ready",
        description: `${(resolved.flashcards ?? []).length} active-recall cards stored.`,
      });
      router.refresh();
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message
          : "AI generation failed. Please click Retry.";
      setDeckError(msg);
      showToast({
        variant: "error",
        title: "Generation failed",
        description: msg,
      });
    } finally {
      setLoadingDeck(false);
      setDeckProgress(null);
    }
  }

  async function handleGenerateQuiz() {
    setLoadingQuiz(true);
    setQuizProgress({
      step: "Checking stored practice quiz...",
      percent: 10,
    });
    setQuizError(null);

    try {
      const response = await fetch(`/api/topics/${bundle.topic.id}/quiz`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ async: true }),
      });

      const initialPayload = (await response.json()) as {
        error?: string;
        async?: boolean;
        jobId?: string;
        step?: string;
        percent?: number;
        reused?: boolean;
        questions?: ParsedQuizQuestion[];
      };

      if (!response.ok) {
        throw new Error(initialPayload.error ?? "Could not generate quiz.");
      }

      let resolved = initialPayload;
      if (
        (response.status === 202 || initialPayload.async) &&
        initialPayload.jobId
      ) {
        setQuizProgress({
          step: initialPayload.step ?? "Writing 5 exam-style MCQs...",
          percent: initialPayload.percent ?? 15,
        });
        resolved = await pollLlmJobResult<{
          reused?: boolean;
          questions?: ParsedQuizQuestion[];
        }>(initialPayload.jobId, setQuizProgress);
      }

      if (!resolved.questions) {
        throw new Error("Could not generate quiz.");
      }

      setQuizQuestions(resolved.questions);
      setSelectedAnswers({});
      setQuizFeedback(null);

      showToast({
        variant: "success",
        title: resolved.reused ? "Loaded saved quiz" : "5-MCQ quiz generated",
        description: "Answer all 5 questions and submit to update confidence.",
      });
      router.refresh();
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message
          : "Could not generate quiz right now. Please click Retry.";
      setQuizError(msg);
      showToast({
        variant: "error",
        title: "Quiz generation failed",
        description: msg,
      });
    } finally {
      setLoadingQuiz(false);
      setQuizProgress(null);
    }
  }

  async function handleSubmitQuiz() {
    if (quizQuestions.length === 0) return;

    const answers: number[] = [];
    for (let i = 0; i < quizQuestions.length; i += 1) {
      const choice = selectedAnswers[i];
      if (typeof choice !== "number") {
        showToast({
          variant: "error",
          title: "Answer all questions",
          description: `Please select an option for Question ${i + 1}.`,
        });
        return;
      }
      answers.push(choice);
    }

    setSubmittingQuiz(true);
    setQuizError(null);

    try {
      const response = await fetch(
        `/api/topics/${bundle.topic.id}/quiz/attempt`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ answers }),
        }
      );

      const payload = (await response.json()) as QuizSubmissionFeedback & {
        error?: string;
        xpEarned?: number;
        unlockedAchievements?: UnlockedAchievementSummary[];
      };

      if (!response.ok || !payload.attempt) {
        throw new Error(payload.error ?? "Failed to submit quiz attempt.");
      }

      setQuizFeedback(payload);
      setQuizAttempts((prev) => [payload.attempt, ...prev]);
      setConfidence(payload.nextConfidence);
      setTopicStatus(payload.nextStatus);

      const xpLabel =
        payload.xpEarned && payload.xpEarned > 0 ? `+${payload.xpEarned} XP · ` : "";

      showToast({
        variant: payload.isWeak ? "info" : "success",
        title: `Quiz score: ${payload.attempt.score}/${payload.attempt.total}`,
        description: payload.isWeak
          ? `${xpLabel}Confidence set to ${payload.nextConfidence}/5 — flagged for Weak Topics & scheduler focus.`
          : `${xpLabel}Confidence updated to ${payload.nextConfidence}/5!`,
      });
      notifyUnlockedAchievements(showToast, payload.unlockedAchievements);
      router.refresh();
    } catch (error) {
      showToast({
        variant: "error",
        title: "Submission failed",
        description:
          error instanceof Error ? error.message : "Could not grade quiz.",
      });
    } finally {
      setSubmittingQuiz(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Button
              render={<Link href={`/subjects/${bundle.topic.subject_id}`} />}
              variant="outline"
              size="sm"
              className="h-7 rounded-lg bg-card px-2.5 text-xs"
            >
              <ArrowLeft className="size-3.5" />
              {bundle.topic.subjectName}
            </Button>
            <StatusBadge
              label={topicStatus.replace("_", " ")}
              tone={statusTones[topicStatus]}
            />
            <StatusBadge
              label={`Confidence ${confidence}/5`}
              tone={confidence <= 2 ? "amber" : "sage"}
            />
            <StatusBadge
              label={`Diff ${bundle.topic.difficulty}/5 · Imp ${bundle.topic.importance}/5`}
              tone="outline"
            />
          </div>

          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            {bundle.topic.name}
          </h1>
          <p className="text-xs text-muted-foreground">
            Study Studio — concise revision notes, active-recall flashcards, 5-question quiz, and +1/+3/+7/+14 spaced repetition.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {topicStatus !== "done" && topicStatus !== "revised" && (
            <Button
              type="button"
              size="sm"
              disabled={markingTopicDone}
              onClick={() => void handleMarkTopicDone()}
              className="rounded-xl bg-primary text-primary-foreground"
            >
              {markingTopicDone ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="size-3.5" />
              )}
              Mark Topic Done (+1/3/7/14d Revisions)
            </Button>
          )}
          <Button
            render={<Link href="/schedule" />}
            variant="outline"
            size="sm"
            className="rounded-xl bg-card"
          >
            <Calendar className="size-3.5" />
            Open Schedule
          </Button>
        </div>
      </div>

      {/* Spaced Repetition Schedule Card */}
      <Card className="rounded-2xl border border-border bg-card py-4 ring-0">
        <CardContent className="space-y-3 px-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold">
                Spaced Repetition Schedule (+1, +3, +7, +14 Days)
              </h2>
              <p className="text-xs text-muted-foreground">
                Automatically created when the topic is marked Done.
              </p>
            </div>
            <StatusBadge
              label={`${revisions.filter((r) => r.done).length}/${revisions.length} Revised`}
              tone="sage"
            />
          </div>

          {revisions.length === 0 ? (
            <p className="rounded-xl bg-muted/50 px-3.5 py-2.5 text-xs text-muted-foreground">
              No spaced revision reminders scheduled yet. Click &ldquo;Mark Topic Done&rdquo; above after completing your first pass.
            </p>
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {revisions.map((rev) => {
                const isBusy = busyRevisionId === rev.id;
                return (
                  <div
                    key={rev.id}
                    className={cn(
                      "flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs",
                      rev.done
                        ? "border-border bg-surface-warm/60 text-muted-foreground"
                        : "border-border bg-card"
                    )}
                  >
                    <div>
                      <p className="font-bold text-foreground">
                        Day +{rev.interval_days}
                      </p>
                      <p className="text-[11px] text-muted-foreground tabular-nums">
                        Due {rev.due_date}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant={rev.done ? "secondary" : "outline"}
                      disabled={isBusy}
                      onClick={() => void handleToggleRevision(rev)}
                      className="h-7 rounded-lg px-2.5 text-[11px]"
                    >
                      {isBusy ? (
                        <Loader2 className="size-3 animate-spin" />
                      ) : (
                        <Check className="size-3" />
                      )}
                      {rev.done ? "Done" : "Mark Done"}
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Studio Tabs */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-card p-1.5">
        <button
          type="button"
          onClick={() => setActiveTab("notes_cards")}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition-colors",
            activeTab === "notes_cards"
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:bg-muted hover:text-foreground"
          )}
        >
          <BookOpen className="size-3.5" />
          Short Notes &amp; Flashcards ({flashcards.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("quiz")}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition-colors",
            activeTab === "quiz"
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:bg-muted hover:text-foreground"
          )}
        >
          <HelpCircle className="size-3.5" />
          5-Question MCQ Quiz ({quizAttempts.length} attempts)
        </button>
      </div>

      {/* TAB 1: Short Notes & Flashcards */}
      {activeTab === "notes_cards" && (
        <div className="space-y-4">
          {deckError && (
            <Card className="rounded-2xl border border-destructive/30 bg-tone-crimson/20 py-4 ring-0">
              <CardContent className="flex flex-col gap-3 px-5 sm:flex-row sm:items-center sm:justify-between text-xs">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
                  <div>
                    <p className="font-bold text-destructive">
                      AI generation interrupted
                    </p>
                    <p className="mt-0.5 text-muted-foreground">{deckError}</p>
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={loadingDeck}
                  onClick={() => void handleGenerateDeck(hasDeck)}
                  className="shrink-0 rounded-xl bg-card"
                >
                  <RefreshCw className="size-3.5" />
                  Retry
                </Button>
              </CardContent>
            </Card>
          )}

          {!hasDeck ? (
            <Card className="rounded-2xl border border-border bg-card py-6 ring-0">
              <CardContent className="px-5">
                <EmptyState
                  title="No notes or flashcards saved yet"
                  description="Generate concise short notes and an active-recall flashcard deck once. They will be stored in your database and reused automatically."
                  actionLabel={
                    loadingDeck
                      ? "Generating with AI..."
                      : "Generate Notes & Flashcards"
                  }
                  onAction={() => void handleGenerateDeck(false)}
                />
                {loadingDeck && (
                  <div className="mt-4 space-y-2 text-xs text-muted-foreground">
                    <div className="flex items-center justify-center gap-2">
                      <Loader2 className="size-4 animate-spin" />
                      <span>
                        {deckProgress?.step ??
                          "Calling AI tutor and validating schema..."}
                      </span>
                      {deckProgress && (
                        <span className="font-semibold tabular-nums">
                          {deckProgress.percent}%
                        </span>
                      )}
                    </div>
                    {deckProgress && (
                      <div className="mx-auto h-1.5 w-64 max-w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-primary transition-[width] duration-300"
                          style={{ width: `${deckProgress.percent}%` }}
                        />
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              {/* Confirm Regenerate Prompt */}
              {confirmRegenerate && (
                <Card className="rounded-2xl border border-amber-700/25 bg-tone-amber/55 py-4 ring-0">
                  <CardContent className="flex flex-col gap-3 px-5 sm:flex-row sm:items-center sm:justify-between text-xs">
                    <div>
                      <p className="font-bold">
                        Regenerate notes &amp; flashcards?
                      </p>
                      <p className="mt-0.5 text-muted-foreground">
                        This replaces your saved short notes and {flashcards.length} flashcards for this topic.
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setConfirmRegenerate(false)}
                        className="rounded-xl bg-card"
                      >
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        disabled={loadingDeck}
                        onClick={() => void handleGenerateDeck(true)}
                        className="rounded-xl bg-primary text-primary-foreground"
                      >
                        {loadingDeck ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="size-3.5" />
                        )}
                        Confirm Regenerate
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Short Notes */}
              {shortNotes && (
                <Card className="rounded-2xl border border-border bg-card py-5 ring-0">
                  <CardContent className="space-y-3 px-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Sparkles className="size-4 text-tone-amber-foreground" />
                        <h2 className="text-base font-bold">
                          Short Revision Notes
                        </h2>
                        <StatusBadge label="Saved in DB" tone="sage" />
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={loadingDeck}
                        onClick={() => setConfirmRegenerate(true)}
                        className="h-8 rounded-xl bg-card text-xs"
                      >
                        {loadingDeck ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="size-3.5" />
                        )}
                        Regenerate
                      </Button>
                    </div>

                    <div className="rounded-xl border border-border bg-surface-warm/50 p-4 text-xs leading-relaxed whitespace-pre-line text-foreground">
                      {shortNotes}
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Interactive Flashcards */}
              {activeCard && (
                <Card className="rounded-2xl border border-border bg-card py-5 ring-0">
                  <CardContent className="space-y-4 px-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Layers className="size-4 text-muted-foreground" />
                        <h2 className="text-base font-bold">
                          Active-Recall Flashcards
                        </h2>
                        <StatusBadge
                          label={`Card ${cardIndex + 1} of ${flashcards.length}`}
                          tone="dark"
                        />
                      </div>

                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setShowAllCards((prev) => !prev)}
                        className="h-8 rounded-xl bg-card text-xs"
                      >
                        {showAllCards ? "Deck View" : "List All Cards"}
                      </Button>
                    </div>

                    {!showAllCards ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setFlipped((prev) => !prev)}
                          className={cn(
                            "flex min-h-48 w-full flex-col items-center justify-center rounded-2xl border p-6 text-center transition-colors",
                            flipped
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border bg-surface-warm/65 hover:border-ring"
                          )}
                        >
                          <span className="mb-2 text-[10px] font-bold tracking-wider uppercase opacity-75">
                            {flipped ? "Answer" : "Question (Click to Flip)"}
                          </span>
                          <p className="max-w-2xl text-base font-semibold leading-relaxed">
                            {flipped ? activeCard.answer : activeCard.question}
                          </p>
                        </button>

                        <div className="flex items-center justify-between gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={cardIndex === 0}
                            onClick={() => {
                              setCardIndex((prev) => Math.max(0, prev - 1));
                              setFlipped(false);
                            }}
                            className="rounded-xl bg-card"
                          >
                            <ChevronLeft className="size-4" />
                            Previous
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setFlipped((prev) => !prev)}
                            className="rounded-xl bg-surface-warm"
                          >
                            <RotateCcw className="size-3.5" />
                            {flipped ? "Show Question" : "Reveal Answer"}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={cardIndex >= flashcards.length - 1}
                            onClick={() => {
                              setCardIndex((prev) =>
                                Math.min(flashcards.length - 1, prev + 1)
                              );
                              setFlipped(false);
                            }}
                            className="rounded-xl bg-card"
                          >
                            Next
                            <ChevronRight className="size-4" />
                          </Button>
                        </div>
                      </>
                    ) : (
                      <div className="grid gap-3 md:grid-cols-2">
                        {flashcards.map((card, i) => (
                          <div
                            key={card.id}
                            className="space-y-1.5 rounded-xl border border-border bg-surface-warm/45 p-3.5 text-xs"
                          >
                            <p className="font-bold">
                              {i + 1}. {card.question}
                            </p>
                            <p className="text-muted-foreground">
                              {card.answer}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: 5-Question Quiz */}
      {activeTab === "quiz" && (
        <div className="space-y-4">
          {quizError && (
            <Card className="rounded-2xl border border-destructive/30 bg-tone-crimson/20 py-4 ring-0">
              <CardContent className="flex flex-col gap-3 px-5 sm:flex-row sm:items-center sm:justify-between text-xs">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
                  <div>
                    <p className="font-bold text-destructive">
                      Quiz generation interrupted
                    </p>
                    <p className="mt-0.5 text-muted-foreground">{quizError}</p>
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={loadingQuiz}
                  onClick={() => void handleGenerateQuiz()}
                  className="shrink-0 rounded-xl bg-card"
                >
                  <RefreshCw className="size-3.5" />
                  Retry
                </Button>
              </CardContent>
            </Card>
          )}

          {quizQuestions.length === 0 ? (
            <Card className="rounded-2xl border border-border bg-card py-6 ring-0">
              <CardContent className="px-5">
                <EmptyState
                  title="No quiz created for this topic yet"
                  description="Generate 5 exam-style MCQs once. The same stored quiz is reused across attempts and updates your topic confidence automatically."
                  actionLabel={
                    loadingQuiz ? "Generating 5 MCQs..." : "Generate 5-MCQ Quiz"
                  }
                  onAction={() => void handleGenerateQuiz()}
                />
                {loadingQuiz && (
                  <div className="mt-4 space-y-2 text-xs text-muted-foreground">
                    <div className="flex items-center justify-center gap-2">
                      <Loader2 className="size-4 animate-spin" />
                      <span>
                        {quizProgress?.step ??
                          "Creating 5 validated MCQs with explanations..."}
                      </span>
                      {quizProgress && (
                        <span className="font-semibold tabular-nums">
                          {quizProgress.percent}%
                        </span>
                      )}
                    </div>
                    {quizProgress && (
                      <div className="mx-auto h-1.5 w-64 max-w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-primary transition-[width] duration-300"
                          style={{ width: `${quizProgress.percent}%` }}
                        />
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          ) : (
            <>
              {/* Latest Score / Confidence Banner */}
              {quizFeedback && (
                <Card
                  className={cn(
                    "rounded-2xl border py-4 ring-0",
                    quizFeedback.isWeak
                      ? "border-amber-700/25 bg-tone-amber/55"
                      : "border-border bg-tone-sage/55"
                  )}
                >
                  <CardContent className="flex flex-col gap-3 px-5 sm:flex-row sm:items-center sm:justify-between text-xs">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge
                          label={`Score ${quizFeedback.attempt.score}/${quizFeedback.attempt.total}`}
                          tone={quizFeedback.isWeak ? "crimson" : "sage"}
                        />
                        <StatusBadge
                          label={`Confidence: ${quizFeedback.nextConfidence}/5`}
                          tone="dark"
                        />
                        {quizFeedback.isWeak && (
                          <StatusBadge
                            label="Weak Topic — Study Again"
                            tone="amber"
                          />
                        )}
                      </div>
                      <p className="text-muted-foreground">
                        {quizFeedback.isWeak
                          ? "Score was under 60%. Topic confidence is reduced and reopened for the scheduler so it gets extra focus."
                          : "Great mastery! Confidence score updated cleanly."}
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      {quizFeedback.isWeak && (
                        <Button
                          render={<Link href="/schedule" />}
                          size="sm"
                          className="rounded-xl bg-primary text-primary-foreground"
                        >
                          <Calendar className="size-3.5" />
                          Update Study Plan
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setSelectedAnswers({});
                          setQuizFeedback(null);
                        }}
                        className="rounded-xl bg-card"
                      >
                        <RotateCcw className="size-3.5" />
                        Retake Quiz
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Question Cards */}
              <div className="space-y-4">
                {quizQuestions.map((q, qIdx) => {
                  const graded = quizFeedback?.results[qIdx];
                  return (
                    <Card
                      key={q.id}
                      className="rounded-2xl border border-border bg-card py-4 ring-0"
                    >
                      <CardContent className="space-y-3 px-5 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-sm font-bold leading-snug">
                            Q{qIdx + 1}. {q.question}
                          </h3>
                          {graded && (
                            <StatusBadge
                              label={graded.isCorrect ? "Correct" : "Incorrect"}
                              tone={graded.isCorrect ? "sage" : "crimson"}
                            />
                          )}
                        </div>

                        <div className="grid gap-2 sm:grid-cols-2">
                          {q.options.map((opt, optIdx) => {
                            const isSelected = selectedAnswers[qIdx] === optIdx;
                            const isCorrectOpt = graded?.correctIndex === optIdx;
                            const isWrongPick =
                              graded && isSelected && !graded.isCorrect;

                            return (
                              <button
                                key={`${q.id}-${optIdx}`}
                                type="button"
                                disabled={Boolean(quizFeedback)}
                                onClick={() =>
                                  setSelectedAnswers((prev) => ({
                                    ...prev,
                                    [qIdx]: optIdx,
                                  }))
                                }
                                className={cn(
                                  "flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left transition-colors",
                                  graded
                                    ? isCorrectOpt
                                      ? "border-primary bg-tone-sage/60 text-foreground font-semibold"
                                      : isWrongPick
                                        ? "border-destructive bg-tone-crimson/25 text-destructive"
                                        : "border-border bg-card opacity-75"
                                    : isSelected
                                      ? "border-primary bg-primary text-primary-foreground"
                                      : "border-border bg-surface-warm/50 hover:border-ring"
                                )}
                              >
                                <span className="flex size-5 shrink-0 items-center justify-center rounded-md border border-current/25 text-[10px] font-bold">
                                  {OPTION_LABELS[optIdx]}
                                </span>
                                <span className="flex-1">{opt}</span>
                                {graded && isCorrectOpt && (
                                  <CheckCircle2 className="size-4 shrink-0 text-tone-sage-foreground" />
                                )}
                                {graded && isWrongPick && (
                                  <XCircle className="size-4 shrink-0 text-destructive" />
                                )}
                              </button>
                            );
                          })}
                        </div>

                        {graded && (
                          <div className="rounded-xl border border-border bg-muted/45 px-3.5 py-2.5 text-muted-foreground">
                            <strong className="text-foreground">
                              Explanation:{" "}
                            </strong>
                            {graded.explanation}
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>

              {!quizFeedback && (
                <div className="flex justify-end">
                  <Button
                    type="button"
                    disabled={submittingQuiz}
                    onClick={() => void handleSubmitQuiz()}
                    className="rounded-xl bg-primary px-5 text-xs font-semibold text-primary-foreground"
                  >
                    {submittingQuiz ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <Check className="size-3.5" />
                    )}
                    {submittingQuiz ? "Grading Attempt..." : "Submit Quiz"}
                  </Button>
                </div>
              )}

              {/* Past Attempts History */}
              {quizAttempts.length > 0 && (
                <Card className="rounded-2xl border border-border bg-card py-4 ring-0">
                  <CardContent className="space-y-2.5 px-5 text-xs">
                    <h3 className="font-bold">Previous Attempts (Reused Quiz)</h3>
                    <div className="flex flex-wrap gap-2">
                      {quizAttempts.slice(0, 8).map((att) => (
                        <StatusBadge
                          key={att.id}
                          label={`${att.score}/${att.total} (${Math.round((att.score / att.total) * 100)}%)`}
                          tone={att.score / att.total >= 0.6 ? "sage" : "crimson"}
                        />
                      ))}
                    </div>
                  </CardContent>
                </Card>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
