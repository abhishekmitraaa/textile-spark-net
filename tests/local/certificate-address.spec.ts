/**
 * The printed certificate is posted to the seller's registered address (Mitra, 2026-12-03), so it isn't sold without
 * one. Registration requires the area, the city and the PIN code; the shop or building line is optional.
 *
 * The payment functions run in f3_edge_runtime on :8099 from the local stack's functions folder: copy this branch's
 * supabase/functions there first (scripts/local-stack/copy-functions.mjs). That runtime has Razorpay test keys and
 * RAZORPAY_API_URL pointed at a mock on :8787, which this spec runs itself, as seller-home-medium-b.spec.ts does.
 */
import { expect, test, type BrowserContext } from "@playwright/test";
import { createHmac } from "node:crypto";
import { createServer, type Server } from "node:http";
import { BUYER_URL, clientAs, contextWithSession, freshAccount, sql, stack } from "./stack";
import { checkAdOrder } from "../../supabase/functions/_shared/adOrderChecks";

const EDGE = process.env.LOCAL_EDGE_URL ?? "http://localhost:8099";
const CERTIFICATE = { placementIds: ["verifiedCertificate"], days: 365, items: [], campaignLabel: "verifiedCertificate" };
const SEAL = { placementIds: ["trustedSeal"], days: 30, items: [], campaignLabel: "trustedSeal" };

const KEY_SECRET = process.env.LOCAL_RAZORPAY_KEY_SECRET ?? "local_mock_secret";

// A mock Razorpay that only creates orders, and a Checkout stand-in in the page that pays at once and signs as
// Razorpay does, so the real paid path runs end to end.
let mock: Server | null = null;
test.beforeAll(async () => {
  let n = 0;
  mock = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => { body += c; });
    req.on("end", () => {
      if (req.method === "POST" && req.url === "/v1/orders") {
        const o = JSON.parse(body || "{}");
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ id: `order_cert_${Date.now()}_${++n}`, amount: o.amount, currency: "INR", status: "created" }));
      } else {
        res.writeHead(404); res.end("{}");
      }
    });
  });
  await new Promise<void>((resolve) => mock!.listen(8787, "0.0.0.0", () => resolve()));
});
test.afterAll(async () => { await new Promise<void>((resolve) => (mock ? mock.close(() => resolve()) : resolve())); });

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
        const paymentId = `pay_cert_${Date.now()}`;
        void w.__rzpSignOrder(this.o.order_id, paymentId).then((signature) =>
          this.o.handler({ razorpay_order_id: this.o.order_id, razorpay_payment_id: paymentId, razorpay_signature: signature }));
      }
    };
  });
}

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

const made: string[] = [];
async function seller(prefix: string, address: Partial<Record<"address_line" | "area" | "city" | "state" | "postal_code", string>>) {
  const who = await freshAccount(prefix, { seller: true });
  made.push(who.id);
  const v = (s: string | undefined) => (s === undefined ? "null" : `'${s}'`);
  sql(`update public.vendor_profiles set address_line = ${v(address.address_line)}, area = ${v(address.area)},
         city = ${v(address.city)}, state = ${v(address.state)}, postal_code = ${v(address.postal_code)} where id = '${who.id}';`);
  return who;
}

test.afterAll(() => {
  for (const id of made) {
    sql(`delete from public.certificate_orders where vendor_id = '${id}';
         delete from admin.ad_review_log where ad_id in (select id from public.advertisements where vendor_id = '${id}');
         set session_replication_role = replica;
         delete from public.advertisements where vendor_id = '${id}';
         set session_replication_role = origin;
         delete from public.ad_credit_notes where vendor_id = '${id}'; delete from public.ad_invoices where vendor_id = '${id}'; delete from public.ad_orders where vendor_id = '${id}';`);
  }
});

test("the server sells the certificate only to a seller with a delivery address", async () => {
  const s = stack();
  const check = (id: string, spec: typeof CERTIFICATE) => checkAdOrder(s.API, s.SERVICE, id, spec);

  const cityOnly = await seller("cert-none", { city: "Surat" });
  expect(await check(cityOnly.id, CERTIFICATE)).toMatchObject({ ok: false, error: "no_delivery_address" });
  // The Trusted Seal is a badge: nothing is posted.
  expect(await check(cityOnly.id, SEAL)).toEqual({ ok: true });

  const noPin = await seller("cert-nopin", { address_line: "12 Ring Road", area: "Udhna", city: "Surat" });
  expect(await check(noPin.id, CERTIFICATE)).toMatchObject({ ok: false, error: "no_delivery_address" });

  // Exactly what registration requires: no shop or building line.
  const registered = await seller("cert-area", { area: "Udhna", city: "Surat", state: "Gujarat", postal_code: "394210" });
  expect(await check(registered.id, CERTIFICATE)).toEqual({ ok: true });

  // A request that skips the page is refused too, before an order exists to pay.
  const res = await fetch(`${EDGE}/razorpay-create-order`, {
    method: "POST",
    headers: { apikey: s.ANON, authorization: `Bearer ${cityOnly.session.access_token}`, "content-type": "application/json" },
    body: JSON.stringify({ spec: CERTIFICATE }),
  });
  expect(await res.json()).toMatchObject({ error: "no_delivery_address" });
  expect(sql(`select count(*) from public.ad_orders where vendor_id = '${cityOnly.id}'`)).toBe("0");
});

test("without a registered address the page says what to add; the Trusted Seal is still sold", async ({ browser }) => {
  const who = await seller("cert-ui-none", { city: "Surat" });
  const ctx = await contextWithSession(browser, who.session, { width: 1280, height: 1000 });
  await routePayments(ctx);
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/advertisements#get-verified`);
  const section = page.getByTestId("get-verified");
  await section.scrollIntoViewIfNeeded();
  await expect(section.getByTestId("certificate-needs-address")).toContainText("posted to your registered business address");
  await expect(section.getByTestId("verify-verifiedCertificate")).toBeDisabled();
  await expect(section.getByTestId("verify-trustedSeal")).toBeEnabled();
  await section.getByRole("link", { name: "Add your address" }).click();
  await expect(page).toHaveURL(/\/business-profile\?focus=contact-details$/);
  await ctx.close();
});

test("the certificate shows where it will be posted, the parcel carries that address, and it can be dispatched", async ({ browser }) => {
  const who = await seller("cert-ui-ok", { area: "Udhna", city: "Surat", state: "Gujarat", postal_code: "394210" });
  const ctx = await contextWithSession(browser, who.session, { width: 1280, height: 1000 });
  await routePayments(ctx);
  await fakeCheckout(ctx);
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/advertisements#get-verified`);
  const section = page.getByTestId("get-verified");
  await section.scrollIntoViewIfNeeded();
  await section.getByTestId("verify-verifiedCertificate").click();
  await expect(section.getByTestId("certificate-address")).toContainText("Udhna, Surat, Gujarat 394210");
  await section.getByTestId("verify-buy").click();
  await expect(page.getByText(/Your badge appears once Cosora approves it/)).toBeVisible({ timeout: 30_000 });
  expect(sql(`select area || '|' || city || '|' || postal_code || '|' || coalesce(address_line, 'no line')
                from public.certificate_orders where vendor_id = '${who.id}'`)).toBe("Udhna|Surat|394210|no line");

  // The delivery team can post it.
  const admin = await clientAs("admin");
  const id = sql(`select id from public.certificate_orders where vendor_id = '${who.id}'`);
  expect((await admin.rpc("certificate_mark_printed", { p_ad_certificate_id: id })).error).toBeNull();
  const sent = await admin.rpc("certificate_dispatch", { p_ad_certificate_id: id, p_courier: "Delhivery", p_tracking: "CERT-SPEC-1" });
  expect(sent.error).toBeNull();
  expect(sent.data).toBe("dispatched");
  await ctx.close();
});
