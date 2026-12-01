import { HistoryView } from "@/components/history/history-view";
import { historyData } from "@/lib/mock";

export default function HistoryPage() {
  return <HistoryView data={historyData} />;
}
