// The page someone opens Cosora on shows its content at once (phone speed, 2026-12-01). Pages fade their sections in
// from see-through; on the first page that only hid text and photos a slow phone had already drawn. From the first
// tap, key press or move to another page, entrances play as they always have.

const firstPath = typeof window === "undefined" ? "" : window.location.pathname;
let started = false;

if (typeof window !== "undefined") {
  const start = () => { started = true; };
  window.addEventListener("pointerdown", start, { once: true, capture: true, passive: true });
  window.addEventListener("keydown", start, { once: true, capture: true });
}

/** Whether entrances play yet. Read while a page renders: the router has already changed the address by then. */
export function entrancesOn(): boolean {
  if (!started && typeof window !== "undefined" && window.location.pathname !== firstPath) started = true;
  return started;
}

/** framer-motion's `initial` for a page's entrance: false (no entrance) on the first page. */
export function entrance(): "hidden" | false {
  return entrancesOn() ? "hidden" : false;
}
