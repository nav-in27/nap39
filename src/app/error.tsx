"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertCircle, Home, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[app] unhandled route error:", error.message);
  }, [error]);

  return (
    <div className="mx-auto flex min-h-[60vh] max-w-lg items-center justify-center px-4 py-12">
      <Card className="w-full rounded-2xl border border-border bg-card py-8 ring-0">
        <CardContent className="flex flex-col items-center gap-4 px-6 text-center">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-tone-crimson/25 text-destructive">
            <AlertCircle className="size-6" />
          </span>
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold">Something went wrong</h1>
            <p className="text-xs leading-relaxed text-muted-foreground">
              An unexpected error occurred while loading this page. Your study data is safe in Supabase.
            </p>
            {error.digest && (
              <p className="text-[11px] text-muted-foreground">
                Reference: {error.digest}
              </p>
            )}
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Button
              type="button"
              size="sm"
              onClick={reset}
              className="rounded-xl bg-primary text-primary-foreground"
            >
              <RotateCcw className="size-3.5" />
              Try Again
            </Button>
            <Button
              render={<Link href="/" />}
              variant="outline"
              size="sm"
              className="rounded-xl bg-card"
            >
              <Home className="size-3.5" />
              Go to Dashboard
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
