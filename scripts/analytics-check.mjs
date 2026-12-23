#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
// Seller Analytics' calculations, checked without a browser or a database (documentation/analytics-test-plan-2026-12-12.md):
//   src/lib/queries/engagement.ts      dailySeries, trafficSources, queryPerformance, ctaPerformance, visitorCounts
//   src/lib/queries/vendorAnalytics.ts formatInrCompact, formatDelay, funnelForWindow, orderValueSince
//   src/lib/queries/callAnalytics.ts   callAnalyticsForWindow
//   src/lib/queries/adPerformance.ts   campaignEconomics
// The day axis is checked from four time zones: the database counts India days, and a seller abroad must see them.
//
//   node scripts/analytics-check.mjs
// ─────────────────────────────────────────────────────────────────────────────

import { build } from "esbuild";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const dir = mkdtempSync(path.join(tmpdir(), "cosora-analytics-"));
const src = path.resolve("src");
const alias = {
  name: "alias",
  setup(b) {
    // The calculations never touch the network; the client module reads Vite's env, which Node doesn't have.
    b.onResolve({ filter: /^@\/lib\/supabase$/ }, () => ({ path: "supabase-stub", namespace: "stub" }));
    b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: "export const supabase = {};", loader: "js" }));
    b.onResolve({ filter: /^@\// }, (args) => b.resolve("./" + args.path.slice(2), { resolveDir: src, kind: args.kind }));
  },
};
const load = async (entry, name) => {
  const outfile = path.join(dir, `${name}.mjs`);
  await build({ entryPoints: [entry], outfile, format: "esm", platform: "node", bundle: true, logLevel: "silent", plugins: [alias],
    define: { "import.meta.env": "{}" } });
  return import(pathToFileURL(outfile).href);
};
const eng = await load("src/lib/queries/engagement.ts", "engagement");
const va = await load("src/lib/queries/vendorAnalytics.ts", "vendorAnalytics");
const calls = await load("src/lib/queries/callAnalytics.ts", "callAnalytics");
const ads = await load("src/lib/queries/adPerformance.ts", "adPerformance");

let failures = 0;
const check = (label, ok, detail = "") => {
  if (!ok) failures += 1;
  console.log(`${ok ? "  ok  " : "  FAIL"}  ${label}${ok ? "" : `\n          ${detail}`}`);
};
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const DAY = 86_400_000;
const ago = (days, hours = 0) => new Date(Date.now() - days * DAY - hours * 3_600_000).toISOString();
const indiaDate = (t) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(t);

// ── Money and time ──
check("₹ amounts in the Indian short scale",
  eq([0, 999, 1500, 25_000, 45_000, 1_50_000, 12_00_000, 1_20_00_000].map(va.formatInrCompact),
     ["₹0", "₹999", "₹1.5K", "₹25K", "₹45K", "₹1.5L", "₹12L", "₹1.2Cr"]),
  [0, 999, 1500, 25_000, 45_000, 1_50_000, 12_00_000, 1_20_00_000].map(va.formatInrCompact).join(" "));
check("a reply delay reads as minutes, hours or days",
  eq([0.01, 0.5, 0.995, 2, 21, 40, 72].map(va.formatDelay), ["1 min", "30 min", "1 hour", "2 hours", "21 hours", "40 hours", "3 days"]), [0.01, 0.5, 0.995, 2, 21, 40, 72].map(va.formatDelay).join(" "));

// ── The day axis: India days, whatever the browser's clock ──
for (const tz of ["Asia/Kolkata", "America/Los_Angeles", "Pacific/Pago_Pago", "Pacific/Kiritimati"]) {
  process.env.TZ = tz;
  const today = indiaDate(new Date());
  const win = { installed: true, summary: { daily: [{ date: today, views: 4, adClicks: 1 }], sources: [], queries: [], ctas: [], ad: {} } };
  const series = eng.dailySeries(win, 7);
  const last = series[series.length - 1];
  check(`${tz}: 7 India-day buckets, today's views land in today`,
    series.length === 7 && last.date === today && last.views === 4 && series.reduce((n, d) => n + d.views, 0) === 4,
    JSON.stringify(series.map((d) => [d.date, d.views])));
}
process.env.TZ = "Asia/Kolkata";

// ── Sources, searches, buttons, visitors ──
const win = {
  installed: true,
  summary: {
    daily: [], productViews: 9, signedOutViews: 3, visitors: 8, visitorsIncludeDailyTotals: false,
    sources: [{ source: "organic_search", count: 3 }, { source: "direct", count: 4 }, { source: null, count: 0 },
              { source: "ad", count: 2 }, { source: "category_browse", count: 1 }, { source: "recommendation", count: 1 }],
    queries: [{ term: "cotton kurta", impressions: 3, clicks: 1 }, { term: null, impressions: 3, clicks: 0 },
              { term: "Cotton Kurta ", impressions: 1, clicks: 0 }],
    ctas: [{ name: "message", count: 2 }, { name: "view_reviews", count: 1 }, { name: "promote_product", count: 4 },
           { name: "add_product", count: 1 }],
    ad: { profileViews: 1, productViews: 1 },
  },
};
const src2 = eng.trafficSources(win);
check("traffic sources: busiest first, percentages of the whole",
  eq(src2.map((s) => [s.label, s.count, s.percent]), [["Direct", 4, 36], ["Search", 3, 27], ["Ads", 2, 18], ["Category browse", 1, 9], ["Recommendations", 1, 9]]),
  JSON.stringify(src2));
const q = eng.queryPerformance(win);
check("search terms: one row per term whatever its case, 'Other searches' last",
  eq(q.map((r) => [r.term, r.impressions, r.clicks, r.ctr]), [["cotton kurta", 4, 1, 25], ["Other searches", 3, 0, 0]]), JSON.stringify(q));
const ctas = eng.ctaPerformance(win, 3);
check("buttons: what buyers tapped, Call Now included, never the seller's own buttons",
  eq(ctas.map((r) => [r.label, r.count]), [["Call Now", 3], ["Message", 2], ["View Reviews", 1]]), JSON.stringify(ctas));
check("visitors are read as the database counted them",
  eq(eng.visitorCounts(win), { totalViews: 9, uniqueVisitors: 8, signedOutViews: 3, includesDailyTotals: false }));
check("an empty window gives empty lists, not zero rows",
  eng.trafficSources({ installed: true, summary: null }).length === 0 && eng.queryPerformance(undefined).length === 0
  && eng.ctaPerformance(undefined, 0).length === 0);

// ── Funnel and order value ──
const funnelData = {
  rfqs: [{ vendorId: null, createdAt: ago(1) }, { vendorId: "me", createdAt: ago(3) }, { vendorId: null, createdAt: ago(2) },
         { vendorId: null, createdAt: ago(10) }, { vendorId: null, createdAt: ago(40) }],
  quotes: [{ status: "accepted", createdAt: ago(1) }, { status: "pending", createdAt: ago(3) },
           { status: "accepted", createdAt: ago(10) }, { status: "accepted", createdAt: ago(40) }],
};
check("funnel, 7 days", eq(va.funnelForWindow(funnelData, 7), { leads: 3, directLeads: 1, quotesSent: 2, quotesAccepted: 1 }),
  JSON.stringify(va.funnelForWindow(funnelData, 7)));
check("funnel, 90 days", eq(va.funnelForWindow(funnelData, 90), { leads: 5, directLeads: 1, quotesSent: 4, quotesAccepted: 3 }));
const orders = { orders: [{ value: 25_000, createdAt: ago(1) }, { value: 0, createdAt: ago(10) }, { value: 20_000, createdAt: ago(40) }], total: 45_000, unpriced: 1 };
check("order value by window", eq([7, 30, 90].map((d) => va.orderValueSince(orders, d)), [25_000, 25_000, 45_000]));

// ── Calls ──
const callRows = [ago(0, 0.1), ago(3), ago(5), ago(10), ago(12)].map((createdAt, i) => ({
  id: String(i), buyerId: "b", inbound: true, productContext: i < 2 ? "SYN Cotton Kurta" : i === 2 ? null : "SYN Silk Saree", createdAt,
}));
const c7 = calls.callAnalyticsForWindow(callRows, 7);
check("calls, 7 days: 3, +50% on the 2 before, by listing",
  c7.total === 3 && c7.inbound === 3 && c7.priorTotal === 2 && c7.trendPct === 50 && c7.today === 1
  && eq(c7.byContext, [{ context: "SYN Cotton Kurta", count: 2 }, { context: "General enquiry", count: 1 }]), JSON.stringify(c7));
check("calls, 30 days: no earlier calls, so no trend", calls.callAnalyticsForWindow(callRows, 30).trendPct === null);

// ── Campaigns ──
const perf = {
  campaigns: [{ adId: "a1", title: "A1", startsAt: ago(4), endsAt: null, impressions: 500, clicks: 25 },
              { adId: "a2", title: "A2", startsAt: ago(60), endsAt: ago(45), impressions: 1200, clicks: 40 }],
  revenueByCampaign: { a1: 1500 }, unattributed: 600, orders: [],
};
const econ = ads.campaignEconomics(perf, [ago(1), ago(3), ago(2), ago(10), ago(40)]);
check("campaigns: booked ÷ requirements posted while each ran",
  eq(econ.map((c) => [c.adId, c.leadsInFlight, c.revenuePerLead]), [["a1", 3, 500], ["a2", 0, null]]), JSON.stringify(econ));

console.log(failures ? `\n${failures} check(s) failed` : "\nall analytics calculations hold");
process.exit(failures ? 1 : 0);
