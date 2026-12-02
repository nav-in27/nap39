import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { PageSkeleton } from "@/components/shared/page-skeleton";
import { TopicStudyStudio } from "@/components/study/topic-study-studio";
import {
  getAuthenticatedUser,
  isMissingDatabaseSchemaError,
} from "@/lib/db/profile";
import { getTopicStudyBundle } from "@/lib/db/revisions";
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
  try {
    const supabase = await createSupabaseServerClient();
    bundle = await getTopicStudyBundle(supabase, user.id, parsedId.data);
  } catch (error) {
    if (isMissingDatabaseSchemaError(error)) {
      return null;
    }
    throw error;
  }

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
