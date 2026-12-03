import { Suspense } from "react";
import Link from "next/link";
import { Calendar, Clock, GraduationCap, ShieldAlert } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PageSkeleton } from "@/components/shared/page-skeleton";
import { StatusBadge } from "@/components/shared/status-badge";
import { getCachedPublicSharedPlan } from "@/lib/db/cached-reads";

type PageProps = {
  params: Promise<{ token: string }>;
};

async function SharedPlanContent({ params }: PageProps) {
  const { token } = await params;
  let plan;
  try {
    plan = await getCachedPublicSharedPlan(token);
  } catch (error) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-16">
        <Card className="rounded-2xl border border-destructive/25 bg-card py-10 ring-0">
          <CardContent className="space-y-4 text-center">
            <ShieldAlert className="mx-auto size-9 text-destructive" />
            <div className="space-y-1">
              <h1 className="text-xl font-bold">
                Unable to load shared study plan
              </h1>
              <p className="text-xs text-muted-foreground">
                {error instanceof Error
                  ? error.message
                  : "A temporary connection issue prevented loading this snapshot."}
              </p>
            </div>
            <Button
              render={<Link href="/login" />}
              variant="outline"
              size="sm"
              className="rounded-xl"
            >
              Open MOT Study Manager
            </Button>
          </CardContent>
        </Card>
      </main>
    );
  }

  if (plan.status === "unconfigured") {
    return (
      <main className="mx-auto max-w-2xl px-4 py-16">
        <Card className="rounded-2xl border border-border bg-card py-8 ring-0">
          <CardContent className="space-y-3 text-center">
            <ShieldAlert className="mx-auto size-8 text-muted-foreground" />
            <h1 className="text-xl font-bold">Sharing Unavailable</h1>
            <p className="text-xs text-muted-foreground">
              Server Supabase credentials are not configured yet to render shared plans.
            </p>
          </CardContent>
        </Card>
      </main>
    );
  }

  if (plan.status === "invalid_or_revoked") {
    return (
      <main className="mx-auto max-w-2xl px-4 py-16">
        <Card className="rounded-2xl border border-destructive/25 bg-card py-10 ring-0">
          <CardContent className="space-y-4 text-center">
            <ShieldAlert className="mx-auto size-9 text-destructive" />
            <div className="space-y-1">
              <h1 className="text-xl font-bold">
                Study Plan Link Invalid or Revoked
              </h1>
              <p className="text-xs text-muted-foreground">
                The owner may have revoked this read-only share token or issued a newer link.
              </p>
            </div>
            <Button
              render={<Link href="/login" />}
              variant="outline"
              size="sm"
              className="rounded-xl"
            >
              Open MOT Study Manager
            </Button>
          </CardContent>
        </Card>
      </main>
    );
  }

  const sessions = plan.sessions ?? [];
  const subjects = plan.subjects ?? [];

  const groupedByDate = new Map<string, typeof sessions>();
  for (const s of sessions) {
    const arr = groupedByDate.get(s.plannedDate) ?? [];
    arr.push(s);
    groupedByDate.set(s.plannedDate, arr);
  }

  return (
    <main className="mx-auto max-w-4xl space-y-6 px-4 py-10">
      <header className="flex flex-col gap-3 rounded-2xl border border-border bg-surface-warm/70 p-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
              <GraduationCap className="size-4" />
              MOT Read-Only Study Plan
            </span>
            <StatusBadge label="Shared Snapshot" tone="sage" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">{plan.title}</h1>
          <p className="text-xs text-muted-foreground">
            Shared by <strong>{plan.ownerFirstName}</strong> ·{" "}
            {subjects.length} subject(s) · {sessions.length} scheduled study blocks
          </p>
        </div>

        <Button
          render={<Link href="/login" />}
          variant="outline"
          size="sm"
          className="w-fit rounded-xl bg-card"
        >
          Sign In to MOT
        </Button>
      </header>

      {subjects.length > 0 && (
        <section className="flex flex-wrap gap-2">
          {subjects.map((sub) => (
            <StatusBadge
              key={sub.id}
              label={
                sub.examDate ? `${sub.name} (Exam ${sub.examDate})` : sub.name
              }
              tone="outline"
            />
          ))}
        </section>
      )}

      {sessions.length === 0 ? (
        <Card className="rounded-2xl border border-border bg-card py-8 ring-0">
          <CardContent className="text-center text-xs text-muted-foreground">
            No scheduled sessions have been saved to this study plan yet.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {Array.from(groupedByDate.entries()).map(([dateStr, daySessions]) => {
            const totalMin = daySessions.reduce(
              (sum, s) => sum + s.plannedMinutes,
              0
            );
            return (
              <Card
                key={dateStr}
                className="rounded-2xl border border-border bg-card py-4 ring-0"
              >
                <CardContent className="space-y-3 px-5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-1.5 font-bold">
                      <Calendar className="size-3.5 text-muted-foreground" />
                      {dateStr}
                    </span>
                    <StatusBadge
                      label={`${daySessions.length} blocks · ${(totalMin / 60).toFixed(1)}h`}
                      tone="amber"
                    />
                  </div>

                  <div className="space-y-2">
                    {daySessions.map((sess) => (
                      <div
                        key={sess.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface-warm/45 px-3.5 py-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-bold">{sess.subjectName}</span>{" "}
                          <span className="text-muted-foreground">
                            · {sess.topicName}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground tabular-nums">
                            <Clock className="size-3" />
                            {sess.plannedMinutes}m
                          </span>
                          <StatusBadge
                            label={sess.status}
                            tone={
                              sess.status === "done"
                                ? "sage"
                                : sess.status === "missed"
                                  ? "crimson"
                                  : "neutral"
                            }
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </main>
  );
}

export default function SharedPlanPage({ params }: PageProps) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SharedPlanContent params={params} />
    </Suspense>
  );
}
