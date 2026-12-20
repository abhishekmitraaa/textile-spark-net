// Search Results' filters, built from the results themselves (2026-12-05).
//
// The filter panel used to be chosen from the words typed (lib/searchFilters.ts' keyword groups): a search the groups
// didn't know ("earrings") got the apparel list, so a buyer looking at earrings was offered Fabric, GSM and Fit, and
// several facets ("T-Shirt Type", "Material", "Wash", …) had no column behind them and narrowed the list by a hash of
// the product id. Now every facet is a question the listings in front of the buyer actually answer:
//
//  - A facet is shown only when the results carry a value for it, and an option only when a result has it, with its
//    count. A facet that can't narrow anything (one option every result has) is left out.
//  - The category's own questions (Jewellery's Type and Material, a fabric's Knit Type, …) come from the listings'
//    `attributes`, labelled and ordered as the listing form asks them (the vocabulary super admins edit).
//  - Which category's questions: the categories the buyer picked, else the category the search names ("Belts"), else
//    the one the ranked results lean to. Results that are only loosely related (trims under an "earrings" search, bags
//    under "Belts") don't bring their questions with them.
//
// JSX-free and without a Supabase import, so `node scripts/search-facets-check.mjs` can run it.
import type { FormField, Vocabulary } from "@/data/sellerCategories";
import { PRODUCT_COLUMN_FIELDS } from "@/lib/formAttributes";
import { genderFromApparel } from "@/lib/apparelGender";
import { unitKey, unitPlural } from "@/lib/moq";
import {
  GSM_BUCKETS, RATING_OPTIONS, SUPPLIER_INDIA, SUPPLIER_INTERNATIONAL,
  gsmBucket, ratingThreshold, type Facet,
} from "@/lib/searchFilters";

/** What a result needs for the facets: a catalogue row (lib/queries/products.ts CatalogueRow) has all of it. */
export interface FacetRow {
  id: string;
  priceValue: number;
  gender?: string | null;
  fabric?: string | null;
  fit?: string | null;
  gsm?: string | null;
  colour?: string | null;
  moqValue?: number | null;
  rating?: number;
  verified?: boolean;
  vendorCountryCode?: string | null;
  pattern?: string[];
  occasion?: string[];
  sizes?: string[];
  neckType?: string | null;
  sleeveType?: string | null;
  collarType?: string | null;
  countryOfOrigin?: string | null;
  waistSizes?: string[];
  lengths?: string[];
  categoryName?: string | null;
  parentCategoryName?: string | null;
  attributes?: Record<string, unknown> | null;
  /** The unit its price and MOQ are in (products.unit). */
  unit?: string | null;
}

export const VERIFIED_OPTION = "TrustedSEAL Verified";
const ATTR = "attr.";

/** A value the listing left empty: blank, or the mapping's "—" placeholder. */
const known = (v: string | null | undefined): v is string => Boolean(v && v.trim() && v.trim() !== "—");
const one = (v: string | null | undefined) => (known(v) ? [v.trim()] : []);
const many = (v: string[] | null | undefined) => (v ?? []).filter(known).map((s) => s.trim());

const titleWords = (s: string) => s.replace(/\b([a-z])/g, (_, c: string) => c.toUpperCase());

/** "Silver, gold" → ["Silver", "Gold"]: products.colour is typed text, often several colours in one. */
export function colourTokens(colour: string | null | undefined): string[] {
  if (!known(colour)) return [];
  return Array.from(new Set(
    colour.split(/,|\/|&|\+|\band\b/i).map((s) => s.trim()).filter(Boolean).map((s) => titleWords(s.toLowerCase())),
  ));
}

/** An attribute answer as option values: a select's string, a multiselect's list. Numbers and ticks aren't options. */
export function attributeValues(v: unknown): string[] {
  if (Array.isArray(v)) return Array.from(new Set(v.map((x) => String(x ?? "").trim()).filter(Boolean)));
  if (typeof v === "string") return v.trim() ? [v.trim()] : [];
  return [];
}

/**
 * MOQ ranges, counted in the listing's own unit (2026-12-05, analysis F4): they said "pcs" for fabric sold by the metre
 * and chemicals by the kg. Each unit in focus gets its own MOQ filter, its unit under the name.
 */
// A link saved before (?f={"moq":["Up to 50 pcs"]}) names a filter that no longer exists, so its pick is let go.
export const MOQ_RANGES = ["Up to 50", "50 – 100", "100 – 500", "500+"];
export const moqRange = (n: number) => (n <= 50 ? MOQ_RANGES[0] : n <= 100 ? MOQ_RANGES[1] : n <= 500 ? MOQ_RANGES[2] : MOQ_RANGES[3]);

const isInternational = (code: string | null | undefined) => !!code && code !== "IN";

/**
 * A listing's genders: the column, and every answer to the apparel form's multi-choice Gender (`apparelGender`, kept in
 * attributes), in the column's words. A tee ticked Men and Women is found by a Men pick and a Women pick
 * (lib/apparelGender.ts; analysis F6, 2026-12-05).
 */
function genders(p: FacetRow): string[] {
  const out = new Set(one(p.gender));
  const answers = attributeValues(p.attributes?.apparelGender);
  for (const a of answers) {
    const g = genderFromApparel([a]);
    if (g) out.add(g);
  }
  return [...out];
}

/** The values a result has for a chip facet. A pick matches a result that has any of the picked values. */
export function facetValues(p: FacetRow, f: Facet): string[] {
  switch (f.field) {
    case "gender": return genders(p);
    case "fabric": return one(p.fabric);
    case "fit": return one(p.fit);
    case "gsm": return known(p.gsm) && (parseInt(p.gsm, 10) || 0) > 0 ? [gsmBucket(p.gsm)] : [];
    case "colour": return colourTokens(p.colour);
    case "moq":
      if (p.moqValue == null) return [];
      if (f.moqUnit !== undefined && (unitKey(p.unit) ?? "") !== f.moqUnit) return [];
      return [moqRange(p.moqValue)];
    case "rating": return RATING_OPTIONS.filter((o) => (p.rating ?? 0) >= ratingThreshold(o));
    case "verified": return p.verified ? [VERIFIED_OPTION] : [];
    case "supplier": return [isInternational(p.vendorCountryCode) ? SUPPLIER_INTERNATIONAL : SUPPLIER_INDIA];
    case "pattern": return many(p.pattern);
    case "occasion": return many(p.occasion);
    case "sizes": return many(p.sizes);
    case "waist": return many(p.waistSizes);
    case "lengths": return many(p.lengths);
    case "neckType": return one(p.neckType);
    case "sleeveType": return one(p.sleeveType);
    case "collarType": return one(p.collarType);
    case "countryOfOrigin": return one(p.countryOfOrigin);
    // Selecting a parent taxonomy row keeps everything beneath it.
    case "category": return [p.categoryName, p.parentCategoryName].filter(known).map((s) => s.trim());
    case "attribute":
      if (!f.attrKey || (f.catNames && !f.catNames.includes(p.categoryName ?? "") && !f.catNames.includes(p.parentCategoryName ?? ""))) return [];
      return attributeValues(p.attributes?.[f.attrKey]);
    default: return [];
  }
}

/** Does a result pass one facet's pick? No pick passes everything. */
export function matchFacet(p: FacetRow, f: Facet, picked?: string[]): boolean {
  if (!picked || picked.length === 0) return true;
  if (f.field === "attribute" && f.kind === "range") {
    if (!f.attrKey || (f.catNames && !f.catNames.includes(p.categoryName ?? "") && !f.catNames.includes(p.parentCategoryName ?? ""))) return false;
    const v = answerNumber(p.attributes?.[f.attrKey]);
    return v != null && v >= Number(picked[0]) && v <= Number(picked[1]);
  }
  if (f.field === "price") {
    const min = Number(picked[0]);
    const max = Number(picked[1]);
    // A listing without a price isn't in any price range (it would read as ₹0).
    return p.priceValue > 0 && p.priceValue >= min && p.priceValue <= max;
  }
  // Single-select facets that mean "at least": the lowest threshold picked.
  if (f.field === "rating") return (p.rating ?? 0) >= Math.min(...picked.map(ratingThreshold));
  return facetValues(p, f).some((v) => picked.includes(v));
}

// ── The listing form's questions ─────────────────────────────

/** The form's questions for listings filed under `name` (a category's or sub-category's name), sub-category first. */
function formFieldsFor(name: string, vocab: Vocabulary): { field: FormField; sub: string | null; base: boolean }[] {
  const out: { field: FormField; sub: string | null; base: boolean }[] = [];
  const n = name.trim().toLowerCase();
  for (const cat of vocab.categories) {
    const sub = cat.subCategories.find((s) => s.name.trim().toLowerCase() === n);
    const own = cat.name.trim().toLowerCase() === n;
    if (!sub && !own) continue;
    for (const field of sub?.fields ?? []) out.push({ field, sub: sub!.name, base: false });
    for (const field of cat.commonFields ?? []) {
      if (!sub || !field.appliesTo || field.appliesTo.includes(sub.id)) out.push({ field, sub: null, base: false });
    }
    for (const field of vocab.baseFields[cat.type] ?? []) out.push({ field, sub: null, base: true });
  }
  return out;
}

/** Every option the form offers for a question id, in the form's order, across all categories. */
function formOptionOrder(fieldId: string, vocab: Vocabulary): Map<string, number> {
  const order = new Map<string, number>();
  const add = (fields: FormField[] | undefined) => {
    for (const f of fields ?? []) {
      if (f.id !== fieldId) continue;
      for (const o of f.options ?? []) if (!order.has(o)) order.set(o, order.size);
    }
  };
  for (const cat of vocab.categories) {
    for (const sub of cat.subCategories) add(sub.fields);
    add(cat.commonFields);
  }
  add(vocab.baseFields.product);
  return order;
}

const CHOICE_TYPES = new Set(["select", "multiselect", "size-selector"]);

/** Every choice question in the form, once per id (a sub-category's wording first). */
function choiceFieldsById(vocab: Vocabulary): FormField[] {
  const byId = new Map<string, FormField>();
  const add = (fields: FormField[] | undefined) => {
    for (const f of fields ?? []) if (CHOICE_TYPES.has(f.type) && !byId.has(f.id)) byId.set(f.id, f);
  };
  // Product categories only: a service's "Volume" (a month's SKUs) isn't a cosmetic's.
  const products = vocab.categories.filter((c) => c.type === "product");
  for (const cat of products) for (const sub of cat.subCategories) add(sub.fields);
  for (const cat of products) add(cat.commonFields);
  return [...byId.values()];
}
/** Kept in attributes but not something to filter by. */
// `apparelGender` is read into the Gender filter (genders()), not offered as a second "Gender".
const NOT_A_FILTER = new Set([...PRODUCT_COLUMN_FIELDS, "sku", "colours", "location", "apparelGender"]);

// ── Which results the questions come from ────────────────────

const leafName = (p: FacetRow) => (known(p.categoryName) ? p.categoryName.trim() : "");

const STOP = new Set(["and", "for", "the", "with", "wear", "set", "sets", "mens", "men", "womens", "women", "kids", "kid"]);
/** "Men's T-Shirts" → ["tshirt"]: lower case, hyphens joined, plurals cut, filler words dropped. */
export function nameTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/(\w)-(\w)/g, "$1$2")
    .split(/[^a-z0-9]+/)
    .map((w) => (/(ss|us)$/.test(w) ? w : /(ches|shes|sses|xes|zes)$/.test(w) ? w.slice(0, -2) : w.endsWith("s") ? w.slice(0, -1) : w))
    .filter((w) => w.length >= 3 && !STOP.has(w));
}

/**
 * Category names among the results that the search names: every word of it in the name ("Caps & Hats", "T-Shirts" in
 * "Men's T-Shirts"), else every word of one alternative of a "/" or "," label ("Tops / Blouses / Shirts"). "&" joins
 * one thing's words, never alternatives: "Eye & Brow Products" must not name "Hook & Eye".
 */
function namedLeaves(query: string, leaves: string[]): string[] {
  const covers = (words: string[]) => leaves.filter((leaf) => {
    const have = new Set(nameTokens(leaf));
    return words.every((w) => have.has(w));
  });
  const whole = nameTokens(query);
  if (!whole.length) return [];
  const all = covers(whole);
  if (all.length) return all;
  const alternatives = query.split(/\/|,|\bor\b/i).map(nameTokens).filter((t) => t.length > 0);
  if (alternatives.length < 2) return [];
  return [...new Set(alternatives.flatMap(covers))];
}

/** A service's or freelancer's category (the form's seller type): not what a product search is for. */
function isServiceLeaf(name: string, vocab: Vocabulary | undefined): boolean {
  if (!vocab) return false;
  const n = name.trim().toLowerCase();
  const cat = vocab.categories.find((c) => c.name.trim().toLowerCase() === n || c.subCategories.some((s) => s.name.trim().toLowerCase() === n));
  return cat ? cat.type !== "product" : false;
}

/**
 * The results whose questions the panel asks: the category the search is for.
 *  - Categories picked: the results in them.
 *  - A typed search that names a category among the results ("Belts", "T-Shirts", "Fabrics"): the results in it.
 *  - Otherwise the exact category the ranked results lean to: each result weighs 1 / √(1 + its place) over the first
 *    24, so one odd first result can't decide alone, and categories within 60% of the leader join it.
 *  - Browsing everything: none in particular (null), so no category's own questions are asked.
 */
export function focusRows(
  rows: FacetRow[], opts: { ranked: boolean; picked?: string[]; query?: string; vocab?: Vocabulary },
): FacetRow[] | null {
  const picked = opts.picked?.filter(Boolean) ?? [];
  if (picked.length) {
    const inPicked = rows.filter((p) => picked.includes(p.categoryName ?? "") || picked.includes(p.parentCategoryName ?? ""));
    return inPicked.length ? inPicked : null;
  }
  if (!opts.ranked || rows.length === 0) return null;
  // Service and freelancer listings come up in product searches; while products are there, they decide.
  const allLeaves = [...new Set(rows.map(leafName).filter(Boolean))];
  const productLeaves = allLeaves.filter((l) => !isServiceLeaf(l, opts.vocab));
  const leaves = productLeaves.length ? productLeaves : allLeaves;
  const eligible = new Set(leaves);
  const named = new Set(namedLeaves(opts.query ?? "", leaves));
  if (named.size) return rows.filter((p) => named.has(leafName(p)));
  const score = new Map<string, number>();
  rows.slice(0, 24).forEach((p, i) => {
    const t = leafName(p);
    if (t && eligible.has(t)) score.set(t, (score.get(t) ?? 0) + 1 / Math.sqrt(1 + i));
  });
  const best = Math.max(0, ...score.values());
  if (best === 0) return null;
  const lead = new Set([...score].filter(([, s]) => s >= best * 0.6).map(([t]) => t));
  return rows.filter((p) => lead.has(leafName(p)));
}

// ── A category's own questions as filters ─────────────────────

const FILTER_KINDS = new Set([...CHOICE_TYPES, "number"]);

/** The first number in an answer ("140", "25 %", "300 TC"), or null. */
export function answerNumber(v: unknown): number | null {
  const m = String(Array.isArray(v) ? v[0] ?? "" : v ?? "").match(/\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : null;
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/**
 * The questions of the categories in focus, as filters. One filter per question, unless the categories in focus ask the
 * same question differently (analysis F5, 2026-12-05): a hang tag's "Finish" (Matte, Gloss, Foil) and a fabric's
 * (Bio-washed, Peach) are then two filters, "Finish · Hang Tags" and "Finish · Woven Fabrics", each over its own
 * listings. A number question (weight, thread count, stretch %) is a range, when its answers differ.
 */
function categoryQuestionFacets(focus: FacetRow[], vocab: Vocabulary, seen: Set<string>): Facet[] {
  // Each listing's form: its category's, else its parent's; a listing in neither (a buyer-side category) has none.
  const groups = new Map<string, { rows: FacetRow[]; fields: { field: FormField; sub: string | null }[] }>();
  const formless: FacetRow[] = [];
  for (const p of focus) {
    const name = [p.categoryName, p.parentCategoryName].find((n) => known(n) && formFieldsFor(n, vocab).length > 0);
    if (!name) { formless.push(p); continue; }
    const g = groups.get(name) ?? { rows: [], fields: formFieldsFor(name, vocab).filter((x) => !x.base) };
    g.rows.push(p);
    groups.set(name, g);
  }
  // Per question: its variants (wording and options), each with the categories that ask it that way and their listings.
  type Variant = { field: FormField; sub: string | null; names: Set<string>; rows: FacetRow[] };
  const variants = new Map<string, Map<string, Variant>>();
  for (const [name, g] of [...groups].sort((a, b) => b[1].rows.length - a[1].rows.length)) {
    // Two form categories can have a sub-category of one name ("Dyes"): its question once, the first form's.
    const asked = new Set<string>();
    for (const { field, sub } of g.fields) {
      if (asked.has(field.id)) continue;
      asked.add(field.id);
      if (NOT_A_FILTER.has(field.id) || !FILTER_KINDS.has(field.type)) continue;
      const sig = `${field.type}|${JSON.stringify(field.options ?? [])}`;
      const byKey = variants.get(field.id) ?? new Map<string, Variant>();
      const v = byKey.get(sig) ?? { field, sub, names: new Set<string>(), rows: [] };
      v.names.add(name);
      v.rows.push(...g.rows);
      byKey.set(sig, v);
      variants.set(field.id, byKey);
    }
  }
  const out: Facet[] = [];
  for (const [key, byKey] of variants) {
    if (seen.has(key)) continue;
    // Only variants some listing answers count: an unanswered wording mustn't split the filter.
    const answered = [...byKey.values()].filter((v) => v.rows.some((p) => attributeValues(p.attributes?.[key]).length > 0));
    if (!answered.length) continue;
    seen.add(key);
    const split = answered.length > 1;
    for (const v of answered) {
      const subName = v.sub ?? [...v.names][0];
      // "Type" alone says nothing beside the other facets: "Jewellery type" (when only Jewellery asks it this way).
      const base = /^type$/i.test(v.field.label.trim()) && subName && !split && v.names.size <= 1 ? `${subName} type` : v.field.label;
      const label = split ? `${v.field.label} · ${subName}` : base;
      const id = ATTR + key + (split ? `.${slug(subName)}` : "");
      // Over the listings of the categories that ask it this way: another category's typed answer under the same key
      // (washing chemicals type "Application" as text) is not an option of this one.
      const catNames = groups.size > 1 ? [...v.names] : undefined;
      if (v.field.type === "number") {
        const nums = v.rows.map((p) => answerNumber(p.attributes?.[key])).filter((n): n is number => n != null);
        if (new Set(nums).size < 2) continue;
        const lo = Math.min(...nums), hi = Math.max(...nums);
        const span = hi - lo;
        const step = span <= 10 ? 0.5 : span <= 100 ? 1 : span <= 1000 ? 5 : 50;
        out.push({ id, label, field: "attribute", attrKey: key, kind: "range", options: [], catNames, unit: v.field.unit,
                   min: Math.floor(lo / step) * step, max: Math.ceil(hi / step) * step, step });
      } else {
        out.push({ id, label, field: "attribute", attrKey: key, options: v.field.options ?? [], catNames });
      }
    }
  }
  // A listing in a category whose name the form doesn't use (the buyer-side "T-shirts/Tops" beside the form's "Men's
  // T-Shirts") still has its answers: an answered key that is a choice question of a product category, under it.
  const formlessKeys = new Set(formless.flatMap((p) => Object.keys(p.attributes ?? {})));
  for (const field of choiceFieldsById(vocab)) {
    if (!formlessKeys.has(field.id) || seen.has(field.id) || NOT_A_FILTER.has(field.id)) continue;
    seen.add(field.id);
    out.push({ id: ATTR + field.id, label: field.label, field: "attribute", attrKey: field.id, options: field.options ?? [] });
  }
  return out;
}

// ── Building the panel ───────────────────────────────────────

const COLUMN_FACETS: { id: string; label: string; field: Facet["field"]; formId?: string; hint?: string; options?: string[] }[] = [
  { id: "fabric", label: "Fabric", field: "fabric", formId: "fabric" },
  { id: "fit", label: "Fit", field: "fit", formId: "fit" },
  { id: "gsm", label: "GSM (fabric weight)", field: "gsm", hint: "Higher GSM = heavier fabric", options: GSM_BUCKETS },
  { id: "pattern", label: "Pattern", field: "pattern", formId: "pattern" },
  { id: "occasion", label: "Occasion", field: "occasion", formId: "occasion" },
  { id: "neck", label: "Neck Type", field: "neckType", formId: "neckType" },
  { id: "sleeve", label: "Sleeve", field: "sleeveType", formId: "sleeveType" },
  { id: "collar", label: "Collar", field: "collarType", formId: "collarType" },
  { id: "sizes", label: "Size", field: "sizes", formId: "sizes" },
  { id: "waist", label: "Waist Size", field: "waist", formId: "waistSizes" },
  { id: "inseam", label: "Length (inseam)", field: "lengths", formId: "lengths" },
  { id: "colour", label: "Colour", field: "colour" },
];

export interface ResultFacetsInput {
  /** Every result loaded (search: the ranked answer; browsing: the pages read so far), in their order. */
  rows: FacetRow[];
  /** The buyer's picks, by facet id. */
  selections: Record<string, string[]>;
  /** The listing form's questions (useVocabulary()), or the code list. */
  vocab: Vocabulary;
  /** A typed search: the rows are in relevance order. */
  ranked: boolean;
  /** The query names a gender ("mens shorts"): Gender is a hidden pre-scope, not a facet to show. */
  impliedGender?: boolean;
  /** What was typed: a category it names decides whose questions are asked. */
  query?: string;
}

/**
 * The filter panel for these results. Chip facets carry `optionCounts`: how many results each option would leave,
 * counted against every OTHER facet's picks, so a number says what picking it returns.
 */
export function buildResultFacets({ rows, selections, vocab, ranked, impliedGender, query }: ResultFacetsInput): Facet[] {
  const focus = focusRows(rows, { ranked, picked: selections.category, query, vocab });
  const core = focus ?? rows;

  // Price: always, its slider fitted to the results.
  const prices = rows.map((p) => p.priceValue).filter((n) => n > 0);
  const lo = prices.length ? Math.min(...prices) : 0;
  const hi = prices.length ? Math.max(...prices) : 2000;
  const span = hi - lo;
  const step = span <= 20 ? 0.5 : span <= 200 ? 5 : span <= 2000 ? 10 : 50;
  const min = Math.floor(lo / step) * step;
  const max = Math.max(min + step, Math.ceil(hi / step) * step);
  // Prices are per each listing's own unit: say which, or that they differ (analysis F4).
  const priceUnits = new Set(core.filter((p) => p.priceValue > 0).map((p) => unitKey(p.unit) ?? ""));
  const priceHint = priceUnits.size === 1 ? ([...priceUnits][0] ? `₹ per ${[...priceUnits][0]}` : undefined)
    : priceUnits.size > 1 ? "Per each listing's own unit" : undefined;
  const price: Facet = { id: "price", label: "Price", field: "price", kind: "range", min, max, step, options: [], hint: priceHint };

  // The category's own questions, from the listings' attributes.
  const attrFacets: Facet[] = [];
  const baseAttrFacets: Facet[] = [];
  const seen = new Set<string>();
  const addBase = (field: FormField) => {
    if (seen.has(field.id) || NOT_A_FILTER.has(field.id) || !CHOICE_TYPES.has(field.type)) return;
    seen.add(field.id);
    baseAttrFacets.push({ id: ATTR + field.id, label: field.label, field: "attribute", attrKey: field.id, options: field.options ?? [] });
  };
  // Lead time and certifications are every product's questions: asked whatever the focus.
  for (const field of vocab.baseFields.product ?? []) addBase(field);
  if (focus) attrFacets.push(...categoryQuestionFacets(focus, vocab, seen));

  const columnFacets: Facet[] = COLUMN_FACETS.map((c) => ({
    id: c.id, label: c.label, field: c.field, hint: c.hint,
    options: c.options ?? (c.formId ? [...formOptionOrder(c.formId, vocab).keys()] : []),
  }));

  const gender: Facet = {
    id: "gender", label: "Gender / Age", field: "gender", options: ["Men", "Women", "Kids", "Unisex"], hidden: impliedGender,
  };
  const category: Facet = { id: "category", label: "Category", field: "category", options: [] };
  // One MOQ filter per unit the listings in focus count in, the two most common.
  const moqUnitCount = new Map<string, number>();
  for (const p of core) if (p.moqValue != null) moqUnitCount.set(unitKey(p.unit) ?? "", (moqUnitCount.get(unitKey(p.unit) ?? "") ?? 0) + 1);
  const moqFacets: Facet[] = [...moqUnitCount].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([u]) => ({
    id: u ? `moq.${u}` : "moq", label: "Minimum Order (MOQ)", field: "moq", moqUnit: u, options: MOQ_RANGES,
    hint: u ? unitPlural(u) : undefined,
  }));
  const origin: Facet = {
    id: "origin", label: "Country of Origin", field: "countryOfOrigin",
    options: [...formOptionOrder("originCountry", vocab).keys()],
  };
  const rating: Facet = { id: "rating", label: "Vendor Rating", field: "rating", multi: false, options: RATING_OPTIONS };
  const verified: Facet = { id: "verified", label: "Vendor", field: "verified", options: [VERIFIED_OPTION] };
  const supplier: Facet = {
    id: "supplier", label: "Supplier location", field: "supplier", multi: false,
    options: [SUPPLIER_INDIA, SUPPLIER_INTERNATIONAL],
  };

  const all: Facet[] = [
    gender, category, ...attrFacets, ...columnFacets, price, ...moqFacets, ...baseAttrFacets, origin, rating, verified, supplier,
  ];

  // Counts: each facet against the results every other facet's picks leave.
  const others = (f: Facet) => rows.filter((p) => all.every((g) => g === f || matchFacet(p, g, selections[g.id])));
  const out: Facet[] = [];
  for (const f of all) {
    if (f.kind === "range") {
      if (f.field !== "price" || prices.length) out.push(f);
      continue;
    }
    const picked = selections[f.id] ?? [];
    // Supplier location is decided by the database while browsing, so what has loaded can't say which side exists.
    if (f.field === "supplier") { out.push(f); continue; }

    const presentIn = (list: FacetRow[]) => {
      const counts = new Map<string, number>();
      for (const p of list) for (const v of facetValues(p, f)) counts.set(v, (counts.get(v) ?? 0) + 1);
      return counts;
    };
    // An option is offered when a result in focus has it (the category list: any result), or it is picked.
    const offered = presentIn(f.field === "category" ? rows : core);
    for (const v of picked) if (!offered.has(v)) offered.set(v, 0);
    if (offered.size === 0) continue;
    // One option is no choice ("Lead time: 15-30 days"): left out, except the seal, whose one option is a real
    // yes-or-no, when some results don't have it.
    if (!picked.length && offered.size === 1) {
      const [only] = offered.keys();
      if (f.field !== "verified" || rows.every((p) => facetValues(p, f).includes(only))) continue;
    }

    const counts = presentIn(others(f));
    // An option the other picks leave nothing for is left out, unless it is picked.
    for (const v of [...offered.keys()]) if (!counts.get(v) && !picked.includes(v)) offered.delete(v);
    if (offered.size === 0) continue;
    if (!picked.length && offered.size === 1 && f.field !== "verified") continue;
    const optionCounts: Record<string, number> = {};
    for (const v of offered.keys()) optionCounts[v] = counts.get(v) ?? 0;

    // Order: the form's (or the facet's fixed buckets'), then by count, then by name. Categories: by count.
    const fixed = new Map(f.field === "category" ? [] : f.options.map((o, i) => [o, i] as const));
    const options = [...offered.keys()].sort((a, b) => {
      const ia = fixed.get(a), ib = fixed.get(b);
      if (ia !== undefined || ib !== undefined) return (ia ?? Infinity) - (ib ?? Infinity);
      return (offered.get(b)! - offered.get(a)!) || a.localeCompare(b);
    });
    // The category list stays short: its 12 biggest, and anything picked.
    const trimmed = f.field === "category"
      ? options.filter((o, i) => i < 12 || picked.includes(o))
      : options;
    out.push({ ...f, options: trimmed, optionCounts });
  }
  return out;
}
