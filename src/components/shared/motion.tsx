"use client";

import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { cn } from "cn";

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  return reduced;
}

export function MotionProvider({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

function PathnameNotifier({
  onNavigate,
}: {
  onNavigate: (pathname: string) => void;
}) {
  const pathname = usePathname();
  const prevPathnameRef = useRef<string | null>(null);

  useEffect(() => {
    if (
      prevPathnameRef.current !== null &&
      prevPathnameRef.current !== pathname
    ) {
      onNavigate(pathname);
    }
    prevPathnameRef.current = pathname;
  }, [pathname, onNavigate]);

  return null;
}

/**
 * Lightweight GPU-only route entrance transition (< 180ms).
 * Keeps initial SSR mount unblocked so LCP paints immediately with zero layout shift.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  const [routeKey, setRouteKey] = useState("initial");

  return (
    <>
      <Suspense fallback={null}>
        <PathnameNotifier onNavigate={setRouteKey} />
      </Suspense>
      <div
        key={routeKey}
        className={routeKey === "initial" ? undefined : "nap39-page-enter"}
      >
        {children}
      </div>
    </>
  );
}

/**
 * Grid wrapper keeping exact layout geometry with zero JS animation overhead.
 */
export function StaggerGrid({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={className}>{children}</div>;
}

export function StaggerItem({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={className}>{children}</div>;
}

/**
 * GPU-only horizontal progress fill animated cleanly via CSS `scaleX` (zero layout shifts).
 */
export function AnimatedProgressBar({
  percent,
  trackClassName,
  barClassName,
}: {
  percent: number;
  trackClassName?: string;
  barClassName?: string;
}) {
  const clamped = Math.min(100, Math.max(0, Number.isFinite(percent) ? percent : 0));
  const ratio = clamped / 100;

  return (
    <div
      className={cn(
        "h-2 w-full overflow-hidden rounded-full bg-muted",
        trackClassName
      )}
    >
      <div
        style={{ transform: `scaleX(${ratio})`, transformOrigin: "left" }}
        className={cn(
          "h-full w-full rounded-full bg-primary transition-transform duration-300 ease-out motion-reduce:transition-none",
          barClassName
        )}
      />
    </div>
  );
}

/**
 * Smooth numeric count-up for XP and streak counters (`tabular-nums`, SSR-safe).
 */
export function AnimatedNumber({
  value,
  format,
  className,
}: {
  value: number;
  format?: (n: number) => string;
  className?: string;
}) {
  const reducedMotion = usePrefersReducedMotion();
  const target = Number.isFinite(value) ? Math.round(value) : 0;
  const [displayValue, setDisplayValue] = useState(target);
  const currentRef = useRef(target);

  useEffect(() => {
    if (reducedMotion) {
      currentRef.current = target;
      return;
    }

    const from =
      currentRef.current === target && target > 0
        ? Math.max(0, Math.round(target * 0.65))
        : currentRef.current;
    if (from === target) {
      return;
    }

    let rafId = 0;
    const duration = 220;
    const start = performance.now();

    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = Math.round(from + (target - from) * eased);
      currentRef.current = next;
      setDisplayValue(next);

      if (progress < 1) {
        rafId = requestAnimationFrame(step);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [target, reducedMotion]);

  const shown = reducedMotion ? target : displayValue;
  const text = format ? format(shown) : String(shown);
  return <span className={cn("tabular-nums", className)}>{text}</span>;
}
