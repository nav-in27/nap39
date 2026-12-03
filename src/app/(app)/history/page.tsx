import { Suspense } from "react";
import { redirect } from "next/navigation";
import { HistoryView } from "@/components/history/history-view";
import { PageSkeleton } from "@/components/shared/page-skeleton";
import { createEmptyHistoryData } from "@/lib/db/history";
import { getCachedHistoryData } from "@/lib/db/cached-reads";
import {
  getAuthenticatedUser,
  isMissingDatabaseSchemaError,
} from "@/lib/db/profile";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { formatUtcDateIso } from "@/lib/scheduler";

async function HistoryContent() {
  const user = await getAuthenticatedUser();
  if (!user) {
    redirect("/login");
  }

  const todayDate = formatUtcDateIso(new Date());
  let data = createEmptyHistoryData(todayDate);
  let loadError: string | null = null;

  try {
    const supabase = await createSupabaseServerClient();
    data = await getCachedHistoryData(supabase, user.id, todayDate);
  } catch (error) {
    if (!isMissingDatabaseSchemaError(error)) {
      loadError =
        error instanceof Error
          ? error.message
          : "Failed to load activity history.";
    }
  }

  return <HistoryView data={data} loadError={loadError} />;
}

export default function HistoryPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <HistoryContent />
    </Suspense>
  );
}
