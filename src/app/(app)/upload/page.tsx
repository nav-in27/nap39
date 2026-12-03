import { Suspense } from "react";
import { redirect } from "next/navigation";
import { UploadView } from "@/components/upload/upload-view";
import { PageSkeleton } from "@/components/shared/page-skeleton";
import { getCachedSubjectsWithStats } from "@/lib/db/cached-reads";
import {
  getAuthenticatedUser,
  isMissingDatabaseSchemaError,
} from "@/lib/db/profile";
import { type SubjectWithStats } from "@/lib/db/subjects";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { uploadData } from "@/lib/mock";

async function UploadContent() {
  const user = await getAuthenticatedUser();
  if (!user) {
    redirect("/login");
  }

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
    <UploadView
      userId={user.id}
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
