import { priceText } from "@/lib/currency";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { logEngagement, sessionId } from "@/lib/queries/engagement";
import { AD_SLOTS, adSlotBlock, type AdSlot, type AdSlotId } from "@/lib/adSlots";
import { resolveCategoryIdByName } from "@/lib/queries/products";

// (buyer-facing active-ads + analytics helpers are exported at the bottom)

// ─────────────────────────────────────────────────────────────
// Vendor advertisements (campaigns). Vendor-only visibility; a campaign
// promotes one of the vendor's products with a daily budget + placement.
// ─────────────────────────────────────────────────────────────

/**
 * The full campaign state set (migration 20260912120000). Each value is a state
 * a vendor needs to see at a glance, which is why the two pauses are separate:
 * a vendor may lift their own pause and may NOT lift an admin's.
 *
 * 'paused' and 'ended' are LEGACY values kept in the DB constraint so existing
 * rows keep working. New code should not write them; `runStateOf` in
 * campaignRunState.ts folds them into the new states for display.
 *
 * 'budget_exhausted' is in the constraint but structurally unreachable —
 * pricing is flat-rate/prepaid, so nothing can ever set it.
 */
export type AdStatus =
  | "draft" | "pending_review" | "scheduled" | "active" | "rejected"
  | "changes_requested" | "paused_by_vendor" | "paused_by_admin" | "expired"
  | "budget_exhausted" | "suspended" | "archived"
  | "paused" | "ended";

export interface AdRow {
  id: string;
  title: string;
  productId: string | null;
  imageUrl: string | null;
  dailyBudget: number | null;
  placement: string | null;
  status: AdStatus;
  impressions: number;
  clicks: number;
  startsAt: string | null;
  endsAt: string | null;
  /** When the current pause began. A paused campaign that isn't a seal gets this time back when it resumes. */
  pausedAt: string | null;
  createdAt: string;
  /**
   * Why the campaign is in the state it is in — the reason code and note the
   * moderator recorded. Load-bearing, not decoration: `runStateOf` reads these
   * to say "Not approved: misleading claims" instead of the generic "This
   * campaign was not approved". They were being fetched (`select("*")`) and
   * then dropped in this mapper, so the vendor-facing reasoning added in
   * Phase 8.1 silently fell back to its no-reason branch every single time.
   */
  moderationReason: string | null;
  moderatedAt: string | null;
}

interface RawAd {
  id: string; title: string; product_id: string | null; image_url: string | null;
  daily_budget: number | null; placement: string | null; status: string;
  impressions: number; clicks: number; starts_at: string | null; ends_at: string | null; created_at: string;
  moderation_reason: string | null; moderated_at: string | null;
  paused_at?: string | null;
}

function mapAd(a: RawAd): AdRow {
  return {
    id: a.id, title: a.title, productId: a.product_id, imageUrl: a.image_url,
    dailyBudget: a.daily_budget != null ? Number(a.daily_budget) : null,
    placement: a.placement, status: (a.status as AdStatus) ?? "draft",
    impressions: a.impressions, clicks: a.clicks,
    startsAt: a.starts_at, endsAt: a.ends_at, pausedAt: a.paused_at ?? null, createdAt: a.created_at,
    moderationReason: a.moderation_reason, moderatedAt: a.moderated_at,
  };
}

async function fetchMyAds(vendorId: string): Promise<AdRow[]> {
  const { data, error } = await supabase
    .from("advertisements")
    .select("*")
    .eq("vendor_id", vendorId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return ((data ?? []) as RawAd[]).map(mapAd);
}

export function useMyAds(vendorId: string | undefined) {
  return useQuery({
    queryKey: ["advertisements", "mine", vendorId],
    queryFn: () => fetchMyAds(vendorId as string),
    enabled: Boolean(vendorId),
  });
}

/** Cosora-Admin's ad reason codes and their labels (`ad_reason_labels()`, migration 20261114110100), so a campaign
 *  card says "Misleading or unverifiable claims" rather than the stored code. */
export function useAdReasonLabels() {
  return useQuery({
    queryKey: ["ad_reason_labels"],
    staleTime: 60 * 60 * 1000,
    queryFn: async (): Promise<Record<string, string>> => {
      const { data, error } = await supabase.rpc("ad_reason_labels");
      if (error) throw error;
      return Object.fromEntries(((data ?? []) as { code: string; label: string }[]).map((r) => [r.code, r.label]));
    },
  });
}

/** The vendor's own state (india_states code), where a state plan's ad starts; null when the profile has none. */
export function useVendorHomeState(vendorId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ["vendor_home_state", vendorId],
    queryFn: async (): Promise<string | null> => {
      const { data, error } = await supabase.from("vendor_profiles").select("state_code").eq("id", vendorId as string).maybeSingle();
      if (error) throw error;
      return data?.state_code ?? null;
    },
    enabled: Boolean(vendorId) && enabled,
    staleTime: 5 * 60 * 1000,
  });
}

export interface NewAd {
  title: string;
  productId?: string | null;
  imageUrl?: string | null;
  dailyBudget?: number | null;
  placement?: string | null;
  status?: AdStatus;
  endsAt?: string | null;
}

export async function createAd(vendorId: string, a: NewAd): Promise<void> {
  const { error } = await supabase.from("advertisements").insert({
    vendor_id: vendorId,
    title: a.title,
    product_id: a.productId ?? null,
    image_url: a.imageUrl ?? null,
    daily_budget: a.dailyBudget ?? null,
    placement: a.placement ?? null,
    // 'draft', never 'active'. A campaign reaches buyers only through payment
    // (which lands it on pending_review) and then admin approval. The RLS
    // INSERT policy refuses status='active' from a vendor anyway; this makes
    // the intent explicit rather than relying on being refused.
    status: a.status ?? "draft",
    starts_at: new Date().toISOString(),
    ends_at: a.endsAt ?? null,
  });
  if (error) throw error;
}

// ── Status changes go through the review RPCs, never a bare UPDATE ──────────
//
// A client UPDATE that RLS denies matches zero rows and PostgREST reports
// SUCCESS — the vendor would see "Campaign paused" and it would still be
// running. Each RPC below checks authorization inside itself and RAISES, so a
// refusal actually surfaces here as a thrown error.

/** Vendor pauses their own running campaign. */
export async function pauseMyCampaign(id: string, reasonCode?: string): Promise<void> {
  const { error } = await supabase.rpc("pause_ad_campaign_by_vendor", {
    p_ad_id: id,
    p_reason_code: reasonCode ?? undefined,
  });
  if (error) throw error;
}

/**
 * Resume. Returns where it landed — 'active' or 'scheduled' — because a
 * campaign resumed before its start date must not claim to be live.
 * Raises if an admin was the one who paused it.
 */
export async function resumeMyCampaign(id: string): Promise<string> {
  const { data, error } = await supabase.rpc("resume_ad_campaign", { p_ad_id: id });
  if (error) throw error;
  return (data as string | null) ?? "active";
}

/** changes_requested → pending_review, after the vendor has edited the campaign. */
export async function resubmitMyCampaign(id: string): Promise<void> {
  const { error } = await supabase.rpc("resubmit_ad_campaign", { p_ad_id: id });
  if (error) throw error;
}

/** A campaign Cosora sent back, as the Edit and resubmit dialog needs it. */
export interface CampaignForEdit {
  id: string;
  title: string;
  imageUrl: string | null;
  productId: string | null;
  /** The promoted listing's pictures, in the listing's order. Empty for a seal or certificate campaign. */
  pictures: string[];
  targetCategories: string[];
  targetCities: string[];
  targetStates: string[];
  targetCountries: string[];
}

const textList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

/** The seller's own campaign, only while it is waiting for their changes; null otherwise. */
export async function fetchCampaignForEdit(id: string): Promise<CampaignForEdit | null> {
  const { data, error } = await supabase
    .from("advertisements")
    .select("id, title, image_url, product_id, status, target_categories, target_cities, target_states, target_countries, products ( product_images ( url, position ) )")
    .eq("id", id)
    .eq("status", "changes_requested")
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const row = data as unknown as {
    id: string; title: string; image_url: string | null; product_id: string | null;
    target_categories: unknown; target_cities: unknown; target_states: unknown; target_countries: unknown;
    products: { product_images: { url: string; position: number }[] | null } | null;
  };
  const pictures = [...(row.products?.product_images ?? [])].sort((a, b) => a.position - b.position).map((i) => i.url);
  return {
    id: row.id, title: row.title, imageUrl: row.image_url, productId: row.product_id,
    // The picture in use is always offered, even when the listing no longer carries it.
    pictures: row.image_url && !pictures.includes(row.image_url) ? [row.image_url, ...pictures] : pictures,
    targetCategories: textList(row.target_categories), targetCities: textList(row.target_cities),
    targetStates: textList(row.target_states), targetCountries: textList(row.target_countries),
  };
}

/** What a seller may change after "changes needed" (enforce_ads_moderation's list). Only the keys present are sent. */
export interface CampaignEdit {
  title?: string;
  imageUrl?: string | null;
  targetCategories?: string[];
  targetCities?: string[];
  targetStates?: string[];
  targetCountries?: string[];
}

/**
 * Saves the seller's changes, then sends the campaign back to review (changes_requested → pending_review).
 * The update asks for the row back: one that RLS or the status filter turned away matches nothing and would
 * otherwise read as saved. A refusal by the database (the plan's reach) surfaces as its own message.
 */
export async function saveAndResubmitCampaign(id: string, changes: CampaignEdit): Promise<void> {
  const patch: {
    title?: string; image_url?: string | null;
    target_categories?: string[] | null; target_cities?: string[] | null;
    target_states?: string[]; target_countries?: string[];
  } = {};
  if (changes.title !== undefined) patch.title = changes.title;
  if (changes.imageUrl !== undefined) patch.image_url = changes.imageUrl;
  // Empty means "everyone" / "everywhere", stored the way the booking form stores it.
  if (changes.targetCategories !== undefined) patch.target_categories = changes.targetCategories.length ? changes.targetCategories : null;
  if (changes.targetCities !== undefined) patch.target_cities = changes.targetCities.length ? changes.targetCities : null;
  if (changes.targetStates !== undefined) patch.target_states = changes.targetStates;
  if (changes.targetCountries !== undefined) patch.target_countries = changes.targetCountries;
  if (Object.keys(patch).length > 0) {
    const { data, error } = await supabase
      .from("advertisements").update(patch).eq("id", id).eq("status", "changes_requested").select("id");
    if (error) throw error;
    if (!data?.length) throw new Error("This campaign is no longer waiting for changes. Refresh the page and look again.");
  }
  await resubmitMyCampaign(id);
}

/** Convenience for the dashboard's single pause/resume toggle. */
export async function setCampaignRunning(id: string, running: boolean): Promise<void> {
  if (running) await resumeMyCampaign(id);
  else await pauseMyCampaign(id);
}

export async function deleteAd(id: string): Promise<void> {
  const { error } = await supabase.from("advertisements").delete().eq("id", id);
  if (error) throw error;
}

// ─────────────────────────────────────────────────────────────
// Buyer-facing: active ads that promote a live product, surfaced as
// "Sponsored" placements in the buyer feed. Read through a SECURITY DEFINER
// RPC so buyers get only safe fields (never budgets) and don't need table
// read access. Impressions/clicks are bumped via dedicated RPCs.
// ─────────────────────────────────────────────────────────────
export interface ActiveAd {
  adId: string;
  productId: string | null;
  title: string;
  placement: string | null;
  productName: string | null;
  price: string | null;
  imageUrl: string | null;
  vendorId: string | null;
  vendorName: string | null;
  /** Promoted product's category, e.g. "T-shirts/Tops". Returned by the RPC so
   *  buyers never have to read `products`/`advertisements` directly for it. */
  categoryName: string | null;
  /**
   * True while a `wholesalerPick` campaign is inside its paid 72-hour
   * guaranteed-exposure window, during which active_ads() orders it ahead of
   * every non-bumped campaign in the slot. Surfaced so the card can say so —
   * a placement that outranks everything else should be visibly labelled, not
   * silently privileged.
   */
  isBumped: boolean;
}

interface RawActiveAd {
  ad_id: string; product_id: string | null; title: string; placement: string | null;
  product_name: string | null; price_value: number | null; currency: string | null;
  image_url: string | null; vendor_id: string | null; vendor_name: string | null;
  category_name: string | null; is_bumped: boolean | null;
}

// categoryId (optional) filters serving to ads targeting that category, plus
// untargeted ads — real category targeting where a buyer category signal exists
// (e.g. the product-detail page's own category).
//
// placements (optional) restricts the slot to specific ad types, matched
// SERVER-SIDE against the comma-joined `placement` column. Filtering client-side
// after the LIMIT would let a rail come back empty purely because its ad types
// happened to fall outside the first N rows.
//
// categoryIds (optional) is the plural form, for a page whose context is a SET
// of categories — For You, where the context is the buyer's stored preferences
// and each preference covers several taxonomy rows. UNIONed with categoryId,
// not intersected: both describe context the viewer is in.
//
// searchQuery (optional) is what the buyer searched for, on the search results
// page only. The rail then asks search_ads() (2026-10-13), which puts campaigns
// whose promoted product is semantically near the search first and fills the
// rest exactly as active_ads() would. The comparison happens in the database:
// the query's embedding never reaches the browser, and neither does how near a
// campaign was. A search with no embedding gets active_ads()'s rows unchanged.
async function fetchActiveAds(
  max: number,
  categoryId?: string | null,
  placements?: readonly string[] | null,
  categoryIds?: readonly string[] | null,
  searchQuery?: string | null,
): Promise<ActiveAd[]> {
  const filter_placements = placements && placements.length ? [...placements] : undefined;
  const { data, error } = searchQuery
    ? await supabase.rpc("search_ads", {
        query: searchQuery,
        max_count: max,
        filter_placements,
        // search_ads() takes one list: the single category and the set are the same context.
        filter_categories: [...(categoryId ? [categoryId] : []), ...(categoryIds ?? [])].length
          ? [...(categoryId ? [categoryId] : []), ...(categoryIds ?? [])]
          : undefined,
      })
    : await supabase.rpc("active_ads", {
        max_count: max,
        filter_category: categoryId ?? undefined,
        filter_placements,
        filter_categories: categoryIds && categoryIds.length ? [...categoryIds] : undefined,
      });
  if (error) throw error;
  return ((data ?? []) as RawActiveAd[]).map((a) => ({
    adId: a.ad_id,
    productId: a.product_id,
    title: a.title,
    placement: a.placement,
    productName: a.product_name,
    price: a.price_value != null ? priceText(a.currency ?? "₹", Number(a.price_value)) : null,
    imageUrl: a.image_url,
    vendorId: a.vendor_id,
    vendorName: a.vendor_name,
    categoryName: a.category_name,
    isBumped: Boolean(a.is_bumped),
  }));
}

export function useActiveAds(
  max = 12,
  categoryId?: string | null,
  placements?: readonly string[] | null,
  categoryIds?: readonly string[] | null,
  searchQuery?: string | null,
) {
  return useQuery(activeAdsQuery(max, categoryId, placements, categoryIds, searchQuery));
}

/** The same read as useActiveAds(), for starting it before the page renders (lib/reads/home.ts). */
export function activeAdsQuery(
  max: number,
  categoryId?: string | null,
  placements?: readonly string[] | null,
  categoryIds?: readonly string[] | null,
  searchQuery?: string | null,
) {
  const search = searchQuery?.trim() || null;
  return {
    queryKey: [
      "advertisements", "active", max, categoryId ?? null,
      placements ? [...placements].sort().join(",") : null,
      categoryIds ? [...categoryIds].sort().join(",") : null,
      search,
    ] as const,
    queryFn: () => fetchActiveAds(max, categoryId, placements, categoryIds, search),
    staleTime: 60_000,
  };
}

/**
 * The way every Phase 5 rail should ask for inventory: name the slot, and the
 * ad types and size come from AD_SLOTS. A page cannot then quietly render an
 * ad type the placement plan never gave it a slot for.
 */
export function useAdSlot(slot: AdSlotId, categoryId?: string | null, categoryIds?: readonly string[] | null) {
  const spec = AD_SLOTS[slot];
  return useActiveAds(spec.max, categoryId, spec.types, categoryIds);
}

/**
 * The same inventory, already cut into the slot's repeating blocks — for pages
 * that render the ad markup themselves (New Arrivals' Brand Picks, For You)
 * rather than mounting SponsoredRail, which does its own slicing.
 *
 * One fetch, N disjoint slices: `blocks[0]` and `blocks[1]` never share a
 * campaign, so putting them at different depths of a feed gives the page more
 * sponsored positions without showing any vendor's ad twice. Short inventory
 * yields fewer non-empty blocks, never a repeat — three live campaigns across a
 * 3x4 slot is one block of three, not three blocks of the same three.
 */
export function useAdSlotBlocks(
  slot: AdSlotId,
  categoryId?: string | null,
  categoryIds?: readonly string[] | null,
): ActiveAd[][] {
  // Annotated rather than inferred: AD_SLOTS[slot] on a generic AdSlotId is the
  // union of every slot's literal type, and `repeat` is absent from the deferred
  // one, so the union has no such property.
  const spec: AdSlot = AD_SLOTS[slot];
  const { data } = useActiveAds(spec.max, categoryId, spec.types, categoryIds);
  return useMemo(() => {
    const count = spec.repeat ? spec.repeat.blocks : 1;
    return Array.from({ length: count }, (_, i) => adSlotBlock(slot, data ?? [], i));
  }, [slot, spec, data]);
}

/**
 * Category context for pages whose own vocabulary is curated rather than
 * taxonomic (the Trends chips). Resolves display names to a real categories
 * row so targeting can be evaluated against the one taxonomy.
 *
 * Returns undefined while loading and null when nothing matched — the caller
 * passes that straight through, and `null` means "no category context", which
 * active_ads() treats as "do not let category exclude anything" rather than
 * "match nothing".
 */
export function useResolvedCategoryId(candidates: readonly (string | null | undefined)[]) {
  const key = candidates.filter(Boolean).join("|");
  return useQuery({
    queryKey: ["category_id_by_name", key],
    queryFn: () => resolveCategoryIdByName(candidates),
    enabled: key.length > 0,
    staleTime: 30 * 60 * 1000,
  });
}

// ─────────────────────────────────────────────────────────────
// Real, anonymized category benchmarks for the Advertise → Competitor page
// (see ad_category_benchmarks RPC). No named competitors — aggregates only.
// ─────────────────────────────────────────────────────────────
export interface CategoryBenchmark {
  category_id: string; category_name: string; product_count: number;
  vendor_count: number; avg_price: number; avg_views: number; your_products: number;
}
export interface AdBenchmarks {
  has_data: boolean;
  categories: CategoryBenchmark[];
  reviews: { yours: number; peer_avg: number };
  photos: { yours: number; peer_avg: number };
  active_ads_in_categories: number;
  peer_vendor_count: number;
}

async function fetchAdBenchmarks(vendorId: string): Promise<AdBenchmarks> {
  const { data, error } = await supabase.rpc("ad_category_benchmarks", { v: vendorId });
  if (error) throw error;
  return (data as unknown as AdBenchmarks) ?? { has_data: false, categories: [], reviews: { yours: 0, peer_avg: 0 }, photos: { yours: 0, peer_avg: 0 }, active_ads_in_categories: 0, peer_vendor_count: 0 };
}

export function useAdBenchmarks(vendorId: string | undefined) {
  return useQuery({
    queryKey: ["ad_benchmarks", vendorId],
    queryFn: () => fetchAdBenchmarks(vendorId as string),
    enabled: Boolean(vendorId),
    staleTime: 5 * 60 * 1000,
  });
}

// Also expose a vendor's own live categories (id+name) for the ad targeting
// picker — the real DB categories the vendor sells in.
export interface AdCategoryOption { id: string; name: string }
async function fetchVendorCategories(vendorId: string): Promise<AdCategoryOption[]> {
  const { data: prods } = await supabase
    .from("products").select("category_id").eq("vendor_id", vendorId).not("category_id", "is", null);
  const ids = Array.from(new Set(((prods ?? []).map((p) => p.category_id).filter(Boolean)) as string[]));
  if (!ids.length) return [];
  const { data: cats } = await supabase.from("categories").select("id, name").in("id", ids);
  return ((cats ?? []) as AdCategoryOption[]).sort((a, b) => a.name.localeCompare(b.name));
}

export function useVendorCategories(vendorId: string | undefined) {
  return useQuery({
    queryKey: ["ad_categories", vendorId],
    queryFn: () => fetchVendorCategories(vendorId as string),
    enabled: Boolean(vendorId),
    staleTime: 5 * 60 * 1000,
  });
}

// ─────────────────────────────────────────────────────────────
// Campaign goal → where a click should land.
//
// The decision itself lives in `@/lib/adDestination`, a dependency-free module
// so it can be exercised by `scripts/ad-destination-check.mjs` without a
// browser or a session — it is the one branch here that changes real
// buyer-facing navigation and decides whether a vendor gets the traffic they
// paid for. Re-exported so call sites import it from the ads module as before.
// ─────────────────────────────────────────────────────────────
export { isProfileGoalAd, adDestination, PROFILE_GOAL_PLACEMENTS } from "@/lib/adDestination";

// Counter + event, side by side. The counters stay because the campaigns table
// and Cosora-Admin read advertisements.impressions/clicks directly; the event
// adds the timestamp, viewer and source the counter cannot carry.
//
// Both halves carry the same anonymous session id, so the count and the event describe the same viewer; signed-in
// viewers are keyed on auth.uid() inside the RPC. Every view of a running campaign is counted, with no cap (Mitra,
// 2026-11-18): ad_impression() no longer consults ad_frequency_capped() (review L-37 found this comment still said it
// did).
//
// Impressions are gathered for a second and sent in one ad_impressions() call (review M-33): a page showing a rail
// of ads made one request per ad. Call it when the ad is on screen (useAdImpressions()), never on mount. A tab going
// to the background sends what is waiting. The same call records each ad's `ad_impression` engagement event
// (20261120150000): the app no longer sends one log_engagement_event() per ad.
const IMPRESSION_BATCH_MS = 1000;
const IMPRESSION_BATCH_MAX = 48; // ad_impressions() refuses more in one call
const pendingImpressions: string[] = [];
let impressionTimer: ReturnType<typeof setTimeout> | null = null;
let flushOnHide = false;

function flushImpressions(): void {
  if (impressionTimer) clearTimeout(impressionTimer);
  impressionTimer = null;
  while (pendingImpressions.length) {
    const ads = pendingImpressions.splice(0, IMPRESSION_BATCH_MAX);
    // A supabase-js call is sent only once it is awaited or then'd.
    supabase.rpc("ad_impressions", { p_ads: ads, p_session: sessionId() ?? undefined }).then(() => undefined, () => undefined);
  }
}

export function logAdImpression(adId: string): void {
  pendingImpressions.push(adId);
  if (!flushOnHide && typeof document !== "undefined") {
    flushOnHide = true;
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") flushImpressions();
    });
  }
  if (pendingImpressions.length >= IMPRESSION_BATCH_MAX) flushImpressions();
  else if (!impressionTimer) impressionTimer = setTimeout(flushImpressions, IMPRESSION_BATCH_MS);
}

export async function logAdClick(adId: string): Promise<void> {
  await supabase.rpc("ad_click", { ad: adId, p_session: sessionId() ?? undefined });
  void logEngagement({ eventType: "ad_click", adId, source: "ad" });
}

/**
 * The seller's campaigns that hold an ad type the Cosora team does by hand (Mitra, 2026-11-17), and when the team marked
 * each done (null: not yet), with a broadcast's paid messages per listing. Keyed by campaign id. my_ad_manual_work() answers only for the caller.
 */
export function useMyAdManualWork(vendorId: string | undefined) {
  return useQuery({
    queryKey: ["ad_manual_work", vendorId],
    queryFn: async (): Promise<Map<string, { doneAt: string | null; messages: number | null }>> => {
      const { data, error } = await supabase.rpc("my_ad_manual_work");
      if (error) throw error;
      type Row = { ad_id: string; done_at: string | null; messages: number | null };
      return new Map(((data ?? []) as Row[]).map((r) => [r.ad_id, { doneAt: r.done_at, messages: r.messages }]));
    },
    enabled: Boolean(vendorId),
  });
}
