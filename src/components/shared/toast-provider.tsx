"use client";

import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from "react";
import { AnimatePresence, m, useReducedMotion } from "framer-motion";
import { AlertCircle, CheckCircle2, Info, Trophy, X } from "lucide-react";
import { cn } from "cn";

export type ToastVariant = "success" | "error" | "info";

export type ToastMessage = {
  id: string;
  variant: ToastVariant;
  title: string;
  description?: string;
  achievement?: boolean;
};

type ShowToastInput = Omit<ToastMessage, "id">;

type ToastContextValue = {
  showToast: (toast: ShowToastInput) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);
const TOAST_EASE = [0.22, 1, 0.36, 1] as const;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const reducedMotion = useReducedMotion();

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback(
    (input: ShowToastInput) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      setToasts((prev) => [...prev.slice(-3), { ...input, id }]);
      setTimeout(() => {
        dismissToast(id);
      }, input.achievement ? 5200 : 4200);
    },
    [dismissToast]
  );

  return (
    <ToastContext value={{ showToast }}>
      {children}
      <div
        aria-live="polite"
        aria-label="Notifications"
        className="pointer-events-none fixed right-4 bottom-20 z-50 flex w-full max-w-sm flex-col gap-2 sm:bottom-5"
      >
        <AnimatePresence mode="popLayout" initial={false}>
          {toasts.map((toast) => (
            <m.div
              key={toast.id}
              initial={
                reducedMotion
                  ? { opacity: 0 }
                  : { opacity: 0, y: 12, scale: 0.96 }
              }
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={
                reducedMotion
                  ? { opacity: 0 }
                  : { opacity: 0, x: 16, scale: 0.96 }
              }
              transition={{ duration: reducedMotion ? 0.14 : 0.22, ease: TOAST_EASE }}
              role={toast.variant === "error" ? "alert" : "status"}
              className={cn(
                "pointer-events-auto flex items-start gap-2.5 rounded-2xl border bg-card p-3.5 shadow-lg",
                toast.achievement
                  ? "border-amber-700/35 bg-surface-warm"
                  : toast.variant === "success"
                    ? "border-tone-sage-foreground/25"
                    : toast.variant === "error"
                      ? "border-destructive/35"
                      : "border-border"
              )}
            >
              {toast.achievement ? (
                <m.span
                  initial={reducedMotion ? { opacity: 0 } : { scale: 0.55, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ duration: reducedMotion ? 0.12 : 0.25, ease: TOAST_EASE }}
                  className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground"
                >
                  <Trophy className="size-3.5" />
                </m.span>
              ) : toast.variant === "success" ? (
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-tone-sage-foreground" />
              ) : toast.variant === "error" ? (
                <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
              ) : (
                <Info className="mt-0.5 size-4 shrink-0 text-foreground" />
              )}
              <div className="min-w-0 flex-1 text-xs">
                <p className="font-semibold">{toast.title}</p>
                {toast.description && (
                  <p className="mt-0.5 text-muted-foreground">
                    {toast.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismissToast(toast.id)}
                className="rounded-lg p-1 text-muted-foreground transition-colors hover:bg-muted"
              >
                <X className="size-3.5" />
              </button>
            </m.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within ToastProvider");
  }
  return ctx;
}
