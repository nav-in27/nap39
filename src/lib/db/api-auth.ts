import type { SupabaseClient, User } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import type { z } from "zod";
import { isSupabaseConfigured } from "./env";
import { getVerifiedServerUser } from "./fast-auth";
import { formatZodError } from "./schemas";
import { createSupabaseServerClient } from "./supabase-server";
import type { Database } from "./types";

type ApiAuthResult =
  | {
      supabase: SupabaseClient<Database>;
      user: User;
      errorResponse?: undefined;
    }
  | {
      supabase?: undefined;
      user?: undefined;
      errorResponse: NextResponse;
    };

export async function requireApiUser(): Promise<ApiAuthResult> {
  if (!isSupabaseConfigured()) {
    return {
      errorResponse: NextResponse.json(
        { error: "Supabase environment variables are not configured." },
        { status: 503 }
      ),
    };
  }

  const supabase = await createSupabaseServerClient();
  const user = await getVerifiedServerUser(supabase);

  if (!user) {
    return {
      errorResponse: NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      ),
    };
  }

  return { supabase, user };
}

type ParseBodyResult<T> =
  | { data: T; errorResponse?: undefined }
  | { data?: undefined; errorResponse: NextResponse };

export async function parseJsonBody<TSchema extends z.ZodType>(
  request: Request,
  schema: TSchema
): Promise<ParseBodyResult<z.infer<TSchema>>> {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return {
      errorResponse: NextResponse.json(
        { error: "Invalid JSON request body." },
        { status: 400 }
      ),
    };
  }

  const parsed = schema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      errorResponse: NextResponse.json(
        { error: formatZodError(parsed.error) },
        { status: 400 }
      ),
    };
  }

  return { data: parsed.data };
}
