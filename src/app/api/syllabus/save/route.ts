import { NextResponse } from "next/server";
import { z } from "zod";
import { parseJsonBody, requireApiUser } from "@/lib/db/api-auth";
import { invalidateUserDataTags, subjectTag } from "@/lib/db/cache-tags";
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

  const [{ data: subject }, { count: existingUnitsCount }] = await Promise.all([
    auth.supabase
      .from("subjects")
      .select("id")
      .eq("id", subjectId)
      .eq("user_id", auth.user.id)
      .maybeSingle(),
    auth.supabase
      .from("units")
      .select("id", { count: "exact", head: true })
      .eq("subject_id", subjectId),
  ]);

  if (!subject) {
    return NextResponse.json({ error: "Subject not found." }, { status: 404 });
  }

  const baseOrderIndex = existingUnitsCount ?? 0;
  const unitRowsToInsert = nonEmptyUnits.map((unitInput, idx) => ({
    subject_id: subjectId,
    name: unitInput.name,
    order_index: baseOrderIndex + idx,
  }));

  const { data: createdUnits, error: unitInsertError } = await auth.supabase
    .from("units")
    .insert(unitRowsToInsert)
    .select("id, order_index");

  if (
    unitInsertError ||
    !createdUnits ||
    createdUnits.length !== nonEmptyUnits.length
  ) {
    return NextResponse.json(
      {
        error: unitInsertError?.message ?? "Failed saving extracted units.",
      },
      { status: 400 }
    );
  }

  const unitIdByOrder = new Map<number, string>(
    createdUnits.map((u) => [u.order_index, u.id])
  );

  const topicRows = nonEmptyUnits.flatMap((unitInput, idx) => {
    const unitId =
      unitIdByOrder.get(baseOrderIndex + idx) ?? createdUnits[idx]?.id ?? null;
    return unitInput.topics.map((topic) => ({
      user_id: auth.user.id,
      subject_id: subjectId,
      unit_id: unitId,
      name: topic.name,
      difficulty: topic.difficulty,
      importance: topic.importance,
      confidence: 0,
      status: "pending" as const,
      estimated_minutes: topic.estimated_minutes,
    }));
  });

  const { error: topicsError } = await auth.supabase
    .from("topics")
    .insert(topicRows);

  if (topicsError) {
    return NextResponse.json({ error: topicsError.message }, { status: 400 });
  }

  if (syllabusHash) {
    const cacheStore = createSupabaseLlmCache(process.env);
    await Promise.all([
      auth.supabase
        .from("subjects")
        .update({ syllabus_hash: syllabusHash, status: "ready" })
        .eq("id", subjectId)
        .eq("user_id", auth.user.id),
      cacheStore.set(
        `syllabus_extract_v2:${syllabusHash}`,
        { units: nonEmptyUnits } as unknown as Json
      ),
    ]);
  }

  invalidateUserDataTags(
    auth.user.id,
    ["subjects", "topics", "dashboard", "schedule", "rewards", "history", "pyq"],
    [subjectTag(subjectId)]
  );

  return NextResponse.json({
    ok: true,
    subjectId,
    unitsSaved: createdUnits.length,
    topicsSaved: topicRows.length,
  });
}
