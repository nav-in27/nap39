import { createHash } from "node:crypto";
import { computeTopicPriorityScore } from "../scheduler/priority.ts";
import { diffDaysIso } from "../scheduler/date-utils.ts";

export interface ExtractedPyqQuestion {
  text: string;
  marks: number | null;
}

export interface StoredPyqQuestionRecord {
  id: string;
  paperId: string;
  year: number | null;
  subjectId: string;
  text: string;
  normalizedHash: string;
  topicId: string | null;
  marks: number | null;
}

export interface SimilarPyqPair {
  q1Id: string;
  q2Id: string;
  similarity: number;
}

export interface RepeatedPyqGroup {
  groupId: string;
  matchType: "exact" | "near_duplicate";
  canonicalText: string;
  occurrenceCount: number;
  distinctPaperCount: number;
  maxSimilarity: number;
  years: number[];
  marksList: number[];
  topicId: string | null;
  topicName: string | null;
  members: Array<{
    id: string;
    paperId: string;
    year: number | null;
    text: string;
    marks: number | null;
  }>;
}

export interface TopicFrequencyInsight {
  topicId: string;
  topicName: string;
  questionCount: number;
  exactRepeatCount: number;
  totalMarks: number;
  sharePercent: number;
  yearsAppeared: number[];
  currentImportance: number;
  suggestedImportance: number;
  currentPriorityScore: number;
  projectedPriorityScore: number;
}

export interface MarksDistributionSummary {
  totalTaggedMarks: number;
  unspecifiedMarksCount: number;
  byTopic: Array<{
    topicId: string | null;
    topicName: string;
    marks: number;
    questionCount: number;
  }>;
  byYear: Array<{
    year: number | null;
    label: string;
    totalMarks: number;
    questionCount: number;
  }>;
}

const TRAILING_MARKS_PATTERNS = [
  /[\[\(]\s*(\d{1,3})\s*(?:marks?|m|pts?|points?)?\s*[\]\)]\s*$/i,
  /(?:[-—:|]\s*)(\d{1,3})\s*(?:marks?|pts?)\s*$/i,
];

const QUESTION_PREFIX_REGEX =
  /^(?:(?:question|ques|q\.?)\s*\d+[a-z]?(?:\s*[\.\):\-])?|\(?\d{1,2}[a-z]?\)?[\.\):])\s+/i;

const SUBPART_PREFIX_REGEX = /^(?:\(?[a-z]{1,2}\)|\(?i{1,4}\)|[a-z]\.)\s+/i;

const BOILERPLATE_LINE_REGEX =
  /^(?:page\s+\d+(?:\s+of\s+\d+)?|time\s*:.*|max(?:imum)?\.?\s*marks.*|total\s+marks.*|note\s*:.*|attempt\s+(?:any|all)\b.*|answer\s+(?:any|all)\b.*|all\s+questions\s+carry.*|section\s*[-–—]?\s*[a-z0-9]+|part\s*[-–—]?\s*[a-z0-9]+|or|end\s+of\s+(?:paper|questions?))$/i;

/**
 * Extracts explicit marks from the end of a question string when annotated
 * (e.g., `[10 Marks]`, `(5M)`, `[8]`, `- 12 marks`), returning null when absent.
 */
export function extractQuestionMarks(rawText: string): number | null {
  const trimmed = rawText.trim();
  for (const pattern of TRAILING_MARKS_PATTERNS) {
    const match = trimmed.match(pattern);
    if (match) {
      const value = Number(match[1]);
      if (Number.isInteger(value) && value >= 1 && value <= 100) {
        return value;
      }
    }
  }
  return null;
}

/**
 * Strips leading question numbering and trailing marks markers cleanly for display.
 */
export function cleanQuestionDisplayText(rawText: string): string {
  let cleaned = rawText.replace(/\s+/g, " ").trim();
  cleaned = cleaned.replace(QUESTION_PREFIX_REGEX, "").trim();
  for (const pattern of TRAILING_MARKS_PATTERNS) {
    cleaned = cleaned.replace(pattern, "").trim();
  }
  return cleaned;
}

/**
 * Normalizes a question string by lowercasing and stripping numbers and punctuation
 * (matching Stage 10 exact-duplicate hashing specification).
 */
export function normalizePyqQuestion(rawText: string): string {
  let text = rawText.toLowerCase();
  // Remove leading question label & trailing marks units before stripping punctuation/numbers.
  text = text.replace(QUESTION_PREFIX_REGEX, "");
  for (const pattern of TRAILING_MARKS_PATTERNS) {
    text = text.replace(pattern, "");
  }
  return text
    .replace(/[^a-z\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function computeQuestionHash(normalizedText: string): string {
  return createHash("sha256").update(normalizedText, "utf8").digest("hex");
}

function isLikelyHeaderOrFooter(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return true;
  if (BOILERPLATE_LINE_REGEX.test(trimmed)) return true;
  if (/^(?:b\.?tech|m\.?tech|b\.?sc|semester|mid|end\s*term|university|examination)/i.test(trimmed) && trimmed.length < 90) {
    return true;
  }
  return false;
}

/**
 * Splits extracted exam paper text into individual questions using structural
 * numbering/part heuristics first before deciding if LLM fallback is needed.
 */
export function splitPyqQuestionsHeuristic(
  rawText: string
): ExtractedPyqQuestion[] {
  const lines = rawText
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.replace(/[ \t]+/g, " ").trim());

  const blocks: string[] = [];
  let current = "";

  const flushCurrent = () => {
    const trimmed = current.trim();
    if (trimmed.length >= 15 && (trimmed.match(/[a-z]/gi) ?? []).length >= 8) {
      blocks.push(trimmed);
    }
    current = "";
  };

  for (const line of lines) {
    if (isLikelyHeaderOrFooter(line)) {
      if (!line && current) {
        flushCurrent();
      }
      continue;
    }

    const startsNewQuestion =
      QUESTION_PREFIX_REGEX.test(line) || SUBPART_PREFIX_REGEX.test(line);

    if (startsNewQuestion) {
      flushCurrent();
      current = line;
    } else if (current) {
      current = `${current} ${line}`;
    } else {
      current = line;
    }
  }
  flushCurrent();

  // Deduplicate identical cleaned questions within the single paper draft only if exact text repeats cleanly.
  return blocks
    .map((block) => {
      const marks = extractQuestionMarks(block);
      const cleaned = cleanQuestionDisplayText(block);
      return {
        text: cleaned,
        marks,
      };
    })
    .filter((q) => normalizePyqQuestion(q.text).length >= 8);
}

/**
 * Computes PostgreSQL pg_trgm-compatible 3-character trigram Jaccard similarity (`0..1`).
 */
export function trigramSimilarity(textA: string, textB: string): number {
  const normA = normalizePyqQuestion(textA);
  const normB = normalizePyqQuestion(textB);
  if (!normA && !normB) return 1;
  if (!normA || !normB) return 0;

  const buildTrigrams = (s: string): Set<string> => {
    const padded = `  ${s} `;
    const set = new Set<string>();
    for (let i = 0; i <= padded.length - 3; i += 1) {
      set.add(padded.slice(i, i + 3));
    }
    return set;
  };

  const setA = buildTrigrams(normA);
  const setB = buildTrigrams(normB);
  let intersection = 0;
  for (const gram of setA) {
    if (setB.has(gram)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : Number((intersection / union).toFixed(4));
}

export function findSimilarPairsInMemory(
  questions: Array<{ id: string; text: string; normalizedHash: string }>,
  threshold: number
): SimilarPyqPair[] {
  const clamped = Math.max(0.1, Math.min(0.99, threshold));
  const pairs: SimilarPyqPair[] = [];

  for (let i = 0; i < questions.length; i += 1) {
    for (let j = i + 1; j < questions.length; j += 1) {
      if (questions[i].normalizedHash === questions[j].normalizedHash) {
        continue;
      }
      const sim = trigramSimilarity(questions[i].text, questions[j].text);
      if (sim >= clamped) {
        const [first, second] =
          questions[i].id < questions[j].id
            ? [questions[i].id, questions[j].id]
            : [questions[j].id, questions[i].id];
        pairs.push({ q1Id: first, q2Id: second, similarity: sim });
      }
    }
  }

  return pairs.sort((a, b) => b.similarity - a.similarity);
}

/**
 * Groups questions that repeat exactly (matching SHA-256 `normalizedHash`) or cleanly
 * cluster via `pg_trgm` similarity pairs above `similarityThreshold`.
 */
export function groupDuplicateAndSimilarQuestions(params: {
  questions: StoredPyqQuestionRecord[];
  similarityPairs: SimilarPyqPair[];
  similarityThreshold: number;
  topicNameById: ReadonlyMap<string, string>;
}): RepeatedPyqGroup[] {
  const { questions, similarityPairs, similarityThreshold, topicNameById } =
    params;

  if (questions.length < 2) return [];

  const questionById = new Map(questions.map((q) => [q.id, q]));
  const parent = new Map<string, string>();
  for (const q of questions) {
    parent.set(q.id, q.id);
  }

  const find = (id: string): string => {
    let curr = parent.get(id) ?? id;
    while ((parent.get(curr) ?? curr) !== curr) {
      curr = parent.get(curr) ?? curr;
    }
    let walker = id;
    while (walker !== curr) {
      const next = parent.get(walker) ?? walker;
      parent.set(walker, curr);
      walker = next;
    }
    return curr;
  };

  const union = (a: string, b: string) => {
    const rootA = find(a);
    const rootB = find(b);
    if (rootA !== rootB) {
      parent.set(rootB, rootA);
    }
  };

  // 1. Union exact normalized_hash matches
  const firstByHash = new Map<string, string>();
  for (const q of questions) {
    const first = firstByHash.get(q.normalizedHash);
    if (first) {
      union(first, q.id);
    } else {
      firstByHash.set(q.normalizedHash, q.id);
    }
  }

  // 2. Union near-duplicates reported by pg_trgm above threshold
  const maxSimByRootPair = new Map<string, number>();
  for (const pair of similarityPairs) {
    if (pair.similarity < similarityThreshold) continue;
    if (!questionById.has(pair.q1Id) || !questionById.has(pair.q2Id)) continue;
    union(pair.q1Id, pair.q2Id);
    const key = [pair.q1Id, pair.q2Id].sort().join(":");
    maxSimByRootPair.set(
      key,
      Math.max(maxSimByRootPair.get(key) ?? 0, pair.similarity)
    );
  }

  const groupsByRoot = new Map<string, StoredPyqQuestionRecord[]>();
  for (const q of questions) {
    const root = find(q.id);
    const bucket = groupsByRoot.get(root) ?? [];
    bucket.push(q);
    groupsByRoot.set(root, bucket);
  }

  const repeated: RepeatedPyqGroup[] = [];

  for (const [root, members] of groupsByRoot.entries()) {
    if (members.length < 2) continue;

    const distinctHashes = new Set(members.map((m) => m.normalizedHash));
    const matchType: RepeatedPyqGroup["matchType"] =
      distinctHashes.size === 1 ? "exact" : "near_duplicate";

    let maxSimilarity = matchType === "exact" ? 1 : similarityThreshold;
    if (matchType === "near_duplicate") {
      let bestPairSim = 0;
      for (const pair of similarityPairs) {
        if (find(pair.q1Id) === root && pair.similarity > bestPairSim) {
          bestPairSim = pair.similarity;
        }
      }
      maxSimilarity = bestPairSim > 0 ? bestPairSim : similarityThreshold;
    }

    const years = Array.from(
      new Set(
        members
          .map((m) => m.year)
          .filter((y): y is number => y !== null)
      )
    ).sort((a, b) => b - a);

    const marksList = members
      .map((m) => m.marks)
      .filter((m): m is number => m !== null);

    const paperIds = new Set(members.map((m) => m.paperId));

    const firstClassified = members.find((m) => m.topicId !== null);
    const topicId = firstClassified?.topicId ?? null;

    repeated.push({
      groupId: root,
      matchType,
      canonicalText: members[0].text,
      occurrenceCount: members.length,
      distinctPaperCount: paperIds.size,
      maxSimilarity: Number(maxSimilarity.toFixed(2)),
      years,
      marksList,
      topicId,
      topicName: topicId ? (topicNameById.get(topicId) ?? null) : null,
      members: members.map((m) => ({
        id: m.id,
        paperId: m.paperId,
        year: m.year,
        text: m.text,
        marks: m.marks,
      })),
    });
  }

  return repeated.sort((a, b) => {
    if (b.occurrenceCount !== a.occurrenceCount) {
      return b.occurrenceCount - a.occurrenceCount;
    }
    return b.maxSimilarity - a.maxSimilarity;
  });
}

/**
 * Maps PYQ appearance share/count to an updated topic importance (1-5):
 * - share >= 25% or count >= 4 questions -> 5
 * - share >= 15% or count >= 2 questions -> 4
 * - count === 1 -> at least 3
 * Existing manual high ratings are preserved via `Math.max(currentImportance, pyqTarget)`.
 */
export function computeImportanceFromFrequency(params: {
  currentImportance: number;
  questionCount: number;
  totalClassifiedQuestions: number;
}): number {
  const { currentImportance, questionCount, totalClassifiedQuestions } = params;
  if (questionCount <= 0 || totalClassifiedQuestions <= 0) {
    return Math.max(1, Math.min(5, currentImportance));
  }

  const share = questionCount / totalClassifiedQuestions;
  let frequencyScore = 3;
  if (questionCount >= 4 || share >= 0.25) {
    frequencyScore = 5;
  } else if (questionCount >= 2 || share >= 0.15) {
    frequencyScore = 4;
  }

  return Math.max(
    1,
    Math.min(5, Math.max(currentImportance, frequencyScore))
  );
}

/**
 * Computes topic frequency insights, importance score projections, priority boosts,
 * and marks distribution across topics and exam years.
 */
export function analyzePyqInsights(params: {
  topics: Array<{
    id: string;
    name: string;
    difficulty: number;
    importance: number;
    confidence: number;
  }>;
  questions: StoredPyqQuestionRecord[];
  repeatedGroups: RepeatedPyqGroup[];
  subjectExamDate: string | null;
  todayDate: string;
}): {
  topicFrequencies: TopicFrequencyInsight[];
  marksDistribution: MarksDistributionSummary;
} {
  const { topics, questions, repeatedGroups, subjectExamDate, todayDate } =
    params;

  const daysUntilExam = subjectExamDate
    ? Math.max(1, diffDaysIso(todayDate, subjectExamDate))
    : 14;

  const topicMap = new Map(topics.map((t) => [t.id, t]));
  const topicNameById = new Map(topics.map((t) => [t.id, t.name]));

  const classifiedCount = questions.filter((q) => q.topicId !== null).length;

  const statsByTopic = new Map<
    string,
    { count: number; marks: number; years: Set<number>; repeats: number }
  >();

  let totalTaggedMarks = 0;
  let unspecifiedMarksCount = 0;
  let unclassifiedMarks = 0;
  let unclassifiedCount = 0;

  const yearBuckets = new Map<
    string,
    { year: number | null; label: string; totalMarks: number; questionCount: number }
  >();

  for (const q of questions) {
    const yearKey = q.year !== null ? String(q.year) : "unknown";
    const yearBucket = yearBuckets.get(yearKey) ?? {
      year: q.year,
      label: q.year !== null ? String(q.year) : "Year Unspecified",
      totalMarks: 0,
      questionCount: 0,
    };
    yearBucket.questionCount += 1;
    if (q.marks !== null) {
      totalTaggedMarks += q.marks;
      yearBucket.totalMarks += q.marks;
    } else {
      unspecifiedMarksCount += 1;
    }
    yearBuckets.set(yearKey, yearBucket);

    if (q.topicId && topicMap.has(q.topicId)) {
      const st = statsByTopic.get(q.topicId) ?? {
        count: 0,
        marks: 0,
        years: new Set<number>(),
        repeats: 0,
      };
      st.count += 1;
      st.marks += q.marks ?? 0;
      if (q.year !== null) st.years.add(q.year);
      statsByTopic.set(q.topicId, st);
    } else {
      unclassifiedCount += 1;
      unclassifiedMarks += q.marks ?? 0;
    }
  }

  for (const group of repeatedGroups) {
    if (group.topicId && statsByTopic.has(group.topicId)) {
      const st = statsByTopic.get(group.topicId)!;
      st.repeats += 1;
    }
  }

  const topicFrequencies: TopicFrequencyInsight[] = topics
    .map((topic) => {
      const st = statsByTopic.get(topic.id);
      const count = st?.count ?? 0;
      const sharePercent =
        classifiedCount > 0 ? Math.round((count / classifiedCount) * 100) : 0;

      const suggestedImportance = computeImportanceFromFrequency({
        currentImportance: topic.importance,
        questionCount: count,
        totalClassifiedQuestions: classifiedCount,
      });

      const currentPriorityScore = computeTopicPriorityScore({
        importance: topic.importance,
        difficulty: topic.difficulty,
        confidence: topic.confidence,
        daysUntilExam,
      });

      const projectedPriorityScore = computeTopicPriorityScore({
        importance: suggestedImportance,
        difficulty: topic.difficulty,
        confidence: topic.confidence,
        daysUntilExam,
      });

      return {
        topicId: topic.id,
        topicName: topic.name,
        questionCount: count,
        exactRepeatCount: st?.repeats ?? 0,
        totalMarks: st?.marks ?? 0,
        sharePercent,
        yearsAppeared: Array.from(st?.years ?? []).sort((a, b) => b - a),
        currentImportance: topic.importance,
        suggestedImportance,
        currentPriorityScore,
        projectedPriorityScore,
      };
    })
    .sort((a, b) => {
      if (b.questionCount !== a.questionCount) {
        return b.questionCount - a.questionCount;
      }
      return b.totalMarks - a.totalMarks;
    });

  const marksByTopic = Array.from(statsByTopic.entries())
    .map(([topicId, st]) => ({
      topicId: topicId as string | null,
      topicName: topicNameById.get(topicId) ?? "Topic",
      marks: st.marks,
      questionCount: st.count,
    }))
    .sort((a, b) => {
      if (b.marks !== a.marks) return b.marks - a.marks;
      return b.questionCount - a.questionCount;
    });

  if (unclassifiedCount > 0) {
    marksByTopic.push({
      topicId: null,
      topicName: "Unclassified Questions",
      marks: unclassifiedMarks,
      questionCount: unclassifiedCount,
    });
  }

  const byYear = Array.from(yearBuckets.values()).sort(
    (a, b) => (b.year ?? 0) - (a.year ?? 0)
  );

  return {
    topicFrequencies,
    marksDistribution: {
      totalTaggedMarks,
      unspecifiedMarksCount,
      byTopic: marksByTopic,
      byYear,
    },
  };
}
