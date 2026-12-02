import { useQueries } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";

// The facts on the Brands tab's seller cards (2026-12-02): search_brand_cards(), migration 20261202140000.
// The tab already knows each seller's name and matched listings from the results; this adds what is counted in the
// database. Until it answers, or when it can't, a card shows only what the results say: no placeholder numbers.

export interface SearchBrandFacts {
  vendorId: string;
  brandName: string | null;
  logoUrl: string | null;
  city: string | null;
  state: string | null;
  /** The registered seller's country; null until registered. */
  countryCode: string | null;
  memberSince: string | null;
  liveCount: number;
  followers: number;
  reviewCount: number;
  /** The average of real `reviews` rows, to one decimal; null with none. */
  reviewAvg: number | null;
  isVerified: boolean;
  planId: string | null;
  planExpiresAt: string | null;
  adVerifiedUntil: string | null;
}

interface RawBrandFacts {
  vendor_id: string; brand_name: string | null; logo_url: string | null; city: string | null; state: string | null;
  country_code: string | null; member_since: string | null; live_count: number; followers: number;
  review_count: number; review_avg: number | string | null; is_verified: boolean; plan_id: string | null;
  plan_expires_at: string | null; ad_verified_until: string | null;
}

/** The most sellers one call answers (the function's own limit). */
const PER_CALL = 48;
export const SEARCH_BRANDS_KEY = "search-brand-cards";

async function fetchBrandFacts(ids: string[]): Promise<SearchBrandFacts[]> {
  const { data, error } = await supabase.rpc("search_brand_cards" as never, { p_ids: ids } as never);
  if (error) throw error;
  return ((data ?? []) as unknown as RawBrandFacts[]).map((r) => ({
    vendorId: r.vendor_id,
    brandName: r.brand_name,
    logoUrl: r.logo_url,
    city: r.city,
    state: r.state,
    countryCode: r.country_code,
    memberSince: r.member_since,
    liveCount: r.live_count,
    followers: r.followers,
    reviewCount: r.review_count,
    reviewAvg: r.review_avg == null ? null : Number(r.review_avg),
    isVerified: r.is_verified,
    planId: r.plan_id,
    planExpiresAt: r.plan_expires_at,
    adVerifiedUntil: r.ad_verified_until,
  }));
}

/**
 * Facts for the sellers in a result set, keyed by seller id, asked 48 at a time (an RPC is a POST, so the ids stay out
 * of the address). `isPending(id)` is true while that seller's call is still out; a failed call leaves its sellers
 * with no facts and not pending.
 */
export function useSearchBrandCards(ids: string[]) {
  const groups: string[][] = [];
  for (let i = 0; i < ids.length; i += PER_CALL) groups.push(ids.slice(i, i + PER_CALL));
  const results = useQueries({
    queries: groups.map((group) => ({
      // Sorted: a filter that only reorders a group asks nothing again.
      queryKey: [SEARCH_BRANDS_KEY, [...group].sort()],
      queryFn: () => fetchBrandFacts(group),
      staleTime: 5 * 60_000,
    })),
  });
  const facts = new Map<string, SearchBrandFacts>();
  const pending = new Set<string>();
  results.forEach((r, i) => {
    r.data?.forEach((f) => facts.set(f.vendorId, f));
    if (r.isPending) groups[i].forEach((id) => pending.add(id));
  });
  return { facts, isPending: (id: string) => pending.has(id) };
}
