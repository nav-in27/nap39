import { NextResponse } from "next/server";
import { createSupabasePublicServerClient } from "@/lib/db/supabase-admin";

export async function GET() {
  const checkedAt = new Date().toISOString();
  const supabase = createSupabasePublicServerClient(process.env);

  if (!supabase) {
    return NextResponse.json(
      {
        ok: false,
        database: "unconfigured",
        checkedAt,
        error: "Supabase environment variables are not configured.",
      },
      { status: 503 }
    );
  }

  try {
    const { error } = await supabase.from("subjects").select("id").limit(1);
    if (error) {
      return NextResponse.json(
        {
          ok: false,
          database: "error",
          checkedAt,
          error: error.message,
        },
        { status: 503 }
      );
    }

    return NextResponse.json({
      ok: true,
      database: "reachable",
      checkedAt,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Database ping failed.";
    return NextResponse.json(
      {
        ok: false,
        database: "error",
        checkedAt,
        error: message,
      },
      { status: 503 }
    );
  }
}
