// Mitra, 2026-12-20: registration's skippable steps say so at the top; a product needs only a photo and a name, on the
// registration form and on Upload, with the rest in closed sections that Edit asks again; Continue stays on screen after
// a category is picked. Local stack only.

import { readFileSync } from "node:fs";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { BUYER_URL, contextWithSession, formSection, freshAccount, openSections, pickMulti, sql } from "./stack";
import { drawSignature } from "./registrationForm";

const PHOTO = { name: "photo.jpg", mimeType: "image/jpeg", buffer: readFileSync("src/assets/categories/tiles/raw-materials/chemicals.jpg") };
const PHONE = { width: 360, height: 740 };
const SHOTS = "test-results";
const made: string[] = [];
test.afterAll(() => {
  for (const id of made) {
    sql(`delete from public.product_images where product_id in (select id from public.products where vendor_id = '${id}');
         delete from public.products where vendor_id = '${id}';`);
  }
});

async function open(browser: Browser, path: string, seller: boolean, size = PHONE) {
  const who = await freshAccount(`ru${Date.now().toString(36)}`, seller ? { seller: true } : undefined);
  made.push(who.id);
  // Publishing needs the signed agreement.
  if (seller) sql(`insert into public.vendor_contracts (vendor_id, signed_name, agreement_version) values ('${who.id}', 'Ru Owner', 'v1')`);
  const ctx = await contextWithSession(browser, who.session, size, size.width < 500);
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}${path}`);
  return { who, ctx, page };
}
const fully = async (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true }).evaluate((el) => {
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return r.top >= 0 && r.bottom <= innerHeight && el.contains(top);
  });
const productOf = (id: string) => JSON.parse(sql(`select (to_jsonb(p) - 'embedding' - 'fts')::text from public.products p where vendor_id = '${id}'`));

test("registration: each skippable step says so on arrival, and a photo and a name register a product", async ({ browser }) => {
  test.setTimeout(180_000);
  const { who, page, ctx } = await open(browser, "/onboarding", false);
  await page.getByRole("button", { name: "Start registration", exact: true }).click();
  await page.getByPlaceholder("Business name").fill("Evident Mills");
  await page.locator("#mobile").fill("9123456780");
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByPlaceholder("Area / Sector / Locality*").fill("Udhna");
  await page.getByPlaceholder("City").fill("Surat");
  await page.locator("#onboarding-state").selectOption({ label: "Gujarat" });
  await page.getByPlaceholder("6-digit pincode").fill("394210");
  await page.getByRole("button", { name: "Save business address" }).click();
  await page.getByPlaceholder("Full name").fill("Evident Owner");
  await page.getByPlaceholder("name@company.com").fill("owner@evident.example");
  await page.getByRole("button", { name: "Save", exact: true }).click();

  const skip = page.getByTestId("skip-step").getByRole("button", { name: "Skip this step" });
  // Categories: the business type is needed first, and the card says it.
  await expect(page.getByTestId("skip-step")).toContainText("Choose your business type above first");
  await expect(skip).toBeDisabled();
  await page.getByRole("group", { name: /Business type/ }).getByRole("button", { name: "Manufacturer", exact: true }).click();
  await page.getByTestId("skip-step").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/ru-1-categories.png`, fullPage: true });
  await skip.click();

  // Photos and documents: on screen without scrolling.
  for (const [title, shot] of [["No photos ready?", "ru-2-photos"], ["Documents not with you?", "ru-3-documents"]] as const) {
    await expect(page.getByTestId("skip-step")).toContainText(title);
    await page.waitForTimeout(400); // the step's slide-in
    expect(await page.evaluate(() => scrollY), "the step opens at its top").toBe(0);
    expect(await fully(page, "Skip this step"), `${title} is on screen`).toBe(true);
    await page.screenshot({ path: `${SHOTS}/${shot}.png` });
    await skip.click();
  }
  await page.getByRole("button", { name: "Skip for now", exact: true }).click();

  // The first product: a photo and a name; everything else is closed.
  await expect(page.getByTestId("skip-step")).toContainText("Not ready to add a product?");
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/ru-4-product.png`, fullPage: true });
  await expect(page.locator("#product-price")).toHaveCount(0);
  await expect(page.locator("#listing-category")).toHaveCount(0);
  const next = page.getByRole("button", { name: "Next", exact: true });
  await expect(next).toBeDisabled();
  await page.getByLabel("Product images").setInputFiles([PHOTO]);
  await expect(page.getByText("Add the product's name.")).toBeVisible();
  await page.locator("#product-name").fill("Evident cotton bag");
  await expect(next).toBeEnabled();
  // What is typed is still checked.
  await page.getByRole("button", { name: /^Price and minimum order/ }).click();
  await page.locator("#product-price").fill("0");
  await expect(page.getByText("Enter a price above zero, or leave it blank.")).toBeVisible();
  await expect(next).toBeDisabled();
  await page.locator("#product-price").fill("");
  await page.getByRole("button", { name: /^Category and details/ }).click();
  await page.screenshot({ path: `${SHOTS}/ru-5-product-open.png`, fullPage: true });
  await next.click();

  await page.getByRole("button", { name: "Open the contract", exact: true }).click({ timeout: 10_000 });
  await page.locator("#contract-name").fill("Evident Owner");
  await drawSignature(page);
  await page.locator("#supplier-agreement").click();
  await page.getByRole("button", { name: "Submit", exact: true }).click();
  await expect(page.getByText("Your first listing goes live after review (24–48 hours)")).toBeVisible({ timeout: 60_000 });
  const row = productOf(who.id);
  expect([row.name, row.status, row.price_value, row.category_id, row.unit]).toEqual(["Evident cotton bag", "under_review", null, null, "piece"]);
  await ctx.close();
});

test("Upload: Continue comes on screen with the pick, and only a photo and a name are needed", async ({ browser }) => {
  test.setTimeout(180_000);
  const { who, page, ctx } = await open(browser, "/upload", true);
  const cont = page.getByRole("button", { name: "Continue", exact: true });
  await expect(cont).toBeDisabled({ timeout: 30_000 });
  await page.getByText("Labels & Tags", { exact: true }).first().click();
  await expect(cont).toBeEnabled();
  expect(await fully(page, "Continue"), "Continue is on screen right after the pick").toBe(true);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/ru-6-upload-category.png` });
  await cont.click();
  await expect(page.getByText("(optional)").first()).toBeVisible();
  await page.waitForTimeout(400);
  expect(await fully(page, "Continue")).toBe(true);
  await page.screenshot({ path: `${SHOTS}/ru-7-upload-sub.png` });
  await cont.click(); // no sub-category

  await page.locator("#name").fill("Plain woven label");
  await expect(page.locator("#description")).toHaveCount(0);
  await expect(page.locator("#leadTime")).toHaveCount(0);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/ru-8-upload-details.png`, fullPage: true });
  await cont.click();
  await cont.click(); // past Images without a photo: a draft may
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByTestId("upload-step-problem")).toHaveText("Add at least one product photo to publish.");
  await page.locator('input[type="file"][accept="image/jpeg,image/png,image/webp"]').setInputFiles(PHOTO);
  await cont.click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/ru-9-upload-pricing.png`, fullPage: true });
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page).toHaveURL(/\/products$/, { timeout: 60_000 });
  const row = productOf(who.id);
  expect([row.status, row.price_value, row.country_of_origin, row.moq]).toEqual(["under_review", null, null, null]);
  expect(sql(`select name from public.categories where id = '${row.category_id}'`)).toBe("Labels & Tags");

  // Later, from Edit: the sub-category, its questions and a price; what was saved stays.
  await page.goto(`${BUYER_URL}/upload?id=${row.id}`);
  await expect(page.locator("#name")).toHaveValue("Plain woven label", { timeout: 30_000 });
  await page.getByRole("button", { name: /^Category/ }).click();
  await expect(page.locator("#listing-category")).toContainText("Labels & Tags");
  await page.locator("#listing-subcategory").click();
  await page.getByRole("option", { name: /Woven Labels/ }).click();
  await openSections(page);
  await page.locator("#originCountry").click();
  await page.getByRole("option", { name: "India", exact: true }).click();
  await page.locator("#moq").fill("500");
  await pickMulti(page, "productCertifications", [await firstOption(page, "productCertifications")]);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/ru-10-edit-open.png`, fullPage: true });
  await cont.click();
  await cont.click();
  await page.locator("#price").fill("4.5");
  await page.getByRole("button", { name: "Save Changes" }).click();
  await expect(page).toHaveURL(/\/products$/, { timeout: 60_000 });
  const after = productOf(who.id);
  expect([after.name, Number(after.price_value), after.country_of_origin, after.moq]).toEqual(["Plain woven label", 4.5, "India", "500"]);
  expect(sql(`select name from public.categories where id = '${after.category_id}'`)).toBe("Woven Labels");
  expect(after.attributes.productCertifications).toHaveLength(1);

  // Opened again and saved untouched: nothing is written.
  await page.goto(`${BUYER_URL}/upload?id=${row.id}`);
  await expect(page.locator("#name")).toHaveValue("Plain woven label", { timeout: 30_000 });
  await expect(formSection(page, /^Specifications/)).toContainText("added");
  await cont.click();
  await cont.click();
  await page.getByRole("button", { name: "Save Changes" }).click();
  await expect(page.getByText("No changes to save")).toBeVisible();
  expect(productOf(who.id)).toEqual(after);
  await ctx.close();
});

async function firstOption(page: Page, id: string): Promise<string> {
  await page.locator(`#${id}`).click();
  const first = (await page.getByRole("checkbox").filter({ hasText: /\S/ }).first().innerText()).trim();
  await page.keyboard.press("Escape");
  return first;
}

test("buyers read 'Price on request' for a listing without a price, never ₹0 or a dash", async ({ browser }) => {
  test.setTimeout(120_000);
  const who = await freshAccount(`rub${Date.now().toString(36)}`, { seller: true });
  made.push(who.id);
  const name = `Zorbulated satchel ${Date.now().toString(36)}`;
  const id = sql(`insert into public.products (vendor_id, name, status, unit) values ('${who.id}', '${name}', 'under_review', 'piece') returning id`).split("\n")[0];
  sql(`update public.products set status = 'live' where id = '${id}'`);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/search/results?q=${encodeURIComponent(name)}`);
  const card = page.locator("div").filter({ has: page.locator(`a[href="/product/${id}"]`) }).filter({ hasText: "Price on request" }).last();
  await expect(card).toBeVisible({ timeout: 30_000 });
  await expect(card).not.toContainText("₹0");
  await page.screenshot({ path: `${SHOTS}/ru-11-search.png` });
  await page.goto(`${BUYER_URL}/product/${id}`);
  await expect(page.getByText("Price on request").first()).toBeVisible({ timeout: 30_000 });
  await ctx.close();
});
