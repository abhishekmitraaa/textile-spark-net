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

export interface RawImage { url: string; position: number }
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
