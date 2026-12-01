import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { PageSkeleton } from "@/components/shared/page-skeleton";
import { TopicStudyStudio } from "@/components/study/topic-study-studio";
import { getAuthenticatedProfile } from "@/lib/db/profile";
import { getTopicStudyBundle } from "@/lib/db/revisions";
import { uuidParamSchema } from "@/lib/db/schemas";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";

type PageProps = {
  params: Promise<{ topicId: string }>;
};

async function StudyTopicContent({ params }: PageProps) {
  const auth = await getAuthenticatedProfile();
  if (!auth) {
    redirect("/login");
  }

  if (auth.schemaMissing) {
    return null;
  }

  const { topicId } = await params;
  const parsedId = uuidParamSchema.safeParse(topicId);
  if (!parsedId.success) {
    notFound();
  }

  const supabase = await createSupabaseServerClient();
  const bundle = await getTopicStudyBundle(
    supabase,
    auth.user.id,
    parsedId.data
  );

  if (!bundle) {
    notFound();
  }

  return <TopicStudyStudio bundle={bundle} />;
}

export default function StudyTopicPage({ params }: PageProps) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <StudyTopicContent params={params} />
    </Suspense>
  );
}
