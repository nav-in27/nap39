import { NextResponse } from "next/server";
import { parseJsonBody, requireApiUser } from "@/lib/db/api-auth";
import {
  invalidateUserDataTags,
  subjectTag,
  topicTag,
} from "@/lib/db/cache-tags";
import { evaluateAndUnlockAchievements } from "@/lib/db/gamification";
import { ensureSpacedRevisionsForTopic } from "@/lib/db/revisions";
import {
  formatZodError,
  updateTopicSchema,
  uuidParamSchema,
} from "@/lib/db/schemas";
import { TOPIC_COLUMNS } from "@/lib/db/subjects";
import type { TopicUpdate } from "@/lib/db/types";
import { formatUtcDateIso } from "@/lib/scheduler";

type RouteContext = {
  params: Promise<{ id: string }>;
};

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

  const parsed = await parseJsonBody(request, updateTopicSchema);
  if (parsed.errorResponse) return parsed.errorResponse;

  if (parsed.data.unitId) {
    const { data: existingTopic } = await auth.supabase
      .from("topics")
      .select("subject_id")
      .eq("id", parsedId.data)
      .eq("user_id", auth.user.id)
      .maybeSingle();

    if (!existingTopic) {
      return NextResponse.json({ error: "Topic not found." }, { status: 404 });
    }

    const { data: unit } = await auth.supabase
      .from("units")
      .select("id")
      .eq("id", parsed.data.unitId)
      .eq("subject_id", existingTopic.subject_id)
      .maybeSingle();

    if (!unit) {
      return NextResponse.json(
        { error: "Selected unit does not belong to this topic's subject." },
        { status: 400 }
      );
    }
  }

  const updates: TopicUpdate = {};
  if (parsed.data.name !== undefined) updates.name = parsed.data.name;
  if (parsed.data.unitId !== undefined) updates.unit_id = parsed.data.unitId;
  if (parsed.data.difficulty !== undefined)
    updates.difficulty = parsed.data.difficulty;
  if (parsed.data.importance !== undefined)
    updates.importance = parsed.data.importance;
  if (parsed.data.confidence !== undefined)
    updates.confidence = parsed.data.confidence;
  if (parsed.data.estimatedMinutes !== undefined)
    updates.estimated_minutes = parsed.data.estimatedMinutes;
  if (parsed.data.status !== undefined) updates.status = parsed.data.status;

  const { data: topic, error } = await auth.supabase
    .from("topics")
    .update(updates)
    .eq("id", parsedId.data)
    .eq("user_id", auth.user.id)
    .select(TOPIC_COLUMNS)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  if (!topic) {
    return NextResponse.json({ error: "Topic not found." }, { status: 404 });
  }

  let createdRevisionsCount = 0;
  let unlockedAchievements: Awaited<
    ReturnType<typeof evaluateAndUnlockAchievements>
  >["unlockedAchievements"] = [];

  if (parsed.data.status === "done") {
    const [revOutcome, achOutcome] = await Promise.allSettled([
      ensureSpacedRevisionsForTopic(auth.supabase, {
        userId: auth.user.id,
        topicId: topic.id,
        completedDate: formatUtcDateIso(new Date()),
      }),
      evaluateAndUnlockAchievements(auth.supabase, auth.user.id),
    ]);

    if (revOutcome.status === "rejected") {
      return NextResponse.json(
        {
          error:
            revOutcome.reason instanceof Error
              ? revOutcome.reason.message
              : "Topic saved, but failed to schedule spaced revisions.",
        },
        { status: 500 }
      );
    }

    createdRevisionsCount = revOutcome.value.length;
    if (achOutcome.status === "fulfilled") {
      unlockedAchievements = achOutcome.value.unlockedAchievements;
    }
  }

  invalidateUserDataTags(
    auth.user.id,
    [
      "topics",
      "subjects",
      "dashboard",
      "schedule",
      "revisions",
      "rewards",
      "history",
      "pyq",
    ],
    [topicTag(topic.id), subjectTag(topic.subject_id)]
  );

  return NextResponse.json({ topic, createdRevisionsCount, unlockedAchievements });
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
    .from("topics")
    .delete()
    .eq("id", parsedId.data)
    .eq("user_id", auth.user.id)
    .select("id")
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  if (!data) {
    return NextResponse.json({ error: "Topic not found." }, { status: 404 });
  }

  invalidateUserDataTags(
    auth.user.id,
    [
      "topics",
      "subjects",
      "sessions",
      "revisions",
      "dashboard",
      "schedule",
      "rewards",
      "history",
      "pyq",
    ],
    [topicTag(data.id)]
  );

  return NextResponse.json({ ok: true, id: data.id });
}
