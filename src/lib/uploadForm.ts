// The Upload form's rules that don't need React (Seller Home audit SH-054, SH-058, SH-060, SH-061; 2026-11-17).
// Pure, so scripts/upload-form-check.mjs runs them.

/** Listing photos the bucket stores and every browser shows. BMP, TIFF and SVG passed `image/*` and the bucket refused them. */
export const LISTING_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const LISTING_PHOTO_ACCEPT = LISTING_PHOTO_TYPES.join(",");
/** The longest side of a listing photo once shrunk in the browser, as for every other upload (SH-061). */
export const LISTING_PHOTO_MAX_SIDE = 1600;

export const isListingPhotoType = (type: string) => (LISTING_PHOTO_TYPES as readonly string[]).includes(type);

type Value = string | string[] | undefined;

/** A form answer counts when it has text, or a list with something in it. */
export function isAnswered(v: Value): boolean {
  if (Array.isArray(v)) return v.some((x) => String(x).trim() !== "");
  return typeof v === "string" && v.trim() !== "";
}

/**
 * What a listing can't do without (Mitra, 2026-12-20: "in upload product only the product picture and the name are
 * important"): the name to go past Details, and for a product one photo to publish. The price, the sub-category and
 * every category question can be added later from Edit; a draft may leave the photo too.
 */
export function missingRequired(
  step: string,
  have: { productName: string; photos: number; publishing: boolean; isProduct: boolean },
): string[] {
  if (step === "details") return have.productName.trim() ? [] : ["Product name"];
  if (step === "images" && have.publishing && have.isProduct && have.photos === 0) return ["Product photo"];
  return [];
}

/** How many of these questions have an answer, for a closed section's "3 added". An unticked box isn't one. */
export function answeredCount(fields: { id: string }[], values: Record<string, Value>): number {
  return fields.filter((f) => isAnswered(values[f.id]) && values[f.id] !== "false").length;
}

/** "Bag Type", "Bag Type and Material", "Bag Type, Material and MOQ". */
export function listOf(labels: string[]): string {
  if (labels.length <= 1) return labels[0] ?? "";
  return `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`;
}

/** What is kept of an unfinished new listing across a refresh (SH-060). Photos, videos and PDFs can't be kept. */
export interface UploadDraft {
  v: 1;
  selectedCategory: string | null;
  selectedSubCategory: string | null;
  selectedSubType: string | null;
  formValues: Record<string, string | string[]>;
  productName: string;
  productDescription: string;
  sku: string;
  price: string;
  unit: string;
  customizationAvailable: boolean;
}

export const uploadDraftKey = (userId: string) => `cosora.upload.draft.${userId}`;

export function draftHasAnswers(d: UploadDraft | null): boolean {
  if (!d) return false;
  return Boolean(d.selectedCategory || d.productName.trim() || d.productDescription.trim() || d.price.trim()
    || Object.values(d.formValues).some((v) => isAnswered(v)));
}

/** A stored draft, or null when there is none or it isn't one of ours. */
export function parseUploadDraft(raw: string | null): UploadDraft | null {
  if (!raw) return null;
  try {
    const d = JSON.parse(raw) as Partial<UploadDraft>;
    if (d?.v !== 1 || typeof d.formValues !== "object" || d.formValues === null) return null;
    return {
      v: 1,
      selectedCategory: typeof d.selectedCategory === "string" ? d.selectedCategory : null,
      selectedSubCategory: typeof d.selectedSubCategory === "string" ? d.selectedSubCategory : null,
      selectedSubType: typeof d.selectedSubType === "string" ? d.selectedSubType : null,
      formValues: d.formValues as Record<string, string | string[]>,
      productName: String(d.productName ?? ""),
      productDescription: String(d.productDescription ?? ""),
      sku: String(d.sku ?? ""),
      price: String(d.price ?? ""),
      unit: String(d.unit ?? ""),
      customizationAvailable: d.customizationAvailable === true,
    };
  } catch {
    return null;
  }
}

// ── Upload QA fixes (2026-12-16; documentation/upload-qa-fixes-plan-2026-12-16.md) ──

type Asked = { id: string; label: string; type?: string; options?: string[]; required?: boolean };

/**
 * Where each question is asked (M3): a required category-level question goes in Details with the sub-category's, so it
 * is seen and checked; the collapsed Optional box keeps only optional ones. "Brand Name *" sat in Optional, unchecked.
 */
export function splitAsked<T extends Asked>(dynamic: T[], optional: T[]): { details: T[]; optional: T[] } {
  return { details: [...dynamic, ...optional.filter((f) => f.required)], optional: optional.filter((f) => !f.required) };
}

/** The words two answers share once case, punctuation and the item's own name ("T-Shirt", "Bag") are set aside. */
const typeWord = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]/g, "").replace(/(tshirt|button|zipper|bag|dress|jeans|denim|label|weave)s?$/, "");

/**
 * The Details answer a "product type" picked on the sub-category step means (M9): the one select question with an option
 * that names the same thing ("Tote Bag" → Bag Type "Tote"), or null when no question asks it (then the type is kept on its
 * own). Picking a type fills that answer. The type is stored as well only when it says more than the answer ("Bridal
 * Lehenga" for Lehenga) and the answer still agrees with it, so the two can't disagree (keepSubType).
 */
export function subTypeAnswer(fields: Asked[], subType: string | null | undefined): { key: string; option: string; exact: boolean } | null {
  if (!subType) return null;
  const want = typeWord(subType);
  if (!want) return null;
  for (const f of fields) {
    if (f.type !== "select" || !f.options?.length) continue;
    const exact = f.options.find((o) => typeWord(o) === want);
    if (exact) return { key: f.id, option: exact, exact: true };
  }
  for (const f of fields) {
    if (f.type !== "select" || !f.options?.length) continue;
    const near = f.options.find((o) => { const w = typeWord(o); return w.length >= 3 && (w.includes(want) || want.includes(w)); });
    if (near) return { key: f.id, option: near, exact: false };
  }
  return null;
}

export interface UnitOption { value: string; label: string }
const U = (value: string, label: string): UnitOption => ({ value, label });
const PER = {
  yard: U("yard", "Per Yard"), meter: U("meter", "Per Meter"), kg: U("kg", "Per Kilogram"), piece: U("piece", "Per Piece"),
  dozen: U("dozen", "Per Dozen"), set: U("set", "Per Set"), pair: U("pair", "Per Pair"), litre: U("litre", "Per Litre"),
  cone: U("cone", "Per Cone"), roll: U("roll", "Per Roll"), carton: U("carton", "Per Carton"), pack: U("pack", "Per Pack"),
  project: U("project", "Per Project"), hour: U("hour", "Per Hour"), day: U("day", "Per Day"), month: U("month", "Per Month"),
};
/**
 * The price units a category is sold in (M6). Before 2026-12-16 every product was offered yard / meter / kg / piece /
 * dozen / set: no litre for cosmetics or chemicals, no pair for footwear, no cone or roll for thread and tapes.
 * `moqWithUnit()` and `public.moq_text()` know every one of them.
 */
const UNITS_BY_CATEGORY: Record<string, UnitOption[]> = {
  "fashion-accessories": [PER.piece, PER.pair, PER.dozen, PER.set, PER.pack],
  "raw-materials": [PER.meter, PER.yard, PER.kg, PER.roll, PER.cone, PER.piece],
  "trims-accessories": [PER.piece, PER.dozen, PER.pack, PER.meter, PER.roll, PER.kg],
  "labels-tags": [PER.piece, PER.pack, PER.roll],
  "packaging": [PER.piece, PER.pack, PER.carton, PER.roll, PER.kg],
  "apparel-home": [PER.piece, PER.dozen, PER.set, PER.pair, PER.pack],
  "machinery-equipment": [PER.piece, PER.set],
  "chemicals-dyes": [PER.kg, PER.litre],
  "cosmetics-beauty": [PER.piece, PER.dozen, PER.pack, PER.litre, PER.kg],
};
const PRODUCT_UNITS = [PER.yard, PER.meter, PER.kg, PER.piece, PER.dozen, PER.set];
const SERVICE_UNITS = [PER.project, PER.hour, PER.day, PER.month, PER.piece];
const FREELANCER_UNITS = [PER.hour, PER.day, PER.project, PER.month];

/** The unit choices for a listing; a unit the listing already has stays offered (edit). */
export function unitOptionsFor(categoryId: string | null | undefined, type: string | null | undefined, current?: string | null): UnitOption[] {
  const base = type === "service" ? SERVICE_UNITS : type === "freelancer" ? FREELANCER_UNITS
    : (categoryId && UNITS_BY_CATEGORY[categoryId]) || PRODUCT_UNITS;
  const cur = current?.trim();
  if (!cur || base.some((u) => u.value === cur)) return base;
  const known = Object.values(PER).find((u) => u.value === cur);
  return [...base, known ?? U(cur, cur)];
}

/** Whether a picked type is kept beside the answers (M9): when no question asks it, or it says more than an answer that still agrees. */
export function keepSubType(fields: Asked[], subType: string | null | undefined, values: Record<string, Value>): boolean {
  if (!subType) return false;
  const hit = subTypeAnswer(fields, subType);
  return !hit || (!hit.exact && values[hit.key] === hit.option);
}

/**
 * The listing name's example, by category (upload QA L7, 2026-12-16): every product category was shown "e.g., Premium
 * Cotton Blend Fabric", a machine and a face serum included. Listed in external-strings.json (computed) for translation.
 */
const NAME_EXAMPLES: Record<string, string> = {
  "fashion-accessories": "e.g., Canvas tote bag with zip pocket",
  "raw-materials": "e.g., 180 GSM cotton single jersey",
  "trims-accessories": "e.g., 4-hole polyester buttons, 18L",
  "labels-tags": "e.g., Damask woven labels, centre fold",
  "packaging": "e.g., Printed LDPE polybags with zip lock",
  "apparel-home": "e.g., Men's 180 GSM cotton crew-neck T-shirt",
  "machinery-equipment": "e.g., Juki DDL-8700 lockstitch machine",
  "chemicals-dyes": "e.g., Reactive dyes for cotton, HE series",
  "cosmetics-beauty": "e.g., Vitamin C face serum, 30 ml",
};
export function nameExampleFor(categoryId: string | null | undefined, type: string | null | undefined): string {
  if (type === "service") return "e.g., Premium Screen Printing Services";
  if (type === "freelancer") return "e.g., Senior Fashion Designer";
  return (categoryId && NAME_EXAMPLES[categoryId]) || "e.g., Premium Cotton Blend Fabric";
}
