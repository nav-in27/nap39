"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  BookOpen,
  Calendar,
  ChevronRight,
  Clock,
  Loader2,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/shared/status-badge";
import { EmptyState } from "@/components/shared/empty-state";
import {
  AnimatedProgressBar,
  StaggerGrid,
  StaggerItem,
} from "@/components/shared/motion";
import { useToast } from "@/components/shared/toast-provider";
import { validateCreateSubjectClient } from "@/lib/db/client-validators";
import type { SubjectWithStats } from "@/lib/db/subjects";
import {
  SWR_KEYS,
  useInvalidateStudyCaches,
  useSubjectsCache,
} from "@/lib/swr/use-study-data";

interface SubjectsViewProps {
  initialSubjects: SubjectWithStats[];
  todayDate: string;
  loadError?: string | null;
}

function getExamCountdownLabel(
  examDate: string | null,
  todayDate: string
): {
  label: string;
  tone: "neutral" | "amber" | "sage" | "crimson";
} {
  if (!examDate) {
    return { label: "No exam date", tone: "neutral" };
  }
  const today = new Date(`${todayDate}T00:00:00Z`);
  const target = new Date(`${examDate}T00:00:00Z`);
  const diffDays = Math.ceil(
    (target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
  );
  if (diffDays < 0) {
    return { label: "Exam passed", tone: "neutral" };
  }
  if (diffDays === 0) {
    return { label: "Exam today", tone: "crimson" };
  }
  if (diffDays <= 7) {
    return { label: `In ${diffDays}d`, tone: "crimson" };
  }
  if (diffDays <= 21) {
    return { label: `In ${diffDays}d`, tone: "amber" };
  }
  return { label: `In ${diffDays}d`, tone: "sage" };
}

export function SubjectsView({
  initialSubjects,
  todayDate,
  loadError = null,
}: SubjectsViewProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const invalidateStudyCaches = useInvalidateStudyCaches();
  const { subjects: cachedSubjects, mutateSubjects } =
    useSubjectsCache(initialSubjects);

  const [search, setSearch] = useState("");
  const [name, setName] = useState("");
  const [examDate, setExamDate] = useState("");
  const [creating, setCreating] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const subjects = cachedSubjects;

  const filteredSubjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return subjects;
    return subjects.filter((s) => s.name.toLowerCase().includes(q));
  }, [search, subjects]);

  async function handleCreateSubject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = validateCreateSubjectClient({
      name,
      examDate: examDate || null,
    });

    if (!parsed.success) {
      showToast({
        variant: "error",
        title: "Invalid Subject",
        description: parsed.errorMessage,
      });
      return;
    }

    const tempId = `optimistic-${crypto.randomUUID()}`;
    const optimisticSubject: SubjectWithStats = {
      id: tempId,
      user_id: "optimistic",
      name: parsed.data.name,
      exam_date: parsed.data.examDate,
      syllabus_hash: null,
      status: "active",
      created_at: new Date().toISOString(),
      totalTopics: 0,
      completedTopics: 0,
      totalEstimatedMinutes: 0,
    };

    const prevList = subjects;
    void mutateSubjects({ subjects: [optimisticSubject, ...prevList] }, false);
    setName("");
    setExamDate("");
    setCreating(true);
    try {
      const res = await fetch("/api/subjects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: parsed.data.name,
          examDate: parsed.data.examDate,
        }),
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
      void mutateSubjects(
        {
          subjects: [created, ...prevList],
        },
        false
      );
      invalidateStudyCaches([SWR_KEYS.subjects]);
      showToast({
        variant: "success",
        title: "Subject created",
        description: `${created.name} added to your study workspace.`,
      });
      router.refresh();
    } catch (error) {
      void mutateSubjects({ subjects: prevList }, false);
      setName(parsed.data.name);
      setExamDate(parsed.data.examDate ?? "");
      showToast({
        variant: "error",
        title: "Create Failed",
        description:
          error instanceof Error ? error.message : "Could not create subject.",
      });
    } finally {
      setCreating(false);
    }
  }

  async function handleDeleteSubject(subject: SubjectWithStats) {
    const prevList = subjects;
    void mutateSubjects(
      { subjects: prevList.filter((item) => item.id !== subject.id) },
      false
    );
    setDeletingId(subject.id);
    try {
      const res = await fetch(`/api/subjects/${subject.id}`, {
        method: "DELETE",
      });
      const payload = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(payload?.error ?? "Could not delete subject.");
      }

      invalidateStudyCaches([SWR_KEYS.subjects, SWR_KEYS.topics, SWR_KEYS.sessions]);
      showToast({
        variant: "success",
        title: "Subject deleted",
        description: `${subject.name} and its topics were removed.`,
      });
      router.refresh();
    } catch (error) {
      void mutateSubjects({ subjects: prevList }, false);
      showToast({
        variant: "error",
        title: "Delete Failed",
        description:
          error instanceof Error ? error.message : "Could not delete subject.",
      });
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <p className="text-[10px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
            ACADEMIC CURRICULUM · LIVE SUPABASE DATA
          </p>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Subjects &amp; Exam Targets
          </h1>
          <p className="text-sm text-muted-foreground">
            Create your exam subjects, organize units, and track topic mastery.
          </p>
        </div>

        <StatusBadge
          label={`${subjects.length} Active Subject${subjects.length === 1 ? "" : "s"}`}
          tone="sage"
        />
      </div>

      {loadError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-destructive/25 bg-tone-crimson p-4 text-xs text-tone-crimson-foreground"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <div>
            <p className="font-semibold">Unable to load subjects</p>
            <p className="mt-0.5">{loadError}</p>
          </div>
        </div>
      )}

      {/* Add Subject Form */}
      <Card className="rounded-2xl border border-border bg-card py-5 ring-0">
        <CardContent className="space-y-4 px-5">
          <div className="flex items-center gap-2">
            <span className="flex size-8 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <Plus className="size-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold">Add Subject</h2>
              <p className="text-xs text-muted-foreground">
                Add a course name and optional upcoming exam date.
              </p>
            </div>
          </div>

          <form
            onSubmit={(e) => void handleCreateSubject(e)}
            className="grid gap-3 sm:grid-cols-[1fr_200px_auto] sm:items-end"
          >
            <div className="space-y-1.5">
              <label htmlFor="subject-name" className="text-xs font-semibold">
                Subject Name
              </label>
              <Input
                id="subject-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Operating Systems (CS-304)"
                required
                className="h-9.5 rounded-xl text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="subject-exam" className="text-xs font-semibold">
                Exam Date (Optional)
              </label>
              <Input
                id="subject-exam"
                type="date"
                value={examDate}
                onChange={(e) => setExamDate(e.target.value)}
                className="h-9.5 rounded-xl text-xs"
              />
            </div>

            <Button
              type="submit"
              disabled={creating}
              className="h-9.5 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground"
            >
              {creating ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Plus className="size-3.5" />
              )}
              Add Subject
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Filter Bar */}
      {subjects.length > 0 && (
        <div className="relative max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter subjects..."
            aria-label="Filter subjects"
            className="h-9 rounded-xl bg-card pl-8.5 text-xs"
          />
        </div>
      )}

      {/* Subject Grid */}
      {filteredSubjects.length === 0 ? (
        <EmptyState
          title={
            subjects.length === 0
              ? "No subjects yet"
              : "No subjects match your filter"
          }
          description={
            subjects.length === 0
              ? "Add your first exam subject above to start organizing units and study topics."
              : "Clear your filter text to view all your subjects."
          }
          actionLabel={subjects.length > 0 ? "Clear Filter" : undefined}
          onAction={subjects.length > 0 ? () => setSearch("") : undefined}
        />
      ) : (
        <StaggerGrid className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredSubjects.map((subject) => {
            const countdown = getExamCountdownLabel(subject.exam_date, todayDate);
            const progress =
              subject.totalTopics > 0
                ? Math.round(
                    (subject.completedTopics / subject.totalTopics) * 100
                  )
                : 0;

            return (
              <StaggerItem key={subject.id} className="h-full">
                <Card className="flex h-full flex-col justify-between rounded-2xl border border-border bg-card py-5 ring-0 hover:border-ring/60">
                <CardContent className="flex h-full flex-col justify-between gap-4 px-5">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-warm text-foreground">
                        <BookOpen className="size-4" />
                      </span>
                      <div className="flex items-center gap-1.5">
                        <StatusBadge
                          label={countdown.label}
                          tone={countdown.tone}
                        />
                        <button
                          type="button"
                          aria-label={`Delete ${subject.name}`}
                          disabled={deletingId === subject.id}
                          onClick={() => void handleDeleteSubject(subject)}
                          className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-destructive"
                        >
                          {deletingId === subject.id ? (
                            <Loader2 className="size-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="size-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div>
                      <Link
                        href={`/subjects/${subject.id}`}
                        className="text-base font-bold hover:underline"
                      >
                        {subject.name}
                      </Link>
                      <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="size-3.5" />
                          {subject.exam_date ?? "Exam date not set"}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="size-3.5" />
                          {subject.totalEstimatedMinutes}m planned
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-3 border-t border-border pt-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-muted-foreground">
                          {subject.completedTopics} / {subject.totalTopics}{" "}
                          topics completed
                        </span>
                        <span className="font-bold tabular-nums">
                          {progress}%
                        </span>
                      </div>
                      <AnimatedProgressBar
                        percent={progress}
                        trackClassName="h-1.5"
                      />
                    </div>

                    <Button
                      render={<Link href={`/subjects/${subject.id}`} />}
                      variant="outline"
                      size="sm"
                      className="w-full justify-between rounded-xl bg-surface-warm/60 text-xs font-semibold"
                    >
                      <span>Open Units &amp; Topics</span>
                      <ChevronRight className="size-3.5" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
              </StaggerItem>
            );
          })}
        </StaggerGrid>
      )}
    </div>
  );
}
