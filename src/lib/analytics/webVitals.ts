/**
 * Real visitors' page speed (performance audit 2026-11-29, R-3; speed plan 0.4 / D-4 "own table").
 *
 * After the window's load event, loads `webVitalsReport.ts` and the web-vitals library (~2 KB gzip, its own file:
 * nothing here adds to the first script beyond this stub). They measure this page load's LCP, INP, CLS, FCP and TTFB
 * and send one row when the tab is hidden, to /api/web-vitals, which stores it through web_vitals_ingest() (migration
 * 20261129120000). Cosora-Admin › System Health shows the 75th percentile per page.
 *
 * Production builds only; `VITE_WEB_VITALS=off` turns it off. Nobody is identified: the row holds the page's route
 * pattern (never an id or a query), the UI language, signed in or not, the form factor, a coarse device tier, the
 * connection type, the build and the five numbers. Telemetry is never load-bearing: every failure is swallowed.
 */
const ENABLED = import.meta.env.PROD && import.meta.env.VITE_WEB_VITALS !== "off";

export function startWebVitals(): void {
  if (!ENABLED || typeof window === "undefined") return;
  // The page this load opened, before any in-app navigation: the numbers belong to it.
  const landing = window.location.pathname;
  const begin = () => {
    void import("./webVitalsReport").then((m) => m.report(landing)).catch(() => undefined);
  };
  if (document.readyState === "complete") setTimeout(begin, 0);
  else window.addEventListener("load", () => setTimeout(begin, 0), { once: true });
}
