// The route pattern a page view is recorded under (performance audit 2026-11-29, R-3; webVitalsReport.ts).
import { rewrites } from "../../../vercel.json";

/** The app's routes, from the SPA rewrites `npm run routes:sync` keeps equal to App.tsx. */
const ROUTES: string[][] = rewrites
  .filter((r) => r.destination === "/index.html")
  .map((r) => r.source.split("/").filter(Boolean));

/**
 * A path's route pattern: `/product/ffe4…` → `/product/:id`. A path that isn't one of the app's routes is "(other)",
 * so nothing a visitor typed into an address is ever stored. Exact routes win over ones with a parameter.
 */
export function routePattern(pathname: string): string {
  const segs = pathname.split(/[?#]/)[0].split("/").filter(Boolean);
  if (segs.length === 0) return "/";
  const same = ROUTES.filter((r) => r.length === segs.length);
  const exact = same.find((r) => r.every((s, i) => s === segs[i]));
  if (exact) return "/" + exact.join("/");
  const param = same.find((r) => r.every((s, i) => s.startsWith(":") || s === segs[i]));
  return param ? "/" + param.join("/") : "(other)";
}
