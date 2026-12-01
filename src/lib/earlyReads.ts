// Reads started by the page's HTML, before the app's script has arrived (phone speed, 2026-12-01).
//
// The build writes each route's first public reads into that route's HTML (scripts/route-pages.mjs), recorded by
// running the app's own prefetchRouteData(), so the addresses can't drift from the app's. The inline script in
// index.html starts them for signed-out visitors and keeps the answers in `window.__cosoraEarly`, by address. The
// app's own requests then take them from here instead of asking again. Each answer is used once, and only while the
// page is loading, so a later refresh always asks for fresh data.

declare global {
  interface Window {
    __cosoraEarly?: Record<string, Promise<Response>>;
  }
}

const VALID_MS = 15_000;

/** The early answer for this address, or null when the app should ask for it itself. Never rejects except on abort. */
export async function takeEarly(url: string, signal?: AbortSignal | null): Promise<Response | null> {
  const early = typeof window === "undefined" ? undefined : window.__cosoraEarly;
  const hit = early?.[url];
  if (!early || !hit) return null;
  delete early[url];
  if (performance.now() > VALID_MS) return null;
  const answer = hit.then((res) => (res.ok && !res.headers.get("x-public-data") ? res : null), () => null);
  if (!signal) return answer;
  return Promise.race([
    answer,
    new Promise<never>((_, reject) => {
      const stop = () => reject(new DOMException("The operation was aborted.", "AbortError"));
      if (signal.aborted) stop();
      else signal.addEventListener("abort", stop, { once: true });
    }),
  ]);
}
