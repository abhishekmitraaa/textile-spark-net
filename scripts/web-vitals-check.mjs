#!/usr/bin/env node
// node scripts/web-vitals-check.mjs — the rules for real visitors' page speed (performance audit 2026-11-29, R-3):
// a page view is recorded under its route PATTERN only (never an id, a query or an unknown path), and /api/web-vitals
// takes rows only from our own pages, with known fields only. Local only: nothing is sent anywhere.
import { build } from "esbuild";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const dir = mkdtempSync(path.join(tmpdir(), "web-vitals-check-"));
const load = async (entry, name) => {
  const outfile = path.join(dir, name);
  await build({ entryPoints: [entry], outfile, format: "esm", platform: "node", bundle: true, logLevel: "silent" });
  return import(pathToFileURL(outfile).href);
};
let fail = 0;
const eq = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fail++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` (got ${JSON.stringify(got)})`}`);
};
// The database's own rule for a route (web_vitals_ingest, migration 20261129120000): no digits, ":param" segments.
const DB_ROUTE = /^(\/([a-z_-]+|:[a-zA-Z]+))*\/?$|^\(other\)$/;
try {
  const { routePattern } = await load("src/lib/analytics/routePattern.ts", "route.mjs");
  const { cleanRow, fromOwnPage } = await load("api/web-vitals.ts", "api.mjs");
  eq("root", routePattern("/"), "/");
  eq("static", routePattern("/home/new-arrivals"), "/home/new-arrivals");
  eq("product id", routePattern("/product/ffe46099-1d2c-4b1a-9a7e-0c1b2d3e4f50"), "/product/:id");
  eq("store id", routePattern("/vendor/04d9d594-0000-0000-0000-000000000000"), "/vendor/:id");
  eq("query dropped", routePattern("/search/results?q=my+phone+9876543210"), "/search/results");
  eq("help guide slug", routePattern("/help/guides/how-to-post"), "/help/guides/:slug");
  eq("exact beats param", routePattern("/help/requests"), "/help/requests");
  eq("unknown path", routePattern("/someone@example.com/x"), "(other)");
  eq("too deep", routePattern("/product/x/y"), "(other)");
  const { rewrites } = (await import(pathToFileURL(path.resolve("vercel.json")).href, { with: { type: "json" } })).default;
  const bad = rewrites.filter((r) => r.destination.startsWith("/app-pages/")).map((r) => routePattern(r.source)).filter((p) => !DB_ROUTE.test(p));
  eq("every app route passes the database's rule", bad, []);
  eq("api: own page", fromOwnPage({ origin: "https://www.cosora.in" }), true);
  eq("api: referer", fromOwnPage({ referer: "https://cosora.in/terms" }), true);
  eq("api: other site", fromOwnPage({ origin: "https://evil.example" }), false);
  eq("api: lookalike", fromOwnPage({ origin: "https://cosora.in.evil.example" }), false);
  eq("api: no origin", fromOwnPage({}), false);
  eq("api: known fields only", cleanRow({ route: "/terms", lcp: 1200, email: "x@y.z", cls: 0.01 }), { route: "/terms", lcp: 1200, cls: 0.01 });
  eq("api: no route", cleanRow({ lcp: 1 }), null);
  eq("api: array", cleanRow([{ route: "/" }]), null);
  eq("api: long string dropped", cleanRow({ route: "/", lang: "x".repeat(81) }), { route: "/" });
  eq("api: NaN dropped", cleanRow({ route: "/", lcp: Number.NaN }), { route: "/" });
} finally {
  rmSync(dir, { recursive: true, force: true });
}
process.exit(fail ? 1 : 0);
