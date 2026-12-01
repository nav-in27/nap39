import Link from "next/link";
import { BookOpen, Compass, Home } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export default function NotFoundPage() {
  return (
    <div className="mx-auto flex min-h-[65vh] max-w-lg items-center justify-center px-4 py-12">
      <Card className="w-full rounded-2xl border border-border bg-card py-10 ring-0">
        <CardContent className="flex flex-col items-center gap-4 px-6 text-center">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-surface-warm text-foreground">
            <Compass className="size-6" />
          </span>
          <div className="space-y-1.5">
            <p className="text-[10px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
              404 · PAGE NOT FOUND
            </p>
            <h1 className="text-2xl font-bold tracking-tight">
              That study page doesn&apos;t exist
            </h1>
            <p className="text-xs leading-relaxed text-muted-foreground">
              The topic, subject, or route you opened may have been removed or the URL has a typo.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            <Button
              render={<Link href="/" />}
              size="sm"
              className="rounded-xl bg-primary text-primary-foreground"
            >
              <Home className="size-3.5" />
              Back to Dashboard
            </Button>
            <Button
              render={<Link href="/subjects" />}
              variant="outline"
              size="sm"
              className="rounded-xl bg-card"
            >
              <BookOpen className="size-3.5" />
              View Subjects
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
