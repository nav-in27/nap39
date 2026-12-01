import { NextResponse } from "next/server";
import { parseJsonBody, requireApiUser } from "@/lib/db/api-auth";
import { ensureUserProfile } from "@/lib/db/profile";
import { ensureProfileSchema } from "@/lib/db/schemas";

export async function POST(request: Request) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const parsed = await parseJsonBody(request, ensureProfileSchema);
  if (parsed.errorResponse) return parsed.errorResponse;

  try {
    const profile = await ensureUserProfile(
      auth.supabase,
      auth.user,
      parsed.data.name
    );
    return NextResponse.json({ profile });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to initialize profile.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
