import { createHash } from "node:crypto";

/**
 * Computes deterministic SHA-256 cache key from task + system + user prompts.
 */
export function computePromptHash(
  task: string,
  system: string,
  user: string
): string {
  return createHash("sha256")
    .update(task + system + user)
    .digest("hex");
}

/**
 * Strips markdown code fences (```json ... ``` or ``` ... ```) from LLM text output.
 */
export function stripMarkdownFences(raw: string): string {
  const trimmed = raw.trim();
  const fullFenceMatch = trimmed.match(
    /^```(?:json|JSON)?\s*\n?([\s\S]*?)\n?\s*```$/
  );
  if (fullFenceMatch) {
    return fullFenceMatch[1].trim();
  }

  const innerFenceMatch = trimmed.match(
    /```(?:json|JSON)?\s*\n?([\s\S]*?)\n?\s*```/
  );
  if (innerFenceMatch) {
    return innerFenceMatch[1].trim();
  }

  return trimmed;
}

/**
 * Extracts and parses a JSON object or array from model output after stripping fences.
 */
export function parseJsonPayload(raw: string): unknown {
  const cleaned = stripMarkdownFences(raw);
  try {
    return JSON.parse(cleaned);
  } catch (firstError) {
    const firstObj = cleaned.indexOf("{");
    const lastObj = cleaned.lastIndexOf("}");
    const firstArr = cleaned.indexOf("[");
    const lastArr = cleaned.lastIndexOf("]");

    const objCandidate =
      firstObj !== -1 && lastObj > firstObj
        ? cleaned.slice(firstObj, lastObj + 1)
        : null;
    const arrCandidate =
      firstArr !== -1 && lastArr > firstArr
        ? cleaned.slice(firstArr, lastArr + 1)
        : null;

    const candidate =
      objCandidate && arrCandidate
        ? firstObj < firstArr
          ? objCandidate
          : arrCandidate
        : objCandidate ?? arrCandidate;

    if (candidate && candidate !== cleaned) {
      return JSON.parse(candidate);
    }

    throw firstError;
  }
}
