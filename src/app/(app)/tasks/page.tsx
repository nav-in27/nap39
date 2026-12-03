import { Suspense } from "react";
import { redirect } from "next/navigation";
import { TasksView } from "@/components/tasks/tasks-view";
import { PageSkeleton } from "@/components/shared/page-skeleton";
import { getCachedSubjectsAndTopics } from "@/lib/db/cached-reads";
import {
  getAuthenticatedUser,
  isMissingDatabaseSchemaError,
} from "@/lib/db/profile";
import {
  type SubjectWithStats,
  type TopicWithSubject,
} from "@/lib/db/subjects";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";

type PageProps = {
  searchParams: Promise<{ q?: string }>;
};

async function TasksContent({ searchParams }: PageProps) {
  const [user, { q }] = await Promise.all([getAuthenticatedUser(), searchParams]);
  if (!user) {
    redirect("/login");
  }

  let subjects: SubjectWithStats[] = [];
  let topics: TopicWithSubject[] = [];
  let loadError: string | null = null;

  try {
    const supabase = await createSupabaseServerClient();
    const loaded = await getCachedSubjectsAndTopics(supabase, user.id);
    subjects = loaded.subjects;
    topics = loaded.topics;
  } catch (error) {
    if (!isMissingDatabaseSchemaError(error)) {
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
