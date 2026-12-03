import { NextResponse } from "next/server";
import { parseJsonBody, requireApiUser } from "@/lib/db/api-auth";
import { invalidateUserDataTags } from "@/lib/db/cache-tags";
import { getCachedSubjectsWithStats } from "@/lib/db/cached-reads";
import { ensureUserProfile } from "@/lib/db/profile";
import { createSubjectSchema } from "@/lib/db/schemas";
import { SUBJECT_COLUMNS } from "@/lib/db/subjects";

export async function GET() {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const subjects = await getCachedSubjectsWithStats(auth.supabase, auth.user.id);
    return NextResponse.json({ subjects });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to load subjects.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const parsed = await parseJsonBody(request, createSubjectSchema);
  if (parsed.errorResponse) return parsed.errorResponse;

  try {
    const [, insertRes] = await Promise.all([
      ensureUserProfile(auth.supabase, auth.user),
      auth.supabase
        .from("subjects")
        .insert({
          user_id: auth.user.id,
          name: parsed.data.name,
          exam_date: parsed.data.examDate,
        })
        .select(SUBJECT_COLUMNS)
        .single(),
    ]);
    const { data: subject, error } = insertRes;

    if (error || !subject) {
      return NextResponse.json(
        { error: error?.message ?? "Could not create subject." },
        { status: 400 }
      );
    }

    invalidateUserDataTags(auth.user.id, [
      "subjects",
      "dashboard",
      "schedule",
      "rewards",
      "history",
      "pyq",
    ]);

    return NextResponse.json({ subject }, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to create subject.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
