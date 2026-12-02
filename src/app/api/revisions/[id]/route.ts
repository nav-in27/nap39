import { NextResponse } from "next/server";
import { z } from "zod";
import { parseJsonBody, requireApiUser } from "@/lib/db/api-auth";
import { awardXpAndCheckAchievements } from "@/lib/db/gamification";
import { formatZodError, uuidParamSchema } from "@/lib/db/schemas";
import { calculateRevisionXp } from "@/lib/gamification";

type RouteContext = {
  params: Promise<{ id: string }>;
};

const updateRevisionSchema = z.object({
  done: z.boolean(),
});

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

  const parsed = await parseJsonBody(request, updateRevisionSchema);
  if (parsed.errorResponse) return parsed.errorResponse;

  const { data: beforeRev } = await auth.supabase
    .from("revisions")
    .select("id, topic_id, done, interval_days")
    .eq("id", parsedId.data)
    .eq("user_id", auth.user.id)
    .maybeSingle();

  if (!beforeRev) {
    return NextResponse.json(
      { error: "Revision entry not found." },
      { status: 404 }
    );
  }

  const [updateRes, remainingRes] = await Promise.all([
    auth.supabase
      .from("revisions")
      .update({ done: parsed.data.done })
      .eq("id", parsedId.data)
      .eq("user_id", auth.user.id)
      .select("id, topic_id, user_id, due_date, interval_days, stage, done, created_at")
      .maybeSingle(),
    parsed.data.done
      ? auth.supabase
          .from("revisions")
          .select("id")
          .eq("user_id", auth.user.id)
          .eq("topic_id", beforeRev.topic_id)
          .eq("done", false)
          .neq("id", parsedId.data)
      : Promise.resolve({ data: null, error: null }),
  ]);

  const { data: revision, error } = updateRes;

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!revision) {
    return NextResponse.json({ error: "Revision entry not found." }, { status: 404 });
  }

  const shouldPromoteTopic =
    parsed.data.done && (remainingRes.data ?? []).length === 0;
  const shouldAwardXp = parsed.data.done && !beforeRev.done;

  let topicPromotedToRevised = false;
  let xpEarned = 0;
  let unlockedAchievements: Awaited<
    ReturnType<typeof awardXpAndCheckAchievements>
  >["unlockedAchievements"] = [];

  if (shouldPromoteTopic || shouldAwardXp) {
    const [topicUpdateRes, rewardResult] = await Promise.all([
      shouldPromoteTopic
        ? auth.supabase
            .from("topics")
            .update({ status: "revised" })
            .eq("id", revision.topic_id)
            .eq("user_id", auth.user.id)
            .eq("status", "done")
        : Promise.resolve({ error: { message: "skipped" } as { message: string } | null }),
      shouldAwardXp
        ? awardXpAndCheckAchievements(auth.supabase, {
            userId: auth.user.id,
            xpDelta: calculateRevisionXp(revision.interval_days),
          })
        : Promise.resolve(null),
    ]);

    if (shouldPromoteTopic && !topicUpdateRes.error) {
      topicPromotedToRevised = true;
    }
    if (rewardResult) {
      xpEarned = rewardResult.xpEarned;
      unlockedAchievements = rewardResult.unlockedAchievements;
    }
  }

  return NextResponse.json({
    ok: true,
    revision,
    topicPromotedToRevised,
    xpEarned,
    unlockedAchievements,
  });
}
