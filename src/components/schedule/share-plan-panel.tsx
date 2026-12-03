"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Copy,
  ExternalLink,
  Loader2,
  Share2,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useToast } from "@/components/shared/toast-provider";

interface SharePlanPanelProps {
  onClose: () => void;
}

export function SharePlanPanel({ onClose }: SharePlanPanelProps) {
  const { showToast } = useToast();
  const [shareLoading, setShareLoading] = useState(true);
  const [activeShareToken, setActiveShareToken] = useState<string | null>(null);
  const [shareError, setShareError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadShareStatus() {
      setShareLoading(true);
      setShareError(null);
      try {
        const res = await fetch("/api/schedule/share");
        const payload = (await res.json()) as {
          error?: string;
          share?: { token: string } | null;
        };
        if (!res.ok) {
          throw new Error(payload.error ?? "Failed to load share status.");
        }
        if (active) {
          setActiveShareToken(payload.share?.token ?? null);
        }
      } catch (error) {
        if (active) {
          setShareError(
            error instanceof Error
              ? error.message
              : "Could not check share link."
          );
        }
      } finally {
        if (active) {
          setShareLoading(false);
        }
      }
    }
    void loadShareStatus();
    return () => {
      active = false;
    };
  }, []);

  async function handleCreateShareLink() {
    setShareLoading(true);
    setShareError(null);
    try {
      const res = await fetch("/api/schedule/share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "My AI Study Plan" }),
      });
      const payload = (await res.json()) as {
        error?: string;
        share?: { token: string };
      };
      if (!res.ok || !payload.share) {
        throw new Error(payload.error ?? "Could not create share link.");
      }
      setActiveShareToken(payload.share.token);
      showToast({
        variant: "success",
        title: "Read-only share link created",
        description: "Anyone with this link can view your study schedule.",
      });
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : "Failed to create share link.";
      setShareError(msg);
      showToast({
        variant: "error",
        title: "Share error",
        description: msg,
      });
    } finally {
      setShareLoading(false);
    }
  }

  async function handleRevokeShareLink() {
    setShareLoading(true);
    setShareError(null);
    try {
      const res = await fetch("/api/schedule/share", { method: "DELETE" });
      const payload = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(payload.error ?? "Could not revoke share link.");
      }
      setActiveShareToken(null);
      showToast({
        variant: "info",
        title: "Share link revoked",
        description: "The previous public link is no longer accessible.",
      });
    } catch (error) {
      setShareError(
        error instanceof Error ? error.message : "Failed to revoke share link."
      );
    } finally {
      setShareLoading(false);
    }
  }

  async function handleCopyShareUrl(sharePath: string) {
    try {
      const fullUrl =
        typeof window !== "undefined"
          ? `${window.location.origin}${sharePath}`
          : sharePath;
      await navigator.clipboard.writeText(fullUrl);
      showToast({
        variant: "success",
        title: "Share URL copied",
        description: fullUrl,
      });
    } catch {
      showToast({
        variant: "info",
        title: "Copy URL manually",
        description: sharePath,
      });
    }
  }

  return (
    <Card className="rounded-2xl border border-border bg-surface-warm/70 py-4 ring-0">
      <CardContent className="space-y-3 px-5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold">
              Read-Only Study Plan Share Link
            </h2>
            <p className="text-[11px] text-muted-foreground">
              Random token URL displaying only subject exam dates and study session blocks. Revocable at any time.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close share panel"
            onClick={onClose}
            className="rounded-lg p-1 text-muted-foreground hover:bg-card"
          >
            <X className="size-4" />
          </button>
        </div>

        {shareError && <p className="text-destructive">{shareError}</p>}

        {shareLoading ? (
          <div className="flex items-center gap-2 text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" />
            <span>Checking active share token...</span>
          </div>
        ) : activeShareToken ? (
          <div className="flex flex-wrap items-center gap-2">
            <code className="rounded-xl border border-border bg-card px-3 py-1.5 text-[11px]">
              /share/{activeShareToken}
            </code>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                void handleCopyShareUrl(`/share/${activeShareToken}`)
              }
              className="h-8 rounded-xl bg-card"
            >
              <Copy className="size-3.5" />
              Copy Link
            </Button>
            <Button
              render={<Link href={`/share/${activeShareToken}`} />}
              size="sm"
              variant="outline"
              className="h-8 rounded-xl bg-card"
            >
              <ExternalLink className="size-3.5" />
              Preview
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void handleRevokeShareLink()}
              className="h-8 rounded-xl border-destructive/30 bg-card text-destructive hover:bg-tone-crimson/20"
            >
              <Trash2 className="size-3.5" />
              Revoke Link
            </Button>
          </div>
        ) : (
          <Button
            type="button"
            size="sm"
            onClick={() => void handleCreateShareLink()}
            className="rounded-xl bg-primary text-primary-foreground"
          >
            <Share2 className="size-3.5" />
            Generate Read-Only Share Link
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
