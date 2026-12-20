/**
 * Seller registration tweaks (Mitra, 2026-12-09; documentation/vendor-onboarding-tweaks-plan-2026-12-09.md), on the
 * local stack: several business types, categories and the first product skipped, one "Save business address" button,
 * pictures over 5 MB taken, the product step asking only its category's questions, more colours, and the phone's
 * position filling the address. Migration 20261209100000.
 */
import { expect, test } from "@playwright/test";
import { BUYER_URL, contextWithSession, freshAccount, sql, watchErrors, openSections } from "./stack";
import { PNG, register } from "./registrationForm";

test("several types, categories and the product skipped: registered with none of either", async ({ browser }) => {
  test.setTimeout(180_000);
  const who = await freshAccount("ot-skip");
  const ctx = await contextWithSession(browser, who.session);
  const page = await ctx.newPage();
  const errors = watchErrors(page);
  await page.goto(`${BUYER_URL}/onboarding`);
  await register(page, { skipDocuments: true, skipCategories: true, skipProduct: true, businessTypes: ["Job worker", "Manufacturer"] });
  await expect(page.getByText("Welcome to Cosora")).toBeVisible({ timeout: 30_000 });
  expect(sql(`select array_to_string(business_types, ',') || '|' || primary_type || '|' || business_type || '|' || cardinality(coalesce(category, '{}')) from public.vendor_profiles where id = '${who.id}';`))
    .toBe("job_worker,manufacturer|job_worker|Job worker, Manufacturer|0");
  expect(sql(`select count(*) from public.products where vendor_id = '${who.id}';`)).toBe("0");
  expect(errors).toEqual([]);
  await ctx.close();
});

test("the first product asks only its category's questions and keeps the answers", async ({ browser }) => {
  test.setTimeout(180_000);
  const who = await freshAccount("ot-machine");
  const ctx = await contextWithSession(browser, who.session);
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/onboarding`);
  await register(page, { skipDocuments: true });
  await expect(page.getByText("Welcome to Cosora")).toBeVisible({ timeout: 30_000 });
  const row = sql(`select c.name || '|' || coalesce(p.location, '') || '|' || coalesce(p.country_of_origin, '') || '|' || coalesce(p.attributes ->> 'type', '') || '|' || coalesce(p.attributes ->> 'leadTime', '') || '|' || coalesce(p.fabric, 'none')
                     from public.products p join public.categories c on c.id = p.category_id where p.vendor_id = '${who.id}';`);
  expect(row).toBe("Mannequins & Display|Surat|India|Full Body|1-7 days|none");
  await ctx.close();
});

test("a machine isn't asked fabric or GSM; a garment gets the colour palette; one address button; big photos taken", async ({ browser }) => {
  test.setTimeout(180_000);
  const who = await freshAccount("ot-ui");
  const ctx = await contextWithSession(browser, who.session);
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/onboarding`);
  await page.getByRole("button", { name: "Start registration", exact: true }).click();
  await page.getByPlaceholder("Business name").fill("Spec Mills");
  await page.locator("#mobile").fill("9123456780");
  // Step 2: every box starts ticked (Mitra, 2026-12-09), and each can be unticked.
  for (const box of await page.getByRole("checkbox").all()) await expect(box).toBeChecked();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  // Step 3: one button.
  await expect(page.getByRole("button", { name: "Add business address" })).toHaveCount(0);
  await page.getByPlaceholder("Area / Sector / Locality*").fill("Udhna");
  await page.getByPlaceholder("City").fill("Surat");
  await page.locator("#onboarding-state").selectOption({ label: "Gujarat" });
  await page.getByPlaceholder("6-digit pincode").fill("394210");
  await page.getByRole("button", { name: "Save business address" }).click();
  await page.getByPlaceholder("Full name").fill("Spec Owner");
  await page.getByPlaceholder("name@company.com").fill("owner@spec.example");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  // Step 5: no Next without categories; Skip needs a type first.
  const skip = page.getByRole("button", { name: "Skip categories for now", exact: true });
  await expect(skip).toBeDisabled();
  await page.getByRole("group", { name: /Business type/ }).getByRole("button", { name: "Retailer", exact: true }).click();
  await skip.click();
  // Step 6: a 6 MB picture is taken (it is made smaller at upload).
  const big = Buffer.concat([PNG, Buffer.alloc(6 * 1024 * 1024)]);
  await page.getByLabel("Business images").setInputFiles([{ name: "big.png", mimeType: "image/png", buffer: big }]);
  await expect(page.getByText(/is over 5 MB/)).toHaveCount(0);
  await expect(page.getByAltText("Business photo 1")).toBeVisible();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByRole("button", { name: "Skip documents for now", exact: true }).click();
  await page.getByRole("button", { name: "Skip for now", exact: true }).click();
  // Step 8: a machine has no Fabric or GSM.
  const choose = async (id: string, option: string) => {
    await page.locator(`#${id}`).click();
    await page.getByRole("option", { name: option, exact: true }).click();
  };
  await openSections(page);
  await choose("listing-category", "Machinery & Equipment");
  await choose("listing-subcategory", "Sewing Machines");
  await expect(page.locator("#machineType")).toBeVisible();
  await expect(page.locator("#fabric")).toHaveCount(0);
  await expect(page.locator("#gsm")).toHaveCount(0);
  // A garment does, and its colours are the palette.
  await choose("listing-category", "Apparel & Home Categories");
  await choose("listing-subcategory", "Women's Dresses");
  await page.locator("#colors").click();
  for (const c of ["Teal", "Mustard", "Off-white", "Multicolour"]) await expect(page.getByRole("checkbox", { name: c, exact: true })).toBeAttached();
  await ctx.close();
});

test("Use current location fills the address from the phone's position and maps that point", async ({ browser }) => {
  test.setTimeout(120_000);
  const who = await freshAccount("ot-gps");
  // VIT's main gate, Vellore: BigDataCloud alone said city "Katpadi", area "Katpadi".
  const ctx = await contextWithSession(browser, who.session);
  await ctx.grantPermissions(["geolocation"]);
  await ctx.setGeolocation({ latitude: 12.9692, longitude: 79.1559, accuracy: 10 });
  const page = await ctx.newPage();
  await page.goto(`${BUYER_URL}/onboarding`);
  await page.getByRole("button", { name: "Start registration", exact: true }).click();
  await page.getByPlaceholder("Business name").fill("Spec Mills");
  await page.locator("#mobile").fill("9123456780");
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByRole("button", { name: "Use current location" }).click();
  await expect(page.getByPlaceholder("Area / Sector / Locality*")).toHaveValue(/King Road|Brammapuram/, { timeout: 30_000 });
  await expect(page.getByPlaceholder("City")).toHaveValue("Vellore");
  await expect(page.locator("#onboarding-state")).toHaveValue(/Tamil Nadu|TN/);
  await expect(page.getByPlaceholder("6-digit pincode")).toHaveValue("632014");
  await expect(page.locator('iframe[title="Business location"]')).toHaveAttribute("src", /q=12\.969200%2C79\.155900.*z=17/);
  await ctx.close();
});
