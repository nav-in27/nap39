import { Suspense } from "react";
import { redirect } from "next/navigation";
import { SubjectsView } from "@/components/subjects/subjects-view";
import { PageSkeleton } from "@/components/shared/page-skeleton";
import { getAuthenticatedProfile } from "@/lib/db/profile";
import { listSubjectsWithStats, type SubjectWithStats } from "@/lib/db/subjects";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";

async function SubjectsContent() {
  const auth = await getAuthenticatedProfile();
  if (!auth) {
    redirect("/login");
  }

  let subjects: SubjectWithStats[] = [];
  let loadError: string | null = null;

  try {
    const supabase = await createSupabaseServerClient();
    subjects = await listSubjectsWithStats(supabase, auth.user.id);
  } catch (error) {
    loadError =
      error instanceof Error ? error.message : "Failed to load subjects.";
  }

  return <SubjectsView initialSubjects={subjects} loadError={loadError} />;
}

export default function SubjectsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SubjectsContent />
    </Suspense>
  );
}
