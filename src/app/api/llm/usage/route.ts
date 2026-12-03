import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/db/api-auth";
import { getCachedLlmUsageSummary } from "@/lib/db/cached-reads";

export async function GET() {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const usage = await getCachedLlmUsageSummary(auth.supabase, auth.user.id);
  return NextResponse.json({ ok: true, usage });
}
