#!/usr/bin/env node
// "Opening a listing in Edit and saving it unchanged writes the same listing" (2026-12-20).
//
// Edit asks the category's questions since 2026-12-20, filled from what was saved (formValuesFromListing). For every
// sub-category this answers every question the form asks, turns the answers into the row a listing stores
// (listingColumns), reads the row back the way Edit does, and stores it again: the two rows must be equal. It does the
// same for a listing saved with no answer at all.
//
//   node scripts/listing-edit-roundtrip-check.mjs
import { build } from "esbuild";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const dir = mkdtempSync(path.join(tmpdir(), "cosora-roundtrip-"));
const load = async (entry) => {
  const outfile = path.join(dir, `${path.basename(entry, ".ts")}.mjs`);
  await build({ entryPoints: [entry], outfile, format: "esm", platform: "node", bundle: true, logLevel: "silent", alias: { "@": path.resolve("src") } });
  return import(pathToFileURL(outfile).href);
};
const { listingColumns, formValuesFromListing } = await load("src/lib/listingColumns.ts");
const { splitAsked } = await load("src/lib/uploadForm.ts");
const { sellerCategories, getFieldsForCategory, getOptionalCategoryFields } = await load("src/data/sellerCategories.ts");

const answer = (f) => {
  const o = f.options ?? ["Black", "White", "Red"];
  switch (f.type) {
    case "select": return o[o.length - 1];
    case "multiselect": case "size-selector": case "color-picker": return o.slice(0, 2);
    case "checkbox": return "true";
    case "number": return "12";
    default: return `About ${f.id}`;
  }
};
const sorted = (v) => JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x)
  ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));

let checked = 0;
const failed = [];
for (const c of sellerCategories.filter((x) => !x.buyerOnly)) {
  for (const s of [...c.subCategories, null]) {
    const { details, optional } = splitAsked(getFieldsForCategory(c.id, s?.id), getOptionalCategoryFields(c.id, s?.id));
    const asked = [...details, ...optional];
    const ids = asked.map((f) => f.id);
    const extra = { subCategoryId: s?.id ?? null, subTypeFields: details };
    for (const [kind, values] of [["every answer", Object.fromEntries(asked.map((f) => [f.id, answer(f)]))], ["no answer", {}]]) {
      const row = listingColumns(values, ids, extra);
      const stored = {
        ...row, moq: values.moq ?? null, customization_available: values.customizationAvailable === "true",
        attributes: { ...row.attributes, sku: "SKU-1" },
      };
      const back = formValuesFromListing(stored);
      const again = listingColumns(back, ids, extra);
      const a = sorted({ ...row, moq: stored.moq ?? "", custom: stored.customization_available });
      const b = sorted({ ...again, moq: back.moq, custom: back.customizationAvailable === "true" });
      checked++;
      if (a !== b) failed.push(`${c.name} › ${s?.name ?? "(main category)"}, ${kind}:\n   saved  ${a}\n   resaved ${b}`);
    }
  }
}
rmSync(dir, { recursive: true, force: true });
for (const f of failed.slice(0, 10)) console.log(`FAIL ${f}`);
console.log(`${checked - failed.length}/${checked} listings come back the same`);
process.exit(failed.length ? 1 : 0);
