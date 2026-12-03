"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/shared/status-badge";
import { EmptyState } from "@/components/shared/empty-state";
import { useToast } from "@/components/shared/toast-provider";
import { VirtualList } from "@/components/shared/virtual-list";
import {
  CLIENT_TOPIC_STATUS_VALUES,
  validateCreateTopicClient,
  validateUpdateTopicClient,
} from "@/lib/db/client-validators";
import type { SubjectWithStats, TopicWithSubject } from "@/lib/db/subjects";
import type { TopicStatus } from "@/lib/db/types";
import {
  SWR_KEYS,
  useInvalidateStudyCaches,
  useSubjectsCache,
  useTopicsCache,
} from "@/lib/swr/use-study-data";

interface TasksViewProps {
  subjects: SubjectWithStats[];
  initialTopics: TopicWithSubject[];
  initialQuery?: string;
  loadError?: string | null;
}

const statusLabels: Record<TopicStatus, string> = {
  pending: "Pending",
  in_progress: "In Progress",
  done: "Done",
  revised: "Revised",
};

const statusTones: Record<
  TopicStatus,
  "neutral" | "amber" | "sage" | "dark"
> = {
  pending: "neutral",
  in_progress: "amber",
  done: "sage",
  revised: "dark",
};

export function TasksView({
  subjects: initialSubjects,
  initialTopics,
  initialQuery = "",
  loadError = null,
}: TasksViewProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const invalidateStudyCaches = useInvalidateStudyCaches();
  const { subjects } = useSubjectsCache(initialSubjects);
  const { topics, mutateTopics } = useTopicsCache(initialTopics);
  const [query, setQuery] = useState(initialQuery);
  const [subjectFilter, setSubjectFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [busyId, setBusyId] = useState<string | null>(null);

  const [newName, setNewName] = useState("");
  const [newSubjectId, setNewSubjectId] = useState(initialSubjects[0]?.id ?? "");
  const [newMinutes, setNewMinutes] = useState(30);
  const [creating, setCreating] = useState(false);

  const [editingTopic, setEditingTopic] = useState<TopicWithSubject | null>(
    null
  );
  const [editName, setEditName] = useState("");
  const [editStatus, setEditStatus] = useState<TopicStatus>("pending");
  const [editMinutes, setEditMinutes] = useState(30);
  const [savingEdit, setSavingEdit] = useState(false);

  const filteredTopics = useMemo(() => {
    const q = query.trim().toLowerCase();
    return topics.filter((topic) => {
      const matchesQuery =
        !q ||
        topic.name.toLowerCase().includes(q) ||
        topic.subjectName.toLowerCase().includes(q);
      const matchesSubject =
        subjectFilter === "all" || topic.subject_id === subjectFilter;
      const matchesStatus =
        statusFilter === "all" || topic.status === statusFilter;
      return matchesQuery && matchesSubject && matchesStatus;
    });
  }, [query, statusFilter, subjectFilter, topics]);

  const doneCount = topics.filter(
    (t) => t.status === "done" || t.status === "revised"
  ).length;
  const remainingCount = topics.length - doneCount;

  async function handleAddTopic(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = validateCreateTopicClient({
      subjectId: newSubjectId,
      name: newName,
      estimatedMinutes: newMinutes,
    });
    if (!parsed.success) {
      showToast({
        variant: "error",
        title: "Validation Error",
        description: parsed.errorMessage,
      });
      return;
    }

    const subjectName =
      subjects.find((s) => s.id === newSubjectId)?.name ?? "Subject";
    const tempId = `optimistic-${crypto.randomUUID()}`;
    const optimisticTopic: TopicWithSubject = {
      id: tempId,
      unit_id: null,
      subject_id: parsed.data.subjectId,
      user_id: "optimistic",
      name: parsed.data.name,
      difficulty: parsed.data.difficulty,
      importance: parsed.data.importance,
      confidence: parsed.data.confidence,
      status: parsed.data.status,
      estimated_minutes: parsed.data.estimatedMinutes,
      created_at: new Date().toISOString(),
      subjectName,
    };

    const prevList = topics;
    void mutateTopics({ topics: [optimisticTopic, ...prevList] }, false);
    setNewName("");
    setCreating(true);
    try {
      const res = await fetch("/api/topics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const payload = (await res.json().catch(() => null)) as {
        topic?: TopicWithSubject;
        error?: string;
      } | null;
      if (!res.ok || !payload?.topic) {
        throw new Error(payload?.error ?? "Could not add topic.");
      }
      void mutateTopics(
        { topics: [{ ...payload.topic, subjectName }, ...prevList] },
        false
      );
      invalidateStudyCaches([SWR_KEYS.topics, SWR_KEYS.subjects]);
      showToast({
        variant: "success",
        title: "Topic added",
        description: payload.topic.name,
      });
      router.refresh();
    } catch (error) {
      void mutateTopics({ topics: prevList }, false);
      setNewName(parsed.data.name);
      showToast({
        variant: "error",
        title: "Create Failed",
        description:
          error instanceof Error ? error.message : "Could not add topic.",
      });
    } finally {
      setCreating(false);
    }
  }

  async function handleStatusChange(
    topic: TopicWithSubject,
    nextStatus: TopicStatus
  ) {
    const prevList = topics;
    void mutateTopics(
      {
        topics: prevList.map((item) =>
          item.id === topic.id ? { ...item, status: nextStatus } : item
        ),
      },
      false
    );
    setBusyId(topic.id);
    try {
      const res = await fetch(`/api/topics/${topic.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const payload = (await res.json().catch(() => null)) as {
        topic?: TopicWithSubject;
        error?: string;
      } | null;
      if (!res.ok || !payload?.topic) {
        throw new Error(payload?.error ?? "Could not update status.");
      }
      void mutateTopics(
        {
          topics: prevList.map((item) =>
            item.id === topic.id
              ? { ...payload.topic!, subjectName: item.subjectName }
              : item
          ),
        },
        false
      );
      invalidateStudyCaches([SWR_KEYS.topics, SWR_KEYS.subjects]);
      showToast({
        variant: "success",
        title: "Status updated",
        description: `${topic.name} → ${statusLabels[nextStatus]}`,
      });
      router.refresh();
    } catch (error) {
      void mutateTopics({ topics: prevList }, false);
      showToast({
        variant: "error",
        title: "Update Failed",
        description:
          error instanceof Error ? error.message : "Could not update topic.",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleSaveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingTopic) return;

    const parsed = validateUpdateTopicClient({
      name: editName,
      status: editStatus,
      estimatedMinutes: editMinutes,
    });
    if (!parsed.success) {
      showToast({
        variant: "error",
        title: "Invalid Input",
        description: parsed.errorMessage,
      });
      return;
    }

    const target = editingTopic;
    const prevList = topics;
    void mutateTopics(
      {
        topics: prevList.map((item) =>
          item.id === target.id
            ? {
                ...item,
                name: parsed.data.name ?? item.name,
                status: parsed.data.status ?? item.status,
                estimated_minutes:
                  parsed.data.estimatedMinutes ?? item.estimated_minutes,
              }
            : item
        ),
      },
      false
    );
    setEditingTopic(null);
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/topics/${target.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const payload = (await res.json().catch(() => null)) as {
        topic?: TopicWithSubject;
        error?: string;
      } | null;
      if (!res.ok || !payload?.topic) {
        throw new Error(payload?.error ?? "Could not update topic.");
      }
      void mutateTopics(
        {
          topics: prevList.map((item) =>
            item.id === target.id
              ? { ...payload.topic!, subjectName: item.subjectName }
              : item
          ),
        },
        false
      );
      invalidateStudyCaches([SWR_KEYS.topics, SWR_KEYS.subjects]);
      showToast({
        variant: "success",
        title: "Topic updated",
        description: payload.topic.name,
      });
      router.refresh();
    } catch (error) {
      void mutateTopics({ topics: prevList }, false);
      setEditingTopic(target);
      showToast({
        variant: "error",
        title: "Save Failed",
        description:
          error instanceof Error ? error.message : "Could not save changes.",
      });
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDelete(topic: TopicWithSubject) {
    const prevList = topics;
    void mutateTopics(
      { topics: prevList.filter((item) => item.id !== topic.id) },
      false
    );
    setBusyId(topic.id);
    try {
      const res = await fetch(`/api/topics/${topic.id}`, { method: "DELETE" });
      if (!res.ok) {
        const payload = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(payload?.error ?? "Could not delete topic.");
      }
      invalidateStudyCaches([SWR_KEYS.topics, SWR_KEYS.subjects, SWR_KEYS.sessions]);
      showToast({
        variant: "success",
        title: "Topic deleted",
        description: topic.name,
      });
      router.refresh();
    } catch (error) {
      void mutateTopics({ topics: prevList }, false);
      showToast({
        variant: "error",
        title: "Delete Failed",
        description:
          error instanceof Error ? error.message : "Could not delete topic.",
      });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      {loadError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-destructive/25 bg-tone-crimson p-4 text-xs text-tone-crimson-foreground"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <Card className="rounded-2xl border border-border bg-card py-4 ring-0">
        <CardContent className="space-y-3.5 px-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search your syllabus topics or subjects..."
                aria-label="Search topics"
                className="h-10 rounded-xl bg-muted/45 pr-12 pl-10 text-xs"
              />
              <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 rounded-md border border-border bg-card px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
                ⌘K
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface-warm/70 px-3.5 py-2 text-xs">
              <span className="size-2 rounded-full bg-primary" />
              <span className="text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                TODAY&apos;S CADENCE:
              </span>
              <span className="font-bold">{topics.length} Topics</span>
              <span className="text-muted-foreground">|</span>
              <span>{doneCount} Done</span>
              <span className="text-muted-foreground">·</span>
              <span>{remainingCount} Remaining</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              aria-label="Filter by subject"
              className="h-8 rounded-xl border border-border bg-muted/60 px-3 text-xs font-medium"
            >
              <option value="all">Subject: All ({subjects.length})</option>
              {subjects.map((sub) => (
                <option key={sub.id} value={sub.id}>
                  {sub.name}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by status"
              className="h-8 rounded-xl border border-border bg-muted/60 px-3 text-xs font-medium"
            >
              <option value="all">Status: All</option>
              {CLIENT_TOPIC_STATUS_VALUES.map((statusVal) => (
                <option key={statusVal} value={statusVal}>
                  {statusLabels[statusVal]}
                </option>
              ))}
            </select>

            {(query || subjectFilter !== "all" || statusFilter !== "all") && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setQuery("");
                  setSubjectFilter("all");
                  setStatusFilter("all");
                }}
                className="h-8 rounded-xl text-xs"
              >
                Reset
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Quick Add Topic */}
      {subjects.length > 0 && (
        <Card className="rounded-2xl border border-border bg-surface-warm/50 py-4 ring-0">
          <CardContent className="px-5">
            <form
              onSubmit={(e) => void handleAddTopic(e)}
              className="grid gap-2.5 sm:grid-cols-[1fr_220px_90px_auto]"
            >
              <Input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Quick add a new study topic..."
                required
                className="h-9 rounded-xl bg-card text-xs"
              />
              <select
                value={newSubjectId}
                onChange={(e) => setNewSubjectId(e.target.value)}
                aria-label="Select subject for new topic"
                className="h-9 rounded-xl border border-border bg-card px-2.5 text-xs"
              >
                {subjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.name}
                  </option>
                ))}
              </select>
              <Input
                type="number"
                min={5}
                max={600}
                value={newMinutes}
                onChange={(e) => setNewMinutes(Number(e.target.value))}
                aria-label="Estimated minutes"
                className="h-9 rounded-xl bg-card text-xs"
              />
              <Button
                type="submit"
                disabled={creating}
                className="h-9 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground"
              >
                {creating ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Plus className="size-3.5" />
                )}
                Add Topic
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Topics List */}
      {filteredTopics.length === 0 ? (
        <EmptyState
          title={
            topics.length === 0
              ? "No study topics yet"
              : "No topics match your filters"
          }
          description={
            subjects.length === 0
              ? "Create your first exam subject first, then add study topics."
              : topics.length === 0
                ? "Add a topic above or inside any subject detail page."
                : "Clear your active search query or filters to see all topics."
          }
          actionLabel={
            subjects.length === 0 ? "Create First Subject" : "Reset Filters"
          }
          onAction={() => {
            if (subjects.length === 0) {
              router.push("/subjects");
            } else {
              setQuery("");
              setSubjectFilter("all");
              setStatusFilter("all");
            }
          }}
        />
      ) : (
        <VirtualList
          items={filteredTopics}
          estimateHeight={92}
          className="space-y-3"
          getKey={(topic) => topic.id}
          renderItem={(topic) => {
            const isDone =
              topic.status === "done" || topic.status === "revised";
            const isBusy = busyId === topic.id;

            return (
              <Card
                className={cn(
                  "rounded-2xl border border-border bg-card py-4 ring-0",
                  isDone && "bg-surface-warm/50"
                )}
              >
                <CardContent className="flex flex-col gap-3 px-5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-start gap-3">
                    <button
                      type="button"
                      disabled={isBusy}
                      aria-label={`Toggle status for ${topic.name}`}
                      onClick={() =>
                        void handleStatusChange(
                          topic,
                          isDone ? "pending" : "done"
                        )
                      }
                      className={cn(
                        "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border",
                        isDone
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-background hover:border-primary"
                      )}
                    >
                      {isDone && <CheckCircle2 className="size-3.5" />}
                    </button>

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <Link
                          href={`/subjects/${topic.subject_id}`}
                          className="hover:underline"
                        >
                          <StatusBadge label={topic.subjectName} tone="amber" />
                        </Link>
                        <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                          <Clock className="size-3" />
                          {topic.estimated_minutes}m · Diff {topic.difficulty}
                          /5 · Imp {topic.importance}/5
                        </span>
                      </div>
                      <h2
                        className={cn(
                          "text-sm font-bold sm:text-base",
                          isDone && "text-muted-foreground line-through"
                        )}
                      >
                        {topic.name}
                      </h2>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <select
                      value={topic.status}
                      disabled={isBusy}
                      aria-label={`Status for ${topic.name}`}
                      onChange={(e) =>
                        void handleStatusChange(
                          topic,
                          e.target.value as TopicStatus
                        )
                      }
                      className="h-8 rounded-xl border border-border bg-muted/60 px-2.5 text-xs font-medium"
                    >
                      {CLIENT_TOPIC_STATUS_VALUES.map((s) => (
                        <option key={s} value={s}>
                          {statusLabels[s]}
                        </option>
                      ))}
                    </select>
                    <StatusBadge
                      label={statusLabels[topic.status]}
                      tone={statusTones[topic.status]}
                    />
                    <Button
                      render={<Link href={`/study/${topic.id}`} />}
                      variant="outline"
                      size="sm"
                      className="h-8 rounded-lg bg-surface-warm/60 px-2.5 text-xs font-medium"
                    >
                      <BookOpen className="size-3.5" />
                      Notes &amp; Quiz
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      aria-label={`Edit ${topic.name}`}
                      onClick={() => {
                        setEditingTopic(topic);
                        setEditName(topic.name);
                        setEditStatus(topic.status);
                        setEditMinutes(topic.estimated_minutes);
                      }}
                      className="rounded-lg"
                    >
                      <Pencil className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      disabled={isBusy}
                      aria-label={`Delete ${topic.name}`}
                      onClick={() => void handleDelete(topic)}
                      className="rounded-lg text-muted-foreground hover:text-destructive"
                    >
                      {isBusy ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="size-3.5" />
                      )}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          }}
        />
      )}

      {/* Edit Modal */}
      {editingTopic && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">Edit Topic</h2>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setEditingTopic(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="size-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => void handleSaveEdit(e)}
              className="mt-4 space-y-3 text-xs"
            >
              <div className="space-y-1">
                <label className="font-semibold">Topic Name</label>
                <Input
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  required
                  className="h-9 rounded-xl"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-semibold">Status</label>
                  <select
                    value={editStatus}
                    onChange={(e) =>
                      setEditStatus(e.target.value as TopicStatus)
                    }
                    className="h-9 w-full rounded-xl border border-border bg-background px-2.5"
                  >
                    {CLIENT_TOPIC_STATUS_VALUES.map((s) => (
                      <option key={s} value={s}>
                        {statusLabels[s]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="font-semibold">Minutes</label>
                  <Input
                    type="number"
                    min={5}
                    max={600}
                    value={editMinutes}
                    onChange={(e) => setEditMinutes(Number(e.target.value))}
                    className="h-9 rounded-xl"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditingTopic(null)}
                  className="rounded-xl"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={savingEdit}
                  className="rounded-xl bg-primary text-primary-foreground"
                >
                  {savingEdit ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Check className="size-3.5" />
                  )}
                  Save
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
