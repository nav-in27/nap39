import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/db/env";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";

export async function POST() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ ok: true });
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signOut();

  if (error) {
    return NextResponse.json(
      { error: error.message },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true });
}
