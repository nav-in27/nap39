import { randomBytes } from "node:crypto";
import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/db/api-auth";
import { shareTag } from "@/lib/db/cache-tags";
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

function invalidateShareCache(token?: string) {
  try {
    revalidateTag("share", { expire: 0 });
    if (token) {
      revalidateTag(shareTag(token), { expire: 0 });
    }
  } catch {
    // Ignore outside request lifecycle
  }
}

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

  // Revoke any previously active token while inserting the new unique token in parallel.
  const token = randomBytes(18).toString("base64url");
  const nowIso = new Date().toISOString();

  const [revokeRes, insertRes] = await Promise.all([
    auth.supabase
      .from("study_plan_shares")
      .update({ revoked_at: nowIso })
      .eq("user_id", auth.user.id)
      .is("revoked_at", null)
      .neq("token", token),
    auth.supabase
      .from("study_plan_shares")
      .insert({
        user_id: auth.user.id,
        token,
        title: parsed.data.title,
      })
      .select("id, token, title, revoked_at, created_at")
      .single(),
  ]);

  if (revokeRes.error) {
    return formatMissingTableError(revokeRes.error.message);
  }

  const { data: created, error: insertError } = insertRes;
  if (insertError || !created) {
    return formatMissingTableError(
      insertError?.message ?? "Failed to create share link."
    );
  }

  invalidateShareCache(created.token);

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

  invalidateShareCache();

  return NextResponse.json({ ok: true, revoked: true });
}
