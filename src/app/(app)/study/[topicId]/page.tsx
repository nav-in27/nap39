import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { EmptyState } from "@/components/shared/empty-state";
import { StudyTopicSkeleton } from "@/components/shared/page-skeleton";
import { TopicStudyStudio } from "@/components/study/topic-study-studio";
import { Button } from "@/components/ui/button";
import { getCachedTopicStudyBundle } from "@/lib/db/cached-reads";
import {
  getAuthenticatedUser,
  isMissingDatabaseSchemaError,
} from "@/lib/db/profile";
import { uuidParamSchema } from "@/lib/db/schemas";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";

type PageProps = {
  params: Promise<{ topicId: string }>;
};

async function StudyTopicContent({ params }: PageProps) {
  const [user, { topicId }] = await Promise.all([getAuthenticatedUser(), params]);
  if (!user) {
    redirect("/login");
  }

  const parsedId = uuidParamSchema.safeParse(topicId);
  if (!parsedId.success) {
    notFound();
  }

  let bundle = null;
  let loadError: string | null = null;
  try {
    const supabase = await createSupabaseServerClient();
    bundle = await getCachedTopicStudyBundle(supabase, user.id, parsedId.data);
  } catch (error) {
    if (isMissingDatabaseSchemaError(error)) {
      return null;
    }
    loadError =
      error instanceof Error ? error.message : "Failed to load study topic.";
  }

  if (loadError) {
    return (
      <div className="space-y-4">
        <EmptyState
          title="Unable to load study topic"
          description={loadError}
        />
        <Button render={<Link href="/subjects" />} variant="outline">
          Back to Subjects
        </Button>
      </div>
    );
  }

  if (!bundle) {
    notFound();
  }

  return <TopicStudyStudio bundle={bundle} />;
}

export default function StudyTopicPage({ params }: PageProps) {
  return (
    <Suspense fallback={<StudyTopicSkeleton />}>
      <StudyTopicContent params={params} />
    </Suspense>
  );
}
