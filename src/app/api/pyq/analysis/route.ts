import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/db/api-auth";
import { getCachedSubjectPyqAnalysis } from "@/lib/db/cached-reads";
import { formatZodError, uuidParamSchema } from "@/lib/db/schemas";

export async function GET(request: Request) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const url = new URL(request.url);
  const subjectIdParam = url.searchParams.get("subjectId") ?? "";
  const parsedId = uuidParamSchema.safeParse(subjectIdParam);
  if (!parsedId.success) {
    return NextResponse.json(
      { error: formatZodError(parsedId.error) },
      { status: 400 }
    );
  }

  const rawThreshold = url.searchParams.get("threshold");
  const parsedThreshold = rawThreshold ? Number(rawThreshold) : 0.5;
  const threshold =
    Number.isFinite(parsedThreshold) &&
    parsedThreshold >= 0.1 &&
    parsedThreshold <= 0.99
      ? parsedThreshold
      : 0.5;

  try {
    const analysis = await getCachedSubjectPyqAnalysis(
      auth.supabase,
      auth.user.id,
      parsedId.data,
      threshold
    );

    if (!analysis) {
      return NextResponse.json({ error: "Subject not found." }, { status: 404 });
    }

    return NextResponse.json({ ok: true, analysis });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to analyze PYQs.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
