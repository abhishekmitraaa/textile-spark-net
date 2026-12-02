import {
  createContext, lazy, Suspense, useContext, useEffect, useRef, useState,
  type ReactNode, type Ref, type RefObject,
} from "react";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useBackCloses } from "@/hooks/useBackCloses";
import { usePhoneSheet } from "@/hooks/usePhoneSheet";
import { useVisibleViewport } from "@/hooks/useVisibleViewport";
import { cn } from "@/lib/utils";

// ─────────────────────────────────────────────────────────────
// A pop-up that is a real bottom sheet on a phone and today's centred dialog on a wide screen (2026-12-02: Save and
// Share "looked like desktop pop-ups" — a restyled dialog still popped in with a zoom, had a corner X, no handle and
// no swipe).
//
// ON A PHONE (usePhoneSheet) it is a vaul drawer: slides up, a grab handle, swipe down to close, held above the
// keyboard, 16 px fields. No corner X: a sheet without a Cancel button of its own asks its header for `close`.
//
// BACK closes it (claude.md, review M-29): the caller's useOverlayState / useBackCloses, or `backCloses` here when
// the caller has neither. Never both: that would put two history entries under one sheet.
//
// Nothing is mounted until it first opens, and the drawer's code loads then (phone speed): a laptop never loads it.
// ─────────────────────────────────────────────────────────────

const PhoneContext = createContext(false);

/** True inside a sheet drawn as a phone's bottom sheet. */
export const useInPhoneSheet = () => useContext(PhoneContext);

interface DrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dismissible: boolean;
  contentRef: Ref<HTMLDivElement>;
  contentProps: Record<string, unknown>;
  children: ReactNode;
}

const PhoneDrawer = lazy(() =>
  import("@/components/ui/drawer").then(({ Drawer, DrawerContent }) => ({
    default: function PhoneDrawer({ open, onOpenChange, dismissible, contentRef, contentProps, children }: DrawerProps) {
      return (
        <Drawer
          open={open}
          onOpenChange={onOpenChange}
          dismissible={dismissible}
          shouldScaleBackground={false}
          // The sheet is placed above the keyboard here (useVisibleViewport); vaul's own resizing fought it.
          repositionInputs={false}
          // The page stays where it is, as under a dialog: vaul's iOS body pinning scrolls it back on close,
          // which fights the history entry Back closes the sheet with.
          noBodyStyles
        >
          <DrawerContent ref={contentRef} {...contentProps}>{children}</DrawerContent>
        </Drawer>
      );
    },
  })),
);

export interface PhoneSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
  /** Classes for the box, in both shapes. */
  className?: string;
  /** Classes for the wide screen's dialog only, e.g. its width. */
  dialogClassName?: string;
  /** Opened over a full-screen layer (the Video Close-Ups viewer, z-[80]). */
  aboveFullscreen?: boolean;
  /** Back closes it: pass only when the caller's open state isn't already wired (useOverlayState / useBackCloses). */
  backCloses?: boolean;
  /** False while something is being sent: no swipe, outside tap or Escape closes it. */
  dismissible?: boolean;
  /** The header has no description. */
  noDescription?: boolean;
  /** Focused when it opens. Without it a dialog focuses its first control, a phone sheet only itself. */
  initialFocusRef?: RefObject<HTMLElement>;
  /** A name other than the title's. */
  "aria-label"?: string;
  "data-testid"?: string;
}

export function PhoneSheet(props: PhoneSheetProps) {
  const [opened, setOpened] = useState(props.open);
  if (props.open && !opened) setOpened(true);
  // Once opened it stays, so it closes with its own animation.
  return opened || props.open ? <OpenedSheet {...props} /> : null;
}

function OpenedSheet({
  open, onOpenChange, children, className, dialogClassName, aboveFullscreen = false, backCloses = false,
  dismissible = true, noDescription = false, initialFocusRef, "aria-label": label, "data-testid": testId,
}: PhoneSheetProps) {
  const phone = usePhoneSheet();
  const viewport = useVisibleViewport();
  const keyboard = viewport?.keyboard ?? 0;
  const contentRef = useRef<HTMLDivElement>(null);
  useBackCloses(open, () => onOpenChange(false), backCloses);

  // The field being typed in stays in view while the keyboard opens and the sheet shrinks.
  useEffect(() => {
    const field = document.activeElement;
    if (phone && keyboard > 0 && field && contentRef.current?.contains(field)) field.scrollIntoView({ block: "nearest" });
  }, [phone, keyboard]);

  const change = (next: boolean) => {
    if (next || dismissible) onOpenChange(next);
  };

  const shared = {
    "data-testid": testId,
    ...(label ? { "aria-label": label, "aria-labelledby": undefined } : {}),
    ...(noDescription ? { "aria-describedby": undefined } : {}),
  };

  if (!phone) {
    return (
      <PhoneContext.Provider value={false}>
        <Dialog open={open} onOpenChange={change}>
          <DialogContent
            {...shared}
            overlayClassName={aboveFullscreen ? "z-[90]" : undefined}
            onOpenAutoFocus={(e) => {
              if (!initialFocusRef?.current) return;
              e.preventDefault();
              initialFocusRef.current.focus();
            }}
            className={cn("flex max-h-[85dvh] max-w-md flex-col gap-0 overflow-hidden p-0", aboveFullscreen && "z-[90]", className, dialogClassName)}
          >
            {children}
          </DialogContent>
        </Dialog>
      </PhoneContext.Provider>
    );
  }

  return (
    <PhoneContext.Provider value>
      <Suspense fallback={null}>
        <PhoneDrawer
          open={open}
          onOpenChange={change}
          dismissible={dismissible}
          contentRef={contentRef}
          contentProps={{
            ...shared,
            "data-phone-sheet": "",
            overlayClassName: cn("bg-black/60", aboveFullscreen && "z-[90]"),
            handleClassName: "mt-2.5 h-1 w-9 shrink-0 bg-gray-300",
            // Pinned to the top of the keyboard, and no taller than what's still visible.
            style: viewport && keyboard > 0 ? { bottom: keyboard, maxHeight: Math.max(240, viewport.height - 16) } : undefined,
            onOpenAutoFocus: (e: Event) => {
              e.preventDefault();
              const sheet = e.target as HTMLElement | null;
              // Focus moves into the sheet; to a field only where the caller asks, so the keyboard doesn't jump up.
              if (initialFocusRef?.current) initialFocusRef.current.focus({ preventScroll: true });
              else if (sheet && !sheet.contains(document.activeElement)) sheet.focus({ preventScroll: true });
            },
            className: cn(
              "mx-auto mt-0 max-h-[90dvh] w-full max-w-[640px] rounded-t-2xl border-x-0 border-b-0 pb-[env(safe-area-inset-bottom,0px)] focus:outline-none",
              // 16 px fields, so iOS doesn't zoom the page on focus (claude.md).
              "[&_input]:text-base [&_select]:text-base [&_textarea]:text-base",
              aboveFullscreen && "z-[90]",
              className,
            ),
          }}
        >
          {children}
        </PhoneDrawer>
      </Suspense>
    </PhoneContext.Provider>
  );
}

export function PhoneSheetHeader({
  title, description, descriptionHidden = false, close = false, className,
}: {
  title: ReactNode;
  description?: ReactNode;
  /** Read out, not shown. */
  descriptionHidden?: boolean;
  /** The sheet has no Cancel button of its own: a phone gets a text "Close" here (a dialog has its corner X). */
  close?: boolean;
  className?: string;
}) {
  const phone = useInPhoneSheet();
  return (
    <div className={cn("flex shrink-0 items-start gap-3 px-5", phone ? "pt-3" : "pr-12 pt-5", className)}>
      <div className="min-w-0 flex-1">
        <DialogTitle className="text-base font-bold leading-6 text-gray-900">{title}</DialogTitle>
        {description != null && (
          <DialogDescription className={descriptionHidden ? "sr-only" : "mt-0.5 break-words text-xs text-gray-500"}>
            {description}
          </DialogDescription>
        )}
      </div>
      {phone && close && (
        <DialogClose className="-mr-2 -mt-1 shrink-0 rounded-lg px-2 py-1.5 text-sm font-semibold text-gray-500 active:bg-gray-100">
          Close
        </DialogClose>
      )}
    </div>
  );
}

/** The part that scrolls when the sheet is taller than the screen allows. */
export function PhoneSheetBody({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4", className)}>{children}</div>;
}

/** The buttons, always in reach: right-aligned in a dialog, sharing the width on a phone. */
export function PhoneSheetFooter({ children, className }: { children: ReactNode; className?: string }) {
  const phone = useInPhoneSheet();
  return (
    <div
      className={cn(
        "flex shrink-0 justify-end gap-2 border-t border-gray-100 px-5 py-4",
        phone && "[&>button]:min-h-12 [&>button]:flex-1 [&>button]:justify-center",
        className,
      )}
    >
      {children}
    </div>
  );
}
