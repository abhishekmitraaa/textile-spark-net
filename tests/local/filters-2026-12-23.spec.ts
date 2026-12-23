/**
 * Filters on the buyer and seller side (documentation/filters-plan-2026-12-23.md), on the local stack.
 *   * A search that names a kind ("shirts") shows that kind, as a pick the buyer can take off; its filters are the
 *     shirts' own, in the phone's two-pane sheet (the filter names on the left) and the laptop's column of sections.
 *   * A seller's store has a Type row (the kinds it sells) and a Filters sheet over its listings, Kids included.
 *   * The Business Profile has the same, in the seller's blue.
 *   * Recently viewed's FILTER is the same panel (it held one switch, "Verified vendors only").
 * The listings and accounts each run makes are removed after it.
 */
import { expect, test, type Page } from "@playwright/test";
import { BUYER_URL, contextWithSession, freshAccount, sql, watchErrors } from "./stack";

const made: string[] = [];
test.afterEach(() => {
  while (made.length) {
    const id = made.pop() as string;
    sql(`delete from public.recently_viewed where buyer_id = '${id}';
         delete from public.products where vendor_id = '${id}';
         delete from admin.registration_exempt where vendor_id = '${id}';`);
  }
});

const productCount = async (page: Page) => Number((await page.getByRole("button", { name: /^Products \d+/ }).textContent())?.match(/\d+/)?.[0]);
const tabs = (page: Page) => page.getByRole("dialog", { name: "Filters" }).getByRole("tab");

test("phone: a search for shirts shows the shirts, with the shirts' filters in the two-pane sheet", async ({ browser }) => {
  test.setTimeout(120_000);
  const buyer = await freshAccount("flt-buyer");
  made.push(buyer.id);
  const ctx = await contextWithSession(browser, buyer.session, { width: 390, height: 844 });
  const page = await ctx.newPage();
  const errors = watchErrors(page);
  await page.goto(`${BUYER_URL}/search/results?q=shirts`);

  // Narrowed to the kind the search names, shown as a pick with its ✕.
  const chip = page.getByRole("button", { name: "Remove Shirt", exact: true });
  await expect(chip).toBeVisible({ timeout: 20_000 });
  const narrowed = await productCount(page);
  expect(narrowed).toBeGreaterThan(0);

  await page.getByRole("button", { name: /FILTER/ }).click();
  const names = await tabs(page).allTextContents();
  // A shirt's filters; nothing a shirt isn't asked.
  for (const want of ["Category", "Gender", "Fabric", "Sleeve", "Collar", "Size", "Colour"]) {
    expect(names.some((n) => n.startsWith(want)), `${want} in ${names.join(", ")}`).toBe(true);
  }
  for (const not of ["Waist Size", "Wash Type", "Dye Class"]) expect(names.some((n) => n.startsWith(not))).toBe(false);

  // Sizes in size order: kids' years before letters, 2-3Y before 10-11Y.
  await tabs(page).filter({ hasText: /^Size/ }).click();
  const sizes = await page.getByRole("tabpanel").getByRole("checkbox").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  if (sizes.includes("10-11Y") && sizes.includes("2-3Y")) expect(sizes.indexOf("2-3Y")).toBeLessThan(sizes.indexOf("10-11Y"));
  if (sizes.includes("S") && sizes.includes("XL")) expect(sizes.indexOf("S")).toBeLessThan(sizes.indexOf("XL"));

  // A pick narrows the list, and "Show N results" says how many.
  await tabs(page).filter({ hasText: /^Sleeve/ }).click();
  await page.getByRole("tabpanel").getByRole("checkbox", { name: "Full Sleeve" }).click();
  const show = page.getByRole("dialog", { name: "Filters" }).getByRole("button", { name: /^Show \d+ results?$/ });
  const shown = Number((await show.textContent())?.match(/\d+/)?.[0]);
  expect(shown).toBeLessThanOrEqual(narrowed);
  await show.click();
  await expect(page.getByRole("dialog", { name: "Filters" })).toHaveCount(0);
  await expect.poll(() => productCount(page)).toBe(shown);
  await expect(page.getByRole("button", { name: "Remove Full Sleeve" })).toBeVisible();

  // Taking a pick off widens the list again; Clear all takes everything off, the kind the search named too.
  await page.getByRole("button", { name: "Remove Full Sleeve" }).click();
  await expect.poll(() => productCount(page)).toBe(narrowed);
  const inUse = page.getByLabel("Filters in use");
  if (await inUse.getByRole("button", { name: "Clear all" }).count()) await inUse.getByRole("button", { name: "Clear all" }).click();
  else await chip.click();
  await expect.poll(() => productCount(page)).toBeGreaterThan(narrowed);
  await expect(page.getByRole("button", { name: "Remove Shirt", exact: true })).toHaveCount(0);
  expect(errors).toEqual([]);
  await ctx.close();
});

test("laptop: the filters are sections beside the results, and a kind named either way round is found", async ({ browser }) => {
  test.setTimeout(120_000);
  const buyer = await freshAccount("flt-laptop");
  made.push(buyer.id);
  const ctx = await contextWithSession(browser, buyer.session, { width: 1280, height: 900 });
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/search/results?q=shirts`);
  const side = page.getByRole("complementary", { name: "Filters" });
  await expect(side.getByRole("button", { name: /^Category/ })).toHaveAttribute("aria-expanded", "true", { timeout: 20_000 });
  await expect(side.getByRole("checkbox", { name: "Shirt", exact: true })).toHaveAttribute("aria-checked", "true");
  // A closed section opens with a click.
  const sleeve = side.getByRole("button", { name: "Sleeve", exact: true });
  if ((await sleeve.getAttribute("aria-expanded")) === "false") await sleeve.click();
  await expect(side.getByRole("checkbox", { name: "Full Sleeve" })).toBeVisible();

  // "denim fabric" names the Denim kind (its name is in what was typed), not the jeans near it.
  await page.goto(`${BUYER_URL}/search/results?q=${encodeURIComponent("denim fabric")}`);
  await expect(page.getByRole("button", { name: "Remove Denim", exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(side.getByRole("button", { name: /^Waist Size/ })).toHaveCount(0);
  await ctx.close();
});

test("store page: a Type row of what the seller sells, and Filters over its listings", async ({ browser }) => {
  test.setTimeout(120_000);
  const store = sql(`select v.id from public.vendor_profiles v join public.products p on p.vendor_id = v.id
                     where p.status = 'live' group by v.id having count(distinct p.category_id) >= 3
                       and count(*) filter (where p.gender = 'Kids') > 0 order by v.id limit 1`);
  test.skip(!store, "needs a local store selling three kinds, one for kids");
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/vendor/${store}`);
  const typeRow = page.getByRole("group", { name: "Type" });
  await expect(typeRow).toBeVisible({ timeout: 20_000 });
  await expect(typeRow.getByRole("button", { name: /^All/ })).toHaveAttribute("aria-pressed", "true");
  const total = Number((await page.locator("#store-items").getByText(/^Products \d+/).textContent())?.match(/\d+/)?.[0]);

  // One tap shows one kind.
  const firstKind = typeRow.getByRole("button").nth(1);
  const kindCount = Number((await firstKind.textContent())?.match(/(\d+)\s*$/)?.[1]);
  await firstKind.click();
  await expect(page.locator("#store-items").getByText(/^Products \d+/)).toHaveText(`Products ${kindCount}`);
  await typeRow.getByRole("button", { name: /^All/ }).click();
  await expect(page.locator("#store-items").getByText(/^Products \d+/)).toHaveText(`Products ${total}`);

  // Filters: Gender has Kids; a pick is kept in the address and over a reload.
  await page.getByRole("button", { name: /^Filters/ }).click();
  await tabs(page).filter({ hasText: /^Gender/ }).click();
  await page.getByRole("tabpanel").getByRole("checkbox", { name: "Kids", exact: true }).click();
  await page.getByRole("dialog", { name: "Filters" }).getByRole("button", { name: /^Show \d+ results?$/ }).click();
  await expect(page.getByRole("button", { name: "Remove Kids" })).toBeVisible();
  await expect.poll(() => decodeURIComponent(page.url())).toContain('"gender":["Kids"]');
  await page.reload();
  await expect(page.getByRole("button", { name: "Remove Kids" })).toBeVisible({ timeout: 20_000 });
  await ctx.close();
});

test("Business Profile: the seller's own listings get the same Type row and Filters", async ({ browser }) => {
  test.setTimeout(120_000);
  const seller = await freshAccount("flt-seller", { seller: true });
  made.push(seller.id);
  sql(`insert into admin.registration_exempt (vendor_id, reason) values ('${seller.id}', 'local spec') on conflict do nothing;
       insert into public.products (vendor_id, name, status, price_value, moq, unit, category_id, gender, sizes, colour)
       select '${seller.id}', v.name, 'live', v.price, '100', 'pieces', c.id, v.gender, v.sizes, 'White'
       from (values ('FLT oxford shirt', 'Men''s Shirts', 420, 'Men', array['S','M']),
                    ('FLT linen top', 'Women''s Tops', 380, 'Women', array['M','L']),
                    ('FLT kids tee', 'Kids Wear', 150, 'Kids', array['2-3Y','4-5Y'])) as v(name, cat, price, gender, sizes)
       join public.categories c on c.name = v.cat;`);
  const ctx = await contextWithSession(browser, seller.session, { width: 390, height: 844 });
  const page = await ctx.newPage();
  const errors = watchErrors(page);
  await page.goto(`${BUYER_URL}/business-profile`);
  const typeRow = page.getByRole("group", { name: "Type" });
  await expect(typeRow).toBeVisible({ timeout: 20_000 });
  await expect(typeRow.getByRole("button")).toHaveCount(4);
  await typeRow.getByRole("button", { name: /^Kids Wear/ }).click();
  await expect(page.getByText(/^1 of \d+ products$/)).toBeVisible();
  await page.getByRole("button", { name: /^Filters/ }).click();
  const sheet = page.getByRole("dialog", { name: "Filters" });
  // The seller's blue, not the buyer's coral.
  const blue = await sheet.getByRole("button", { name: /^Show/ }).evaluate((b) => getComputedStyle(b).backgroundColor);
  expect(blue).toBe("rgb(37, 111, 239)");
  expect(errors).toEqual([]);
  await ctx.close();
});

test("Recently viewed: FILTER is the full panel, and a kind can be picked", async ({ browser }) => {
  test.setTimeout(120_000);
  const buyer = await freshAccount("flt-recent");
  made.push(buyer.id);
  sql(`insert into public.recently_viewed (buyer_id, product_id, viewed_at)
       select '${buyer.id}', p.id, now() - (row_number() over ()) * interval '1 minute'
       from (select distinct on (p.category_id) p.id from public.products p join public.categories c on c.id = p.category_id
             where p.status = 'live' and c.name in ('Shirt', 'Jeans', 'Dress') order by p.category_id, p.created_at) p;`);
  const ctx = await contextWithSession(browser, buyer.session, { width: 390, height: 844 });
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/recently-viewed`);
  await expect(page.getByText("3 products")).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: /^FILTER/ }).click();
  const names = await tabs(page).allTextContents();
  expect(names.some((n) => n.startsWith("Category"))).toBe(true);
  await tabs(page).filter({ hasText: /^Category/ }).click();
  await page.getByRole("tabpanel").getByRole("checkbox", { name: "Jeans", exact: true }).click();
  await page.getByRole("dialog", { name: "Filters" }).getByRole("button", { name: /^Show 1 result$/ }).click();
  await expect(page.getByRole("button", { name: "Remove Jeans" })).toBeVisible();
  await ctx.close();
});
