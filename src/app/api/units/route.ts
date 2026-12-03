import { NextResponse } from "next/server";
import { parseJsonBody, requireApiUser } from "@/lib/db/api-auth";
import { invalidateUserDataTags, subjectTag } from "@/lib/db/cache-tags";
import { createUnitSchema } from "@/lib/db/schemas";
import { UNIT_COLUMNS } from "@/lib/db/subjects";

export async function POST(request: Request) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const parsed = await parseJsonBody(request, createUnitSchema);
  if (parsed.errorResponse) return parsed.errorResponse;

  const { data: subject } = await auth.supabase
    .from("subjects")
    .select("id")
    .eq("id", parsed.data.subjectId)
    .eq("user_id", auth.user.id)
    .maybeSingle();

  if (!subject) {
    return NextResponse.json({ error: "Subject not found." }, { status: 404 });
  }

  const { data: unit, error } = await auth.supabase
    .from("units")
    .insert({
      subject_id: parsed.data.subjectId,
      name: parsed.data.name,
      order_index: parsed.data.orderIndex ?? 0,
    })
    .select(UNIT_COLUMNS)
    .single();

  if (error || !unit) {
    return NextResponse.json(
      { error: error?.message ?? "Failed to create unit." },
      { status: 400 }
    );
  }

  invalidateUserDataTags(
    auth.user.id,
    ["subjects", "dashboard", "schedule"],
    [subjectTag(parsed.data.subjectId)]
  );

  return NextResponse.json({ unit }, { status: 201 });
}
