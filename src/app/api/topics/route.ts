import { NextResponse, type NextRequest } from "next/server";
import { parseJsonBody, requireApiUser } from "@/lib/db/api-auth";
import { invalidateUserDataTags, subjectTag } from "@/lib/db/cache-tags";
import { getCachedUserTopics } from "@/lib/db/cached-reads";
import {
  createTopicSchema,
  formatZodError,
  uuidParamSchema,
} from "@/lib/db/schemas";
import { TOPIC_COLUMNS } from "@/lib/db/subjects";

export async function GET(request: NextRequest) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const subjectId = request.nextUrl.searchParams.get("subjectId");
  if (subjectId) {
    const parsedId = uuidParamSchema.safeParse(subjectId);
    if (!parsedId.success) {
      return NextResponse.json(
        { error: formatZodError(parsedId.error) },
        { status: 400 }
      );
    }

    const { data: topics, error } = await auth.supabase
      .from("topics")
      .select(TOPIC_COLUMNS)
      .eq("user_id", auth.user.id)
      .eq("subject_id", parsedId.data)
      .order("created_at", { ascending: true });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ topics: topics ?? [] });
  }

  try {
    const topics = await getCachedUserTopics(auth.supabase, auth.user.id);
    return NextResponse.json({ topics });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to load topics.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const parsed = await parseJsonBody(request, createTopicSchema);
  if (parsed.errorResponse) return parsed.errorResponse;

  const [subjectRes, unitRes] = await Promise.all([
    auth.supabase
      .from("subjects")
      .select("id")
      .eq("id", parsed.data.subjectId)
      .eq("user_id", auth.user.id)
      .maybeSingle(),
    parsed.data.unitId
      ? auth.supabase
          .from("units")
          .select("id")
          .eq("id", parsed.data.unitId)
          .eq("subject_id", parsed.data.subjectId)
          .maybeSingle()
      : Promise.resolve({ data: { id: "__none__" } }),
  ]);

  if (!subjectRes.data) {
    return NextResponse.json({ error: "Subject not found." }, { status: 404 });
  }

  if (parsed.data.unitId && !unitRes.data) {
    return NextResponse.json(
      { error: "Selected unit does not belong to this subject." },
      { status: 400 }
    );
  }

  const { data: topic, error } = await auth.supabase
    .from("topics")
    .insert({
      user_id: auth.user.id,
      subject_id: parsed.data.subjectId,
      unit_id: parsed.data.unitId ?? null,
      name: parsed.data.name,
      difficulty: parsed.data.difficulty,
      importance: parsed.data.importance,
      confidence: parsed.data.confidence,
      estimated_minutes: parsed.data.estimatedMinutes,
      status: parsed.data.status,
    })
    .select(TOPIC_COLUMNS)
    .single();

  if (error || !topic) {
    return NextResponse.json(
      { error: error?.message ?? "Failed to create topic." },
      { status: 400 }
    );
  }

  invalidateUserDataTags(
    auth.user.id,
    ["topics", "subjects", "dashboard", "schedule", "rewards", "history", "pyq"],
    [subjectTag(parsed.data.subjectId)]
  );

  return NextResponse.json({ topic }, { status: 201 });
}
