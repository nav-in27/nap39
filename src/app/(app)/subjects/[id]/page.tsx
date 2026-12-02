import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SubjectDetailView } from "@/components/subjects/subject-detail-view";
import { EmptyState } from "@/components/shared/empty-state";
import { PageSkeleton } from "@/components/shared/page-skeleton";
import { Button } from "@/components/ui/button";
import {
  getAuthenticatedUser,
  isMissingDatabaseSchemaError,
} from "@/lib/db/profile";
import { uuidParamSchema } from "@/lib/db/schemas";
import { getSubjectDetail } from "@/lib/db/subjects";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";

type PageProps = {
  params: Promise<{ id: string }>;
};

async function SubjectDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [user, { id }] = await Promise.all([getAuthenticatedUser(), params]);
  if (!user) {
    redirect("/login");
  }

  const parsedId = uuidParamSchema.safeParse(id);
  if (!parsedId.success) {
    return (
      <div className="space-y-4">
        <EmptyState
          title="Invalid subject URL"
          description="The requested subject ID is not valid."
        />
        <Button render={<Link href="/subjects" />} variant="outline">
          Back to Subjects
        </Button>
      </div>
    );
  }

  let detail = null;
  try {
    const supabase = await createSupabaseServerClient();
    detail = await getSubjectDetail(supabase, user.id, parsedId.data);
  } catch (error) {
    if (isMissingDatabaseSchemaError(error)) {
      return (
        <Button render={<Link href="/" />} variant="outline">
          Back to Dashboard
        </Button>
      );
    }
    throw error;
  }

  if (!detail) {
    return (
      <div className="space-y-4">
        <EmptyState
          title="Subject not found"
          description="This subject does not exist or belongs to a different account."
        />
        <Button render={<Link href="/subjects" />} variant="outline">
          Back to Subjects
        </Button>
      </div>
    );
  }

  return (
    <SubjectDetailView
      initialSubject={detail.subject}
      initialUnits={detail.units}
      initialTopics={detail.topics}
    />
  );
}

export default function SubjectDetailPage({ params }: PageProps) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SubjectDetailContent params={params} />
    </Suspense>
  );
}
