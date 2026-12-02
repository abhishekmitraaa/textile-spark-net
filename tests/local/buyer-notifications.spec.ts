/**
 * Notifications per side (buyer-five fixes, 2026-12-02, problem 1). Local stack only (stack.ts refuses anything else).
 * Needs migrations 20261202120000_notification_audience.sql and 20261202120100_buyer_activity_notices.sql.
 *   - a dual-role account sees buyer notices (a quote, a seller's message) on the buyer side, never a seller notice
 *     (KYC) or a staff alert (billing incident); the seller side shows the seller notice and not the buyer ones
 *   - the buyer bell counts buyer + account notices only
 *   - "Read all" on the buyer side leaves the seller side's notices unread
 *   - a row opens its own deep link (the quote opens the requirement on My Quotes)
 *   - at 360 px nothing slides sideways (scrollWidth == clientWidth)
 *
 *   LOCAL_STACK_ENV=… LOCAL_BUYER_URL=http://localhost:8101 npx playwright test -c playwright.local.config.ts buyer-notifications
 *   SHOTS=<folder> also saves screenshots at 360, 390 and 1440.
 */
import { expect, test, type Page } from "@playwright/test";
import { BUYER_URL, allowFeature, contextWithSession, disallowFeature, freshAccount, sql, watchErrors } from "./stack";

const tag = Date.now().toString(36);
const made: string[] = [];

test.afterEach(() => {
  while (made.length) {
    const id = made.pop() as string;
    disallowFeature("buyer_activity_notices", id);
    sql(`delete from public.messages where conversation_id in (select id from public.conversations where user_a = '${id}' or user_b = '${id}');
         delete from public.conversations where user_a = '${id}' or user_b = '${id}';
         delete from public.quotes where vendor_id = '${id}' or rfq_id in (select id from public.rfqs where buyer_id = '${id}');
         delete from public.rfqs where buyer_id = '${id}';
         delete from public.notifications where profile_id = '${id}';`);
  }
});

const noSideways = (page: Page) =>
  page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));

test("each side reads its own notices; Read all on the buyer side leaves seller notices; rows open their links", async ({ browser }) => {
  test.setTimeout(180_000);
  const seller = await freshAccount(`bnseller${tag}`, { seller: true });
  const dual = await freshAccount(`bndual${tag}`, { seller: true }); // a registered seller who also buys
  made.push(seller.id, dual.id);
  allowFeature("buyer_activity_notices", dual.id);

  // The buyer side's activity: a quote on the dual account's requirement, and a message from a seller.
  const rfq = sql(`insert into public.rfqs (buyer_id, title, status, quantity)
                   values ('${dual.id}', 'BN ${tag} linen shirts', 'active', 300) returning id`).split("\n")[0];
  sql(`insert into public.quotes (rfq_id, vendor_id, price_per_unit, moq) values ('${rfq}', '${seller.id}', 250, 100);`);
  const conv = sql(`insert into public.conversations (user_a, user_b)
                    values (least('${dual.id}'::uuid, '${seller.id}'::uuid), greatest('${dual.id}'::uuid, '${seller.id}'::uuid))
                    returning id`).split("\n")[0];
  sql(`insert into public.messages (conversation_id, sender_id, body) values ('${conv}', '${seller.id}', 'BN ${tag} hello');`);
  // The seller side's notice and a staff alert, as Cosora writes them.
  sql(`select public.notify('${dual.id}', 'kyc_approved', 'BN ${tag} documents approved', null, null);
       select public.notify('${dual.id}', 'billing_incident', 'BN ${tag} billing incident', null, null);`);
  expect(sql(`select string_agg(kind || '=' || audience, ',' order by kind) from public.notifications where profile_id = '${dual.id}'`))
    .toBe("billing_incident=staff,chat_message=buyer,kyc_approved=seller,quote_received=buyer");

  // ── Buyer side, on a phone ──
  sql(`update public.profiles set active_role = 'buyer' where id = '${dual.id}';`);
  const ctx = await contextWithSession(browser, dual.session, { width: 360, height: 780 }, true);
  const page = await ctx.newPage();
  const errors = watchErrors(page);
  await page.goto(`${BUYER_URL}/notifications`);
  const view = page.getByTestId("buyer-notifications");
  await expect(view).toBeVisible();
  const rows = page.getByTestId("buyer-notification");
  await expect(rows).toHaveCount(2);
  await expect(view).toContainText("New quote on your requirement");
  await expect(view).toContainText("New message from a seller");
  await expect(view).not.toContainText(`BN ${tag} documents approved`);
  await expect(view).not.toContainText(`BN ${tag} billing incident`);
  await expect(view).toContainText("2 unread");
  await expect(page.getByTestId("buyer-bell")).toHaveAttribute("aria-label", "Notifications, 2 unread");
  // The body is the seller's brand and the buyer's own words, never translated; never a price or the message.
  await expect(rows.filter({ hasText: "New quote" }).locator("[data-no-translate]")).toHaveText(`bnseller${tag} Textiles · BN ${tag} linen shirts`);
  await expect(view).not.toContainText(`BN ${tag} hello`);
  await expect(view).not.toContainText("250");
  // Chips with content only.
  await expect(page.getByRole("button", { name: "Quotes", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Messages", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sellers you follow" })).toHaveCount(0);
  // Dismiss is there without hover on a touch screen.
  await expect(page.getByRole("button", { name: "Dismiss notification" }).first()).toBeVisible();
  const w360 = await noSideways(page);
  expect(w360.scroll).toBe(w360.client);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/bn-buyer-360.png`, fullPage: true });

  // Read all: the buyer's two notices are read; the seller side's KYC notice (and the staff alert) are not.
  await page.getByRole("button", { name: "Read all" }).click();
  await expect(view).toContainText("You're all caught up");
  await expect(page.getByTestId("buyer-bell")).toHaveAttribute("aria-label", "Notifications");
  expect(sql(`select string_agg(kind || '=' || read, ',' order by kind) from public.notifications where profile_id = '${dual.id}'`))
    .toBe("billing_incident=false,chat_message=true,kyc_approved=false,quote_received=true");

  // A row opens its own link: the quote opens the requirement on My Quotes.
  await rows.filter({ hasText: "New quote" }).getByRole("button", { name: /Open notification/ }).click();
  await expect(page).toHaveURL(new RegExp(`/requirement/my-quotes\\?view=received&rfq=${rfq}`));
  expect(errors).toEqual([]);
  await ctx.close();

  // ── 390 and 1440 for the screenshots and the width check ──
  for (const width of [390, 1440]) {
    const c = await contextWithSession(browser, dual.session, { width, height: 860 }, width < 800);
    const p = await c.newPage();
    await p.goto(`${BUYER_URL}/notifications`);
    await expect(p.getByTestId("buyer-notification")).toHaveCount(2);
    const w = await noSideways(p);
    expect(w.scroll).toBe(w.client);
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/bn-buyer-${width}.png`, fullPage: true });
    await c.close();
  }

  // ── Seller side: the KYC notice, and none of the buyer's ──
  sql(`update public.profiles set active_role = 'seller' where id = '${dual.id}';`);
  const sctx = await contextWithSession(browser, dual.session, { width: 1440, height: 900 });
  const spage = await sctx.newPage();
  const serrors = watchErrors(spage);
  await spage.goto(`${BUYER_URL}/notifications`);
  await expect(spage.getByText(`BN ${tag} documents approved`)).toBeVisible();
  await expect(spage.getByText("New quote on your requirement")).toHaveCount(0);
  await expect(spage.getByText("New message from a seller")).toHaveCount(0);
  await expect(spage.getByText(`BN ${tag} billing incident`)).toHaveCount(0);
  if (process.env.SHOTS) await spage.screenshot({ path: `${process.env.SHOTS}/bn-seller-1440.png` });
  expect(serrors).toEqual([]);
  await sctx.close();
});

test("the buyer side's empty and signed-out states", async ({ browser }) => {
  test.setTimeout(90_000);
  const buyer = await freshAccount(`bnempty${tag}`);
  made.push(buyer.id);
  const ctx = await contextWithSession(browser, buyer.session, { width: 360, height: 780 }, true);
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/notifications`);
  await expect(page.getByTestId("notifications-empty")).toContainText("No notifications yet");
  await expect(page.getByRole("button", { name: "Read all" })).toBeDisabled();
  const w = await noSideways(page);
  expect(w.scroll).toBe(w.client);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/bn-empty-360.png` });
  await page.getByRole("button", { name: "Post a requirement" }).click();
  await expect(page).toHaveURL(/\/requirement\/post-requirement/);
  await ctx.close();

  const anon = await browser.newContext({ viewport: { width: 360, height: 780 } });
  const p = await anon.newPage();
  await p.goto(`${BUYER_URL}/notifications`);
  await expect(p.getByTestId("notifications-signed-out")).toContainText("Sign in to see your notifications");
  await anon.close();
});
