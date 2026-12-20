import { useRef } from "react";
import { createPortal } from "react-dom";
import { usePublishedHeight } from "@/hooks/usePublishedHeight";
import { cn } from "@/lib/utils";

/**
 * A bar fixed to the bottom of the screen, above the phone's bottom bar (its height is measured into --bottom-nav-h, 0
 * on laptops, where it is hidden). Publishes its own height so the To-top button sits above it, and leaves a spacer so
 * the page's end isn't covered. Rendered into <body>: a step's slide animation is a transform, and a fixed element
 * inside a transformed parent moves with it instead of with the screen.
 *
 * Post Your Requirement's category step, and the listing form's category steps since 2026-12-20 (Mitra: picking a
 * category should bring Continue on screen, without scrolling to the end of the list).
 */
export function PinnedBar({ children, sidebar = false }: {
  children: React.ReactNode;
  /** On a seller page: from `lg` the bar starts after DashboardLayout's sidebar. */
  sidebar?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  usePublishedHeight(ref, "--pinned-bar-h");
  return (
    <>
      <div aria-hidden style={{ height: "calc(var(--pinned-bar-h, 0px) + 1rem)" }} />
      {createPortal(
        <div
          ref={ref}
          className={cn("fixed inset-x-0 z-40 border-t border-gray-200 bg-white/95 backdrop-blur", sidebar && "lg:left-64")}
          style={{ bottom: "var(--bottom-nav-h, 0px)" }}
        >
          {/* A little more room below on a phone: the bottom bar's raised button reaches into this bar. */}
          <div className={cn("mx-auto px-4 pb-4 pt-3 lg:pb-3", sidebar ? "lg:px-6" : "max-w-2xl")}>{children}</div>
        </div>,
        document.body,
      )}
    </>
  );
}
