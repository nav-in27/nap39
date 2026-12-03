import { NextResponse } from "next/server";
import { z } from "zod";
import { parseJsonBody, requireApiUser } from "@/lib/db/api-auth";
import { invalidateUserDataTags, subjectTag } from "@/lib/db/cache-tags";
import { getSubjectPyqAnalysis } from "@/lib/db/pyq";

const applyImportanceSchema = z.object({
  subjectId: z.uuid("Invalid subject ID."),
  threshold: z.number().min(0.1).max(0.99).optional().default(0.5),
});

export async function POST(request: Request) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const parsed = await parseJsonBody(request, applyImportanceSchema);
  if (parsed.errorResponse) return parsed.errorResponse;

  const { subjectId, threshold } = parsed.data;

  try {
    const analysis = await getSubjectPyqAnalysis(
      auth.supabase,
      auth.user.id,
      subjectId,
      threshold
    );

    if (!analysis) {
      return NextResponse.json({ error: "Subject not found." }, { status: 404 });
    }

    const toUpdate = analysis.topicFrequencies.filter(
      (item) => item.suggestedImportance !== item.currentImportance
    );

    if (toUpdate.length > 0) {
      const updateResults = await Promise.all(
        toUpdate.map((item) =>
          auth.supabase
            .from("topics")
            .update({ importance: item.suggestedImportance })
            .eq("id", item.topicId)
            .eq("user_id", auth.user.id)
            .eq("subject_id", subjectId)
            .then(({ error }) => ({ item, error }))
        )
      );

      const failed = updateResults.find((r) => r.error);
      if (failed?.error) {
        return NextResponse.json(
          {
            error: `Failed to update topic "${failed.item.topicName}": ${failed.error.message}`,
          },
          { status: 500 }
        );
      }

      invalidateUserDataTags(
        auth.user.id,
        ["pyq", "topics", "subjects", "dashboard", "schedule", "rewards"],
        [subjectTag(subjectId)]
      );
    }

    const updatedAnalysis = {
      ...analysis,
      topicFrequencies: analysis.topicFrequencies.map((item) => ({
        ...item,
        currentImportance: item.suggestedImportance,
        currentPriorityScore: item.projectedPriorityScore,
      })),
    };

    return NextResponse.json({
      ok: true,
      updatedCount: toUpdate.length,
      updatedTopics: toUpdate.map((t) => ({
        topicId: t.topicId,
        topicName: t.topicName,
        previousImportance: t.currentImportance,
        newImportance: t.suggestedImportance,
        projectedPriorityScore: t.projectedPriorityScore,
      })),
      analysis: updatedAnalysis,
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to apply PYQ topic importance.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
