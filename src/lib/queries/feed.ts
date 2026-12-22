import { infiniteQueryOptions, keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { fetchCatalogueByIds, mapProductRow, type CatalogueRow, type ProductCardData, type RawProduct, type RawVendor } from "@/lib/queries/products";

// ─────────────────────────────────────────────────────────────
// Buyer feeds, a page at a time (2026-10-14; migration 20261014120000_feed_products.sql).
//
// The feeds used to download every live listing (useLiveProducts) and filter, sort and page
// in the browser. PostgREST stops at 1,000 rows, so older listings vanished; the seller lookup
// failed silently past a few hundred sellers; every visit downloaded the whole catalogue.
// feed_products() returns one sorted, filtered page of ready cards; useFeed() asks for the next
// page as the buyer scrolls. Nothing here sorts or filters: the database decides the order.
// ─────────────────────────────────────────────────────────────

export type FeedSort = "newest" | "trending" | "discount" | "price_asc" | "price_desc" | "rating" | "name";

export interface FeedFilters {
  sort: FeedSort;
  /** Only these categories (categories.id). */
  categoryIds?: string[] | null;
  /** "men" | "women" | "kids" | "unisex"; null for all. */
  gender?: string | null;
  /** Only these sellers (Following). At most 500. */
  vendorIds?: string[] | null;
  onSale?: boolean;
  /** Name or seller name contains this. */
  query?: string | null;
  /** Leave these listings out (a row already shown above). At most 200. */
  excludeIds?: string[] | null;
  /** Sale tiers, whole percent: more than `discountAbove`, at most `discountUpto`. */
  discountAbove?: number | null;
  discountUpto?: number | null;
  /** Only these listings (For You's ranked ids). At most 200; a page may then hold all of them. */
  ids?: string[] | null;
  /** Sellers in India, or registered sellers outside it (2026-11-13); null for all. */
  supplier?: SupplierLocation | null;
  /** Only listings from this place, as useListingPlaces() names it (2026-12-22). */
  place?: string | null;
}

export type SupplierLocation = "india" | "international";

export const FEED_PAGE_SIZE = 24;
/** feed_products' deepest offset is 960: 41 pages of 24. */
const MAX_PAGES = 41;
/**
 * Each page after the first starts this many listings early (review L-04). Pages are read by offset over an order
 * that can change while the buyer scrolls: a listing leaving the feed moves the rest up one, and the next page would
 * start past one the buyer never saw. Reading a few again (then dropped as duplicates) covers that for up to this many
 * moves between two pages.
 */
const PAGE_OVERLAP = 4;

interface FeedRow {
  id: string; vendor_id: string; name: string; price_value: number | null; currency: string;
  compare_at_price: number | null; moq: string | null; fabric: string | null; gsm: string | null;
  fit_type: string | null; gender: string | null; rating_avg: number; enquiries_count: number;
  views_count: number | null; location: string | null; category_id: string | null; category_name: string | null;
  images: string[] | null; created_at: string; brand_name: string | null; vendor_city: string | null;
  is_verified: boolean; plan_id: string | null; plan_expires_at: string | null;
  ad_verified_until: string | null; boost: number;
  /** The seller's country, only once registered (null otherwise). */
  vendor_country_code: string | null;
}

/** A feed row as a card, through the same mapping every other card uses. */
export function mapFeedRow(r: FeedRow): ProductCardData {
  const product: RawProduct = {
    id: r.id, vendor_id: r.vendor_id, name: r.name, price_value: r.price_value, currency: r.currency,
    compare_at_price: r.compare_at_price, moq: r.moq, fabric: r.fabric, gsm: r.gsm, fit_type: r.fit_type,
    gender: r.gender, rating_avg: r.rating_avg, enquiries_count: r.enquiries_count, views_count: r.views_count,
    location: r.location, category_id: r.category_id,
    categories: r.category_name ? { name: r.category_name } : null,
    product_images: (r.images ?? []).map((url, position) => ({ url, position })),
  };
  const vendor: RawVendor = {
    brand_name: r.brand_name, is_verified: r.is_verified, city: r.vendor_city,
    plan_expires_at: r.plan_expires_at, ad_verified_until: r.ad_verified_until, plan_id: r.plan_id,
    searchBoost: r.boost,
    // feed_products already returns the country only for a registered seller.
    country_code: r.vendor_country_code, onboarding_complete: r.vendor_country_code != null,
  };
  return mapProductRow(product, vendor);
}

async function fetchFeedPage(f: FeedFilters, offset: number, limit: number): Promise<ProductCardData[]> {
  const { data, error } = await supabase.rpc("feed_products", {
    p_sort: f.sort,
    p_limit: limit,
    p_offset: offset,
    p_category_ids: f.categoryIds?.length ? f.categoryIds : undefined,
    p_gender: f.gender ?? undefined,
    p_vendor_ids: f.vendorIds ?? undefined,
    p_on_sale: f.onSale ?? false,
    p_query: f.query?.trim() ? f.query.trim() : undefined,
    p_exclude_ids: f.excludeIds?.length ? f.excludeIds : undefined,
    p_discount_above: f.discountAbove ?? undefined,
    p_discount_upto: f.discountUpto ?? undefined,
    p_ids: f.ids ?? undefined,
    p_supplier: f.supplier ?? undefined,
    p_place: f.place ?? undefined,
  });
  if (error) throw error;
  return ((data ?? []) as unknown as FeedRow[]).map(mapFeedRow);
}

function feedKey(f: FeedFilters) {
  return ["feed", f.sort, f.categoryIds ?? null, f.gender ?? null, f.vendorIds ?? null, f.onSale ?? false,
    f.query?.trim() || null, f.excludeIds ?? null, f.discountAbove ?? null, f.discountUpto ?? null, f.ids ?? null, f.supplier ?? null,
    f.place ?? null] as const;
}

/** The feed's query, so a page's first read can start before the page renders (lib/reads/home.ts). */
export function feedQuery(filters: FeedFilters) {
  return infiniteQueryOptions({
    queryKey: feedKey(filters),
    queryFn: ({ pageParam }) => {
      const at = pageParam as number;
      if (at === 0) return fetchFeedPage(filters, 0, FEED_PAGE_SIZE);
      // The deepest page asks one more: a 29th row means the feed goes on past where feed_products stops.
      const deepest = at / FEED_PAGE_SIZE === MAX_PAGES - 1;
      return fetchFeedPage(filters, at - PAGE_OVERLAP, FEED_PAGE_SIZE + PAGE_OVERLAP + (deepest ? 1 : 0));
    },
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const asked = pages.length === 1 ? FEED_PAGE_SIZE : FEED_PAGE_SIZE + PAGE_OVERLAP;
      return last.length < asked || pages.length >= MAX_PAGES ? undefined : pages.length * FEED_PAGE_SIZE;
    },
    // A revisit within 5 minutes shows the pages already read; it used to refetch every loaded page one after another
    // once they were a minute old (2026-11-19, review M-30). Leaving and coming back later starts fresh (gcTime).
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
}

/**
 * One feed, a page at a time. `items` is every page so far, without a listing twice (a listing
 * that moves between two page requests could otherwise repeat). Call `fetchNextPage()` when
 * the buyer nears the end; `hasNextPage` is false once a page comes back short.
 * `enabled: false` waits (Following before it knows who the buyer follows).
 * `keepPrevious` keeps the last answer on screen while a changed filter loads (`isStale` says so).
 */
export function useFeed(filters: FeedFilters, { enabled = true, keepPrevious = false }: { enabled?: boolean; keepPrevious?: boolean } = {}) {
  const q = useInfiniteQuery({ ...feedQuery(filters), enabled, placeholderData: keepPrevious ? keepPreviousData : undefined });
  const seen = new Set<string>();
  const items: ProductCardData[] = [];
  for (const page of q.data?.pages ?? []) {
    for (const p of page) {
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      items.push(p);
    }
  }
  // Stopped at feed_products' depth, not at the end of the feed (review L-03: "You've seen everything" past 984).
  const pages = q.data?.pages ?? [];
  const lastPage = pages[pages.length - 1];
  const capped = pages.length >= MAX_PAGES && Boolean(lastPage) && lastPage.length > FEED_PAGE_SIZE + PAGE_OVERLAP;
  return {
    items,
    capped,
    isPending: q.isPending && enabled,
    isStale: q.isPlaceholderData,
    isError: q.isError,
    refetch: q.refetch,
    hasNextPage: Boolean(q.hasNextPage),
    isFetchingNextPage: q.isFetchingNextPage,
    fetchNextPage: () => { if (q.hasNextPage && !q.isFetchingNextPage) void q.fetchNextPage(); },
  };
}

/**
 * Home's trending listings: the hero carousel's automatic slides and "Looking for these?" ask for this one slice and
 * each take what it shows, so the page reads `feed_products('trending')` once (review M-31; it was read twice).
 */
export const HOME_TRENDING_COUNT = 8;

/** A fixed-size slice of a feed (a rail, "Top performing", "Recommended"): one request, no paging. */
export function useFeedSlice(filters: FeedFilters, limit: number, { enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({ ...feedSliceQuery(filters, limit), enabled });
}

export function feedSliceQuery(filters: FeedFilters, limit: number) {
  return {
    queryKey: [...feedKey(filters), "slice", limit] as const,
    queryFn: () => fetchFeedPage(filters, 0, limit),
    staleTime: 60_000,
  };
}

/**
 * Search Results with nothing typed: the live listings in feed order (paid tiers, then newest),
 * 96 at a time, as the page's richer rows (its facets read colour, pattern, sizes…). The page
 * filters what has loaded and asks for the next 96 as the buyer scrolls. It used to download the
 * whole catalogue (useCatalogue), cut at 1,000 rows.
 */
/**
 * The ids of the categories with these names, and of their children (a tile's list names parents such as "Fashion
 * Accessories (Unisex)"; several names exist twice in the taxonomy). Null until read, or for no names.
 */
export function useCategoryIdsByName(names: readonly string[] | null) {
  const key = names ? [...names].sort().join("|") : "";
  return useQuery({
    queryKey: ["category-ids-by-name", key],
    enabled: key.length > 0,
    staleTime: 30 * 60_000,
    queryFn: async (): Promise<string[]> => {
      const { data, error } = await supabase.from("categories").select("id").in("name", names as string[]);
      if (error) throw error;
      const ids = ((data ?? []) as { id: string }[]).map((r) => r.id);
      if (!ids.length) return [];
      const { data: kids, error: kidsError } = await supabase.from("categories").select("id").in("parent_id", ids);
      if (kidsError) throw kidsError;
      return [...new Set([...ids, ...((kids ?? []) as { id: string }[]).map((r) => r.id)])];
    },
  });
}

/**
 * The places live listings in these categories come from, the most listings first, as their cards print them: the Location list on
 * /services and /freelancers. `FeedFilters.place` takes one of them (listing_places() and feed_products() read a
 * listing's place the same way).
 */
export function useListingPlaces(categoryIds: readonly string[] | undefined) {
  const ids = categoryIds ?? [];
  return useQuery({
    queryKey: ["listing-places", [...ids].sort().join("|")],
    enabled: ids.length > 0,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<string[]> => {
      const { data, error } = await supabase.rpc("listing_places", { p_category_ids: [...ids] });
      if (error) throw error;
      return ((data ?? []) as { place: string }[]).map((r) => r.place);
    },
  });
}

export function useBrowseCatalogue(
  enabled: boolean, supplier: SupplierLocation | null = null, sort: FeedSort = "newest",
  /** A tile's categories, filtered by the database (review L-25), so an older category isn't lost past 960 rows. */
  categoryIds: readonly string[] | null = null,
) {
  const PAGE = 96;
  const q = useInfiniteQuery({
    // The supplier location is filtered by the database: sellers outside India are few, and filtering
    // loaded pages would read up to 960 listings to find them.
    queryKey: ["feed", "browse-catalogue", supplier, sort, categoryIds ? [...categoryIds].sort().join("|") : null],
    queryFn: async ({ pageParam }): Promise<{ rows: CatalogueRow[]; count: number }> => {
      // The order only (review L-29): the listings are then read once, with the fields the facets need. This used to
      // download every card here and the same listings again below.
      const { data, error } = await supabase.rpc("feed_products", {
        p_sort: sort, p_limit: PAGE, p_offset: pageParam as number, p_supplier: supplier ?? undefined,
        p_category_ids: categoryIds ? [...categoryIds] : undefined,
      }).select("id");
      if (error) throw error;
      const ids = ((data ?? []) as { id: string }[]).map((r) => r.id);
      const at = new Map(ids.map((id, i) => [id, i]));
      const rows = (await fetchCatalogueByIds(ids)).sort((a, b) => (at.get(a.id) ?? 0) - (at.get(b.id) ?? 0));
      return { rows, count: ids.length };
    },
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (last.count < PAGE || pages.length * PAGE > 960 ? undefined : pages.length * PAGE),
    enabled,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
  const seen = new Set<string>();
  const rows: CatalogueRow[] = [];
  for (const page of q.data?.pages ?? []) for (const r of page.rows) if (!seen.has(r.id)) { seen.add(r.id); rows.push(r); }
  return {
    rows,
    isLoading: q.isPending && enabled,
    hasNextPage: Boolean(q.hasNextPage),
    isFetchingNextPage: q.isFetchingNextPage,
    fetchNextPage: () => { if (q.hasNextPage && !q.isFetchingNextPage) void q.fetchNextPage(); },
  };
}

export interface CategoryCount { categoryId: string; categoryName: string; liveCount: number }

/** The categories with the most live listings (Search's category rail). */
export function useLiveCategoryCounts(limit = 8) {
  return useQuery({
    queryKey: ["live-category-counts", limit],
    queryFn: async (): Promise<CategoryCount[]> => {
      const { data, error } = await supabase.rpc("live_category_counts", { p_limit: limit });
      if (error) throw error;
      return ((data ?? []) as { category_id: string; category_name: string; live_count: number }[])
        .map((r) => ({ categoryId: r.category_id, categoryName: r.category_name, liveCount: r.live_count }));
    },
    staleTime: 5 * 60_000,
  });
}
