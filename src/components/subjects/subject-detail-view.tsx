"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  FolderPlus,
  Layers,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/shared/status-badge";
import { EmptyState } from "@/components/shared/empty-state";
import { AnimatedProgressBar } from "@/components/shared/motion";
import { useToast } from "@/components/shared/toast-provider";
import { VirtualList } from "@/components/shared/virtual-list";
import {
  CLIENT_TOPIC_STATUS_VALUES,
  validateCreateTopicClient,
  validateCreateUnitClient,
  validateUpdateSubjectClient,
  validateUpdateTopicClient,
} from "@/lib/db/client-validators";
import type { SubjectRow, TopicRow, TopicStatus, UnitRow } from "@/lib/db/types";
import { SWR_KEYS, topicsBySubjectKey, useInvalidateStudyCaches } from "@/lib/swr/use-study-data";

interface SubjectDetailViewProps {
  initialSubject: SubjectRow;
  initialUnits: UnitRow[];
  initialTopics: TopicRow[];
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

export function SubjectDetailView({
  initialSubject,
  initialUnits,
  initialTopics,
}: SubjectDetailViewProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const invalidateStudyCaches = useInvalidateStudyCaches();

  const [subject, setSubject] = useState<SubjectRow>(initialSubject);
  const [units, setUnits] = useState<UnitRow[]>(initialUnits);
  const [topics, setTopics] = useState<TopicRow[]>(initialTopics);

  const [editingSubject, setEditingSubject] = useState(false);
  const [subjectNameDraft, setSubjectNameDraft] = useState(initialSubject.name);
  const [subjectDateDraft, setSubjectDateDraft] = useState(
    initialSubject.exam_date ?? ""
  );
  const [savingSubject, setSavingSubject] = useState(false);

  const [unitName, setUnitName] = useState("");
  const [creatingUnit, setCreatingUnit] = useState(false);

  const [topicName, setTopicName] = useState("");
  const [topicUnitId, setTopicUnitId] = useState<string>(
    initialUnits[0]?.id ?? ""
  );
  const [topicDifficulty, setTopicDifficulty] = useState(3);
  const [topicImportance, setTopicImportance] = useState(3);
  const [topicMinutes, setTopicMinutes] = useState(45);
  const [creatingTopic, setCreatingTopic] = useState(false);

  const [editingTopic, setEditingTopic] = useState<TopicRow | null>(null);
  const [editName, setEditName] = useState("");
  const [editUnitId, setEditUnitId] = useState<string>("");
  const [editDifficulty, setEditDifficulty] = useState(3);
  const [editImportance, setEditImportance] = useState(3);
  const [editConfidence, setEditConfidence] = useState(0);
  const [editMinutes, setEditMinutes] = useState(30);
  const [editStatus, setEditStatus] = useState<TopicStatus>("pending");
  const [savingTopic, setSavingTopic] = useState(false);
  const [busyTopicId, setBusyTopicId] = useState<string | null>(null);

  const completedCount = useMemo(
    () =>
      topics.filter((t) => t.status === "done" || t.status === "revised")
        .length,
    [topics]
  );
  const progressPercent =
    topics.length > 0 ? Math.round((completedCount / topics.length) * 100) : 0;

  async function handleSaveSubject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = validateUpdateSubjectClient({
      name: subjectNameDraft,
      examDate: subjectDateDraft || null,
    });
    if (!parsed.success) {
      showToast({
        variant: "error",
        title: "Invalid Subject",
        description: parsed.errorMessage,
      });
      return;
    }

    const prevSubject = subject;
    setSubject({
      ...subject,
      name: parsed.data.name ?? subject.name,
      exam_date:
        parsed.data.examDate !== undefined
          ? parsed.data.examDate
          : subject.exam_date,
    });
    setEditingSubject(false);
    setSavingSubject(true);
    try {
      const res = await fetch(`/api/subjects/${subject.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: parsed.data.name,
          examDate: parsed.data.examDate,
        }),
      });
      const payload = (await res.json().catch(() => null)) as {
        subject?: SubjectRow;
        error?: string;
      } | null;
      if (!res.ok || !payload?.subject) {
        throw new Error(payload?.error ?? "Could not update subject.");
      }
      setSubject(payload.subject);
      invalidateStudyCaches([SWR_KEYS.subjects, SWR_KEYS.topics, topicsBySubjectKey(subject.id)]);
      showToast({
        variant: "success",
        title: "Subject updated",
        description: `${payload.subject.name} saved.`,
      });
      router.refresh();
    } catch (error) {
      setSubject(prevSubject);
      setEditingSubject(true);
      showToast({
        variant: "error",
        title: "Update Failed",
        description:
          error instanceof Error ? error.message : "Could not update subject.",
      });
    } finally {
      setSavingSubject(false);
    }
  }

  async function handleAddUnit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = validateCreateUnitClient({
      subjectId: subject.id,
      name: unitName,
      orderIndex: units.length,
    });
    if (!parsed.success) {
      showToast({
        variant: "error",
        title: "Invalid Unit",
        description: parsed.errorMessage,
      });
      return;
    }

    setCreatingUnit(true);
    try {
      const res = await fetch("/api/units", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const payload = (await res.json().catch(() => null)) as {
        unit?: UnitRow;
        error?: string;
      } | null;
      if (!res.ok || !payload?.unit) {
        throw new Error(payload?.error ?? "Could not add unit.");
      }
      setUnits((prev) => [...prev, payload.unit!]);
      setTopicUnitId(payload.unit.id);
      setUnitName("");
      showToast({
        variant: "success",
        title: "Unit added",
        description: `${payload.unit.name} is ready for topics.`,
      });
      router.refresh();
    } catch (error) {
      showToast({
        variant: "error",
        title: "Add Unit Failed",
        description:
          error instanceof Error ? error.message : "Could not add unit.",
      });
    } finally {
      setCreatingUnit(false);
    }
  }

  async function handleAddTopic(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = validateCreateTopicClient({
      subjectId: subject.id,
      unitId: topicUnitId ? topicUnitId : null,
      name: topicName,
      difficulty: topicDifficulty,
      importance: topicImportance,
      estimatedMinutes: topicMinutes,
    });
    if (!parsed.success) {
      showToast({
        variant: "error",
        title: "Invalid Topic",
        description: parsed.errorMessage,
      });
      return;
    }

    const tempId = `optimistic-${crypto.randomUUID()}`;
    const optimisticTopic: TopicRow = {
      id: tempId,
      subject_id: subject.id,
      unit_id: parsed.data.unitId ?? null,
      user_id: "optimistic",
      name: parsed.data.name,
      difficulty: parsed.data.difficulty,
      importance: parsed.data.importance,
      confidence: parsed.data.confidence,
      status: parsed.data.status,
      estimated_minutes: parsed.data.estimatedMinutes,
      created_at: new Date().toISOString(),
    };

    const prevTopics = topics;
    setTopics((prev) => [...prev, optimisticTopic]);
    setTopicName("");
    setCreatingTopic(true);
    try {
      const res = await fetch("/api/topics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const payload = (await res.json().catch(() => null)) as {
        topic?: TopicRow;
        error?: string;
      } | null;
      if (!res.ok || !payload?.topic) {
        throw new Error(payload?.error ?? "Could not add topic.");
      }
      setTopics((prev) =>
        prev.map((t) => (t.id === tempId ? payload.topic! : t))
      );
      invalidateStudyCaches([SWR_KEYS.topics, SWR_KEYS.subjects, topicsBySubjectKey(subject.id)]);
      showToast({
        variant: "success",
        title: "Topic added",
        description: `${payload.topic.name} saved.`,
      });
      router.refresh();
    } catch (error) {
      setTopics(prevTopics);
      setTopicName(parsed.data.name);
      showToast({
        variant: "error",
        title: "Add Topic Failed",
        description:
          error instanceof Error ? error.message : "Could not add topic.",
      });
    } finally {
      setCreatingTopic(false);
    }
  }

  async function handleStatusChange(topic: TopicRow, nextStatus: TopicStatus) {
    const previousStatus = topic.status;
    setTopics((prev) =>
      prev.map((item) =>
        item.id === topic.id ? { ...item, status: nextStatus } : item
      )
    );
    setBusyTopicId(topic.id);
    try {
      const res = await fetch(`/api/topics/${topic.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const payload = (await res.json().catch(() => null)) as {
        topic?: TopicRow;
        error?: string;
      } | null;
      if (!res.ok || !payload?.topic) {
        throw new Error(payload?.error ?? "Could not update status.");
      }
      setTopics((prev) =>
        prev.map((item) => (item.id === topic.id ? payload.topic! : item))
      );
      invalidateStudyCaches([SWR_KEYS.topics, SWR_KEYS.subjects, topicsBySubjectKey(subject.id)]);
      showToast({
        variant: "success",
        title: "Status updated",
        description: `${topic.name} marked ${statusLabels[nextStatus]}.`,
      });
      router.refresh();
    } catch (error) {
      setTopics((prev) =>
        prev.map((item) =>
          item.id === topic.id ? { ...item, status: previousStatus } : item
        )
      );
      showToast({
        variant: "error",
        title: "Status Update Failed",
        description:
          error instanceof Error ? error.message : "Could not update status.",
      });
    } finally {
      setBusyTopicId(null);
    }
  }

  function openEditModal(topic: TopicRow) {
    setEditingTopic(topic);
    setEditName(topic.name);
    setEditUnitId(topic.unit_id ?? "");
    setEditDifficulty(topic.difficulty);
    setEditImportance(topic.importance);
    setEditConfidence(topic.confidence);
    setEditMinutes(topic.estimated_minutes);
    setEditStatus(topic.status);
  }

  async function handleSaveTopicEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingTopic) return;

    const parsed = validateUpdateTopicClient({
      name: editName,
      unitId: editUnitId ? editUnitId : null,
      difficulty: editDifficulty,
      importance: editImportance,
      confidence: editConfidence,
      estimatedMinutes: editMinutes,
      status: editStatus,
    });

    if (!parsed.success) {
      showToast({
        variant: "error",
        title: "Invalid Topic Data",
        description: parsed.errorMessage,
      });
      return;
    }

    const target = editingTopic;
    const prevTopics = topics;
    setTopics((prev) =>
      prev.map((item) =>
        item.id === target.id
          ? {
              ...item,
              name: parsed.data.name ?? item.name,
              unit_id:
                parsed.data.unitId !== undefined
                  ? parsed.data.unitId
                  : item.unit_id,
              difficulty: parsed.data.difficulty ?? item.difficulty,
              importance: parsed.data.importance ?? item.importance,
              confidence: parsed.data.confidence ?? item.confidence,
              estimated_minutes:
                parsed.data.estimatedMinutes ?? item.estimated_minutes,
              status: parsed.data.status ?? item.status,
            }
          : item
      )
    );
    setEditingTopic(null);
    setSavingTopic(true);
    try {
      const res = await fetch(`/api/topics/${target.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const payload = (await res.json().catch(() => null)) as {
        topic?: TopicRow;
        error?: string;
      } | null;
      if (!res.ok || !payload?.topic) {
        throw new Error(payload?.error ?? "Could not save topic changes.");
      }
      setTopics((prev) =>
        prev.map((item) => (item.id === target.id ? payload.topic! : item))
      );
      invalidateStudyCaches([SWR_KEYS.topics, SWR_KEYS.subjects, topicsBySubjectKey(subject.id)]);
      showToast({
        variant: "success",
        title: "Topic updated",
        description: `${payload.topic.name} updated.`,
      });
      router.refresh();
    } catch (error) {
      setTopics(prevTopics);
      setEditingTopic(target);
      showToast({
        variant: "error",
        title: "Save Failed",
        description:
          error instanceof Error ? error.message : "Could not update topic.",
      });
    } finally {
      setSavingTopic(false);
    }
  }

  async function handleDeleteTopic(topic: TopicRow) {
    const prevTopics = topics;
    setTopics((prev) => prev.filter((item) => item.id !== topic.id));
    setBusyTopicId(topic.id);
    try {
      const res = await fetch(`/api/topics/${topic.id}`, {
        method: "DELETE",
      });
      const payload = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(payload?.error ?? "Could not delete topic.");
      }
      invalidateStudyCaches([
        SWR_KEYS.topics,
        SWR_KEYS.subjects,
        SWR_KEYS.sessions,
        topicsBySubjectKey(subject.id),
      ]);
      showToast({
        variant: "success",
        title: "Topic deleted",
        description: `${topic.name} removed.`,
      });
      router.refresh();
    } catch (error) {
      setTopics(prevTopics);
      showToast({
        variant: "error",
        title: "Delete Failed",
        description:
          error instanceof Error ? error.message : "Could not delete topic.",
      });
    } finally {
      setBusyTopicId(null);
    }
  }

  const { topicsByUnitId, unassignedTopics } = useMemo(() => {
    const grouped = new Map<string, TopicRow[]>();
    const unassigned: TopicRow[] = [];
    for (const topic of topics) {
      if (!topic.unit_id) {
        unassigned.push(topic);
        continue;
      }
      const list = grouped.get(topic.unit_id);
      if (list) list.push(topic);
      else grouped.set(topic.unit_id, [topic]);
    }
    return { topicsByUnitId: grouped, unassignedTopics: unassigned };
  }, [topics]);

  function renderTopicRow(topic: TopicRow) {
    const isBusy = busyTopicId === topic.id;
    const isDone = topic.status === "done" || topic.status === "revised";

    return (
      <div
        key={topic.id}
        className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3.5 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex min-w-0 items-start gap-3">
          <button
            type="button"
            disabled={isBusy}
            aria-label={`Toggle completion for ${topic.name}`}
            onClick={() =>
              void handleStatusChange(topic, isDone ? "pending" : "done")
            }
            className={cn(
              "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border transition-colors",
              isDone
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-background hover:border-primary"
            )}
          >
            {isDone && <CheckCircle2 className="size-3.5" />}
          </button>

          <div className="min-w-0 space-y-1">
            <p
              className={cn(
                "text-sm font-semibold",
                isDone && "text-muted-foreground line-through"
              )}
            >
              {topic.name}
            </p>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
              <StatusBadge
                label={`Difficulty ${topic.difficulty}/5`}
                tone="outline"
              />
              <StatusBadge
                label={`Importance ${topic.importance}/5`}
                tone={topic.importance >= 4 ? "amber" : "neutral"}
              />
              <span className="inline-flex items-center gap-1">
                <Clock className="size-3" />
                {topic.estimated_minutes}m
              </span>
              <span>Confidence {topic.confidence}/5</span>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <select
            value={topic.status}
            disabled={isBusy}
            aria-label={`Status for ${topic.name}`}
            onChange={(e) =>
              void handleStatusChange(topic, e.target.value as TopicStatus)
            }
            className="h-8 rounded-xl border border-border bg-surface-warm/60 px-2.5 text-xs font-medium"
          >
            {CLIENT_TOPIC_STATUS_VALUES.map((statusVal) => (
              <option key={statusVal} value={statusVal}>
                {statusLabels[statusVal]}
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
            onClick={() => openEditModal(topic)}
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
            onClick={() => void handleDeleteTopic(topic)}
            className="rounded-lg text-muted-foreground hover:text-destructive"
          >
            {isBusy ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Trash2 className="size-3.5" />
            )}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="space-y-3">
        <Link
          href="/subjects"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" />
          Back to Subjects
        </Link>

        <Card className="rounded-2xl border border-border bg-surface-warm/65 py-5 ring-0">
          <CardContent className="space-y-4 px-5">
            {editingSubject ? (
              <form
                onSubmit={(e) => void handleSaveSubject(e)}
                className="grid gap-3 sm:grid-cols-[1fr_200px_auto_auto] sm:items-end"
              >
                <div className="space-y-1">
                  <label className="text-xs font-semibold">Subject Name</label>
                  <Input
                    value={subjectNameDraft}
                    onChange={(e) => setSubjectNameDraft(e.target.value)}
                    required
                    className="h-9 rounded-xl bg-card text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold">Exam Date</label>
                  <Input
                    type="date"
                    value={subjectDateDraft}
                    onChange={(e) => setSubjectDateDraft(e.target.value)}
                    className="h-9 rounded-xl bg-card text-xs"
                  />
                </div>
                <Button
                  type="submit"
                  size="sm"
                  disabled={savingSubject}
                  className="h-9 rounded-xl bg-primary text-xs text-primary-foreground"
                >
                  {savingSubject && <Loader2 className="size-3.5 animate-spin" />}
                  Save
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setEditingSubject(false)}
                  className="h-9 rounded-xl bg-card text-xs"
                >
                  Cancel
                </Button>
              </form>
            ) : (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-2xl font-bold tracking-tight">
                      {subject.name}
                    </h1>
                    <StatusBadge label={subject.status} tone="sage" />
                  </div>
                  <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Calendar className="size-3.5" />
                    Exam Date: {subject.exam_date ?? "Not set yet"} ·{" "}
                    {units.length} unit{units.length === 1 ? "" : "s"} ·{" "}
                    {topics.length} topic{topics.length === 1 ? "" : "s"}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    render={<Link href={`/analytics?subjectId=${subject.id}`} />}
                    variant="outline"
                    size="sm"
                    className="w-fit rounded-xl bg-surface-warm/70 text-xs"
                  >
                    <BookOpen className="size-3.5" />
                    Analyze PYQs
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setEditingSubject(true)}
                    className="w-fit rounded-xl bg-card text-xs"
                  >
                    <Pencil className="size-3.5" />
                    Edit Subject
                  </Button>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">
                  Overall Subject Completion ({completedCount} / {topics.length})
                </span>
                <span className="font-bold tabular-nums">
                  {progressPercent}%
                </span>
              </div>
              <AnimatedProgressBar
                percent={progressPercent}
                trackClassName="h-2 bg-card"
              />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Forms: Add Unit + Add Topic */}
      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="rounded-2xl border border-border bg-card py-5 ring-0 lg:col-span-4">
          <CardContent className="space-y-3.5 px-5">
            <div className="flex items-center gap-2">
              <FolderPlus className="size-4 text-muted-foreground" />
              <h2 className="text-sm font-bold">Add Unit / Chapter</h2>
            </div>
            <form
              onSubmit={(e) => void handleAddUnit(e)}
              className="space-y-3"
            >
              <Input
                value={unitName}
                onChange={(e) => setUnitName(e.target.value)}
                placeholder="e.g., Unit 1: Process Scheduling"
                aria-label="Unit name"
                required
                className="h-9.5 rounded-xl text-xs"
              />
              <Button
                type="submit"
                variant="outline"
                disabled={creatingUnit}
                className="w-full rounded-xl bg-surface-warm/60 text-xs font-semibold"
              >
                {creatingUnit ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Plus className="size-3.5" />
                )}
                Add Unit
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border border-border bg-card py-5 ring-0 lg:col-span-8">
          <CardContent className="space-y-3.5 px-5">
            <div className="flex items-center gap-2">
              <Layers className="size-4 text-muted-foreground" />
              <h2 className="text-sm font-bold">Add Topic Manually</h2>
            </div>

            <form
              onSubmit={(e) => void handleAddTopic(e)}
              className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
            >
              <div className="space-y-1 sm:col-span-2">
                <label className="text-[11px] font-semibold">Topic Name</label>
                <Input
                  value={topicName}
                  onChange={(e) => setTopicName(e.target.value)}
                  placeholder="e.g., Banker's Algorithm & Deadlocks"
                  required
                  className="h-9 rounded-xl text-xs"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold">Unit</label>
                <select
                  value={topicUnitId}
                  onChange={(e) => setTopicUnitId(e.target.value)}
                  aria-label="Select unit"
                  className="h-9 w-full rounded-xl border border-border bg-background px-2.5 text-xs"
                >
                  <option value="">General (No unit)</option>
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold">
                  Difficulty / Importance
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    value={topicDifficulty}
                    onChange={(e) => setTopicDifficulty(Number(e.target.value))}
                    aria-label="Difficulty"
                    className="h-9 rounded-xl border border-border bg-background px-2 text-xs"
                  >
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        D:{n}
                      </option>
                    ))}
                  </select>
                  <select
                    value={topicImportance}
                    onChange={(e) => setTopicImportance(Number(e.target.value))}
                    aria-label="Importance"
                    className="h-9 rounded-xl border border-border bg-background px-2 text-xs"
                  >
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        I:{n}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-end gap-2">
                <div className="w-20 space-y-1">
                  <label className="text-[11px] font-semibold">Mins</label>
                  <Input
                    type="number"
                    min={5}
                    max={600}
                    value={topicMinutes}
                    onChange={(e) => setTopicMinutes(Number(e.target.value))}
                    className="h-9 rounded-xl text-xs"
                  />
                </div>
                <Button
                  type="submit"
                  disabled={creatingTopic}
                  className="h-9 flex-1 rounded-xl bg-primary px-3 text-xs font-semibold text-primary-foreground"
                >
                  {creatingTopic ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Plus className="size-3.5" />
                  )}
                  Add
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* Units & Topics List */}
      {topics.length === 0 && units.length === 0 ? (
        <EmptyState
          title="No units or topics yet"
          description="Add a unit or create your first study topic above to build out this subject."
        />
      ) : (
        <div className="space-y-5">
          {units.map((unit) => {
            const unitTopics = topicsByUnitId.get(unit.id) ?? [];
            return (
              <Card
                key={unit.id}
                className="rounded-2xl border border-border bg-card py-4 ring-0"
              >
                <CardContent className="space-y-3 px-5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold">{unit.name}</h3>
                    <StatusBadge
                      label={`${unitTopics.length} topic${unitTopics.length === 1 ? "" : "s"}`}
                      tone="neutral"
                    />
                  </div>
                  {unitTopics.length === 0 ? (
                    <p className="rounded-xl bg-muted/50 px-3 py-2.5 text-xs text-muted-foreground">
                      No topics in this unit yet. Select this unit in the Add Topic form above.
                    </p>
                  ) : (
                    <VirtualList
                      items={unitTopics}
                      estimateHeight={76}
                      className="space-y-2.5"
                      getKey={(topic) => topic.id}
                      renderItem={renderTopicRow}
                    />
                  )}
                </CardContent>
              </Card>
            );
          })}

          {unassignedTopics.length > 0 && (
            <Card className="rounded-2xl border border-border bg-card py-4 ring-0">
              <CardContent className="space-y-3 px-5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold">General Topics</h3>
                  <StatusBadge
                    label={`${unassignedTopics.length} topic${unassignedTopics.length === 1 ? "" : "s"}`}
                    tone="neutral"
                  />
                </div>
                <VirtualList
                  items={unassignedTopics}
                  estimateHeight={76}
                  className="space-y-2.5"
                  getKey={(topic) => topic.id}
                  renderItem={renderTopicRow}
                />
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* Edit Topic Modal */}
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
              onSubmit={(e) => void handleSaveTopicEdit(e)}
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
                  <label className="font-semibold">Unit</label>
                  <select
                    value={editUnitId}
                    onChange={(e) => setEditUnitId(e.target.value)}
                    className="h-9 w-full rounded-xl border border-border bg-background px-2.5"
                  >
                    <option value="">General (No unit)</option>
                    {units.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                </div>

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
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="space-y-1">
                  <label className="font-semibold">Difficulty</label>
                  <Input
                    type="number"
                    min={1}
                    max={5}
                    value={editDifficulty}
                    onChange={(e) => setEditDifficulty(Number(e.target.value))}
                    className="h-9 rounded-xl"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold">Importance</label>
                  <Input
                    type="number"
                    min={1}
                    max={5}
                    value={editImportance}
                    onChange={(e) => setEditImportance(Number(e.target.value))}
                    className="h-9 rounded-xl"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold">Confidence</label>
                  <Input
                    type="number"
                    min={0}
                    max={5}
                    value={editConfidence}
                    onChange={(e) => setEditConfidence(Number(e.target.value))}
                    className="h-9 rounded-xl"
                  />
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
                  disabled={savingTopic}
                  className="rounded-xl bg-primary text-primary-foreground"
                >
                  {savingTopic && <Loader2 className="size-3.5 animate-spin" />}
                  Save Changes
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
