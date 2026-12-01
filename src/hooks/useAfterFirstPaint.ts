import { useEffect, useState } from "react";
import { entrancesOn } from "@/lib/entrance";

/**
 * False for the first paint of the page Cosora was opened on, then true: for the parts of a long page below the first
 * screen (phone speed, 2026-12-01). The first screen is drawn on its own, so its photo shows sooner; the rest follows
 * at once. Moving around the app draws each page whole, as before.
 *
 * Not a transition, on purpose: React then builds the cards' <img loading="lazy"> over several turns before they are
 * on the page, and Chrome fetches such images straight away (measured: 290 KB of photos on a product page, not 167).
 *
 * `shown`: the page's content is on screen. False while it shows a loading state, which doesn't count as the paint.
 *
 * An effect that watches an element in the part that follows needs this value in its dependencies: the element isn't
 * there on the first run.
 */
export function useAfterFirstPaint(shown: boolean): boolean {
  const [ready, setReady] = useState(entrancesOn);
  useEffect(() => {
    if (ready || !shown) return;
    let timer = 0;
    // After the next frame has been painted. A hidden tab paints nothing, so the timer alone must do there.
    const frame = requestAnimationFrame(() => { timer = window.setTimeout(show, 0); });
    const fallback = window.setTimeout(show, 1000);
    function show() { setReady(true); }
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      window.clearTimeout(fallback);
    };
  }, [ready, shown]);
  return ready;
}
