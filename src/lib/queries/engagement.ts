import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { windowStart } from "@/lib/queries/vendorAnalytics";

// ─────────────────────────────────────────────────────────────
// engagement_events — the visit-level event log.
//
// One table, seven event types (see the 20260907170000 migration for why one
// and not four). This module is both halves of it: the fire-and-forget WRITE
// used at every call site, and the vendor-side READ every rebuilt panel uses.
//
// THE COUNTERS ARE NOT REPLACED. `increment_product_view`, `ad_impression` and
// `ad_click` still run exactly as before and their columns are still what the
// buyer feed sorts on and the campaigns table reads. Each call site now does
// both writes side by side. That is deliberate: the counters carry history from
// before this table existed, and other surfaces read them directly.
//
// NOT-INSTALLED IS A DISTINCT STATE. Until the migration is applied, PostgREST
// answers PGRST205 ("could not find the table"). That is NOT the same as "no
// events yet", and collapsing the two is exactly how a broken page passes for
// an empty one (see claude.md, "Signed-out / loading / error / empty must stay
// four distinct states"). Every reader here reports `installed: false` in that
// case and the panels keep saying the feature is not switched on.
// ─────────────────────────────────────────────────────────────

export type EngagementEventType =
  | "product_view"
  | "profile_view"
  | "search_impression"
  | "search_click"
  | "ad_impression"
  | "ad_click"
  | "cta_click";

export type EngagementSource =
  | "organic_search"
  | "category_browse"
  | "recommendation"
  | "ad"
  | "external"
  | "direct";

/** Stable identifiers for tracked CTAs. Never a display label — the panel
 *  groups on these, so renaming one silently splits its history in two. */
export type CtaName =
  | "message"
  | "view_reviews"
  | "ask_more_reviews"
  | "upload_more_photos"
  | "promote_product"
  | "add_product";

export const CTA_LABELS: Record<CtaName | "call_now", string> = {
  call_now: "Call Now",
  message: "Message",
  view_reviews: "View Reviews",
  ask_more_reviews: "Ask for Reviews",
  upload_more_photos: "Upload Photos",
  promote_product: "Promote Product",
  add_product: "Add Product",
};

// ── Session id: signed-out dedup only ────────────────────────────────────────
// Deliberately `sessionStorage`, not `localStorage`: this is a fallback for
// counting one anonymous browsing session as one visitor, not a durable
// identifier for a person. It dies with the tab, which is the intended
// lifetime — a persistent anonymous id would be tracking, and the moment the
// viewer signs in the server ignores this value entirely (see
// log_engagement_event: session_id is only stored when auth.uid() is null).
const SESSION_KEY = "cosora_engagement_session";

// Exported so the ad counter RPCs carry the SAME anonymous session this log
// uses, and an ad's count and its events describe the same viewer. (Ads have
// no frequency cap since 2026-11-18; review L-37.)
export function sessionId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    let id = window.sessionStorage.getItem(SESSION_KEY);
    if (!id) {
      id = `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      window.sessionStorage.setItem(SESSION_KEY, id);
    }
    return id;
  } catch {
    // Private mode / storage disabled. A null session id just means this
    // anonymous view cannot be deduped, which is better than throwing inside a
    // navigation handler.
    return null;
  }
}

// ── Where the viewer came from ───────────────────────────────────────────────
//
// `source` has to be known at the DESTINATION (ProductDetail logs the view) but
// is only known at the ORIGIN (the search results page knows the click was a
// search result). Threading it through would mean adding router state to every
// `<Link to="/product/...">` in the buyer app and keeping them all in step.
//
// Instead the origin leaves a marker and the destination consumes it exactly
// once. The TTL is the important part: without it, a stale marker from a search
// ten minutes ago would relabel a later direct visit as organic search, which
// is worse than the honest `'direct'` default. sessionStorage rather than a
// module variable so it survives a full page load, which is what a hard
// navigation to /product/:id actually is.
const NAV_SOURCE_KEY = "cosora_nav_source";
const NAV_SOURCE_TTL_MS = 15_000;

/** Called by the surface the buyer is LEAVING, immediately before navigating. */
export function markNavSource(source: EngagementSource): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(NAV_SOURCE_KEY, JSON.stringify({ source, at: Date.now() }));
  } catch {
    // Storage unavailable — the destination falls back to 'direct'.
  }
}

/** Called once by the destination. Reads and clears; expired markers are dropped. */
export function consumeNavSource(): EngagementSource | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(NAV_SOURCE_KEY);
    if (!raw) return null;
    window.sessionStorage.removeItem(NAV_SOURCE_KEY);
    const parsed = JSON.parse(raw) as { source?: EngagementSource; at?: number };
    if (!parsed.source || typeof parsed.at !== "number") return null;
    return Date.now() - parsed.at <= NAV_SOURCE_TTL_MS ? parsed.source : null;
  } catch {
    return null;
  }
}

/**
 * The source of a visit no surface marked (2026-12-12, analytics test plan): another site, when this is the first page
 * of the visit and the browser came from a different address; otherwise 'direct'. `document.referrer` keeps the page
 * the visit started from for the whole session, so it only means something on the first page.
 */
export function unmarkedSource(): EngagementSource {
  if (typeof window === "undefined") return "direct";
  try {
    const first = ((window.history.state as { idx?: number } | null)?.idx ?? 0) === 0;
    const from = document.referrer ? new URL(document.referrer).origin : null;
    return first && from && from !== window.location.origin ? "external" : "direct";
  } catch {
    return "direct";
  }
}

/** Marks the next product visit as coming from a recommendation, when a tap inside `e` opens a listing. */
export function markRecommendationClick(e: { target: EventTarget | null }): void {
  const el = e.target instanceof Element ? e.target : null;
  if (el?.closest('a[href^="/product/"]')) markNavSource("recommendation");
}

export interface LogEngagementInput {
  eventType: EngagementEventType;
  /** Only needed for events with no product or ad to derive the vendor from. */
  vendorId?: string | null;
  productId?: string | null;
  adId?: string | null;
  source?: EngagementSource | null;
  queryText?: string | null;
  ctaName?: CtaName | null;
}

/**
 * Fire-and-forget. Never awaited by a navigation handler, never throws, and
 * never blocks what the user actually asked for — same contract as the existing
 * `logAdImpression` / `logAdClick`. `viewer_id` is taken from auth.uid() inside
 * the RPC, so it is not a parameter here: a client that could name the viewer
 * could forge every unique-visitor and attribution figure on the page.
 */
export async function logEngagement(input: LogEngagementInput): Promise<void> {
  try {
    queue.push({
      p_event_type: input.eventType,
      p_vendor_id: input.vendorId ?? undefined,
      p_product_id: input.productId ?? undefined,
      p_ad_id: input.adId ?? undefined,
      p_session_id: sessionId() ?? undefined,
      p_source: input.source ?? undefined,
      p_query_text: input.queryText ?? undefined,
      p_cta_name: input.ctaName ?? undefined,
    });
    if (queue.length >= FLUSH_AT) void flushEngagement();
    else if (!timer) timer = setTimeout(() => void flushEngagement(), FLUSH_AFTER_MS);
  } catch {
    // Telemetry must never be load-bearing.
  }
}

// Events wait up to 2 s and go together (speed plan 4.6, 2026-11-27; log_engagement_events() in migration
// 20261127110000): search results sent 27 calls to Sydney, one per card. Every event still goes through
// log_engagement_event() in the database, so its limits are unchanged. Hiding the tab sends what is waiting.
type QueuedEvent = Record<string, string | undefined>;
const queue: QueuedEvent[] = [];
const FLUSH_AT = 25;
const FLUSH_AFTER_MS = 2000;
let timer: ReturnType<typeof setTimeout> | null = null;
let batchMissing = false; // the app reached a database without the batch function yet: one call per event

async function flushEngagement(): Promise<void> {
  if (timer) { clearTimeout(timer); timer = null; }
  while (queue.length) {
    const batch = queue.splice(0, 50);
    try {
      if (!batchMissing) {
        const { error } = await supabase.rpc("log_engagement_events" as never, { p_events: batch } as never);
        if (!error) continue;
        if (error.code !== "PGRST202") continue; // refused or failed: dropped, as a single call's failure was
        batchMissing = true;
      }
      await Promise.all(batch.map((e) => supabase.rpc("log_engagement_event", e as never).then(() => undefined, () => undefined)));
    } catch {
      // Telemetry must never be load-bearing.
    }
  }
}

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && queue.length) void flushEngagement();
  });
}

// ── Reading ──────────────────────────────────────────────────────────────────

/**
 * A seller's figures over one window, counted by the database (vendor_engagement_summary, 2026-12-05, review AR2-H2).
 * Raw events are kept 90 days; older India days come from daily totals. The seller's browser used to download the raw
 * rows (newest 10,000, of which the API hands back at most 1,000) and count them here, so a busy seller's figures
 * stopped growing at 1,000 events without saying so. Nothing in the answer names a visitor (SH-077), and a search term
 * appears only once 3 different signed-in visitors used it.
 */
export interface EngagementSummary {
  days: number;
  /** First India day in the window (YYYY-MM-DD). */
  since: string;
  /** First day read from raw events; days before it come from daily totals. */
  rawFrom: string;
  /** True when part of the window is older than the 90 raw days: visitors there add up each day's visitors. */
  visitorsIncludeDailyTotals: boolean;
  daily: { date: string; views: number; adClicks: number }[];
  sources: { source: EngagementSource | null; count: number }[];
  productViews: number;
  signedOutViews: number;
  visitors: number;
  queries: { term: string | null; impressions: number; clicks: number }[];
  ad: { profileViews: number; productViews: number };
  ctas: { name: string; count: number }[];
}

export interface EngagementWindow {
  /** False when the function does not exist yet — NOT the same as "no events". */
  installed: boolean;
  summary: EngagementSummary | null;
}

/** How many days of raw events the database keeps (admin.engagement_raw_days()). */
export const ENGAGEMENT_RAW_DAYS = 90;

async function fetchEngagementWindow(vendorId: string, days: number): Promise<EngagementWindow> {
  void vendorId; // the function reads the caller from the session
  const { data, error } = await supabase.rpc("vendor_engagement_summary" as never, { p_days: days } as never);

  if (error) {
    // PGRST202 = function absent from the schema cache, i.e. the migration has not been applied.
    // Anything else is a genuine failure and must surface.
    if (error.code === "PGRST202") return { installed: false, summary: null };
    throw error;
  }

  const j = (data ?? {}) as {
    days?: number; since?: string; raw_from?: string; visitors_include_daily_totals?: boolean;
    daily?: { date: string; views: number; ad_clicks: number }[];
    sources?: { source: string | null; count: number }[];
    product_views?: number; signed_out_views?: number; visitors?: number;
    queries?: { term: string | null; impressions: number; clicks: number }[];
    ad?: { profile_views?: number; product_views?: number };
    ctas?: { name: string; count: number }[];
  };
  return {
    installed: true,
    summary: {
      days: Number(j.days ?? days),
      since: j.since ?? "",
      rawFrom: j.raw_from ?? "",
      visitorsIncludeDailyTotals: Boolean(j.visitors_include_daily_totals),
      daily: (j.daily ?? []).map((d) => ({ date: d.date, views: Number(d.views), adClicks: Number(d.ad_clicks) })),
      sources: (j.sources ?? []).map((s) => ({ source: s.source as EngagementSource | null, count: Number(s.count) })),
      productViews: Number(j.product_views ?? 0),
      signedOutViews: Number(j.signed_out_views ?? 0),
      visitors: Number(j.visitors ?? 0),
      queries: (j.queries ?? []).map((q) => ({ term: q.term, impressions: Number(q.impressions), clicks: Number(q.clicks) })),
      ad: { profileViews: Number(j.ad?.profile_views ?? 0), productViews: Number(j.ad?.product_views ?? 0) },
      ctas: (j.ctas ?? []).map((c) => ({ name: c.name, count: Number(c.count) })),
    },
  };
}

export function useEngagementWindow(vendorId: string | undefined, days: number) {
  return useQuery({
    queryKey: ["engagement_events", vendorId, days],
    queryFn: () => fetchEngagementWindow(vendorId as string, days),
    enabled: Boolean(vendorId),
    // The table may not exist yet; a missing table is a stable answer, not a
    // transient failure, so there is nothing to retry.
    retry: false,
  });
}

// ── Derivations (all pure over a fetched window) ─────────────────────────────

export interface DayPoint {
  /** ISO date, YYYY-MM-DD, in the viewer's local time. */
  date: string;
  /** Short label for the axis ("7 Sep" / "Mon"). */
  name: string;
  views: number;
  adClicks: number;
}

const DAY_MS = 86_400_000;

/** One bucket per day across the whole window, including days with no events —
 *  a gap-free axis, so a quiet Sunday reads as zero rather than disappearing.
 *  India days, whatever the browser's clock (2026-12-12): the database counts India days, and buckets keyed by the
 *  browser's own date dropped today's figures for a seller in Los Angeles. */
export function dailySeries(win: EngagementWindow | undefined, days: number): DayPoint[] {
  const buckets = new Map<string, DayPoint>();
  const now = new Date();
  const labelFmt: Intl.DateTimeFormatOptions =
    days <= 7 ? { weekday: "short", timeZone: INDIA } : { day: "numeric", month: "short", timeZone: INDIA };

  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * DAY_MS);
    const key = indiaDateKey(d);
    buckets.set(key, { date: key, name: d.toLocaleDateString("en-IN", labelFmt), views: 0, adClicks: 0 });
  }

  // The database answers in India days (YYYY-MM-DD), the same keys as the buckets for India time.
  for (const d of win?.summary?.daily ?? []) {
    const b = buckets.get(d.date);
    if (!b) continue;
    b.views += d.views;
    b.adClicks += d.adClicks;
  }

  return Array.from(buckets.values());
}

const INDIA = "Asia/Kolkata";
const indiaKeyFmt = new Intl.DateTimeFormat("en-CA", { timeZone: INDIA, year: "numeric", month: "2-digit", day: "2-digit" });
/** YYYY-MM-DD of the India day `d` falls on. */
function indiaDateKey(d: Date): string {
  return indiaKeyFmt.format(d);
}

export const SOURCE_LABELS: Record<EngagementSource, string> = {
  organic_search: "Search",
  category_browse: "Category browse",
  recommendation: "Recommendations",
  ad: "Ads",
  external: "External links",
  direct: "Direct",
};

export interface SourceBucket { source: EngagementSource; label: string; count: number; percent: number }

/** Real Traffic Sources — the card removed in Phase 1.3, now backed by data. */
export function trafficSources(win: EngagementWindow | undefined): SourceBucket[] {
  const counts = new Map<EngagementSource, number>();
  let total = 0;
  for (const r of win?.summary?.sources ?? []) {
    const s = r.source ?? "direct";
    counts.set(s, (counts.get(s) ?? 0) + r.count);
    total += r.count;
  }
  return Array.from(counts, ([source, count]) => ({
    source,
    label: SOURCE_LABELS[source] ?? source,
    count,
    percent: total ? Math.round((count / total) * 100) : 0,
  })).sort((a, b) => b.count - a.count);
}

export interface VisitorCounts {
  totalViews: number;
  uniqueVisitors: number;
  /** Views that came from a signed-out session (deduped by session_id). */
  signedOutViews: number;
  /** Part of the range is older than the raw window: there, each day's visitors are added up (a visitor who came on
   *  two days counts twice). The page says so. */
  includesDailyTotals: boolean;
}

/**
 * Unique visitors ALONGSIDE total views, never instead of it — they answer
 * different questions and one is always smaller. `coalesce(viewer_id,
 * session_id)`: a signed-in viewer is one person however many tabs they open;
 * a signed-out one can only be deduped within their session, so this is a lower
 * bound on reach, not a headcount.
 */
export function visitorCounts(win: EngagementWindow | undefined): VisitorCounts {
  // The database keys a visitor by account, else session, else the event itself (never merged into one).
  const s = win?.summary;
  return {
    totalViews: s?.productViews ?? 0,
    uniqueVisitors: s?.visitors ?? 0,
    signedOutViews: s?.signedOutViews ?? 0,
    includesDailyTotals: s?.visitorsIncludeDailyTotals ?? false,
  };
}

export interface QueryPerformanceRow {
  term: string;
  impressions: number;
  clicks: number;
  /** Clicks ÷ impressions, 0-100. null when the term has no impressions. */
  ctr: number | null;
}

/**
 * Search-query performance, the Amazon SQP shape: per term, impressions →
 * clicks. Deliberately NOT a platform-wide rank or share-of-voice claim: these
 * rows are only this vendor's own impressions, so the sample cannot support a
 * statement about how the term performs across Cosora.
 */
/** The row for searches whose words aren't shown: fewer than 3 different visitors used them (SH-077). */
export const OTHER_SEARCHES = "Other searches";

export function queryPerformance(win: EngagementWindow | undefined): QueryPerformanceRow[] {
  const agg = new Map<string, { impressions: number; clicks: number }>();
  for (const r of win?.summary?.queries ?? []) {
    const term = (r.term ?? "").trim().toLowerCase() || OTHER_SEARCHES;
    const cur = agg.get(term) ?? { impressions: 0, clicks: 0 };
    cur.impressions += r.impressions;
    cur.clicks += r.clicks;
    agg.set(term, cur);
  }
  return Array.from(agg, ([term, v]) => ({
    term,
    impressions: v.impressions,
    clicks: v.clicks,
    ctr: v.impressions > 0 ? Math.round((v.clicks / v.impressions) * 100) : null,
  })).sort((a, b) => Number(a.term === OTHER_SEARCHES) - Number(b.term === OTHER_SEARCHES)
    || b.impressions - a.impressions || b.clicks - a.clicks);
}

export interface AdAttribution {
  /** profile_view events with source='ad'. */
  profileViews: number;
  /** product_view events with source='ad'. */
  productViews: number;
}

/**
 * Ad-attributed traffic, split two ways and never merged into one number.
 * A storefront visit and a product visit are different outcomes bought by
 * different campaign goals (Amazon reports Brand Store Page Visits separately
 * from product traffic for exactly this reason), and a vendor who paid for
 * "Visit your profile" needs to see whether that is what they got.
 */
export function adAttribution(win: EngagementWindow | undefined): AdAttribution {
  return {
    profileViews: win?.summary?.ad.profileViews ?? 0,
    productViews: win?.summary?.ad.productViews ?? 0,
  };
}

export interface CtaRow { name: string; label: string; count: number }

/**
 * CTA performance. `callCount` folds the pre-existing `calls` table in as one
 * more row rather than reporting Call Now separately — it was the only tracked
 * CTA before this table existed, and splitting the picture across two surfaces
 * is what made it easy to miss that nothing else was tracked at all.
 */
/** The buttons a BUYER presses about a seller. The rest of CtaName are the seller's own buttons (Promote Product, Add
 *  Product…), which were listed here as if buyers had tapped them (2026-12-12, analytics test plan). */
const BUYER_CTAS = new Set<string>(["message", "view_reviews"]);

export function ctaPerformance(win: EngagementWindow | undefined, callCount: number): CtaRow[] {
  const counts = new Map<string, number>();
  for (const r of win?.summary?.ctas ?? []) {
    if (!r.name || !BUYER_CTAS.has(r.name)) continue;
    counts.set(r.name, (counts.get(r.name) ?? 0) + r.count);
  }
  const rows: CtaRow[] = Array.from(counts, ([name, count]) => ({
    name,
    label: CTA_LABELS[name as CtaName] ?? name,
    count,
  }));
  if (callCount > 0) rows.push({ name: "call_now", label: CTA_LABELS.call_now, count: callCount });
  return rows.sort((a, b) => b.count - a.count);
}
