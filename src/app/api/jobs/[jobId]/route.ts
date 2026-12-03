import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/db/api-auth";
import { formatZodError, uuidParamSchema } from "@/lib/db/schemas";
import { getAsyncLlmJob } from "@/lib/llm/async-jobs";

type RouteContext = {
  params: Promise<{ jobId: string }>;
};

export async function GET(_request: Request, context: RouteContext) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const { jobId } = await context.params;
  const parsedId = uuidParamSchema.safeParse(jobId);
  if (!parsedId.success) {
    return NextResponse.json(
      { error: formatZodError(parsedId.error) },
      { status: 400 }
    );
  }

  const job = await getAsyncLlmJob(auth.user.id, parsedId.data);
  if (!job) {
    return NextResponse.json({ error: "Job not found." }, { status: 404 });
  }

  return NextResponse.json({
    ok: true,
    job,
  });
}
