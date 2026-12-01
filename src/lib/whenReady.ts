/**
 * Runs `fn` once: when the page has loaded and the browser is idle, or at the first tap or key press if that comes
 * sooner (phone speed, 2026-12-01). For code a page doesn't need to show itself but needs soon after: the animation
 * engine, the toaster.
 */
export function whenIdleOrTouched(fn: () => void): void {
  if (typeof window === "undefined") return;
  let done = false;
  const run = () => {
    if (done) return;
    done = true;
    window.removeEventListener("pointerdown", run, true);
    window.removeEventListener("keydown", run, true);
    fn();
  };
  window.addEventListener("pointerdown", run, { capture: true, passive: true });
  window.addEventListener("keydown", run, true);
  const idle = () => {
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number })
      .requestIdleCallback;
    if (ric) ric(run, { timeout: 3000 });
    else setTimeout(run, 1000);
  };
  if (document.readyState === "complete") idle();
  else window.addEventListener("load", idle, { once: true });
}
