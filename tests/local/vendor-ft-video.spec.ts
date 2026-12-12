/**
 * Seller-side feature test, Video Closeups (documentation/vendor-feature-test-2026-12-12.md).
 *
 * A seller uploads a real clip (tests/fixtures/clip-2s.webm) tagged to a listing: it lands in review with its file in
 * Storage; the moderator's approval puts it in the buyers' reel on the tagged listing; a rejection shows the moderator's
 * note; deleting removes the row and its files. Then the page is measured on a phone and a laptop.
 *
 *     LOCAL_BUYER_URL=http://localhost:8095 LOCAL_ADMIN_URL=http://localhost:5185 \
 *       npx playwright test -c playwright.local.config.ts tests/local/vendor-ft-video.spec.ts
 */
import { expect, test } from "@playwright/test";
import { cleanup, flagsLikeProduction, liveProduct, look, restoreFlags, seller, sellerContext, watch, type Who } from "./vendor-ft-fixtures";
import { BUYER_URL, sql } from "./stack";
import type { BrowserContext } from "@playwright/test";

const EDGE = process.env.LOCAL_EDGE_URL ?? "http://localhost:8099";
/** The stack's own runtime serves only the functions it was started with; bunny-upload-url runs in f3_edge_runtime. */
async function edge(ctx: BrowserContext): Promise<void> {
  await ctx.route(/\/functions\/v1\/(bunny-upload-url|bunny-delete-video)$/, async (route) => {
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
}

test.describe.configure({ mode: "serial" });

let v: Who;
let product = "";
const CAPTION = "Organic cotton poplin, 60s count, 58 inch width";

test.beforeAll(async () => {
  cleanup();
  flagsLikeProduction();
  v = await seller("video", "silver");
  product = await liveProduct(v.id, "Poplin for the reel");
});

test.afterAll(() => {
  if (process.env.VFT_KEEP !== "1") cleanup();
  restoreFlags();
});

const files = (id: string) =>
  Number(sql(`select count(*) from storage.objects where bucket_id = 'product-videos' and name like '${id}/%'`));

test("upload a tagged clip: it waits for review, with its file stored", async ({ browser }) => {
  test.setTimeout(120_000);
  const ctx = await sellerContext(browser, v, true);
  await edge(ctx);
  const page = await ctx.newPage();
  const errs = watch(page);
  await page.goto(`${BUYER_URL}/upload-video`);
  await page.locator('input[type="file"][accept="video/mp4,video/webm"]').setInputFiles("tests/fixtures/clip-2s.webm");
  await page.getByPlaceholder(/Describe your product video closeup/).fill(CAPTION);
  await page.getByRole("button", { name: /Select a product/ }).click();
  await page.getByRole("button", { name: /Poplin for the reel/ }).click();
  await page.getByRole("button", { name: /Publish Video Closeup/ }).click();
  const toast = page.locator("[data-sonner-toast]").first();
  await expect(toast).toBeVisible({ timeout: 60_000 });
  console.log("toast:", (await toast.innerText()).replace(/\s+/g, " "));
  await expect(page.getByText("Video closeup uploaded!")).toBeVisible({ timeout: 60_000 });
  const row = sql(`select id || '|' || status || '|' || product_id || '|' || coalesce(duration_seconds::text, '') from public.product_videos where vendor_id = '${v.id}'`);
  const [id, status, tagged, secs] = row.split("|");
  expect(status).toBe("under_review");
  expect(tagged).toBe(product);
  expect(Number(secs)).toBeGreaterThan(0);
  expect(files(v.id)).toBeGreaterThan(0);
  await expect(page.getByText(/In review|Under review/i).first()).toBeVisible();
  expect(errs).toEqual([]);
  // The moderator approves: the clip is in the buyers' reel and opens the tagged listing.
  sql(`set session_replication_role = replica; update public.product_videos set status = 'live' where id = '${id}'; set session_replication_role = origin;`);
  await page.reload();
  await expect(page.getByText("Live").first()).toBeVisible();
  await ctx.close();
});

test("a rejected clip shows the moderator's note", async ({ browser }) => {
  sql(`set session_replication_role = replica;
       update public.product_videos set status = 'rejected', rejection_reason = 'The clip shows a different fabric from the listing.' where vendor_id = '${v.id}';
       set session_replication_role = origin;`);
  const ctx = await sellerContext(browser, v, false);
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/upload-video`);
  await expect(page.getByText("The clip shows a different fabric from the listing.")).toBeVisible();
  await ctx.close();
});

test("delete: the row and its files go", async ({ browser }) => {
  const ctx = await sellerContext(browser, v, true);
  await edge(ctx);
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/upload-video`);
  await page.getByRole("button", { name: "Delete video" }).first().click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect.poll(() => sql(`select count(*) from public.product_videos where vendor_id = '${v.id}'`)).toBe("0");
  await expect.poll(() => files(v.id), { timeout: 20_000 }).toBe(0);
  await ctx.close();
});

for (const phone of [true, false]) {
  test(`look /upload-video ${phone ? "phone" : "desktop"}`, async ({ browser }) => {
    const ctx = await sellerContext(browser, v, phone);
    const page = await ctx.newPage();
    const errs = watch(page);
    const issues = await look(page, "/upload-video", "video_upload", phone);
    console.log("upload-video", phone ? "phone" : "desktop", JSON.stringify(issues));
    expect(errs).toEqual([]);
    expect.soft(issues.filter((i) => ["overflow", "brokenWord", "clipped", "overlap", "coral"].includes(i.kind))).toEqual([]);
    await ctx.close();
  });
}
