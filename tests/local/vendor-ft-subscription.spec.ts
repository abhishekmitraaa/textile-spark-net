/**
 * Seller-side feature test, Subscription and My Payments (documentation/vendor-feature-test-2026-12-12.md).
 *
 * The plan checkout through the real payment functions (f3_edge_runtime :8099, Razorpay's test keys) against a Razorpay
 * mock on :8787: a yearly plan with a discount code, paid once without autopay; the order, the subscription and the
 * invoice are read back. Upgrades, downgrades, the guarantee, autopay and the lifecycle have their own specs
 * (plans-and-refunds, subscriptions-p0…p13, subs-review-*), run beside this one. Then every page is measured.
 *
 *     LOCAL_BUYER_URL=http://localhost:8095 LOCAL_ADMIN_URL=http://localhost:5185 \
 *       npx playwright test -c playwright.local.config.ts tests/local/vendor-ft-subscription.spec.ts
 */
import { expect, test, type BrowserContext } from "@playwright/test";
import { createHmac } from "node:crypto";
import { createServer, type Server } from "node:http";
import { cleanup, flagsLikeProduction, liveProduct, look, restoreFlags, seller, sellerContext, watch, type Who } from "./vendor-ft-fixtures";
import { BUYER_URL, sql } from "./stack";

test.describe.configure({ mode: "default" });

const EDGE = process.env.LOCAL_EDGE_URL ?? "http://localhost:8099";
const KEY_SECRET = process.env.LOCAL_RAZORPAY_KEY_SECRET ?? "local_mock_secret";
const CODE = "VFTYEAR20";

let buyerOfPlan: Who, gold: Who;
let mock: Server | null = null;
const asked: number[] = [];

test.beforeAll(async () => {
  cleanup();
  flagsLikeProduction();
  sql(`delete from admin.discount_redemptions where code_id in (select id from admin.discount_codes where code = '${CODE}');
       delete from admin.discount_codes where code = '${CODE}';
       insert into admin.discount_codes (code, kind, value, applies_to, plan_ids, note)
       values ('${CODE}', 'percent', 20, 'vendor_plan', '{silver}', 'Seller feature test');`);
  buyerOfPlan = await seller("subs-buy", "free");
  gold = await seller("subs-gold", "gold");
  sql(`update public.vendor_profiles set area = 'Udhna', city = 'Surat', state_code = 'GJ', postal_code = '394210', country_code = 'IN'
       where id in ('${buyerOfPlan.id}', '${gold.id}');`);
  await liveProduct(gold.id, "Gold seller mulmul");
  let n = 0;
  mock = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => { body += c; });
    req.on("end", () => {
      if (req.method === "POST" && req.url === "/v1/orders") {
        const o = JSON.parse(body || "{}");
        asked.push(Number(o.amount));
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ id: `order_vftsub_${Date.now()}_${++n}`, amount: o.amount, currency: "INR", status: "created" }));
      } else { res.writeHead(404); res.end("{}"); }
    });
  });
  await new Promise<void>((resolve) => mock!.listen(8787, "0.0.0.0", () => resolve()));
});

test.afterAll(async () => {
  await new Promise<void>((resolve) => (mock ? mock.close(() => resolve()) : resolve()));
  if (process.env.VFT_KEEP !== "1") {
    cleanup();
    sql(`delete from admin.discount_redemptions where code_id in (select id from admin.discount_codes where code = '${CODE}');
         delete from admin.discount_codes where code = '${CODE}';`);
  }
  restoreFlags();
});

async function payments(ctx: BrowserContext): Promise<void> {
  await ctx.route(/\/functions\/v1\/(subscription-create-order|subscription-verify-payment|discount-quote|invoice-render)$/, async (route) => {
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
        const paymentId = `pay_vftsub_${Date.now()}`;
        void w.__rzpSignOrder(this.o.order_id, paymentId).then((signature) =>
          this.o.handler({ razorpay_order_id: this.o.order_id, razorpay_payment_id: paymentId, razorpay_signature: signature }));
      }
    };
  });
}

test("Silver yearly with a 20% code, no autopay: the dialog's total is what Razorpay is asked for, and the invoice follows", async ({ browser }) => {
  test.setTimeout(150_000);
  const ctx = await sellerContext(browser, buyerOfPlan, false);
  await payments(ctx);
  const page = await ctx.newPage();
  const errs = watch(page);
  await page.goto(`${BUYER_URL}/subscription`);
  await page.getByRole("switch", { name: "Bill yearly" }).click();
  await page.getByRole("button", { name: /^Choose Silver/ }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("₹14,990").first()).toBeVisible();
  await dialog.getByText("Have a discount code?").click();
  await dialog.getByPlaceholder("Enter code").fill(CODE);
  await dialog.getByRole("button", { name: "Apply" }).click();
  // ₹14,990 − 20% (₹2,998) = ₹11,992; GST 18% = ₹2,158.56 → ₹14,150.56 or rounded as the server rounds.
  await expect(dialog.getByText(/2,998/).first()).toBeVisible({ timeout: 20_000 });
  const autopay = dialog.locator("#autopay");
  if (await autopay.count()) { if (await autopay.isChecked()) await autopay.click(); }
  const pay = dialog.getByRole("button", { name: /^Pay / });
  const shown = Number((await pay.innerText()).replace(/[^\d.]/g, ""));
  expect(Math.round(shown), "Pay = (list − code) + 18% GST").toBe(Math.round(11992 * 1.18));
  await pay.click();
  await expect(page.getByText("You're now on Silver!")).toBeVisible({ timeout: 45_000 });
  expect(asked.at(-1), "Razorpay was asked for the dialog's total").toBe(Math.round(shown * 100));

  expect(sql(`select plan_id || '|' || billing_cycle || '|' || status || '|' || round(extract(epoch from (current_period_end - current_period_start)) / 86400)
              from public.vendor_subscriptions where vendor_id = '${buyerOfPlan.id}'`)).toMatch(/^silver\|yearly\|active\|36[56]$/);
  const inv = sql(`select id || '|' || discount_amount || '|' || payment_mode from public.subscription_invoices where vendor_id = '${buyerOfPlan.id}'`);
  const [invoiceId, discount, mode] = inv.split("|");
  expect(Number(discount)).toBe(2998);
  expect(mode).toBe("test");
  // The plan in force everywhere: the sidebar's chip and the plan's limits.
  await page.goto(`${BUYER_URL}/subscription`);
  await expect(page.getByTestId("plan-status")).toHaveText(/active/i);
  await page.goto(`${BUYER_URL}/subscription/invoice/${invoiceId}`);
  await expect(page.getByText(/VFTYEAR20|Discount/).first()).toBeVisible();
  await page.goto(`${BUYER_URL}/my-payments`);
  await expect(page.getByText(/Silver/).first()).toBeVisible();
  expect(errs).toEqual([]);
  await ctx.close();
});

test("A code for another plan is refused at the dialog, in words", async ({ browser }) => {
  const ctx = await sellerContext(browser, gold, false);
  await payments(ctx);
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/subscription`);
  await page.getByRole("button", { name: /^(Upgrade to|Choose) Cosora VIP/ }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText("Have a discount code?").click();
  await dialog.getByPlaceholder("Enter code").fill(CODE);
  await dialog.getByRole("button", { name: "Apply" }).click();
  const note = dialog.getByRole("alert").first();
  await expect(note).toBeVisible({ timeout: 20_000 });
  expect(await note.innerText()).not.toMatch(/_|error|undefined/i);
  await ctx.close();
});

// ── How the pages look ────────────────────────────────────────────────────────────────────────────────────────────

for (const phone of [true, false]) {
  for (const [route, who] of [["/subscription", "gold"], ["/my-payments", "buy"], ["/subscription#plans", "buy"]] as const) {
    test(`look ${route} ${phone ? "phone" : "desktop"} (${who})`, async ({ browser }) => {
      const w = who === "gold" ? gold : buyerOfPlan;
      const ctx = await sellerContext(browser, w, phone);
      const page = await ctx.newPage();
      const errs = watch(page);
      const issues = await look(page, route, `subs${route.replace(/[/#]/g, "_")}-${who}`, phone);
      console.log(route, who, phone ? "phone" : "desktop", JSON.stringify(issues));
      expect(errs).toEqual([]);
      expect.soft(issues.filter((i) => ["overflow", "brokenWord", "clipped", "overlap", "coral"].includes(i.kind))).toEqual([]);
      await ctx.close();
    });
  }
  test(`look invoice ${phone ? "phone" : "desktop"}`, async ({ browser }) => {
    const invoiceId = sql(`select id from public.subscription_invoices where vendor_id = '${buyerOfPlan.id}' limit 1`);
    test.skip(!invoiceId, "the purchase test makes the invoice");
    const ctx = await sellerContext(browser, buyerOfPlan, phone);
    const page = await ctx.newPage();
    const issues = await look(page, `/subscription/invoice/${invoiceId}`, "subs_invoice", phone);
    console.log("invoice", phone ? "phone" : "desktop", JSON.stringify(issues));
    expect.soft(issues.filter((i) => ["overflow", "brokenWord", "clipped", "overlap", "coral"].includes(i.kind))).toEqual([]);
    await ctx.close();
  });
}
