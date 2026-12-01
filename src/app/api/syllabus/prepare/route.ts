import { NextResponse } from "next/server";
import { z } from "zod";
import { parseJsonBody, requireApiUser } from "@/lib/db/api-auth";
import { createSupabaseLlmCache } from "@/lib/llm/cache";
import {
  computeSyllabusHash,
  extractTextFromBuffer,
  MAX_SYLLABUS_FILE_BYTES,
  splitSyllabusIntoChunks,
  SyllabusExtractionError,
  syllabusExtractionSchema,
  type SyllabusExtraction,
} from "@/lib/parsers";

const prepareSyllabusSchema = z.object({
  subjectId: z.uuid("Invalid subject ID."),
  storagePath: z.string().trim().min(1, "Storage path is required.").max(500),
  fileName: z.string().trim().min(1, "File name is required.").max(255),
  mimeType: z.string().trim().max(200).optional(),
  fileSize: z
    .number()
    .int()
    .positive("File cannot be empty.")
    .max(MAX_SYLLABUS_FILE_BYTES, "File exceeds the 10 MB limit."),
});

async function findUserSubjectExtractionByHash(args: {
  supabase: NonNullable<Awaited<ReturnType<typeof requireApiUser>>["supabase"]>;
  userId: string;
  syllabusHash: string;
}): Promise<SyllabusExtraction | null> {
  const { data: matchedSubject } = await args.supabase
    .from("subjects")
    .select("id")
    .eq("user_id", args.userId)
    .eq("syllabus_hash", args.syllabusHash)
    .limit(1)
    .maybeSingle();

  if (!matchedSubject) {
    return null;
  }

  const [{ data: units }, { data: topics }] = await Promise.all([
    args.supabase
      .from("units")
      .select("id, name, order_index")
      .eq("subject_id", matchedSubject.id)
      .order("order_index", { ascending: true }),
    args.supabase
      .from("topics")
      .select("unit_id, name, difficulty, importance, estimated_minutes")
      .eq("subject_id", matchedSubject.id)
      .eq("user_id", args.userId)
      .order("created_at", { ascending: true }),
  ]);

  if (!topics || topics.length === 0) {
    return null;
  }

  const unitBuckets = new Map<
    string,
    {
      name: string;
      topics: SyllabusExtraction["units"][number]["topics"];
    }
  >();

  for (const unit of units ?? []) {
    unitBuckets.set(unit.id, { name: unit.name, topics: [] });
  }

  const generalTopics: SyllabusExtraction["units"][number]["topics"] = [];

  for (const topic of topics) {
    const mapped = {
      name: topic.name,
      subtopics: [] as string[],
      difficulty: topic.difficulty,
      importance: topic.importance,
      estimated_minutes: topic.estimated_minutes,
    };

    const bucket = topic.unit_id ? unitBuckets.get(topic.unit_id) : undefined;
    if (bucket) {
      bucket.topics.push(mapped);
    } else {
      generalTopics.push(mapped);
    }
  }

  const assembled = Array.from(unitBuckets.values()).filter(
    (u) => u.topics.length > 0
  );
  if (generalTopics.length > 0) {
    assembled.push({ name: "General Topics", topics: generalTopics });
  }

  return assembled.length > 0 ? { units: assembled } : null;
}

export async function POST(request: Request) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const parsed = await parseJsonBody(request, prepareSyllabusSchema);
  if (parsed.errorResponse) return parsed.errorResponse;

  const { subjectId, storagePath, fileName, mimeType } = parsed.data;

  if (!storagePath.startsWith(`${auth.user.id}/`) || storagePath.includes("..")) {
    return NextResponse.json(
      { error: "Invalid storage path outside user folder." },
      { status: 403 }
    );
  }

  const { data: subject } = await auth.supabase
    .from("subjects")
    .select("id, name")
    .eq("id", subjectId)
    .eq("user_id", auth.user.id)
    .maybeSingle();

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
          "Could not download uploaded file from storage.",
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

    const hash = computeSyllabusHash(text);

    // 1. Check user's already-extracted subjects with identical normalized syllabus hash
    const existingFromUser = await findUserSubjectExtractionByHash({
      supabase: auth.supabase,
      userId: auth.user.id,
      syllabusHash: hash,
    });

    if (existingFromUser) {
      return NextResponse.json({
        reused: true,
        reuseSource: "subject",
        hash,
        subjectName: subject.name,
        units: existingFromUser.units,
        chunks: [],
        chunkCount: 0,
        textLength: text.length,
      });
    }

    // 2. Check server-side llm_cache for identical normalized syllabus hash
    const cacheStore = createSupabaseLlmCache(process.env);
    const cachedRaw = await cacheStore.get(`syllabus_extract:${hash}`);
    if (cachedRaw) {
      const validatedCached = syllabusExtractionSchema.safeParse(cachedRaw);
      if (validatedCached.success && validatedCached.data.units.length > 0) {
        return NextResponse.json({
          reused: true,
          reuseSource: "cache",
          hash,
          subjectName: subject.name,
          units: validatedCached.data.units,
          chunks: [],
          chunkCount: 0,
          textLength: text.length,
        });
      }
    }

    // 3. Split into ~3000-char chunks along unit/heading boundaries
    const chunks = splitSyllabusIntoChunks(text, 3000);
    return NextResponse.json({
      reused: false,
      hash,
      subjectName: subject.name,
      units: [],
      chunks,
      chunkCount: chunks.length,
      textLength: text.length,
    });
  } catch (error) {
    if (error instanceof SyllabusExtractionError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.statusCode }
      );
    }

    const message =
      error instanceof Error
        ? error.message
        : "Failed to process syllabus file.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
