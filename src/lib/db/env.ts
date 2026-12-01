import { z } from "zod";

const supabasePublicEnvSchema = z.object({
  url: z.url("NEXT_PUBLIC_SUPABASE_URL must be a valid URL."),
  anonKey: z
    .string()
    .min(
      1,
      "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (or NEXT_PUBLIC_SUPABASE_ANON_KEY) is required."
    ),
});

export type SupabasePublicEnv = z.infer<typeof supabasePublicEnvSchema>;

function readPublicEnvValues() {
  return {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    anonKey:
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  };
}

/**
 * Returns true when public Supabase environment variables are present and valid.
 * Uses direct member expressions so Next.js can inline NEXT_PUBLIC_* values on the client.
 */
export function isSupabaseConfigured(): boolean {
  return supabasePublicEnvSchema.safeParse(readPublicEnvValues()).success;
}

/**
 * Validates and returns public Supabase credentials for browser and server SSR clients.
 * Reads direct `NEXT_PUBLIC_*` member expressions so Next.js can inline them for client bundles.
 */
export function getSupabasePublicEnv(): SupabasePublicEnv {
  const parsed = supabasePublicEnvSchema.safeParse(readPublicEnvValues());

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(
      `Invalid Supabase public environment configuration: ${details}`
    );
  }

  return parsed.data;
}
