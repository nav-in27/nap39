export const DEFAULT_TOPIC_DEDUPE_THRESHOLD = 0.9;

export function normalizeComparisonKey(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function buildCharBigrams(value: string): string[] {
  const clean = normalizeComparisonKey(value).replace(/\s+/g, " ");
  if (clean.length < 2) return clean ? [clean] : [];
  const bigrams: string[] = [];
  for (let i = 0; i < clean.length - 1; i++) {
    bigrams.push(clean.slice(i, i + 2));
  }
  return bigrams;
}

/**
 * Computes Dice bigram similarity (0.0 to 1.0) on normalized topic names.
 * Near-identical names (e.g. "Self-Attention" vs "Self Attention") score > 0.9,
 * while distinct terms (e.g. "Grammar-based LM" vs "Statistical LM") stay well below 0.9.
 */
export function computeTopicSimilarity(a: string, b: string): number {
  const normA = normalizeComparisonKey(a);
  const normB = normalizeComparisonKey(b);
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;

  const bigramsA = buildCharBigrams(normA);
  const bigramsB = buildCharBigrams(normB);
  if (bigramsA.length === 0 || bigramsB.length === 0) return 0;

  const counts = new Map<string, number>();
  for (const bg of bigramsA) {
    counts.set(bg, (counts.get(bg) ?? 0) + 1);
  }

  let intersections = 0;
  for (const bg of bigramsB) {
    const count = counts.get(bg) ?? 0;
    if (count > 0) {
      intersections += 1;
      counts.set(bg, count - 1);
    }
  }

  return (2 * intersections) / (bigramsA.length + bigramsB.length);
}
