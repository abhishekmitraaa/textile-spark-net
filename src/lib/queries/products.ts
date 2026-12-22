import sellerNoPhoto from "@/assets/placeholders/portrait-placeholder.svg";
import { moqWithUnit } from "@/lib/moq";
import { PRICE_ON_REQUEST, priceText } from "@/lib/currency";
import { useQuery, type QueryClient } from "@tanstack/react-query";
import { viewerKey } from "@/lib/viewerKey";
import type { Attributes } from "@/lib/formAttributes";
import { supabase } from "@/lib/supabase";
import { sealTierFromParts, trustSealFromParts, type SealTier } from "@/lib/plan";
import { chunks } from "@/lib/chunks";
import { pickCategoryId } from "@/lib/categoryByName";

// ─────────────────────────────────────────────────────────────
// Products data access (React Query over Supabase)
//
// This is the shared read model that finally connects the two sides:
// what a vendor inserts here is what a buyer reads back (once it's live).
// Rows are mapped into the `ProductCardData` shape the existing buyer
// cards already expect, so the UI barely changes.
// ─────────────────────────────────────────────────────────────

const PLACEHOLDER = "https://images.unsplash.com/photo-1489987707025-afc232f7ea0f?w=500&h=650&fit=crop";
/** A seller's listing with no photo shows Cosora's own blank card, never a stock photo (2026-12-14). */
const SELLER_NO_PHOTO = sellerNoPhoto;

export interface ProductCardData {
  id: string;
  vendorId: string;
  name: string;
  manufacturer: string;
  location: string;
  price: string;
  priceValue: number;
  compareAtPrice: number | null;
  discountPct: number;
  moq: string;
  /** "1.2k views", or null with none: the listing's real views (2026-10-17; "N+ sold" was invented, since sales
   *  happen off Cosora and products.sold_count has no writer). */
  views: string | null;
  viewsNum: number;
  enquiries: string;
  /** The enquiry count itself, for sorting ("1.6k" read as a number was 1: review L-27). */
  enquiriesNum: number;
  rating: number;
  fabric: string;
  gsm: string;
  fitType: string;
  gender: string;
  categoryName: string | null;
  /** Real categories.id. Preferred over categoryName for any matching, because
   *  category names are no longer unique (see PRODUCT_CARD_SELECT). */
  categoryId: string | null;
  image: string;
  secondaryImage: string;
  verified?: boolean;
  /** Which seal (P10): verified, gold or vip; shown only where the switch is on for the viewer. */
  sealTier?: SealTier | null;
  /** Plan search-boost tier of the owning vendor (0 = Free/none … 4 = VIP),
   *  used as a real ranking weight in the buyer feed/search. */
  boost: number;
  /** The registered seller's country (ISO code); null while unknown or not registered. A code other than IN
   *  shows the "International supplier" label (2026-11-13). */
  vendorCountryCode?: string | null;
}

/** A seller's country as buyers are told it: only once the seller is registered, the same rule as
 *  feed_products' vendor_country_code and its p_supplier filter. */
export function registeredCountry(v?: Pick<RawVendor, "country_code" | "onboarding_complete"> | null): string | null {
  return v?.onboarding_complete ? v.country_code ?? null : null;
}

/** True for a registered seller outside India. */
export const isInternationalSupplier = (code: string | null | undefined) => !!code && code !== "IN";

// Compact counts, e.g. 5600 -> "5.6k".
function fmtK(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return String(n);
}

/** Below every real recent-demand score (log2 values sit far above it): "no demand yet". */
const DEMAND_NONE = -1e300;

/** A listing's real view count as a card shows it: "1 view", "1.2k views", or null for none (then nothing shows). */
export function viewsLabel(n: number | null | undefined): string | null {
  const v = Math.max(0, Math.floor(Number(n) || 0));
  if (!v) return null;
  return v === 1 ? "1 view" : `${fmtK(v)} views`;
}

interface RawImage { url: string; position: number }
// plan_expires_at feeds the displayed trust seal (admin is_verified OR active
// paid plan); plan_id + a resolved searchBoost feed search ranking. All optional
// so callers that don't need them can omit them.
export interface RawVendor { brand_name: string | null; is_verified: boolean; city: string | null; plan_expires_at?: string | null; ad_verified_until?: string | null; plan_id?: string | null; searchBoost?: number; state_code?: string | null; served_states?: string[] | null;
  /** vendor_profiles.country_code, read with onboarding_complete: see registeredCountry(). */
  country_code?: string | null; onboarding_complete?: boolean | null }
export interface RawProduct {
  id: string; vendor_id: string; name: string; price_value: number | null; currency: string;
  compare_at_price: number | null; moq: string | null; fabric: string | null; gsm: string | null;
  fit_type: string | null; gender: string | null; rating_avg: number; enquiries_count: number;
  views_count: number | null; location: string | null; category_id: string | null;
  /** The price unit; absent on feed rows, whose `moq` already carries it (moqWithUnit). */
  unit?: string | null;
  categories: { name: string } | null;
  product_images: RawImage[] | null;
}

// Shared select for a product row shaped into ProductCardData (see mapProductRow).
// category_id is selected alongside categories(name) because the buyer-preference
// filter matches on the ID, not the name: after the taxonomy work two category
// names ('Activewear', 'Footwear') exist twice — once as a dead legacy top-level
// row and once as the live tree child — so a name is no longer unique enough to
// resolve a preference against. See pref_category_map.
export const PRODUCT_CARD_SELECT =
  "id, vendor_id, name, price_value, currency, compare_at_price, moq, unit, fabric, gsm, fit_type, gender, rating_avg, enquiries_count, views_count, location, category_id, categories ( name ), product_images ( url, position )";

export function mapProductRow(p: RawProduct, vendor?: RawVendor): ProductCardData {
  const imgs = [...(p.product_images ?? [])].sort((a, b) => a.position - b.position).map((i) => i.url);
  const priceValue = p.price_value != null ? Number(p.price_value) : 0;
  const compareAtPrice = p.compare_at_price != null ? Number(p.compare_at_price) : null;
  const price = p.price_value != null ? priceText(p.currency, priceValue) : PRICE_ON_REQUEST;
  const discountPct =
    compareAtPrice && compareAtPrice > priceValue
      ? Math.round(((compareAtPrice - priceValue) / compareAtPrice) * 100)
      : 0;
  return {
    id: p.id,
    vendorId: p.vendor_id,
    name: p.name,
    manufacturer: vendor?.brand_name ?? "Vendor",
    location: p.location ?? vendor?.city ?? "India",
    price,
    priceValue,
    compareAtPrice,
    discountPct,
    // A listing without a minimum says so; "2" was invented here and at Upload (SH-055).
    moq: moqWithUnit(p.moq, p.unit) ?? "Not specified",
    views: viewsLabel(p.views_count),
    viewsNum: p.views_count ?? 0,
    enquiries: fmtK(p.enquiries_count),
    enquiriesNum: p.enquiries_count ?? 0,
    rating: Number(p.rating_avg),
    fabric: p.fabric ?? "—",
    gsm: p.gsm ?? "—",
    fitType: p.fit_type ?? "—",
    // No gender is no gender (2026-12-23): "Unisex" was put on every fabric, trim and machine, so a Gender filter showed
    // on their stores and "Unisex" matched them.
    gender: p.gender ?? "",
    categoryName: p.categories?.name ?? null,
    categoryId: p.category_id ?? null,
    image: imgs[0] ?? PLACEHOLDER,
    secondaryImage: imgs[1] ?? imgs[0] ?? PLACEHOLDER,
    verified: trustSealFromParts(vendor?.is_verified, vendor?.plan_expires_at, vendor?.ad_verified_until),
    sealTier: sealTierFromParts(vendor?.is_verified, vendor?.plan_id, vendor?.plan_expires_at, vendor?.ad_verified_until),
    boost: vendor?.searchBoost ?? 0,
    vendorCountryCode: registeredCountry(vendor),
  };
}

// ── Search boost (real ranking weight from the vendor's plan) ──
// A vendor's products rank higher when their active paid plan has a higher
// search_boost_tier. Cached like the categories catalogue; 0 when no active
// paid plan. This is a genuine sort input — not simulated ranking.
// The request itself is shared, so two strips asking at once read the plans once (review M-25 follow-up).
let planBoostCache: Promise<Map<string, number>> | null = null;
function loadPlanBoosts(): Promise<Map<string, number>> {
  if (planBoostCache) return planBoostCache;
  planBoostCache = (async () => {
    const { data, error } = await supabase.from("subscription_plans").select("id, limits");
    // A failed read means no boost this time (as before), and isn't kept: the next caller asks again.
    if (error) { planBoostCache = null; return new Map(); }
    const m = new Map<string, number>();
    for (const p of (data ?? []) as { id: string; limits: { search_boost_tier?: number } | null }[]) {
      const t = Number(p.limits?.search_boost_tier ?? 0);
      m.set(p.id, Number.isFinite(t) ? t : 0);
    }
    return m;
  })();
  return planBoostCache;
}
function vendorBoost(boosts: Map<string, number>, planId?: string | null, planExpiresAt?: string | null): number {
  if (!planId || !planExpiresAt) return 0;
  if (new Date(planExpiresAt).getTime() <= Date.now()) return 0;
  return boosts.get(planId) ?? 0;
}

// The buyer feeds' "every live listing" query (fetchLiveProducts / useLiveProducts) is gone
// (2026-10-14): New Arrivals, For You, Trends, Sale, Following and Search read pages from
// feed_products through lib/queries/feed.ts.

// Fetch a set of products by id → keyed ProductCardData map. Used by the
// DB-backed Saved / Recently-Viewed stores to hydrate rich card objects from
// the bare product-id references they persist.
// Ids go 100 to a request (2026-11-19, review M-18): a long saves list in one GET URL failed, and the failure read as
// "nothing saved". Every read's error is thrown.
export async function fetchProductCardsByIds(ids: string[]): Promise<Record<string, ProductCardData>> {
  if (!ids.length) return {};
  const rows: RawProduct[] = [];
  await Promise.all(chunks(ids).map(async (group) => {
    const { data, error } = await supabase.from("products").select(PRODUCT_CARD_SELECT).in("id", group);
    if (error) throw error;
    rows.push(...((data ?? []) as unknown as RawProduct[]));
  }));
  const vendorMap = new Map<string, RawVendor>();
  await Promise.all(chunks(Array.from(new Set(rows.map((r) => r.vendor_id)))).map(async (group) => {
    const { data: vendors, error } = await supabase
      .from("vendor_profiles").select("id, brand_name, is_verified, city, plan_expires_at, ad_verified_until, plan_id, country_code, onboarding_complete").in("id", group);
    if (error) throw error;
    for (const v of vendors ?? []) vendorMap.set(v.id, v as RawVendor);
  }));
  const out: Record<string, ProductCardData> = {};
  for (const r of rows) {
    const c = mapProductRow(r, vendorMap.get(r.vendor_id));
    out[c.id] = c;
  }
  return out;
}

// Richer live-catalogue rows for the Search page, which filters/sorts on many
// attributes (price, colour, fabric, fit, gender, gsm, rating, verified).
export interface CatalogueRow {
  id: string; vendorId: string; name: string; manufacturer: string; location: string;
  priceValue: number; moq: string; views: string | null; enquiries: string; rating: number;
  /** Real views, what "Popularity" sorts by. */
  popularity: number; discount: number; fabric: string; gsm: string; fit: string;
  gender: string; colour: string; image: string; secondaryImage: string; verified: boolean; boost: number;
  /** Which seal (P10); see ProductCardData.sealTier. */
  sealTier: SealTier | null;
  /** The vendor's state and the states it serves (Ranking F2), for Gold's "nearby buyers" (P10). */
  vendorStateCode: string | null;
  vendorServedStates: string[];
  /** See ProductCardData.vendorCountryCode. */
  vendorCountryCode: string | null;
  // Real vendor-entered attributes, so the search facets can filter on the
  // actual product instead of hashPick()ing a stable fake value per id.
  moqValue: number | null;
  pattern: string[]; occasion: string[]; sizes: string[];
  neckType: string; sleeveType: string; collarType: string; countryOfOrigin: string;
  waistSizes: string[]; lengths: string[];
  categoryId: string | null; categoryName: string; parentCategoryName: string;
  /** The listing's other category answers (products.attributes): the search filters' category questions (2026-12-05). */
  attributes: Record<string, unknown> | null;
  /** The unit its price and MOQ are in (products.unit, as typed): the MOQ filter groups by it (2026-12-05). */
  unit: string | null;
}

// Shared by the full-catalogue read and the search-result hydration, so a
// server-ranked result set is mapped through exactly the same code path as the
// browse feed — one definition of what a catalogue row is.
export const CATALOGUE_SELECT =
  "id, vendor_id, name, price_value, currency, moq, unit, fabric, gsm, fit_type, gender, colour, location, rating_avg, views_count, enquiries_count, sizes, pattern, occasion, neck_type, sleeve_type, collar_type, country_of_origin, waist_sizes, lengths, attributes, category_id, categories ( name, parent_id ), product_images ( url, position ), product_trend ( log2_score )";

type RawCatalogueRow = RawProduct & {
  gender: string | null; colour: string | null; sizes: string[] | null;
  pattern: string[] | null; occasion: string[] | null;
  neck_type: string | null; sleeve_type: string | null; collar_type: string | null;
  country_of_origin: string | null; waist_sizes: string[] | null; lengths: string[] | null;
  category_id: string | null; categories: { name: string; parent_id: string | null } | null;
  attributes: Record<string, unknown> | null;
  /** Recent demand (log2 of the decayed sum; 20261017190000). Null: none yet. */
  product_trend: { log2_score: number } | null;
};

/** Hydrate a specific set of product ids into catalogue rows: the search path, where ranking is
 *  decided server-side and only the matched ids come back, and the browse candidates. */
/** The categories and plan boosts every catalogue read needs: the same for everyone, so they can start at once. */
export function startCatalogueReads(): void {
  void loadCategories().catch(() => undefined);
  void loadPlanBoosts().catch(() => undefined);
}

export async function fetchCatalogueByIds(ids: string[]): Promise<CatalogueRow[]> {
  if (!ids.length) return [];
  // In groups of 100: one `in(id, …)` over hundreds of ids makes a URL too long for the gateway
  // (and mapCatalogueRows' seller lookup the same). Rows come back in storage order; callers that
  // need an order reapply it.
  //
  // The groups go out together, and each group's categories, plan boosts and sellers are read together
  // (latency test 2026-11-29): one after another, 200 search results cost five round trips to Sydney in a row
  // (products, plans, sellers, products, sellers; ~300 ms each, more on a phone). Now it is two.
  void loadCategories();
  void loadPlanBoosts();
  const groups: string[][] = [];
  for (let i = 0; i < ids.length; i += 100) groups.push(ids.slice(i, i + 100));
  const mapped = await Promise.all(groups.map(async (group) => {
    const { data, error } = await supabase.from("products").select(CATALOGUE_SELECT).in("id", group);
    if (error) throw error;
    return mapCatalogueRows((data ?? []) as unknown as RawCatalogueRow[]);
  }));
  return mapped.flat();
}

export async function mapCatalogueRows(rows: RawCatalogueRow[]): Promise<CatalogueRow[]> {
  const vendorIds = Array.from(new Set(rows.map((r) => r.vendor_id)));
  // Parent name for each product's category, so the Categories facet can group subcategories under the taxonomy root
  // the vendor picked from. The three reads don't depend on each other, so they go out together.
  const [cats, boosts, vendorRes] = await Promise.all([
    loadCategories(),
    vendorIds.length ? loadPlanBoosts() : Promise.resolve(new Map<string, number>()),
    vendorIds.length
      ? supabase.from("vendor_profiles").select("id, brand_name, is_verified, city, plan_expires_at, ad_verified_until, plan_id, state_code, served_states, country_code, onboarding_complete").in("id", vendorIds)
      : Promise.resolve({ data: [] as unknown[] }),
  ]);
  const parentName = (parentId: string | null | undefined) =>
    (parentId ? cats.find((c) => c.id === parentId)?.name : null) ?? "";

  const vendorMap = new Map<string, RawVendor>();
  if (vendorIds.length) {
    const vendors = (vendorRes as { data: unknown[] | null }).data;
    for (const v of vendors ?? []) {
      const rv = v as RawVendor;
      rv.searchBoost = vendorBoost(boosts, rv.plan_id, rv.plan_expires_at);
      vendorMap.set((v as { id: string }).id, rv);
    }
  }

  // No sort here on purpose. The browse feed applies its own boost ordering;
  // the search path keeps the server's fused ranking. Sorting inside the shared
  // mapper would silently override match_products.
  return rows.map((p) => {
    const v = vendorMap.get(p.vendor_id);
    const imgs = [...(p.product_images ?? [])].sort((a, b) => a.position - b.position).map((i) => i.url);
    return {
      id: p.id,
      vendorId: p.vendor_id,
      name: p.name,
      manufacturer: v?.brand_name ?? "Vendor",
      location: p.location ?? v?.city ?? "India",
      priceValue: p.price_value != null ? Number(p.price_value) : 0,
      moq: `MOQ: ${moqWithUnit(p.moq, p.unit) ?? "Not specified"}`,
      views: viewsLabel(p.views_count),
      enquiries: fmtK(p.enquiries_count),
      rating: Number(p.rating_avg),
      // Recent demand, not all-time views (2026-10-17): the same measure every server-side ranking uses. Listings
      // with none yet sort last (a finite floor, so the comparator never meets -Infinity - -Infinity).
      popularity: p.product_trend?.log2_score ?? DEMAND_NONE,
      discount: 0,
      fabric: p.fabric ?? "—",
      gsm: p.gsm ?? "",
      fit: p.fit_type ?? "", // not "Regular": a listing that states no fit has none (review L-30)
      // Blank when the listing states none (2026-12-05): it was "Men", so the Gender filter offered Men for earrings.
      gender: p.gender ?? "",
      colour: p.colour ?? "",
      image: imgs[0] ?? PLACEHOLDER,
      secondaryImage: imgs[1] ?? imgs[0] ?? PLACEHOLDER,
      verified: trustSealFromParts(v?.is_verified, v?.plan_expires_at, v?.ad_verified_until),
      sealTier: sealTierFromParts(v?.is_verified, v?.plan_id, v?.plan_expires_at, v?.ad_verified_until),
      boost: v?.searchBoost ?? 0,
      vendorStateCode: v?.state_code ?? null,
      vendorServedStates: v?.served_states ?? [],
      vendorCountryCode: registeredCountry(v),
      // `moq` is free text the vendor typed ("100", "100 pcs", "MOQ 500"), so
      // pull the first number out of it rather than trusting the whole string.
      moqValue: (() => {
        const m = (p.moq ?? "").match(/\d[\d,]*/);
        return m ? Number(m[0].replace(/,/g, "")) : null;
      })(),
      pattern: p.pattern ?? [],
      occasion: p.occasion ?? [],
      sizes: p.sizes ?? [],
      neckType: p.neck_type ?? "",
      sleeveType: p.sleeve_type ?? "",
      collarType: p.collar_type ?? "",
      countryOfOrigin: p.country_of_origin ?? "",
      waistSizes: p.waist_sizes ?? [],
      lengths: p.lengths ?? [],
      categoryId: p.category_id ?? null,
      categoryName: p.categories?.name ?? "",
      parentCategoryName: parentName(p.categories?.parent_id),
      attributes: p.attributes && typeof p.attributes === "object" ? p.attributes : null,
      unit: p.unit ?? null,
    };
  });
}

// The whole-catalogue reader (useCatalogue) is gone (2026-10-14): Search Results' browse mode
// reads candidates a page at a time through useBrowseCatalogue() in lib/queries/feed.ts.

// ─────────────────────────────────────────────────────────────
// Single product (buyer product-detail page). Returns the real row + its
// images + the owning vendor's public profile, or null if not found/visible.
// ─────────────────────────────────────────────────────────────

export interface ProductDetail {
  id: string;
  vendorId: string;
  name: string;
  description: string | null;
  /** Selling unit for `moq`/price ("pieces", "sets"…). Null on every listing
   *  created before onboarding started collecting it. */
  unit: string | null;
  priceValue: number | null;
  currency: string;
  moq: string | null;
  fabric: string | null;
  gsm: string | null;
  fitType: string | null;
  gender: string | null;
  colour: string | null;
  sizes: string[] | null;
  // Collected by the vendor at listing time (see sellerCategories.ts). Null on
  // listings created before these columns existed, and on subcategories that
  // don't ask — e.g. shirts have collarType but no neckType, and vice versa.
  pattern: string[] | null;
  occasion: string[] | null;
  neckType: string | null;
  sleeveType: string | null;
  collarType: string | null;
  countryOfOrigin: string | null;
  waistSizes: string[] | null;
  lengths: string[] | null;
  customizationAvailable: boolean;
  location: string | null;
  categoryName: string | null;
  /** The top-level category (products.parent_category_name, kept by the database since 2026-12-16). */
  parentCategoryName: string | null;
  categoryId: string | null;
  ratingAvg: number;
  reviewsCount: number;
  /** Real views (2026-10-17). */
  viewsCount: number;
  /** The listing's other category answers (products.attributes), shown as specifications (2026-11-24). */
  attributes: Record<string, unknown> | null;
  images: string[];
  vendor: { brandName: string | null; isVerified: boolean; sealTier: SealTier | null; city: string | null; ratingAvg: number; reviewsCount: number } | null;
}

interface RawDetail extends RawProduct {
  description: string | null; unit: string | null; gender: string | null; colour: string | null;
  reviews_count: number; category_id: string | null; categories: { name: string } | null;
  sizes: string[] | null; customization_available: boolean | null;
  pattern: string[] | null; occasion: string[] | null;
  neck_type: string | null; sleeve_type: string | null; collar_type: string | null;
  country_of_origin: string | null;
  waist_sizes: string[] | null; lengths: string[] | null;
  attributes: Record<string, unknown> | null;
  parent_category_name: string | null;
}

// A listing's seller, read in the same request as the listing (review M-25 follow-up): products.vendor_id points at
// profiles, and vendor_profiles at profiles, so the seller is embedded through profiles. Each read used to wait for the
// listing before asking for its seller (the product page, its related listings and Brand Picks).
const VENDOR_EMBED =
  "profiles!products_vendor_id_fkey ( vendor_profiles!vendor_profiles_id_fkey ( brand_name, is_verified, city, rating_avg, reviews_count, plan_expires_at, ad_verified_until, plan_id ) )";

type EmbeddedVendor = RawVendor & { rating_avg?: number | null; reviews_count?: number | null };
function embeddedVendor(row: unknown): EmbeddedVendor | null {
  const p = (row as { profiles?: { vendor_profiles?: EmbeddedVendor | EmbeddedVendor[] | null } | null }).profiles;
  const v = p?.vendor_profiles;
  return (Array.isArray(v) ? v[0] : v) ?? null;
}

async function fetchProductById(id: string): Promise<ProductDetail | null> {
  const { data, error } = await supabase
    .from("products")
    .select(`id, vendor_id, name, description, price_value, currency, moq, unit, fabric, gsm, fit_type, gender, colour, sizes, pattern, occasion, neck_type, sleeve_type, collar_type, country_of_origin, waist_sizes, lengths, customization_available, location, category_id, parent_category_name, rating_avg, reviews_count, views_count, enquiries_count, attributes, categories ( name ), product_images ( url, position ), ${VENDOR_EMBED}`)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const row = data as unknown as RawDetail;

  let vendor: ProductDetail["vendor"] = null;
  const v = embeddedVendor(data);
  if (v) vendor = { brandName: v.brand_name, isVerified: trustSealFromParts(v.is_verified, v.plan_expires_at, v.ad_verified_until), sealTier: sealTierFromParts(v.is_verified, v.plan_id, v.plan_expires_at, v.ad_verified_until), city: v.city, ratingAvg: Number(v.rating_avg), reviewsCount: Number(v.reviews_count ?? 0) };

  return {
    id: row.id,
    vendorId: row.vendor_id,
    name: row.name,
    description: row.description,
    priceValue: row.price_value,
    currency: row.currency,
    moq: row.moq,
    unit: row.unit ?? null,
    fabric: row.fabric,
    gsm: row.gsm,
    fitType: row.fit_type,
    gender: row.gender,
    colour: row.colour,
    sizes: row.sizes ?? null,
    pattern: row.pattern ?? null,
    occasion: row.occasion ?? null,
    neckType: row.neck_type ?? null,
    sleeveType: row.sleeve_type ?? null,
    collarType: row.collar_type ?? null,
    countryOfOrigin: row.country_of_origin ?? null,
    waistSizes: row.waist_sizes ?? null,
    lengths: row.lengths ?? null,
    customizationAvailable: row.customization_available ?? false,
    location: row.location,
    categoryName: row.categories?.name ?? null,
    parentCategoryName: row.parent_category_name ?? null,
    categoryId: row.category_id ?? null,
    ratingAvg: Number(row.rating_avg),
    reviewsCount: row.reviews_count,
    viewsCount: row.views_count ?? 0,
    attributes: row.attributes ?? null,
    images: [...(row.product_images ?? [])].sort((a, b) => a.position - b.position).map((i) => i.url),
    vendor,
  };
}

export function useProductById(id: string | undefined) {
  return useQuery({
    queryKey: ["products", "detail", id],
    queryFn: () => fetchProductById(id as string),
    enabled: Boolean(id),
  });
}

/** Starts useProductById's read before the product page's file has loaded (speed plan 4.4, src/lib/routeData.ts). */
export function prefetchProductById(qc: QueryClient, id: string) {
  return qc.prefetchQuery({ queryKey: ["products", "detail", id], queryFn: () => fetchProductById(id) });
}

// ── Real engagement counters ──
// Atomic +1 via SECURITY DEFINER RPCs (mirrors ad_impression/ad_click): a buyer
// can't UPDATE a product they don't own, so the DB does it for them. Both RPCs
// are scoped to status='live' server-side. Callers own the dedup policy (e.g.
// once-per-session for views).
// One view per listing, per viewer, per day: the server keys it on the account, else on this browser's random
// viewerKey (2026-10-17; it used to add one on every call).
export async function recordProductView(id: string): Promise<void> {
  const { error } = await supabase.rpc("increment_product_view", { p: id, p_viewer: viewerKey() });
  if (error) throw error;
}
export async function recordProductEnquiry(id: string): Promise<void> {
  const { error } = await supabase.rpc("increment_product_enquiry", { p: id });
  if (error) throw error;
}

// ─────────────────────────────────────────────────────────────
// Recommendation strips (ProductDetail: "You might also like" / "Brand Picks").
// "You might also like" is by embedding similarity (related_products), ties on
// recent demand; Brand Picks are the same seller's listings most in demand
// recently (product_trend). Neither reads the all-time enquiries/views counters.
// Only ever returns `live` products (RLS + explicit filter), never the current
// product, and never pads: a sparse category/vendor simply yields fewer rows.
// ─────────────────────────────────────────────────────────────

const RELATED_LIMIT = 10;

// Cards with the seller each row embeds (brand name, trust seal, plan boost): shared by the strip queries below.
async function cardsWithEmbeddedVendor(rows: unknown[]): Promise<ProductCardData[]> {
  const boosts = await loadPlanBoosts();
  return rows.map((r) => {
    const v = embeddedVendor(r);
    if (v) v.searchBoost = vendorBoost(boosts, v.plan_id, v.plan_expires_at);
    return mapProductRow(r as RawProduct, v ?? undefined);
  });
}

/**
 * Nearest-neighbour related products for one listing, via the `related_products`
 * RPC (cosine distance over the product embedding, same-category fallback when
 * the anchor has no embedding yet).
 *
 * Ordering is decided server-side, so the hydration below has to restore it:
 * `.in("id", ids)` returns rows in whatever order Postgres finds them, which is
 * not the ranked order. Re-sorting by the RPC's position is what preserves it.
 */
async function fetchRelatedProducts(currentId: string, limit: number): Promise<ProductCardData[]> {
  const { data, error } = await supabase.rpc("related_products", { p_id: currentId, match_count: limit });
  if (error) throw error;
  const ranked = (data ?? []) as { id: string; distance: number | null; is_fallback: boolean }[];
  if (!ranked.length) return [];

  const position = new Map(ranked.map((r, i) => [r.id, i]));
  const { data: products, error: prodErr } = await supabase
    .from("products").select(`${PRODUCT_CARD_SELECT}, ${VENDOR_EMBED}`).in("id", ranked.map((r) => r.id));
  if (prodErr) throw prodErr;

  return (await cardsWithEmbeddedVendor(products ?? []))
    .sort((a, b) => (position.get(a.id) ?? 0) - (position.get(b.id) ?? 0));
}

async function fetchVendorOtherProducts(vendorId: string, excludeId: string, limit: number): Promise<ProductCardData[]> {
  // The seller's listings most in demand recently, then newest (2026-10-17: it ordered on all-time
  // enquiries and views, which could be pumped before the counters were hardened). Ranked by the server over all
  // the seller's listings (PostgREST orders by the one-to-one product_trend embed), not just the newest few.
  const { data, error } = await supabase
    .from("products")
    .select(`${PRODUCT_CARD_SELECT}, product_trend ( log2_score ), ${VENDOR_EMBED}`)
    .eq("status", "live")
    .eq("vendor_id", vendorId)
    .neq("id", excludeId)
    // Recent demand, then newest. Not the seeded products.rating_avg (review L-28; seeded ratings never rank).
    .order("product_trend(log2_score)", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return cardsWithEmbeddedVendor(data ?? []);
}

/**
 * "You might also like": the listings most similar to the one being viewed,
 * by embedding distance.
 *
 * This used to rank by the BUYER's saved category preferences, which answered a
 * different question — "things you generally like" rather than "things like
 * this" — and could only ever resolve to a whole category bucket with no notion
 * of similarity inside it. Buyer preference still drives the home feed
 * (filterForYou); on a product page, similarity to the product is the honest
 * signal. The RPC falls back to the same category when the anchor has no
 * embedding yet, so the strip degrades rather than emptying.
 */
export function relatedProductsQuery(currentId: string | undefined) {
  return { queryKey: ["products", "related", currentId], queryFn: () => fetchRelatedProducts(currentId as string, RELATED_LIMIT) };
}

export function useYouMightLike(currentId: string | undefined) {
  return useQuery({ ...relatedProductsQuery(currentId), enabled: Boolean(currentId) });
}

/** "Brand Picks": other live products from the current product's vendor. */
export function vendorOtherProductsQuery(vendorId: string | undefined, excludeId: string | undefined) {
  return {
    queryKey: ["products", "brandpicks", vendorId, excludeId],
    queryFn: () => fetchVendorOtherProducts(vendorId as string, excludeId as string, RELATED_LIMIT),
  };
}

export function useVendorOtherProducts(vendorId: string | undefined, excludeId: string | undefined) {
  return useQuery({ ...vendorOtherProductsQuery(vendorId, excludeId), enabled: Boolean(vendorId && excludeId) });
}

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
// Category resolution — the vendor upload taxonomy (data/sellerCategories.ts)
// is far more granular than the ~11 DB `categories` rows the buyer side reads.
// Match a product's category/sub-category/name text to the closest DB category
// so buyer category names + filters work. Ordered most-specific first (jeans
// before trousers; t-shirt/top before shirt).
// ─────────────────────────────────────────────────────────────
const CATEGORY_KEYWORDS: [RegExp, string][] = [
  [/jean|denim/i, "Jeans"],
  [/t-?shirt|\btee\b|tank ?top|crop ?top|\btops?\b|blouse|tunic|henley/i, "T-shirts/Tops"],
  [/\bshirt/i, "Shirt"],
  [/dress|gown|frock|jumpsuit/i, "Dress"],
  [/ethnic|kurt|saree|sari|lehenga|salwar|anarkali|palazzo|sherwani|dupatta/i, "Ethnic Wear"],
  [/kids|kidswear|\bboys\b|\bgirls\b|romper|onesie|infant|toddler/i, "Kidswear"],
  [/trouser|\bpant|chino|jogger|cargo|legging|palazzo|shorts/i, "Trousers"],
  [/footwear|\bshoe|sneaker|sandal|\bboot|heel|loafer|slipper/i, "Footwear"],
  [/activewear|sportswear|\bgym\b|track ?(suit|pant)|athletic|yoga|jersey/i, "Activewear"],
  [/winter|jacket|sweater|hoodie|sweatshirt|\bcoat|cardigan|thermal|puffer|blazer/i, "Winter Wear"],
  [/accessor|\bbag\b|belt|\bcap\b|\bhat\b|watch|sunglass|jewel|scarf|stole|\bsock|glove|wallet|clutch/i, "Accessories"],
];

interface CategoryRow { id: string; name: string; parent_id: string | null }
// The promise is kept, not only the answer, so callers that start together share one read (2026-11-29). A failed
// read isn't kept: the next caller asks again.
let categoryCache: Promise<CategoryRow[]> | null = null;
function loadCategories(): Promise<CategoryRow[]> {
  if (categoryCache) return categoryCache;
  categoryCache = (async () => {
    const { data, error } = await supabase.from("categories").select("id, name, parent_id");
    if (error) { categoryCache = null; return []; }
    return (data ?? []) as CategoryRow[];
  })();
  return categoryCache;
}

/**
 * Resolve a display name to a real `categories` row id, trying each candidate
 * in order. Exact match first, then case-insensitive.
 *
 * Ad targeting needs this because several buyer surfaces carry a CURATED label
 * rather than a taxonomy id — the Trends chips, for instance, are editorial
 * ("Denim", "Long Dress") and have no category_id of their own. Passing that
 * label straight to active_ads(filter_category uuid) would be a type error at
 * best and a silent no-match at worst, so the label is resolved to a real row
 * here first. Same rule the search path follows: never raw text as a category.
 *
 * Returns null when nothing matches, which callers must treat as "no category
 * context" (serve untargeted ads), NOT as "match nothing". A name used at two
 * levels resolves to the top-level row (`pickCategoryId`, 2026-12-06).
 */
export async function resolveCategoryIdByName(
  candidates: readonly (string | null | undefined)[],
): Promise<string | null> {
  if (!candidates.some((c) => c?.trim())) return null;
  return pickCategoryId(await loadCategories(), candidates);
}

/**
 * The precise category for a listing: the seeded subcategory row matching the
 * subcategory the vendor actually picked, looked up under its parent category.
 *
 * Prefer this over resolveCategoryId. The vendor selects an exact subcategory
 * ("Men's T-Shirts") in step 2 of the upload wizard; resolveCategoryId ignored
 * that and re-derived a far coarser bucket by regex-matching the product NAME,
 * so "Lounge Tee" and "Graphic Tee" both collapsed to "T-shirts/Tops" and the
 * buyer-facing Categories filter had nothing granular to group by.
 */
export async function resolveSubcategoryId(
  categoryName: string | null | undefined,
  subName: string | null | undefined,
): Promise<string | null> {
  if (!categoryName || !subName) return null;
  const cats = await loadCategories();
  const parent = cats.find((c) => c.name === categoryName && c.parent_id === null);
  if (!parent) return null;
  return cats.find((c) => c.name === subName && c.parent_id === parent.id)?.id ?? null;
}

/**
 * The taxonomy PARENT row for a top-level category the user actually selected.
 *
 * The buyer flow needs this because picking a subcategory is optional there —
 * "I need packaging" is a complete requirement, where a vendor listing must say
 * which packaging. An exact lookup of a name the user chose from the taxonomy,
 * not a derivation: it can only return a row the picker already offered.
 *
 * Distinct from resolveCategoryId below, which guesses from free text. Do not
 * merge them.
 */
/**
 * The vendor upload category and sub-category (data/sellerCategories.ts ids) of a categories row, matched by
 * name the way resolveSubcategoryId writes them. A listing saved under the main category alone has no sub-category yet
 * (2026-12-20: it can be added later). Null for a row that isn't one of them (a legacy flat row). Edit mode uses it to
 * ask the listing's own questions and offer its own sizes.
 */
export async function sellerIdsForCategoryId(
  categoryId: string | null | undefined,
): Promise<{ categoryId: string; subCategoryId: string | null } | null> {
  if (!categoryId) return null;
  const cats = await loadCategories();
  const row = cats.find((c) => c.id === categoryId);
  if (!row) return null;
  const { sellerCategories } = await import("@/data/sellerCategories");
  const parent = row.parent_id ? cats.find((c) => c.id === row.parent_id) : undefined;
  if (!parent) {
    const top = row.parent_id === null ? sellerCategories.find((c) => c.name === row.name && !c.buyerOnly) : undefined;
    return top ? { categoryId: top.id, subCategoryId: null } : null;
  }
  const cat = sellerCategories.find((c) => c.name === parent.name);
  const sub = cat?.subCategories.find((sc) => sc.name === row.name);
  return cat && sub ? { categoryId: cat.id, subCategoryId: sub.id } : null;
}

export async function resolveParentCategoryId(
  categoryName: string | null | undefined,
): Promise<string | null> {
  if (!categoryName) return null;
  const cats = await loadCategories();
  return cats.find((c) => c.name === categoryName && c.parent_id === null)?.id ?? null;
}

/**
 * Best-effort map of upload taxonomy text → a DB category id (or null).
 *
 * Kept as the fallback for callers with no clean subcategory to work from —
 * chiefly the vendorOnboarding bulk-import path, which only has free-text
 * category names off an onboarding form.
 */
export async function resolveCategoryId(...hints: (string | null | undefined)[]): Promise<string | null> {
  const hay = hints.filter(Boolean).join(" ");
  if (!hay.trim()) return null;
  const cats = await loadCategories();
  for (const [re, name] of CATEGORY_KEYWORDS) {
    if (re.test(hay)) {
      const c = cats.find((x) => x.name === name);
      if (c) return c.id;
    }
  }
  return null;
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

/**
 * Marks a live listing out of stock (hidden from buyers, no plan slot) or shows it again (Mitra, 2026-12-23, seller
 * suggestion 9). Returns the listing's status after: "paused", "live", or "under_review" when it was edited meanwhile.
 */
export async function setProductOutOfStock(id: string, out: boolean): Promise<string> {
  const { data, error } = await supabase.rpc("product_set_out_of_stock", { p_product: id, p_out: out });
  if (error) throw error;
  return String(((data ?? {}) as { status?: string }).status ?? "");
}
