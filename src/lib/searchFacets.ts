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
    case "attribute": return f.attrKey ? attributeValues(p.attributes?.[f.attrKey]) : [];
    default: return [];
  }
}

/** Does a result pass one facet's pick? No pick passes everything. */
export function matchFacet(p: FacetRow, f: Facet, picked?: string[]): boolean {
  if (!picked || picked.length === 0) return true;
  if (f.field === "price") {
    const min = Number(picked[0]);
    const max = Number(picked[1]);
    return p.priceValue >= min && p.priceValue <= max;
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
  for (const cat of vocab.categories) for (const sub of cat.subCategories) add(sub.fields);
  for (const cat of vocab.categories) add(cat.commonFields);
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
  // Which of the focus's sub-categories ask each question: "Type" is named after its sub-category only when one asks it.
  const askedBy = new Map<string, Set<string>>();
  const focusNames = new Map<string, number>();
  for (const p of focus ?? []) {
    for (const n of [p.categoryName, p.parentCategoryName]) if (known(n)) focusNames.set(n, (focusNames.get(n) ?? 0) + 1);
  }
  for (const name of focusNames.keys()) {
    for (const { field, sub } of formFieldsFor(name, vocab)) {
      if (sub) askedBy.set(field.id, (askedBy.get(field.id) ?? new Set()).add(sub));
    }
  }
  const addAttr = (field: FormField, sub: string | null, base: boolean) => {
    if (seen.has(field.id) || NOT_A_FILTER.has(field.id) || !CHOICE_TYPES.has(field.type)) return;
    seen.add(field.id);
    // "Type" alone says nothing beside the other facets: "Jewellery type", when Jewellery is the one asking.
    const label = /^type$/i.test(field.label.trim()) && sub && (askedBy.get(field.id)?.size ?? 0) <= 1 ? `${sub} type` : field.label;
    const facet: Facet = { id: ATTR + field.id, label, field: "attribute", attrKey: field.id, options: field.options ?? [] };
    (base ? baseAttrFacets : attrFacets).push(facet);
  };
  // Lead time and certifications are every product's questions: asked whatever the focus.
  for (const field of vocab.baseFields.product ?? []) addAttr(field, null, true);
  if (focus) {
    // The most common category's questions first.
    for (const [name] of [...focusNames].sort((a, b) => b[1] - a[1])) {
      for (const { field, sub, base } of formFieldsFor(name, vocab)) if (!base) addAttr(field, sub, false);
    }
    // A category whose name the form doesn't use (the buyer-side "T-shirts/Tops" beside the form's "Men's T-Shirts")
    // still has its answers: an answered key that is a choice question somewhere in the form, under that question.
    const answered = new Set(focus.flatMap((p) => Object.keys(p.attributes ?? {})));
    for (const field of choiceFieldsById(vocab)) if (answered.has(field.id)) addAttr(field, null, false);
  }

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
      if (prices.length) out.push(f);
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
