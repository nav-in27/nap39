import { Suspense, type ReactNode } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { SchemaStatusSlot } from "@/components/layout/schema-status-slot";
import {
  SidebarProfileFallback,
  SidebarProfileSlot,
} from "@/components/layout/sidebar-profile-slot";
import { SwrProvider } from "@/components/shared/swr-provider";
import { appShellData } from "@/lib/mock";

export default function AppLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <SwrProvider>
      <AppShell
        data={appShellData}
        profileSlot={
          <Suspense fallback={<SidebarProfileFallback />}>
            <SidebarProfileSlot />
          </Suspense>
        }
        bannerSlot={
          <Suspense fallback={null}>
            <SchemaStatusSlot />
          </Suspense>
        }
      >
        {children}
      </AppShell>
    </SwrProvider>
  );
}
