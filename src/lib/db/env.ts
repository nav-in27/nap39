export type SupabasePublicEnv = {
  url: string;
  anonKey: string;
};

function isValidHttpUrl(value: string | undefined): value is string {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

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
 * Kept Zod-free so importing from browser components does not pull Zod into client bundles.
 */
export function isSupabaseConfigured(): boolean {
  const { url, anonKey } = readPublicEnvValues();
  return isValidHttpUrl(url) && typeof anonKey === "string" && anonKey.length > 0;
}

/**
 * Validates and returns public Supabase credentials for browser and server SSR clients.
 * Reads direct `NEXT_PUBLIC_*` member expressions so Next.js can inline them for client bundles.
 */
export function getSupabasePublicEnv(): SupabasePublicEnv {
  const { url, anonKey } = readPublicEnvValues();
  const issues: string[] = [];

  if (!isValidHttpUrl(url)) {
    issues.push("url: NEXT_PUBLIC_SUPABASE_URL must be a valid URL.");
  }
  if (!anonKey || anonKey.length === 0) {
    issues.push(
      "anonKey: NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (or NEXT_PUBLIC_SUPABASE_ANON_KEY) is required."
    );
  }

  if (issues.length > 0) {
    throw new Error(
      `Invalid Supabase public environment configuration: ${issues.join("; ")}`
    );
  }

  return { url: url as string, anonKey: anonKey as string };
}
