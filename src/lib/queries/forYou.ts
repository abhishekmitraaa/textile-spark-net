import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";

// ─────────────────────────────────────────────────────────────
// "For You" — personalised buyer feed ordering + the preference→category map.
//
// Replaces the PREF_CAT_KEYWORDS substring match that used to decide which
// preference a product belonged to. That heuristic read a product's category
// name and title and looked for "tee"/"jean"/"shirt" — so "Mesh Panel Training
// Tee" (Activewear) counted as a T-shirt, and anything whose wording didn't
// happen to contain a keyword counted as nothing at all.
//
// Both halves now come from the database:
//   * ORDERING  — for_you_products(): taste vector, else onboarding-preference
//                 centroid, else global popularity. It reports which tier ran.
//                 On the vector tiers a buyer with a city/state set also gets a
//                 small same-place boost (2026-09-23): same rows, reordered.
//   * FILTERING — pref_category_map: preference id → real categories.id.
// ─────────────────────────────────────────────────────────────

/** Which tier of for_you_products actually produced the ordering. */
export type ForYouSource = "taste" | "cold_start" | "popularity";

export interface ForYouRow {
  id: string;
  /** Cosine distance to the buyer's vector; null on the popularity tier, where
   *  no vector exists. Not 0 — 0 would read as a perfect match. Always the raw
   *  distance: the location boost changes the row ORDER, not this number, so
   *  rows are not guaranteed to be sorted by it. */
  distance: number | null;
  source: ForYouSource;
}

export interface ForYouRanking {
  /** Product ids, best first. */
  order: string[];
  /** Rank by product id, for sorting a already-fetched pool without a re-fetch. */
  rankOf: Map<string, number>;
  source: ForYouSource;
}

/**
 * Ask the database how to order this buyer's feed.
 *
 * Returns ids only (at most 200). For You fetches their cards from feed_products(p_ids),
 * filtered on the buyer's categories, then the rest of those categories page by page.
 */
export async function fetchForYouRanking(
  buyerId: string,
  matchCount = 200,
): Promise<ForYouRanking> {
  const { data, error } = await supabase.rpc("for_you_products", {
    p_buyer_id: buyerId,
    match_count: matchCount,
  });
  if (error) throw error;

  const rows = (data ?? []) as ForYouRow[];
  const rankOf = new Map<string, number>();
  rows.forEach((r, i) => rankOf.set(r.id, i));
  return {
    order: rows.map((r) => r.id),
    rankOf,
    // Every row carries the same source; an empty result can only happen if the
    // catalogue itself is empty, in which case there is nothing to label.
    source: rows[0]?.source ?? "popularity",
  };
}

export function useForYouRanking(buyerId: string | undefined) {
  return useQuery({
    queryKey: ["for_you", buyerId],
    queryFn: () => fetchForYouRanking(buyerId as string),
    enabled: Boolean(buyerId),
    // The taste vector moves as the buyer browses, but not within a few seconds
    // of it. Matches the catalogue's own caching so the two don't fight.
    staleTime: 60_000,
    gcTime: 10 * 60_000,
    refetchOnWindowFocus: false,
  });
}

/** preference id → the categories.id values it covers. */
export type PrefCategoryMap = Record<string, string[]>;

/**
 * The one definition of "which categories does preference X mean".
 *
 * Lives in the DB (pref_category_map) rather than in TypeScript so the frontend
 * filter and buyer_cold_start_embedding() cannot drift apart. The old
 * PREF_TO_DB_CATEGORY_NAMES pointed at legacy flat category names that no live
 * product uses any more.
 */
type PrefCategoryRow = { pref_id: string; category_id: string; categories: { name: string } | { name: string }[] | null };

/**
 * One read of the map for both views below (speed plan 4.8, 2026-11-27): the id view and the name view were two
 * requests on every New Arrivals load.
 */
async function fetchPrefCategoryRows(): Promise<PrefCategoryRow[]> {
  const { data, error } = await supabase
    .from("pref_category_map")
    .select("pref_id, category_id, categories(name)");
  if (error) throw error;
  return (data ?? []) as unknown as PrefCategoryRow[];
}

export const PREF_MAP_QUERY = {
  queryKey: ["pref_category_map"],
  queryFn: fetchPrefCategoryRows,
  // Reference data: changes only when a migration changes it.
  staleTime: 60 * 60_000,
  gcTime: 24 * 60 * 60_000,
  refetchOnWindowFocus: false,
} as const;

function toIdMap(rows: PrefCategoryRow[]): PrefCategoryMap {
  const out: PrefCategoryMap = {};
  for (const r of rows) (out[r.pref_id] ??= []).push(r.category_id);
  return out;
}

export async function fetchPrefCategoryMap(): Promise<PrefCategoryMap> {
  return toIdMap(await fetchPrefCategoryRows());
}

export function usePrefCategoryMap() {
  return useQuery({ ...PREF_MAP_QUERY, select: toIdMap });
}

/**
 * The same map, resolved one step further into `categories.name`.
 *
 * The products side matches on `products.category_id`, so it wants ids. The
 * VIDEO side matches on `product_videos.category`, which is plain text holding
 * a copy of the tagged product's category NAME — so it wants names, and the
 * lookup has to go pref_id → categories.id → categories.name.
 *
 * This replaces the hardcoded PREF_TO_DB_CATEGORY_NAMES table, which pointed at
 * pre-2026-09-07 flat category names. Measured against the live taxonomy, that
 * table had essentially no overlap left with reality:
 *
 *   tshirts     "T-shirts/Tops"        →  Men's T-Shirts, Unisex T-Shirts, Women's Tops
 *   shirts      "Shirt"                →  Men's Shirts
 *   dresses     "Dress", "Ethnic Wear" →  Women's Dresses, Women's Ethnic Wear
 *   bottomwear  "Trousers", "Jeans"    →  Men's Jeans, Men's/Women's Pants/Trousers
 *   kidswear    "Kidswear"             →  Kids Wear
 *   accessories "Accessories",         →  Bags, Belts, Caps & Hats, Footwear, Gloves,
 *               "Footwear"                Jewellery, Scarves & Stoles, Socks,
 *                                         Sunglasses, Watches
 *
 * Every left-hand name matched zero live rows. Only `activewear` -> "Activewear"
 * survived the retaxonomy, and only by coincidence of naming. So preference-based
 * reel ranking was silently a no-op for eight of the nine preferences.
 *
 * One round trip via an embedded select rather than two, and cached as long as
 * the id map next to it — both are reference data that only a migration changes.
 */
function toNameMap(rows: PrefCategoryRow[]): PrefCategoryMap {
  const out: PrefCategoryMap = {};
  for (const r of rows) {
    // PostgREST types a to-one embed as possibly-array; narrow without asserting.
    const cat = r.categories;
    const name = Array.isArray(cat) ? cat[0]?.name : cat?.name;
    if (name) (out[r.pref_id] ??= []).push(name);
  }
  return out;
}

export async function fetchPrefCategoryNames(): Promise<PrefCategoryMap> {
  return toNameMap(await fetchPrefCategoryRows());
}

export function usePrefCategoryNames() {
  return useQuery({ ...PREF_MAP_QUERY, select: toNameMap });
}

/**
 * The buyer's stored preferences expressed in the vocabulary
 * `product_videos.category` actually stores.
 *
 * Returns [] while the map is still loading, which the callers already handle —
 * an empty interest set means rankVideoCloseUps falls back to its default order
 * rather than showing nothing, so a slow reference fetch degrades to
 * "unpersonalised", never to "empty reel".
 */
export function usePreferredVideoCategoryNames(prefIds: string[]): string[] {
  const { data: map } = usePrefCategoryNames();
  if (!map) return [];
  const names = new Set<string>();
  for (const id of prefIds) for (const n of map[id] ?? []) names.add(n);
  return Array.from(names);
}

// REMOVED 2026-10-11: categoryToPrefId(), which gave each category the one
// preference covering it. Since Interest Preference v2 interests overlap (Woven
// Fabrics is Fabrics and Raw Materials), so match categories.id against every
// category the buyer's interests cover instead (ForYou.tsx).
