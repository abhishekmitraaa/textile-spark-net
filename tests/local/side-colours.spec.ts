/**
 * Each side keeps its own colour on every page (Mitra, 2026-12-06: "the theme of different sides should be continued
 * in that entire side"). Seller pages are the seller colour (vendor blue at the default theme), buyer pages the buyer
 * colour (coral), and pages both sides share (chat) follow the side they are shown on. Before 2026-12-06 the seller's
 * Advertise page, Quotes and the seller's chat list were coral.
 */
import { expect, test, type Page } from "@playwright/test";
import { BUYER_URL, contextWithSession, freshAccount } from "./stack";

const VENDOR = "rgb(37, 111, 239)";
const BUYER = "rgb(239, 77, 98)";

/** Every distinct background and text colour on the page, as computed. */
async function colours(page: Page): Promise<Set<string>> {
  return new Set(await page.evaluate(() => {
    const out: string[] = [];
    for (const el of Array.from(document.querySelectorAll("main *, header *, [role=dialog] *")).slice(0, 4000)) {
      const cs = getComputedStyle(el);
      out.push(cs.backgroundColor, cs.color, cs.borderTopColor);
    }
    return out;
  }));
}

for (const path of ["/advertisements", "/quotes", "/chat"]) {
  test(`seller page ${path} uses the seller colour, never the buyer's`, async ({ browser }) => {
    const who = await freshAccount("side-colour", { seller: true });
    const ctx = await contextWithSession(browser, who.session, { width: 1280, height: 900 });
    const page = await ctx.newPage();
    await page.goto(`${BUYER_URL}/seller-home`);
    await page.waitForLoadState("networkidle");
    await page.goto(`${BUYER_URL}${path}`);
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1000);
    const seen = await colours(page);
    expect(seen.has(VENDOR), `${path} shows the seller colour`).toBe(true);
    expect([...seen].filter((c) => c.startsWith(BUYER.slice(0, -1))), `${path} shows no buyer colour`).toEqual([]);
    await ctx.close();
  });
}

test("the buyer's chat list stays in the buyer colour", async ({ browser }) => {
  const who = await freshAccount("side-colour-buyer");
  const ctx = await contextWithSession(browser, who.session, { width: 1280, height: 900 });
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/chats`);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(1000);
  const seen = await colours(page);
  expect(seen.has(VENDOR), "no seller colour on the buyer's chat list").toBe(false);
  await ctx.close();
});
