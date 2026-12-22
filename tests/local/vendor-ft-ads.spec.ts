/**
 * Seller-side feature test, Advertisements (documentation/vendor-feature-test-2026-12-12.md).
 *
 * Synthetic sellers (vft-ads-*@cosora.test) on Gold, Basic and Free, with live listings, campaigns in every state and a
 * competitor in the same category. The checkout goes through the real payment functions in f3_edge_runtime (:8099,
 * copy them with scripts/local-stack/copy-functions.mjs) against a Razorpay mock on :8787, as ad-gst-checkout does.
 * Then every ad page is measured on a phone and a laptop.
 *
 *     LOCAL_BUYER_URL=http://localhost:8095 LOCAL_ADMIN_URL=http://localhost:8095 \
 *       npx playwright test -c playwright.local.config.ts tests/local/vendor-ft-ads.spec.ts
 */
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { createHmac } from "node:crypto";
import { createServer, type Server } from "node:http";
import { cleanup, flagsLikeProduction, liveProduct, look, restoreFlags, seller, sellerContext, watch, type Who } from "./vendor-ft-fixtures";
import { BUYER_URL, sql } from "./stack";

// Not serial: a failing check mustn't hide the ones after it. A failure restarts the worker, which seeds afresh.
test.describe.configure({ mode: "default" });

const EDGE = process.env.LOCAL_EDGE_URL ?? "http://localhost:8099";
const KEY_SECRET = process.env.LOCAL_RAZORPAY_KEY_SECRET ?? "local_mock_secret";

let gold: Who, basic: Who, free: Who, nopan: Who, rival: Who;
const goldProducts: string[] = [];
const ads: Record<string, string> = {};
let mock: Server | null = null;
const asked: number[] = [];

/** A campaign in a given state. Inserts always land in review (trg_ads_moderation), so the state is set after. */
function ad(vendor: string, product: string | null, title: string, status: string, reason?: string, days = 14): string {
  const id = sql(`insert into public.advertisements (vendor_id, product_id, title, placement, daily_budget, starts_at, ends_at,
                    target_states)
                  values ('${vendor}', ${product ? `'${product}'` : "null"}, '${title.replace(/'/g, "''")}', 'openListing,searchListing',
                    300, now() - interval '3 days', now() + interval '${days - 3} days', '{GJ,MH}') returning id`).split("\n")[0];
  sql(`set session_replication_role = replica;
       update public.advertisements set status = '${status}', impressions = 1234, clicks = 56,
         moderation_reason = ${reason ? `'${reason}'` : "null"}, moderated_at = ${status === "pending_review" ? "null" : "now()"}
         ${status === "expired" ? ", starts_at = now() - interval '20 days', ends_at = now() - interval '6 days'" : ""}
       where id = '${id}';
       set session_replication_role = origin;`);
  return id;
}

test.beforeAll(async () => {
  cleanup();
  flagsLikeProduction();
  gold = await seller("ads-gold", "gold", { pan: true });
  basic = await seller("ads-basic", "basic", { pan: true });
  free = await seller("ads-free", "free");
  nopan = await seller("ads-nopan", "gold");
  rival = await seller("ads-rival", "silver", { pan: true });
  for (const n of ["Organic cotton poplin 60s", "Linen slub fabric, natural", "Rayon crepe printed florals with a long name for wrapping"]) {
    goldProducts.push(await liveProduct(gold.id, n, { price: 186.5 }));
  }
  await liveProduct(basic.id, "Basic seller cambric");
  await liveProduct(free.id, "Free seller twill");
  await liveProduct(nopan.id, "No PAN seller voile");
  const rivalProduct = await liveProduct(rival.id, "Rival georgette 60 GSM");
  ads.active = ad(gold.id, goldProducts[0], "Organic cotton poplin 60s", "active");
  ads.review = ad(gold.id, goldProducts[1], "Linen slub fabric, natural", "pending_review");
  ads.changes = ad(gold.id, goldProducts[2], "Rayon crepe printed florals with a long name for wrapping", "changes_requested", "Photo is blurry; upload a sharper one.");
  ads.rejected = ad(gold.id, goldProducts[0], "Organic cotton poplin 60s", "rejected", "The listing price is missing.");
  ads.expired = ad(gold.id, goldProducts[1], "Linen slub fabric, natural", "expired");
  ads.rival = ad(rival.id, rivalProduct, "Rival georgette 60 GSM", "active");

  let n = 0;
  mock = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => { body += c; });
    req.on("end", () => {
      if (req.method === "POST" && req.url === "/v1/orders") {
        const o = JSON.parse(body || "{}");
        asked.push(Number(o.amount));
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ id: `order_vft_${Date.now()}_${++n}`, amount: o.amount, currency: "INR", status: "created" }));
      } else { res.writeHead(404); res.end("{}"); }
    });
  });
  await new Promise<void>((resolve) => mock!.listen(8787, "0.0.0.0", () => resolve()));
});

test.afterAll(async () => {
  await new Promise<void>((resolve) => (mock ? mock.close(() => resolve()) : resolve()));
  if (process.env.VFT_KEEP !== "1") cleanup();
  restoreFlags();
});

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
        const paymentId = `pay_vft_${Date.now()}`;
        void w.__rzpSignOrder(this.o.order_id, paymentId).then((signature) =>
          this.o.handler({ razorpay_order_id: this.o.order_id, razorpay_payment_id: paymentId, razorpay_signature: signature }));
      }
    };
  });
}

const builder = (page: Page) => page.locator("#adCreationSteps");
const rupees = (t: string) => Number(t.replace(/[^\d]/g, ""));

// ── 1. Building and buying a campaign ────────────────────────────────────────────────────────────────────────────

test("Gold: two listings, 14 days, two states, a category: the price shown is the price charged, and both go to review", async ({ browser }) => {
  test.setTimeout(150_000);
  const ctx = await sellerContext(browser, gold, false);
  await payments(ctx);
  const page = await ctx.newPage();
  const errs = watch(page);
  await page.goto(`${BUYER_URL}/advertisements`);
  const b = builder(page);
  await expect(b).toBeVisible();
  // Open Listing Ad is preselected; add Search Listing Ad.
  await b.getByRole("button", { name: /Search Listing Ad/ }).first().click();
  await b.getByRole("button", { name: /Organic cotton poplin 60s/ }).click();
  await b.getByRole("button", { name: /Linen slub fabric/ }).click();
  await expect(b.getByText("2 selected")).toBeVisible();
  await b.getByRole("button", { name: /^14\s*Days$/i }).click();
  await b.getByTestId("ad-state-GJ").click();
  await b.getByTestId("ad-state-MH").click();
  await expect(b.getByTestId("ad-state-GJ")).toHaveAttribute("aria-pressed", "true");

  // Price: Open Listing ₹22 + Search Listing ₹35 a day, 14 days, 2 listings = ₹1,596; GST 18% = ₹287 (rounded).
  const pay = page.getByRole("button", { name: /Pay & Publish/ });
  await expect(pay).toBeVisible();
  const shown = rupees(await pay.innerText());
  expect(shown, "Pay shows list + 18% GST").toBe(Math.round(1596 * 1.18));
  await pay.click();
  const toast = page.locator("[data-sonner-toast]").first();
  await expect(toast).toBeVisible({ timeout: 45_000 });
  console.log("toast:", await toast.innerText());
  await expect(page.getByText("Payment received. Your ads are waiting for Cosora's review")).toBeVisible({ timeout: 45_000 });
  expect(asked.at(-1), "Razorpay was asked for exactly what Pay showed (paise)").toBe(shown * 100);

  const rows = sql(`select product_id || '|' || status || '|' || array_to_string(target_states, ',') || '|' || placement || '|' ||
                      round(extract(epoch from (ends_at - starts_at)) / 86400)
                    from public.advertisements where vendor_id = '${gold.id}' and ad_order_id is not null
                    order by product_id`).split("\n").filter(Boolean);
  expect(rows.length, "one campaign per listing").toBe(2);
  for (const r of rows) {
    const [, status, states, placement, days] = r.split("|");
    expect(status).toBe("pending_review");
    expect(states.split(",").sort()).toEqual(["GJ", "MH"]);
    expect(placement.split(",").sort()).toEqual(["openListing", "searchListing"]);
    expect(Number(days)).toBe(14);
  }
  expect(sql(`select amount || '|' || taxable_paise || '|' || gst_paise from public.ad_orders where vendor_id = '${gold.id}' order by created_at desc limit 1`))
    .toBe(`${shown * 100}|159600|${shown * 100 - 159600}`);
  // The builder is cleared after a purchase, so a second tap can't buy it again (SH-091).
  await expect(b.getByText("0 selected")).toBeVisible();
  expect(errs.filter((e) => !/WebSocket/.test(e))).toEqual([]);
  await ctx.close();
});

// Vendor check 2026-12-23: with an ad type already chosen, a goal suggests the types that serve it and adds them only
// when the seller taps Add ("Message you" used to put Direct Broadcast, ₹1,500, on the bill by itself).
test("A goal suggests the ad types that serve it; Add puts them in", async ({ browser }) => {
  const ctx = await sellerContext(browser, gold, false);
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/advertisements`);
  const b = builder(page);
  await b.getByRole("button", { name: /Visit your profile/ }).click();
  const toast = page.locator("[data-sonner-toast]").filter({ hasText: "Suits this goal" });
  await expect(toast).toBeVisible();
  await expect(b.getByRole("button", { name: /Store Promotion/ }).first()).toHaveAttribute("aria-pressed", "false");
  await toast.getByRole("button", { name: "Add" }).click();
  await expect(b.getByRole("button", { name: /Store Promotion/ }).first()).toHaveAttribute("aria-pressed", "true");
  await ctx.close();
});

test("Basic reaches one state: a second is refused with the plan named", async ({ browser }) => {
  const ctx = await sellerContext(browser, basic, false);
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/advertisements`);
  const b = builder(page);
  const picked = b.locator("[data-testid^=ad-state-][aria-pressed=true]");
  // A plan that reaches one state starts on the seller's own state (Gujarat).
  await expect(picked).toHaveCount(1);
  await expect(b.getByTestId("ad-state-GJ")).toHaveAttribute("aria-pressed", "true");
  await b.getByTestId("ad-state-MH").click();
  await expect(page.getByText(/Your plan targets up to 1 location/)).toBeVisible();
  await expect(picked).toHaveCount(1);
  await ctx.close();
});

test("Free: no campaign checkout, but the seal and the certificate are on sale", async ({ browser }) => {
  const ctx = await sellerContext(browser, free, false);
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/advertisements`);
  const b = builder(page);
  await b.getByRole("button", { name: /Free seller twill/ }).click();
  await expect(page.getByText("Advertising is a paid feature")).toBeVisible();
  await expect(page.getByRole("button", { name: /Pay & Publish/ })).toHaveCount(0);
  await expect(page.getByTestId("get-verified")).toBeVisible();
  await expect(page.getByTestId("verify-trustedSeal")).toBeVisible();
  await ctx.close();
});

test("A paid campaign needs the identity document approved first", async ({ browser }) => {
  test.setTimeout(90_000);
  const ctx = await sellerContext(browser, nopan, false);
  await payments(ctx);
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/advertisements`);
  const b = builder(page);
  await b.getByRole("button", { name: /No PAN seller voile/ }).click();
  const before = asked.length;
  await page.getByRole("button", { name: /Pay & Publish/ }).click();
  await expect(page.getByText(/approved your identity document/).first()).toBeVisible({ timeout: 30_000 });
  expect(asked.length, "no Razorpay order").toBe(before);
  expect(sql(`select count(*) from public.ad_orders where vendor_id = '${nopan.id}'`)).toBe("0");
  await ctx.close();
});

// ── 2. Campaigns after the purchase ───────────────────────────────────────────────────────────────────────────────

test("Your Campaigns: each state in words; pause and resume a running campaign", async ({ browser }) => {
  const ctx = await sellerContext(browser, gold, false);
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/advertisements`);
  const card = (title: string, label: string) => page.locator("div.rounded-xl.border", { hasText: title }).filter({ hasText: label }).first();
  await expect(card("Organic cotton poplin 60s", "Not approved")).toContainText("The listing price is missing.");
  await expect(card("Rayon crepe", "Changes needed")).toContainText("Photo is blurry");
  await expect(card("Linen slub fabric", "Finished")).toBeVisible();
  const live = card("Organic cotton poplin 60s", "Pause");
  await live.getByRole("button", { name: "Pause" }).click();
  await expect.poll(() => sql(`select status from public.advertisements where id = '${ads.active}'`)).toBe("paused_by_vendor");
  await expect(live.getByRole("button", { name: "Resume" })).toBeVisible();
  await live.getByRole("button", { name: "Resume" }).click();
  await expect.poll(() => sql(`select status from public.advertisements where id = '${ads.active}'`)).toBe("active");
  await ctx.close();
});

test("Your Campaigns (was Old Advertisements): finished campaigns, placements in words; Edit and resubmit opens that campaign", async ({ browser }) => {
  const ctx = await sellerContext(browser, gold, false);
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/old-advertisements`);
  await expect(page.getByText("Linen slub fabric, natural").first()).toBeVisible();
  await expect(page.getByText(/Placement: .*Open Listing/).first()).toBeVisible();
  const resubmit = page.getByRole("link", { name: "Edit and resubmit" }).first();
  await resubmit.click();
  await expect(page).toHaveURL(/\/advertisements/);
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("dialog")).toContainText("Photo is blurry");
  await ctx.close();
});

test("Competitor Ads: anonymous benchmarks for the seller's category, naming no competitor", async ({ browser }) => {
  const ctx = await sellerContext(browser, gold, false);
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/competitor-ads`);
  await expect(page.getByRole("heading", { name: "Category Benchmarks" })).toBeVisible();
  await page.waitForLoadState("networkidle").catch(() => {});
  const text = await page.locator("main").innerText();
  console.log("benchmarks:", text.replace(/\s+/g, " ").slice(0, 900));
  expect(text).not.toContain("Rival georgette");
  expect(text).not.toContain("vft-ads-rival");
  await ctx.close();
});

// ── 3. How the pages look ─────────────────────────────────────────────────────────────────────────────────────────

test("An old link to the ad slideshow opens Advertise", async ({ browser }) => {
  const ctx = await sellerContext(browser, gold, false);
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/advertisement-slideshow`);
  await expect(page).toHaveURL(/\/advertisements$/);
  await expect(page.locator("#adCreationSteps")).toBeVisible();
  await ctx.close();
});

const ROUTES = ["/advertisements", "/old-advertisements", "/competitor-ads"];
for (const phone of [true, false]) {
  for (const route of ROUTES) {
    test(`look ${route} ${phone ? "phone" : "desktop"}`, async ({ browser }) => {
      const ctx = await sellerContext(browser, gold, phone);
      const page = await ctx.newPage();
      const errs = watch(page);
      const issues = await look(page, route, `ads${route.replace(/\//g, "_")}-gold`, phone);
      const serious = issues.filter((i) => ["overflow", "brokenWord", "clipped", "overlap", "coral"].includes(i.kind));
      console.log(route, phone ? "phone" : "desktop", JSON.stringify(issues, null, 0));
      expect(errs.filter((e) => !/WebSocket/.test(e)), "no page errors").toEqual([]);
      expect.soft(serious, "no overflow, broken words, clipped text, overlaps or buyer coral").toEqual([]);
      await ctx.close();
    });
  }
}
