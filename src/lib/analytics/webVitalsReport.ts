// Loaded by webVitals.ts after the page has loaded; see that file for what is collected and why.
import { onCLS, onFCP, onINP, onLCP, onTTFB, type Metric } from "web-vitals";
import { getLang } from "@/lib/i18n";
import { routePattern } from "./routePattern";

type Row = {
  route: string;
  lang: string;
  side: "anon" | "signed_in";
  form: "phone" | "tablet" | "desktop";
  tier?: "low" | "mid" | "high";
  conn?: string;
  nav?: string;
  build?: string;
  lcp?: number;
  inp?: number;
  cls?: number;
  fcp?: number;
  ttfb?: number;
};

function signedIn(): boolean {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      if (/^sb-.+-auth-token$/.test(localStorage.key(i) ?? "")) return true;
    }
  } catch {
    /* storage unavailable */
  }
  return false;
}

function deviceTier(): Row["tier"] {
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const cores = navigator.hardwareConcurrency;
  if (!mem && !cores) return undefined;
  if ((mem && mem <= 2) || (cores && cores <= 4)) return "low";
  if ((mem ?? 8) >= 8 && (cores ?? 8) >= 8) return "high";
  return "mid";
}

function buildId(): string | undefined {
  const src = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/index-"]')?.src ?? "";
  const m = src.match(/\/assets\/(index-[A-Za-z0-9_-]{1,32})\.js/);
  return m?.[1];
}

export function report(landingPath: string): void {
  const w = window.innerWidth;
  const conn = (navigator as Navigator & { connection?: { effectiveType?: string } }).connection?.effectiveType;
  const row: Row = {
    route: routePattern(landingPath),
    lang: getLang(),
    side: signedIn() ? "signed_in" : "anon",
    form: w < 640 ? "phone" : w < 1024 ? "tablet" : "desktop",
    tier: deviceTier(),
    conn: conn && ["slow-2g", "2g", "3g", "4g"].includes(conn) ? conn : undefined,
    build: buildId(),
  };
  let sent = false;
  const take = (key: "lcp" | "inp" | "cls" | "fcp" | "ttfb") => (m: Metric) => {
    row[key] = key === "cls" ? Math.round(m.value * 10000) / 10000 : Math.round(m.value);
    row.nav ??= m.navigationType;
  };
  onLCP(take("lcp"));
  onINP(take("inp"));
  onCLS(take("cls"));
  onFCP(take("fcp"));
  onTTFB(take("ttfb"));

  // One row per page load, when the tab is hidden or closed. Registered after web-vitals' own listeners, so the
  // final LCP, INP and CLS are in the row; the microtask lets any callback they defer land first.
  const send = () => {
    if (sent) return;
    if (row.lcp === undefined && row.inp === undefined && row.cls === undefined && row.fcp === undefined && row.ttfb === undefined) return;
    sent = true;
    const body = JSON.stringify(row);
    try {
      if (!navigator.sendBeacon?.("/api/web-vitals", new Blob([body], { type: "text/plain" }))) {
        void fetch("/api/web-vitals", { method: "POST", body, keepalive: true, headers: { "Content-Type": "text/plain" } })
          .catch(() => undefined);
      }
    } catch {
      /* telemetry is never load-bearing */
    }
  };
  const onHide = () => {
    if (document.visibilityState === "hidden") queueMicrotask(send);
  };
  document.addEventListener("visibilitychange", onHide);
  window.addEventListener("pagehide", () => queueMicrotask(send));
}
