import type { ToastVariant } from "@/components/shared/toast-provider";
import type { UnlockedAchievementSummary } from "@/lib/gamification";

type ShowToastFn = (toast: {
  variant: ToastVariant;
  title: string;
  description?: string;
}) => void;

export function notifyUnlockedAchievements(
  showToast: ShowToastFn,
  unlocked: UnlockedAchievementSummary[] | undefined
): void {
  if (!unlocked || unlocked.length === 0) return;

  for (const ach of unlocked) {
    showToast({
      variant: "success",
      title: `Achievement Unlocked: ${ach.title}`,
      description: `${ach.description} (+${ach.xpReward} XP)`,
    });
  }
}
