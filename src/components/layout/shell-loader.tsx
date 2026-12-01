import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { getAuthenticatedProfile } from "@/lib/db/profile";
import { appShellData } from "@/lib/mock";

export async function ShellLoader({ children }: { children: ReactNode }) {
  const authContext = await getAuthenticatedProfile();

  return (
    <AppShell
      data={appShellData}
      profile={authContext?.profile ?? null}
      schemaMissing={authContext?.schemaMissing ?? false}
    >
      {children}
    </AppShell>
  );
}
