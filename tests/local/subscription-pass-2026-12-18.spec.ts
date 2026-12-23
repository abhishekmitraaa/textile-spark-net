/**
 * Subscription pass (documentation/subscription-pass-2026-12-18.md): one seller on each plan, and every feature the plan
 * gives, or doesn't, checked where the seller meets it.
 *
 *   - the database's answer (vendor_entitlements, read with the seller's own session);
 *   - the listing limit, by publishing as the seller until the database refuses;
 *   - the pages a plan opens (sidebar entries and the gated routes) and the ones it doesn't;
 *   - the Subscription page, the ads page, and the seal buyers see on the store page.
 *
 * Accounts are subpass-*@cosora.test (removed at the end). The switches are set to production's for the run.
 *
 *   LOCAL_STACK_ENV=../../.claude/tmp/local-stack-env.json LOCAL_BUYER_URL=http://localhost:8297 \
 *     node ../../node_modules/@playwright/test/cli.js test -c playwright.local.config.ts tests/local/subscription-pass-2026-12-18.spec.ts
 */
import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { mkdirSync, writeFileSync } from "node:fs";
import { createHmac } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { BrowserContext } from "@playwright/test";
import { BUYER_URL, freshAccount, service, sql, stack } from "./stack";
import { DESKTOP, PHONE } from "./vendor-ui-probe";

test.describe.configure({ mode: "default" });

type Plan = "free" | "basic" | "silver" | "gold" | "vip";
type Who = Awaited<ReturnType<typeof freshAccount>>;
const PLANS: Plan[] = ["free", "basic", "silver", "gold", "vip"];
const NAME: Record<Plan, string> = { free: "Free", basic: "Basic", silver: "Silver", gold: "Gold", vip: "Cosora VIP" };

/** What each plan should give (production's subscription_plans.limits on 2026-12-18). */
const WANT: Record<Plan, {
  cap: number; scope: string; seal: string; boost: number; featured: string; channels: string[]; crm: string;
  am: string; overseas: string; pages: Record<string, boolean>;
}> = {
  free: { cap: 10, scope: "none", seal: "none", boost: 0, featured: "none", channels: [], crm: "none", am: "none", overseas: "none",
    pages: { "/lead-alerts": false, "/overseas-leads": false, "/crm": false, "/crm/analytics": false, "/account-manager": false, "/visibility": false } },
  basic: { cap: 15, scope: "state_1", seal: "verified", boost: 1, featured: "none", channels: ["digest"], crm: "none", am: "none", overseas: "none",
    pages: { "/lead-alerts": true, "/overseas-leads": false, "/crm": false, "/crm/analytics": false, "/account-manager": false, "/visibility": true } },
  silver: { cap: 20, scope: "state_4", seal: "verified", boost: 2, featured: "top10", channels: ["app", "digest"], crm: "pipeline", am: "shared", overseas: "none",
    pages: { "/lead-alerts": true, "/overseas-leads": false, "/crm": true, "/crm/analytics": false, "/account-manager": true, "/visibility": true } },
  gold: { cap: 200, scope: "pan_india", seal: "gold", boost: 3, featured: "top5", channels: ["app", "email", "whatsapp", "sms"], crm: "analytics", am: "named", overseas: "gold",
    pages: { "/lead-alerts": true, "/overseas-leads": true, "/crm": true, "/crm/analytics": true, "/account-manager": true, "/visibility": true } },
  vip: { cap: -1, scope: "global", seal: "vip", boost: 4, featured: "spotlight", channels: ["app", "email", "whatsapp", "sms"], crm: "success", am: "vip", overseas: "vip",
    pages: { "/lead-alerts": true, "/overseas-leads": true, "/crm": true, "/crm/analytics": true, "/account-manager": true, "/visibility": true } },
};

const SHOTS = process.env.SUBPASS_SHOTS ?? "../../.claude/tmp/subpass-shots";
mkdirSync(SHOTS, { recursive: true });
const sellers = {} as Record<Plan, Who>;
const results: Record<string, unknown> = {};

function flagsLikeProduction(): void {
  sql(`update public.feature_flags set enabled = key not in ('bulk_import', 'careers_page') where true`);
}

function cleanup(): void {
  const ids = sql(`select coalesce(string_agg(id::text, ','), '') from auth.users where email like 'subpass-%@cosora.test'`).trim();
  if (!ids) return;
  const list = ids.split(",").map((i) => `'${i}'`).join(",");
  sql(`set session_replication_role = replica;
       delete from public.product_images where product_id in (select id from public.products where vendor_id in (${list}));
       delete from public.products where vendor_id in (${list});
       delete from public.subscription_grants where subscription_id in (select id from public.vendor_subscriptions where vendor_id in (${list}));
       delete from public.vendor_subscriptions where vendor_id in (${list});
       delete from public.vendor_contracts where vendor_id in (${list});
       delete from public.vendor_profiles where id in (${list});
       delete from public.notifications where profile_id in (${list});
       delete from public.terms_acceptances where profile_id in (${list});
       delete from public.profiles where id in (${list});
       delete from auth.users where id in (${list});
       set session_replication_role = origin;`);
}

function client(who: Who) {
  const s = stack();
  return createClient(s.API, s.ANON, {
    auth: { persistSession: false },
    global: { headers: { authorization: `Bearer ${who.session.access_token}` } },
  });
}

async function seller(plan: Plan): Promise<Who> {
  const s = await freshAccount(`subpass-${plan}`, { seller: true });
  sql(`update public.vendor_profiles set state = 'Gujarat', state_code = 'GJ', owner_name = 'Subpass ${plan}',
         brand_name = 'Subpass ${NAME[plan]} Mills', about = 'We weave cotton fabric in Surat.' where id = '${s.id}';
       insert into public.vendor_contracts (vendor_id, signed_name, agreement_version) values ('${s.id}', 'Subpass ${plan}', '2026-12-v2');`);
  if (plan !== "free") {
    // Through the activation a paid order runs (verify-payment / the webhook call it with the service role), so the
    // subscription row, the cached plan on the profile and the cap are set the way a purchase sets them.
    const { data, error } = await service().rpc("subscription_activate", { p_vendor: s.id, p_plan: plan, p_cycle: "monthly" });
    if (error || !(data as { ok?: boolean })?.ok) throw new Error(`activate ${plan}: ${error?.message ?? JSON.stringify(data)}`);
  }
  return s;
}

async function signedIn(browser: import("@playwright/test").Browser, who: Who, phone = false) {
  const ctx = await browser.newContext(phone ? PHONE : DESKTOP);
  await ctx.addInitScript(([k, v]) => window.localStorage.setItem(k, v), ["sb-127-auth-token", JSON.stringify(who.session)]);
  return ctx;
}

function errorsOf(page: Page): string[] {
  const errs: string[] = [];
  page.on("pageerror", (e) => errs.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !/favicon|Failed to load resource|ERR_|net::|WebSocket/.test(m.text())) errs.push(`console: ${m.text().slice(0, 200)}`);
  });
  return errs;
}

async function settle(page: Page) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(700);
}

test.beforeAll(async () => {
  cleanup();
  flagsLikeProduction();
  for (const p of PLANS) sellers[p] = await seller(p);
});

test.afterAll(() => {
  writeFileSync(`${SHOTS}/results.json`, JSON.stringify(results, null, 1));
  if (process.env.SUBPASS_KEEP !== "1") cleanup();
});

for (const plan of PLANS) {
  test.describe(`${NAME[plan]} plan`, () => {
    test.beforeEach(() => flagsLikeProduction());

    test(`${plan}: the database gives exactly the plan's features`, async () => {
      const w = WANT[plan];
      const { data, error } = await client(sellers[plan]).rpc("vendor_entitlements");
      expect(error).toBeNull();
      const f = (data as { plan_id: string; paid: boolean; features: Record<string, unknown> }).features;
      results[`${plan}.entitlements`] = data;
      expect((data as { plan_id: string }).plan_id).toBe(plan);
      expect.soft(f.product_cap, "listing limit").toBe(w.cap);
      expect.soft(f.ad_location_scope, "ad reach").toBe(w.scope);
      expect.soft(f.seal_tier, "seal").toBe(w.seal);
      expect.soft(f.search_boost_tier, "search boost").toBe(w.boost);
      expect.soft(f.featured, "featured place").toBe(w.featured);
      expect.soft(f.lead_alert_channels, "lead alert channels").toEqual(w.channels);
      expect.soft(f.crm_level, "CRM level").toBe(w.crm);
      expect.soft(f.am_level, "account manager").toBe(w.am);
      expect.soft(f.overseas_tier, "overseas").toBe(w.overseas);
      expect.soft(f.lead_alerts, "lead alerts page").toBe(w.pages["/lead-alerts"]);
      expect.soft(f.overseas_leads, "overseas page").toBe(w.pages["/overseas-leads"]);
      expect.soft(f.crm_pipeline, "CRM page").toBe(w.pages["/crm"]);
      expect.soft(f.crm_analytics, "CRM analytics").toBe(w.pages["/crm/analytics"]);
      expect.soft(f.am_page, "account manager page").toBe(w.pages["/account-manager"]);
      expect.soft(f.visibility_page, "visibility page").toBe(w.pages["/visibility"]);
      expect.soft(f.bulk_import, "bulk import (switch off)").toBe(false);
      // get_vendor_plan (the Subscription page's read) names the same plan.
      const vp = await client(sellers[plan]).rpc("get_vendor_plan");
      expect(vp.error).toBeNull();
      expect.soft((vp.data as { effective_plan_id: string }).effective_plan_id).toBe(plan);
    });

    test(`${plan}: the listing limit holds when the seller publishes`, async () => {
      const w = WANT[plan];
      const db = client(sellers[plan]);
      const cat = sql(`select id from public.categories where parent_id is not null order by name limit 1`).trim();
      const row = (i: number) => ({
        vendor_id: sellers[plan].id, name: `Subpass ${plan} cotton ${i}`, status: "under_review", price_value: 400 + i,
        moq: "50", unit: "metre", category_id: cat, description: "Woven in Surat.",
      });
      const upTo = w.cap < 0 ? 205 : w.cap;
      const first = await db.from("products").insert(Array.from({ length: upTo }, (_, i) => row(i + 1)));
      results[`${plan}.listings.first`] = first.error?.message ?? `ok ${upTo}`;
      expect(first.error, `publishing ${upTo} listings`).toBeNull();
      const extra = await db.from("products").insert(row(upTo + 1));
      results[`${plan}.listings.extra`] = extra.error?.message ?? "ok";
      if (w.cap < 0) expect(extra.error, "VIP has no limit").toBeNull();
      else expect(extra.error?.message ?? "", "one more is refused").toMatch(/Product limit reached/);
      // A draft never takes a slot.
      const draft = await db.from("products").insert({ ...row(upTo + 2), status: "draft" });
      expect(draft.error, "a draft is always kept").toBeNull();
      const n = sql(`select count(*) from public.products where vendor_id = '${sellers[plan].id}' and status::text in ('under_review','live')`).trim();
      expect(Number(n)).toBe(w.cap < 0 ? upTo + 1 : w.cap);
    });

    test(`${plan}: the seller's pages follow the plan`, async ({ browser }) => {
      const w = WANT[plan];
      const ctx = await signedIn(browser, sellers[plan]);
      const page = await ctx.newPage();
      const errs = errorsOf(page);

      // Subscription page: the plan in force, and the limit as it stands.
      await page.goto(`${BUYER_URL}/subscription`);
      await settle(page);
      await expect(page.getByRole("heading").first()).toBeVisible();
      await page.screenshot({ path: `${SHOTS}/${plan}-subscription.png`, fullPage: true });
      const subText = await page.locator("main").innerText();
      results[`${plan}.subscription.head`] = subText.slice(0, 600);
      expect.soft(subText).toContain(NAME[plan]);

      // The sidebar lists exactly the plan's pages.
      await page.goto(`${BUYER_URL}/seller-home`);
      await settle(page);
      const nav = page.locator("aside, nav").first();
      for (const [href, open] of Object.entries(w.pages)) {
        if (href === "/crm/analytics") continue; // reached from the CRM page, not the sidebar
        const n = await page.locator(`aside a[href="${href}"], nav a[href="${href}"]`).count();
        results[`${plan}.nav.${href}`] = n;
        expect.soft(n > 0, `sidebar ${href}`).toBe(open);
      }
      await nav.screenshot({ path: `${SHOTS}/${plan}-sidebar.png` }).catch(() => {});

      // Each gated page: open for the plan, or sent away with a reason.
      for (const [href, open] of Object.entries(w.pages)) {
        await page.goto(`${BUYER_URL}${href}`);
        await settle(page);
        const at = new URL(page.url()).pathname;
        results[`${plan}.page.${href}`] = at;
        await page.screenshot({ path: `${SHOTS}/${plan}-${href.replace(/\//g, "_")}.png` });
        if (open) expect.soft(at, `${href} opens`).toBe(href);
        else expect.soft(at, `${href} is closed`).not.toBe(href);
      }

      // Lead alerts: the plan's channels are listed.
      if (w.pages["/lead-alerts"]) {
        await page.goto(`${BUYER_URL}/lead-alerts`);
        await settle(page);
        for (const c of w.channels) {
          expect.soft(await page.getByTestId(`lead-channel-${c}`).count(), `lead channel ${c}`).toBe(1);
        }
      }

      // Ads: the notice is in the price panel, which appears once a product is picked, so one has to be picked for this
      // to tell the plans apart (until 2026-12-18 this looked before that, and could not fail on a paid plan).
      const advertised = `Subpass ${plan} cotton 1`;
      sql(`update public.products set status = 'live' where vendor_id = '${sellers[plan].id}' and name = '${advertised}'`);
      await page.goto(`${BUYER_URL}/advertisements`);
      await settle(page);
      const builder = page.locator("#adCreationSteps");
      await builder.getByRole("button", { name: new RegExp(`${advertised}(?!\\d)`) }).first().click();
      await settle(page);
      const paidWall = await page.getByText("Advertising is a paid feature").count();
      results[`${plan}.ads.paidWall`] = paidWall;
      await page.screenshot({ path: `${SHOTS}/${plan}-advertisements.png`, fullPage: true });
      expect.soft(paidWall > 0, "only Free is told campaigns need a paid plan").toBe(plan === "free");
      const reach = { none: "Ads not included", state_1: "1 state", state_4: "Up to 4 states", pan_india: "Pan-India", global: "Custom / global" }[w.scope as "none"];
      await expect.soft(page.getByTestId("ad-states"), "ad reach in the builder").toContainText(`Plan: ${reach}`);

      results[`${plan}.errors`] = errs;
      expect.soft(errs, "page errors").toEqual([]);
      await ctx.close();
    });

    test(`${plan}: buyers see the plan's seal on the store page`, async ({ browser }) => {
      const w = WANT[plan];
      // One live listing so the store is public.
      sql(`update public.products set status = 'live' where id = (select id from public.products where vendor_id = '${sellers[plan].id}'
             and status = 'under_review' order by created_at limit 1)`);
      const cache = sql(`select coalesce(plan_id, '-') || '|' || coalesce(plan_expires_at::text, '-') from public.vendor_profiles where id = '${sellers[plan].id}'`).trim();
      results[`${plan}.store.cache`] = cache;
      const ctx = await browser.newContext(PHONE);
      const page = await ctx.newPage();
      await page.goto(`${BUYER_URL}/vendor/${sellers[plan].id}`);
      await settle(page);
      await page.screenshot({ path: `${SHOTS}/${plan}-store-signed-out.png` });
      const text = await page.locator("body").innerText();
      // Every seal shows the TrustedSEAL; Gold and VIP add their chip (SealTierChip).
      const seal = await page.getByRole("img", { name: "TrustedSEAL" }).count();
      const chip = text.includes("VIP trusted") ? "vip" : text.includes("Gold verified") ? "gold" : null;
      results[`${plan}.store.seal`] = { seal, chip };
      expect.soft(seal > 0, "TrustedSEAL on the store").toBe(w.seal !== "none");
      expect.soft(chip, "seal chip").toBe(w.seal === "gold" || w.seal === "vip" ? w.seal : null);
      const planShown = /Plan:\s*(Basic|Silver|Gold|Cosora VIP)/.exec(text)?.[1] ?? null;
      results[`${plan}.store.plan`] = planShown;
      expect.soft(planShown, "plan named on the store").toBe(plan === "free" ? null : NAME[plan]);
      await ctx.close();
    });
  });
}

/**
 * Buying and changing plans through the real payment functions (f3_edge_runtime :8099, Razorpay's test keys) against a
 * Razorpay mock on :8787, as vendor-ft-subscription does: Free → Basic, Basic → Gold (an upgrade, with credit), and Gold →
 * Silver (a downgrade, paid now, starting at the period's end). After each, the database's features follow.
 */
test.describe("Buying and changing plans", () => {
  const EDGE = process.env.LOCAL_EDGE_URL ?? "http://localhost:8099";
  let mock: Server | null = null;
  const asked: number[] = [];
  let buyer: Who;

  test.beforeAll(async () => {
    flagsLikeProduction();
    buyer = await seller("free");
    sql(`update public.vendor_profiles set area = 'Udhna', city = 'Surat', state_code = 'GJ', postal_code = '394210', country_code = 'IN'
         where id = '${buyer.id}'`);
    let n = 0;
    mock = createServer((req, res) => {
      let body = "";
      req.on("data", (c) => { body += c; });
      req.on("end", () => {
        if (req.method === "POST" && req.url === "/v1/orders") {
          const o = JSON.parse(body || "{}");
          asked.push(Number(o.amount));
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify({ id: `order_subpass_${Date.now()}_${++n}`, amount: o.amount, currency: "INR", status: "created" }));
        } else { res.writeHead(404); res.end("{}"); }
      });
    });
    await new Promise<void>((resolve, reject) => { mock!.once("error", reject); mock!.listen(8787, "0.0.0.0", () => resolve()); });
  });
  test.afterAll(async () => { await new Promise<void>((r) => (mock ? mock.close(() => r()) : r())); });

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
    await ctx.exposeFunction("__rzpSign", (orderId: string, paymentId: string) =>
      createHmac("sha256", process.env.LOCAL_RAZORPAY_KEY_SECRET ?? "local_mock_secret").update(`${orderId}|${paymentId}`).digest("hex"));
    await ctx.addInitScript(() => {
      type Opts = { order_id: string; handler: (r: Record<string, string>) => void };
      const w = window as unknown as { Razorpay: unknown; __rzpSign: (o: string, p: string) => Promise<string> };
      w.Razorpay = class {
        constructor(private o: Opts) {}
        on() { /* never fails here */ }
        open() {
          const paymentId = `pay_subpass_${Date.now()}`;
          void w.__rzpSign(this.o.order_id, paymentId).then((signature) =>
            this.o.handler({ razorpay_order_id: this.o.order_id, razorpay_payment_id: paymentId, razorpay_signature: signature }));
        }
      };
    });
  }

  async function buy(browser: import("@playwright/test").Browser, planName: string, done: RegExp) {
    const ctx = await signedIn(browser, buyer);
    await payments(ctx);
    const page = await ctx.newPage();
    const errs = errorsOf(page);
    await page.goto(`${BUYER_URL}/subscription`);
    await settle(page);
    await page.getByRole("button", { name: new RegExp(`^(Choose|Upgrade to|Switch to|Downgrade to) ${planName}`) }).first().click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    const autopay = dialog.locator("#autopay");
    if (await autopay.count()) { if (await autopay.isChecked()) await autopay.click(); }
    const pay = dialog.getByRole("button", { name: /^Pay / });
    const shown = Number((await pay.innerText()).replace(/[^\d.]/g, ""));
    await page.screenshot({ path: `${SHOTS}/buy-${planName.toLowerCase()}-dialog.png` });
    await pay.click();
    await expect(page.getByText(done).first()).toBeVisible({ timeout: 45_000 });
    await page.screenshot({ path: `${SHOTS}/buy-${planName.toLowerCase()}-done.png` });
    await ctx.close();
    return { shown, errs };
  }

  async function features() {
    const { data } = await client(buyer).rpc("vendor_entitlements");
    return data as { plan_id: string; scheduled_plan_id: string | null; features: Record<string, unknown> };
  }

  test("Free → Basic: paid, invoiced, and the Basic features switch on", async ({ browser }) => {
    test.setTimeout(150_000);
    const { shown, errs } = await buy(browser, "Basic", /You're now on Basic!/);
    expect(asked.at(-1), "Razorpay was asked for the dialog's total").toBe(Math.round(shown * 100));
    expect(Math.round(shown)).toBe(Math.round(699 * 1.18));
    const e = await features();
    expect(e.plan_id).toBe("basic");
    expect(e.features.seal_tier).toBe("verified");
    expect(e.features.visibility_page).toBe(true);
    const inv = sql(`select count(*) from public.subscription_invoices where vendor_id = '${buyer.id}'`).trim();
    expect(Number(inv)).toBe(1);
    expect(errs).toEqual([]);
  });

  test("Basic → Gold: an upgrade starts now, with the unused Basic taken off", async ({ browser }) => {
    test.setTimeout(150_000);
    const { shown, errs } = await buy(browser, "Gold", /You're now on Gold!/);
    expect(shown, "less than Gold's full price").toBeLessThan(2299 * 1.18);
    const e = await features();
    expect(e.plan_id).toBe("gold");
    expect(e.features.crm_analytics).toBe(true);
    expect(e.features.overseas_leads).toBe(true);
    expect(e.features.product_cap).toBe(200);
    const kinds = sql(`select string_agg(change_kind, ',' order by created_at) from public.subscription_payment_orders where vendor_id = '${buyer.id}' and status <> 'failed'`).trim();
    results["purchase.kinds.afterUpgrade"] = kinds;
    expect(kinds).toMatch(/upgrade$/);
    expect(errs).toEqual([]);
  });

  test("Gold → Silver: a downgrade is paid now and starts when Gold ends", async ({ browser }) => {
    test.setTimeout(150_000);
    const { errs } = await buy(browser, "Silver", /Silver is paid for/);
    const e = await features();
    expect(e.plan_id, "Gold stays in force").toBe("gold");
    expect(e.scheduled_plan_id).toBe("silver");
    expect(errs).toEqual([]);
  });
});
