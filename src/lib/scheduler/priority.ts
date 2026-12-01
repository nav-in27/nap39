/**
 * Computes the deterministic priority score for a study topic on a reference date.
 *
 * Formula:
 *   baseScore    = importance * difficulty * (1 - confidence / 5)
 *   urgencyBoost = 1 + 1.5 / Math.max(1, daysUntilExam)
 *   priority     = baseScore * urgencyBoost
 *
 * Rationale:
 * - `importance` (1-5) and `difficulty` (1-5) weigh exam payoff and cognitive load.
 * - `(1 - confidence / 5)` scales from 1.0 (unfamiliar, confidence=0) down to 0.0 (mastered, confidence=5).
 * - `urgencyBoost` scales smoothly from ~1.05 when an exam is 30 days away up to 2.5 when an exam
 *   is due within 0-1 day, ensuring imminent exams take precedence when multiple exams fall close together.
 */
export function computeTopicPriorityScore(params: {
  importance: number;
  difficulty: number;
  confidence: number;
  daysUntilExam: number;
}): number {
  const clampedImportance = Math.max(1, Math.min(5, params.importance));
  const clampedDifficulty = Math.max(1, Math.min(5, params.difficulty));
  const clampedConfidence = Math.max(0, Math.min(5, params.confidence));

  const baseScore =
    clampedImportance * clampedDifficulty * (1 - clampedConfidence / 5);
  const urgencyBoost = 1 + 1.5 / Math.max(1, params.daysUntilExam);

  return Number((baseScore * urgencyBoost).toFixed(4));
}
