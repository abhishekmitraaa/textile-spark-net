/**
 * Ads that take turns and match the buyer, in a browser on the local stack (2026-12-18,
 * documentation/ad-rotation-personalised-plan-2026-12-18.md). The rules themselves are checked in SQL
 * (scripts/ads/serving.sql, cap.sql); here: what each page asks for and shows, that cards stay put, the menu, the buyer's
 * switch, and what the seller and the reviewer are told.
 *
 * Turns on ad_rotation and ad_personalised for everyone on the stack while it runs, and puts them back.
 *
 *     LOCAL_BUYER_URL=http://127.0.0.1:8096 npx playwright test -c playwright.local.config.ts tests/local/ads-serving.spec.ts
 */
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { adsAccounts } from "./ads-fixtures";
import { flagsLikeProduction, liveProduct, restoreFlags, sellerContext, type Who } from "./vendor-ft-fixtures";
import { ADMIN_URL, BUYER_URL, clientAs, signedInContext, sql, stack } from "./stack";

test.describe.configure({ mode: "serial" });

const { cleanup, buyer, seller } = adsAccounts("adsv.cosora.test");
const TYPES = ["openListing", "searchListing", "featuredProduct", "storePromotion", "wholesalerPick", "brandAd"];
const PHONE = { width: 390, height: 844 };
let shop: Who, denim: Who, packer: Who, other: Who;
const groupOf = new Map<string, "fabrics" | "packaging">(); // ad id -> what it is for
const listing: Record<string, string> = {};

const cat = (name: string) => sql(`select id from public.categories where name = '${name}' and parent_id is not null order by id limit 1`);
const refresh = () => sql("select admin.ad_impressions_fold(); select admin.ad_turns_refresh(true)");
const flag = (key: string, on: boolean) => sql(`update public.feature_flags set enabled = ${on} where key = '${key}'`);

/** Running campaigns, straight into the database: what the checkout and the review make. */
function campaign(product: string, types: string, title: string, days = 5, started = "2 hours"): string {
  return sql(`set session_replication_role = replica;
    insert into public.advertisements (vendor_id, product_id, title, placement, status, starts_at, ends_at)
    values ('${shop.id}', '${product}', '${title}', '${types}', 'active', now() - interval '${started}', now() + interval '${days} days')
    returning id`).split("\n").find((l) => /^[0-9a-f-]{36}$/.test(l))!;
}

test.beforeAll(async () => {
  test.setTimeout(240_000);
  cleanup();
  flagsLikeProduction();
  flag("ad_rotation", true);
  flag("ad_personalised", true);
  shop = await seller("adsv-shop", "vip", { pan: true });
  denim = await buyer("adsv-denim", "fabrics");
  packer = await buyer("adsv-pack", "packaging");
  other = await buyer("adsv-other", "packaging");
  for (const [name, category, group] of [["Adsv indigo denim", "Denim", "fabrics"], ["Adsv kraft polybag", "Polybags", "packaging"]] as const) {
    const id = await liveProduct(shop.id, name, { price: 210 });
    sql(`set session_replication_role = replica; update public.products set category_id = '${cat(category)}' where id = '${id}'`);
    listing[group] = id;
    for (const t of TYPES) for (let i = 1; i <= 2; i++) groupOf.set(campaign(id, t, `Adsv ${group} ${t} ${i}`), group);
  }
  refresh();
});

test.afterAll(() => {
  restoreFlags(); // every switch as this spec found it
  cleanup();
  sql("select admin.ad_turns_refresh(true)");
});

interface Ad { ad_id: string; why: string | null; why_category: string | null }
interface Ask { body: Record<string, unknown>; ads: Ad[] }

/** Every ads_for_place() the page makes, with its answer. */
function listen(page: Page): Ask[] {
  const asks: Ask[] = [];
  page.on("response", async (r) => {
    if (!/\/rpc\/ads_for_place/.test(r.url()) || r.request().method() !== "POST" || !r.ok()) return;
    const body = r.request().postDataJSON() as Record<string, unknown>;
    const ads = (await r.json().catch(() => [])) as Ad[];
    asks.push({ body, ads });
  });
  return asks;
}

async function open(ctx: BrowserContext, path: string): Promise<{ page: Page; asks: Ask[] }> {
  const page = await ctx.newPage();
  const asks = listen(page);
  await page.goto(`${BUYER_URL}${path}`);
  await expect.poll(() => asks.length, { timeout: 30_000, message: `${path} asks for its ads` }).toBeGreaterThan(0);
  await page.waitForTimeout(800);
  return { page, asks };
}

const PAGES = ["/home/new-arrivals", "/home/trends", "/home/sale", "/home/for-you", "/home/followings", "/search"];

test("a buyer sees only ads of their own categories, on every page", async ({ browser }) => {
  test.setTimeout(300_000);
  for (const [who, mine, theirs] of [[denim, "fabrics", "packaging"], [packer, "packaging", "fabrics"]] as const) {
    const ctx = await sellerContext(browser, who, true);
    for (const path of PAGES) {
      const { page, asks } = await open(ctx, path);
      const ads = asks.flatMap((a) => a.ads);
      const ours = ads.map((a) => groupOf.get(a.ad_id)).filter(Boolean);
      expect(ours.length, `${path}: ads for ${mine}`).toBeGreaterThan(0);
      expect(ours, `${path}: none for ${theirs}`).not.toContain(theirs);
      for (const a of ads) {
        expect(a.why, `${path}: chosen for this buyer`).toBe("interest");
        expect(a.why_category).toBe(mine);
      }
      // The page never says who the buyer is or what they like: the database reads the account.
      for (const a of asks) expect(a.body, path).not.toHaveProperty("p_context");
      // Each ad once on a page, though several rails share one answer.
      const places = asks.map((a) => a.body.p_place as string);
      expect(new Set(places).size, `${path}: one request a place`).toBe(places.length);
      await page.close();
    }
    await ctx.close();
  }
});

test("a page about something shows ads for that, whoever is looking", async ({ browser }) => {
  const ctx = await sellerContext(browser, denim, true);
  const { page, asks } = await open(ctx, `/product/${listing.packaging}`);
  const ads = asks.filter((a) => a.body.p_place === "productPage").flatMap((a) => a.ads);
  expect(ads.map((a) => groupOf.get(a.ad_id))).toContain("packaging");
  expect(ads.map((a) => groupOf.get(a.ad_id))).not.toContain("fabrics");
  expect(ads.every((a) => a.why === "page")).toBe(true);
  await page.close();
  // What they just looked at now counts for them too: the next page has both.
  await expect.poll(() => Number(sql(`select count(*) from public.recently_viewed where buyer_id = '${denim.id}'`))).toBeGreaterThan(0);
  const next = await open(ctx, "/home/sale");
  const whys = new Map(next.asks.flatMap((a) => a.ads).map((a) => [groupOf.get(a.ad_id), a.why]));
  expect(whys.get("fabrics")).toBe("interest");
  expect(whys.get("packaging"), "a listing viewed a moment ago").toBe("activity");
  await ctx.close();
  sql(`delete from public.recently_viewed where buyer_id = '${denim.id}'`);
});

test("search results show ads for what was searched, asked for once the results are known", async ({ browser }) => {
  // The listing means what was searched: the local stack makes no embeddings, so give both the same one.
  sql(`set session_replication_role = replica;
    insert into public.search_query_embeddings (query_norm, embedding)
      select public.normalise_search_query('denim'), ('[1' || repeat(',0', 1535) || ']')::extensions.halfvec on conflict do nothing;
    update public.products set embedding = (select e.embedding from public.search_query_embeddings e
      where e.query_norm = public.normalise_search_query('denim')) where id = '${listing.fabrics}'`);
  refresh();
  const ctx = await sellerContext(browser, packer, true);
  const { page, asks } = await open(ctx, "/search/results?q=denim");
  await page.waitForTimeout(1500);
  expect(asks.length, "asked once, not again when the category is worked out").toBe(1);
  expect(asks[0].body).toMatchObject({ p_place: "searchResultsSponsored", p_query: "denim" });
  const ours = asks[0].ads.map((a) => groupOf.get(a.ad_id)).filter(Boolean);
  expect(ours).toContain("fabrics");
  expect(ours, "not this buyer's own interest: the search is the subject").not.toContain("packaging");
  await ctx.close();
  sql(`delete from public.search_query_embeddings where query_norm = public.normalise_search_query('denim')
         and embedding = ('[1' || repeat(',0', 1535) || ']')::extensions.halfvec`);
});

test("a visitor's request says only the place, and the views are counted there", async ({ browser }) => {
  sql("select admin.ad_impressions_fold()");
  const day = "(now() at time zone 'Asia/Kolkata')::date";
  const views = () => Number(sql(`select coalesce(sum(views), 0) from admin.ad_place_views where place = 'saleSponsored' and day = ${day}`));
  const before = views();
  const ctx = await browser.newContext({ viewport: PHONE });
  const { page, asks } = await open(ctx, "/home/sale");
  expect(asks[0].body).toEqual({ p_place: "saleSponsored" });
  expect(asks[0].ads.every((a) => a.why === "turn")).toBe(true);
  const card = page.getByRole("heading", { name: "Featured deals" }).first();
  await card.scrollIntoViewIfNeeded();
  await page.waitForTimeout(2500);
  sql("select admin.ad_impressions_fold()");
  expect(views(), "seen on Sale, counted for Sale").toBeGreaterThan(before);
  await ctx.close();
});

const cards = (page: Page) => page.getByRole("heading", { name: "Featured deals" }).first().locator("xpath=../..").getByRole("button", { name: "About this ad" })
  .locator("xpath=..").allInnerTexts();

test("the ads on screen stay put while the page is open, and after a look at a listing", async ({ browser }) => {
  test.setTimeout(120_000);
  const ctx = await sellerContext(browser, denim, true);
  const { page, asks } = await open(ctx, "/home/sale");
  const first = await cards(page);
  expect(first.length).toBeGreaterThan(0);
  // Away to another tab and back, past the app's usual minute of freshness.
  await page.clock.install();
  await page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); window.dispatchEvent(new Event("focus")); });
  await page.clock.fastForward("01:50");
  await page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); window.dispatchEvent(new Event("focus")); });
  await page.waitForTimeout(1500);
  expect(await cards(page)).toEqual(first);
  expect(asks.filter((a) => a.body.p_place === "saleSponsored").length, "asked once").toBe(1);
  await ctx.close();
});

test("the next person on this phone gets their own ads, without a reload", async ({ browser }) => {
  test.setTimeout(120_000);
  const ctx = await sellerContext(browser, denim, true);
  const { page, asks } = await open(ctx, "/home/sale");
  expect(asks.flatMap((a) => a.ads).map((a) => groupOf.get(a.ad_id))).not.toContain("packaging");
  const { access_token, refresh_token } = other.session;
  const from = asks.length;
  await page.evaluate(async (tokens) => {
    const path = "/src/lib/supabase.ts"; // the running app's own client (Vite serves the same module)
    const { supabase } = await import(/* @vite-ignore */ path);
    await supabase.auth.setSession(tokens);
  }, { access_token, refresh_token });
  await expect.poll(() => asks.slice(from).flatMap((a) => a.ads).map((a) => groupOf.get(a.ad_id)), { timeout: 15_000 }).toContain("packaging");
  expect(asks.slice(from).flatMap((a) => a.ads).map((a) => groupOf.get(a.ad_id))).not.toContain("fabrics");
  await ctx.close();
});

test("the ad menu: why, not interested, undo; it neither opens the ad nor counts a click", async ({ browser }) => {
  test.setTimeout(120_000);
  const ctx = await sellerContext(browser, denim, true);
  const { page } = await open(ctx, "/home/sale");
  const clicks: string[] = [];
  page.on("request", (r) => { if (/rpc\/ad_click/.test(r.url())) clicks.push(r.url()); });
  const menus = page.getByRole("button", { name: "About this ad" });
  await menus.first().scrollIntoViewIfNeeded();
  const box = (await menus.first().boundingBox())!;
  expect(Math.min(box.width, box.height), "a thumb can hit it").toBeGreaterThanOrEqual(40);
  await menus.first().click();
  await expect(page.getByText("Why this ad?")).toBeVisible();
  await expect(page.getByText("Because Fabrics is one of your interests.")).toBeVisible();
  await page.waitForTimeout(300); // the menu fades in
  await page.screenshot({ path: "../../.claude/tmp/ads-all-types/ad-menu.png" });
  await page.getByRole("button", { name: "Not interested" }).click();
  await expect(page.getByText("You won't see this ad again.")).toBeVisible();
  await expect.poll(() => Number(sql(`select count(*) from public.ad_hides where buyer_id = '${denim.id}'`))).toBe(1);
  // Every one of this seller's fabric campaigns promotes the same listing, so all of them went.
  await expect(page.getByText("Adsv indigo denim")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("Adsv indigo denim").first()).toBeVisible();
  await expect.poll(() => Number(sql(`select count(*) from public.ad_hides where buyer_id = '${denim.id}'`))).toBe(0);
  expect(page.url()).toContain("/home/sale");
  await menus.first().click();
  await page.getByRole("link", { name: "Ad settings" }).click();
  await expect(page.getByRole("switch", { name: "Personalised ads" })).toBeInViewport();
  expect(clicks).toEqual([]);
  await ctx.close();

  const visitor = await browser.newContext({ viewport: PHONE });
  const v = await open(visitor, "/home/sale");
  await v.page.getByRole("button", { name: "About this ad" }).first().click();
  await expect(v.page.getByText("Ads here take turns. This one isn't based on your activity.")).toBeVisible();
  await expect(v.page.getByRole("button", { name: "Not interested" })).toHaveCount(0);
  await visitor.close();
});

test("an ad seen four times today goes to the back for this buyer", async ({ browser }) => {
  const ctx = await sellerContext(browser, denim, true);
  const tired = [...groupOf].filter(([, g]) => g === "fabrics").map(([id]) => id).slice(0, 3);
  const day = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  await ctx.addInitScript(([key, value]) => localStorage.setItem(key, value),
    ["cosora.ad-views.v1", JSON.stringify({ viewer: denim.id, day, n: { [tired[0]]: 4, [tired[1]]: 6, [tired[2]]: 3 } })] as const);
  const { asks } = await open(ctx, "/home/sale");
  expect(asks[0].body.p_tired).toEqual([tired[1], tired[0]]);
  await ctx.close();
});

test("the buyer's switch: off means off, it is kept, and a refused save says so", async ({ browser }) => {
  test.setTimeout(150_000);
  const ctx = await sellerContext(browser, denim, true);
  const page = await ctx.newPage();
  const settings = page.getByRole("switch", { name: "Personalised ads" });
  await page.goto(`${BUYER_URL}/profile/interest-preference`);
  await expect(settings).toBeChecked({ timeout: 30_000 });
  await page.screenshot({ path: "../../.claude/tmp/ads-all-types/personalised-ads.png", fullPage: true });

  await page.route(/\/rest\/v1\/buyer_profiles/, (r) => (r.request().method() === "POST" ? r.fulfill({ status: 500, contentType: "application/json", body: '{"message":"no"}' }) : r.continue()));
  await settings.click();
  await expect(page.getByText("Couldn't save")).toBeVisible();
  await expect(settings).toBeChecked();
  await page.unroute(/\/rest\/v1\/buyer_profiles/);

  await settings.click();
  await expect.poll(() => sql(`select personalised_ads from public.buyer_profiles where id = '${denim.id}'`)).toBe("f");
  await page.reload();
  await expect(settings).not.toBeChecked();
  await expect(settings).toBeEnabled();
  expect(sql(`select preferred_categories from public.buyer_profiles where id = '${denim.id}'`), "the interests are untouched").toBe("{fabrics}");

  for (const path of ["/home/for-you", "/home/trends"]) {
    const { page: p, asks } = await open(ctx, path);
    for (const a of asks) expect(a.body, `${path} doesn't pass the interests another way`).not.toHaveProperty("p_context");
    expect(asks.flatMap((a) => a.ads).every((a) => a.why === "turn"), `${path}: nothing about this buyer`).toBe(true);
    await p.close();
  }
  sql(`update public.buyer_profiles set personalised_ads = true where id = '${denim.id}'`);
  await ctx.close();
});

test("a new interest picked on For You brings ads for it", async ({ browser }) => {
  const ctx = await sellerContext(browser, packer, true);
  const { page, asks } = await open(ctx, "/home/for-you");
  expect(asks.flatMap((a) => a.ads).map((a) => groupOf.get(a.ad_id))).not.toContain("fabrics");
  const from = asks.length;
  await page.evaluate(async () => {
    const path = "/src/lib/preferencesStore.ts";
    const { toggleCategory } = await import(/* @vite-ignore */ path);
    toggleCategory("fabrics");
  });
  await expect.poll(() => asks.slice(from).flatMap((a) => a.ads).map((a) => groupOf.get(a.ad_id)), { timeout: 15_000 }).toContain("fabrics");
  sql(`update public.buyer_profiles set preferred_categories = '{packaging}' where id = '${packer.id}'`);
  await ctx.close();
});

test("the Privacy Policy says what is done, and how to turn it off", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: PHONE });
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/privacy`);
  await expect(page.getByText(/^Personalised ads\. We choose the sponsored listings you see from the page you're on/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/a seller sees how many people saw and tapped their ad, never who/)).toBeVisible();
  await expect(page.getByText(/turn personalised ads off, and refuse location access/)).toBeVisible();
  await expect(page.getByText(/counts how many times you've seen each ad today/)).toBeVisible();
  await expect(page.getByText(/Ads you hide with "Not interested"/)).toBeVisible();
  await ctx.close();
});

test("switched off: today's ads and no menu; the buyer's switch only while personalised ads are on", async ({ browser }) => {
  flag("ad_rotation", false);
  flag("ad_personalised", false);
  const ctx = await sellerContext(browser, denim, true);
  const { page, asks } = await open(ctx, "/home/sale");
  expect(asks.flatMap((a) => a.ads).every((a) => a.why === null)).toBe(true);
  await expect(page.getByRole("heading", { name: "Featured deals" }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "About this ad" })).toHaveCount(0);
  await page.goto(`${BUYER_URL}/profile/interest-preference`);
  await expect(page.getByRole("heading", { name: "Your Interest" })).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page.getByText("Personalised ads")).toHaveCount(0);
  // Personalised ads on, turns not yet: For You's ads already follow the interests, so the buyer's switch is there.
  flag("ad_personalised", true);
  await page.reload();
  await expect(page.getByRole("switch", { name: "Personalised ads" })).toBeVisible({ timeout: 30_000 });
  await ctx.close();
  flag("ad_rotation", true);
  flag("ad_personalised", true);
});

test("the seller is told who will see it, when a full place has room, and when nobody has seen it", async ({ browser }) => {
  test.setTimeout(240_000);
  flag("ad_place_cap", true);
  // "Most popular in Cosora" holds 8 Open Listings and is full at 5 times that (admin.ad_cap_multiple): 40 in fabrics.
  for (let i = 0; i < 40; i++) campaign(listing.fabrics, "openListing", `Adsv filler ${i}`, i === 0 ? 3 : 6);
  const quiet = campaign(listing.fabrics, "brandAd", "Adsv unseen", 5, "30 hours");
  expect(quiet).toBeTruthy();
  // The seal is a badge on every listing: it has no views to count, so "nobody has seen it" would be wrong.
  campaign(listing.fabrics, "trustedSeal", "Adsv seal only", 5, "30 hours");
  const ctx = await sellerContext(browser, shop, false);
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/advertisements`);
  const line = (title: string) => page.getByText(title, { exact: true }).locator("xpath=ancestor::div[contains(@class,'rounded-xl')][1]");
  await expect(line("Adsv unseen").getByText(/Running until .*\. No buyer has seen it yet\./)).toBeVisible({ timeout: 30_000 });
  await expect(line("Adsv seal only").getByText(/Running and being shown to buyers until/)).toBeVisible();
  const b = page.locator("#adCreationSteps");
  await b.getByRole("button", { name: /Adsv indigo denim/ }).first().click();
  await expect(b.getByTestId("ad-audience")).toContainText("Shown to buyers interested in Denim");
  await expect(b.getByTestId("ad-audience")).toContainText(/About [\d,]+ active buyers match today|Fewer than 10 active buyers match today/);
  const told = page.getByTestId("ad-start");
  await expect(told).toContainText("This place is full in Denim for now");
  await expect(told).toContainText(/Your campaign will start around \d+ \w+ \d{4}, and you'll still get all 7 days\./);
  await told.scrollIntoViewIfNeeded();
  await page.screenshot({ path: "../../.claude/tmp/ads-all-types/builder-full-place.png" });
  // Packaging has room: nothing to say.
  await b.getByRole("button", { name: /Adsv indigo denim/ }).first().click();
  await b.getByRole("button", { name: /Adsv kraft polybag/ }).first().click();
  await expect(b.getByTestId("ad-audience")).toContainText("Polybags");
  await expect(told).toHaveCount(0);
  await ctx.close();
});

test("the order keeps what the seller was told, and approval gives the later start", async () => {
  const EDGE = process.env.LOCAL_EDGE_URL ?? "http://localhost:8099";
  const s = stack();
  const { createServer } = await import("node:http");
  const mock = createServer((req, res) => {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ id: `order_adsv_${Date.now()}`, amount: 1, currency: "INR", status: "created" }));
  });
  await new Promise<void>((resolve) => mock.listen(8787, "0.0.0.0", () => resolve()));
  let order = "";
  try {
    const r = await fetch(`${EDGE}/razorpay-create-order`, {
      method: "POST",
      headers: { authorization: `Bearer ${shop.session.access_token}`, apikey: s.ANON, "content-type": "application/json" },
      body: JSON.stringify({ spec: {
        placementIds: ["openListing"], days: 7, items: [{ productId: listing.fabrics, title: "Adsv indigo denim", imageUrl: null }],
        targetStates: ["GJ"], startsTold: { [listing.fabrics]: "2020-01-01T00:00:00Z" }, // a browser can't write it
      } }),
    });
    const body = await r.json();
    expect(body, JSON.stringify(body)).toHaveProperty("orderId");
    order = body.orderId;
  } finally {
    await new Promise<void>((resolve) => mock.close(() => resolve()));
  }
  const told = sql(`select (spec -> 'startsTold' ->> '${listing.fabrics}')::timestamptz > now() + interval '2 days' from public.ad_orders where order_id = '${order}'`);
  expect(told, "worked out by the server").toBe("t");

  const ad = sql(`set session_replication_role = replica;
    insert into public.advertisements (vendor_id, product_id, title, placement, status, starts_at, ends_at, ad_order_id)
    values ('${shop.id}', '${listing.fabrics}', 'Adsv waits', 'openListing', 'pending_review', now(), now() + interval '7 days', '${order}') returning id`)
    .split("\n").find((l) => /^[0-9a-f-]{36}$/.test(l))!;
  const admin = await clientAs("admin");
  const before = await admin.rpc("admin_ad_start" as never, { p_ad: ad } as never);
  expect(before.error).toBeNull();
  const [row] = before.data as unknown as { starts_at: string; told: string }[];
  expect(new Date(row.starts_at).getTime()).toBeGreaterThan(Date.now() + 2 * 86_400_000);
  expect(Math.abs(new Date(row.starts_at).getTime() - new Date(row.told).getTime())).toBeLessThan(86_400_000);
  const done = await admin.rpc("approve_ad_campaign", { p_ad_id: ad });
  expect(done.error).toBeNull();
  expect(done.data).toBe("scheduled");
  expect(sql(`select round(extract(epoch from ends_at - starts_at) / 86400) from public.advertisements where id = '${ad}'`)).toBe("7");

  const places = await admin.rpc("admin_ad_places" as never);
  expect(places.error).toBeNull();
  const denimRow = (places.data as unknown as { place: string; grp: string; running: number }[]).find((p) => p.place === "followingPopular" && p.grp === "fabrics");
  expect(denimRow?.running ?? 0).toBeGreaterThan(0);
  // Not for sellers.
  const asSeller = createClient(s.API, s.ANON, { auth: { persistSession: false }, global: { headers: { authorization: `Bearer ${shop.session.access_token}` } } });
  expect((await asSeller.rpc("admin_ad_places")).error?.code).toBe("42501");
  expect((await asSeller.rpc("admin_ad_start", { p_ad: ad })).error?.code).toBe("42501");
});

test("Cosora-Admin: Places shows the turns, and a late start asks before approving", async ({ browser }) => {
  test.skip(new URL(ADMIN_URL).port === new URL(BUYER_URL).port, "LOCAL_ADMIN_URL isn't Cosora-Admin");
  test.setTimeout(120_000);
  // Packaging is filled for 20 days, and this seller was told nothing before paying.
  for (let i = 0; i < 40; i++) campaign(listing.packaging, "openListing", `Adsv packed ${i}`, 20);
  sql(`set session_replication_role = replica;
    insert into public.advertisements (vendor_id, product_id, title, placement, status, starts_at, ends_at, created_at)
    values ('${shop.id}', '${listing.packaging}', 'Adsv late one', 'openListing', 'pending_review', now(), now() + interval '7 days', now() - interval '400 days')`);
  refresh();
  const ctx = await signedInContext(browser, "admin", { width: 1280, height: 900 });
  const page = await ctx.newPage();
  await page.goto(`${ADMIN_URL}/ads?view=places`);
  const panel = page.getByRole("heading", { name: "Following · Most popular" }).locator("xpath=ancestor::div[contains(@class,'rounded-xl')][1]");
  await expect(panel).toBeVisible({ timeout: 30_000 });
  await expect(panel.getByRole("row", { name: /Packaging .*full/ })).toBeVisible();
  await expect(panel.getByText(/share 8 cards/)).toContainText("At most 40 run in one group of categories.");
  await page.screenshot({ path: "../../.claude/tmp/ads-all-types/admin-places.png", fullPage: true });

  await page.goto(`${ADMIN_URL}/ads?view=review`);
  const card = page.getByRole("heading", { name: "Adsv late one" }).locator("xpath=ancestor::div[contains(@class,'rounded-xl')][1]");
  await card.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText("This place is full for now")).toBeVisible();
  await expect(page.getByText(/the seller wasn't told it would have to wait/)).toBeVisible();
  await page.screenshot({ path: "../../.claude/tmp/ads-all-types/admin-late.png" });
  await page.getByRole("button", { name: "Not yet" }).click();
  expect(sql("select status from public.advertisements where title = 'Adsv late one'")).toBe("pending_review");
  await card.getByRole("button", { name: "Approve" }).click();
  await page.getByRole("button", { name: /Approve, starting/ }).click();
  await expect.poll(() => sql("select status from public.advertisements where title = 'Adsv late one'")).toBe("scheduled");
  await ctx.close();
});
