// Two seller-side bugs (Mitra, 2026-12-18), end to end on the local stack:
// 1. Social links saved on /add-social-links never showed on the Business Profile, whose Social Media row only ever
//    said "Add your social links"; and the Website box there and the profile's Website were two separate things.
// 2. The Business Profile's picture (the hero) was the phone layout stretched to a laptop.
// Rules without a browser: scripts/seller-medium-fixes-check.mjs ("Website box").

import { expect, test, type Browser, type Page } from "@playwright/test";
import { BUYER_URL, contextWithSession, freshAccount, sql } from "./stack";

const made: string[] = [];

test.afterEach(() => {
  while (made.length) {
    const id = made.pop()!;
    sql(`delete from public.notifications where profile_id = '${id}';
         delete from public.engagement_events where vendor_id = '${id}';
         delete from public.vendor_profiles where id = '${id}';
         delete from public.profiles where id = '${id}';
         delete from auth.users where id = '${id}';`);
  }
});

async function seller(prefix: string) {
  const who = await freshAccount(prefix, { seller: true });
  made.push(who.id);
  return who;
}

async function open(browser: Browser, session: Parameters<typeof contextWithSession>[1], path: string, width = 1440): Promise<Page> {
  const ctx = await contextWithSession(browser, session, { width, height: 900 });
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}${path}`);
  return page;
}

test("social links saved on Social Links show on the Business Profile, and the Website box fills the profile's website", async ({ browser }) => {
  const who = await seller("sb-social");
  const page = await open(browser, who.session, "/business-profile");
  const row = page.getByTestId("profile-social-links");
  await expect(row.getByRole("button", { name: "Add your social links" })).toBeVisible({ timeout: 30_000 });
  await expect(row.getByRole("link")).toHaveCount(0);

  await row.getByRole("button", { name: "Add your social links" }).click();
  await expect(page).toHaveURL(/\/add-social-links$/);
  await expect(page.getByText("Loading your saved links…")).toHaveCount(0, { timeout: 30_000 });
  await page.getByLabel("Instagram link").fill("@mybiz");
  await page.getByLabel("LinkedIn link").fill("linkedin.com/company/mybiz");
  await page.getByPlaceholder("https://yourwebsite.com").fill("mybiz.in");
  await page.getByRole("button", { name: "Save Social Links" }).click();
  await expect(page.getByText("Social links saved")).toBeVisible();
  await expect(page.getByText("Your website is on your business profile too.")).toBeVisible();
  expect(sql(`select website from public.vendor_profiles where id = '${who.id}'`)).toBe("https://mybiz.in");

  await page.goto(`${BUYER_URL}/business-profile`);
  await expect(row.getByRole("button", { name: /Edit/ })).toBeVisible({ timeout: 30_000 });
  await expect(row.getByRole("link", { name: "linkedin.com/company/mybiz" })).toHaveAttribute("href", "https://linkedin.com/company/mybiz");
  await expect(row.getByRole("link", { name: "instagram.com/mybiz" })).toHaveAttribute("href", "https://instagram.com/mybiz");
  // The website is on its own row, so the social list doesn't repeat it.
  await expect(row.getByRole("link")).toHaveCount(2);
  await expect(page.getByText("https://mybiz.in", { exact: true })).toBeVisible();

  // A website already set is never replaced from Social Links.
  sql(`update public.vendor_profiles set website = 'https://main.example.in' where id = '${who.id}'`);
  await page.goto(`${BUYER_URL}/add-social-links`);
  await expect(page.getByText("Loading your saved links…")).toHaveCount(0, { timeout: 30_000 });
  await page.getByPlaceholder("https://yourwebsite.com").first().fill("other.example.in");
  await page.getByRole("button", { name: "Save Social Links" }).click();
  await expect(page.getByText("Social links saved")).toBeVisible();
  await expect(page.getByText("Your website is on your business profile too.")).toHaveCount(0);
  expect(sql(`select website from public.vendor_profiles where id = '${who.id}'`)).toBe("https://main.example.in");
});

/** How far the middle of the name's own text (not its full-width box) is from the middle of the picture, in px. */
const nameOffCentre = (page: Page) => page.evaluate(() => {
  const range = document.createRange();
  range.selectNodeContents(document.querySelector("h1")!);
  const t = range.getBoundingClientRect();
  const p = document.querySelector('[data-testid="store-default-banner"]')!.getBoundingClientRect();
  return Math.abs(t.x + t.width / 2 - (p.x + p.width / 2));
});

test("the Business Profile picture: set for a laptop, the phone's unchanged, a long name stays inside", async ({ browser }) => {
  const who = await seller("sb-hero");
  sql(`update public.vendor_profiles set brand_name = 'Shree Laxmi Narayan Handloom Weaving Mills' where id = '${who.id}'`);

  const desk = await open(browser, who.session, "/business-profile", 1440);
  const hero = desk.getByTestId("store-default-banner").locator("xpath=..");
  await expect(desk.getByTestId("store-default-banner")).toBeVisible({ timeout: 30_000 });
  const h = (await hero.boundingBox())!;
  expect(h.height, "a laptop's box is taller than the old 256 px strip").toBeGreaterThanOrEqual(280);
  const name = desk.getByRole("heading", { level: 1 });
  expect(await name.evaluate((el) => parseFloat(getComputedStyle(el).fontSize)), "the name is set for a laptop").toBeGreaterThanOrEqual(32);
  const n = (await name.boundingBox())!;
  expect(n.x + n.width).toBeLessThanOrEqual(h.x + h.width + 0.5);
  expect(n.y).toBeGreaterThanOrEqual(h.y);
  // The drawn default shows the whole name as a faint wordmark, inside the box.
  const mark = desk.getByTestId("store-default-banner").locator("svg").last();
  await expect(mark).toBeVisible();
  const m = (await mark.boundingBox())!;
  expect(m.x + m.width).toBeLessThanOrEqual(h.x + h.width + 0.5);
  // Centred (Mitra, 2026-12-20), and a two-line name stays clear of the faint one above it.
  expect(await nameOffCentre(desk), "the name is centred on the picture").toBeLessThanOrEqual(1);
  expect(m.y + m.height).toBeLessThanOrEqual(n.y + 0.5);
  await expect(desk.getByRole("heading", { name: "Business photos" })).toBeVisible();
  expect(await desk.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  for (const width of [320, 390]) {
    const phone = await open(browser, who.session, "/business-profile", width);
    await expect(phone.getByTestId("store-default-banner")).toBeVisible({ timeout: 30_000 });
    const title = phone.getByRole("heading", { level: 1 });
    expect(await title.evaluate((el) => parseFloat(getComputedStyle(el).fontSize)), `${width}px: the phone's name size`).toBe(20);
    expect(await nameOffCentre(phone), `${width}px: the name is centred`).toBeLessThanOrEqual(1);
    await expect(phone.getByRole("heading", { name: "Business photos" })).toBeHidden();
    expect(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${width}px: no sideways scroll`).toBe(true);
  }
});
