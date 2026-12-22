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
    contents: `export * from "@/lib/searchFacets"; export { codeVocabulary } from "@/data/sellerCategories"; export { genderFromApparel } from "@/lib/apparelGender";`,
    resolveDir: path.resolve("."), loader: "ts",
  },
  outfile, format: "esm", platform: "node", bundle: true, logLevel: "silent", alias: { "@": path.resolve("src") },
});
const { buildResultFacets, matchFacet, colourTokens, focusRows, namedKinds, sizeOrder, genderFromApparel, codeVocabulary: vocab } = await import(pathToFileURL(outfile).href);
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
  attributes: null, unit: null, ...over,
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
// The kinds themselves, not their main categories beside them (2026-12-23).
ok("earrings: category facet lists both kinds", JSON.stringify(facet(f, "category")?.options) === JSON.stringify(["Jewellery", "Rivets & Studs"]),
  JSON.stringify(facet(f, "category")?.options));
ok("earrings: price slider fits", facet(f, "price")?.min <= 2 && facet(f, "price")?.max >= 300);
ok("earrings: supplier only when the results differ", !ids(f).includes("supplier"));
ok("browse: supplier always (the database decides)", buildResultFacets({ rows: earrings, selections: {}, vocab, ranked: false }).some((x) => x.id === "supplier"));
ok("one price is no range", !buildResultFacets({ rows: [row({ priceValue: 50 }), row({ priceValue: 50 })], selections: {}, vocab, ranked: true }).some((x) => x.id === "price"));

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

// ── Which category's questions: the one the search names, else the one the results lean to ──
const acc = (cat, attributes) => row({ categoryName: cat, parentCategoryName: "Fashion Accessories (Unisex)", attributes });
const belts = [
  acc("Belts", { material: "Leather" }), row({ categoryName: "Dress", parentCategoryName: "" }),
  row({ categoryName: "Dress" }), row({ categoryName: "Dress" }), acc("Bags", { bagType: "Tote", material: "Canvas" }),
  acc("Bags", { bagType: "Backpack", material: "Nylon" }), acc("Belts", { material: "PU" }),
];
const beltFocus = focusRows(belts, { ranked: true, query: "Belts" });
ok("Belts: the named category", beltFocus?.every((p) => p.categoryName === "Belts") && beltFocus.length === 2);
f = buildResultFacets({ rows: belts, selections: {}, vocab, ranked: true, query: "Belts" });
ok("Belts: no bag type from the bags beside them", !ids(f).includes("attr.bagType"), ids(f).join(","));
ok("T-Shirts names T-shirts/Tops and Men's T-Shirts, not Shirt", (() => {
  const r = [row({ categoryName: "Bras" }), row({ categoryName: "T-shirts/Tops" }), row({ categoryName: "Men's T-Shirts" }), row({ categoryName: "Shirt" })];
  const got = focusRows(r, { ranked: true, query: "T-Shirts" })?.map((p) => p.categoryName);
  return JSON.stringify(got) === JSON.stringify(["T-shirts/Tops", "Men's T-Shirts"]);
})());
ok("Frocks / Dresses names Dress", focusRows([row({ categoryName: "Kidswear" }), row({ categoryName: "Dress" })], { ranked: true, query: "Frocks / Dresses" })?.[0]?.categoryName === "Dress");
// Nothing named ("Skirts"): one odd first result doesn't decide; the category most of the top results are in does.
const skirts = [row({ categoryName: "Trend Forecasting" }), ...[1, 2, 3, 4, 5].map(() => row({ categoryName: "Dress" })), row({ categoryName: "Trousers" })];
ok("Skirts: the results' lean, not the odd first one", focusRows(skirts, { ranked: true, query: "Skirts" })?.every((p) => p.categoryName === "Dress"));

ok("Eye & Brow Products doesn't name Hook & Eye", (() => {
  // Before 2026-12-05's fix "&" split the label, so "Eye" alone named Hook & Eye wherever it ranked.
  const r = [row({ categoryName: "Eye Makeup" }), row({ categoryName: "Eye Makeup" }), row({ categoryName: "Eye Makeup" }), row({ categoryName: "Hook & Eye" })];
  return focusRows(r, { ranked: true, query: "Eye & Brow Products" })?.every((p) => p.categoryName === "Eye Makeup");
})());
ok("Fabrics: products, not the fabric-sourcing service", (() => {
  const r = [row({ categoryName: "Woven Fabrics" }), row({ categoryName: "Fabric Sourcing" }), row({ categoryName: "Knitted Fabrics" })];
  const got = focusRows(r, { ranked: true, query: "Fabrics", vocab })?.map((p) => p.categoryName);
  return JSON.stringify(got) === JSON.stringify(["Woven Fabrics", "Knitted Fabrics"]);
})());

// ── Gender from the apparel form's multi-choice (analysis F6) ──
for (const [answers, want] of [
  [["Men"], "Men"], [["Women"], "Women"], [["Men", "Women"], "Unisex"], [["Unisex"], "Unisex"],
  [["Boys", "Girls"], "Kids"], [["Baby"], "Kids"], [["Men", "Boys"], "Men"], [[], null], [undefined, null],
]) ok(`genderFromApparel(${JSON.stringify(answers)}) = ${want}`, genderFromApparel(answers) === want, String(genderFromApparel(answers)));
const formTee = (apparelGender) => row({ categoryName: "Men's T-Shirts", parentCategoryName: "Apparel & Home Categories", gender: "", attributes: { apparelGender } });
const tees2 = [formTee(["Men"]), formTee(["Men", "Women"]), formTee(["Women"]), row({ categoryName: "Men's T-Shirts", gender: "Men" })];
f = buildResultFacets({ rows: tees2, selections: { gender: ["Men"] }, vocab, ranked: true, impliedGender: true, query: "mens t-shirt" });
const g = facet(f, "gender");
ok("gender: a form tee answered Men is found by Men", matchFacet(tees2[0], g, ["Men"]));
ok("gender: a tee answered Men and Women is found by Men and by Women", matchFacet(tees2[1], g, ["Men"]) && matchFacet(tees2[1], g, ["Women"]));
ok("gender: a women's tee isn't found by Men", !matchFacet(tees2[2], g, ["Men"]));
ok("gender: no second Gender filter from the attribute", !ids(f).includes("attr.apparelGender"), ids(f).join(","));

// ── MOQ counted in each listing's own unit; price says its unit (analysis F4) ──
const fab = (moq, unit, price) => row({ categoryName: "Woven Fabrics", parentCategoryName: "Raw Materials – Fabrics & Inputs", moqValue: moq, unit, priceValue: price });
const mixed = [fab(40, "metres", 120), fab(300, "Meters", 90), fab(1000, "metres", 60), fab(20, "pieces", 15), fab(800, "pcs", 4)];
f = buildResultFacets({ rows: mixed, selections: { category: ["Woven Fabrics"] }, vocab, ranked: false });
ok("MOQ: one filter per unit", ids(f).includes("moq.metre") && ids(f).includes("moq.piece"), ids(f).join(","));
ok("MOQ: the unit in the name", facet(f, "moq.metre")?.label === "Minimum order (metres)" && facet(f, "moq.piece")?.label === "Minimum order (pieces)",
  JSON.stringify([facet(f, "moq.metre")?.label, facet(f, "moq.piece")?.label]));
ok("MOQ: ranges without a unit word", JSON.stringify(facet(f, "moq.metre")?.options) === JSON.stringify(["Up to 50", "100 – 500", "500+"]),
  JSON.stringify(facet(f, "moq.metre")?.options));
ok("MOQ: a metre pick leaves out piece listings", !matchFacet(mixed[3], facet(f, "moq.metre"), ["Up to 50"]) && matchFacet(mixed[0], facet(f, "moq.metre"), ["Up to 50"]));
ok("price: mixed units say so", facet(f, "price")?.hint === "Per each listing's own unit", facet(f, "price")?.hint);
f = buildResultFacets({ rows: mixed.slice(0, 3), selections: { category: ["Woven Fabrics"] }, vocab, ranked: false });
ok("price: one unit is named", facet(f, "price")?.hint === "₹ per metre", facet(f, "price")?.hint);
ok("MOQ: one unit, one filter", ids(f).filter((i) => i.startsWith("moq")).length === 1);

// ── One filter per type when a question is asked differently (analysis F5); numbers as ranges; choices (F3) ──
const tag = (finish) => row({ categoryName: "Hang Tags", parentCategoryName: "Labels & Tags", attributes: { finish } });
// Woven Fabrics' "Weight (GSM)" is products.gsm since 2026-12-16 (upload QA M2): Thread Count is its number question here.
const wov = (finish, threadCount, fibres) => row({ categoryName: "Woven Fabrics", parentCategoryName: "Raw Materials – Fabrics & Inputs", attributes: { finish, threadCount, fibres } });
const both = [tag(["Matte"]), tag(["Foil Stamping"]), wov(["Peach"], "140", ["Cotton"]), wov(["Bio-washed"], "180", ["Cotton", "Linen"])];
f = buildResultFacets({ rows: both, selections: { category: ["Hang Tags", "Woven Fabrics"] }, vocab, ranked: false });
const tagFinish = facet(f, "attr.finish.hang-tags"), wovFinish = facet(f, "attr.finish.woven-fabrics");
ok("F5: Finish split per type", !!tagFinish && !!wovFinish && !ids(f).includes("attr.finish"), ids(f).join(","));
ok("F5: each named after its type", tagFinish?.label === "Finish · Hang Tags", tagFinish?.label);
ok("F5: each offers its own answers", JSON.stringify(tagFinish?.options) === JSON.stringify(["Matte", "Foil Stamping"]) && !wovFinish?.options.includes("Matte"),
  JSON.stringify([tagFinish?.options, wovFinish?.options]));
ok("F5: a hang-tag pick leaves out fabrics", !matchFacet(both[2], tagFinish, ["Matte"]) && matchFacet(both[0], tagFinish, ["Matte"]));
f = buildResultFacets({ rows: both.slice(2), selections: { category: ["Woven Fabrics"] }, vocab, ranked: false });
ok("F5: one type, one Finish", ids(f).includes("attr.finish") && !ids(f).some((i) => i.startsWith("attr.finish.")), ids(f).join(","));
const threads = facet(f, "attr.threadCount");
ok("numbers: Thread Count is a range", threads?.kind === "range" && threads.min <= 140 && threads.max >= 180, JSON.stringify(threads));
ok("numbers: a range pick matches the number", matchFacet(both[2], threads, ["130", "150"]) && !matchFacet(both[3], threads, ["130", "150"]));
ok("F3: Fibres is a filter", JSON.stringify(facet(f, "attr.fibres")?.options) === JSON.stringify(["Cotton", "Linen"]), JSON.stringify(facet(f, "attr.fibres")?.options));
ok("F3: Linen finds the linen-cotton", matchFacet(both[3], facet(f, "attr.fibres"), ["Linen"]) && !matchFacet(both[2], facet(f, "attr.fibres"), ["Linen"]));
f = buildResultFacets({ rows: [row({ categoryName: "Accessories", attributes: { volume: "50 ml" } }), row({ categoryName: "Accessories", attributes: { volume: "200 ml" } })],
  selections: {}, vocab, ranked: true, query: "perfume" });
ok("fallback: no service question (Volume per Month) on a product", !ids(f).includes("attr.volume"), ids(f).join(","));
// The form asks the new choice beside its typed question.
const knit = vocab.categories.find((c) => c.id === "raw-materials").subCategories.find((s) => s.id === "knitted-fabrics").fields.map((x) => x.id);
ok("F3: Fibres right after Composition", knit.indexOf("fibres") === knit.indexOf("composition") + 1, knit.join(","));

// ── Nothing loaded: no panel, but a pick stays to be taken off (2026-12-23) ──
f = buildResultFacets({ rows: [], selections: {}, vocab, ranked: true });
ok("empty: no filters", ids(f).length === 0, ids(f).join(","));
f = buildResultFacets({ rows: [], selections: { gender: ["Men"] }, vocab, ranked: true });
ok("empty: a pick stays", JSON.stringify(ids(f)) === JSON.stringify(["gender"]), ids(f).join(","));

// ── Filters plan 2026-12-23 ──
// A search that names a kind is narrowed to it; the Category list keeps the other kinds to widen to.
const shirt = (over = {}) => row({ categoryName: "Shirt", gender: "Men", sizes: ["S", "M"], sleeveType: "Full Sleeve", ...over });
const shirtsSearch = [
  shirt(), row({ categoryName: "T-shirts/Tops", sizes: ["XL"] }), shirt({ sleeveType: "Half Sleeve" }), row({ categoryName: "Dress" }),
  row({ categoryName: "Printing Services", parentCategoryName: "Printing & Manufacturing Services" }), row({ categoryName: "Buttons", parentCategoryName: "Trims & Accessories" }),
  row({ categoryName: "Men's Shirts", parentCategoryName: "Apparel & Home Categories", sizes: ["L"] }),
];
ok("named: shirts names Shirt and Men's Shirts", JSON.stringify(namedKinds(shirtsSearch, "shirts")) === JSON.stringify(["Shirt", "Men's Shirts"]),
  JSON.stringify(namedKinds(shirtsSearch, "shirts")));
ok("named: cotton shirt names Shirt (its name in what was typed)", namedKinds(shirtsSearch, "cotton shirt").includes("Shirt"));
ok("named: T-Shirts doesn't name Shirt", !namedKinds(shirtsSearch, "t-shirts").includes("Shirt"));
ok("named: a search naming nothing narrows nothing", namedKinds(shirtsSearch, "summer collection").length === 0);
ok("named: all of one kind needs no narrowing", namedKinds([shirt(), shirt()], "shirts").length === 0);
ok("named: a service kind too (printing finds the printers)", JSON.stringify(namedKinds(shirtsSearch, "printing")) === JSON.stringify(["Printing Services"]));
const denim = [row({ categoryName: "Jeans" }), row({ categoryName: "Jeans" }), row({ categoryName: "Denim", parentCategoryName: "Raw Materials – Fabrics & Inputs" })];
ok("named: denim fabric names Denim, not the jeans", JSON.stringify(namedKinds(denim, "denim fabric")) === JSON.stringify(["Denim"]),
  JSON.stringify(namedKinds(denim, "denim fabric")));
f = buildResultFacets({ rows: shirtsSearch, selections: { category: ["Shirt", "Men's Shirts"] }, vocab, ranked: true, query: "shirts" });
ok("named: sizes and sleeves from the shirts only", JSON.stringify(facet(f, "sizes")?.options) === JSON.stringify(["S", "M", "L"]), JSON.stringify(facet(f, "sizes")?.options));
ok("named: counts are the shirts'", facet(f, "sizes")?.optionCounts?.S === 2 && facet(f, "sleeve")?.optionCounts?.["Full Sleeve"] === 1,
  JSON.stringify([facet(f, "sizes")?.optionCounts, facet(f, "sleeve")?.optionCounts]));
ok("named: the other kinds stay listed to widen to", ["T-shirts/Tops", "Dress", "Buttons"].every((k) => facet(f, "category")?.options.includes(k)));
ok("category: products before services", facet(f, "category")?.options.indexOf("Printing Services") === facet(f, "category")?.options.length - 1,
  JSON.stringify(facet(f, "category")?.options));
ok("category: no main categories as kinds", !facet(f, "category")?.options.includes("Apparel & Home Categories"));
ok("category: a store calls it Type", buildResultFacets({ rows: shirtsSearch, selections: {}, vocab, ranked: false, categoryLabel: "Type" }).find((x) => x.id === "category")?.label === "Type");
// A main category picked from a tile still matches and is listed.
f = buildResultFacets({ rows: shirtsSearch, selections: { category: ["Trims & Accessories"] }, vocab, ranked: false });
ok("category: a picked main category stays, with its count", facet(f, "category")?.optionCounts?.["Trims & Accessories"] === 1, JSON.stringify(facet(f, "category")?.optionCounts));

// A filter that can't narrow anything isn't shown: one listing in S, M and L.
f = buildResultFacets({ rows: [row({ categoryName: "Shirt", sizes: ["S", "M", "L"], rating: 4.5 })], selections: {}, vocab, ranked: false });
ok("one listing: no Size, no rating filter", !ids(f).includes("sizes") && !ids(f).includes("rating"), ids(f).join(","));
// Sizes in size order.
const sorted = (list) => [...list].sort(sizeOrder);
ok("sizes: letters", JSON.stringify(sorted(["XL", "S", "XXL", "M", "3XL", "L", "XS"])) === JSON.stringify(["XS", "S", "M", "L", "XL", "XXL", "3XL"]));
ok("sizes: kids' years", JSON.stringify(sorted(["10-11Y", "2-3Y", "8-9Y", "4-5Y", "6-7Y"])) === JSON.stringify(["2-3Y", "4-5Y", "6-7Y", "8-9Y", "10-11Y"]));
ok("sizes: baby months before years", JSON.stringify(sorted(["1-2Y", "6-12M", "0-3M"])) === JSON.stringify(["0-3M", "6-12M", "1-2Y"]));
ok("sizes: waist numbers", JSON.stringify(sorted(["34", "28", "30", "36", "26"])) === JSON.stringify(["26", "28", "30", "34", "36"]));
ok("sizes: kids' shoes before adults'", JSON.stringify(sorted(["6", "10C", "12C", "4"])) === JSON.stringify(["10C", "12C", "4", "6"]));
ok("sizes: free size last", sorted(["Free size", "M", "S"]).at(-1) === "Free size");
const kidsTees = [row({ categoryName: "Kidswear", sizes: ["10-11Y", "2-3Y"] }), row({ categoryName: "Kidswear", sizes: ["8-9Y", "4-5Y"] })];
f = buildResultFacets({ rows: kidsTees, selections: {}, vocab, ranked: false });
ok("sizes: the filter in size order", JSON.stringify(facet(f, "sizes")?.options) === JSON.stringify(["2-3Y", "4-5Y", "8-9Y", "10-11Y"]), JSON.stringify(facet(f, "sizes")?.options));

// Colours as the colour names Cosora knows.
ok("colour: a shade is its colour", JSON.stringify(colourTokens("Light blue, Raw indigo")) === JSON.stringify(["Blue", "Indigo"]), JSON.stringify(colourTokens("Light blue, Raw indigo")));
ok("colour: a pattern is no colour", colourTokens("Checks").length === 0 && colourTokens("Tropical print").length === 0);
ok("colour: a patterned colour keeps its colour", JSON.stringify(colourTokens("Red check, green check")) === JSON.stringify(["Red", "Green"]));
ok("colour: sky blue isn't blue", JSON.stringify(colourTokens("Sky blue")) === JSON.stringify(["Sky Blue"]));
ok("colour: grey and navy named once", JSON.stringify(colourTokens("Pink/gray, navy blue")) === JSON.stringify(["Pink", "Grey", "Navy"]), JSON.stringify(colourTokens("Pink/gray, navy blue")));

// A store of one kind is asked its kind's questions; a buyer-side category is asked its garment's (lib/categoryForms.ts).
const jeansStore = [row({ categoryName: "Jeans", attributes: { wash: "Stone Wash" } }), row({ categoryName: "Jeans", attributes: { wash: "Raw / Rigid" } })];
f = buildResultFacets({ rows: jeansStore, selections: {}, vocab, ranked: false });
ok("one kind: a jeans store gets Wash Type", ids(f).includes("attr.wash"), ids(f).join(","));
f = buildResultFacets({ rows: [...jeansStore, row({ categoryName: "Dress" })], selections: {}, vocab, ranked: false });
ok("two kinds: no one kind's questions until one is picked", !ids(f).includes("attr.wash"), ids(f).join(","));
f = buildResultFacets({ rows: [...jeansStore, row({ categoryName: "Dress" })], selections: { category: ["Jeans"] }, vocab, ranked: false });
ok("two kinds: picking Jeans asks Wash Type", ids(f).includes("attr.wash"), ids(f).join(","));

console.log(`${n - failed}/${n} search facet checks passed`);
process.exit(failed ? 1 : 0);
