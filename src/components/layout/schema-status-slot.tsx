import { AlertTriangle, Database } from "lucide-react";
import { RecheckConnectionButton } from "@/components/layout/recheck-connection-button";
import { getAuthenticatedProfile } from "@/lib/db/profile";

/**
 * Displays a dismissable setup alert when Supabase Auth succeeds but database tables are missing.
 */
export async function SchemaStatusSlot() {
  let authContext = null;
  try {
    authContext = await getAuthenticatedProfile();
  } catch {
    return null;
  }
  if (!authContext?.schemaMissing) {
    return null;
  }

  return (
    <div
      role="alert"
      className="mb-6 rounded-2xl border border-amber-700/30 bg-tone-amber/75 p-4 text-xs text-tone-amber-foreground shadow-xs"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl bg-amber-950/10">
            <Database className="size-4" />
          </span>
          <div className="space-y-1.5">
            <p className="flex items-center gap-1.5 text-sm font-semibold">
              <AlertTriangle className="size-3.5 shrink-0" />
              Supabase database migrations required
            </p>
            <p className="leading-relaxed opacity-90">
              Connected to Supabase Auth, but core tables (such as{" "}
              <code className="font-mono font-semibold">public.profiles</code>{" "}
              and{" "}
              <code className="font-mono font-semibold">public.subjects</code>)
              do not exist yet. Paste{" "}
              <code className="font-mono font-semibold">
                supabase/setup_all_tables.sql
              </code>{" "}
              (or run these 4 migrations in order) in Supabase Dashboard &rarr;{" "}
              <strong>SQL Editor</strong>:
            </p>
            <ol className="list-inside list-decimal space-y-0.5 font-mono text-[11px] opacity-95">
              <li>supabase/migrations/001_init.sql</li>
              <li>supabase/migrations/002_pyq_trgm.sql</li>
              <li>supabase/migrations/003_share_links.sql</li>
              <li>supabase/migrations/004_llm_rate_limit_and_usage.sql</li>
            </ol>
          </div>
        </div>
        <RecheckConnectionButton />
      </div>
    </div>
  );
}
