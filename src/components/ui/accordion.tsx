import * as React from "react";
import { ChevronDown } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * The FAQ accordion, without Radix (performance audit 2026-11-29, /seller profile).
 *
 * Radix's collapsible measured every answer's height when it mounted, closed ones too, and reset its styles around
 * each measurement, so a list of 10 FAQs arriving while the page was still settling forced 10 full-page layouts: on
 * /seller at 4× CPU that was ~700 ms of the main thread. This keeps the same API (Accordion type="single" collapsible,
 * AccordionItem value, AccordionTrigger, AccordionContent), the same markup (h3 > button[data-state] with
 * aria-expanded / aria-controls, a region per answer), the same classes and chevron, and the arrow / Home / End keys.
 * An answer opens with a CSS grid-rows transition, which needs no measurement; a closed answer is inert.
 */

type AccordionContextValue = { open: string | null; toggle: (value: string) => void };
const AccordionContext = React.createContext<AccordionContextValue | null>(null);
type ItemContextValue = { value: string; open: boolean; triggerId: string; contentId: string };
const ItemContext = React.createContext<ItemContextValue | null>(null);

type AccordionProps = Omit<React.HTMLAttributes<HTMLDivElement>, "defaultValue" | "onChange"> & {
  /** Only "single" is used in this app: one answer open at a time. */
  type?: "single";
  /** Whether the open item closes again on a second tap. */
  collapsible?: boolean;
  defaultValue?: string;
  value?: string;
  onValueChange?: (value: string) => void;
};

const Accordion = React.forwardRef<HTMLDivElement, AccordionProps>(
  ({ type: _type, collapsible = false, defaultValue, value, onValueChange, onKeyDown, ...props }, ref) => {
    const [inner, setInner] = React.useState<string | null>(defaultValue ?? null);
    const open = value !== undefined ? value || null : inner;
    const toggle = React.useCallback(
      (v: string) => {
        const next = open === v ? (collapsible ? null : v) : v;
        if (value === undefined) setInner(next);
        onValueChange?.(next ?? "");
      },
      [open, collapsible, value, onValueChange],
    );
    const ctx = React.useMemo(() => ({ open, toggle }), [open, toggle]);

    // Up / Down / Home / End move between this accordion's triggers, as Radix's did.
    const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
      onKeyDown?.(e);
      if (e.defaultPrevented) return;
      const target = e.target as HTMLElement;
      if (!target.matches("[data-accordion-trigger]")) return;
      const root = e.currentTarget;
      const triggers = Array.from(root.querySelectorAll<HTMLButtonElement>("[data-accordion-trigger]:not([disabled])")).filter(
        (b) => b.closest("[data-accordion-root]") === root,
      );
      const i = triggers.indexOf(target as HTMLButtonElement);
      let next = -1;
      if (e.key === "ArrowDown") next = (i + 1) % triggers.length;
      else if (e.key === "ArrowUp") next = (i - 1 + triggers.length) % triggers.length;
      else if (e.key === "Home") next = 0;
      else if (e.key === "End") next = triggers.length - 1;
      if (next >= 0) {
        e.preventDefault();
        triggers[next].focus();
      }
    };

    return (
      <AccordionContext.Provider value={ctx}>
        <div ref={ref} data-accordion-root="" data-orientation="vertical" onKeyDown={handleKeyDown} {...props} />
      </AccordionContext.Provider>
    );
  },
);
Accordion.displayName = "Accordion";

type AccordionItemProps = React.HTMLAttributes<HTMLDivElement> & { value: string };

const AccordionItem = React.forwardRef<HTMLDivElement, AccordionItemProps>(({ className, value, ...props }, ref) => {
  const acc = React.useContext(AccordionContext);
  const id = React.useId();
  const open = acc?.open === value;
  const item = React.useMemo(
    () => ({ value, open, triggerId: `${id}-trigger`, contentId: `${id}-content` }),
    [value, open, id],
  );
  return (
    <ItemContext.Provider value={item}>
      <div ref={ref} data-state={open ? "open" : "closed"} className={cn("border-b", className)} {...props} />
    </ItemContext.Provider>
  );
});
AccordionItem.displayName = "AccordionItem";

const AccordionTrigger = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement>>(
  ({ className, children, onClick, ...props }, ref) => {
    const acc = React.useContext(AccordionContext);
    const item = React.useContext(ItemContext);
    const state = item?.open ? "open" : "closed";
    return (
      <h3 className="flex" data-state={state}>
        <button
          ref={ref}
          type="button"
          id={item?.triggerId}
          aria-controls={item?.contentId}
          aria-expanded={item?.open ?? false}
          data-state={state}
          data-accordion-trigger=""
          onClick={(e) => {
            onClick?.(e);
            if (!e.defaultPrevented && item) acc?.toggle(item.value);
          }}
          className={cn(
            "flex flex-1 items-center justify-between py-4 font-medium transition-all hover:underline [&[data-state=open]>svg]:rotate-180",
            className,
          )}
          {...props}
        >
          {children}
          <ChevronDown className="h-4 w-4 shrink-0 transition-transform duration-200" />
        </button>
      </h3>
    );
  },
);
AccordionTrigger.displayName = "AccordionTrigger";

const AccordionContent = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, children, ...props }, ref) => {
    const item = React.useContext(ItemContext);
    const open = item?.open ?? false;
    // An answer is rendered the first time it opens, as Radix rendered only open answers: ten closed answers laid
    // out on load would cost what the measuring did. It grows from 0fr to 1fr on the next frame, so the transition
    // plays; once rendered it stays, so closing animates too.
    const [rendered, setRendered] = React.useState(open);
    const [expanded, setExpanded] = React.useState(open);
    React.useEffect(() => {
      if (!open) {
        setExpanded(false);
        return;
      }
      setRendered(true);
      const raf = requestAnimationFrame(() => setExpanded(true));
      return () => cancelAnimationFrame(raf);
    }, [open]);
    return (
      <div
        ref={ref}
        id={item?.contentId}
        role="region"
        aria-labelledby={item?.triggerId}
        data-state={open ? "open" : "closed"}
        // A closed answer can't take focus or be read out; `inert` is passed as a plain attribute (React 18).
        {...(open ? {} : { inert: "", "aria-hidden": true })}
        className="grid text-sm transition-[grid-template-rows] duration-200 ease-out"
        style={{ gridTemplateRows: expanded ? "1fr" : "0fr" }}
        {...props}
      >
        <div className="overflow-hidden">
          {rendered && <div className={cn("pb-4 pt-0", className)}>{children}</div>}
        </div>
      </div>
    );
  },
);
AccordionContent.displayName = "AccordionContent";

export { Accordion, AccordionItem, AccordionTrigger, AccordionContent };
