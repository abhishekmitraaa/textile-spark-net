/**
 * Seller Analytics, end to end on synthetic data (documentation/analytics-test-plan-2026-12-12.md).
 *
 * One synthetic seller with a known history (scripts/analytics-synthetic/seed.sql) and one with none. Every figure the
 * page shows is checked against the number the seed makes true, in each time window and each tab, then the page is
 * measured on two phones. Accounts are analytics-synth-*@cosora.test; scripts/analytics-synthetic/cleanup.sql removes
 * them and everything they own, before the run and after it (ANALYTICS_KEEP=1 keeps the data for a look by hand).
 *
 *     LOCAL_BUYER_URL=http://localhost:8095 LOCAL_ADMIN_URL=http://localhost:8095 \
 *       npx playwright test -c playwright.local.config.ts tests/local/analytics-synthetic.spec.ts
 */
import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import { BUYER_URL, contextWithSession, freshAccount, sql, stack } from "./stack";

// Not serial: a failing check mustn't hide the ones after it. A failure restarts the worker, which seeds afresh.
test.describe.configure({ mode: "default" });

const SHOTS = "test-results/analytics-synthetic";
mkdirSync(SHOTS, { recursive: true });

type Who = { id: string; email: string; session: Session };
let vendor: Who;
let empty: Who;
const buyers: Who[] = [];
const prod: Record<string, string> = {};

const clientFor = (s: Session): SupabaseClient => {
  const st = stack();
  return createClient(st.API, st.ANON, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${s.access_token}` } },
  });
};
const asVendor = () => clientFor(vendor.session);

test.beforeAll(async () => {
  sql(readFileSync("scripts/analytics-synthetic/cleanup.sql", "utf8"));
  vendor = await freshAccount("analytics-synth-vendor", { seller: true });
  empty = await freshAccount("analytics-synth-empty", { seller: true });
  for (let i = 1; i <= 6; i++) buyers.push(await freshAccount(`analytics-synth-b${i}`));
  const cats = sql(`select id from public.categories where parent_id is null order by name limit 2`).split("\n");
  const vars = [`\\set vendor '${vendor.id}'`, ...buyers.map((b, i) => `\\set b${i + 1} '${b.id}'`),
    `\\set cat_a '${cats[0]}'`, `\\set cat_b '${cats[1]}'`].join("\n");
  sql(`${vars}\n${readFileSync("scripts/analytics-synthetic/seed.sql", "utf8")}`);
  for (const t of ["p1", "p2", "p3", "p4", "p5"]) prod[t] = sql(`select md5('${vendor.id}:${t}')::uuid`);
});

test.afterAll(() => {
  if (process.env.ANALYTICS_KEEP !== "1") sql(readFileSync("scripts/analytics-synthetic/cleanup.sql", "utf8"));
});

// ── 1. What the database answers ─────────────────────────────────────────────────────────────────────────────────

type Summary = {
  product_views: number; signed_out_views: number; visitors: number; visitors_include_daily_totals: boolean;
  daily: { date: string; views: number; ad_clicks: number }[];
  sources: { source: string | null; count: number }[];
  queries: { term: string | null; impressions: number; clicks: number }[];
  ad: { profile_views: number; product_views: number };
  ctas: { name: string; count: number }[];
};
async function summary(days: number): Promise<Summary> {
  const { data, error } = await asVendor().rpc("vendor_engagement_summary", { p_days: days });
  expect(error, "vendor_engagement_summary answers").toBeNull();
  return data as Summary;
}
const bySource = (s: Summary) => Object.fromEntries(s.sources.map((x) => [x.source ?? "(none)", Number(x.count)]));
const sumViews = (s: Summary) => s.daily.reduce((n, d) => n + Number(d.views), 0);
const sumClicks = (s: Summary) => s.daily.reduce((n, d) => n + Number(d.ad_clicks), 0);

test("summary, 7 days: buyers' activity only, every figure", async () => {
  const s = await summary(7);
  expect(Number(s.product_views), "product views (the seller's own view isn't one)").toBe(9);
  expect(Number(s.signed_out_views)).toBe(3);
  expect(Number(s.visitors), "8 visitors: 5 buyers, 2 sessions, 1 anonymous view").toBe(8);
  expect(sumViews(s), "chart views: 9 listing + 2 store visits").toBe(11);
  expect(sumClicks(s)).toBe(2);
  expect(bySource(s)).toEqual({ organic_search: 3, direct: 4, ad: 2, category_browse: 1, recommendation: 1 });
  const terms = Object.fromEntries(s.queries.map((q) => [q.term ?? "(other)", [Number(q.impressions), Number(q.clicks)]]));
  expect(terms, "a term 3 buyers used is named; the rest are grouped; the seller's own search isn't counted").toEqual({
    "cotton kurta": [3, 1], "(other)": [3, 0],
  });
  expect(s.ad).toEqual({ profile_views: 1, product_views: 1 });
  expect(Object.fromEntries(s.ctas.map((c) => [c.name, Number(c.count)])), "buyers' taps only").toEqual({ message: 2, view_reviews: 1 });
  expect(s.visitors_include_daily_totals).toBe(false);
});

test("summary, 30 / 90 / 365 days", async () => {
  const m = await summary(30);
  expect([Number(m.product_views), Number(m.visitors), sumViews(m)]).toEqual([11, 9, 14]);
  const q = await summary(90);
  expect([Number(q.product_views), Number(q.visitors), sumViews(q)]).toEqual([13, 9, 16]);
  expect(q.visitors_include_daily_totals).toBe(false);
  const y = await summary(365);
  expect([Number(y.product_views), Number(y.visitors), sumViews(y)], "the year adds the daily totals 100 and 200 days back").toEqual([23, 15, 26]);
  expect(y.visitors_include_daily_totals).toBe(true);
});

test("where buyers are: named only with 3 buyers, coverage adds up", async () => {
  const { data, error } = await asVendor().rpc("vendor_buyer_geography", { v: vendor.id, p_days: 7 });
  expect(error).toBeNull();
  const g = data as {
    states: { state: string; events: number; viewers: number }[]; cities: { city: string; events: number; viewers: number }[];
    other: { events: number; places: number }; coverage: { total_events: number; events_with_location: number };
  };
  expect(g.states.map((x) => [x.state, x.events, x.viewers])).toEqual([["Gujarat", 7, 3]]);
  expect(g.cities.map((x) => [x.city, x.events, x.viewers])).toEqual([["Surat", 7, 3]]);
  expect(g.other).toMatchObject({ events: 2, places: 1 });
  expect(g.coverage, "12 buyer visits (the seller's own aren't), 9 with a place").toEqual({ total_events: 12, events_with_location: 9 });
});

test("response threads: four chats, two waiting", async () => {
  const { data, error } = await asVendor().rpc("vendor_response_threads");
  expect(error).toBeNull();
  const rows = data as { first_reply_at: string | null; awaiting: boolean }[];
  expect(rows.length).toBe(4);
  expect(rows.filter((r) => r.awaiting).length).toBe(2);
  expect(rows.filter((r) => r.first_reply_at).length).toBe(2);
});

test("the event logger: one view a minute, live listings only, never the seller's own", async () => {
  const count = () => Number(sql(`select count(*) from public.engagement_events where vendor_id = '${vendor.id}'`));
  const before = count();
  const b = clientFor(buyers[5].session);
  await b.rpc("log_engagement_event", { p_event_type: "product_view", p_product_id: prod.p3, p_source: "direct" });
  await b.rpc("log_engagement_event", { p_event_type: "product_view", p_product_id: prod.p3, p_source: "direct" });
  expect(count() - before, "the same buyer's second view within a minute isn't counted").toBe(1);
  await b.rpc("log_engagement_event", { p_event_type: "product_view", p_product_id: prod.p4, p_source: "direct" });
  expect(count() - before, "a listing in review takes no views").toBe(1);
  const v = asVendor();
  await v.rpc("log_engagement_event", { p_event_type: "product_view", p_product_id: prod.p3, p_source: "direct" });
  await v.rpc("log_engagement_event", { p_event_type: "profile_view", p_vendor_id: vendor.id, p_source: "direct" });
  expect(count() - before, "the seller looking at their own listing and store is not a visit").toBe(1);
  sql(`delete from public.engagement_events where vendor_id = '${vendor.id}' and product_id = '${prod.p3}' and created_at > now() - interval '5 minutes'`);
});

// ── 2. What the page shows ───────────────────────────────────────────────────────────────────────────────────────

async function open(browser: import("@playwright/test").Browser, who: Who, viewport = { width: 1280, height: 900 }, phone = false) {
  const ctx = await contextWithSession(browser, who.session, viewport, phone);
  const page = await ctx.newPage();
  // Page errors, less the local stack's missing realtime service (its socket errors aren't the page's).
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`pageerror ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource|favicon|WebSocket connection/.test(m.text())) errors.push(`console ${m.text().slice(0, 200)}`);
  });
  await page.goto(`${BUYER_URL}/analytics`);
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading", { name: "Analytics" })).toBeVisible();
  await page.waitForTimeout(800);
  return { page, errors, close: () => ctx.close() };
}
const text = (page: Page) => page.locator("main").innerText().then((t) => t.replace(/\s+/g, " "));
async function noJunk(page: Page) {
  const t = await text(page);
  for (const bad of ["NaN", "undefined", "Infinity", "[object Object]", "null"]) {
    expect(t.includes(bad), `the page never prints "${bad}"`).toBe(false);
  }
}
async function windowTo(page: Page, label: string) {
  await page.getByRole("button", { name: label, exact: true }).first().click();
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(500);
}
async function tab(page: Page, name: RegExp) {
  await page.getByRole("tab", { name }).click();
  await page.waitForTimeout(400);
}

test("the page: headline figures and the 7-day window", async ({ browser }) => {
  const { page, errors, close } = await open(browser, vendor);
  const t = await text(page);
  expect(t).toContain("245"); // lifetime views
  expect(t).toMatch(/Inquiries[^]*?14/);
  expect(t).toContain("5.7%"); // 14 ÷ 245
  expect(t).toMatch(/Active Products[^]*?3/);
  expect(t).toContain("2 not live");
  expect(t).toContain("₹25K"); // order value this week
  expect(t).toContain("75%"); // 3 of 4 quotes accepted
  expect(t).toContain("3 accepted of 4 sent");
  expect(t).toMatch(/Product views[^]*?9/);
  expect(t).toMatch(/Unique visitors[^]*?8/);
  expect(t).toContain("33%"); // replies within 24 h: 1 of 3 measured
  expect(t).toMatch(/average first reply 21h/);
  expect(t).toContain("2 buyers are waiting on a reply");
  expect(t).toContain("3 calls from buyers in the last 7 days");
  expect(t, "a repeat buyer got in touch on more than one day").toMatch(/3\s*of 4 buyers came back more than once · 75%/);
  // The trend chart draws both series once its animation ends: views as an area, ad clicks as a dashed line.
  await page.waitForTimeout(2000);
  const trend = page.locator("section", { hasText: "Performance Trends" });
  await expect(trend.locator("path.recharts-area-curve"), "the views line is drawn").toHaveCount(1);
  await expect(trend.locator("path.recharts-line-curve"), "the ad clicks line is drawn").toHaveCount(1);
  expect(await trend.locator("path.recharts-area-curve").getAttribute("stroke"), "a real colour, not a CSS variable SVG can't read").toMatch(/^#[0-9a-f]{6}$/i);
  const shownHidden = await page.locator("[role=tabpanel][data-state=inactive]")
    .evaluateAll((els) => els.filter((e) => getComputedStyle(e).display !== "none").length);
  expect(shownHidden, "closed tab panels take no space").toBe(0);
  await noJunk(page);
  await page.screenshot({ path: `${SHOTS}/desktop-7d.png`, fullPage: true });
  expect(errors).toEqual([]);
  await close();
});

test("the page: lead to order counts every requirement the seller could quote on, closed ones too", async ({ browser }) => {
  // The local stack holds other specs' requirements too, so the requirement counts come from the database's own
  // answer; the synthetic ones are checked inside it. Quotes are the synthetic seller's alone.
  const { data, error } = await asVendor().rpc("vendor_lead_funnel");
  expect(error).toBeNull();
  const leadTimes = (data as [number, boolean][]).map(([t]) => t * 1000);
  const inLast = (d: number) => leadTimes.filter((t) => t >= Date.now() - d * 86_400_000).length;
  const mine = (k: number) => Number(sql(`select extract(epoch from created_at)::bigint * 1000 from public.rfqs where id = md5('${vendor.id}:r${k}')::uuid`));
  for (const k of [1, 2, 3, 4, 5]) {
    expect(leadTimes.includes(mine(k)), `synthetic requirement r${k} is a lead (r3 and r4 are closed and lapsed)`).toBe(true);
  }
  const { page, close } = await open(browser, vendor);
  const funnel = async () => {
    const card = page.locator("text=Lead to Order").locator("xpath=ancestor::*[contains(@class,'rounded')][1]");
    const t = (await card.innerText()).replace(/\s+/g, " ");
    const n = (label: string) => Number(t.match(new RegExp(`${label}\\s*(\\d+)`))?.[1] ?? NaN);
    return { leads: n("quote on"), sent: n("Quotes sent"), accepted: n("Quotes accepted"), t };
  };
  const expected: Record<string, [number, number, number]> = {
    "7 days": [inLast(7), 2, 1], "30 days": [inLast(30), 3, 2], "90 days": [inLast(90), 4, 3], "1 year": [inLast(365), 4, 3],
  };
  for (const [w, [leads, sent, accepted]] of Object.entries(expected)) {
    await windowTo(page, w);
    const f = await funnel();
    expect([f.leads, f.sent, f.accepted], `${w}: requirements posted in the window, quotes sent and accepted`).toEqual([leads, sent, accepted]);
    expect(f.sent <= f.leads || f.leads === 0, `${w}: a funnel never widens (${f.t})`).toBe(true);
  }
  await close();
});

test("the page: each tab, 7 days", async ({ browser }) => {
  const { page, errors, close } = await open(browser, vendor);
  await tab(page, /Search/);
  let t = await text(page);
  expect(t).toMatch(/cotton kurta\s*3\s*1\s*33%/);
  expect(t).toMatch(/Other searches\s*3\s*0/);
  await tab(page, /Actions/);
  t = await text(page);
  expect(t).toMatch(/Inbound\s*3/);
  expect(t).toMatch(/\+50% vs the previous 7 days/);
  expect(t).toMatch(/Call Now\s*3/);
  expect(t).toMatch(/Message\s*2/);
  const buttons = await page.locator("section", { hasText: "Button Performance" }).innerText();
  expect(buttons, "the seller's own buttons aren't buyer taps").not.toContain("Promote Product");
  await tab(page, /Ads/);
  t = await text(page);
  expect(t).toMatch(/SYN Kurta Spotlight/);
  expect(t).toContain("₹1.5K");
  // ₹1,500 over the requirements posted while it ran: the 3 synthetic ones, plus any other spec's on the shared stack.
  const [start, end] = sql(`select extract(epoch from starts_at)::bigint * 1000 || ' ' || extract(epoch from ends_at)::bigint * 1000
    from public.advertisements where id = md5('${vendor.id}:a1')::uuid`).split(" ").map(Number);
  const leads = ((await asVendor().rpc("vendor_lead_funnel")).data as [number, boolean][])
    .filter(([at]) => at * 1000 >= start && at * 1000 <= end).length;
  expect(leads, "the 3 synthetic requirements posted while the campaign ran").toBeGreaterThanOrEqual(3);
  const perLead = 1500 / leads;
  expect(t).toContain(perLead >= 1000 ? `₹${(perLead / 1000).toFixed(1).replace(/\.0$/, "")}K` : `₹${Math.round(perLead).toLocaleString("en-IN")}`);
  expect(t).toContain("₹600 booked could not be matched");
  await tab(page, /Products/);
  t = await text(page);
  expect(t).toMatch(/Best rated[^]*SYN Cotton Kurta[^]*5 ★ from 2 reviews/);
  expect(t).toMatch(/Needs attention[^]*SYN Silk Saree/);
  expect(t).toMatch(/4(\.0)? \/ 5/);
  expect(t).toContain("+1.5 ★");
  await tab(page, /Views/);
  t = await text(page);
  expect(t).toMatch(/Direct\s*36%/);
  expect(t).toMatch(/Search\s*27%/);
  expect(t).toMatch(/Kurtas/);
  expect(t).toMatch(/Sarees/);
  await noJunk(page);
  expect(errors).toEqual([]);
  await close();
});

test("the page: the 30-day and 1-year windows", async ({ browser }) => {
  const { page, close } = await open(browser, vendor);
  await windowTo(page, "30 days");
  let t = await text(page);
  expect(t).toMatch(/Product views[^]*?11/);
  expect(t).toMatch(/Unique visitors[^]*?9/);
  expect(t).toContain("5 calls from buyers in the last 30 days");
  await windowTo(page, "1 year");
  t = await text(page);
  expect(t).toMatch(/Product views[^]*?23/);
  expect(t).toContain("₹45K");
  expect(t).toMatch(/each day's visitors are added up/);
  await noJunk(page);
  await close();
});

test("the page: a seller with no history sees honest empty states", async ({ browser }) => {
  const { page, errors, close } = await open(browser, empty);
  for (const w of ["7 days", "1 year"]) {
    await windowTo(page, w);
    for (const name of [/Overview/, /Views/, /Search/, /Actions/, /Ads/, /Products/]) {
      await tab(page, name);
      await noJunk(page);
    }
  }
  expect(await text(page)).toContain("No reviews yet");
  expect(errors).toEqual([]);
  await close();
});

// ── 3. Phones ────────────────────────────────────────────────────────────────────────────────────────────────────

function measure(vw: number): string[] {
  const out: string[] = [];
  const de = document.documentElement;
  if (de.scrollWidth > vw + 1) out.push(`page is ${de.scrollWidth}px wide`);
  const scrolls = (el: Element) => {
    for (let p: Element | null = el.parentElement; p && p !== de; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.overflowX !== "visible") return true;
    }
    return false;
  };
  const main = document.querySelector("main") ?? document.body;
  for (const el of Array.from(main.querySelectorAll("*"))) {
    const b = el.getBoundingClientRect();
    if (!b.width || !b.height) continue;
    if ((b.right > vw + 1 || b.left < -1) && !scrolls(el)) {
      out.push(`${el.tagName.toLowerCase()}.${String((el as HTMLElement).className).split(" ").slice(0, 3).join(".")} [${Math.round(b.left)},${Math.round(b.right)}]`);
      if (out.length > 15) break;
    }
  }
  // Text spilling out of its own box (clipped by nothing, wider than its element).
  for (const el of Array.from(main.querySelectorAll("p, span, td, th, button, h1, h2, h3"))) {
    const h = el as HTMLElement;
    const s = getComputedStyle(h);
    if (s.overflow === "visible" && s.textOverflow !== "ellipsis" && h.scrollWidth > h.clientWidth + 2 && h.clientWidth > 0 && !scrolls(h)) {
      out.push(`text spills: "${h.innerText.slice(0, 30)}" ${h.scrollWidth}>${h.clientWidth}`);
      if (out.length > 30) break;
    }
  }
  return out;
}

for (const vp of [{ width: 360, height: 780 }, { width: 390, height: 844 }]) {
  test(`phone ${vp.width}: every window and tab fits the screen`, async ({ browser }) => {
    const { page, errors, close } = await open(browser, vendor, vp, true);
    const problems: string[] = [];
    for (const w of ["7 days", "1 year"]) {
      await windowTo(page, w);
      for (const name of ["Overview", "Views", "Search", "Actions", "Ads", "Products"]) {
        await tab(page, new RegExp(name));
        const found = await page.evaluate(measure, vp.width);
        for (const f of found) problems.push(`${w} / ${name}: ${f}`);
        if (w === "7 days") await page.screenshot({ path: `${SHOTS}/phone-${vp.width}-${name}.png`, fullPage: true });
      }
    }
    expect(problems, "nothing is wider than the phone").toEqual([]);
    expect(errors).toEqual([]);
    await close();
  });
}

// ── 4. Visits are recorded where they happen ─────────────────────────────────────────────────────────────────────

test("a buyer opening the store records one store visit; the seller opening it records none", async ({ browser }) => {
  const since = sql(`select now()`);
  const visits = (viewer: string) => Number(sql(`select count(*) from public.engagement_events
    where vendor_id = '${vendor.id}' and event_type = 'profile_view' and viewer_id = '${viewer}' and created_at > '${since}'`));
  for (const who of [buyers[5], vendor]) {
    const ctx = await contextWithSession(browser, who.session, { width: 390, height: 844 }, true);
    const page = await ctx.newPage();
    await page.goto(`${BUYER_URL}/vendor/${vendor.id}`);
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(3500); // events wait up to 2 s and go together
    await page.reload();
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(3500);
    await ctx.close();
  }
  expect(visits(buyers[5].id), "one store visit per session, however often the page is opened").toBe(1);
  expect(visits(vendor.id), "the seller's own store visit isn't recorded").toBe(0);
});
