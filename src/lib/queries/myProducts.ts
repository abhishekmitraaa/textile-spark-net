import sellerNoPhoto from "@/assets/placeholders/portrait-placeholder.svg";
import { useQuery } from "@tanstack/react-query";
import type { Attributes } from "@/lib/formAttributes";
import { supabase } from "@/lib/supabase";
import type { RawImage } from "@/lib/queries/products";

// A seller's own listings, any status, and their editing: Products, Upload, Business Profile, Analytics. Moved out of
// queries/products.ts (2026-12-23), which every buyer page loads with the first script: buyers never need this half,
// and the first load had run 44 bytes over its budget (scripts/perf/budget.json).

/** A seller's listing with no photo shows Cosora's own blank card, never a stock photo (2026-12-14). */
const SELLER_NO_PHOTO = sellerNoPhoto;

// ─────────────────────────────────────────────────────────────
// Vendor side — a vendor's OWN products, any status (RLS lets an owner see
// their draft/under_review/rejected rows that buyers never see).
// ─────────────────────────────────────────────────────────────

export interface VendorProductRow {
  id: string;
  name: string;
  price: string;          // price_value as a plain number string ("289"); "0" when no price is stored
  /** A price is stored (2026-12-14): without one the pages say "Price not set", never "₹0". */
  priced: boolean;
  unit: string;
  image: string;
  /** paused: over the plan's limit, hidden from buyers until the plan allows it again (P4). */
  status: "active" | "draft" | "pending" | "paused" | "rejected";
  /** Paused by the seller, not the plan: marked out of stock (2026-12-23). Shown again with "Show again". */
  outOfStock: boolean;
  /** Cosora's reason, on a rejected listing (shown on Products; the seller is also notified). */
  rejectionReason: string | null;
  /**
   * Cosora's takedown or flag, when there is one (product moderation, released 2026-11-18): removed for good, or a
   * live listing flagged back into review. A plain rejection is `status: "rejected"` with `rejectionReason`.
   */
  moderation: VendorProductModeration | null;
  /** Denormalised category label off the product row. Drives the real
   *  "Views by Category" breakdown on Analytics; null when uncategorised. */
  categoryName: string | null;
  categoryId: string | null;
  views: number;
  inquiries: number;
  profileScore: number;
  productCode: string;
  // Card attributes. /business-profile renders this vendor's own storefront
  // grid from these rows; before, that grid was a six-item demo array.
  currency: string;
  moq: string;
  fabric: string | null;
  gsm: string | null;
  fitType: string | null;
  gender: string | null;
  location: string | null;
  soldCount: number;
  rating: number;
  reviewsCount: number;
  createdAt: string;
}

export interface VendorProductModeration {
  state: "removed" | "flagged";
  reason: string;
}

interface RawMyProduct {
  id: string; name: string; price_value: number | null; status: string; paused_by_seller?: boolean | null;
  rejection_reason: string | null; removed_at: string | null; removed_reason: string | null;
  flagged_at: string | null; flag_reason: string | null;
  enquiries_count: number; views_count: number; description: string | null; fabric: string | null;
  category_name: string | null; category_id: string | null; unit: string | null; currency: string | null; moq: string | null;
  gsm: string | null; fit_type: string | null; gender: string | null; location: string | null;
  sold_count: number | null; rating_avg: number | null; reviews_count: number | null; created_at: string;
  product_images: RawImage[] | null;
}

// DB status → the UI states the vendor Products page renders.
function toUiStatus(s: string): VendorProductRow["status"] {
  if (s === "live") return "active";
  if (s === "under_review") return "pending";
  if (s === "paused") return "paused";
  // Rejected is its own state (2026-10-21): it rendered as "Draft", so a seller never learned Cosora had
  // turned the listing down, or why.
  if (s === "rejected") return "rejected";
  return "draft";
}

// Cosora's takedown or flag. A removal is a rejected row with removed_at; the guard trigger keeps it frozen, so the
// page offers no Edit. A plain rejection is the "rejected" status with its reason (rejectionReason).
function moderationOf(p: RawMyProduct): VendorProductModeration | null {
  if (p.removed_at && p.removed_reason) return { state: "removed", reason: p.removed_reason };
  if (p.flagged_at && p.flag_reason) return { state: "flagged", reason: p.flag_reason };
  return null;
}

// Rough listing-completeness score (mirrors the "Profile Score" idea) so the
// bar reflects real data instead of a hardcoded number.
function completeness(p: RawMyProduct): number {
  let s = 0;
  if (p.name) s += 20;
  if (p.price_value != null) s += 20;
  if ((p.product_images?.length ?? 0) > 0) s += 20;
  if (p.description) s += 20;
  if (p.fabric) s += 20;
  return s;
}

/** A listing's selling unit as one word, singular and lower-case: "pieces" and a blank are both "piece" (SH-064). */
const UNIT_SINGULAR: Record<string, string> = {
  pieces: "piece", pcs: "piece", pc: "piece", sets: "set", metres: "metre", meters: "metre", meter: "metre",
  kgs: "kg", dozens: "dozen", yards: "yard", rolls: "roll", pairs: "pair",
};
export function sellingUnit(unit: string | null | undefined): string {
  const u = (unit ?? "").trim().toLowerCase();
  if (!u) return "piece";
  return UNIT_SINGULAR[u] ?? u;
}

async function fetchMyProducts(vendorId: string): Promise<VendorProductRow[]> {
  const { data, error } = await supabase
    .from("products")
    .select("id, name, price_value, status, paused_by_seller, rejection_reason, removed_at, removed_reason, flagged_at, flag_reason, enquiries_count, views_count, description, fabric, category_name, category_id, unit, currency, moq, gsm, fit_type, gender, location, sold_count, rating_avg, reviews_count, created_at, product_images ( url, position )")
    .eq("vendor_id", vendorId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  const rows = (data ?? []) as unknown as RawMyProduct[];
  return rows.map((p) => {
    const img = [...(p.product_images ?? [])].sort((a, b) => a.position - b.position)[0]?.url ?? SELLER_NO_PHOTO;
    return {
      id: p.id,
      name: p.name,
      // Paise kept (SH-064): "₹450.75", never rounded to "₹451".
      price: p.price_value != null ? String(Number(p.price_value)) : "0",
      priced: p.price_value != null,
      // One word for one unit (SH-064): "per piece", whether the row says "pieces", "Piece" or nothing.
      unit: sellingUnit(p.unit),
      image: img,
      status: toUiStatus(p.status),
      outOfStock: p.status === "paused" && Boolean(p.paused_by_seller),
      rejectionReason: p.status === "rejected" ? p.rejection_reason : null,
      moderation: moderationOf(p),
      categoryName: p.category_name,
      categoryId: p.category_id,
      views: p.views_count ?? 0,
      inquiries: p.enquiries_count,
      profileScore: completeness(p),
      productCode: `CSR-${p.id.slice(0, 4).toUpperCase()}`,
      currency: p.currency ?? "₹",
      moq: p.moq?.trim() || "Not specified",
      fabric: p.fabric,
      gsm: p.gsm,
      fitType: p.fit_type,
      gender: p.gender,
      location: p.location,
      soldCount: p.sold_count ?? 0,
      rating: Number(p.rating_avg ?? 0),
      reviewsCount: p.reviews_count ?? 0,
      createdAt: p.created_at,
    };
  });
}

export function useMyProducts(vendorId: string | undefined) {
  return useQuery({
    queryKey: ["products", "mine", vendorId],
    queryFn: () => fetchMyProducts(vendorId as string),
    enabled: Boolean(vendorId),
  });
}

// Guard against a silent zero-row write. A `.delete()`/`.update()` that matches
// nothing (row gone, or RLS-filtered because it isn't the caller's) returns no
// error — only an empty result set. Force the affected rows back with `.select()`
// and assert we actually touched one, matching the `assertWrote()` convention used
// elsewhere in the project rather than trusting a "no error means it worked" call.
function assertWrote(rows: { id: string }[] | null, action: string): void {
  if (!rows || rows.length === 0) {
    throw new Error(`${action} affected no rows — the product no longer exists or you don't have permission to change it.`);
  }
}

// Mutations. RLS guarantees a vendor can only touch their own rows.
// Deleting a row doesn't delete its Storage objects (claude.md), so the listing's photos and PDFs are read
// first, the row deleted (its image and document rows cascade; a buyer's direct request about it keeps its
// text, its product link set to null since 20261021120000), then the files removed. Only files in the
// vendor's own folder: a CSV import's photo links point elsewhere. A failed removal only leaves files behind.
export async function deleteProduct(id: string): Promise<void> {
  const [{ data: imgs }, { data: docs }, { data: auth }] = await Promise.all([
    supabase.from("product_images").select("url").eq("product_id", id),
    supabase.from("product_documents").select("path").eq("product_id", id),
    supabase.auth.getUser(),
  ]);
  const { data, error } = await supabase.from("products").delete().eq("id", id).select("id");
  if (error) throw error;
  assertWrote(data, "Delete");

  const uid = auth.user?.id;
  if (!uid) return;
  const base = supabase.storage.from("product-images").getPublicUrl("").data.publicUrl;
  const imagePaths = (imgs ?? []).map((r) => r.url as string)
    .filter((u) => u.startsWith(`${base}${uid}/`)).map((u) => decodeURIComponent(u.slice(base.length)));
  const docPaths = (docs ?? []).map((r) => r.path as string).filter((p) => p.startsWith(`${uid}/`));
  const results = await Promise.all([
    imagePaths.length ? supabase.storage.from("product-images").remove(imagePaths) : null,
    docPaths.length ? supabase.storage.from("product-files").remove(docPaths) : null,
  ]);
  for (const r of results) if (r?.error) console.warn("[deleteProduct] files left in storage:", r.error.message);
}

/**
 * Everything the seller wrote on a listing, for "Duplicate" (Seller Home audit SH-066: it copied 12 columns, so the copy
 * lost its photos, sizes, unit, customisation and every answer kept in `attributes`). Not copied: who owns it, its
 * status and review fields, counters, search text and embeddings (Cosora's), and the PDFs (each listing's own, under
 * the 3-PDF limit).
 */
const DUPLICATE_COLUMNS = "name, description, price_value, currency, compare_at_price, moq, unit, fabric, gsm, fit_type, " +
  "gender, colour, location, category_id, category_name, sizes, waist_sizes, lengths, customization_available, pattern, " +
  "occasion, neck_type, sleeve_type, collar_type, country_of_origin, attributes";

/**
 * A draft copy of one of the seller's listings, photos included. Each photo in the seller's own folder is copied to
 * the new listing's folder (`<seller>/<new listing>/…`), so deleting either listing never removes the other's
 * pictures; a link elsewhere (a CSV import's) is kept as it is. Anything copied is removed again if a later step fails.
 */
export async function duplicateProduct(vendorId: string, sourceId: string): Promise<void> {
  const [{ data: src, error: readErr }, { data: imgs, error: imgErr }] = await Promise.all([
    supabase.from("products").select(DUPLICATE_COLUMNS).eq("id", sourceId).single(),
    supabase.from("product_images").select("url, position").eq("product_id", sourceId).order("position"),
  ]);
  if (readErr) throw readErr;
  if (imgErr) throw imgErr;
  const row = src as unknown as Record<string, unknown> & { name: string };
  const newId = crypto.randomUUID();
  const bucket = supabase.storage.from("product-images");
  const base = bucket.getPublicUrl("").data.publicUrl;
  const copied: string[] = [];
  const cleanUp = async () => {
    if (copied.length) {
      const { error } = await bucket.remove(copied);
      if (error) console.warn("[duplicateProduct] copied photos left in storage:", error.message);
    }
  };
  const urls: { url: string; position: number }[] = [];
  try {
    for (const img of (imgs ?? []) as { url: string; position: number }[]) {
      if (!img.url.startsWith(`${base}${vendorId}/`)) { urls.push(img); continue; }
      const from = decodeURIComponent(img.url.slice(base.length));
      const ext = from.split(".").pop() || "jpg";
      const to = `${vendorId}/${newId}/${crypto.randomUUID()}.${ext}`;
      const { error } = await bucket.copy(from, to);
      if (error) throw error;
      copied.push(to);
      urls.push({ url: bucket.getPublicUrl(to).data.publicUrl, position: img.position });
    }
    const { error } = await supabase
      .from("products")
      .insert({ ...row, id: newId, vendor_id: vendorId, name: `${row.name} (Copy)`, status: "draft" } as never);
    if (error) throw error;
  } catch (e) {
    await cleanUp();
    throw e;
  }
  if (urls.length) {
    const { error } = await supabase.from("product_images")
      .insert(urls.map((u) => ({ product_id: newId, url: u.url, position: u.position })));
    if (error) {
      await supabase.from("products").delete().eq("id", newId);
      await cleanUp();
      throw error;
    }
  }
}


// ─────────────────────────────────────────────────────────────
// Vendor product editing — load one of the vendor's own rows into the Upload
// form's shape, and persist edits (RLS restricts both to the owner/admin).
// ─────────────────────────────────────────────────────────────
export interface EditableProduct {
  id: string;
  name: string;
  description: string | null;
  price_value: number | null;
  moq: string | null;
  fabric: string | null;
  gsm: string | null;
  fit_type: string | null;
  gender: string | null;
  category_id: string | null;
  status: string;
  /** Marked out of stock by the seller (status paused, 2026-12-23), as opposed to paused by the plan. */
  pausedBySeller: boolean;
  images: string[];
  /** The rows behind `images`, in the same order: the edit form removes and reorders photos by row. */
  imageRows: { id: string; url: string; position: number }[];
  sizes: string[] | null;
  colour: string | null;
  // Edit mode skips the category/subcategory steps, so the Details step renders
  // no dynamic fields and the vendor never re-answers these. They are still read
  // back and written through unchanged on save — without that, every edit would
  // blank out attributes the vendor set when the listing was created.
  pattern: string[] | null;
  occasion: string[] | null;
  neck_type: string | null;
  sleeve_type: string | null;
  collar_type: string | null;
  country_of_origin: string | null;
  waist_sizes: string[] | null;
  lengths: string[] | null;
  customization_available: boolean;
  // The listing's other category answers (Ranking F1) and its "Location / Origin",
  // read back for the same reason as the columns above.
  location: string | null;
  unit: string | null;
  attributes: Attributes;
}

async function fetchProductForEdit(id: string): Promise<EditableProduct | null> {
  const { data, error } = await supabase
    .from("products")
    .select("id, name, description, price_value, moq, fabric, gsm, fit_type, gender, category_id, status, paused_by_seller, sizes, colour, pattern, occasion, neck_type, sleeve_type, collar_type, country_of_origin, waist_sizes, lengths, customization_available, location, unit, attributes, product_images ( id, url, position )")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const row = data as unknown as (EditableProduct & { product_images: (RawImage & { id: string })[] | null });
  const imageRows = [...(row.product_images ?? [])]
    .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
    .map((i) => ({ id: i.id, url: i.url, position: i.position }));
  return {
    id: row.id, name: row.name, description: row.description, price_value: row.price_value,
    moq: row.moq, fabric: row.fabric, gsm: row.gsm, fit_type: row.fit_type, gender: row.gender,
    category_id: row.category_id, status: row.status,
    pausedBySeller: Boolean((row as unknown as { paused_by_seller?: boolean }).paused_by_seller),
    sizes: row.sizes ?? null,
    colour: row.colour ?? null,
    pattern: row.pattern ?? null,
    occasion: row.occasion ?? null,
    neck_type: row.neck_type ?? null,
    sleeve_type: row.sleeve_type ?? null,
    collar_type: row.collar_type ?? null,
    country_of_origin: row.country_of_origin ?? null,
    waist_sizes: row.waist_sizes ?? null,
    lengths: row.lengths ?? null,
    customization_available: row.customization_available ?? false,
    location: row.location ?? null,
    unit: row.unit ?? null,
    attributes: (row.attributes ?? {}) as Attributes,
    images: imageRows.map((i) => i.url),
    imageRows,
  };
}

export function useProductForEdit(id: string | undefined) {
  return useQuery({
    queryKey: ["products", "edit", id],
    queryFn: () => fetchProductForEdit(id as string),
    enabled: Boolean(id),
  });
}

export interface ProductPatch {
  name?: string;
  description?: string | null;
  price_value?: number | null;
  moq?: string | null;
  fabric?: string | null;
  gsm?: string | null;
  fit_type?: string | null;
  gender?: string | null;
  category_id?: string | null;
  status?: "draft" | "under_review";
  sizes?: string[] | null;
  colour?: string | null;
  pattern?: string[] | null;
  occasion?: string[] | null;
  neck_type?: string | null;
  sleeve_type?: string | null;
  collar_type?: string | null;
  country_of_origin?: string | null;
  waist_sizes?: string[] | null;
  lengths?: string[] | null;
  customization_available?: boolean;
  location?: string | null;
  /** "per metre", "per piece"… (2026-10-17: asked on the Pricing step, never saved). */
  unit?: string | null;
  attributes?: Attributes;
}
// ── Listings and the plan's limit (subscriptions P4) ──
// A listing over the vendor's plan limit is paused: hidden from buyers, not deleted, back
// when the plan allows it. The database decides which (admin.apply_product_cap); the vendor
// can say which to keep before a smaller plan starts, and swap which are live after.
export interface ProductCap {
  /** Whether the plan lifecycle (reminders, grace days, pausing) is on for this account. */
  available: boolean;
  planId: string;
  planName: string;
  /** Listings the plan allows; below 0 is unlimited. */
  cap: number;
  /** Published or in review: what counts against the limit. */
  active: number;
  paused: number;
  /** A smaller limit that is coming, when the vendor has more listings than it allows. */
  next: { reason: "downgrade" | "plan_end"; planId: string; planName: string; cap: number; at: string } | null;
  /** What the vendor already chose to keep, most wanted first. */
  keepIds: string[];
}

interface RawProductCap {
  available?: boolean; plan_id?: string; plan_name?: string; cap?: number; active?: number; paused?: number;
  keep_ids?: string[] | null;
  next?: { reason: "downgrade" | "plan_end"; plan_id: string; plan_name: string; cap: number; at: string } | null;
}

async function fetchProductCap(): Promise<ProductCap | null> {
  const { data, error } = await supabase.rpc("my_product_cap");
  if (error) {
    // Before the P4 migration the function doesn't exist: nothing is ever paused.
    if (error.code === "PGRST202") return null;
    throw error;
  }
  const r = (data ?? {}) as unknown as RawProductCap;
  return {
    available: Boolean(r.available), planId: r.plan_id ?? "free", planName: r.plan_name ?? "Free",
    cap: Number(r.cap ?? -1), active: Number(r.active ?? 0), paused: Number(r.paused ?? 0),
    next: r.next ? { reason: r.next.reason, planId: r.next.plan_id, planName: r.next.plan_name, cap: Number(r.next.cap), at: r.next.at } : null,
    keepIds: r.keep_ids ?? [],
  };
}

export function useProductCap(vendorId: string | undefined) {
  return useQuery({
    queryKey: ["products", "cap", vendorId],
    queryFn: fetchProductCap,
    enabled: Boolean(vendorId),
    staleTime: 60 * 1000,
  });
}

/** Which listings to keep when the plan next gets smaller, most wanted first. */
export async function keepProducts(ids: string[]): Promise<void> {
  const { error } = await supabase.rpc("vendor_keep_products", { p_ids: ids });
  if (error) throw error;
}

/** Which listings are live now: the ones named go live (or back to review), the vendor's others are paused. */
export async function setLiveProducts(ids: string[]): Promise<{ paused: number; resumed: number }> {
  const { data, error } = await supabase.rpc("vendor_set_live_products", { p_ids: ids });
  if (error) throw error;
  const r = (data ?? {}) as unknown as { paused?: number; resumed?: number };
  return { paused: Number(r.paused ?? 0), resumed: Number(r.resumed ?? 0) };
}

export async function updateProduct(id: string, patch: ProductPatch): Promise<void> {
  const { data, error } = await supabase.from("products").update(patch).eq("id", id).select("id");
  if (error) throw error;
  assertWrote(data, "Update");
}
