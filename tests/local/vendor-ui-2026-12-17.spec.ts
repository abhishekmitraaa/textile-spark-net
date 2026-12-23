/**
 * Seller-side fixes from Mitra's phone screenshots (2026-12-17), on the local stack.
 *   * Save Changes on a live listing with nothing changed keeps it live; a real change still sends it to review.
 *   * "Buyer view" on Products shows the listing as buyers see it inside the seller side, counts no view, and its
 *     buyer buttons only say it's a preview.
 *   * The last buttons of Upload clear the phone's bottom bar at the end of the page.
 *   * The listing's location suggests places as it's typed (Photon, stubbed here), and a pick sets Country of Origin.
 *   * "See buyer requirements" (it was "Browse open RFQs") on My quotes opens Leads.
 *   * Registration: the business photos step can be skipped, and the agreement takes a hand-drawn signature only.
 */
import { expect, test } from "@playwright/test";
import { BUYER_URL, contextWithSession, freshAccount, sql, watchErrors, openSections } from "./stack";
import { register } from "./registrationForm";

const made: string[] = [];
test.afterEach(() => {
  while (made.length) {
    const id = made.pop() as string;
    sql(`delete from public.products where vendor_id = '${id}';`);
  }
});

const tag = Date.now().toString(36);

async function sellerWithLiveListing(prefix: string) {
  const who = await freshAccount(`${prefix}${tag}`, { seller: true });
  made.push(who.id);
  const cat = sql("select id from public.categories where parent_id is not null order by name limit 1");
  const name = `VUI ${prefix} ${tag}`;
  const id = sql(`insert into public.products (vendor_id, name, description, status, price_value, moq, category_id, country_of_origin)
                  values ('${who.id}', '${name}', 'Cotton poplin, 120 GSM', 'live', 450, '10', '${cat}', 'India') returning id;`).split("\n")[0];
  sql(`insert into public.product_images (product_id, url, position) values ('${id}', 'https://picsum.photos/seed/vui${tag}/400/500', 0);`);
  return { ...who, productId: id, name };
}

test("Save Changes with nothing changed or a new price keeps a live listing live; another change sends it to review", async ({ browser }) => {
  test.setTimeout(120_000);
  const seller = await sellerWithLiveListing("same");
  const ctx = await contextWithSession(browser, seller.session, { width: 1280, height: 1000 });
  const page = await ctx.newPage();
  const errors = watchErrors(page);

  await page.goto(`${BUYER_URL}/upload?id=${seller.productId}`);
  await expect(page.getByTestId("edit-rereview-note")).toContainText("If you change anything");
  await expect(page.locator("#productName, input[value='" + seller.name + "']").first()).toBeVisible();
  for (let i = 0; i < 2; i++) await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Save Changes" }).click();
  await expect(page.getByText("No changes to save")).toBeVisible();
  await expect(page).toHaveURL(/\/products$/);
  expect(sql(`select status from public.products where id = '${seller.productId}'`)).toBe("live");
  expect(sql(`select count(*) from admin.listing_edits where entity = 'product' and entity_id = '${seller.productId}'`)).toBe("0");

  // A new price alone keeps it live (Mitra, 2026-12-23).
  await page.goto(`${BUYER_URL}/upload?id=${seller.productId}`);
  await expect(page.getByTestId("edit-rereview-note")).toContainText("A new price goes live at once");
  for (let i = 0; i < 2; i++) await page.getByRole("button", { name: "Continue" }).click();
  await page.locator("#price").fill("99");
  await page.getByRole("button", { name: "Save Changes" }).click();
  await expect(page.getByText("Price updated")).toBeVisible();
  await expect.poll(() => sql(`select status || '|' || price_value::int from public.products where id = '${seller.productId}'`)).toBe("live|99");

  // Anything else still goes to review.
  await page.goto(`${BUYER_URL}/upload?id=${seller.productId}`);
  await expect(page.getByTestId("edit-rereview-note")).toBeVisible();
  await page.locator("#name").fill(`${seller.name} renamed`);
  for (let i = 0; i < 2; i++) await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Save Changes" }).click();
  await expect(page.getByText("Product updated")).toBeVisible();
  await expect.poll(() => sql(`select status from public.products where id = '${seller.productId}'`)).toBe("under_review");
  expect(errors).toEqual([]);
  await ctx.close();
});

test("Buyer view shows the listing as buyers see it, inside the seller side, without counting a view", async ({ browser }) => {
  test.setTimeout(120_000);
  const seller = await sellerWithLiveListing("bv");
  const ctx = await contextWithSession(browser, seller.session, { width: 390, height: 860 }, true);
  const page = await ctx.newPage();
  const errors = watchErrors(page);
  const viewsBefore = sql(`select views_count from public.products where id = '${seller.productId}'`);

  await page.goto(`${BUYER_URL}/products`);
  await page.getByRole("button", { name: "Buyer view" }).first().click();
  await expect(page).toHaveURL(new RegExp(`/products/${seller.productId}/preview$`));
  await expect(page.getByTestId("buyer-view-banner")).toContainText("This is how buyers see this listing");
  await expect(page.getByRole("heading", { name: seller.name })).toBeVisible();
  // Still the seller side: the seller's bottom bar, not the buyer's.
  await expect(page.getByRole("link", { name: "My Store" })).toBeVisible();
  // A buyer's button says it's a preview and goes nowhere.
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await expect(page.getByText("This is a preview")).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/products/${seller.productId}/preview$`));
  // The details tab still works.
  await page.getByRole("button", { name: "reviews", exact: true }).click();
  await page.waitForTimeout(800);
  expect(sql(`select views_count from public.products where id = '${seller.productId}'`)).toBe(viewsBefore);
  // Edit from the banner opens the listing's editor.
  await page.getByTestId("buyer-view-banner").getByRole("link", { name: "Edit" }).click();
  await expect(page).toHaveURL(new RegExp(`/upload\\?id=${seller.productId}`));
  expect(errors).toEqual([]);
  await ctx.close();
});

test("Buyer view is only for the listing's own seller: signed out, or another seller's listing, it says so", async ({ browser }) => {
  test.setTimeout(120_000);
  const owner = await sellerWithLiveListing("bvo");
  const other = await freshAccount(`bvx${tag}`, { seller: true });
  made.push(other.id);
  const url = `${BUYER_URL}/products/${owner.productId}/preview`;

  const out = await browser.newContext({ viewport: { width: 390, height: 860 } });
  const outPage = await out.newPage();
  await outPage.goto(url);
  await expect(outPage.getByTestId("buyer-view-state")).toContainText("You're signed out");
  await expect(outPage.getByTestId("buyer-view-banner")).toHaveCount(0);
  await expect(outPage.getByRole("heading", { name: owner.name })).toHaveCount(0);
  await out.close();

  const ctx = await contextWithSession(browser, other.session, { width: 390, height: 860 }, true);
  const page = await ctx.newPage();
  const errors = watchErrors(page);
  await page.goto(url);
  await expect(page.getByTestId("buyer-view-state")).toContainText("This isn't one of your listings");
  await expect(page.getByTestId("buyer-view-banner")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: owner.name })).toHaveCount(0);
  await page.getByRole("link", { name: "Go to Products" }).click();
  await expect(page).toHaveURL(/\/products$/);
  expect(errors).toEqual([]);
  await ctx.close();
});

test("Upload: the last buttons clear the phone's bottom bar; the location suggests places and sets the country", async ({ browser }) => {
  test.setTimeout(120_000);
  const seller = await freshAccount(`up${tag}`, { seller: true });
  made.push(seller.id);
  const ctx = await contextWithSession(browser, seller.session, { width: 360, height: 740 }, true);
  const page = await ctx.newPage();
  // Photon stubbed: the spec doesn't depend on a third party being up.
  await page.route("https://photon.komoot.io/api/**", (r) => r.fulfill({
    status: 200, contentType: "application/json",
    body: JSON.stringify({ features: [
      { properties: { name: "Manali", state: "Himachal Pradesh", country: "India", countrycode: "IN" } },
      { properties: { name: "Manalapan", state: "New Jersey", country: "United States", countrycode: "US" } },
    ] }),
  }));
  await page.goto(`${BUYER_URL}/upload`);
  const cont = page.getByRole("button", { name: "Continue" });
  await expect(cont).toBeVisible({ timeout: 20_000 });

  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(500);
  const gap = await page.evaluate(() => {
    const btn = [...document.querySelectorAll("button")].find((b) => b.textContent?.includes("Continue"))!;
    const nav = document.querySelector("nav.fixed")!;
    // The raised Upload button stands above the bar: everything of the bar, it included.
    const top = Math.min(...[nav, ...nav.querySelectorAll("*")].map((e) => e.getBoundingClientRect().top));
    return top - btn.getBoundingClientRect().bottom;
  });
  expect(gap).toBeGreaterThan(8);

  await page.getByText("Fashion Accessories (Unisex)", { exact: true }).click();
  await cont.click();
  await page.getByText("Belts", { exact: true }).first().click();
  await cont.click();
  await openSections(page);
  const location = page.locator("#location");
  await location.click();
  await location.pressSequentially("manal");
  const option = page.getByRole("option", { name: /Manali, Himachal Pradesh/ });
  await expect(option).toBeVisible();
  await option.click();
  await expect(location).toHaveValue("Manali, Himachal Pradesh");
  await expect(page.locator("#originCountry")).toContainText("India");
  await ctx.close();
});

// "Browse open RFQs" became "See buyer requirements", a link (plain words, 2026-12-23).
test("My quotes' See buyer requirements opens Leads", async ({ browser }) => {
  const seller = await freshAccount(`q${tag}`, { seller: true });
  const ctx = await contextWithSession(browser, seller.session, { width: 390, height: 860 }, true);
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/quotes`);
  await page.getByRole("link", { name: "See buyer requirements" }).first().click();
  await expect(page).toHaveURL(/\/leads$/);
  await ctx.close();
});

test("registration: the business photos can be skipped, and Submit waits for a hand-drawn signature", async ({ browser }) => {
  test.setTimeout(240_000);
  const who = await freshAccount(`rs${tag}`);
  const ctx = await contextWithSession(browser, who.session);
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/onboarding`);
  await register(page, { skipPhotos: true, skipDocuments: true, skipProduct: true, stopBeforeSubmit: true });
  await page.getByRole("button", { name: "Submit", exact: true }).click();
  await expect(page.getByText("Welcome to Cosora")).toBeVisible({ timeout: 30_000 });
  expect(sql(`select count(*) from public.vendor_premises_photos where vendor_id = '${who.id}'`)).toBe("0");
  expect(sql(`select count(*) from public.vendor_contracts where vendor_id = '${who.id}' and signature_url is not null`)).toBe("1");
  await ctx.close();
});

test("registration: Submit stays off until the seller signs", async ({ browser }) => {
  test.setTimeout(240_000);
  const who = await freshAccount(`ru${tag}`);
  const ctx = await contextWithSession(browser, who.session);
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/onboarding`);
  await register(page, { skipPhotos: true, skipDocuments: true, skipProduct: true, stopBeforeSubmit: true, noSignature: true });
  await expect(page.getByRole("button", { name: "Tap to sign" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Submit", exact: true })).toBeDisabled();
  await ctx.close();
});
