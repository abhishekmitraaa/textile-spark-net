/**
 * Vendor subscriptions review 2026-12-05, the Medium fixes (documentation/subs-review-medium-plan-2026-12-05.md), on
 * the local stack:
 *   VS-M1 A failed read says so with Try again: /subscription never shows Free and Choose buttons, CRM never "empty",
 *         an invoice never "not found".
 *   VS-M2 Phone Back closes the plan checkout and the CRM sheets instead of leaving the page.
 *   VS-M3 "Back to Subscription" on an invoice goes back, so Back afterwards doesn't return to the invoice.
 *   VS-M4 The CRM board shows every open lead past 1,000.
 *   VS-M6 The Gold seal shows on the store and the product page.
 *   VS-M7 A plan Cosora gave reads "Complimentary", not a price.
 * VS-M5 and the database half of VS-M7 are scripts/subscriptions/subs_review_medium.sql.
 */
import { expect, test } from "@playwright/test";
import { BUYER_URL, allowFeature, contextWithSession, disallowFeature, freshAccount, sql, watchErrors } from "./stack";

const FLAGS = ["crm", "subscription_checkout", "featured_listings"];
const made: string[] = [];

test.afterAll(() => {
  for (const id of made) {
    for (const f of FLAGS) disallowFeature(f, id);
    sql(`update public.vendor_subscriptions set status = 'expired', current_period_end = now() - interval '40 days' where vendor_id = '${id}';
         update public.vendor_profiles set plan_id = 'free', plan_expires_at = null where id = '${id}';
         delete from public.vendor_lead_pipeline where vendor_id = '${id}';`);
  }
});

async function goldSeller(prefix: string) {
  const who = await freshAccount(prefix, { seller: true });
  made.push(who.id);
  for (const f of FLAGS) allowFeature(f, who.id);
  const sub = sql(`insert into public.vendor_subscriptions (vendor_id, plan_id, billing_cycle, status, current_period_start, current_period_end)
       values ('${who.id}', 'gold', 'monthly', 'active', now() - interval '3 days', date_trunc('second', now()) + interval '27 days') returning id;`).split("\n")[0];
  sql(`update public.vendor_profiles set plan_id = 'gold', plan_expires_at = now() + interval '34 days' where id = '${who.id}';`);
  return { ...who, sub };
}

test("a failed plan read says so, never Free with Choose buttons; a complimentary plan shows no price", async ({ browser }) => {
  const who = await goldSeller("vsm1");
  const ctx = await contextWithSession(browser, who.session, { width: 1280, height: 900 });
  const page = await ctx.newPage();
  let fail = true;
  await page.route("**/rest/v1/rpc/get_vendor_plan*", (r) => (fail ? r.fulfill({ status: 500, body: "{}" }) : r.fallback()));
  await page.route("**/rest/v1/subscription_invoices*", (r) => (fail ? r.fulfill({ status: 500, body: "{}" }) : r.fallback()));
  await page.goto(`${BUYER_URL}/subscription`);
  await expect(page.getByTestId("plan-unread")).toContainText("We couldn't load your plan", { timeout: 20_000 });
  await expect(page.getByText("We couldn't load your invoices.")).toBeVisible();
  await expect(page.getByText("No invoices yet")).toHaveCount(0);
  await expect(page.getByText("Free Plan")).toHaveCount(0);
  for (const b of await page.getByRole("button", { name: /^Choose / }).all()) await expect(b).toBeDisabled();

  // Try again reads it.
  fail = false;
  await page.getByTestId("plan-unread").getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("Gold Plan")).toBeVisible();
  await expect(page.getByText("Current billing")).toBeVisible();

  // Given by Cosora: no list price.
  sql(`insert into public.subscription_grants (vendor_id, subscription_id, plan_id, starts_at, ends_at, reason)
       select vendor_id, id, plan_id, current_period_start, current_period_end, 'spec' from public.vendor_subscriptions where id = '${who.sub}';`);
  await page.reload();
  await expect(page.getByTestId("plan-complimentary")).toContainText("Complimentary");
  await expect(page.getByText("Current billing")).toHaveCount(0);
  await ctx.close();
});

test("phone Back closes the plan checkout and stays on /subscription", async ({ browser }) => {
  const who = await goldSeller("vsm2a");
  const ctx = await contextWithSession(browser, who.session);
  const page = await ctx.newPage();
  const errors = watchErrors(page);
  await page.goto(`${BUYER_URL}/seller-home`);
  await page.goto(`${BUYER_URL}/subscription`);
  await page.getByRole("button", { name: "Upgrade to Cosora VIP" }).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL(/\/subscription$/);
  // Closing it with its own button leaves no extra entry: one Back leaves the page.
  await page.getByRole("button", { name: "Upgrade to Cosora VIP" }).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.waitForTimeout(300);
  await page.goBack();
  await expect(page).toHaveURL(/\/seller-home$/);
  expect(errors).toEqual([]);
  await ctx.close();
});

test("CRM: every open lead past 1,000 is on the board; Back closes Add lead and the lead sheet", async ({ browser }) => {
  test.setTimeout(120_000);
  const who = await goldSeller("vsm4");
  sql(`insert into public.vendor_lead_pipeline (vendor_id, title, stage)
       select '${who.id}', 'Spec lead ' || g, 'new' from generate_series(1, 1102) g;`);
  const ctx = await contextWithSession(browser, who.session, { width: 1280, height: 900 });
  const page = await ctx.newPage();
  const errors = watchErrors(page);
  await page.goto(`${BUYER_URL}/crm`);
  await expect(page.getByTestId("crm-column-new").locator("span.text-\\[11px\\]")).toHaveText("1102", { timeout: 30_000 });

  await page.getByTestId("crm-add-lead").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL(/\/crm$/);

  await page.getByTestId("crm-lead").first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL(/\/crm$/);

  // A failed read is not an empty CRM.
  await page.route("**/rest/v1/vendor_lead_pipeline*", (r) => r.fulfill({ status: 500, body: "{}" }));
  await page.reload();
  await expect(page.getByText("We couldn't load your leads.")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("crm-empty")).toHaveCount(0);
  expect(errors).toEqual([]);
  await ctx.close();
});

test("an invoice: Back to Subscription goes back; a failed read isn't 'not found'", async ({ browser }) => {
  const who = await goldSeller("vsm3");
  const inv = sql(`insert into public.subscription_invoices (vendor_id, subscription_id, plan_id, amount, currency, gst_amount, status,
       invoice_number, billing_period_start, billing_period_end, payment_mode, document_type)
     values ('${who.id}', '${who.sub}', 'gold', 2299, 'INR', 414, 'paid', 'TST/SPEC/' || substr(md5(random()::text), 1, 6),
       now() - interval '3 days', now() + interval '27 days', 'test', 'test') returning id;`).split("\n")[0];
  const ctx = await contextWithSession(browser, who.session, { width: 1280, height: 900 });
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/seller-home`);
  await page.goto(`${BUYER_URL}/subscription`);
  await page.locator(`a[href="/subscription/invoice/${inv}"]`).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(new RegExp(`/subscription/invoice/${inv}$`));
  await page.getByRole("button", { name: /Back to Plans & billing/ }).click();
  await expect(page).toHaveURL(/\/subscription$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/seller-home$/);

  await page.route("**/rest/v1/subscription_invoices*", (r) => r.fulfill({ status: 500, body: "{}" }));
  await page.goto(`${BUYER_URL}/subscription/invoice/${inv}`);
  await expect(page.getByText("We couldn't load this invoice.")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Invoice not found")).toHaveCount(0);
  await ctx.close();
});

test("the Gold seal shows on the store and the product page", async ({ browser }) => {
  const who = await goldSeller("vsm6");
  const pid = sql(`insert into public.products (vendor_id, name, status) values ('${who.id}', 'Spec Gold listing', 'live') returning id;`).split("\n")[0];
  const viewer = await freshAccount("vsm6b");
  made.push(viewer.id);
  allowFeature("featured_listings", viewer.id);
  const ctx = await contextWithSession(browser, viewer.session, { width: 1280, height: 900 });
  const page = await ctx.newPage();
  const errors = watchErrors(page);
  await page.goto(`${BUYER_URL}/vendor/${who.id}`);
  await expect(page.getByTestId("seal-tier-chip")).toContainText("Gold verified", { timeout: 20_000 });
  await page.goto(`${BUYER_URL}/product/${pid}`);
  await expect(page.getByTestId("seal-tier-chip")).toContainText("Gold verified", { timeout: 20_000 });

  // Off the switch, the plain seal only.
  disallowFeature("featured_listings", viewer.id);
  const ctx2 = await contextWithSession(browser, viewer.session, { width: 1280, height: 900 });
  const p2 = await ctx2.newPage();
  await p2.goto(`${BUYER_URL}/vendor/${who.id}`);
  await expect(p2.getByTestId("store-plan")).toBeVisible({ timeout: 20_000 });
  await expect(p2.getByTestId("seal-tier-chip")).toHaveCount(0);
  sql(`delete from public.products where id = '${pid}';`);
  expect(errors).toEqual([]);
  await ctx.close();
  await ctx2.close();
});
