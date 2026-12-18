import { priceText } from "@/lib/currency";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { logEngagement, sessionId } from "@/lib/queries/engagement";
import { AD_SLOTS, adSlotBlock, type AdPlaceId, type AdSlot, type AdSlotId } from "@/lib/adSlots";
import { countAdView, tiredAds } from "@/lib/adViews";
import { interestsSaved } from "@/lib/preferencesStore";
import { storedUserId } from "@/lib/storedUser";
import { useAuth } from "@/contexts/AuthContext";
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
   * guaranteed-exposure window, during which it goes first (in at most a third of
   * the place since 2026-12-18, once ads take turns). Surfaced so the card can say so —
   * a placement that outranks everything else should be visibly labelled, not
   * silently privileged.
   */
  isBumped: boolean;
  /**
   * Why this buyer sees it: it matches the `page`, what they did lately (`activity`), an `interest` they picked, or
   * only because it is its `turn`. Null while ads don't take turns (the switch `ad_rotation`): no menu is shown then.
   */
  why: "page" | "activity" | "interest" | "turn" | null;
  /** What it matched: a buyer interest's id (lib/buyerCategories.ts) or a category's name. */
  whyCategory: string | null;
}

interface RawActiveAd {
  ad_id: string; product_id: string | null; title: string; placement: string | null;
  product_name: string | null; price_value: number | null; currency: string | null;
  image_url: string | null; vendor_id: string | null; vendor_name: string | null;
  category_name: string | null; is_bumped: boolean | null;
  why: ActiveAd["why"]; why_category: string | null;
}

/**
 * Ads by place (2026-12-18, documentation/ad-rotation-personalised-plan-2026-12-18.md). A page says where it is and, when
 * it is about something, what: `ads_for_place()` (migration 20261218100000) does the rest. The ad types and the size
 * come from the database's list of places, so a browser can't ask for other types.
 *
 *  - `context`: the page's OWN subject, as categories.id values: the product's category, or a category the buyer chose.
 *    Never the buyer's interests: the database reads those from the account, and only while personalised ads are on.
 *    (Signed out on For You it is the interests picked in this browser: there is no account to read.)
 *  - `query`: what the buyer searched for, on the results page. Compared by meaning in the database; nothing about how
 *    near a campaign was reaches the browser.
 *  - `interests`: For You, signed in: the picks on screen. They are part of the key, so a new pick brings new ads, and
 *    the read waits for the pick to be saved; they are not sent.
 *
 * One set per visit: an ad must not change under a thumb about to tap it, so nothing refetches while the page is open,
 * and coming back within two minutes shows the same set. The viewer is part of the key: the next person on this phone
 * never sees ads chosen for the last one.
 */
export interface AdAsk {
  context?: readonly string[] | null;
  query?: string | null;
  viewer?: string;
  interests?: readonly string[] | null;
}

export const ADS_KEY = "ads_for_place";

export function adsForPlaceQuery(place: AdPlaceId, { context, query, viewer = "anon", interests }: AdAsk = {}) {
  const about = context?.length ? [...new Set(context)].sort() : null;
  const search = query?.trim().slice(0, 200) || null;
  return {
    queryKey: [ADS_KEY, place, viewer, about?.join(",") ?? null, search, interests ? [...interests].sort().join(",") : null] as const,
    queryFn: async (): Promise<ActiveAd[]> => {
      if (interests) await interestsSaved();
      const tired = tiredAds(viewer);
      // Arguments that say nothing are left out: a visitor's request is then the same for every visitor, and is
      // answered by the edge (lib/publicData.ts).
      const { data, error } = await supabase.rpc("ads_for_place", {
        p_place: place,
        ...(about ? { p_context: about } : {}),
        ...(search ? { p_query: search } : {}),
        ...(tired.length ? { p_tired: tired } : {}),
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
        why: a.why,
        whyCategory: a.why_category,
      }));
    },
    staleTime: Infinity,
    gcTime: 2 * 60_000,
  };
}

/** Who is looking: the account, or "anon". While the session is being read, the account stored in this browser. */
export function useAdViewer(): string {
  const { user, loading } = useAuth();
  return user?.id ?? (loading ? storedUserId() : "anon");
}

/**
 * The ads of one place. `ready: false` while the page's subject is still being looked up: asking twice would change the
 * cards on screen.
 */
export function useAdsForPlace(place: AdPlaceId, ask: Omit<AdAsk, "viewer"> = {}, ready = true) {
  const viewer = useAdViewer();
  return useQuery({ ...adsForPlaceQuery(place, { ...ask, viewer }), enabled: ready });
}

/**
 * The same ads, already cut into the slot's repeating blocks — for pages that render the ad markup themselves (New
 * Arrivals' Brand Picks, For You) rather than mounting SponsoredRail, which does its own slicing.
 *
 * One fetch, N disjoint slices: `blocks[0]` and `blocks[1]` never share a campaign, so putting them at different depths
 * of a feed gives the page more sponsored positions without showing any vendor's ad twice. Few ads make fewer non-empty
 * blocks, never a repeat — three live campaigns across a 3x4 slot is one block of three, not three blocks of the same
 * three.
 */
export function useAdSlotBlocks(slot: AdSlotId, ask: Omit<AdAsk, "viewer"> = {}, ready = true): ActiveAd[][] {
  // Annotated rather than inferred: AD_SLOTS[slot] on a generic AdSlotId is the
  // union of every slot's literal type, and `repeat` is absent from the deferred
  // one, so the union has no such property.
  const spec: AdSlot = AD_SLOTS[slot];
  const { data } = useAdsForPlace(slot, ask, ready);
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
 * passes that straight through, and `null` means "the page isn't about a
 * category", never "match nothing". `isLoading` is true only while a name is
 * being looked up: pass it on as `ready`, or the ads are asked for twice.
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
// to the background sends what is waiting.
//
// Since 2026-12-18 the call names the place (one call per place), because ads take turns by the views they had there,
// and the database keeps views as counts (admin.ad_view_queue), not as an engagement event per person: the two-argument
// ad_impressions() is for tabs opened before that. `p_session` is always sent, null when there is none: it is what
// tells the two functions apart.
const IMPRESSION_BATCH_MS = 1000;
const IMPRESSION_BATCH_MAX = 48; // ad_impressions() refuses more in one call
const pendingImpressions = new Map<AdPlaceId, string[]>();
let impressionTimer: ReturnType<typeof setTimeout> | null = null;
let flushOnHide = false;

function flushImpressions(): void {
  if (impressionTimer) clearTimeout(impressionTimer);
  impressionTimer = null;
  for (const [place, waiting] of pendingImpressions) {
    while (waiting.length) {
      const ads = waiting.splice(0, IMPRESSION_BATCH_MAX);
      // A supabase-js call is sent only once it is awaited or then'd.
      supabase.rpc("ad_impressions", { p_ads: ads, p_place: place, p_session: sessionId() ?? null }).then(() => undefined, () => undefined);
    }
  }
  pendingImpressions.clear();
}

export function logAdImpression(adId: string, place: AdPlaceId, viewer: string): void {
  countAdView(viewer, adId);
  const waiting = pendingImpressions.get(place) ?? [];
  waiting.push(adId);
  pendingImpressions.set(place, waiting);
  if (!flushOnHide && typeof document !== "undefined") {
    flushOnHide = true;
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") flushImpressions();
    });
  }
  if (waiting.length >= IMPRESSION_BATCH_MAX) flushImpressions();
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
