import { Suspense } from "react";
import { redirect } from "next/navigation";
import { HistoryView } from "@/components/history/history-view";
import { PageSkeleton } from "@/components/shared/page-skeleton";
import { createEmptyHistoryData, getUserHistoryData } from "@/lib/db/history";
import { getAuthenticatedProfile } from "@/lib/db/profile";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { formatUtcDateIso } from "@/lib/scheduler";

async function HistoryContent() {
  const auth = await getAuthenticatedProfile();
  if (!auth) {
    redirect("/login");
  }

  const todayDate = formatUtcDateIso(new Date());
  let data = createEmptyHistoryData(todayDate);
  let loadError: string | null = null;

  if (!auth.schemaMissing) {
    try {
      const supabase = await createSupabaseServerClient();
      data = await getUserHistoryData(supabase, auth.user.id, todayDate);
    } catch (error) {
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
