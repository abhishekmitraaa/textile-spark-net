/**
 * A buyer's Social media links (/profile/social-links) while the saved links are still loading (2026-12-03), on the
 * local stack. Same fault as the seller page (social-links-load.spec.ts): the boxes took text before the buyer's
 * saved links arrived, then the saved links replaced whatever had been typed.
 */
import { expect, test } from "@playwright/test";
import { BUYER_URL, contextWithSession, freshAccount, sql } from "./stack";

test("a buyer's link typed while the saved links are still loading isn't lost", async ({ browser }) => {
  const who = await freshAccount("psl-load");
  sql(`insert into public.buyer_profiles (id, social) values ('${who.id}', '{"youtube":"https://youtube.com/@psl-saved"}')
       on conflict (id) do update set social = excluded.social;`);
  const ctx = await contextWithSession(browser, who.session, { width: 1280, height: 900 });
  const page = await ctx.newPage();

  // Hold the buyer's settings back until the test says so: a slow connection, made certain.
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(/\/rest\/v1\/buyer_profiles\?select=social/, async (route) => {
    if (route.request().method() === "GET") await held;
    await route.continue();
  });

  await page.goto(`${BUYER_URL}/profile/social-links`);
  const facebook = page.getByLabel("Facebook", { exact: true });
  await expect(facebook).toBeVisible();

  // The buyer starts typing at once. fill() waits for a box that can take text.
  const typing = facebook.fill("facebook.com/psl.typed");
  await page.waitForTimeout(1_000);
  release();
  await typing;

  await expect(page.getByLabel("YouTube", { exact: true })).toHaveValue("https://youtube.com/@psl-saved");
  await expect(facebook).toHaveValue("facebook.com/psl.typed");

  await page.getByRole("button", { name: "Update Social Links" }).click();
  await expect(page.getByText("Social links updated")).toBeVisible();
  expect(sql(`select (social ->> 'facebook') || ' | ' || (social ->> 'youtube') from public.buyer_profiles where id = '${who.id}'`))
    .toBe("https://facebook.com/psl.typed | https://youtube.com/@psl-saved");
  await ctx.close();
});
