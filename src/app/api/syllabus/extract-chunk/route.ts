import { NextResponse } from "next/server";
import { z } from "zod";
import { parseJsonBody, requireApiUser } from "@/lib/db/api-auth";
import { callLLM, LlmExhaustedError } from "@/lib/llm";
import { checkAndPrepareUserLlmDeps } from "@/lib/llm/rate-limit";
import {
  nonEmptySyllabusExtractionSchema,
  parseSyllabusStructure,
  syllabusExtractionSchema,
} from "@/lib/parsers";

const extractChunkRequestSchema = z.object({
  subjectName: z.string().trim().min(1).max(120),
  chunkText: z.string().trim().min(1).max(12000),
  chunkIndex: z.number().int().min(0).max(100),
  totalChunks: z.number().int().min(1).max(100),
  mode: z.enum(["chunk", "missed"]).default("chunk"),
  missingPhrases: z.array(z.string().trim().min(1).max(200)).max(120).optional(),
});

const EXTRACTION_MAX_TOKENS = 6144;

function buildPrimarySystemPrompt(): string {
  return [
    "You are an exhaustive, precision academic syllabus parser for exam preparation.",
    "Extract EVERY SINGLE topic and subtopic present in the syllabus chunk.",
    "Return strict JSON matching exactly: { units: [{ name: string, topics: [{ name: string, subtopics: string[], difficulty: number (1-5 integer), importance: number (1-5 integer), estimated_minutes: number (5-600 integer, realistic study block e.g. 20-60) }] }] }.",
    "CRITICAL RULES:",
    "1. NEVER summarize, generalize, merge, or skip items.",
    "2. Split EVERY bullet-, comma-, semicolon-, colon-, and dash-separated item into its own top-level entry in `topics` so no individual syllabus term is hidden only in `subtopics` or dropped when saved.",
    "3. Preserve original syllabus wording and preserve exact Unit/Module/Chapter names (e.g. 'Module I: Introduction', 'Unit 2: Word Level Analysis').",
    "4. If a `[Context overlap ONLY ...]` ... `[/End overlap]` block appears at the top of the chunk, use it strictly for continuity and DO NOT extract topics from inside that overlap block; extract all items from the primary unit(s) below it.",
    "5. Account for EVERY term listed in the pre-parsed structural checklist.",
  ].join(" ");
}

function buildMissedRecoverySystemPrompt(): string {
  return [
    "You are a syllabus completeness auditor.",
    "These specific syllabus phrases/lines were MISSED during the initial extraction pass.",
    "Extract EVERY SINGLE missed phrase into concrete, granular topic entries grouped under its matching unit name.",
    "Return strict JSON matching exactly: { units: [{ name: string, topics: [{ name: string, subtopics: string[], difficulty: number (1-5 integer), importance: number (1-5 integer), estimated_minutes: number (5-600 integer) }] }] }.",
    "Keep the exact wording from the missed syllabus items and NEVER skip or summarize any missed phrase.",
  ].join(" ");
}

export async function POST(request: Request) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const parsed = await parseJsonBody(request, extractChunkRequestSchema);
  if (parsed.errorResponse) return parsed.errorResponse;

  const quota = await checkAndPrepareUserLlmDeps(auth.supabase, auth.user.id);
  if (quota.errorResponse) return quota.errorResponse;

  const { subjectName, chunkText, chunkIndex, totalChunks, mode, missingPhrases } =
    parsed.data;

  const primaryChunkText = chunkText
    .replace(/\[Context overlap[\s\S]*?\[\/End overlap\]\s*/gi, "")
    .trim();
  const structure = parseSyllabusStructure(primaryChunkText || chunkText);
  const hasCandidateTopics =
    mode === "missed"
      ? (missingPhrases?.length ?? 0) > 0 || structure.candidatePhrases.length > 0
      : structure.candidatePhrases.length > 0;

  const validationSchema = hasCandidateTopics
    ? nonEmptySyllabusExtractionSchema
    : syllabusExtractionSchema;

  const checklistSummary =
    structure.candidatePhrases.length > 0
      ? `\n\nCode-parsed syllabus checklist (${structure.candidatePhrases.length} terms to account for):\n` +
        structure.candidatePhrases
          .map((item) => `- [${item.unitName}] ${item.phrase}`)
          .join("\n")
      : "";

  const userPrompt =
    mode === "missed"
      ? [
          `Subject: ${subjectName}`,
          `Recovery Pass: These parts were missed in the earlier pass; extract topics for every one of them.`,
          missingPhrases && missingPhrases.length > 0
            ? `Explicitly missed phrases (${missingPhrases.length}):\n${missingPhrases.map((p) => `- ${p}`).join("\n")}`
            : "",
          `\nMissed syllabus context:\n${chunkText}`,
        ]
          .filter(Boolean)
          .join("\n\n")
      : `Subject: ${subjectName}\nChunk ${chunkIndex + 1} of ${totalChunks}:\n\n${chunkText}${checklistSummary}`;

  try {
    const extracted = await callLLM(
      {
        task:
          mode === "missed"
            ? "syllabus_extract_missed_v2"
            : "syllabus_extract_chunk_v2",
        system:
          mode === "missed"
            ? buildMissedRecoverySystemPrompt()
            : buildPrimarySystemPrompt(),
        user: userPrompt,
        schema: validationSchema,
        maxTokens: EXTRACTION_MAX_TOKENS,
      },
      quota.llmDeps
    );

    const extractedTopicsCount = extracted.units.reduce(
      (sum, u) => sum + u.topics.length,
      0
    );

    console.info(
      `[syllabus:extract-chunk] mode=${mode} chunk=${chunkIndex + 1}/${totalChunks} chars=${chunkText.length} units=${extracted.units.length} topics=${extractedTopicsCount}`
    );

    if (hasCandidateTopics && extractedTopicsCount === 0) {
      return NextResponse.json(
        {
          error: `Chunk ${chunkIndex + 1} returned 0 topics despite containing syllabus terms. Retry chunk extraction.`,
        },
        { status: 422 }
      );
    }

    return NextResponse.json({
      chunkIndex,
      mode,
      units: extracted.units,
      extractedTopicsCount,
    });
  } catch (error) {
    if (error instanceof LlmExhaustedError) {
      const rateLimited = error.failures.some((f) => f.includes("429"));
      return NextResponse.json(
        {
          error: rateLimited
            ? "AI providers are temporarily rate-limited (429). Please retry in a few seconds."
            : "All configured AI providers failed to extract this chunk. Please retry.",
          failures: error.failures,
        },
        { status: rateLimited ? 429 : 502 }
      );
    }

    const message =
      error instanceof Error ? error.message : "Chunk extraction failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
