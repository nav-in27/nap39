import { NextResponse } from "next/server";
import { z } from "zod";
import { parseJsonBody, requireApiUser } from "@/lib/db/api-auth";
import { callLLM, LlmExhaustedError } from "@/lib/llm";
import { checkAndPrepareUserLlmDeps } from "@/lib/llm/rate-limit";
import { syllabusExtractionSchema } from "@/lib/parsers";

const extractChunkRequestSchema = z.object({
  subjectName: z.string().trim().min(1).max(120),
  chunkText: z.string().trim().min(1).max(8000),
  chunkIndex: z.number().int().min(0).max(100),
  totalChunks: z.number().int().min(1).max(100),
});

export async function POST(request: Request) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const parsed = await parseJsonBody(request, extractChunkRequestSchema);
  if (parsed.errorResponse) return parsed.errorResponse;

  const quota = await checkAndPrepareUserLlmDeps(auth.supabase, auth.user.id);
  if (quota.errorResponse) return quota.errorResponse;

  const { subjectName, chunkText, chunkIndex, totalChunks } = parsed.data;

  try {
    const extracted = await callLLM(
      {
        task: "syllabus_extract_chunk",
        system: [
          "You are an academic curriculum parser for college exam preparation.",
          "Extract structured study units and topics from the syllabus chunk.",
          "Return JSON matching exactly: { units: [{ name: string, topics: [{ name: string, subtopics: string[], difficulty: number (1-5 integer), importance: number (1-5 integer), estimated_minutes: number (5-600 integer, realistic study block e.g. 25-90) }] }] }.",
          "Keep unit and topic names concise, accurate, and faithful to the syllabus text.",
          "If no explicit unit heading appears in this chunk, group topics under a clear descriptive unit name.",
        ].join(" "),
        user: `Subject: ${subjectName}\nChunk ${chunkIndex + 1} of ${totalChunks}:\n\n${chunkText}`,
        schema: syllabusExtractionSchema,
        maxTokens: 2048,
      },
      quota.llmDeps
    );

    return NextResponse.json({
      chunkIndex,
      units: extracted.units,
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
