"use client";

import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import {
  LazyMotion,
  MotionConfig,
  domAnimation,
  m,
  useReducedMotion,
} from "framer-motion";
import { cn } from "cn";

const EASE_OUT = [0.22, 1, 0.36, 1] as const;

export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <LazyMotion features={domAnimation} strict>
        {children}
      </LazyMotion>
    </MotionConfig>
  );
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
 * Lightweight transform + opacity route entrance transition (< 220ms).
 * Isolates `usePathname()` in a leaf so SSR never wraps or duplicates `{children}` inside a Suspense fallback.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  const reducedMotion = useReducedMotion();
  const [routeKey, setRouteKey] = useState("initial");

  return (
    <>
      <Suspense fallback={null}>
        <PathnameNotifier onNavigate={setRouteKey} />
      </Suspense>
      <m.div
        key={routeKey}
        initial={
          routeKey === "initial"
            ? false
            : reducedMotion
              ? { opacity: 0 }
              : { opacity: 0, y: 6 }
        }
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reducedMotion ? 0.12 : 0.2, ease: EASE_OUT }}
      >
        {children}
      </m.div>
    </>
  );
}

/**
 * Staggered list/grid wrapper using only transform & opacity cleanly under 300ms.
 */
export function StaggerGrid({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const reducedMotion = useReducedMotion();

  return (
    <m.div
      initial="hidden"
      animate="visible"
      variants={{
        hidden: {},
        visible: {
          transition: {
            staggerChildren: reducedMotion ? 0 : 0.03,
            delayChildren: 0,
          },
        },
      }}
      className={className}
    >
      {children}
    </m.div>
  );
}

export function StaggerItem({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const reducedMotion = useReducedMotion();

  return (
    <m.div
      variants={{
        hidden: reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 },
        visible: {
          opacity: 1,
          y: 0,
          transition: { duration: reducedMotion ? 0.14 : 0.22, ease: EASE_OUT },
        },
      }}
      className={className}
    >
      {children}
    </m.div>
  );
}

/**
 * GPU-only horizontal progress fill animated cleanly via `scaleX` (zero layout shifts).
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
  const reducedMotion = useReducedMotion();
  const clamped = Math.min(100, Math.max(0, Number.isFinite(percent) ? percent : 0));
  const ratio = clamped / 100;

  return (
    <div
      className={cn(
        "h-2 w-full overflow-hidden rounded-full bg-muted",
        trackClassName
      )}
    >
      <m.div
        initial={reducedMotion ? { scaleX: ratio } : { scaleX: 0 }}
        animate={{ scaleX: ratio }}
        transition={{ duration: reducedMotion ? 0 : 0.26, ease: EASE_OUT }}
        style={{ transformOrigin: "left" }}
        className={cn("h-full w-full rounded-full bg-primary", barClassName)}
      />
    </div>
  );
}

/**
 * Smooth 240ms numeric count-up for XP and streak counters (`tabular-nums`, SSR-safe).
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
  const reducedMotion = useReducedMotion();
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
    const duration = 260;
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
