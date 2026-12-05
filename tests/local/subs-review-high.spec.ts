/**
 * Vendor subscriptions review 2026-12-05, the High fixes (documentation/subs-review-fixes-plan-2026-12-05.md), on the
 * local stack:
 *   VS-H3 Settings and Lead alerts don't claim email while the dispatcher has no email provider.
 *   VS-H4 A seller's message shows as a count beside My vendors in Cosora-Admin; a call request whose day has passed
 *         no longer stays booked, and the seller can book again.
 * VS-H1 and VS-H2 are database rules: scripts/subscriptions/subs_review_high.sql.
 */
import { expect, test } from "@playwright/test";
import { ADMIN_URL, BUYER_URL, allowFeature, contextWithSession, disallowFeature, freshAccount, signedInContext, sql, watchErrors } from "./stack";

const FLAGS = ["account_managers", "lead_alerts", "notification_delivery"];
const made: string[] = [];
let dispatcher = "";

test.beforeAll(() => {
  dispatcher = sql("select configured::text from admin.notification_dispatcher_state");
  sql("update admin.notification_dispatcher_state set configured = '{\"email\": false, \"whatsapp\": false, \"sms\": false}' where id;");
});
test.afterAll(() => {
  sql(`update admin.notification_dispatcher_state set configured = '${dispatcher || "{}"}'::jsonb where id;`);
  for (const id of made) {
    for (const f of FLAGS) disallowFeature(f, id);
    sql(`update public.vendor_subscriptions set status = 'expired', current_period_end = now() - interval '40 days' where vendor_id = '${id}';
         update public.account_manager_callbacks set status = 'cancelled' where vendor_id = '${id}' and status = 'requested';
         update public.account_manager_threads set staff_read_at = now() where vendor_id = '${id}';`);
  }
});

async function goldSeller(prefix: string) {
  const who = await freshAccount(prefix, { seller: true });
  made.push(who.id);
  for (const f of FLAGS) allowFeature(f, who.id);
  sql(`update public.vendor_profiles set owner_email = '${prefix}@example.com' where id = '${who.id}';
       insert into public.vendor_subscriptions (vendor_id, plan_id, billing_cycle, status, current_period_start, current_period_end)
       values ('${who.id}', 'gold', 'monthly', 'active', now() - interval '3 days', now() + interval '27 days');
       update public.vendor_profiles set plan_id = 'gold', plan_expires_at = now() + interval '34 days' where id = '${who.id}';`);
  return who;
}

test("without an email provider, Settings and Lead alerts don't say email goes out", async ({ browser }) => {
  const who = await goldSeller("vsh3");
  const ctx = await contextWithSession(browser, who.session, { width: 1280, height: 900 });
  const page = await ctx.newPage();
  const errors = watchErrors(page);
  await page.goto(`${BUYER_URL}/settings`);
  await expect(page.getByTestId("email-destination")).toContainText("Cosora doesn't send email yet");
  await expect(page.getByTestId("email-destination")).not.toContainText("are emailed to");
  await page.goto(`${BUYER_URL}/lead-alerts`);
  await expect(page.getByTestId("lead-channel-email")).toHaveAttribute("data-live", "false");
  await expect(page.getByTestId("lead-channel-email")).toContainText("Starting soon");
  await expect(page.getByTestId("lead-channel-app")).toHaveAttribute("data-live", "true");

  // Once the dispatcher reports an email provider, both say so again.
  sql("update admin.notification_dispatcher_state set configured = '{\"email\": true}' where id;");
  await page.goto(`${BUYER_URL}/settings`);
  await expect(page.getByTestId("email-destination")).toContainText("are emailed to");
  await page.goto(`${BUYER_URL}/lead-alerts`);
  await expect(page.getByTestId("lead-channel-email")).toHaveAttribute("data-live", "true");
  sql("update admin.notification_dispatcher_state set configured = '{\"email\": false}' where id;");
  expect(errors).toEqual([]);
  await ctx.close();
});

test("a seller's message counts beside My vendors; a passed call day can be booked again", async ({ browser }) => {
  test.setTimeout(120_000);
  const who = await goldSeller("vsh4");
  const ctx = await contextWithSession(browser, who.session, { width: 1280, height: 900 });
  const page = await ctx.newPage();
  const errors = watchErrors(page);

  // A booking whose day has passed (made before the fix) doesn't show as booked, and doesn't block a new one.
  sql(`insert into public.account_manager_callbacks (vendor_id, preferred_date, time_window, status)
       values ('${who.id}', (now() at time zone 'Asia/Kolkata')::date - 3, 'morning', 'requested');`);
  await page.goto(`${BUYER_URL}/account-manager`);
  await page.getByRole("tab", { name: "Call me back" }).click();
  await expect(page.getByTestId("am-book-call")).toBeVisible();
  await page.getByTestId("am-book-call").click();
  await expect(page.getByText("Call booked")).toBeVisible();
  expect(sql(`select string_agg(status, ',' order by preferred_date) from public.account_manager_callbacks where vendor_id = '${who.id}'`))
    .toBe("missed,requested");

  // The seller writes; a super admin's sidebar counts it.
  await page.getByRole("tab", { name: "Messages" }).click();
  await page.locator('textarea[aria-label="Message"]').fill("Can someone call me about Gold?");
  await page.getByTestId("am-send").click();
  await expect(page.getByTestId("am-messages")).toContainText("Can someone call me about Gold?");
  const admin = await signedInContext(browser, "admin", { width: 1440, height: 900 });
  const ap = await admin.newPage();
  const adminErrors = watchErrors(ap);
  await ap.goto(`${ADMIN_URL}/my-vendors`);
  const link = ap.getByRole("link", { name: /My vendors/ });
  await expect(link).toBeVisible();
  await expect(link.getByLabel(/waiting/)).toBeVisible();
  const before = Number((await link.getByLabel(/waiting/).textContent())?.replace("+", ""));
  expect(before).toBeGreaterThanOrEqual(2);

  // Reading the thread takes the message off the count.
  sql(`update public.account_manager_threads set staff_read_at = now() where vendor_id = '${who.id}';`);
  await ap.reload();
  await expect.poll(async () => Number((await link.getByLabel(/waiting/).textContent().catch(() => "0"))?.replace("+", "") ?? 0))
    .toBe(before - 1);
  expect(errors).toEqual([]);
  expect(adminErrors).toEqual([]);
  await ctx.close();
  await admin.close();
});
