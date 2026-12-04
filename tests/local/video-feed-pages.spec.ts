/**
 * Video Closeups keep coming past the first page (2026-12-04, todo "Page the Video Closeups feed"). The reel read one
 * page of 30 from video_closeups_feed() (at most 60) and ended there; the next page is now read as the viewer nears
 * the end and added after what is on screen, so nothing reorders. Local stack only.
 */
import { expect, test } from "@playwright/test";
import { BUYER_URL, freshAccount, sql, watchErrors } from "./stack";

const tag = Date.now().toString(36);
let seller = "";

test.afterAll(() => {
  if (seller) sql(`delete from public.product_videos where vendor_id = '${seller}';`);
});

test("the reel reads the next page as the viewer nears the end", async ({ browser }) => {
  test.setTimeout(180_000);
  seller = (await freshAccount(`vfp${tag}`, { seller: true })).id;
  // 70 live videos, newest first; more than two pages.
  sql(`insert into public.product_videos (vendor_id, category, brand_line, price, status, created_at, thumbnail_url)
       select '${seller}', 'Shirts', 'VFP ${tag} ' || g, '₹' || (100 + g), 'live', now() - g * interval '1 second', '${BUYER_URL}/icon-192.png'
         from generate_series(1, 70) g;`);
  // The second page, straight from the database: what offset 30 returns, none of it in the first page.
  const first = sql(`select string_agg(video_id::text, ',') from public.video_closeups_feed(30)`).split(",");
  const second = sql(`select string_agg(video_id::text, ',') from public.video_closeups_feed(30, 30)`).split(",");
  expect(second).toHaveLength(30);
  expect(second.filter((id) => first.includes(id))).toEqual([]);

  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errors = watchErrors(page);
  const feedCalls: string[] = [];
  let stepNow = -1;
  page.on("request", (r) => { if (r.url().includes("video_closeups_feed")) feedCalls.push(`${stepNow}:${r.postData() ?? r.url()}`); });
  await page.goto(`${BUYER_URL}/video-closeups`);
  await expect(page).toHaveURL(/[?&]v=/, { timeout: 20_000 });

  // One video at a time: each step waits for the address to name the next video (a press during the smooth scroll
  // is lost). At the end of the list the address stops changing.
  const current = () => new URL(page.url()).searchParams.get("v") ?? "";
  const seen = new Set<string>([current()]);
  for (let step = 0; step < 45; step++) {
    stepNow = step;
    const before = current();
    await page.keyboard.press("ArrowDown");
    const moved = await expect.poll(current, { timeout: 5_000 }).not.toBe(before).then(() => true, () => false);
    if (!moved) break;
    seen.add(current());
  }
  expect(seen.size).toBeGreaterThanOrEqual(45);
  // The second page is read as the end nears (the first 30 end at step 29), not as the reel opens.
  const offsetAt = feedCalls.filter((c) => c.includes("p_offset")).map((c) => Number(c.split(":")[0]));
  expect(offsetAt.length).toBeGreaterThan(0);
  expect(offsetAt[0]).toBeGreaterThanOrEqual(20);
  expect(errors).toEqual([]);
  await ctx.close();
});
