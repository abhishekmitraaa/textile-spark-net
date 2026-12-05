/**
 * Vendor subscriptions review 2026-12-05, the Low fixes (documentation/subs-review-low-plan-2026-12-05.md), on the
 * local stack:
 *   VS-L1 /subscription#plans lands on the plan cards.
 *   VS-L2 The yearly saving is worked out from the plans' own prices.
 *   VS-L3 A GSTIN the page refused stops the checkout with a message.
 *   VS-L4 A refused purchase never shows a raw code.
 */
import { expect, test } from "@playwright/test";
import { BUYER_URL, allowFeature, contextWithSession, disallowFeature, freshAccount, sql, watchErrors } from "./stack";

const made: string[] = [];
test.afterAll(() => {
  for (const id of made) disallowFeature("subscription_checkout", id);
});

async function seller(prefix: string) {
  const who = await freshAccount(prefix, { seller: true });
  made.push(who.id);
  allowFeature("subscription_checkout", who.id);
  return who;
}

test("#plans lands on the plan cards; the yearly saving comes from the plans' prices", async ({ browser }) => {
  const who = await seller("vsl1");
  const ctx = await contextWithSession(browser, who.session, { width: 1280, height: 800 });
  const page = await ctx.newPage();
  const errors = watchErrors(page);
  await page.goto(`${BUYER_URL}/subscription#plans`);
  await expect(page.locator("#plans")).toBeInViewport({ timeout: 20_000 });

  const pcts = sql(`select round(((monthly_price * 12 - yearly_price)::numeric / (monthly_price * 12)) * 100)
                      from public.subscription_plans where id <> 'free' and monthly_price > 0 and yearly_price > 0`)
    .split("\n").map(Number).filter((n) => n > 0);
  const max = Math.max(...pcts);
  const expected = pcts.every((n) => n === max) ? `Save ${max}%` : `Save up to ${max}%`;
  await page.getByRole("switch").first().click();
  await expect(page.getByTestId("yearly-savings")).toHaveText(expected);
  expect(errors).toEqual([]);
  await ctx.close();
});

test("a refused GSTIN stops the checkout; a refused purchase shows words, not a code", async ({ browser }) => {
  const who = await seller("vsl3");
  const ctx = await contextWithSession(browser, who.session, { width: 1280, height: 900 });
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/subscription`);
  await page.locator("#gstin").fill("27ABCDE1234F1Z5");
  await page.locator("#gstin").blur();
  await expect(page.locator("#gstin-error")).toBeVisible();
  await page.getByRole("button", { name: "Choose Silver" }).first().click();
  await expect(page.getByText("Your GSTIN isn't saved")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Cleared, the checkout opens; the order function refusing shows a sentence.
  await page.locator("#gstin").fill("");
  await page.locator("#gstin").blur();
  await expect(page.locator("#gstin-error")).toHaveCount(0);
  // No gateway (as locally), then the demo activation refused with a code the page has no words for.
  await page.route("**/functions/v1/subscription-create-order", (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ error: "not_configured" }) }));
  await page.route("**/functions/v1/subscription-verify-payment", (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: false, demo: true, error: "intent_failed" }) }));
  await page.getByRole("button", { name: "Choose Silver" }).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: /^Pay / }).click();
  await expect(page.getByText("Nothing was charged. Please try again in a minute, or contact Cosora Support.")).toBeVisible();
  await expect(page.getByText("intent_failed")).toHaveCount(0);
  await ctx.close();
});
