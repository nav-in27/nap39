import { z } from "zod";
import {
  computeTopicSimilarity,
  DEFAULT_TOPIC_DEDUPE_THRESHOLD,
  normalizeComparisonKey,
} from "./similarity.ts";

export {
  computeTopicSimilarity,
  DEFAULT_TOPIC_DEDUPE_THRESHOLD,
  normalizeComparisonKey,
};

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

export const nonEmptySyllabusExtractionSchema = syllabusExtractionSchema.refine(
  (data) => data.units.some((unit) => unit.topics.length > 0),
  {
    message:
      "Extraction must contain at least one unit with at least one topic.",
  }
);

export type ExtractedTopic = z.infer<typeof extractedTopicSchema>;
export type ExtractedUnit = z.infer<typeof extractedUnitSchema>;
export type SyllabusExtraction = z.infer<typeof syllabusExtractionSchema>;

function dedupeSubtopicStrings(values: string[]): string[] {
  const out: string[] = [];
  for (const item of values) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = normalizeComparisonKey(trimmed);
    if (!key) continue;

    const alreadyPresent = out.some(
      (existing) =>
        normalizeComparisonKey(existing) === key ||
        computeTopicSimilarity(existing, trimmed) > DEFAULT_TOPIC_DEDUPE_THRESHOLD
    );
    if (!alreadyPresent) {
      out.push(trimmed);
    }
  }
  return out;
}

function stripUnitPrefixForComparison(unitName: string): {
  unitNumber: string | null;
  titleKey: string;
} {
  const trimmed = unitName.trim();
  const match = trimmed.match(
    /^(?:unit|module|chapter|section|part|block|week)\s*[-–—:.#]?\s*(\d+|[ivxlcdm]+)\b[:.\-–—\s]*(.*)$/i
  );
  if (!match) {
    return {
      unitNumber: null,
      titleKey: normalizeComparisonKey(trimmed),
    };
  }
  return {
    unitNumber: match[1].toLowerCase(),
    titleKey: normalizeComparisonKey(match[2] ?? ""),
  };
}

function findMatchingUnitKey(
  unitMap: Map<string, { name: string }>,
  unitOrder: string[],
  candidateName: string
): string | null {
  const exactKey = normalizeComparisonKey(candidateName) || "general";
  if (unitMap.has(exactKey)) {
    return exactKey;
  }

  const candidateParsed = stripUnitPrefixForComparison(candidateName);

  for (const existingKey of unitOrder) {
    const existingEntry = unitMap.get(existingKey)!;
    const existingParsed = stripUnitPrefixForComparison(existingEntry.name);

    // Never merge units that explicitly have different numbers (e.g. Module I vs Module II)
    if (
      candidateParsed.unitNumber &&
      existingParsed.unitNumber &&
      candidateParsed.unitNumber !== existingParsed.unitNumber
    ) {
      continue;
    }

    if (
      candidateParsed.unitNumber &&
      existingParsed.unitNumber &&
      candidateParsed.unitNumber === existingParsed.unitNumber
    ) {
      if (
        !candidateParsed.titleKey ||
        !existingParsed.titleKey ||
        computeTopicSimilarity(
          candidateParsed.titleKey,
          existingParsed.titleKey
        ) > 0.8
      ) {
        return existingKey;
      }
    }

    // Match e.g. "Module V: Discourse Analysis..." with "Discourse Analysis..." when title matches
    if (
      candidateParsed.titleKey &&
      existingParsed.titleKey &&
      candidateParsed.titleKey === existingParsed.titleKey
    ) {
      return existingKey;
    }
  }

  return null;
}

/**
 * Merges chunk-level syllabus extractions into unified units, deduplicating
 * only exact or near-identical topics (`similarity > 0.9`) so distinct topics
 * are never accidentally merged.
 */
export function mergeSyllabusChunks(
  chunks: SyllabusExtraction[],
  similarityThreshold = DEFAULT_TOPIC_DEDUPE_THRESHOLD
): SyllabusExtraction {
  const unitOrder: string[] = [];
  const unitMap = new Map<
    string,
    {
      name: string;
      topics: ExtractedTopic[];
    }
  >();

  for (const chunk of chunks) {
    for (const unit of chunk.units) {
      const matchedKey = findMatchingUnitKey(unitMap, unitOrder, unit.name);
      const unitKey =
        matchedKey ?? (normalizeComparisonKey(unit.name) || "general");
      let targetUnit = unitMap.get(unitKey);

      if (!targetUnit) {
        targetUnit = {
          name: unit.name.trim(),
          topics: [],
        };
        unitMap.set(unitKey, targetUnit);
        unitOrder.push(unitKey);
      } else if (
        stripUnitPrefixForComparison(unit.name).unitNumber &&
        !stripUnitPrefixForComparison(targetUnit.name).unitNumber
      ) {
        // Prefer unit name that preserves explicit Module/Unit numbering
        targetUnit.name = unit.name.trim();
      }

      for (const topic of unit.topics) {
        const cleanName = topic.name.trim();
        const topicKey = normalizeComparisonKey(cleanName);
        if (!topicKey) continue;

        const existingIndex = targetUnit.topics.findIndex((existing) => {
          const existingKey = normalizeComparisonKey(existing.name);
          if (existingKey === topicKey) return true;
          return (
            computeTopicSimilarity(existing.name, cleanName) >
            similarityThreshold
          );
        });

        if (existingIndex === -1) {
          targetUnit.topics.push({
            name: cleanName,
            subtopics: dedupeSubtopicStrings(topic.subtopics),
            difficulty: topic.difficulty,
            importance: topic.importance,
            estimated_minutes: topic.estimated_minutes,
          });
        } else {
          const existing = targetUnit.topics[existingIndex]!;
          targetUnit.topics[existingIndex] = {
            name: existing.name,
            subtopics: dedupeSubtopicStrings([
              ...existing.subtopics,
              ...topic.subtopics,
            ]),
            difficulty: Math.max(existing.difficulty, topic.difficulty),
            importance: Math.max(existing.importance, topic.importance),
            estimated_minutes: Math.max(
              existing.estimated_minutes,
              topic.estimated_minutes
            ),
          };
        }
      }
    }
  }

  return {
    units: unitOrder
      .map((unitKey) => unitMap.get(unitKey)!)
      .filter((u) => u.topics.length > 0),
  };
}
