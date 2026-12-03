import { NextResponse } from "next/server";
import { z } from "zod";
import { parseJsonBody, requireApiUser } from "@/lib/db/api-auth";
import { invalidateUserDataTags, topicTag } from "@/lib/db/cache-tags";
import { previewAchievementsForState } from "@/lib/db/gamification";
import { formatZodError, uuidParamSchema } from "@/lib/db/schemas";
import { calculateRevisionXp, type UnlockedAchievementSummary } from "@/lib/gamification";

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

  const shouldAwardXp = parsed.data.done && !beforeRev.done;
  const needAllRevisions = parsed.data.done || shouldAwardXp;

  const [
    updateRes,
    allRevisionsRes,
    profileRes,
    sessionsRes,
    attemptsRes,
    subjectsRes,
    topicsRes,
    existingAchRes,
  ] = await Promise.all([
    auth.supabase
      .from("revisions")
      .update({ done: parsed.data.done })
      .eq("id", parsedId.data)
      .eq("user_id", auth.user.id)
      .select("id, topic_id, user_id, due_date, interval_days, stage, done, created_at")
      .maybeSingle(),
    needAllRevisions
      ? auth.supabase
          .from("revisions")
          .select("id, topic_id, done")
          .eq("user_id", auth.user.id)
      : Promise.resolve({ data: null, error: null }),
    shouldAwardXp
      ? auth.supabase
          .from("profiles")
          .select("xp, streak")
          .eq("id", auth.user.id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    shouldAwardXp
      ? auth.supabase
          .from("study_sessions")
          .select("planned_date, planned_minutes, status")
          .eq("user_id", auth.user.id)
      : Promise.resolve({ data: null, error: null }),
    shouldAwardXp
      ? auth.supabase
          .from("quiz_attempts")
          .select("score, total")
          .eq("user_id", auth.user.id)
      : Promise.resolve({ data: null, error: null }),
    shouldAwardXp
      ? auth.supabase.from("subjects").select("id").eq("user_id", auth.user.id)
      : Promise.resolve({ data: null, error: null }),
    shouldAwardXp
      ? auth.supabase
          .from("topics")
          .select("id, subject_id, status")
          .eq("user_id", auth.user.id)
      : Promise.resolve({ data: null, error: null }),
    shouldAwardXp
      ? auth.supabase
          .from("achievements")
          .select("code")
          .eq("user_id", auth.user.id)
      : Promise.resolve({ data: null, error: null }),
  ]);

  const { data: revision, error } = updateRes;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!revision) {
    return NextResponse.json({ error: "Revision entry not found." }, { status: 404 });
  }

  const allRevisions = (allRevisionsRes.data ?? []).map((r) =>
    r.id === revision.id ? { ...r, done: parsed.data.done } : r
  );
  const remainingIncompleteForTopic = allRevisions.filter(
    (r) => r.topic_id === revision.topic_id && !r.done
  );
  const shouldPromoteTopic =
    parsed.data.done && remainingIncompleteForTopic.length === 0;

  let topicPromotedToRevised = false;
  let xpEarned = 0;
  let unlockedAchievements: UnlockedAchievementSummary[] = [];

  if (shouldPromoteTopic || shouldAwardXp) {
    const safeDelta = shouldAwardXp
      ? Math.max(0, Math.round(calculateRevisionXp(revision.interval_days)))
      : 0;

    let nextXpBeforeBadges = profileRes.data?.xp ?? 0;
    let newlyUnlocked: UnlockedAchievementSummary[] = [];
    let candidateBadgeXp = 0;

    if (shouldAwardXp) {
      nextXpBeforeBadges += safeDelta;
      const doneRevisionsCount = allRevisions.filter((r) => r.done).length;
      const updatedTopicsForSnapshot = (topicsRes.data ?? []).map((t) =>
        shouldPromoteTopic && t.id === revision.topic_id && t.status === "done"
          ? { ...t, status: "revised" as const }
          : t
      );

      const preview = await previewAchievementsForState(
        auth.supabase,
        auth.user.id,
        {
          xp: nextXpBeforeBadges,
          streak: profileRes.data?.streak ?? 0,
          sessions: sessionsRes.data ?? [],
          doneRevisionsCount,
          attempts: attemptsRes.data ?? [],
          subjects: subjectsRes.data ?? [],
          topics: updatedTopicsForSnapshot,
          existingCodes: new Set(
            (existingAchRes.data ?? []).map((a) => a.code)
          ),
        }
      );
      newlyUnlocked = preview.newlyUnlocked;
      candidateBadgeXp = preview.candidateBadgeXp;
    }

    const finalXp = nextXpBeforeBadges + candidateBadgeXp;

    const [topicUpdateRes, profileUpsertRes, achInsertRes] = await Promise.all([
      shouldPromoteTopic
        ? auth.supabase
            .from("topics")
            .update({ status: "revised" })
            .eq("id", revision.topic_id)
            .eq("user_id", auth.user.id)
            .eq("status", "done")
        : Promise.resolve({ error: { message: "skipped" } as { message: string } | null }),
      shouldAwardXp && safeDelta + candidateBadgeXp > 0
        ? auth.supabase
            .from("profiles")
            .upsert({ id: auth.user.id, xp: finalXp }, { onConflict: "id" })
        : Promise.resolve({ error: null }),
      shouldAwardXp && newlyUnlocked.length > 0
        ? auth.supabase.from("achievements").insert(
            newlyUnlocked.map((ach) => ({
              user_id: auth.user.id,
              code: ach.code,
            }))
          )
        : Promise.resolve({ error: null }),
    ]);

    if (shouldPromoteTopic && !topicUpdateRes.error) {
      topicPromotedToRevised = true;
    }
    if (shouldAwardXp && !profileUpsertRes.error) {
      const achSucceeded = newlyUnlocked.length > 0 && !achInsertRes.error;
      const badgeXpAwarded = achSucceeded ? candidateBadgeXp : 0;
      xpEarned = safeDelta + badgeXpAwarded;
      unlockedAchievements = achSucceeded ? newlyUnlocked : [];
    }
  }

  invalidateUserDataTags(
    auth.user.id,
    ["revisions", "dashboard", "topics", "rewards", "history", "profile"],
    [topicTag(revision.topic_id)]
  );

  return NextResponse.json({
    ok: true,
    revision,
    topicPromotedToRevised,
    xpEarned,
    unlockedAchievements,
  });
}
