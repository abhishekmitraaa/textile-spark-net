/**
 * Cosora signed-out browsing load: k6 step test, READ-ONLY (performance audit 2026-11-29, R-13).
 *
 * What a signed-out visitor's pages ask the database for, with the public anon key and no account: the New Arrivals
 * feed (a second page half the time), Trends sometimes, a product page (row, seller, related listings), a store page
 * (seller row and its live listings) and the categories. Selects are copied from scripts/load/marketplace.k6.js
 * (itself copied from src/lib/queries/*) and the current feed call (lib/queries/feed.ts).
 *
 * It writes NOTHING: no search (search_products feeds the trending terms), no view counter, no engagement event, no
 * ad impression. So it needs no synthetic population (the signed-in harness, marketplace.k6.js, needs one; the last
 * was deleted 2026-09-23). It does use egress (metered on the free plan): about 5-15 KB per request.
 *
 * Two targets:
 *   TARGET=db    (default) straight to Supabase REST in Sydney, as a signed-in visitor's reads go;
 *   TARGET=edge  through https://www.cosora.in/api/public-data, as a signed-out visitor's reads go since speed plan
 *                4.1. Each request there is a Vercel function call on a miss: keep its VUs low.
 *
 * Run (from a folder with no other scripts; k6 as a checksum-verified binary, not installed):
 *   k6 run -e URL=<supabase url> -e ANON=<anon key> [-e TARGET=edge] [-e LEVELS=10,20,30,40,50] [-e STEP=60]
 *          [-e THINK=1] --out csv=<results.csv> scripts/load/public-read.k6.js
 *   node scripts/load/analyze.mjs <results.csv> --endpoints
 */
import http from "k6/http";
import { sleep } from "k6";

const URL_ = (__ENV.URL || "").replace(/\/+$/, "");
const ANON = __ENV.ANON || "";
const EDGE = __ENV.TARGET === "edge";
const LEVELS = (__ENV.LEVELS || "10,20,30,40,50").split(",").map(Number);
const STEP = Number(__ENV.STEP || 60);
const GAP = Number(__ENV.GAP || 15);
const THINK = Number(__ENV.THINK ?? 1);
const pad = (n) => String(n).padStart(2, "0");
if (!URL_ || !ANON) throw new Error("set -e URL=<supabase url> -e ANON=<anon key>");

export const options = {
  scenarios: Object.fromEntries(LEVELS.map((vus, i) => [`vus_${pad(vus)}`, {
    executor: "constant-vus", vus, duration: `${STEP}s`, startTime: `${i * (STEP + GAP)}s`, gracefulStop: "20s", exec: "visitor",
  }])),
  summaryTrendStats: ["avg", "med", "p(95)", "p(99)", "max"],
  thresholds: Object.fromEntries(LEVELS.flatMap((v) => [
    [`http_req_duration{scenario:vus_${pad(v)}}`, ["p(95)<600000"]],
    [`http_req_failed{scenario:vus_${pad(v)}}`, ["rate<=1"]],
  ])),
  userAgent: "cosora-loadtest-k6/perf-audit-r13-read-only",
};

const DETAIL_SELECT = "id,vendor_id,name,description,price_value,currency,moq,unit,fabric,gsm,fit_type,gender,colour,sizes,pattern,occasion,neck_type,sleeve_type,collar_type,country_of_origin,waist_sizes,lengths,customization_available,location,category_id,rating_avg,reviews_count,sold_count,enquiries_count,categories(name),product_images(url,position)";
const DETAIL_VENDOR = "brand_name,is_verified,city,rating_avg,reviews_count,plan_expires_at,ad_verified_until";
const STORE_LISTINGS = "id,vendor_id,name,price_value,currency,moq,category_id,product_images(url,position)";

const enc = encodeURIComponent;
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const think = () => { if (THINK > 0) sleep((1 + Math.random() * 2) * THINK); };
const body = (r) => { try { return r.json(); } catch (_) { return null; } };
const H = { apikey: ANON, Authorization: `Bearer ${ANON}`, "Content-Type": "application/json", "Accept-Encoding": "gzip, deflate" };

function get(name, path) {
  if (EDGE) return http.get(`https://www.cosora.in/api/public-data?p=${enc(path)}`, { tags: { name }, timeout: "30s" });
  return http.get(`${URL_}/rest/v1/${path}`, { headers: H, tags: { name }, timeout: "30s" });
}
function rpc(name, fn, args) {
  if (EDGE) return http.get(`https://www.cosora.in/api/public-data?p=${enc(`rpc/${fn}`)}&b=${enc(JSON.stringify(args))}`, { tags: { name }, timeout: "30s" });
  return http.post(`${URL_}/rest/v1/rpc/${fn}`, JSON.stringify(args), { headers: H, tags: { name }, timeout: "30s" });
}
const feed = (name, args) => body(rpc(name, "feed_products", Object.assign({ p_limit: 24, p_offset: 0 }, args))) || [];

export function visitor() {
  const list = feed("feed_new_arrivals", { p_sort: "newest" });
  if (Math.random() < 0.5) feed("feed_new_arrivals_p2", { p_sort: "newest", p_offset: 24 });
  if (Math.random() < 0.3) get("categories", "categories?select=id,name,parent_id");
  think();

  if (Math.random() < 0.25) { feed("feed_trending", { p_sort: "trending" }); think(); }

  if (list.length && Math.random() < 0.6) {
    const p = pick(list);
    get("product_detail", `products?select=${enc(DETAIL_SELECT)}&id=eq.${p.id}`);
    get("product_vendor", `vendor_profiles?select=${DETAIL_VENDOR}&id=eq.${p.vendor_id}`);
    rpc("related_products", "related_products", { p_id: p.id, match_count: 8 });
    think();
  }

  if (list.length && Math.random() < 0.3) {
    const v = pick(list).vendor_id;
    get("store_vendor", `vendor_profiles?select=${DETAIL_VENDOR}&id=eq.${v}`);
    get("store_listings", `products?select=${enc(STORE_LISTINGS)}&vendor_id=eq.${v}&status=eq.live&order=created_at.desc&limit=200`);
    think();
  }
}
