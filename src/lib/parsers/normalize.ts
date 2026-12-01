import { createHash } from "node:crypto";

/**
 * Normalizes extracted syllabus text by removing null bytes, unifying line endings,
 * collapsing horizontal whitespace, and trimming blank boundary lines.
 */
export function normalizeSyllabusText(raw: string): string {
  return raw
    .replace(/\u0000/g, "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Computes a deterministic SHA-256 hex digest of normalized syllabus text.
 */
export function computeSyllabusHash(normalizedText: string): string {
  return createHash("sha256").update(normalizedText, "utf8").digest("hex");
}
