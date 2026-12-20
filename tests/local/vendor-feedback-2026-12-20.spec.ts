// Mitra's phone screenshots of the seller side, 2026-12-20, end to end on the local stack.
// The video test can run the real upload function against Bunny with a key it refuses (what production met once
// Bunny's free period ended): LOCAL_BUNNY_UPLOAD_URL=http://127.0.0.1:<port>/bunny-upload-url. Without it, the answer
// that function gives is stubbed.

import { expect, test, type Browser, type Page } from "@playwright/test";
import { BUYER_URL, contextWithSession, freshAccount, sql } from "./stack";

const made: string[] = [];
test.afterEach(() => {
  while (made.length) {
    const id = made.pop()!;
    sql(`delete from admin.bunny_upload_slots where vendor_id = '${id}';
         delete from admin.registration_exempt where vendor_id = '${id}';
         delete from public.product_videos where vendor_id = '${id}';
         delete from public.product_images where product_id in (select id from public.products where vendor_id = '${id}');
         delete from public.products where vendor_id = '${id}';
         delete from public.notifications where profile_id = '${id}';`);
  }
});

async function open(browser: Browser, path: string, size = { width: 390, height: 700 }) {
  const who = await freshAccount("vf", { seller: true });
  made.push(who.id);
  const ctx = await contextWithSession(browser, who.session, size);
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}${path}`);
  return { who, ctx, page };
}

test("Share App: the last row clears the phone's bottom bar, Cosora's logo on top, the link sent once", async ({ browser }) => {
  const { page, ctx } = await open(browser, "/my-store");
  await ctx.addInitScript(() => {
    (navigator as unknown as { share: unknown }).share = async (d: unknown) => { (window as unknown as { shared: unknown }).shared = d; };
  });
  await page.reload();
  await page.getByRole("button", { name: "Share App" }).click();
  const sheet = page.getByRole("dialog", { name: "Share App" });
  await expect(sheet.getByRole("img", { name: "Cosora" })).toBeVisible();
  const copy = sheet.getByRole("button", { name: "Copy Link" });
  await copy.scrollIntoViewIfNeeded();
  // The topmost thing at the button's middle is the button, not the bar.
  const hit = await copy.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  });
  expect(hit, "Copy Link can be tapped").toBe(true);
  await page.screenshot({ path: "test-results/vf-share-end.png" });
  await sheet.getByRole("button", { name: "More" }).click();
  const shared = await page.evaluate(() => (window as unknown as { shared: { text: string; url: string } }).shared);
  expect(shared.text).not.toContain("http");
  expect(shared.url).toBe(new URL(BUYER_URL).origin);
  await sheet.getByText("Share Cosora").scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/vf-share-top.png" });
});

test("My Store: a language reloads the page in it, and Rate Us opens Cosora's Google listing", async ({ browser }) => {
  const { page } = await open(browser, "/my-store");
  const rate = page.getByRole("link", { name: "Rate Us" });
  await expect(rate).toHaveAttribute("href", "https://share.google/xXXgESyZNpf4kf0x1");
  await expect(rate).toHaveAttribute("target", "_blank");
  for (const [pick, lang] of [["हिंदी", "hi"], ["English", "en"]]) {
    await page.evaluate(() => { (window as unknown as { before: boolean }).before = true; });
    await page.getByRole("button", { name: pick, exact: true }).click();
    await page.waitForFunction(() => !(window as unknown as { before?: boolean }).before && document.readyState === "complete");
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
    await expect(page.getByText("Rate Us", { exact: true })).toHaveCount(lang === "en" ? 1 : 0);
  }
});

test("Settings has no line under Offers from Cosora, and Cosora Studio no Coming soon", async ({ browser }) => {
  const { page } = await open(browser, "/settings");
  const offers = page.getByRole("region", { name: "Offers from Cosora" });
  await expect(offers.getByRole("switch").first()).toBeVisible({ timeout: 30_000 });
  await expect(offers.getByText(/Messages you need/)).toHaveCount(0);
  await expect(offers.getByRole("link")).toHaveCount(0);
  await offers.scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/vf-settings.png" });
  await page.goto(`${BUYER_URL}/cosora-studio`);
  await expect(page.getByRole("heading", { name: "Cosora Studio" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Coming soon")).toHaveCount(0);
  await page.screenshot({ path: "test-results/vf-studio.png" });
});

/** A 1-second WebM recorded in the page. */
async function recordWebm(page: Page): Promise<Buffer> {
  return Buffer.from(await page.evaluate(async () => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 360, height: 640 });
    const g = canvas.getContext("2d")!;
    const rec = new MediaRecorder(canvas.captureStream(15), { mimeType: "video/webm" });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => chunks.push(e.data);
    const stopped = new Promise((r) => { rec.onstop = r; });
    rec.start();
    let f = 0;
    const timer = setInterval(() => { g.fillStyle = `hsl(${(f++ * 25) % 360} 70% 50%)`; g.fillRect(0, 0, 360, 640); }, 60);
    await new Promise((r) => setTimeout(r, 1000));
    rec.stop();
    await stopped;
    clearInterval(timer);
    let s = "";
    for (const b of new Uint8Array(await new Blob(chunks).arrayBuffer())) s += String.fromCharCode(b);
    return btoa(s);
  }), "base64");
}

test("Video Closeups: the product list shows photos, and a video goes up while Bunny refuses the account", async ({ browser }) => {
  test.setTimeout(240_000);
  const { page, who } = await open(browser, "/seller-home");
  // Uploading is for registered sellers; this one signed no agreement.
  sql(`insert into admin.registration_exempt (vendor_id, reason) values ('${who.id}', 'local spec') on conflict do nothing`);
  for (let i = 0; i < 9; i++) {
    sql(`with p as (insert into public.products (vendor_id, name, status, price_value, moq) values ('${who.id}', 'VF Saree ${i}', 'live', 300, '10') returning id)
         insert into public.product_images (product_id, url, position) select id, '${BUYER_URL}/${i % 2 ? "icon-192.png" : "og-image.jpg"}', 0 from p;`);
  }
  const real = process.env.LOCAL_BUNNY_UPLOAD_URL;
  await page.route(/functions\/v1\/bunny-upload-url/, async (r) => {
    if (real && r.request().method() === "POST") return r.fulfill({ response: await r.fetch({ url: real }) });
    return r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" }, body: JSON.stringify({ error: "not_configured" }) });
  });

  // More than three in a row: a refused slot isn't "waiting to finish".
  for (let i = 1; i <= (real ? 4 : 1); i++) {
    await page.goto(`${BUYER_URL}/upload-video`);
    await page.locator('input[type="file"][accept*="video"]').setInputFiles({ name: `clip${i}.webm`, mimeType: "video/webm", buffer: await recordWebm(page) });
    await page.locator("textarea").first().fill(`VF clip ${i}`);
    await page.getByRole("button", { name: "Select a product" }).click();
    const row = page.getByRole("button", { name: /VF Saree 3/ });
    const img = row.locator("img");
    await expect(img).toHaveAttribute("src", /icon-192\.png/);
    expect(await img.evaluate((el: HTMLImageElement) => el.decode().then(() => el.naturalWidth))).toBeGreaterThan(0);
    if (i === 1) await page.screenshot({ path: "test-results/vf-picker.png" });
    await row.click();
    await expect(page.getByRole("button", { name: "VF Saree 3", exact: true }).locator("img")).toBeVisible();
    if (i === 1) await page.screenshot({ path: "test-results/vf-picked.png" });
    await page.getByRole("button", { name: "Publish Video Closeup" }).click();
    await expect.poll(() => sql(`select count(*) from public.product_videos where vendor_id = '${who.id}'`), { timeout: 40_000 }).toBe(String(i));
    await expect(page.getByText("Upload failed")).toHaveCount(0);
  }
  expect(sql(`select string_agg(distinct provider || ' ' || status, ',') from public.product_videos where vendor_id = '${who.id}'`)).toBe("supabase under_review");
  const url = sql(`select video_url from public.product_videos where vendor_id = '${who.id}' limit 1`);
  expect((await page.request.get(url)).status()).toBe(200);
  if (real) expect(sql(`select string_agg(distinct bunny_video_id, ',') from admin.bunny_upload_slots where vendor_id = '${who.id}'`)).toBe("not-created");
});
