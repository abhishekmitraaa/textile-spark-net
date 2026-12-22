/**
 * The buyer feeds come a page at a time from feed_products (2026-10-14). They used to download
 * every live listing and page in the browser. One seller with 30 listings (more than a page of
 * 24) and one with three deals (20%, 40%, 60% off). Signed-out visitors unless noted. Local only.
 */
import { expect, test, type Page, type Request } from "@playwright/test";
import { BUYER_URL, contextWithSession, freshAccount, sql } from "./stack";

const tag = Date.now().toString(36);
const made: string[] = [];
let bigSeller = "";
let dealSeller = "";
let category = { id: "", name: "" };

test.beforeAll(async () => {
  const big = await freshAccount(`fdbig${tag}`, { seller: true });
  const deals = await freshAccount(`fddeal${tag}`, { seller: true });
  bigSeller = big.id; dealSeller = deals.id;
  made.push(big.id, deals.id);
  const [id, name] = sql(`select id || '|' || name from public.categories where parent_id is not null order by name limit 1`).split("|");
  category = { id, name };
  // 30 listings, newest last-numbered first; every one with a picture, all in one category.
  sql(`with p as (
         insert into public.products (vendor_id, name, status, price_value, category_id, gender, created_at)
         select '${big.id}', 'FD ${tag} ' || lpad(g::text, 2, '0'), 'live', 100 + g, '${id}', 'Women', now() - ((40 - g) || ' minutes')::interval
           from generate_series(1, 30) g returning id)
       insert into public.product_images (product_id, url, position) select id, '${BUYER_URL}/icon-192.png', 0 from p;
       with p as (
         insert into public.products (vendor_id, name, status, price_value, compare_at_price, created_at)
         values ('${deals.id}', 'FD ${tag} deal20', 'live', 80, 100, now()),
                ('${deals.id}', 'FD ${tag} deal40', 'live', 60, 100, now()),
                ('${deals.id}', 'FD ${tag} deal60', 'live', 40, 100, now()) returning id)
       insert into public.product_images (product_id, url, position) select id, '${BUYER_URL}/icon-192.png', 0 from p;`);
});

test.afterAll(() => {
  for (const id of made) {
    sql(`delete from public.follows where follower_id = '${id}' or vendor_id = '${id}';
         delete from public.product_images where product_id in (select id from public.products where vendor_id = '${id}');
         delete from public.products where vendor_id = '${id}';`);
  }
});

/** Names of our listings on the page, in page order. */
const ours = (page: Page) =>
  page.locator(`img[alt^="FD ${tag} "]`).evaluateAll((els) => els.map((e) => e.getAttribute("alt") ?? ""));

/** Requests that downloaded the whole live catalogue the old way. */
function watchWholeCatalogue(page: Page): string[] {
  const hits: string[] = [];
  page.on("request", (r: Request) => {
    const u = r.url();
    if (u.includes("/rest/v1/products?") && u.includes("status=eq.live") && !u.includes("limit=") && !u.includes("id=in.")) hits.push(u);
  });
  return hits;
}

async function scrollToEnd(page: Page, until: () => Promise<boolean>) {
  for (let i = 0; i < 15 && !(await until()); i++) {
    await page.mouse.wheel(0, 4000);
    await page.waitForTimeout(400);
  }
}

test("New Arrivals and Trends load page by page, every listing once", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const whole = watchWholeCatalogue(page);
  const feedCalls: string[] = [];
  page.on("request", (r) => { if (r.url().includes("/rpc/feed_products")) feedCalls.push(r.postData() ?? ""); });

  await page.goto(`${BUYER_URL}/home/new-arrivals`);
  await expect(page.locator(`img[alt^="FD ${tag} "]`).first()).toBeVisible({ timeout: 30_000 });
  await scrollToEnd(page, async () => (await ours(page)).filter((n) => /FD \S+ \d\d$/.test(n)).length >= 30);
  const names = (await ours(page)).filter((n) => /FD \S+ \d\d$/.test(n));
  expect(new Set(names).size).toBe(30);                       // all 30, none twice
  // Newest first (no plan). A rail above the grid can show the newest ones again, so each counts where it appears first.
  expect([...new Set(names)].slice(0, 3)).toEqual([`FD ${tag} 30`, `FD ${tag} 29`, `FD ${tag} 28`]);
  // A second page was asked for: 24 on, overlapping the first by 4 since review L-04 (PAGE_OVERLAP), so from 20.
  expect(feedCalls.filter((b) => b.includes('"p_offset":20')).length).toBeGreaterThan(0);
  // The local copy holds other live listings too: keep scrolling until the feed says it has ended.
  const ended = page.getByText(/You've seen everything new|That's the newest \d+/);
  await scrollToEnd(page, async () => ended.isVisible());
  await expect(ended).toBeVisible();

  await page.goto(`${BUYER_URL}/home/trends`);
  await expect(page.locator(`img[alt^="FD ${tag} "]`).first()).toBeVisible({ timeout: 30_000 });
  expect(whole).toEqual([]);
  await ctx.close();
});

test("Sale: tiers and order come from the database, and there are no invented deals", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const whole = watchWholeCatalogue(page);
  await page.goto(`${BUYER_URL}/home/sale`);
  // The deals grid (the flash deals above it are a row, not a grid).
  const grid = page.locator("div.grid").filter({ has: page.locator(`img[alt^="FD ${tag} deal"]`) }).last();
  await expect(grid.locator(`img[alt="FD ${tag} deal60"]`).first()).toBeVisible({ timeout: 30_000 });
  const deals = async () => (await grid.locator(`img[alt^="FD ${tag} deal"]`).evaluateAll((els) => els.map((e) => e.getAttribute("alt"))))
    .filter((v, i, a) => a.indexOf(v) === i);
  expect(await deals()).toEqual([`FD ${tag} deal60`, `FD ${tag} deal40`, `FD ${tag} deal20`]);
  await page.getByRole("button", { name: "25–50% off" }).click();
  const tierGrid = page.locator("div.grid").filter({ has: page.locator(`img[alt="FD ${tag} deal40"]`) }).last();
  await expect.poll(async () => (await tierGrid.locator(`img[alt^="FD ${tag} deal"]`).evaluateAll((els) => els.map((e) => e.getAttribute("alt"))))
    .filter((v, i, a) => a.indexOf(v) === i)).toEqual([`FD ${tag} deal40`]);
  await expect(page.getByText("Ribbed Tank Top")).toHaveCount(0); // the invented deals
  // No invented urgency: no countdowns, no "Limited time"; the rail is "Top deals".
  await expect(page.getByText("Sale ends in")).toHaveCount(0);
  await expect(page.getByText("Limited time")).toHaveCount(0);
  await expect(page.getByText("Flash Deals")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Top deals" })).toBeVisible();
  expect(whole).toEqual([]);
  await ctx.close();
});

test("Following: the followed seller's listings page by page, then Most Popular", async ({ browser }) => {
  const buyer = await freshAccount(`fdbuyer${tag}`);
  made.push(buyer.id);
  sql(`insert into public.follows (follower_id, vendor_id) values ('${buyer.id}', '${bigSeller}');`);
  const ctx = await contextWithSession(browser, buyer.session, { width: 1280, height: 900 });
  const page = await ctx.newPage();
  const whole = watchWholeCatalogue(page);
  await page.goto(`${BUYER_URL}/home/followings`);
  const newIn = page.locator("section").filter({ has: page.getByRole("heading", { name: "Following New-In", exact: true }) });
  await expect(newIn.locator(`img[alt^="FD ${tag} "]`).first()).toBeVisible({ timeout: 30_000 });
  const inNewIn = async () => new Set(await newIn.locator(`img[alt^="FD ${tag} "]`).evaluateAll((els) => els.map((e) => e.getAttribute("alt")))).size;
  await scrollToEnd(page, async () => (await inNewIn()) >= 30);
  expect(await inNewIn()).toBe(30);
  // Only the followed seller in New-In; the deal seller is not followed.
  expect(await newIn.locator(`img[alt^="FD ${tag} deal"]`).count()).toBe(0);
  await scrollToEnd(page, async () => (await page.getByRole("heading", { name: "Most Popular", exact: true }).count()) > 0);
  await expect(page.getByRole("heading", { name: "Most Popular", exact: true })).toBeVisible();
  // Top performing: four of the followed seller's.
  const top = page.locator("section").filter({ has: page.getByRole("heading", { name: "Following Top Performing" }) });
  expect(await top.locator(`img[alt^="FD ${tag} "]`).count()).toBe(4);
  expect(whole).toEqual([]);
  await ctx.close();
});

test("Search: category counts from the database, and a chip narrows the feed", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const whole = watchWholeCatalogue(page);
  await page.goto(`${BUYER_URL}/search`);
  const chip = page.getByRole("button", { name: new RegExp(`^${category.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\d+$`) });
  await expect(chip).toBeVisible({ timeout: 30_000 });
  const count = Number((await chip.textContent())!.replace(category.name, "").trim());
  expect(count).toBe(Number(sql(`select count(*) from public.products where status = 'live' and category_id = '${category.id}'`)));
  await chip.click();
  await expect(page.locator(`img[alt^="FD ${tag} "]`).first()).toBeVisible();
  expect(await page.locator(`img[alt^="FD ${tag} deal"]`).count()).toBe(0); // deals have no category
  expect(whole).toEqual([]);
  await ctx.close();
});

test("For You (signed out, interest picker done): the feed pages and says 'at least' while more remain", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(() => localStorage.setItem("cosora.buyerPrefs.v1", JSON.stringify({ categories: [], locations: [], hasCompleted: true })));
  const page = await ctx.newPage();
  const whole = watchWholeCatalogue(page);
  await page.goto(`${BUYER_URL}/home/for-you`);
  await expect(page.getByText(/\d+\+? products for you/)).toBeVisible({ timeout: 30_000 });
  const live = Number(sql(`select count(*) from public.products where status = 'live'`));
  if (live > 24) await expect(page.getByText("24+ products for you")).toBeVisible();
  await scrollToEnd(page, async () => (await page.getByText("You're all caught up").count()) > 0);
  await expect(page.getByText(`${live} products for you`)).toBeVisible();
  expect(whole).toEqual([]);
  await ctx.close();
});

test("Search Results with nothing typed: 96 at a time, never the whole catalogue", async ({ browser }) => {
  test.setTimeout(150_000);
  const many = await freshAccount(`fdmany${tag}`, { seller: true });
  made.push(many.id);
  sql(`with p as (
         insert into public.products (vendor_id, name, status, price_value, created_at)
         select '${many.id}', 'FB ${tag} ' || lpad(g::text, 3, '0'), 'live', 50 + g, now() - (g || ' seconds')::interval
           from generate_series(1, 100) g returning id)
       insert into public.product_images (product_id, url, position) select id, '${BUYER_URL}/icon-192.png', 0 from p;`);
  const live = Number(sql(`select count(*) from public.products where status = 'live'`));
  expect(live).toBeGreaterThan(96);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const whole = watchWholeCatalogue(page);
  await page.goto(`${BUYER_URL}/search/results`);
  await expect(page.getByText("96+ results")).toBeVisible({ timeout: 30_000 });
  await scrollToEnd(page, async () => (await page.getByText(`${live} results`).count()) > 0);
  await expect(page.getByText(`${live} results`)).toBeVisible();
  const shown = await page.locator(`img[alt^="FB ${tag} "]`).evaluateAll((els) => els.map((e) => e.getAttribute("alt")));
  expect(new Set(shown).size).toBe(100);
  expect(whole).toEqual([]);
  await ctx.close();
});

test("Services: the search, place, pill and A to Z act on the real listings, and stay in the address", async ({ browser }) => {
  const place = `Placeham${tag}`;
  const cat = sql(`select id from public.categories where name = 'Logistics & Supply Chain' order by parent_id nulls first limit 1`);
  expect(cat).not.toBe("");
  sql(`with p as (
         insert into public.products (vendor_id, name, status, price_value, category_id, location, created_at)
         values ('${bigSeller}', 'FD ${tag} svc zebra packing', 'live', 50, '${cat}', '${place}, Gujarat', now()),
                ('${bigSeller}', 'FD ${tag} svc air freight', 'live', 60, '${cat}', '${place.toLowerCase()}', now() - interval '1 hour'),
                ('${bigSeller}', 'FD ${tag} svc elsewhere', 'live', 70, '${cat}', 'Otherham', now()) returning id)
       insert into public.product_images (product_id, url, position) select id, '${BUYER_URL}/icon-192.png', 0 from p;`);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const svc = () => ours(page).then((all) => all.filter((n) => n.includes(" svc ")).map((n) => n.split(" svc ")[1]));

  await page.goto(`${BUYER_URL}/services`);
  await page.getByRole("button", { name: "Location" }).click();
  await page.getByRole("menuitem", { name: new RegExp(place, "i") }).click();
  await expect.poll(svc, { timeout: 30_000 }).toEqual(["zebra packing", "air freight"]); // newest first, any capitals
  expect(new URL(page.url()).searchParams.get("place")?.toLowerCase()).toBe(place.toLowerCase());

  await page.getByRole("button", { name: "Filters" }).click();
  await page.getByRole("menuitem", { name: "Name A–Z" }).click();
  await expect.poll(svc).toEqual(["air freight", "zebra packing"]);

  await page.getByPlaceholder("Search services...").fill("zebra");
  await expect.poll(svc).toEqual(["zebra packing"]);
  await expect.poll(() => new URL(page.url()).searchParams.get("q")).toBe("zebra");
  await page.reload();
  await expect.poll(svc, { timeout: 30_000 }).toEqual(["zebra packing"]);

  await page.getByPlaceholder("Search services...").fill("no such thing");
  await expect(page.getByText("No listings match your search and filters.")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByText("No listings match your search and filters.")).toHaveCount(0);
  await expect.poll(() => new URL(page.url()).search).toBe("?sort=name"); // an order isn't a filter: it stays
  await ctx.close();
});
