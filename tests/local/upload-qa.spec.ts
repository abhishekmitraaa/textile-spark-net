/**
 * Upload route QA (2026-12-16): every category × sub-category a seller can pick on /upload, filled through the form
 * the way a seller fills it (every question, Details and Optional), published, then checked in the database
 * (column or attributes), in products.search_text (the embedding's input) and on the buyer's product page.
 * Local stack only. The field list is production's (attribute_definitions, exported read-only; equal to local).
 *
 * UQA_MATRIX   path of matrix.json (from .claude/tmp/upload-qa/matrix.mjs)
 * UQA_OUT      folder for one JSON result per combination
 * UQA_ONLY     optional regex over "categoryId|subId"
 */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { BUYER_URL, contextWithSession, sql } from "./stack";
import { flagsLikeProduction, restoreFlags, seller, type Who } from "./vendor-ft-fixtures";

type Row = { type: string; category: string; categoryId: string; sub: string; subId: string; section: string; key: string;
  label: string; kind: string; required: boolean; options: string; where: string };
const MATRIX = process.env.UQA_MATRIX ?? "../../.claude/tmp/upload-qa/matrix.json";
const OUT = process.env.UQA_OUT ?? "../../.claude/tmp/upload-qa/results";
mkdirSync(OUT, { recursive: true });
const rows: Row[] = JSON.parse(readFileSync(MATRIX, "utf8")).rows;
const combos = new Map<string, Row[]>();
for (const r of rows) {
  const k = `${r.categoryId}|${r.subId}`;
  if (!combos.has(k)) combos.set(k, []);
  combos.get(k)!.push(r);
}
const only = process.env.UQA_ONLY ? new RegExp(process.env.UQA_ONLY) : null;
const PHOTO = readFileSync("src/assets/categories/tiles/raw-materials/chemicals.jpg");

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const q = (s: string) => s.replace(/'/g, "''");

let who: Who | null = null;
test.beforeAll(async () => {
  flagsLikeProduction();
  who = await seller(`uqa${Date.now().toString(36)}`, "vip");
});
test.afterAll(() => restoreFlags());

/** Publish and wait for /products; a refusal fails with the page's own message (the toast). */
async function published(page: Page) {
  const failed = page.getByText(/Upload failed|Add .* first|Add a price|Add a country|Product limit/).first();
  await Promise.race([
    page.waitForURL(/\/products$/, { timeout: 90_000 }),
    failed.waitFor({ timeout: 90_000 }).then(async () => {
      const box = page.locator("li").filter({ has: failed }).first();
      throw new Error(`Publish refused: ${(await box.innerText().catch(() => "")) || (await failed.innerText())}`.replace(/\s+/g, " "));
    }),
  ]);
}

function fieldBox(card: Locator, page: Page, label: string): Locator {
  const re = new RegExp(`^\\s*${esc(label)}\\s*\\*?\\s*(\\([^)]*\\))?\\s*$`);
  return card.locator("div.space-y-2").filter({ has: page.locator("label").filter({ hasText: re }) }).last();
}

let n = 0;
for (const [combo, fields] of combos) {
  if (only && !only.test(combo)) continue;
  const idx = ++n;
  const f0 = fields[0];
  test(`${f0.type} · ${f0.category} › ${f0.sub}`, async ({ browser }) => {
    test.setTimeout(180_000);
    const tag = `UQA${idx} ${f0.sub}`.slice(0, 60);
    const result: Record<string, unknown> = { combo, type: f0.type, category: f0.category, sub: f0.sub, name: tag, fields: [] };
    const ctx = await contextWithSession(browser, who!.session, { width: 1280, height: 1000 });
    const page = await ctx.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(`pageerror ${e.message}`));
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|favicon|WebSocket/.test(m.text())) errors.push(`console ${m.text().slice(0, 160)}`); });
    try {
      await page.goto(`${BUYER_URL}/upload`);
      await page.getByRole("button", { name: new RegExp(`^${esc(f0.category)}\\s`) }).first().click({ timeout: 30_000 });
      await page.getByRole("button", { name: /^Continue/ }).click();
      await page.getByRole("button", { name: f0.sub, exact: true }).first().click();
      // The sub-type ("Select product type…") a few sub-categories offer.
      const subTypeBtn = page.getByRole("combobox").filter({ hasText: /Select product type/ });
      if (await subTypeBtn.count()) {
        await subTypeBtn.click();
        const opts = await page.getByRole("option").allInnerTexts();
        result.subTypeOptions = opts;
        await page.getByRole("option").first().click();
        result.subType = opts[0];
      }
      await page.getByRole("button", { name: /^Continue/ }).click();

      // ── Details: what the page actually shows.
      await page.locator("#name").fill(tag);
      await page.locator("#sku").fill(`SKU-UQA-${idx}`);
      await page.locator("#description").fill(`QA description for ${f0.sub}.`);
      const details = page.locator("div.rounded-xl").filter({ has: page.getByRole("heading", { name: /^(Specifications|Service Details|Profile Details)$/ }) }).first();
      const optional = page.locator("div.rounded-xl").filter({ has: page.getByRole("heading", { name: "Optional", exact: true }) }).first();
      if (await optional.count()) await optional.getByRole("button").first().click();
      await page.waitForTimeout(300);
      result.uiLabels = {
        details: await details.locator("label").allInnerTexts(),
        optional: (await optional.count()) ? await optional.locator("label").allInnerTexts() : [],
        headings: await page.locator("h2").allInnerTexts(),
      };
      await page.screenshot({ path: `${OUT}/${idx}-details.png`, fullPage: true });

      const values: Record<string, string | string[]> = {};
      let num = 100;
      for (const f of fields) {
        const card = f.section === "Details" ? details : optional;
        const opts = f.options ? f.options.split(" | ") : [];
        let v: string | string[];
        try {
          switch (f.kind) {
            case "text": v = f.key === "location" ? "Surat, Gujarat" : `QA-${f.key}-${idx}`; await card.locator(`#${f.key}`).fill(v); break;
            case "textarea": v = `QA-${f.key}-${idx} full text`; await card.locator(`#${f.key}`).fill(v); break;
            case "number": v = f.key === "moq" ? "150" : String(num++); await card.locator(`#${f.key}`).fill(v); break;
            case "select": v = opts[1] ?? opts[0]; await card.locator(`#${f.key}`).click(); await page.getByRole("option", { name: v, exact: true }).click(); break;
            case "checkbox": v = "true"; await card.locator(`#${f.key}`).click(); break;
            case "multiselect": case "size-selector": {
              v = opts.slice(0, 2);
              const box = fieldBox(card, page, f.label);
              for (const o of v) await box.getByRole("button", { name: o, exact: true }).click();
              break;
            }
            default: v = ""; break;
          }
        } catch (e) {
          (result.fields as unknown[]).push({ key: f.key, label: f.label, section: f.section, kind: f.kind, fillError: String(e).slice(0, 200) });
          continue;
        }
        values[f.key] = v;
      }
      result.values = values;
      await page.getByRole("button", { name: /^Continue/ }).click();
      const stepProblem = page.getByTestId("upload-step-problem");
      if (await stepProblem.isVisible().catch(() => false)) result.detailsProblem = await stepProblem.innerText();

      // ── Images.
      await page.locator('input[type="file"][accept="image/jpeg,image/png,image/webp"]').setInputFiles({ name: "photo.jpg", mimeType: "image/jpeg", buffer: PHOTO });
      await page.getByRole("button", { name: /^Continue/ }).click();

      // ── Pricing: what is offered, then publish.
      await page.locator("#price").fill("1234");
      await page.getByText("Select unit").click();
      result.unitOptions = await page.getByRole("option").allInnerTexts();
      await page.getByRole("option").first().click();
      result.unit = (result.unitOptions as string[])[0];
      const pricing = page.locator("form");
      result.pricingText = (await pricing.innerText()).replace(/\s+/g, " ").slice(0, 1500);
      await page.screenshot({ path: `${OUT}/${idx}-pricing.png`, fullPage: true });
      await page.getByRole("button", { name: /^Publish/ }).click();

      {
        await published(page);
        const id = sql(`select id from public.products where name = '${q(tag)}' and vendor_id = '${who!.id}'`);
        result.productId = id;
        const row = JSON.parse(sql(`select (to_jsonb(p) - 'embedding' - 'fts')::text from public.products p where id = '${id}'`));
        result.row = row;
        sql(`update public.products set status = 'live' where id = '${id}'`);

        // ── Buyer, signed out.
        const bctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
        const buyer = await bctx.newPage();
        await buyer.goto(`${BUYER_URL}/product/${id}`);
        // Open by default (specsOpen starts true); the vocabulary that labels the attributes loads after the row.
        await buyer.getByRole("button", { name: /Product Specifications|Service Details/ }).waitFor({ timeout: 30_000 });
        await buyer.getByText("Product Description").first().waitFor({ timeout: 30_000 });
        await buyer.waitForTimeout(1500);
        const specs = await buyer.evaluate(() => {
          const h = [...document.querySelectorAll("h3")].find((x) => /^(Product Specifications|Service Details)$/.test(x.textContent?.trim() ?? ""));
          const box = h?.closest("div.rounded-2xl");
          return [...(box?.querySelectorAll("div.grid > div") ?? [])].map((d) => {
            const ps = d.querySelectorAll("p");
            return { label: ps[0]?.textContent?.trim() ?? "", value: ps[1]?.textContent?.trim() ?? "" };
          });
        });
        result.buyerSpecs = specs;
        result.buyerText = (await buyer.locator("main").first().innerText().catch(async () => buyer.locator("body").innerText())).replace(/\s+/g, " ");
        await buyer.screenshot({ path: `${OUT}/${idx}-buyer.png`, fullPage: true });
        await bctx.close();
      }
    } finally {
      result.errors = errors;
      writeFileSync(`${OUT}/${idx}.json`, JSON.stringify(result, null, 1));
      await ctx.close();
    }
  });
}

// ── Targeted checks (the fixes, 2026-12-16).
test("cosmetics: 'Brand Name *' and 'Private Label *' are asked in Details and required", async ({ browser }) => {
  if (only && !only.test("extra|cosmetics")) test.skip();
  const ctx = await contextWithSession(browser, who!.session, { width: 1280, height: 1000 });
  const page = await ctx.newPage();
  const name = `UQA-X1 Serum ${Date.now().toString(36)}`;
  await page.goto(`${BUYER_URL}/upload`);
  await page.getByRole("button", { name: /^Cosmetics & Beauty\s/ }).click();
  await page.getByRole("button", { name: /^Continue/ }).click();
  await page.getByRole("button", { name: "Skincare", exact: true }).click();
  await page.getByRole("button", { name: /^Continue/ }).click();
  await page.locator("#name").fill(name);
  const details = page.locator("div.rounded-xl").filter({ has: page.getByRole("heading", { name: "Specifications", exact: true }) }).first();
  await expect(details.locator("#brandName")).toBeVisible();
  await expect(details.locator("#privateLabelAvailable")).toBeVisible();
  for (const [id, opt] of [["productType", "Serum"], ["volumeRange", "15–50 ml / g"], ["leadTime", "1-7 days"], ["originCountry", "Japan"]] as const) {
    await details.locator(`#${id}`).click();
    await page.getByRole("option", { name: opt, exact: true }).click();
  }
  await details.locator("div.space-y-2").filter({ has: page.locator("label").filter({ hasText: /^Target Skin Type/ }) }).last().getByRole("button", { name: "Oily", exact: true }).click();
  await details.locator("#volume").fill("30ml");
  await details.locator("#moq").fill("500");
  await details.locator("#location").fill("Mumbai");
  await details.locator("#location").press("Escape"); // closes the place suggestions (2026-12-17)
  await page.getByRole("button", { name: /^Continue/ }).click();
  await expect(page.getByTestId("upload-step-problem")).toContainText("Brand Name");
  await expect(page.getByTestId("upload-step-problem")).toContainText("Private Label");
  await details.locator("#brandName").fill("Qa Botanica");
  await details.locator("#privateLabelAvailable").click();
  await page.getByRole("option", { name: "Yes", exact: true }).click();
  await page.getByRole("button", { name: /^Continue/ }).click();
  await page.getByRole("button", { name: /^Continue/ }).click();
  await page.locator("#price").fill("250");
  await page.getByText("Select unit").click();
  const units = await page.getByRole("option").allInnerTexts();
  await page.getByRole("option", { name: "Per Litre", exact: true }).click();
  await page.getByRole("button", { name: /^Publish/ }).click();
  await published(page);
  const row = JSON.parse(sql(`select json_build_object('a', attributes, 'unit', unit, 'origin', country_of_origin)::text from public.products where name = '${q(name)}'`));
  writeFileSync(`${OUT}/extra-cosmetics.json`, JSON.stringify({ name, row, units }, null, 1));
  expect(row.a.brandName).toBe("Qa Botanica");
  expect(row.a.privateLabelAvailable).toBe("Yes");
  expect(row.unit).toBe("litre");
  expect(row.origin).toBe("Japan");
  expect(units).toContain("Per Litre");
  await ctx.close();
});

test("a service listing is saved, reviewed and shown on /services", async ({ browser }) => {
  if (only && !only.test("extra|service")) test.skip();
  const ctx = await contextWithSession(browser, who!.session, { width: 1280, height: 1000 });
  const page = await ctx.newPage();
  const name = `UQA-X2 Warehousing ${Date.now().toString(36)}`;
  await page.goto(`${BUYER_URL}/upload`);
  await page.getByRole("button", { name: /^Logistics & Supply Chain\s/ }).click();
  await page.getByRole("button", { name: /^Continue/ }).click();
  await page.getByRole("button", { name: "Warehousing", exact: true }).click();
  await page.getByRole("button", { name: /^Continue/ }).click();
  await page.locator("#name").fill(name);
  await page.locator("div.space-y-2").filter({ has: page.locator("label").filter({ hasText: /^Services/ }) }).last().getByRole("button", { name: "Storage", exact: true }).click();
  await page.getByRole("button", { name: /^Continue/ }).click();
  await page.locator('input[type="file"][accept="image/jpeg,image/png,image/webp"]').setInputFiles({ name: "photo.jpg", mimeType: "image/jpeg", buffer: PHOTO });
  await page.getByRole("button", { name: /^Continue/ }).click();
  // A service's Pricing step has no colour row or customisation switch.
  await expect(page.locator("#customization")).toHaveCount(0);
  await expect(page.getByText("Buyers see no colour on this listing.")).toHaveCount(0);
  await page.locator("#price").fill("15000");
  await page.getByText("Select unit").click();
  await page.getByRole("option", { name: "Per Month", exact: true }).click();
  await page.getByRole("button", { name: /^Publish/ }).click();
  await published(page);
  const id = sql(`select id from public.products where name = '${q(name)}'`);
  expect(sql(`select status || '|' || parent_category_name || '|' || unit from public.products where id = '${id}'`))
    .toBe("under_review|Logistics & Supply Chain|month");
  sql(`update public.products set status = 'live' where id = '${id}'`);
  const bctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
  const buyer = await bctx.newPage();
  await buyer.goto(`${BUYER_URL}/services`);
  await expect(buyer.getByTestId("live-service-listings")).toContainText(name, { timeout: 30_000 });
  await buyer.goto(`${BUYER_URL}/product/${id}`);
  await expect(buyer.getByRole("heading", { name: "Service Details" })).toBeVisible({ timeout: 30_000 });
  await expect(buyer.getByText("Customization Available")).toHaveCount(0);
  await expect(buyer.getByText("Manufacturing Details")).toHaveCount(0);
  writeFileSync(`${OUT}/extra-service.json`, JSON.stringify({ name, id }, null, 1));
  await bctx.close();
  await ctx.close();
});

test("bags: the product type fills Bag Type, every colour reaches the buyer and Request Quotation", async ({ browser }) => {
  if (only && !only.test("extra|bags")) test.skip();
  const ctx = await contextWithSession(browser, who!.session, { width: 1280, height: 1000 });
  const page = await ctx.newPage();
  const name = `UQA-X3 Tote ${Date.now().toString(36)}`;
  await page.goto(`${BUYER_URL}/upload`);
  await page.getByRole("button", { name: /^Fashion Accessories \(Unisex\)\s/ }).click();
  await page.getByRole("button", { name: /^Continue/ }).click();
  await page.getByRole("button", { name: "Bags", exact: true }).click();
  await page.getByRole("combobox").filter({ hasText: /Select product type/ }).click();
  await page.getByRole("option", { name: "Tote Bag", exact: true }).click();
  await page.getByRole("button", { name: /^Continue/ }).click();
  await expect(page.locator("#bagType")).toContainText("Tote");
  await page.locator("#name").fill(name);
  await page.locator("#material").click();
  await page.getByRole("option", { name: "Canvas", exact: true }).click();
  const colours = page.locator("div.space-y-2").filter({ has: page.locator("label").filter({ hasText: /^Available Colors/ }) }).last();
  for (const c of ["Black", "Olive", "Navy"]) await colours.getByRole("button", { name: c, exact: true }).click();
  await expect(page.getByText(/Only the first colour/)).toHaveCount(0);
  for (const [id, opt] of [["leadTime", "1-7 days"], ["originCountry", "India"]] as const) {
    await page.locator(`#${id}`).click();
    await page.getByRole("option", { name: opt, exact: true }).click();
  }
  await page.locator("#moq").fill("200");
  await page.locator("#location").fill("Kolkata");
  await page.locator("#location").press("Escape"); // closes the place suggestions (2026-12-17)
  await page.getByRole("button", { name: /^Continue/ }).click();
  await page.locator('input[type="file"][accept="image/jpeg,image/png,image/webp"]').setInputFiles({ name: "photo.jpg", mimeType: "image/jpeg", buffer: PHOTO });
  await page.getByRole("button", { name: /^Continue/ }).click();
  await page.locator("#price").fill("180");
  await page.getByRole("button", { name: /^Publish/ }).click();
  await published(page);
  const id = sql(`select id from public.products where name = '${q(name)}'`);
  const a = JSON.parse(sql(`select attributes::text from public.products where id = '${id}'`));
  expect(a.bagType).toBe("Tote");
  expect(a.subType).toBeUndefined();
  expect(a.colours).toEqual(["Black", "Olive", "Navy"]);
  sql(`update public.products set status = 'live' where id = '${id}'`);
  const bctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
  const buyer = await bctx.newPage();
  await buyer.goto(`${BUYER_URL}/product/${id}`);
  await expect(buyer.getByText("Colours", { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(buyer.getByText("Black, Olive, Navy")).toBeVisible();
  for (const c of ["Black", "Olive", "Navy"]) await expect(buyer.getByRole("button", { name: c, exact: true }).first()).toBeVisible();
  await bctx.close();
  await ctx.close();
});

test("the Low fixes: one customisation answer, colour where asked, footwear closure, category examples", async ({ browser }) => {
  if (only && !only.test("extra|lows")) test.skip();
  const ctx = await contextWithSession(browser, who!.session, { width: 1280, height: 1000 });
  let page = await ctx.newPage();
  // Each form in a fresh tab, as a seller starting a new listing.
  const open = async (category: string, sub: string) => {
    await page.close();
    page = await ctx.newPage();
    await page.goto(`${BUYER_URL}/upload`);
    await page.getByRole("button", { name: new RegExp(`^${esc(category)}\\s`) }).click();
    await page.getByRole("button", { name: /^Continue/ }).click();
    await page.getByRole("button", { name: sub, exact: true }).click();
    await page.getByRole("button", { name: /^Continue/ }).click();
    await page.getByRole("heading", { name: /^(Specifications|Service Details|Profile Details)$/ }).waitFor();
    await page.waitForTimeout(400);
  };
  const optionalLabels = async () => {
    const box = page.locator("div.rounded-xl").filter({ has: page.getByRole("heading", { name: "Optional", exact: true }) }).first();
    if (!(await box.count())) return [] as string[];
    await box.getByRole("button").first().click();
    return box.locator("label").allInnerTexts();
  };
  const out: Record<string, unknown> = {};

  // Machinery: its own name example, Dispatch location, no colour row or switch on Pricing.
  await open("Machinery & Equipment", "Sewing Machines");
  out.machineryPlaceholder = await page.locator("#name").getAttribute("placeholder");
  out.dispatchLabel = await page.locator('label[for="location"]').innerText();
  const name = `UQA-X4 Lockstitch ${Date.now().toString(36)}`;
  await page.locator("#name").fill(name);
  for (const [id, opt] of [["machineType", "Overlock"], ["brand", "Juki"], ["condition", "New"], ["leadTime", "1-7 days"], ["originCountry", "Japan"]] as const) {
    await page.locator(`#${id}`).click();
    await page.getByRole("option", { name: opt, exact: true }).click();
  }
  await page.locator("#moq").fill("1");
  await page.locator("#location").fill("Ludhiana, Punjab");
  await page.locator("#location").press("Escape"); // closes the place suggestions (2026-12-17)
  await page.locator("#customizationAvailable").click();
  await page.getByRole("button", { name: /^Continue/ }).click();
  await page.locator('input[type="file"][accept="image/jpeg,image/png,image/webp"]').setInputFiles({ name: "photo.jpg", mimeType: "image/jpeg", buffer: PHOTO });
  await page.getByRole("button", { name: /^Continue/ }).click();
  out.pricingSwitch = await page.locator("#customization").count();
  out.pricingColourRow = await page.getByText("Buyers see no colour on this listing.").count();
  await page.locator("#price").fill("45000");
  await page.getByRole("button", { name: /^Publish/ }).click();
  await published(page);
  out.machineryRow = JSON.parse(sql(`select json_build_object('custom', customization_available, 'location', location)::text from public.products where name = '${q(name)}'`));

  // Men's T-Shirts: a colour picker and a colour range; no collar type or garment closure.
  await open("Apparel & Home Categories", "Men's T-Shirts");
  out.teeDetails = await page.locator("div.rounded-xl").filter({ has: page.getByRole("heading", { name: "Specifications", exact: true }) }).first().locator("label").allInnerTexts();
  out.teeOptional = await optionalLabels();
  // Footwear: its own closure.
  await open("Apparel & Home Categories", "Footwear");
  await page.locator("#closure").click();
  out.footwearClosure = await page.getByRole("option").allInnerTexts();
  await page.keyboard.press("Escape");
  out.footwearOptional = await optionalLabels();
  // Women's Dresses: Dress Type no longer says the length.
  await open("Apparel & Home Categories", "Women's Dresses");
  await page.locator("#dressType").click();
  out.dressTypes = await page.getByRole("option").allInnerTexts();
  await page.keyboard.press("Escape");
  // Freelancers: no Hourly Rate in Details.
  await open("Freelancers & Job Workers", "Fashion Designing");
  out.freelancerDetails = await page.locator("div.rounded-xl").filter({ has: page.getByRole("heading", { name: "Profile Details", exact: true }) }).first().locator("label").allInnerTexts();
  writeFileSync(`${OUT}/extra-lows.json`, JSON.stringify(out, null, 1));

  expect(out.machineryPlaceholder).toBe("e.g., Juki DDL-8700 lockstitch machine");
  expect(out.dispatchLabel).toMatch(/^Dispatch location/);
  expect(out.pricingSwitch).toBe(0);
  expect(out.pricingColourRow).toBe(0);
  expect((out.machineryRow as { custom: boolean }).custom).toBe(true);
  expect(out.teeDetails).toContain("Colour range");
  expect(out.teeOptional).toContain("Colours");
  expect(out.teeOptional).not.toContain("Collar Type");
  expect((out.teeOptional as string[]).some((l) => l.startsWith("Closure"))).toBe(false);
  expect(out.footwearClosure).toEqual(["Lace-up", "Slip-on", "Velcro", "Buckle", "Zip", "Elastic"]);
  expect((out.footwearOptional as string[]).some((l) => l.startsWith("Closure"))).toBe(false);
  expect(out.dressTypes).not.toContain("Maxi");
  expect((out.freelancerDetails as string[]).some((l) => l.startsWith("Hourly Rate"))).toBe(false);
  await ctx.close();
});
