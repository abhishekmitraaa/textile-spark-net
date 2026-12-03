/**
 * Social Links (/add-social-links) while the saved links are still loading (2026-12-03), on the local stack.
 *
 * The page drew its boxes before the seller's row arrived, then replaced them with the saved links: anything typed in
 * between disappeared, with nothing saved and no message.
 */
import { expect, test } from "@playwright/test";
import { BUYER_URL, contextWithSession, freshAccount, sql } from "./stack";

test("a link typed while the saved links are still loading isn't lost", async ({ browser }) => {
  const who = await freshAccount("sl-load", { seller: true });
  sql(`update public.vendor_profiles set social = '{"youtube":["https://youtube.com/@sl-saved"]}' where id = '${who.id}';`);
  const ctx = await contextWithSession(browser, who.session, { width: 1280, height: 900 });
  const page = await ctx.newPage();

  // Hold the seller's row back until the test says so: a slow connection, made certain.
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(/\/rest\/v1\/vendor_profiles\?/, async (route) => {
    if (route.request().method() === "GET") await held;
    await route.continue();
  });

  await page.goto(`${BUYER_URL}/add-social-links`);
  const facebook = page.getByLabel("Facebook link", { exact: true });
  await expect(facebook).toBeVisible();

  // The seller starts typing at once. fill() waits for a box that can take text.
  const typing = facebook.fill("facebook.com/sl.typed");
  await page.waitForTimeout(1_000);
  release();
  await typing;

  await expect(page.getByLabel("YouTube link", { exact: true })).toHaveValue("https://youtube.com/@sl-saved");
  await expect(facebook).toHaveValue("facebook.com/sl.typed");

  await page.getByRole("button", { name: /^Save/ }).click();
  await expect(page.getByText("Social links saved")).toBeVisible();
  expect(sql(`select (social -> 'facebook' ->> 0) || ' | ' || (social -> 'youtube' ->> 0) from public.vendor_profiles where id = '${who.id}'`))
    .toBe("https://facebook.com/sl.typed | https://youtube.com/@sl-saved");
  await ctx.close();
});
