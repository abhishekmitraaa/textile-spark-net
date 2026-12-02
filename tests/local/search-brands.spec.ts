import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { BUYER_URL, allowFeature, contextWithSession, disallowFeature, freshAccount, sql, stack, watchErrors } from "./stack";

/**
 * The Brands tab of search results (2026-12-02, migration 20261202140000, search_brand_cards).
 *
 * Three sellers made for the run, found by a word only their listings carry:
 *   full    Trust Seal, Gold, a logo, 2 followers, reviews of 5 and 4, 8 matching listings and a draft
 *   plain   nothing but 2 matching listings (and 1 that doesn't match)
 *   abroad  registered in the UAE, one matching listing with no price
 * Pictures are served from the repo's category tiles, so nothing leaves this machine.
 */
const WORD = "seersucker";
const SHOTS = process.env.BRAND_SHOTS ?? "test-results/search-brands";
const RESULTS = `${BUYER_URL}/search/results?q=${WORD}&tab=brand`;

type Account = Awaited<ReturnType<typeof freshAccount>>;
let full: Account, plain: Account, abroad: Account, viewer: Account, fan1: Account, fan2: Account;

const TILES = ["menswear", "womenswear"].flatMap((d) => {
  const dir = join("src/assets/categories/tiles", d);
  return readdirSync(dir).filter((f) => f.endsWith(".jpg")).map((f) => join(dir, f));
});

async function localPictures(ctx: BrowserContext): Promise<void> {
  await ctx.route(/\.supabase\.co\//, (r) => r.abort());
  await ctx.route(/\/storage\/v1\/object\/public\/product-(images|thumbs)\//, (r) => {
    const n = Number(/\/(\d+)\.jpg/.exec(r.request().url())?.[1] ?? 0);
    return r.fulfill({ contentType: "image/jpeg", body: readFileSync(TILES[(n * 7) % TILES.length]) });
  });
}

const picture = (vendor: string, n: number) => `${stack().API}/storage/v1/object/public/product-images/${vendor}/brand-spec/${n}.jpg`;

function listing(vendor: string, name: string, price: number | null, n: number, status = "live"): void {
  sql(`with p as (insert into public.products (vendor_id, name, price_value, currency, status)
         values ('${vendor}', $n$${name}$n$, ${price ?? "null"}, 'INR', '${status}') returning id)
       insert into public.product_images (product_id, url, position) select p.id, '${picture(vendor, n)}', 0 from p;`);
}

/** Take this spec's listings, follows and reviews out again (and any a stopped run left). */
function clean(): void {
  const mine = `(select id from auth.users where email like 'brandspec%@cosora.test')`;
  sql(`delete from public.follows where vendor_id in ${mine};
       delete from public.reviews where vendor_id in ${mine};
       delete from public.products where vendor_id in ${mine};`);
}

test.beforeAll(async () => {
  clean();
  [full, plain, abroad] = [
    await freshAccount("brandspec-full", { seller: true }),
    await freshAccount("brandspec-plain", { seller: true }),
    await freshAccount("brandspec-abroad", { seller: true }),
  ];
  [viewer, fan1, fan2] = [await freshAccount("brandspec-viewer"), await freshAccount("brandspec-fan1"), await freshAccount("brandspec-fan2")];

  sql(`update public.vendor_profiles set brand_name = 'Marlowe Weaving Co', city = 'Tiruppur', state = 'Tamil Nadu',
          is_verified = true, plan_id = 'gold', plan_expires_at = now() + interval '30 days',
          logo_url = '${picture(full.id, 99)}' where id = '${full.id}';
       update public.vendor_profiles set brand_name = 'Kaveri Cotton House', city = 'Erode', state = 'Tamil Nadu' where id = '${plain.id}';
       update public.vendor_profiles set brand_name = 'North Harbour Apparel Exports Private Limited', city = 'Dubai', state = 'Dubai',
          country = 'United Arab Emirates', country_code = 'AE' where id = '${abroad.id}';
       insert into public.follows (follower_id, vendor_id) values ('${fan1.id}', '${full.id}'), ('${fan2.id}', '${full.id}');
       insert into public.reviews (vendor_id, buyer_id, rating, body) values
          ('${full.id}', '${fan1.id}', 5, 'Even weave.'), ('${full.id}', '${fan2.id}', 4, 'On time.');`);

  const styles = ["shirt", "camp collar shirt", "summer dress", "co-ord set", "kurta", "shorts", "overshirt", "fabric"];
  styles.forEach((s, i) => listing(full.id, `Seersucker ${s}`, 180 + i * 35, i + 1));
  listing(full.id, "Seersucker draft", 999, 20, "draft");
  listing(plain.id, "Seersucker school shirt", 240, 11);
  listing(plain.id, "Seersucker pyjama", 310.5, 12);
  listing(plain.id, "Plain voile stole", 150, 13);
  listing(abroad.id, "Seersucker resort shirt", null, 14);
  allowFeature("featured_listings", viewer.id);
});

test.afterAll(() => {
  disallowFeature("featured_listings", viewer.id);
  clean();
});

const card = (page: Page, vendor: Account) => page.locator(`[data-testid="brand-card"][data-vendor="${vendor.id}"]`);
const followRows = (vendor: Account) => Number(sql(`select count(*) from public.follows where vendor_id = '${vendor.id}'`));

async function open(page: Page, url = RESULTS): Promise<void> {
  await page.goto(url);
  await expect(page.getByTestId("brand-card")).toHaveCount(3);
  await expect(page.getByTestId("brand-facts-loading")).toHaveCount(0);
}

/** Every picture on screen has arrived, so a screenshot shows the page and not its loading. */
async function pictures(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => [...document.images]
    .filter((i) => { const r = i.getBoundingClientRect(); return r.width > 0 && r.top < innerHeight && r.bottom > 0; })
    .every((i) => i.complete && i.naturalWidth > 0))).toBe(true);
}

const noSideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("search_brand_cards counts real rows, for visitors too, at most 48 sellers", async () => {
  const anon = createClient(stack().API, stack().ANON, { auth: { persistSession: false } });
  const unknown = "00000000-0000-0000-0000-000000000000";
  const { data, error } = await anon.rpc("search_brand_cards", { p_ids: [full.id, plain.id, abroad.id, unknown] });
  expect(error).toBeNull();
  const rows = data as Record<string, unknown>[];
  expect(rows).toHaveLength(3);
  const of = (a: Account) => rows.find((r) => r.vendor_id === a.id)!;
  expect(of(full).followers).toBe(followRows(full));
  expect(of(full).followers).toBe(2);
  expect(of(full).live_count).toBe(8);
  expect(of(full).review_count).toBe(2);
  expect(Number(of(full).review_avg)).toBe(4.5);
  expect(of(plain).review_count).toBe(0);
  expect(of(plain).review_avg).toBeNull();
  expect(of(plain).followers).toBe(0);
  expect(of(abroad).country_code).toBe("AE");

  const many = Array.from({ length: 60 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
  const capped = await anon.rpc("search_brand_cards", { p_ids: [...many, full.id] });
  expect(capped.error).toBeNull();
  expect(capped.data).toEqual([]);
});

test("phone: one column of cards with only what is real, and Follow follows", async ({ browser }) => {
  const ctx = await contextWithSession(browser, viewer.session, { width: 390, height: 844 }, true);
  await localPictures(ctx);
  const page = await ctx.newPage();
  const problems = watchErrors(page);
  const ids: string[] = [];
  page.on("request", (r) => { if (r.url().includes("rpc/search_brand_cards")) ids.push(`${r.method()} ${new URL(r.url()).search}`); });
  await open(page);

  await expect(page.getByRole("button", { name: "Brands 3" })).toBeVisible();
  await expect(page.getByTestId("brand-count")).toHaveText(`3 sellers make "${WORD}"`);
  expect(ids).toEqual(["POST "]);

  const a = card(page, full);
  await expect(a.getByTestId("brand-seal")).toHaveText(/Trust Seal/);
  await expect(a.getByTestId("brand-tier")).toHaveText(/Gold/);
  await expect(a.locator('img[alt="Marlowe Weaving Co"]')).toHaveAttribute("src", /brand-spec\/99\.jpg/);
  await expect(a.getByTestId("brand-meta")).toContainText("Tiruppur, Tamil Nadu");
  await expect(a.getByTestId("brand-meta")).toContainText(`On Cosora since ${new Date().getFullYear()}`);
  await expect(a.getByTestId("brand-rating")).toHaveText("4.5(2 reviews)");
  await expect(a.getByTestId("brand-listings")).toHaveText("8 listings");
  await expect(a.getByTestId("brand-followers")).toHaveText(`${followRows(full)} followers`);
  await expect(a.getByTestId("brand-matching")).toHaveText("8 matching");
  await expect(a.getByTestId("brand-price")).toContainText("₹180 – ₹425");
  await expect(a.getByTestId("brand-mosaic").getByRole("link")).toHaveCount(3);

  const b = card(page, plain);
  await expect(b.getByTestId("brand-rating")).toHaveCount(0);
  await expect(b.getByTestId("brand-followers")).toHaveCount(0);
  await expect(b.getByTestId("brand-seal")).toHaveCount(0);
  await expect(b.getByTestId("brand-listings")).toHaveText("3 listings");
  await expect(b.getByTestId("brand-price")).toContainText("₹240 – ₹310.50");
  await expect(b.getByTestId("brand-mosaic").getByRole("link")).toHaveCount(2);

  const c = card(page, abroad);
  await expect(c.getByTestId("brand-price")).toHaveCount(0);
  await expect(c.getByTestId("international-supplier")).toBeVisible();
  await expect(c.getByTestId("brand-meta").getByText("Dubai", { exact: true })).toBeVisible();
  await expect(page.getByTestId("brand-results")).not.toContainText("—");

  // One column, 48 px actions, nothing past the edge.
  const boxes = await page.getByTestId("brand-card").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ x: r.x, w: r.width })));
  expect(new Set(boxes.map((r) => r.x)).size).toBe(1);
  expect(boxes[0].w).toBeGreaterThan(340);
  for (const control of [a.getByRole("link", { name: "Visit store" }), a.getByTestId("brand-follow")]) {
    expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  }
  expect(await noSideways(page)).toBeLessThanOrEqual(0);
  await pictures(page);
  await page.screenshot({ path: `${SHOTS}/brands-390.png` });
  await page.screenshot({ path: `${SHOTS}/brands-390-full.png`, fullPage: true });

  const follow = b.getByTestId("brand-follow");
  await follow.click();
  await expect(follow).toHaveText("Following");
  await expect(follow).toHaveAttribute("aria-pressed", "true");
  await expect(b.getByTestId("brand-followers")).toHaveText("1 follower");
  expect(followRows(plain)).toBe(1);
  await follow.click();
  await expect(follow).toHaveText("Follow");
  await expect(b.getByTestId("brand-followers")).toHaveCount(0);
  expect(followRows(plain)).toBe(0);

  // The Trust Seal filter is in the address, and Back from a store keeps it.
  await page.getByRole("button", { name: "Trust Seal", exact: true }).click();
  await expect(page).toHaveURL(/bf=seal/);
  await expect(page.getByTestId("brand-card")).toHaveCount(1);
  await expect(page.getByTestId("brand-count")).toHaveText(`1 seller makes "${WORD}"`);
  await a.getByRole("link", { name: "Visit store" }).click();
  await expect(page).toHaveURL(new RegExp(`/vendor/${full.id}`));
  await page.goBack();
  await expect(page.getByTestId("brand-card")).toHaveCount(1);
  await page.getByRole("button", { name: "All", exact: true }).click();
  await expect(page.getByTestId("brand-card")).toHaveCount(3);

  expect(problems).toEqual([]);
  await ctx.close();
});

test("tablet: two columns", async ({ browser }) => {
  const ctx = await contextWithSession(browser, viewer.session, { width: 768, height: 1024 }, true);
  await localPictures(ctx);
  const page = await ctx.newPage();
  await open(page);
  const tops = await page.getByTestId("brand-card").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().y)));
  expect(tops[0]).toBe(tops[1]);
  expect(tops[2]).toBeGreaterThan(tops[0]);
  expect(await noSideways(page)).toBeLessThanOrEqual(0);
  await pictures(page);
  await page.screenshot({ path: `${SHOTS}/brands-768.png` });
  await ctx.close();
});

test("laptop: the seller beside the matched listings", async ({ browser }) => {
  const ctx = await contextWithSession(browser, viewer.session, { width: 1440, height: 900 });
  await localPictures(ctx);
  const page = await ctx.newPage();
  const problems = watchErrors(page);
  await open(page);
  const a = card(page, full);
  await expect(a.getByTestId("brand-mosaic")).toHaveCount(0);
  await expect(a.getByTestId("brand-tile")).toHaveCount(5);
  await expect(a.getByTestId("brand-more")).toHaveText("+3more");
  await expect(card(page, plain).getByTestId("brand-tile")).toHaveCount(2);
  await expect(card(page, plain).getByTestId("brand-all")).toHaveText("See the store3 listings");
  await expect(card(page, abroad).getByTestId("brand-all")).toHaveCount(0);
  const seller = (await a.getByRole("link", { name: "Visit store" }).boundingBox())!;
  const tile = (await a.getByTestId("brand-tile").first().boundingBox())!;
  expect(tile.x).toBeGreaterThan(seller.x + seller.width);
  await expect(page.getByTestId("brand-results")).not.toContainText("—");
  expect(await noSideways(page)).toBeLessThanOrEqual(0);
  await pictures(page);
  await page.screenshot({ path: `${SHOTS}/brands-1440.png` });

  await page.setViewportSize({ width: 1024, height: 800 });
  await expect(a.getByTestId("brand-tile")).toHaveCount(3);
  await expect(a.getByTestId("brand-more")).toHaveText("+5more");
  expect(await noSideways(page)).toBeLessThanOrEqual(0);
  await pictures(page);
  await page.screenshot({ path: `${SHOTS}/brands-1024.png` });
  expect(problems).toEqual([]);
  await ctx.close();
});

test("signed out: Follow asks to sign in; when the facts can't be read the cards still show", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  await localPictures(ctx);
  const page = await ctx.newPage();
  await open(page);
  expect(await noSideways(page)).toBeLessThanOrEqual(0);
  await card(page, plain).getByTestId("brand-follow").click();
  await expect(page.getByText("Sign in to follow brands")).toBeVisible();
  expect(followRows(plain)).toBe(0);

  await ctx.route("**/rest/v1/rpc/search_brand_cards", (r) => r.fulfill({ status: 500, contentType: "application/json", body: '{"message":"no"}' }));
  await page.reload();
  await expect(page.getByTestId("brand-card")).toHaveCount(3);
  await expect(page.getByTestId("brand-facts-loading")).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByTestId("brand-facts")).toHaveCount(0);
  await expect(card(page, full)).toContainText("Marlowe Weaving Co");
  await expect(card(page, full).getByTestId("brand-price")).toContainText("₹180");
  await ctx.close();
});
