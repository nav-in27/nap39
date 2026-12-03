import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/db/api-auth";
import { getCachedUserStudySessions } from "@/lib/db/cached-reads";

export async function GET() {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const sessions = await getCachedUserStudySessions(auth.supabase, auth.user.id);
    return NextResponse.json({ sessions });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to load study sessions.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
