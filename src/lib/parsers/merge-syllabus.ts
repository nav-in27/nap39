import { z } from "zod";

export const extractedTopicSchema = z.object({
  name: z.string().trim().min(1).max(160),
  subtopics: z.array(z.string().trim().min(1).max(160)).default([]),
  difficulty: z.number().int().min(1).max(5),
  importance: z.number().int().min(1).max(5),
  estimated_minutes: z.number().int().min(5).max(600),
});

export const extractedUnitSchema = z.object({
  name: z.string().trim().min(1).max(120),
  topics: z.array(extractedTopicSchema).default([]),
});

export const syllabusExtractionSchema = z.object({
  units: z.array(extractedUnitSchema).default([]),
});

export type ExtractedTopic = z.infer<typeof extractedTopicSchema>;
export type ExtractedUnit = z.infer<typeof extractedUnitSchema>;
export type SyllabusExtraction = z.infer<typeof syllabusExtractionSchema>;

function normalizeKey(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function dedupeStrings(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of values) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = normalizeKey(trimmed);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

/**
 * Merges chunk-level syllabus extractions into unified units while deduplicating
 * topics across overlapping chunk boundaries.
 */
export function mergeSyllabusChunks(
  chunks: SyllabusExtraction[]
): SyllabusExtraction {
  const unitOrder: string[] = [];
  const unitMap = new Map<
    string,
    {
      name: string;
      topicOrder: string[];
      topicMap: Map<string, ExtractedTopic>;
    }
  >();

  for (const chunk of chunks) {
    for (const unit of chunk.units) {
      const unitKey = normalizeKey(unit.name) || "general";
      let targetUnit = unitMap.get(unitKey);

      if (!targetUnit) {
        targetUnit = {
          name: unit.name.trim(),
          topicOrder: [],
          topicMap: new Map<string, ExtractedTopic>(),
        };
        unitMap.set(unitKey, targetUnit);
        unitOrder.push(unitKey);
      }

      for (const topic of unit.topics) {
        const topicKey = normalizeKey(topic.name);
        if (!topicKey) continue;

        const existing = targetUnit.topicMap.get(topicKey);
        if (!existing) {
          targetUnit.topicOrder.push(topicKey);
          targetUnit.topicMap.set(topicKey, {
            name: topic.name.trim(),
            subtopics: dedupeStrings(topic.subtopics),
            difficulty: topic.difficulty,
            importance: topic.importance,
            estimated_minutes: topic.estimated_minutes,
          });
        } else {
          targetUnit.topicMap.set(topicKey, {
            name: existing.name,
            subtopics: dedupeStrings([
              ...existing.subtopics,
              ...topic.subtopics,
            ]),
            difficulty: Math.max(existing.difficulty, topic.difficulty),
            importance: Math.max(existing.importance, topic.importance),
            estimated_minutes: Math.max(
              existing.estimated_minutes,
              topic.estimated_minutes
            ),
          });
        }
      }
    }
  }

  return {
    units: unitOrder
      .map((unitKey) => {
        const entry = unitMap.get(unitKey)!;
        return {
          name: entry.name,
          topics: entry.topicOrder.map(
            (topicKey) => entry.topicMap.get(topicKey)!
          ),
        };
      })
      .filter((u) => u.topics.length > 0),
  };
}
