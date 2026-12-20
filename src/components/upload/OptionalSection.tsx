import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * A part of the listing form that can wait, closed until it is tapped (Mitra, 2026-12-20: with every question open the
 * form felt compulsory and endless). Says it is optional, and how many answers are in it once there are some.
 */
export function OptionalSection({ title, hint, filled = 0, defaultOpen = false, className, children }: {
  title: string;
  hint?: string;
  /** Answers given inside, shown while closed so nothing looks lost. */
  filled?: number;
  defaultOpen?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className={cn("rounded-xl border border-border bg-card", className)}>
      <h3>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-3 p-4 text-left lg:px-6"
      >
        <span className="min-w-0">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-base font-semibold text-card-foreground">{title}</span>
            <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">Optional</span>
            {filled > 0 && (
              <span className="rounded-full bg-accent/10 px-2 py-0.5 text-[11px] font-semibold text-accent">{`${filled} added`}</span>
            )}
          </span>
          {hint && <span className="mt-0.5 block text-xs text-muted-foreground">{hint}</span>}
        </span>
        <ChevronDown className={cn("h-5 w-5 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      </h3>
      {open && <div className="border-t border-border p-4 lg:p-6">{children}</div>}
    </section>
  );
}
