const WARM_CONFETTI_COLORS = [
  "#27241f",
  "#4e5a3b",
  "#8a6826",
  "#d97706",
  "#65a30d",
];

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return true;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Fires a lightweight confetti burst anchored at the clicked Done button.
 * Dynamically imports `canvas-confetti` only when triggered and respects `prefers-reduced-motion`.
 */
export async function fireDoneButtonConfetti(
  originElement?: HTMLElement | null
): Promise<void> {
  if (prefersReducedMotion()) return;

  try {
    const { default: confetti } = await import("canvas-confetti");
    let origin = { x: 0.5, y: 0.6 };

    if (originElement && typeof originElement.getBoundingClientRect === "function") {
      const rect = originElement.getBoundingClientRect();
      if (rect.width > 0 && window.innerWidth > 0 && window.innerHeight > 0) {
        origin = {
          x: Math.min(0.95, Math.max(0.05, (rect.left + rect.width / 2) / window.innerWidth)),
          y: Math.min(0.95, Math.max(0.05, (rect.top + rect.height / 2) / window.innerHeight)),
        };
      }
    }

    await confetti({
      particleCount: 36,
      spread: 58,
      startVelocity: 28,
      ticks: 65,
      scalar: 0.85,
      origin,
      colors: WARM_CONFETTI_COLORS,
      disableForReducedMotion: true,
    });
  } catch {
    // Non-critical visual enhancement; silently ignore if canvas is unavailable.
  }
}

/**
 * Fires a larger celebratory dual-corner confetti burst when all sessions of a day are completed.
 * Skipped automatically when the user prefers reduced motion.
 */
export async function fireDayCompleteCelebration(): Promise<void> {
  if (prefersReducedMotion()) return;

  try {
    const { default: confetti } = await import("canvas-confetti");
    const common = {
      particleCount: 55,
      spread: 78,
      startVelocity: 38,
      ticks: 95,
      scalar: 0.95,
      colors: WARM_CONFETTI_COLORS,
      disableForReducedMotion: true,
    };

    void confetti({
      ...common,
      angle: 60,
      origin: { x: 0.16, y: 0.72 },
    });

    setTimeout(() => {
      void confetti({
        ...common,
        angle: 120,
        origin: { x: 0.84, y: 0.72 },
      });
    }, 120);
  } catch {
    // Non-critical visual enhancement.
  }
}
