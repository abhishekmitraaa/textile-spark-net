/**
 * Ten campaigns of every ad type a seller can buy, end to end on the local stack (Mitra, 2026-12-18: "create 10 ads of
 * each ads type that can be published on the cosora platform and check the route and make sure everything is working").
 *
 * Bought through the seller's own /advertisements page (the real payment functions in f3_edge_runtime on :8099 against
 * a Razorpay mock on :8787, as vendor-ft-ads does), approved by Cosora through approve_ad_campaign (what Cosora-Admin's
 * review button calls), then looked for where buyers meet them: every slot's turns (ads_for_place()), every buyer page in a
 * browser (what the page asked for and which cards were put on screen), the Trusted Seal on the listing, the certificate
 * orders and Cosora-Admin's Manual work list.
 *
 *   - In-app and by-hand types (10): a Gold and a VIP seller, five live listings each, buy each type for their five
 *     listings in one checkout: 2 × 5 = 10 campaigns a type.
 *   - Trusted Seal and Verified Certificate: account-wide, so ten Free sellers buy one of each in "Get verified".
 *
 * The accounts are @adt.cosora.test (ads-fixtures.ts says why). The next run of this spec removes them; they are kept
 * until then, to look at on :8096. Ads take turns and match the buyer here (the switches ad_rotation and ad_personalised
 * are on for this spec): tests/local/ads-serving.spec.ts covers the turns themselves.
 *
 *     LOCAL_BUYER_URL=http://localhost:8096 npx playwright test -c playwright.local.config.ts tests/local/ads-all-types.spec.ts
 */
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { createHmac } from "node:crypto";
import { createServer, type Server } from "node:http";
import { mkdirSync, writeFileSync } from "node:fs";
import { flagsLikeProduction, liveProduct, restoreFlags, sellerContext, watch, type Plan, type Who } from "./vendor-ft-fixtures";
import { adsAccounts } from "./ads-fixtures";
import { BUYER_URL, clientAs, sql, stack } from "./stack";
import { createClient } from "@supabase/supabase-js";
import { AD_SLOTS, type AdSlot } from "../../src/lib/adSlots";

test.describe.configure({ mode: "serial" });

const EDGE = process.env.LOCAL_EDGE_URL ?? "http://localhost:8099";
const KEY_SECRET = process.env.LOCAL_RAZORPAY_KEY_SECRET ?? "local_mock_secret";
const OUT = process.env.ADT_OUT ?? "../../.claude/tmp/ads-all-types";
mkdirSync(OUT, { recursive: true });

/** The builder's types, as the page names them. */
const BUILDER_TYPES: { id: string; name: string; manual?: boolean }[] = [
  { id: "openListing", name: "Open Listing Ad" },
  { id: "searchListing", name: "Search Listing Ad" },
  { id: "featuredProduct", name: "Featured Product" },
  { id: "storePromotion", name: "Store Promotion" },
  { id: "wholesalerPick", name: "Wholesaler Pick Ad" },
  { id: "brandAd", name: "Brand Ad" },
  { id: "directBroadcast", name: "Direct Broadcast", manual: true },
  { id: "fbInsta", name: "Facebook & Instagram Ad", manual: true },
  { id: "googleProduct", name: "Google Product Ad", manual: true },
  { id: "socialCombo", name: "Social Media Combo", manual: true },
];

const GOLD_LISTINGS = ["Adt Organic cotton poplin 60s", "Adt Linen slub natural", "Adt Rayon crepe florals",
  "Adt Denim 12 oz indigo", "Adt Chanderi silk ivory"];
const VIP_LISTINGS = ["Adt Georgette 60 GSM black", "Adt Modal satin champagne", "Adt Khadi handspun white",
  "Adt Twill khaki 2/1", "Adt Velvet micro maroon"];

const { cleanup: cleanupAdt, buyer, seller } = adsAccounts("adt.cosora.test");

let gold: Who, vip: Who, shopper: Who;
const verifiers: Who[] = [];
const listingOf = new Map<string, string>(); // product id -> name
let mock: Server | null = null;
const findings: string[] = [];
const note = (t: string) => { findings.push(t); console.log("FINDING:", t); };

test.beforeAll(async () => {
  test.setTimeout(240_000);
  cleanupAdt();
  flagsLikeProduction();
  sql(`update public.feature_flags set enabled = true where key in ('ad_rotation', 'ad_personalised')`);
  shopper = await buyer("adt-buyer");
  gold = await seller("adt-gold", "gold", { pan: true });
  vip = await seller("adt-vip", "vip", { pan: true });
  sql(`update public.vendor_profiles set brand_name = 'Adt Gold Weaves' where id = '${gold.id}';
       update public.vendor_profiles set brand_name = 'Adt VIP Mills' where id = '${vip.id}';`);
  for (const n of GOLD_LISTINGS) listingOf.set(await liveProduct(gold.id, n, { price: 240 }), n);
  for (const n of VIP_LISTINGS) listingOf.set(await liveProduct(vip.id, n, { price: 390 }), n);
  for (let i = 1; i <= 10; i++) {
    const v = await seller(`adt-ver${i}`, "free", { pan: true });
    sql(`update public.vendor_profiles set brand_name = 'Adt Verified ${i}', address_line = '${i} Ring Road', area = 'Udhna',
           city = 'Surat', postal_code = '394210', state = 'Gujarat' where id = '${v.id}';`);
    listingOf.set(await liveProduct(v.id, `Adt Verified ${i} cambric`, { price: 120 + i }), `Adt Verified ${i} cambric`);
    verifiers.push(v);
  }

  let n = 0;
  mock = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => { body += c; });
    req.on("end", () => {
      if (req.method === "POST" && req.url === "/v1/orders") {
        const o = JSON.parse(body || "{}");
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ id: `order_adt_${Date.now()}_${++n}`, amount: o.amount, currency: "INR", status: "created" }));
      } else { res.writeHead(404); res.end("{}"); }
    });
  });
  await new Promise<void>((resolve) => mock!.listen(8787, "0.0.0.0", () => resolve()));
});

test.afterAll(async () => {
  await new Promise<void>((resolve) => (mock ? mock.close(() => resolve()) : resolve()));
  restoreFlags();
  writeFileSync(`${OUT}/findings.json`, JSON.stringify(findings, null, 1));
});

/** The payment functions go to f3_edge_runtime, and Razorpay's Checkout is a stand-in that signs as Razorpay would. */
async function payments(ctx: BrowserContext): Promise<void> {
  await ctx.route(/\/functions\/v1\/(razorpay-create-order|razorpay-verify-payment|discount-quote)$/, async (route) => {
    const req = route.request();
    const name = new URL(req.url()).pathname.split("/").pop();
    if (req.method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*",
        "access-control-allow-headers": "authorization, x-client-info, apikey, content-type", "access-control-allow-methods": "POST, OPTIONS" } });
      return;
    }
    const res = await route.fetch({ url: `${EDGE}/${name}` });
    await route.fulfill({ response: res, headers: { ...res.headers(), "access-control-allow-origin": "*" } });
  });
  await ctx.exposeFunction("__rzpSignOrder", (orderId: string, paymentId: string) =>
    createHmac("sha256", KEY_SECRET).update(`${orderId}|${paymentId}`).digest("hex"));
  await ctx.addInitScript(() => {
    type Opts = { order_id: string; handler: (r: Record<string, string>) => void };
    const w = window as unknown as { Razorpay: unknown; __rzpSignOrder: (o: string, p: string) => Promise<string> };
    w.Razorpay = class {
      constructor(private o: Opts) {}
      on() { /* never fails here */ }
      open() {
        const paymentId = `pay_adt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        void w.__rzpSignOrder(this.o.order_id, paymentId).then((signature) =>
          this.o.handler({ razorpay_order_id: this.o.order_id, razorpay_payment_id: paymentId, razorpay_signature: signature }));
      }
    };
  });
}

const builder = (page: Page) => page.locator("#adCreationSteps");
const count = (q: string) => Number(sql(q).split("\n")[0] || 0);

/** One checkout in the builder: one ad type, every listing given, 7 days, Gujarat. */
async function buy(page: Page, who: Who, type: (typeof BUILDER_TYPES)[number], listings: string[]): Promise<void> {
  await page.goto(`${BUYER_URL}/advertisements`);
  const b = builder(page);
  await expect(b).toBeVisible({ timeout: 30_000 });
  const more = b.getByRole("button", { name: /^More \(/ });
  if (await more.isVisible()) await more.click();
  const card = (name: string) => b.locator("div.lg\\:grid > button", { hasText: name }).first();
  // Exactly the one type: whatever is preselected (Open Listing) goes, the asked one comes.
  for (const t of BUILDER_TYPES) {
    const c = card(t.name);
    if (!(await c.count())) {
      if (t.id === type.id) throw new Error(`${type.name} isn't offered in the builder`);
      continue;
    }
    const pressed = (await c.getAttribute("aria-pressed")) === "true";
    if (pressed !== (t.id === type.id)) await c.click();
  }
  await expect(card(type.name)).toHaveAttribute("aria-pressed", "true");
  if (type.manual) await expect(b.getByTestId("manual-ad-banner")).toBeVisible();
  if (type.id === "directBroadcast") {
    await b.locator("#broadcast-messages").fill("50");
    await b.locator("#broadcast-messages").blur();
  }
  for (const name of listings) await b.getByRole("button", { name: new RegExp(name) }).first().click();
  await expect(b.getByText(`${listings.length} selected`)).toBeVisible();
  await b.getByRole("button", { name: /^7\s*Days$/i }).click();
  const gj = b.getByTestId("ad-state-GJ");
  if (await gj.count()) {
    if ((await gj.getAttribute("aria-pressed")) !== "true") await gj.click();
    await expect(gj).toHaveAttribute("aria-pressed", "true");
  }
  const before = count(`select count(*) from public.advertisements where vendor_id = '${who.id}'`);
  const pay = page.getByRole("button", { name: /Pay & Publish/ });
  await expect(pay).toBeEnabled();
  await pay.click();
  await expect(page.getByText(/Your ads are waiting for Cosora's review/).first()).toBeVisible({ timeout: 60_000 });
  // One campaign per listing, of exactly this type, in review, for 7 days.
  const rows = sql(`select placement || '|' || status || '|' || round(extract(epoch from (ends_at - starts_at)) / 86400)
                    from public.advertisements where vendor_id = '${who.id}' order by created_at desc limit ${listings.length}`)
    .split("\n").filter(Boolean);
  expect(count(`select count(*) from public.advertisements where vendor_id = '${who.id}'`) - before, `${type.name}: one campaign per listing`)
    .toBe(listings.length);
  for (const r of rows) {
    const [placement, status, days] = r.split("|");
    expect(placement, `${type.name}: the placement bought`).toBe(type.id);
    expect(status).toBe("pending_review");
    expect(Number(days)).toBe(7);
  }
}

// ── 1. Buying ─────────────────────────────────────────────────────────────────────────────────────────────────────

for (const type of BUILDER_TYPES) {
  test(`buy ${type.name}: Gold and VIP, five listings each (10 campaigns)`, async ({ browser }) => {
    test.setTimeout(240_000);
    for (const [who, listings] of [[gold, GOLD_LISTINGS], [vip, VIP_LISTINGS]] as const) {
      const ctx = await sellerContext(browser, who, false);
      await payments(ctx);
      const page = await ctx.newPage();
      const errs = watch(page);
      await buy(page, who, type, [...listings]);
      const bad = errs.filter((e) => !/WebSocket|realtime/i.test(e));
      if (bad.length) note(`${type.name} (${who.email}): console errors: ${bad.join(" / ")}`);
      await ctx.close();
    }
    expect(count(`select count(*) from public.advertisements where vendor_id in ('${gold.id}', '${vip.id}') and placement = '${type.id}'`))
      .toBe(10);
  });
}

test("buy the Trusted Seal and the Verified Certificate: ten Free sellers, one of each", async ({ browser }) => {
  test.setTimeout(600_000);
  for (const v of verifiers) {
    const ctx = await sellerContext(browser, v, false);
    await payments(ctx);
    const page = await ctx.newPage();
    const errs = watch(page);
    for (const id of ["trustedSeal", "verifiedCertificate"]) {
      await page.goto(`${BUYER_URL}/advertisements#get-verified`);
      const box = page.getByTestId("get-verified");
      await expect(box).toBeVisible({ timeout: 30_000 });
      await box.getByTestId(`verify-${id}`).click();
      if (id === "verifiedCertificate") await expect(box.getByTestId("certificate-address")).toBeVisible();
      const ordersBefore = count(`select count(*) from public.ad_orders where vendor_id = '${v.id}'`);
      await box.getByTestId("verify-buy").click();
      await expect.poll(() => count(`select count(*) from public.ad_orders where vendor_id = '${v.id}' and status = 'paid'`),
        { timeout: 60_000, message: `${id}: the order is paid` }).toBe(ordersBefore + 1);
      await expect(page.locator("[data-sonner-toast]").first()).toBeVisible({ timeout: 30_000 });
    }
    const bad = errs.filter((e) => !/WebSocket|realtime/i.test(e));
    if (bad.length) note(`Get verified (${v.email}): console errors: ${bad.join(" / ")}`);
    await ctx.close();
  }
  const ids = verifiers.map((v) => `'${v.id}'`).join(",");
  writeFileSync(`${OUT}/verify-rows.txt`, sql(`select vendor_id || '|' || placement || '|' || status from public.advertisements where vendor_id in (${ids}) order by 1`));
  expect(count(`select count(*) from public.advertisements where vendor_id in (${ids}) and placement = 'trustedSeal'`), "ten seals").toBe(10);
  expect(count(`select count(*) from public.advertisements where vendor_id in (${ids}) and placement = 'verifiedCertificate'`), "ten certificates").toBe(10);
});

// ── 2. Cosora approves ────────────────────────────────────────────────────────────────────────────────────────────

test("Cosora approves every campaign in review", async () => {
  test.setTimeout(240_000);
  const all = [gold, vip, ...verifiers].map((w) => `'${w.id}'`).join(",");
  const pending = sql(`select id from public.advertisements where vendor_id in (${all}) and status = 'pending_review' order by created_at`)
    .split("\n").filter(Boolean);
  console.log(`in review: ${pending.length}`);
  const admin = await clientAs("admin");
  const failed: string[] = [];
  for (const id of pending) {
    const { error } = await admin.rpc("approve_ad_campaign", { p_ad_id: id, p_note: null });
    if (error) failed.push(`${id}: ${error.message}`);
  }
  if (failed.length) note(`approve_ad_campaign refused ${failed.length}: ${failed.slice(0, 3).join(" / ")}`);
  expect(failed).toEqual([]);
  const states = sql(`select placement || ':' || status || ':' || count(*) from public.advertisements where vendor_id in (${all})
                      group by placement, status order by 1`);
  writeFileSync(`${OUT}/states-after-approval.txt`, states);
  console.log(states);
  expect(count(`select count(*) from public.advertisements where vendor_id in (${all}) and status <> 'active'`), "every campaign is running").toBe(0);
  expect(count(`select count(*) from public.advertisements where vendor_id in (${all})`), "120 campaigns").toBe(120);
});

// ── 3. Where buyers meet them ─────────────────────────────────────────────────────────────────────────────────────

test("every campaign of every in-app type gets its turn, and each slot serves only its own types", async () => {
  test.setTimeout(240_000);
  const s = stack();
  const anon = createClient(s.API, s.ANON, { auth: { persistSession: false } });
  const ours = new Set(sql(`select id from public.advertisements where vendor_id in ('${gold.id}', '${vip.id}')`).split("\n").filter(Boolean));
  const report: Record<string, Record<string, number>> = {};
  sql("select admin.ad_turns_refresh(true)");
  for (const slot of Object.values(AD_SLOTS) as AdSlot[]) {
    if (slot.deferred) continue;
    const seen = new Map<string, string>();
    // Each round is a minute: what a visitor is given, the views of it, and the next turns. Twenty campaigns of two types
    // share at most 12 places, so a few rounds reach everyone; ten is room to spare.
    for (let round = 0; round < 10 && seen.size < slot.types.length * 10; round++) {
      const { data, error } = await anon.rpc("ads_for_place", { p_place: slot.id });
      expect(error, slot.id).toBeNull();
      const rows = data as { ad_id: string; placement: string }[];
      // A listing is in a row once, whatever its seller bought for it (2026-12-18): Gold and VIP's ten listings each have
      // a campaign of every type, so a slot of two types fills with ten.
      expect(rows.length, `${slot.id}: as many as it holds or as there are listings`).toBeGreaterThanOrEqual(Math.min(slot.max, 10));
      expect(new Set(rows.map((r) => (r as { product_id?: string }).product_id)).size, `${slot.id}: each listing once`).toBe(rows.length);
      for (const r of rows) if (ours.has(r.ad_id)) seen.set(r.ad_id, r.placement);
      const counted = await anon.rpc("ad_impressions", { p_ads: rows.map((r) => r.ad_id), p_place: slot.id, p_session: `adt-${round}` });
      expect(counted.error, "views are counted").toBeNull();
      sql("select admin.ad_impressions_fold(); select admin.ad_turns_refresh(true)");
    }
    const by: Record<string, number> = {};
    for (const t of seen.values()) by[t] = (by[t] ?? 0) + 1;
    report[slot.id] = by;
    for (const t of slot.types) expect(by[t] ?? 0, `${slot.id}: every one of the ten ${t} had its turn`).toBe(10);
    for (const p of Object.keys(by)) expect(slot.types as readonly string[], `${slot.id} serves only its types`).toContain(p);
  }
  writeFileSync(`${OUT}/slots.json`, JSON.stringify(report, null, 1));
  // The by-hand types are in no slot's list, so no page can be given one.
  const slotted = new Set((Object.values(AD_SLOTS) as AdSlot[]).filter((x) => !x.deferred).flatMap((x) => [...x.types]));
  for (const t of ["fbInsta", "googleProduct", "socialCombo", "directBroadcast"]) expect(slotted.has(t as never), `${t} has no slot`).toBe(false);
});

/** Opens a buyer page, scrolls to the end, and returns the ads the page asked for and the ones it put on screen. */
async function adsOnPage(ctx: BrowserContext, path: string, name: string): Promise<{ asked: string[]; shown: string[]; errs: string[] }> {
  const page = await ctx.newPage();
  const errs = watch(page);
  const asked = new Set<string>();
  const shown = new Set<string>();
  page.on("response", async (r) => {
    const u = r.url();
    if (/\/rpc\/ads_for_place/.test(u) && r.ok()) {
      try { for (const a of (await r.json()) as { ad_id: string }[]) asked.add(a.ad_id); } catch { /* not json */ }
    }
  });
  page.on("request", (r) => {
    const u = r.url();
    if (/\/rpc\/ad_impressions?$/.test(u)) {
      try {
        const b = r.postDataJSON() as { p_ads?: string[]; ad?: string };
        for (const id of b.p_ads ?? []) shown.add(id);
        if (b.ad) shown.add(b.ad);
      } catch { /* no body */ }
    }
  });
  await page.goto(`${BUYER_URL}${path}`);
  await page.waitForLoadState("networkidle").catch(() => {});
  for (let i = 0; i < 40; i++) {
    await page.mouse.wheel(0, 900);
    await page.waitForTimeout(250);
  }
  // Rails scroll sideways: bring every card of every rail into view once.
  await page.evaluate(async () => {
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(".overflow-x-auto"))) {
      el.scrollIntoView({ block: "center" });
      for (let x = 0; x <= el.scrollWidth; x += 300) { el.scrollLeft = x; await new Promise((r) => setTimeout(r, 120)); }
    }
  });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
  await page.close();
  return { asked: [...asked], shown: [...shown], errs: errs.filter((e) => !/WebSocket|realtime/i.test(e)) };
}

test("buyer pages ask for and show the campaigns of their slots", async ({ browser }) => {
  test.setTimeout(600_000);
  const placementOf = new Map(sql(`select id || '|' || placement from public.advertisements where vendor_id in ('${gold.id}', '${vip.id}')`)
    .split("\n").filter(Boolean).map((l) => l.split("|") as [string, string]));
  const pages: { path: string; name: string; types: string[]; signedIn?: boolean }[] = [
    { path: "/home/new-arrivals", name: "new-arrivals", types: ["openListing", "storePromotion", "brandAd"] },
    { path: "/home/trends", name: "trends", types: ["featuredProduct", "wholesalerPick"] },
    { path: "/home/sale", name: "sale", types: ["openListing", "featuredProduct"] },
    { path: "/home/for-you", name: "for-you", types: ["openListing", "featuredProduct"], signedIn: true },
    { path: "/home/followings", name: "following", types: ["openListing", "storePromotion", "brandAd"], signedIn: true },
    { path: "/search", name: "search", types: ["searchListing", "openListing"] },
    // The fixtures' own listings: a search for something else doesn't bring these ads (ads-serving.spec.ts).
    { path: "/search/results?q=Adt", name: "search-results", types: ["searchListing", "featuredProduct"] },
    // The listing page's rail takes the on-platform card types of the listing's category (ON_PLATFORM_CARD_TYPES).
    { path: `/product/${sql(`select id from public.products where vendor_id = '${vip.id}' order by created_at limit 1`).split("\n")[0]}`,
      name: "product-page", types: ["openListing", "featuredProduct", "wholesalerPick", "storePromotion", "brandAd"] },
  ];
  const report: Record<string, unknown> = {};
  for (const p of pages) {
    const ctx = p.signedIn
      ? await sellerContext(browser, shopper, true)
      : await browser.newContext({ viewport: { width: 390, height: 844 } });
    const r = await adsOnPage(ctx, p.path, p.name);
    await ctx.close();
    const typesOf = (ids: string[]) => {
      const by: Record<string, number> = {};
      for (const id of ids) { const t = placementOf.get(id); if (t) by[t] = (by[t] ?? 0) + 1; }
      return by;
    };
    const asked = typesOf(r.asked), shown = typesOf(r.shown);
    report[p.name] = { asked, shown, errors: r.errs };
    console.log(p.name, JSON.stringify({ asked, shown }));
    for (const t of p.types) {
      if (!asked[t]) note(`${p.name} (${p.path}): never asked for ${t}`);
      if (!shown[t]) note(`${p.name} (${p.path}): no ${t} card reached the screen`);
    }
    for (const t of Object.keys(shown)) if (!p.types.includes(t)) note(`${p.name}: showed ${t}, which isn't sold for this page`);
    if (r.errs.length) note(`${p.name}: console errors: ${r.errs.join(" / ")}`);
  }
  writeFileSync(`${OUT}/pages.json`, JSON.stringify(report, null, 1));
});

test("the Trusted Seal shows on the sellers' listings, and the certificates wait for printing", async ({ browser }) => {
  test.setTimeout(180_000);
  const ids = verifiers.map((v) => `'${v.id}'`).join(",");
  // The seal: the seller's verified-until date runs, and the badge is on the listing page.
  expect(count(`select count(*) from public.vendor_profiles where id in (${ids}) and ad_verified_until > now()`), "ten sellers sealed").toBe(10);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const pid = sql(`select id from public.products where vendor_id = '${verifiers[0].id}' limit 1`).split("\n")[0];
  await page.goto(`${BUYER_URL}/product/${pid}`);
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.screenshot({ path: `${OUT}/seal-product.png`, fullPage: false });
  const sealed = await page.getByText(/Trusted Seal|Trusted Seller|Verified/i).count();
  if (!sealed) note("A sealed seller's listing page shows no seal text");
  await ctx.close();
  // The certificate: one order each, waiting for Cosora to print and post it.
  const certs = sql(`select status || ':' || count(*) from public.certificate_orders where vendor_id in (${ids}) group by status`).trim();
  writeFileSync(`${OUT}/certificates.txt`, certs);
  expect(count(`select count(*) from public.certificate_orders where vendor_id in (${ids})`), "ten certificate orders").toBe(10);
});

test("Cosora-Admin's Manual work lists the forty by-hand campaigns, and marking one done tells the seller", async () => {
  const admin = await clientAs("admin");
  const { data, error } = await admin.rpc("admin_ad_manual_list", {});
  expect(error).toBeNull();
  const rows = (data as { ad_id?: string; id?: string; vendor_id: string; placement?: string }[])
    .filter((r) => r.vendor_id === gold.id || r.vendor_id === vip.id);
  writeFileSync(`${OUT}/manual-list.json`, JSON.stringify(rows.slice(0, 3), null, 1));
  expect(rows.length, "forty by-hand campaigns listed").toBe(40);
  const first = rows[0];
  const id = first.ad_id ?? first.id!;
  const before = count(`select count(*) from public.notifications where profile_id = '${first.vendor_id}'`);
  const { error: e2 } = await admin.rpc("admin_ad_manual_done", { p_ad: id, p_done: true, p_note: "Posted on Facebook and Instagram" });
  if (e2) note(`admin_ad_manual_done: ${e2.message}`);
  expect(e2).toBeNull();
  expect(count(`select count(*) from public.notifications where profile_id = '${first.vendor_id}'`), "the seller is told").toBeGreaterThan(before);
});

test("the seller's page lists the running campaigns", async ({ browser }) => {
  for (const who of [gold, vip]) {
    const ctx = await sellerContext(browser, who, false);
    const page = await ctx.newPage();
    const errs = watch(page);
    await page.goto(`${BUYER_URL}/advertisements`);
    await page.waitForLoadState("networkidle").catch(() => {});
    const yours = page.getByText("Your Campaigns").first();
    await yours.scrollIntoViewIfNeeded();
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${OUT}/campaigns-${who === gold ? "gold" : "vip"}.png`, fullPage: true });
    // A campaign that runs only outside the app says it is running, not that buyers are being shown it (2026-12-18);
    // Direct Broadcast is sold per message, so its line carries no per-day figure.
    const row = (name: string) => page.locator("div.rounded-xl.border.border-gray-100.p-3", { hasText: name }).first();
    const social = row("— Social Media Combo");
    await expect(social).toContainText("Running until");
    await expect(social).not.toContainText("being shown to buyers");
    const broadcast = row("— Direct Broadcast");
    await expect(broadcast).toContainText("broadcast messages per listing");
    await expect(broadcast).not.toContainText("/day");
    await expect(row("— Open Listing Ad")).toContainText("being shown to buyers");
    const bad = errs.filter((e) => !/WebSocket|realtime/i.test(e));
    if (bad.length) note(`Your Campaigns (${who.email}): console errors: ${bad.join(" / ")}`);
    await ctx.close();
  }
});
