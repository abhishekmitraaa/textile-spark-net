import { useEffect, type RefObject } from "react";

/**
 * Publishes an element's height as a CSS variable on <html> while it's mounted, so other fixed or
 * sticky things can make room for it:
 *   --bottom-nav-h    the phone's bottom bar (MobileBottomNav); 0 on desktop, where it's hidden
 *   --pinned-bar-h    a page's own bar pinned above it (Post Your Requirement's Continue)
 * The variable is removed on unmount, so `var(--name, 0px)` falls back to nothing.
 *
 * The height comes from the ResizeObserver's own entry, never `offsetHeight`, and the variable is written only when it
 * changes (performance audit 2026-11-29, Notifications profile): reading `offsetHeight` right after a render forced a
 * layout of the whole page, and every write to a variable on <html> restyles every element. The observer reports the
 * first size after layout and before the frame is painted, so the bar never shows unpublished.
 */
export function usePublishedHeight(ref: RefObject<HTMLElement>, name: `--${string}`) {
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const root = document.documentElement;
    let last = "";
    const ro = new ResizeObserver((entries) => {
      const e = entries[entries.length - 1];
      const box = e.borderBoxSize?.[0];
      // offsetHeight's value: the border-box height, rounded (a hidden element reports 0 either way).
      const h = Math.round(box ? box.blockSize : e.target.getBoundingClientRect().height);
      const v = `${h}px`;
      if (v === last) return;
      last = v;
      root.style.setProperty(name, v);
    });
    ro.observe(el, { box: "border-box" });
    return () => {
      ro.disconnect();
      root.style.removeProperty(name);
    };
  }, [ref, name]);
}
