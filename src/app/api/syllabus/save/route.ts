import { NextResponse } from "next/server";
import { z } from "zod";
import { parseJsonBody, requireApiUser } from "@/lib/db/api-auth";
import type { Json } from "@/lib/db/types";
import { createSupabaseLlmCache } from "@/lib/llm/cache";
import { extractedUnitSchema } from "@/lib/parsers";

const saveSyllabusSchema = z.object({
  subjectId: z.uuid("Invalid subject ID."),
  syllabusHash: z
    .string()
    .regex(/^[a-f0-9]{64}$/, "Invalid syllabus hash.")
    .optional(),
  units: z
    .array(extractedUnitSchema)
    .min(1, "Keep at least one unit before saving."),
});

export async function POST(request: Request) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const parsed = await parseJsonBody(request, saveSyllabusSchema);
  if (parsed.errorResponse) return parsed.errorResponse;

  const { subjectId, syllabusHash, units } = parsed.data;
  const nonEmptyUnits = units.filter((u) => u.topics.length > 0);
  if (nonEmptyUnits.length === 0) {
    return NextResponse.json(
      { error: "Add at least one topic before saving." },
      { status: 400 }
    );
  }

  const { data: subject } = await auth.supabase
    .from("subjects")
    .select("id")
    .eq("id", subjectId)
    .eq("user_id", auth.user.id)
    .maybeSingle();

  if (!subject) {
    return NextResponse.json({ error: "Subject not found." }, { status: 404 });
  }

  const { count: existingUnitsCount } = await auth.supabase
    .from("units")
    .select("id", { count: "exact", head: true })
    .eq("subject_id", subjectId);

  const baseOrderIndex = existingUnitsCount ?? 0;
  let unitsSaved = 0;
  let topicsSaved = 0;

  for (let i = 0; i < nonEmptyUnits.length; i++) {
    const unitInput = nonEmptyUnits[i];
    const { data: createdUnit, error: unitError } = await auth.supabase
      .from("units")
      .insert({
        subject_id: subjectId,
        name: unitInput.name,
        order_index: baseOrderIndex + i,
      })
      .select("id")
      .single();

    if (unitError || !createdUnit) {
      return NextResponse.json(
        {
          error:
            unitError?.message ?? `Failed saving unit "${unitInput.name}".`,
        },
        { status: 400 }
      );
    }

    unitsSaved += 1;

    const topicRows = unitInput.topics.map((topic) => ({
      user_id: auth.user.id,
      subject_id: subjectId,
      unit_id: createdUnit.id,
      name: topic.name,
      difficulty: topic.difficulty,
      importance: topic.importance,
      confidence: 0,
      status: "pending" as const,
      estimated_minutes: topic.estimated_minutes,
    }));

    const { error: topicsError } = await auth.supabase
      .from("topics")
      .insert(topicRows);

    if (topicsError) {
      return NextResponse.json(
        { error: topicsError.message },
        { status: 400 }
      );
    }

    topicsSaved += topicRows.length;
  }

  if (syllabusHash) {
    await auth.supabase
      .from("subjects")
      .update({ syllabus_hash: syllabusHash, status: "ready" })
      .eq("id", subjectId)
      .eq("user_id", auth.user.id);

    const cacheStore = createSupabaseLlmCache(process.env);
    await cacheStore.set(
      `syllabus_extract_v2:${syllabusHash}`,
      { units: nonEmptyUnits } as unknown as Json
    );
  }

  return NextResponse.json({
    ok: true,
    subjectId,
    unitsSaved,
    topicsSaved,
  });
}
