import { Suspense } from "react";
import { redirect } from "next/navigation";
import { TasksView } from "@/components/tasks/tasks-view";
import { PageSkeleton } from "@/components/shared/page-skeleton";
import { getAuthenticatedProfile } from "@/lib/db/profile";
import {
  listSubjectsWithStats,
  listUserTopics,
  type SubjectWithStats,
  type TopicWithSubject,
} from "@/lib/db/subjects";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";

type PageProps = {
  searchParams: Promise<{ q?: string }>;
};

async function TasksContent({ searchParams }: PageProps) {
  const auth = await getAuthenticatedProfile();
  if (!auth) {
    redirect("/login");
  }

  const { q } = await searchParams;
  let subjects: SubjectWithStats[] = [];
  let topics: TopicWithSubject[] = [];
  let loadError: string | null = null;

  if (!auth.schemaMissing) {
    try {
      const supabase = await createSupabaseServerClient();
      [subjects, topics] = await Promise.all([
        listSubjectsWithStats(supabase, auth.user.id),
        listUserTopics(supabase, auth.user.id),
      ]);
    } catch (error) {
      loadError =
        error instanceof Error ? error.message : "Failed to load topics.";
    }
  }

  return (
    <TasksView
      subjects={subjects}
      initialTopics={topics}
      initialQuery={q ?? ""}
      loadError={loadError}
    />
  );
}

export default function TasksPage({ searchParams }: PageProps) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <TasksContent searchParams={searchParams} />
    </Suspense>
  );
}
