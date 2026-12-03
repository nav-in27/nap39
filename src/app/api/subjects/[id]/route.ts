import { NextResponse } from "next/server";
import { parseJsonBody, requireApiUser } from "@/lib/db/api-auth";
import { invalidateUserDataTags, subjectTag } from "@/lib/db/cache-tags";
import { getCachedSubjectDetail } from "@/lib/db/cached-reads";
import {
  formatZodError,
  updateSubjectSchema,
  uuidParamSchema,
} from "@/lib/db/schemas";
import { SUBJECT_COLUMNS } from "@/lib/db/subjects";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(_request: Request, context: RouteContext) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  const parsedId = uuidParamSchema.safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json(
      { error: formatZodError(parsedId.error) },
      { status: 400 }
    );
  }

  try {
    const detail = await getCachedSubjectDetail(
      auth.supabase,
      auth.user.id,
      parsedId.data
    );
    if (!detail) {
      return NextResponse.json({ error: "Subject not found." }, { status: 404 });
    }
    return NextResponse.json(detail);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to fetch subject.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  const parsedId = uuidParamSchema.safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json(
      { error: formatZodError(parsedId.error) },
      { status: 400 }
    );
  }

  const parsed = await parseJsonBody(request, updateSubjectSchema);
  if (parsed.errorResponse) return parsed.errorResponse;

  const updates: {
    name?: string;
    exam_date?: string | null;
    status?: string;
  } = {};

  if (parsed.data.name !== undefined) updates.name = parsed.data.name;
  if (parsed.data.examDate !== undefined) updates.exam_date = parsed.data.examDate;
  if (parsed.data.status !== undefined) updates.status = parsed.data.status;

  const { data: subject, error } = await auth.supabase
    .from("subjects")
    .update(updates)
    .eq("id", parsedId.data)
    .eq("user_id", auth.user.id)
    .select(SUBJECT_COLUMNS)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  if (!subject) {
    return NextResponse.json({ error: "Subject not found." }, { status: 404 });
  }

  invalidateUserDataTags(
    auth.user.id,
    ["subjects", "topics", "dashboard", "schedule", "rewards", "history", "pyq"],
    [subjectTag(parsedId.data)]
  );

  return NextResponse.json({ subject });
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  const parsedId = uuidParamSchema.safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json(
      { error: formatZodError(parsedId.error) },
      { status: 400 }
    );
  }

  const { data, error } = await auth.supabase
    .from("subjects")
    .delete()
    .eq("id", parsedId.data)
    .eq("user_id", auth.user.id)
    .select("id")
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  if (!data) {
    return NextResponse.json({ error: "Subject not found." }, { status: 404 });
  }

  invalidateUserDataTags(
    auth.user.id,
    ["subjects", "topics", "sessions", "dashboard", "schedule", "rewards", "history", "pyq"],
    [subjectTag(parsedId.data)]
  );

  return NextResponse.json({ ok: true, id: data.id });
}
