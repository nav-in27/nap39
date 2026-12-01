import { cn } from "cn";
import type { BadgeTone } from "@/lib/mock";

const toneClasses: Record<BadgeTone, string> = {
  neutral: "bg-secondary text-secondary-foreground border-border/60",
  dark: "bg-primary text-primary-foreground border-transparent",
  sage: "bg-tone-sage text-tone-sage-foreground border-transparent",
  amber: "bg-tone-amber text-tone-amber-foreground border-transparent",
  crimson: "bg-tone-crimson text-tone-crimson-foreground border-transparent",
  outline: "bg-card text-foreground border-border",
};

interface StatusBadgeProps {
  label: string;
  tone?: BadgeTone;
  dot?: boolean;
  className?: string;
}

export function StatusBadge({
  label,
  tone = "neutral",
  dot = false,
  className,
}: StatusBadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap",
        toneClasses[tone],
        className
      )}
    >
      {dot && (
        <span className="size-1.5 rounded-full bg-current opacity-85" aria-hidden="true" />
      )}
      {label}
    </span>
  );
}
