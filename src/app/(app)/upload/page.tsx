import { Suspense } from "react";
import { redirect } from "next/navigation";
import { UploadView } from "@/components/upload/upload-view";
import { PageSkeleton } from "@/components/shared/page-skeleton";
import { getAuthenticatedProfile } from "@/lib/db/profile";
import { listSubjectsWithStats, type SubjectWithStats } from "@/lib/db/subjects";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { uploadData } from "@/lib/mock";

async function UploadContent() {
  const auth = await getAuthenticatedProfile();
  if (!auth) {
    redirect("/login");
  }

  let subjects: SubjectWithStats[] = [];
  let loadError: string | null = null;

  if (!auth.schemaMissing) {
    try {
      const supabase = await createSupabaseServerClient();
      subjects = await listSubjectsWithStats(supabase, auth.user.id);
    } catch (error) {
      loadError =
        error instanceof Error ? error.message : "Failed to load subjects.";
    }
  }

  return (
    <UploadView
      userId={auth.user.id}
      initialSubjects={subjects}
      template={uploadData}
      loadError={loadError}
    />
  );
}

export default function UploadPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <UploadContent />
    </Suspense>
  );
}
