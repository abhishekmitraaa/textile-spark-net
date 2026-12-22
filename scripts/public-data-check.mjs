#!/usr/bin/env node
// node scripts/public-data-check.mjs — the rules of the signed-out edge cache (speed plan 4.1): what the app sends
// to /api/public-data (src/lib/publicData.ts) and what the function passes (api/public-data.ts). A signed-in request,
// a write, a count and analytics must never be proxied; only listed reads with plain arguments may pass. Signed-out
// search (`search_products`) passes since 2026-11-29; the search ads and the trending terms' events still go direct.
import { build } from "esbuild";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const dir = mkdtempSync(path.join(tmpdir(), "public-data-check-"));
const load = async (entry, name) => {
  const outfile = path.join(dir, name);
  await build({ entryPoints: [entry], outfile, format: "esm", platform: "node", bundle: true, logLevel: "silent",
    define: { "import.meta.env.VITE_PUBLIC_DATA_PROXY": "undefined" } });
  return import(pathToFileURL(outfile).href);
};
let fail = 0;
const eq = (name, got, want) => {
  const ok = want === "url" ? typeof got === "string" : got === want;
  if (!ok) fail++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` (got ${got})`}`);
};
try {
  const { proxiedUrl } = await load("src/lib/publicData.ts", "client.mjs");
  const { argsOk, classify, cdnCacheControl } = await load("api/public-data.ts", "server.mjs");
  const U = "https://x.supabase.co", K = "anonkey";
  const anon = { authorization: "Bearer anonkey", accept: "application/json" };
  const p = (url, method, headers, body) => proxiedUrl(url, method, new Headers(headers), body, U, K);
  eq("anon rpc listed", p(`${U}/rest/v1/rpc/feed_products`, "POST", anon, '{"p_limit":24}'), "url");
  eq("the places of listings", p(`${U}/rest/v1/rpc/listing_places`, "POST", anon, '{"p_category_ids":["a"]}'), "url");
  eq("server: the places of listings", Boolean(classify("rpc/listing_places")), true);
  eq("signed-in rpc", p(`${U}/rest/v1/rpc/feed_products`, "POST", { ...anon, authorization: "Bearer usertoken" }, "{}"), null);
  eq("analytics rpc", p(`${U}/rest/v1/rpc/log_engagement_event`, "POST", anon, "{}"), null);
  eq("signed-out search passes", p(`${U}/rest/v1/rpc/search_products`, "POST", anon, '{"query":"shirt","match_count":200}'), "url");
  eq("search ads stay direct", p(`${U}/rest/v1/rpc/search_ads`, "POST", anon, '{"query":"shirt"}'), null);
  eq("ads of a place", p(`${U}/rest/v1/rpc/ads_for_place`, "POST", anon, '{"p_place":"newArrivalsSponsored"}'), "url");
  eq("a signed-in buyer's ads stay direct", p(`${U}/rest/v1/rpc/ads_for_place`, "POST", { ...anon, authorization: "Bearer usertoken" }, '{"p_place":"newArrivalsSponsored"}'), null);
  eq("the ads of a search stay direct", p(`${U}/rest/v1/rpc/ads_for_place`, "POST", anon, '{"p_place":"searchResultsSponsored","p_query":"shirt"}'), null);
  eq("ad views stay direct", p(`${U}/rest/v1/rpc/ad_impressions`, "POST", anon, '{"p_ads":[],"p_place":"x","p_session":null}'), null);
  eq("signed-in search stays direct", p(`${U}/rest/v1/rpc/search_products`, "POST", { authorization: "Bearer user-token", accept: "application/json" }, '{"query":"shirt"}'), null);
  eq("anon table listed", p(`${U}/rest/v1/products?select=id&id=eq.1`, "GET", anon), "url");
  eq("private table", p(`${U}/rest/v1/profiles?select=id`, "GET", anon), null);
  eq("write to a listed table", p(`${U}/rest/v1/products`, "POST", anon, "{}"), null);
  eq("count (Prefer)", p(`${U}/rest/v1/products?select=id`, "GET", { ...anon, prefer: "count=exact" }), null);
  eq("HEAD", p(`${U}/rest/v1/products?select=id`, "HEAD", anon), null);
  eq("single object", (p(`${U}/rest/v1/products?select=id`, "GET", { ...anon, accept: "application/vnd.pgrst.object+json" }) ?? "").includes("acc=object"), true);
  eq("another host", p(`https://elsewhere/rest/v1/products`, "GET", anon), null);
  eq("storage", p(`${U}/storage/v1/object/public/x`, "GET", anon), null);
  eq("server: listed rpc", Boolean(classify("rpc/feed_products?select=id")), true);
  eq("server: traversal", classify("rpc/../profiles"), null);
  eq("server: private table", classify("profiles?select=*"), null);
  eq("server: search", classify("rpc/search_products")?.name, "search_products");
  eq("server: search ads", classify("rpc/search_ads"), null);
  eq("server: search keeps a minute", cdnCacheControl({ kind: "rpc", name: "search_products" }), "public, s-maxage=60, stale-while-revalidate=120");
  eq("server: a long query is refused", argsOk({ query: "x".repeat(201), match_count: 200 }), false);
  eq("server: plain args", argsOk({ p_limit: 24, p_category_ids: ["a", "b"] }), true);
  eq("server: nested args", argsOk({ p: { x: 1 } }), false);
  eq("server: huge number", argsOk({ p_limit: 1e9 }), false);
  eq("server: array body", argsOk([1]), false);
  const life = (path) => cdnCacheControl(classify(path));
  const LIVE = "public, s-maxage=60, stale-while-revalidate=120";
  eq("cache: categories 10 min", life("categories?select=id"), "public, s-maxage=600, stale-while-revalidate=86400");
  eq("cache: attribute_definitions 10 min", life("attribute_definitions?select=*"), "public, s-maxage=600, stale-while-revalidate=86400");
  eq("cache: pref_category_map 10 min", life("pref_category_map?select=*"), "public, s-maxage=600, stale-while-revalidate=86400");
  eq("cache: subscription_plans 10 min", life("subscription_plans?select=*"), "public, s-maxage=600, stale-while-revalidate=86400");
  for (const path of ["products?select=id", "vendor_profiles?select=id", "reviews?select=id", "product_reviews?select=id",
    "product_videos?select=id", "product_documents?select=id", "catalogues?select=id", "rpc/feed_products", "rpc/active_ads", "rpc/ads_for_place",
    "rpc/related_products", "rpc/top_vendors"]) eq(`cache: ${path.split("?")[0]} stays 60 s`, life(path), LIVE);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
process.exit(fail ? 1 : 0);
