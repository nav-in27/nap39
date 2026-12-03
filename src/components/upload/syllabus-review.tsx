"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  FolderPlus,
  GitMerge,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/shared/status-badge";
import { EmptyState } from "@/components/shared/empty-state";
import { useToast } from "@/components/shared/toast-provider";
import {
  analyzeSyllabusCoverage,
  type SyllabusCoverageReport,
} from "@/lib/parsers/coverage";
import {
  normalizeComparisonKey,
} from "@/lib/parsers/similarity";
import type {
  ExtractedTopic,
  ExtractedUnit,
} from "@/lib/parsers/merge-syllabus";

interface SyllabusReviewProps {
  subjectId: string;
  subjectName: string;
  syllabusHash: string;
  reused: boolean;
  initialUnits: ExtractedUnit[];
  extractedText?: string | null;
  initialCoverage?: SyllabusCoverageReport | null;
  onSaved?: () => void;
  onDiscard: () => void;
}

export function SyllabusReview({
  subjectId,
  subjectName,
  syllabusHash,
  reused,
  initialUnits,
  extractedText = null,
  initialCoverage = null,
  onSaved,
  onDiscard,
}: SyllabusReviewProps) {
  const router = useRouter();
  const { showToast } = useToast();

  const [units, setUnits] = useState<ExtractedUnit[]>(initialUnits);
  const [selectedTopicKeys, setSelectedTopicKeys] = useState<Set<string>>(
    () => new Set()
  );
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const totalTopics = units.reduce((acc, u) => acc + u.topics.length, 0);

  const liveCoverage = useMemo(() => {
    if (extractedText) {
      return analyzeSyllabusCoverage(extractedText, { units });
    }
    return initialCoverage;
  }, [extractedText, units, initialCoverage]);

  function topicKey(unitIdx: number, topicIdx: number): string {
    return `${unitIdx}:${topicIdx}`;
  }

  function updateUnitName(unitIdx: number, name: string) {
    setUnits((prev) =>
      prev.map((unit, idx) => (idx === unitIdx ? { ...unit, name } : unit))
    );
  }

  function addUnit() {
    setUnits((prev) => [
      ...prev,
      {
        name: `Unit ${prev.length + 1}: New Unit`,
        topics: [
          {
            name: "New Topic",
            subtopics: [],
            difficulty: 3,
            importance: 3,
            estimated_minutes: 30,
          },
        ],
      },
    ]);
  }

  function deleteUnit(unitIdx: number) {
    setUnits((prev) => prev.filter((_, idx) => idx !== unitIdx));
    setSelectedTopicKeys(new Set());
  }

  function addMissedPhrasesToUnits(
    entries: { unitName: string; phrase: string }[]
  ) {
    if (entries.length === 0) return;

    setUnits((prev) => {
      const nextUnits = prev.map((u) => ({ ...u, topics: [...u.topics] }));

      for (const entry of entries) {
        const cleanPhrase = entry.phrase.trim().slice(0, 160);
        if (!cleanPhrase) continue;

        const targetUnitKey = normalizeComparisonKey(entry.unitName);
        let unitIndex = nextUnits.findIndex((u) => {
          const uKey = normalizeComparisonKey(u.name);
          return (
            uKey === targetUnitKey ||
            (targetUnitKey.length >= 6 &&
              (uKey.includes(targetUnitKey) || targetUnitKey.includes(uKey)))
          );
        });

        if (unitIndex === -1) {
          nextUnits.push({
            name: entry.unitName.trim().slice(0, 120) || "General Topics",
            topics: [],
          });
          unitIndex = nextUnits.length - 1;
        }

        const unit = nextUnits[unitIndex]!;
        const phraseKey = normalizeComparisonKey(cleanPhrase);
        const alreadyExists = unit.topics.some(
          (t) => normalizeComparisonKey(t.name) === phraseKey
        );

        if (!alreadyExists) {
          unit.topics.push({
            name: cleanPhrase,
            subtopics: [],
            difficulty: 3,
            importance: 3,
            estimated_minutes: 30,
          });
        }
      }

      return nextUnits;
    });
  }

  function addTopic(unitIdx: number) {
    setUnits((prev) =>
      prev.map((unit, idx) =>
        idx === unitIdx
          ? {
              ...unit,
              topics: [
                ...unit.topics,
                {
                  name: "New Topic",
                  subtopics: [],
                  difficulty: 3,
                  importance: 3,
                  estimated_minutes: 30,
                },
              ],
            }
          : unit
      )
    );
  }

  function updateTopic(
    unitIdx: number,
    topicIdx: number,
    patch: Partial<ExtractedTopic>
  ) {
    setUnits((prev) =>
      prev.map((unit, uIdx) => {
        if (uIdx !== unitIdx) return unit;
        return {
          ...unit,
          topics: unit.topics.map((topic, tIdx) =>
            tIdx === topicIdx ? { ...topic, ...patch } : topic
          ),
        };
      })
    );
  }

  function deleteTopic(unitIdx: number, topicIdx: number) {
    setUnits((prev) =>
      prev.map((unit, uIdx) =>
        uIdx === unitIdx
          ? {
              ...unit,
              topics: unit.topics.filter((_, tIdx) => tIdx !== topicIdx),
            }
          : unit
      )
    );
    setSelectedTopicKeys(new Set());
  }

  function toggleSelectTopic(unitIdx: number, topicIdx: number) {
    const key = topicKey(unitIdx, topicIdx);
    setSelectedTopicKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }

  function mergeSelectedInUnit(unitIdx: number) {
    const indices = units[unitIdx]?.topics
      .map((_, tIdx) => tIdx)
      .filter((tIdx) => selectedTopicKeys.has(topicKey(unitIdx, tIdx)));

    if (!indices || indices.length < 2) {
      showToast({
        variant: "info",
        title: "Select at least 2 topics",
        description: "Check 2 or more topics in the same unit to merge them.",
      });
      return;
    }

    const firstIdx = indices[0];
    const selectedSet = new Set(indices);
    const chosenTopics = indices.map((i) => units[unitIdx].topics[i]);

    const mergedName = chosenTopics
      .map((t) => t.name.trim())
      .filter(Boolean)
      .join(" + ")
      .slice(0, 160);

    const mergedSubtopics = Array.from(
      new Set(
        chosenTopics.flatMap((t) => [
          ...t.subtopics,
          ...(chosenTopics.length > 1 ? [t.name] : []),
        ])
      )
    );

    const mergedTopic: ExtractedTopic = {
      name: mergedName || chosenTopics[0].name,
      subtopics: mergedSubtopics,
      difficulty: Math.max(...chosenTopics.map((t) => t.difficulty)),
      importance: Math.max(...chosenTopics.map((t) => t.importance)),
      estimated_minutes: Math.min(
        600,
        chosenTopics.reduce((acc, t) => acc + t.estimated_minutes, 0)
      ),
    };

    setUnits((prev) =>
      prev.map((unit, uIdx) => {
        if (uIdx !== unitIdx) return unit;
        const nextTopics: ExtractedTopic[] = [];
        unit.topics.forEach((topic, tIdx) => {
          if (tIdx === firstIdx) {
            nextTopics.push(mergedTopic);
          } else if (!selectedSet.has(tIdx)) {
            nextTopics.push(topic);
          }
        });
        return { ...unit, topics: nextTopics };
      })
    );

    setSelectedTopicKeys(new Set());
    showToast({
      variant: "success",
      title: "Topics merged",
      description: `Combined ${chosenTopics.length} topics into "${mergedTopic.name}".`,
    });
  }

  async function handleConfirmAndSave() {
    setSaveError(null);

    const cleanedUnits = units
      .map((u) => ({
        name: u.name.trim(),
        topics: u.topics
          .map((t) => ({
            ...t,
            name: t.name.trim(),
          }))
          .filter((t) => t.name.length > 0),
      }))
      .filter((u) => u.name.length > 0 && u.topics.length > 0);

    if (cleanedUnits.length === 0) {
      const msg = "Keep at least one unit and topic with a name before saving.";
      setSaveError(msg);
      showToast({ variant: "error", title: "Nothing to Save", description: msg });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/syllabus/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subjectId,
          syllabusHash,
          units: cleanedUnits,
        }),
      });

      const payload = (await res.json().catch(() => null)) as {
        ok?: boolean;
        unitsSaved?: number;
        topicsSaved?: number;
        error?: string;
      } | null;

      if (!res.ok || !payload?.ok) {
        throw new Error(payload?.error ?? "Failed to save syllabus topics.");
      }

      onSaved?.();
      showToast({
        variant: "success",
        title: "Syllabus saved",
        description: `Saved ${payload.unitsSaved} units and ${payload.topicsSaved} topics to ${subjectName}.`,
      });
      router.push(`/subjects/${subjectId}`);
      router.refresh();
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : "Could not save syllabus.";
      setSaveError(msg);
      showToast({ variant: "error", title: "Save Failed", description: msg });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="rounded-2xl border-2 border-primary/40 bg-card py-5 shadow-md ring-0">
      <CardContent className="space-y-5 px-5">
        <div className="flex flex-col gap-3 border-b border-border pb-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge
                label={
                  reused
                    ? "Duplicate Syllabus Hash Reused (0 AI Calls)"
                    : "Extracted Syllabus Review"
                }
                tone="sage"
                dot
              />
              <StatusBadge label={subjectName} tone="amber" />
              {liveCoverage && (
                <StatusBadge
                  label={`Extracted ${totalTopics} topics, ${liveCoverage.coveragePercent}% of syllabus text covered`}
                  tone={liveCoverage.coveragePercent >= 90 ? "sage" : "amber"}
                />
              )}
            </div>
            <h2 className="text-lg font-bold">
              Review, Edit &amp; Confirm Extracted Topics
            </h2>
            <p className="text-xs text-muted-foreground">
              {liveCoverage
                ? `Extracted ${totalTopics} topics across ${units.length} unit${units.length === 1 ? "" : "s"} (${liveCoverage.coveredPhrases}/${liveCoverage.totalPhrases} key syllabus terms covered, ${liveCoverage.coveragePercent}%). Rename, merge, or add any remaining terms before saving to ${subjectName}.`
                : `Rename units or topics, merge duplicates, adjust difficulty (1–5) and study minutes, then confirm to save into ${subjectName}.`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={addUnit}
              className="rounded-xl text-xs"
            >
              <FolderPlus className="size-3.5" />
              Add Unit
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onDiscard}
              disabled={saving}
              className="rounded-xl text-xs"
            >
              Discard
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={saving || totalTopics === 0}
              onClick={() => void handleConfirmAndSave()}
              className="rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground"
            >
              {saving ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Check className="size-3.5" />
              )}
              Confirm &amp; Save ({totalTopics} Topics)
            </Button>
          </div>
        </div>

        {saveError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-destructive/25 bg-tone-crimson p-3 text-xs text-tone-crimson-foreground"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span>{saveError}</span>
          </div>
        )}

        {liveCoverage && liveCoverage.uncoveredLines.length > 0 && (
          <div className="space-y-3 rounded-2xl border border-amber-700/25 bg-tone-amber/35 p-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <p className="flex items-center gap-1.5 font-bold text-tone-amber-foreground">
                  <CheckCircle2 className="size-3.5 shrink-0" />
                  Still Uncovered Syllabus Lines ({liveCoverage.uncoveredLines.length})
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Click any uncovered phrase below to add it manually in one click.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  const entries = liveCoverage.uncoveredLines.flatMap((line) =>
                    line.missingPhrases.map((phrase) => ({
                      unitName: line.unitName,
                      phrase,
                    }))
                  );
                  addMissedPhrasesToUnits(entries);
                  showToast({
                    variant: "success",
                    title: "Missed topics added",
                    description: `Added ${entries.length} uncovered phrase(s) for review.`,
                  });
                }}
                className="h-8 rounded-xl bg-card text-xs font-semibold"
              >
                <Plus className="size-3.5" />
                Add All Missed ({liveCoverage.uncoveredItems.length})
              </Button>
            </div>

            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {liveCoverage.uncoveredLines.map((line) => (
                <div
                  key={`${line.unitName}-${line.lineNumber}`}
                  className="space-y-1.5 rounded-xl border border-border/80 bg-card p-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold text-muted-foreground uppercase">
                      {line.unitName} · Line {line.lineNumber}
                    </span>
                  </div>
                  <p className="text-[11px] leading-snug text-foreground/85">
                    {line.sourceLine}
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {line.missingPhrases.map((phrase) => (
                      <button
                        key={`${line.lineNumber}-${phrase}`}
                        type="button"
                        onClick={() => {
                          addMissedPhrasesToUnits([
                            { unitName: line.unitName, phrase },
                          ]);
                          showToast({
                            variant: "success",
                            title: "Topic added",
                            description: `Added "${phrase}" under ${line.unitName}.`,
                          });
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface-warm/70 px-2 py-1 text-[11px] font-medium transition-colors hover:border-primary hover:bg-primary hover:text-primary-foreground"
                      >
                        <Plus className="size-3 shrink-0" />
                        <span>{phrase}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {units.length === 0 ? (
          <EmptyState
            title="All units removed"
            description="Add a new unit or discard this extraction to upload another syllabus."
            actionLabel="Add Unit"
            onAction={addUnit}
          />
        ) : (
          <div className="space-y-4">
            {units.map((unit, unitIdx) => {
              const selectedCountInUnit = unit.topics.filter((_, tIdx) =>
                selectedTopicKeys.has(topicKey(unitIdx, tIdx))
              ).length;

              return (
                <div
                  key={`unit-${unitIdx}`}
                  className="space-y-3 rounded-2xl border border-border bg-surface-warm/45 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <Sparkles className="size-4 shrink-0 text-tone-amber-foreground" />
                      <Input
                        value={unit.name}
                        onChange={(e) => updateUnitName(unitIdx, e.target.value)}
                        aria-label={`Unit ${unitIdx + 1} name`}
                        className="h-9 max-w-md rounded-xl bg-card text-sm font-bold"
                      />
                      <StatusBadge
                        label={`${unit.topics.length} topics`}
                        tone="neutral"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {selectedCountInUnit >= 2 && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => mergeSelectedInUnit(unitIdx)}
                          className="h-8 rounded-xl bg-tone-amber text-xs font-semibold text-tone-amber-foreground"
                        >
                          <GitMerge className="size-3.5" />
                          Merge Selected ({selectedCountInUnit})
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => addTopic(unitIdx)}
                        className="h-8 rounded-xl bg-card text-xs"
                      >
                        <Plus className="size-3.5" />
                        Add Topic
                      </Button>
                      <button
                        type="button"
                        aria-label={`Delete unit ${unit.name}`}
                        onClick={() => deleteUnit(unitIdx)}
                        className="rounded-lg p-1.5 text-muted-foreground hover:bg-card hover:text-destructive"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  </div>

                  {unit.topics.length === 0 ? (
                    <p className="rounded-xl bg-card px-3 py-2 text-xs text-muted-foreground">
                      No topics in this unit. Click Add Topic or remove the unit.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {unit.topics.map((topic, topicIdx) => {
                        const checked = selectedTopicKeys.has(
                          topicKey(unitIdx, topicIdx)
                        );
                        return (
                          <div
                            key={`topic-${unitIdx}-${topicIdx}`}
                            className={cn(
                              "space-y-2 rounded-xl border bg-card p-3 transition-colors",
                              checked
                                ? "border-primary ring-1 ring-primary/30"
                                : "border-border"
                            )}
                          >
                            <div className="grid gap-2.5 md:grid-cols-[auto_1fr_auto] md:items-center">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  toggleSelectTopic(unitIdx, topicIdx)
                                }
                                aria-label={`Select ${topic.name} for merging`}
                                title="Select multiple topics to merge"
                                className="size-4 rounded accent-primary"
                              />

                              <Input
                                value={topic.name}
                                onChange={(e) =>
                                  updateTopic(unitIdx, topicIdx, {
                                    name: e.target.value,
                                  })
                                }
                                aria-label="Topic name"
                                className="h-8.5 rounded-xl text-xs font-semibold"
                              />

                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <label className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                                  Diff
                                  <select
                                    value={topic.difficulty}
                                    onChange={(e) =>
                                      updateTopic(unitIdx, topicIdx, {
                                        difficulty: Number(e.target.value),
                                      })
                                    }
                                    aria-label="Difficulty"
                                    className="h-8 rounded-lg border border-border bg-muted/60 px-1.5 text-xs font-semibold text-foreground"
                                  >
                                    {[1, 2, 3, 4, 5].map((n) => (
                                      <option key={n} value={n}>
                                        {n}/5
                                      </option>
                                    ))}
                                  </select>
                                </label>

                                <label className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                                  Imp
                                  <select
                                    value={topic.importance}
                                    onChange={(e) =>
                                      updateTopic(unitIdx, topicIdx, {
                                        importance: Number(e.target.value),
                                      })
                                    }
                                    aria-label="Importance"
                                    className="h-8 rounded-lg border border-border bg-muted/60 px-1.5 text-xs font-semibold text-foreground"
                                  >
                                    {[1, 2, 3, 4, 5].map((n) => (
                                      <option key={n} value={n}>
                                        {n}/5
                                      </option>
                                    ))}
                                  </select>
                                </label>

                                <label className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                                  <Clock className="size-3" />
                                  <Input
                                    type="number"
                                    min={5}
                                    max={600}
                                    value={topic.estimated_minutes}
                                    onChange={(e) =>
                                      updateTopic(unitIdx, topicIdx, {
                                        estimated_minutes: Math.max(
                                          5,
                                          Math.min(
                                            600,
                                            Number(e.target.value) || 30
                                          )
                                        ),
                                      })
                                    }
                                    aria-label="Estimated minutes"
                                    className="h-8 w-16 rounded-lg px-2 text-xs"
                                  />
                                  <span>m</span>
                                </label>

                                <button
                                  type="button"
                                  aria-label={`Delete topic ${topic.name}`}
                                  onClick={() => deleteTopic(unitIdx, topicIdx)}
                                  className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-destructive"
                                >
                                  <Trash2 className="size-3.5" />
                                </button>
                              </div>
                            </div>

                            {topic.subtopics.length > 0 && (
                              <div className="flex flex-wrap gap-1.5 pl-7">
                                {topic.subtopics.map((sub, sIdx) => (
                                  <StatusBadge
                                    key={`${sub}-${sIdx}`}
                                    label={sub}
                                    tone="outline"
                                    className="text-[10px]"
                                  />
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {units.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <p className="text-xs text-muted-foreground">
              Ready to save {units.length} unit{units.length === 1 ? "" : "s"} and{" "}
              {totalTopics} topic{totalTopics === 1 ? "" : "s"} into {subjectName}.
            </p>
            <Button
              type="button"
              size="sm"
              disabled={saving || totalTopics === 0}
              onClick={() => void handleConfirmAndSave()}
              className="rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground"
            >
              {saving ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Check className="size-3.5" />
              )}
              Confirm &amp; Save ({totalTopics} Topics)
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
