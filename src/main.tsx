import { createRoot } from "react-dom/client";
import App, { firstReads } from "./App.tsx";
import "./styles/fonts.css";
import "./index.css";
import { getLang, loadCatalog, loadCoreCatalog } from "./lib/i18n";
import CORE_ROUTES from "./i18n/core-routes.json";
import { startClarity } from "./lib/analytics/clarity";
import { startWebVitals } from "./lib/analytics/webVitals";
import { installCdnFallback } from "./lib/imageCdn";
import { AppErrorBoundary } from "./components/AppErrorBoundary";
import { reloadOnceForNewDeploy } from "./lib/newDeploy";

// A picture Bunny's CDN can't serve is retried once from Supabase (src/lib/imageCdn.ts).
installCdnFallback();

// A lazily loaded page whose file a deploy replaced while this tab was open: Vite reports it here.
// Reload once to fetch the new files instead of failing the navigation (2026-10-18).
window.addEventListener("vite:preloadError", (event) => {
  if (reloadOnceForNewDeploy()) event.preventDefault();
});

// A Hindi or Gujarati session loads its catalogue before the first paint, so
// the page never flashes English. Capped, so a failed download can't hold the
// app back: it renders in English and translates if the catalogue arrives.
// A page in the first script (src/i18n/core-routes.json) needs only the core
// catalogue (~30 KB gzip instead of ~230 KB; performance audit 2026-11-29,
// R-6); the whole one follows straight after, before any other page can open.
const lang = getLang();
const path = window.location.pathname.replace(/\/+$/, "") || "/";
const coreOnly = lang !== "en" && (CORE_ROUTES as string[]).includes(path);
const catalogReady = Promise.race([
  coreOnly ? loadCoreCatalog(lang) : loadCatalog(lang),
  new Promise((r) => setTimeout(r, 3000)),
]);
if (coreOnly) void catalogReady.then(() => loadCatalog(lang));

// A drawn page (scripts/route-pages.mjs) shows itself with only the rules it needs and preloads the whole stylesheet
// (phone speed, 2026-12-01). Apply it before the app renders, so the app never appears unstyled. Any other page has
// the ordinary stylesheet link, and this is ready at once.
const appCss = document.querySelector<HTMLLinkElement>("link[data-app-css]");
const cssReady = new Promise<void>((resolve) => {
  if (!appCss) return resolve();
  appCss.onload = appCss.onerror = () => resolve();
  appCss.rel = "stylesheet";
  setTimeout(resolve, 10_000); // never hold the app back for good
});

// While the drawn first screen is showing, wait briefly for the reads its HTML started: they have usually arrived, and
// the page is then drawn once, with its data, instead of empty and again (phone speed, 2026-12-01). Any other visit
// renders at once, as before.
const drawn = document.getElementById("first-screen") !== null && !document.documentElement.classList.contains("no-first-screen");
const readsReady = drawn ? Promise.race([firstReads, new Promise((r) => setTimeout(r, 400))]) : Promise.resolve();

void Promise.all([catalogReady, cssReady, readsReady]).finally(() => {
  // The outer boundary catches what the in-app one can't (the providers around the router).
  createRoot(document.getElementById("root")!).render(<AppErrorBoundary><App /></AppErrorBoundary>);
});

// Microsoft Clarity: production builds with VITE_CLARITY_PROJECT_ID only, after the load event.
startClarity();

// Real visitors' page speed (performance audit 2026-11-29, R-3): production builds only, loaded after the load event.
startWebVitals();
