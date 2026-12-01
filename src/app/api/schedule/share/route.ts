import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/db/api-auth";
import { formatZodError } from "@/lib/db/schemas";

const createShareSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, "Share title must be at least 2 characters.")
    .max(80, "Share title must be 80 characters or fewer.")
    .optional()
    .default("My AI Study Plan"),
});

function formatMissingTableError(message: string): NextResponse {
  if (message.includes("study_plan_shares")) {
    return NextResponse.json(
      {
        error:
          "Study plan sharing requires running supabase/migrations/003_share_links.sql in your Supabase SQL Editor first.",
      },
      { status: 503 }
    );
  }
  return NextResponse.json({ error: message }, { status: 500 });
}

export async function GET() {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const { data: share, error } = await auth.supabase
    .from("study_plan_shares")
    .select("id, token, title, revoked_at, created_at")
    .eq("user_id", auth.user.id)
    .is("revoked_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    return formatMissingTableError(error.message);
  }

  return NextResponse.json({ ok: true, share: share ?? null });
}

export async function POST(request: Request) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  let rawBody: unknown = {};
  try {
    const text = await request.text();
    rawBody = text.trim() ? JSON.parse(text) : {};
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = createShareSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: formatZodError(parsed.error) },
      { status: 400 }
    );
  }

  // Revoke any previously active token before issuing a fresh random token.
  const { error: revokeError } = await auth.supabase
    .from("study_plan_shares")
    .update({ revoked_at: new Date().toISOString() })
    .eq("user_id", auth.user.id)
    .is("revoked_at", null);

  if (revokeError) {
    return formatMissingTableError(revokeError.message);
  }

  const token = randomBytes(18).toString("base64url");
  const { data: created, error: insertError } = await auth.supabase
    .from("study_plan_shares")
    .insert({
      user_id: auth.user.id,
      token,
      title: parsed.data.title,
    })
    .select("id, token, title, revoked_at, created_at")
    .single();

  if (insertError || !created) {
    return formatMissingTableError(insertError?.message ?? "Failed to create share link.");
  }

  return NextResponse.json({
    ok: true,
    share: created,
    sharePath: `/share/${created.token}`,
  });
}

export async function DELETE() {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const { error } = await auth.supabase
    .from("study_plan_shares")
    .update({ revoked_at: new Date().toISOString() })
    .eq("user_id", auth.user.id)
    .is("revoked_at", null);

  if (error) {
    return formatMissingTableError(error.message);
  }

  return NextResponse.json({ ok: true, revoked: true });
}
