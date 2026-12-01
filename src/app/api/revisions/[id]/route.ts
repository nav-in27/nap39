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
    .select("id, done, interval_days")
    .eq("id", parsedId.data)
    .eq("user_id", auth.user.id)
    .maybeSingle();

  if (!beforeRev) {
    return NextResponse.json(
      { error: "Revision entry not found." },
      { status: 404 }
    );
  }

  const { data: revision, error } = await auth.supabase
    .from("revisions")
    .update({ done: parsed.data.done })
    .eq("id", parsedId.data)
    .eq("user_id", auth.user.id)
    .select("id, topic_id, user_id, due_date, interval_days, stage, done, created_at")
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!revision) {
    return NextResponse.json({ error: "Revision entry not found." }, { status: 404 });
  }

  let topicPromotedToRevised = false;
  if (parsed.data.done) {
    const { data: remaining } = await auth.supabase
      .from("revisions")
      .select("id")
      .eq("user_id", auth.user.id)
      .eq("topic_id", revision.topic_id)
      .eq("done", false);

    if ((remaining ?? []).length === 0) {
      const { error: topicUpdateError } = await auth.supabase
        .from("topics")
        .update({ status: "revised" })
        .eq("id", revision.topic_id)
        .eq("user_id", auth.user.id)
        .eq("status", "done");

      if (!topicUpdateError) {
        topicPromotedToRevised = true;
      }
    }
  }

  // Award revision XP & evaluate achievements only on transition from incomplete -> done
  let xpEarned = 0;
  let unlockedAchievements: Awaited<
    ReturnType<typeof awardXpAndCheckAchievements>
  >["unlockedAchievements"] = [];

  if (parsed.data.done && !beforeRev.done) {
    const xpDelta = calculateRevisionXp(revision.interval_days);
    const rewardResult = await awardXpAndCheckAchievements(auth.supabase, {
      userId: auth.user.id,
      xpDelta,
    });
    xpEarned = rewardResult.xpEarned;
    unlockedAchievements = rewardResult.unlockedAchievements;
  }

  return NextResponse.json({
    ok: true,
    revision,
    topicPromotedToRevised,
    xpEarned,
    unlockedAchievements,
  });
}
