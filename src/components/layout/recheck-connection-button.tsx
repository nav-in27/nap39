"use client";

import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Triggers a server refresh when checking whether Supabase schema migrations have been applied.
 */
export function RecheckConnectionButton() {
  const router = useRouter();

  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      onClick={() => router.refresh()}
      className="shrink-0 rounded-xl border-amber-900/20 bg-background/85 text-xs font-semibold hover:bg-background"
    >
      <RefreshCw className="size-3.5" />
      Recheck Connection
    </Button>
  );
}
