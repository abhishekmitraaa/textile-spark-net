#!/usr/bin/env node
// Search Results' filters come from the results (src/lib/searchFacets.ts, 2026-12-05), checked without a browser.
//
// A search for earrings used to be offered Fabric, GSM and Fit (the apparel list, chosen from the words typed), and
// some facets narrowed by a hash of the product id. This checks that a facet appears only when the results answer it,
// that the category's own questions come from the listings' attributes, and that a pick matches what was entered.
//
//   node scripts/search-facets-check.mjs

import { build } from "esbuild";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const dir = mkdtempSync(path.join(tmpdir(), "cosora-facets-"));
const outfile = path.join(dir, "searchFacets.mjs");
await build({
  stdin: {
    contents: `export * from "@/lib/searchFacets"; export { codeVocabulary } from "@/data/sellerCategories";`,
    resolveDir: path.resolve("."), loader: "ts",
  },
  outfile, format: "esm", platform: "node", bundle: true, logLevel: "silent", alias: { "@": path.resolve("src") },
});
const { buildResultFacets, matchFacet, colourTokens, focusRows, codeVocabulary: vocab } = await import(pathToFileURL(outfile).href);
rmSync(dir, { recursive: true, force: true });

let failed = 0;
let n = 0;
function ok(label, cond, detail = "") {
  n++;
  if (!cond) { failed++; console.error(`FAIL ${label}${detail ? `: ${detail}` : ""}`); }
}
const ids = (facets) => facets.map((f) => f.id);
const facet = (facets, id) => facets.find((f) => f.id === id);

let seq = 0;
const row = (over) => ({
  id: `p${++seq}`, priceValue: 100, gender: "", fabric: "—", fit: "", gsm: "", colour: "", moqValue: null, rating: 0,
  verified: false, vendorCountryCode: null, pattern: [], occasion: [], sizes: [], neckType: "", sleeveType: "",
  collarType: "", countryOfOrigin: "", waistSizes: [], lengths: [], categoryName: "", parentCategoryName: "",
  attributes: null, ...over,
});

// ── Earrings: jewellery first, loosely related trims after ──
const jewel = (type, material, colour, price) => row({
  categoryName: "Jewellery", parentCategoryName: "Fashion Accessories (Unisex)", colour, priceValue: price,
  attributes: { leadTime: "15-30 days", jewelleryType: type, material: [material] },
});
const trim = (finish) => row({
  categoryName: "Rivets & Studs", parentCategoryName: "Trims & Accessories", colour: "Copper", priceValue: 2, moqValue: 5000,
  fabric: "Cotton", attributes: { leadTime: "7-15 days", type: "Cap Rivet", finish },
});
const earrings = [
  jewel("Earrings", "Oxidized", "Oxidised silver", 95), jewel("Earrings", "Gold Plated", "Gold, maroon", 140),
  jewel("Earrings", "Brass", "Silver", 120), jewel("Necklace", "Gold Plated", "Gold", 300),
  trim("Copper"), trim("Nickel"),
];
let f = buildResultFacets({ rows: earrings, selections: {}, vocab, ranked: true });
for (const id of ["fabric", "gsm", "fit", "pattern", "gender", "sizes", "neck", "sleeve"]) {
  ok(`earrings: no ${id} facet`, !ids(f).includes(id), ids(f).join(","));
}
ok("earrings: Jewellery type from attributes", facet(f, "attr.jewelleryType")?.label === "Jewellery type", ids(f).join(","));
ok("earrings: its options are what the listings say", JSON.stringify(facet(f, "attr.jewelleryType")?.options) === JSON.stringify(["Necklace", "Earrings"]),
  JSON.stringify(facet(f, "attr.jewelleryType")?.options));
ok("earrings: counts", facet(f, "attr.jewelleryType")?.optionCounts?.Earrings === 3);
ok("earrings: material from attributes", facet(f, "attr.material")?.options.includes("Gold Plated"));
ok("earrings: the trims' own questions stay out", !ids(f).includes("attr.finish") && !ids(f).includes("attr.type"), ids(f).join(","));
ok("earrings: colours split", JSON.stringify(colourTokens("Gold, maroon")) === JSON.stringify(["Gold", "Maroon"]));
ok("earrings: colour facet", facet(f, "colour")?.options.includes("Gold"));
ok("earrings: category facet lists both", facet(f, "category")?.options.includes("Trims & Accessories"));
ok("earrings: price slider fits", facet(f, "price")?.min <= 2 && facet(f, "price")?.max >= 300);
ok("earrings: supplier always", ids(f).includes("supplier"));

// A pick matches what was entered.
const jt = facet(f, "attr.jewelleryType");
ok("match: Earrings keeps an earring", matchFacet(earrings[0], jt, ["Earrings"]));
ok("match: Earrings drops a necklace", !matchFacet(earrings[3], jt, ["Earrings"]));
ok("match: Earrings drops a rivet (no answer)", !matchFacet(earrings[4], jt, ["Earrings"]));
ok("match: a colour token", matchFacet(earrings[1], facet(f, "colour"), ["Maroon"]));

// With Earrings picked, an option the pick leaves nothing for goes; the picked one stays.
f = buildResultFacets({ rows: earrings, selections: { "attr.jewelleryType": ["Earrings"] }, vocab, ranked: true });
ok("picked: Earrings stays", facet(f, "attr.jewelleryType")?.options.includes("Earrings"));
ok("picked: other facets count against it", facet(f, "colour")?.optionCounts?.Gold === 1, JSON.stringify(facet(f, "colour")?.optionCounts));

// Picking the trims' category asks the trims' questions.
f = buildResultFacets({ rows: earrings, selections: { category: ["Trims & Accessories"] }, vocab, ranked: true });
ok("category picked: focus moves", focusRows(earrings, { ranked: true, picked: ["Trims & Accessories"] })?.length === 2);
ok("category picked: no jewellery type", !ids(f).includes("attr.jewelleryType"), ids(f).join(","));

// ── T-shirts: the apparel questions, because the listings answer them ──
const tee = (fabric, gsm, fit, sizes) => row({
  categoryName: "Men's T-Shirts", parentCategoryName: "Apparel & Home Categories", gender: "Men", fabric, gsm, fit,
  sizes, colour: "Black", attributes: { leadTime: "7-15 days" },
});
const tees = [tee("Cotton", "180", "Regular", ["S", "M"]), tee("Polyester", "220", "Slim", ["M", "L"]), tee("Cotton", "140", "Regular", ["XL"])];
f = buildResultFacets({ rows: tees, selections: {}, vocab, ranked: true, impliedGender: true });
for (const id of ["fabric", "gsm", "fit", "sizes"]) ok(`tees: ${id} facet`, ids(f).includes(id), ids(f).join(","));
ok("tees: gender is a hidden pre-scope", facet(f, "gender")?.hidden === true || !ids(f).includes("gender"));
ok("tees: one colour is no choice", !ids(f).includes("colour"));
ok("tees: one lead time is no choice", !ids(f).includes("attr.leadTime"));
ok("tees: GSM buckets in order", JSON.stringify(facet(f, "gsm")?.options) === JSON.stringify(["Up to 160", "160 – 200", "200 – 240"]),
  JSON.stringify(facet(f, "gsm")?.options));
ok("tees: sizes in the form's order", JSON.stringify(facet(f, "sizes")?.options.slice(0, 4)) === JSON.stringify(["S", "M", "L", "XL"]),
  JSON.stringify(facet(f, "sizes")?.options));

// ── Browsing everything: no one category's questions ──
f = buildResultFacets({ rows: earrings, selections: {}, vocab, ranked: false });
ok("browse: no category questions", !ids(f).some((id) => id.startsWith("attr.") && id !== "attr.leadTime" && id !== "attr.productCertifications"), ids(f).join(","));
ok("browse: lead time differs here, so it's offered", ids(f).includes("attr.leadTime"));

// ── Nothing loaded ──
f = buildResultFacets({ rows: [], selections: {}, vocab, ranked: true });
ok("empty: only supplier", JSON.stringify(ids(f)) === JSON.stringify(["supplier"]), ids(f).join(","));

console.log(`${n - failed}/${n} search facet checks passed`);
process.exit(failed ? 1 : 0);
