/**
 * GST on top of an ad purchase, end to end (2026-12-06; documentation/ad-gst-invoices-plan-2026-12-06.md). Local stack
 * only.
 *
 * The payment functions run in f3_edge_runtime on :8099 from the local stack's functions folder: copy this branch's
 * supabase/functions there first (scripts/local-stack/copy-functions.mjs). That runtime has Razorpay test keys and
 * RAZORPAY_API_URL pointed at a mock on :8787, which this spec runs itself, as certificate-address.spec.ts does.
 *   - Get verified shows the price, GST at 18% and the total, and Pay asks for the total;
 *   - Razorpay is asked for the total; the order stores the taxable value and the GST;
 *   - paying issues the document (a test document on Razorpay's test keys), which the receipt page shows.
 */
import { expect, test, type BrowserContext } from "@playwright/test";
import { createHmac } from "node:crypto";
import { createServer, type Server } from "node:http";
import { BUYER_URL, contextWithSession, freshAccount, sql } from "./stack";

const EDGE = process.env.LOCAL_EDGE_URL ?? "http://localhost:8099";
const KEY_SECRET = process.env.LOCAL_RAZORPAY_KEY_SECRET ?? "local_mock_secret";

let mock: Server | null = null;
const asked: number[] = [];
test.beforeAll(async () => {
  let n = 0;
  mock = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => { body += c; });
    req.on("end", () => {
      if (req.method === "POST" && req.url === "/v1/orders") {
        const o = JSON.parse(body || "{}");
        asked.push(Number(o.amount));
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ id: `order_gstui_${Date.now()}_${++n}`, amount: o.amount, currency: "INR", status: "created" }));
      } else {
        res.writeHead(404); res.end("{}");
      }
    });
  });
  await new Promise<void>((resolve) => mock!.listen(8787, "0.0.0.0", () => resolve()));
});
test.afterAll(async () => { await new Promise<void>((resolve) => (mock ? mock.close(() => resolve()) : resolve())); });

async function routePayments(ctx: BrowserContext): Promise<void> {
  await ctx.route(/\/functions\/v1\/(razorpay-create-order|razorpay-verify-payment|discount-quote)$/, async (route) => {
    const req = route.request();
    const name = new URL(req.url()).pathname.split("/").pop();
    if (req.method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: {
        "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
        "access-control-allow-methods": "POST, OPTIONS" } });
      return;
    }
    const res = await route.fetch({ url: `${EDGE}/${name}` });
    await route.fulfill({ response: res, headers: { ...res.headers(), "access-control-allow-origin": "*" } });
  });
}

async function fakeCheckout(ctx: BrowserContext): Promise<void> {
  await ctx.exposeFunction("__rzpSignOrder", (orderId: string, paymentId: string) =>
    createHmac("sha256", KEY_SECRET).update(`${orderId}|${paymentId}`).digest("hex"));
  await ctx.addInitScript(() => {
    type Opts = { order_id: string; handler: (r: Record<string, string>) => void };
    const w = window as unknown as { Razorpay: unknown; __rzpSignOrder: (o: string, p: string) => Promise<string> };
    w.Razorpay = class {
      constructor(private o: Opts) {}
      on() { /* payment.failed: never, here */ }
      open() {
        const paymentId = `pay_gstui_${Date.now()}`;
        void w.__rzpSignOrder(this.o.order_id, paymentId).then((signature) =>
          this.o.handler({ razorpay_order_id: this.o.order_id, razorpay_payment_id: paymentId, razorpay_signature: signature }));
      }
    };
  });
}

const made: string[] = [];
test.afterAll(() => {
  for (const id of made) {
    sql(`delete from public.ad_credit_notes where vendor_id = '${id}';
         delete from public.ad_invoices where vendor_id = '${id}';
         delete from admin.ad_review_log where ad_id in (select id from public.advertisements where vendor_id = '${id}');
         set session_replication_role = replica;
         delete from public.advertisements where vendor_id = '${id}';
         set session_replication_role = origin;
         delete from public.ad_orders where vendor_id = '${id}';`);
  }
});

test("Get verified shows GST on top, charges the total, and the document follows", async ({ browser }) => {
  test.setTimeout(120_000);
  const who = await freshAccount("gst-ui", { seller: true });
  made.push(who.id);
  sql(`update public.vendor_profiles set area = 'Udhna', city = 'Surat', state = 'Gujarat', state_code = 'GJ',
         postal_code = '394210', country_code = 'IN' where id = '${who.id}';`);
  const ctx = await contextWithSession(browser, who.session, { width: 1280, height: 1000 });
  await routePayments(ctx);
  await fakeCheckout(ctx);
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/advertisements#get-verified`);
  const section = page.getByTestId("get-verified");
  await section.scrollIntoViewIfNeeded();
  await section.getByTestId("verify-trustedSeal").click();

  // ₹44 + 18% (₹7.92, rounded to ₹8) = ₹52.
  await expect(section.getByTestId("verify-price")).toContainText("₹44");
  await expect(section.getByTestId("verify-gst")).toContainText("₹8");
  await expect(section.getByTestId("verify-total")).toContainText("₹52");
  await expect(section.getByTestId("verify-buy")).toContainText("₹52");

  await section.getByTestId("verify-buy").click();
  await expect(page.getByText(/Your badge appears once Cosora approves it/)).toBeVisible({ timeout: 30_000 });
  expect(asked.at(-1)).toBe(5_200);
  expect(sql(`select amount || '|' || taxable_paise || '|' || gst_paise from public.ad_orders where vendor_id = '${who.id}'`))
    .toBe("5200|4400|800");
  const order = sql(`select order_id from public.ad_orders where vendor_id = '${who.id}'`);
  // Razorpay's test keys: a test document, IGST (Gujarat buys from Haryana).
  expect(sql(`select document_type || '|' || igst_paise || '|' || total_paise from public.ad_invoices where order_id = '${order}'`))
    .toBe("test|800|5200");

  await page.goto(`${BUYER_URL}/my-payments/receipt/${order}`);
  await expect(page.getByRole("heading", { name: "TEST DOCUMENT" })).toBeVisible();
  await expect(page.getByTestId("gst-igst")).toContainText("₹8.00");
  await expect(page.getByTestId("invoice-total")).toContainText("₹52.00");
  await ctx.close();
});
