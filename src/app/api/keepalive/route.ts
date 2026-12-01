import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { getSupabasePublicEnv, isSupabaseConfigured } from "@/lib/db/env";
import type { Database } from "@/lib/db/types";

export async function GET() {
  const checkedAt = new Date().toISOString();

  if (!isSupabaseConfigured()) {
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
    const { url, anonKey } = getSupabasePublicEnv();
    const supabase = createClient<Database>(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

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
