"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  CircleDashed,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";

function parseHealthResponse(raw: unknown): { ok: boolean } | null {
  if (
    !raw ||
    typeof raw !== "object" ||
    Array.isArray(raw) ||
    typeof (raw as { ok?: unknown }).ok !== "boolean"
  ) {
    return null;
  }
  return { ok: (raw as { ok: boolean }).ok };
}

type HealthState =
  | { status: "loading" }
  | { status: "empty" }
  | { status: "healthy" }
  | { status: "error"; message: string };

async function fetchHealthState(signal?: AbortSignal): Promise<HealthState> {
  try {
    const response = await fetch("/api/health", {
      cache: "no-store",
      signal,
    });

    if (!response.ok) {
      return {
        status: "error",
        message: `Health endpoint returned HTTP ${response.status}.`,
      };
    }

    const raw: unknown = await response.json();
    const parsed = parseHealthResponse(raw);

    if (!parsed) {
      return {
        status: "error",
        message: "Unexpected response format from /api/health.",
      };
    }

    if (!parsed.ok) {
      return { status: "empty" };
    }

    return { status: "healthy" };
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      return { status: "loading" };
    }

    const message =
      error instanceof Error ? error.message : "Unable to reach /api/health.";
    return { status: "error", message };
  }
}

export function HealthStatus() {
  const [state, setState] = useState<HealthState>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();

    void fetchHealthState(controller.signal).then((nextState) => {
      if (!controller.signal.aborted) {
        setState(nextState);
      }
    });

    return () => {
      controller.abort();
    };
  }, []);

  async function handleRecheck() {
    setState({ status: "loading" });
    const nextState = await fetchHealthState();
    setState(nextState);
  }

  return (
    <div className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5 text-card-foreground shadow-sm">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-sm font-medium">System Health</p>
          <p className="text-xs text-muted-foreground">
            Checks <code className="font-mono">/api/health</code> availability
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void handleRecheck()}
          disabled={state.status === "loading"}
        >
          <RefreshCw
            className={state.status === "loading" ? "animate-spin" : ""}
          />
          Recheck
        </Button>
      </div>

      {state.status === "loading" && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground"
        >
          <Loader2 className="size-4 animate-spin" />
          <span>Checking API status…</span>
        </div>
      )}

      {state.status === "healthy" && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300"
        >
          <CheckCircle2 className="size-4 shrink-0" />
          <span>
            API online (<code className="font-mono">{"{ ok: true }"}</code>)
          </span>
        </div>
      )}

      {state.status === "empty" && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground"
        >
          <CircleDashed className="size-4 shrink-0" />
          <span>No active health signal reported yet.</span>
        </div>
      )}

      {state.status === "error" && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-destructive/20 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          <AlertCircle className="size-4 shrink-0" />
          <span>{state.message}</span>
        </div>
      )}
    </div>
  );
}
