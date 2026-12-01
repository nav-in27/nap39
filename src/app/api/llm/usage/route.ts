import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/db/api-auth";
import { getUserLlmUsageSummary } from "@/lib/llm/rate-limit";

export async function GET() {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const usage = await getUserLlmUsageSummary(auth.supabase, auth.user.id);
  return NextResponse.json({ ok: true, usage });
}
