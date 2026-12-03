import { NextResponse } from "next/server";
import { z } from "zod";
import { parseJsonBody, requireApiUser } from "@/lib/db/api-auth";
import type { PyqQuestionInsert } from "@/lib/db/types";
import { splitPyqQuestionsWithLLM } from "@/lib/llm/pyq-classifier";
import { checkAndPrepareUserLlmDeps } from "@/lib/llm/rate-limit";
import { formatFriendlyLlmError } from "@/lib/llm/study-generators";
import {
  computeQuestionHash,
  extractTextFromBuffer,
  MAX_SYLLABUS_FILE_BYTES,
  normalizePyqQuestion,
  splitPyqQuestionsHeuristic,
  SyllabusExtractionError,
} from "@/lib/parsers";

const uploadPyqSchema = z.object({
  subjectId: z.uuid("Invalid subject ID."),
  storagePath: z.string().trim().min(1, "Storage path is required.").max(500),
  fileName: z.string().trim().min(1, "File name is required.").max(255),
  mimeType: z.string().trim().max(200).optional(),
  fileSize: z
    .number()
    .int()
    .positive("File cannot be empty.")
    .max(MAX_SYLLABUS_FILE_BYTES, "File exceeds the 10 MB limit."),
  year: z
    .number()
    .int()
    .min(1900, "Year must be between 1900 and 2100.")
    .max(2100, "Year must be between 1900 and 2100.")
    .nullable()
    .optional(),
});

export async function POST(request: Request) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const parsed = await parseJsonBody(request, uploadPyqSchema);
  if (parsed.errorResponse) return parsed.errorResponse;

  const { subjectId, storagePath, fileName, mimeType, year } = parsed.data;

  if (!storagePath.startsWith(`${auth.user.id}/`) || storagePath.includes("..")) {
    return NextResponse.json(
      { error: "Storage path must reside inside your own user folder." },
      { status: 403 }
    );
  }

  const { data: subject, error: subjectError } = await auth.supabase
    .from("subjects")
    .select("id, name")
    .eq("id", subjectId)
    .eq("user_id", auth.user.id)
    .maybeSingle();

  if (subjectError) {
    return NextResponse.json({ error: subjectError.message }, { status: 500 });
  }
  if (!subject) {
    return NextResponse.json({ error: "Subject not found." }, { status: 404 });
  }

  const { data: fileBlob, error: downloadError } = await auth.supabase.storage
    .from("uploads")
    .download(storagePath);

  if (downloadError || !fileBlob) {
    return NextResponse.json(
      {
        error:
          downloadError?.message ??
          "Could not download uploaded paper from storage.",
      },
      { status: 404 }
    );
  }

  try {
    const arrayBuffer = await fileBlob.arrayBuffer();
    const { text } = await extractTextFromBuffer({
      buffer: new Uint8Array(arrayBuffer),
      fileName,
      mimeType,
    });

    let extracted = splitPyqQuestionsHeuristic(text);
    let splitMethod: "heuristic" | "llm" = "heuristic";

    if (extracted.length < 2) {
      const quota = await checkAndPrepareUserLlmDeps(auth.supabase, auth.user.id);
      if (quota.errorResponse) return quota.errorResponse;

      splitMethod = "llm";
      try {
        extracted = await splitPyqQuestionsWithLLM(text, quota.llmDeps);
      } catch (llmError) {
        return NextResponse.json(
          {
            error: formatFriendlyLlmError(llmError),
            retryable: true,
          },
          { status: 503 }
        );
      }
    }

    if (extracted.length === 0) {
      return NextResponse.json(
        {
          error:
            "Could not find individual questions in this document. Ensure it contains text-based exam questions.",
        },
        { status: 422 }
      );
    }

    const { data: paper, error: paperError } = await auth.supabase
      .from("pyq_papers")
      .insert({
        user_id: auth.user.id,
        subject_id: subject.id,
        file_path: storagePath,
        year: year ?? null,
      })
      .select("id, user_id, subject_id, file_path, year, created_at")
      .single();

    if (paperError || !paper) {
      return NextResponse.json(
        { error: `Failed to save paper record: ${paperError?.message ?? "Unknown"}` },
        { status: 500 }
      );
    }

    const questionRows: PyqQuestionInsert[] = extracted.map((q) => {
      const norm = normalizePyqQuestion(q.text);
      return {
        paper_id: paper.id,
        subject_id: subject.id,
        text: q.text,
        normalized_hash: computeQuestionHash(norm || q.text.toLowerCase()),
        topic_id: null,
        marks: q.marks,
      };
    });

    const { data: savedQuestions, error: qInsertError } = await auth.supabase
      .from("pyq_questions")
      .insert(questionRows)
      .select("id, paper_id, subject_id, text, normalized_hash, topic_id, marks, created_at");

    if (qInsertError) {
      return NextResponse.json(
        { error: `Failed to store extracted questions: ${qInsertError.message}` },
        { status: 500 }
      );
    }

    const { invalidateUserDataTags, subjectTag } = await import("@/lib/db/cache-tags");
    invalidateUserDataTags(
      auth.user.id,
      ["pyq", "history", "llm-usage"],
      [subjectTag(subject.id)]
    );

    return NextResponse.json({
      ok: true,
      paper,
      splitMethod,
      questionsCount: (savedQuestions ?? []).length,
      questionIds: (savedQuestions ?? []).map((q) => q.id),
    });
  } catch (error) {
    if (error instanceof SyllabusExtractionError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.statusCode }
      );
    }

    const message =
      error instanceof Error ? error.message : "Failed to parse PYQ file.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
