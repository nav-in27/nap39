import {
  computeTopicSimilarity,
  normalizeComparisonKey,
} from "./similarity.ts";
import type { SyllabusExtraction } from "./merge-syllabus.ts";
import {
  parseSyllabusStructure,
  type SyllabusCandidatePhrase,
} from "./structure.ts";

export interface UncoveredSyllabusLine {
  unitName: string;
  lineNumber: number;
  sourceLine: string;
  missingPhrases: string[];
}

export interface SyllabusCoverageReport {
  totalPhrases: number;
  coveredPhrases: number;
  coveragePercent: number;
  extractedTopicCount: number;
  uncoveredItems: SyllabusCandidatePhrase[];
  uncoveredLines: UncoveredSyllabusLine[];
}

const STOPWORDS = new Set([
  "and",
  "or",
  "of",
  "for",
  "the",
  "to",
  "in",
  "on",
  "with",
  "using",
  "from",
  "by",
  "an",
  "a",
  "vs",
  "types",
  "overview",
  "introduction",
  "history",
  "origin",
  "design",
  "goals",
  "structure",
  "examples",
  "issues",
  "methods",
  "related",
  "resources",
  "style",
  "custom",
  "how",
  "work",
]);

function stripParenthetical(value: string): string {
  return value.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
}

function getContentTokens(value: string): string[] {
  const norm = normalizeComparisonKey(value);
  if (!norm) return [];
  const all = norm.split(/\s+/).filter((t) => t.length >= 2);
  const meaningful = all.filter((t) => !STOPWORDS.has(t));
  return meaningful.length > 0 ? meaningful : all;
}

function tokensLooselyMatch(tokenA: string, tokenB: string): boolean {
  if (tokenA === tokenB) return true;
  if (tokenA.length >= 4 && tokenB.length >= 4) {
    if (tokenA.startsWith(tokenB) || tokenB.startsWith(tokenA)) {
      return true;
    }
    if (computeTopicSimilarity(tokenA, tokenB) >= 0.8) {
      return true;
    }
  }
  return false;
}

function isPhraseCovered(
  candidate: SyllabusCandidatePhrase,
  extractedStrings: string[]
): boolean {
  const phraseVariants = [
    normalizeComparisonKey(candidate.phrase),
    normalizeComparisonKey(stripParenthetical(candidate.phrase)),
  ].filter(Boolean);

  const phraseTokens = getContentTokens(candidate.phrase);

  for (const entryRaw of extractedStrings) {
    const entryNorm = normalizeComparisonKey(entryRaw);
    const entryNoParen = normalizeComparisonKey(stripParenthetical(entryRaw));
    if (!entryNorm) continue;

    for (const pNorm of phraseVariants) {
      if (
        entryNorm === pNorm ||
        entryNoParen === pNorm ||
        entryNorm.includes(pNorm) ||
        (pNorm.length >= 10 && entryNorm.length >= 6 && pNorm.includes(entryNorm))
      ) {
        return true;
      }

      if (computeTopicSimilarity(pNorm, entryNorm) >= 0.72) {
        return true;
      }
    }

    if (phraseTokens.length > 0) {
      const entryTokens = getContentTokens(entryRaw);
      if (entryTokens.length > 0) {
        let matched = 0;
        for (const pTok of phraseTokens) {
          if (entryTokens.some((eTok) => tokensLooselyMatch(pTok, eTok))) {
            matched += 1;
          }
        }
        const ratio = matched / phraseTokens.length;
        if (ratio >= 0.75) {
          return true;
        }
      }
    }
  }

  return false;
}

/**
 * Checks extracted topics and subtopics against key phrases parsed from the
 * original syllabus text using fuzzy matching and reports uncovered lines.
 */
export function analyzeSyllabusCoverage(
  normalizedText: string,
  extraction: SyllabusExtraction
): SyllabusCoverageReport {
  const structure = parseSyllabusStructure(normalizedText);
  const candidatePhrases = structure.candidatePhrases;

  const extractedStrings: string[] = [];
  let extractedTopicCount = 0;

  for (const unit of extraction.units) {
    if (unit.name.trim()) {
      extractedStrings.push(unit.name);
    }
    for (const topic of unit.topics) {
      extractedTopicCount += 1;
      extractedStrings.push(topic.name);
      for (const sub of topic.subtopics) {
        extractedStrings.push(sub);
      }
    }
  }

  if (candidatePhrases.length === 0) {
    return {
      totalPhrases: 0,
      coveredPhrases: 0,
      coveragePercent: extractedTopicCount > 0 ? 100 : 0,
      extractedTopicCount,
      uncoveredItems: [],
      uncoveredLines: [],
    };
  }

  const uncoveredItems: SyllabusCandidatePhrase[] = [];
  let coveredPhrases = 0;

  for (const candidate of candidatePhrases) {
    if (isPhraseCovered(candidate, extractedStrings)) {
      coveredPhrases += 1;
    } else {
      uncoveredItems.push(candidate);
    }
  }

  const lineGroups = new Map<string, UncoveredSyllabusLine>();
  for (const item of uncoveredItems) {
    const key = `${item.unitName}::${item.lineNumber}`;
    let group = lineGroups.get(key);
    if (!group) {
      group = {
        unitName: item.unitName,
        lineNumber: item.lineNumber,
        sourceLine: item.sourceLine,
        missingPhrases: [],
      };
      lineGroups.set(key, group);
    }
    if (!group.missingPhrases.includes(item.phrase)) {
      group.missingPhrases.push(item.phrase);
    }
  }

  const coveragePercent = Math.round(
    (coveredPhrases / candidatePhrases.length) * 100
  );

  return {
    totalPhrases: candidatePhrases.length,
    coveredPhrases,
    coveragePercent,
    extractedTopicCount,
    uncoveredItems,
    uncoveredLines: Array.from(lineGroups.values()),
  };
}

/**
 * Formats uncovered syllabus lines grouped by unit for a targeted second-pass LLM extraction.
 */
export function buildMissedSyllabusChunkText(
  uncoveredLines: UncoveredSyllabusLine[],
  maxChars = 2500
): string {
  const byUnit = new Map<string, string[]>();

  for (const entry of uncoveredLines) {
    const list = byUnit.get(entry.unitName) ?? [];
    list.push(
      `- Missing phrases: ${entry.missingPhrases.join("; ")} (from line: ${entry.sourceLine})`
    );
    byUnit.set(entry.unitName, list);
  }

  const sections: string[] = [];
  let len = 0;

  for (const [unitName, lines] of byUnit.entries()) {
    const block = `${unitName}\n${lines.join("\n")}`;
    if (len > 0 && len + block.length + 2 > maxChars) {
      break;
    }
    sections.push(block);
    len += block.length + 2;
  }

  return sections.join("\n\n").trim();
}
