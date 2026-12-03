import { Suspense } from "react";
import { redirect } from "next/navigation";
import { SubjectsView } from "@/components/subjects/subjects-view";
import { PageSkeleton } from "@/components/shared/page-skeleton";
import { getCachedSubjectsWithStats } from "@/lib/db/cached-reads";
import {
  getAuthenticatedUser,
  isMissingDatabaseSchemaError,
} from "@/lib/db/profile";
import { type SubjectWithStats } from "@/lib/db/subjects";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { formatUtcDateIso } from "@/lib/scheduler";

async function SubjectsContent() {
  const user = await getAuthenticatedUser();
  if (!user) {
    redirect("/login");
  }

  const todayDate = formatUtcDateIso(new Date());
  let subjects: SubjectWithStats[] = [];
  let loadError: string | null = null;

  try {
    const supabase = await createSupabaseServerClient();
    subjects = await getCachedSubjectsWithStats(supabase, user.id);
  } catch (error) {
    if (!isMissingDatabaseSchemaError(error)) {
      loadError =
        error instanceof Error ? error.message : "Failed to load subjects.";
    }
  }

  return (
    <SubjectsView
      initialSubjects={subjects}
      todayDate={todayDate}
      loadError={loadError}
    />
  );
}

export default function SubjectsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SubjectsContent />
    </Suspense>
  );
}
