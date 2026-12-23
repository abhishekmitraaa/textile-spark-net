// ─────────────────────────────────────────────────────────────
// Subscription plan model — pure types + helpers (JSX-free so it can be
// imported anywhere without breaking fast-refresh). The shapes here mirror the
// subscription_plans table and the get_vendor_plan() RPC exactly.
// ─────────────────────────────────────────────────────────────

import { formatCurrency } from "@/lib/currency";

export type PlanId = "free" | "basic" | "silver" | "gold" | "vip";

export type AdLocationScope = "none" | "state_1" | "state_4" | "pan_india" | "global";

// Enforceable limits (subscription_plans.limits jsonb). product_cap = -1 means
// unlimited. leads_per_month is -1 on every plan since RFQ/leads R2 (Mitra,
// 2026-10-02): leads are the same on every plan, and nothing enforces it since the lead-cap trigger was dropped
// (2026-12-05, VS-D2); nothing in the app shows it.
export interface PlanLimits {
  leads_per_month: number;
  product_cap: number;
  ad_location_scope: AdLocationScope;
  has_verified_badge: boolean;
  search_boost_tier: number;
  has_dedicated_am: boolean;
  has_realtime_alerts: boolean;
  has_crm: boolean;
  has_auto_catalog: boolean;
  /** PDF catalogues a plan without automatic upload may keep (Free: 1; -1 unlimited; Mitra 2026-11-13).
   *  Rejected ones don't count. enforce_catalogue_plan() decides; this only explains. */
  catalogues_max?: number;
  has_international: boolean;
  /** How the plan tells a vendor about a matching requirement (subscriptions P6): app, email,
   *  whatsapp, sms as it happens; digest for the daily email. Absent before that migration. */
  lead_alert_channels?: string[];
  /** VIP: told before other plans. */
  lead_alert_priority?: boolean;
}

// Human display strings for the comparison table (subscription_plans.display).
export interface PlanDisplay {
  leads: string;
  products: string;
  international: string;
  ad: string;
  trust: string;
  search: string;
  account_manager: string;
  lead_channel: string;
  alerts: string;
  crm: string;
  catalog: string;
}

export interface Plan {
  id: PlanId;
  name: string;
  monthly_price: number;
  yearly_price: number;
  currency: string;
  is_invite_only: boolean;
  sort_order: number;
  limits: PlanLimits;
  display: PlanDisplay;
}

export interface PlanUsage {
  products_used: number;
  /** Listings paused for being over the plan's limit (subscriptions P4); absent before it. */
  products_paused?: number;
  leads_used: number;
  period_start: string;
  period_end: string;
}

// Output of the get_vendor_plan() RPC — the single read model for the current
// vendor's effective plan + limits + live usage.
export interface VendorPlan {
  vendor_id: string;
  effective_plan_id: PlanId;
  /** active, grace (the period is over, the grace days aren't: still the plan) or free. */
  status: string;
  billing_cycle: "monthly" | "yearly";
  auto_renew: boolean;
  current_period_start: string;
  current_period_end: string;
  subscription_end: string | null;
  /** In the grace days: when they end and the plan lapses to Free (subscriptions P4). */
  grace_until?: string | null;
  /** How many grace days this account gets after a plan's end (0: none). */
  grace_days?: number;
  is_invite_only: boolean;
  is_verified_admin: boolean;
  trust_seal: boolean;
  plan: Plan;
  limits: PlanLimits;
  usage: PlanUsage;
  /**
   * A paid downgrade (or yearly → monthly) waiting for the current period to end
   * (2026-10-02). subscription_end already includes it; the plan switches on
   * scheduled_from. Absent before that migration is applied.
   */
  scheduled_plan_id?: PlanId | null;
  scheduled_plan_name?: string | null;
  scheduled_billing_cycle?: "monthly" | "yearly" | null;
  scheduled_from?: string | null;
  /**
   * The plan in force was given by Cosora (a subscription_grants row for this subscription, plan and end) and
   * nothing is paid for it (VS-M7, 20261205160000). Absent before that migration.
   */
  complimentary?: boolean;
}

// ── Limit helpers ─────────────────────────────────────────────
export const isUnlimited = (cap: number): boolean => cap == null || cap < 0;

export function capReached(used: number, cap: number): boolean {
  if (isUnlimited(cap)) return false;
  return used >= cap;
}

export function remaining(used: number, cap: number): number {
  if (isUnlimited(cap)) return Infinity;
  return Math.max(0, cap - used);
}

export function usagePct(used: number, cap: number): number {
  if (isUnlimited(cap) || cap === 0) return 0;
  return Math.min(100, Math.round((used / cap) * 100));
}

// ── Trust seal ────────────────────────────────────────────────
// Displayed seal = admin verification OR an active PAID subscription OR an
// active ad-purchased verification (trustedSeal / verifiedCertificate). Because
// every paid tier grants the badge (per spec), an in-future plan_expires_at is
// sufficient to signal an active paid plan without a plans lookup;
// ad_verified_until is the denormalised max expiry of any ad-purchased seal.
// This never writes vendor_profiles.is_verified, so none of these three sources
// can erase or silently grant another's meaning.
function futureTs(iso: string | null | undefined): boolean {
  if (!iso) return false;
  const t = new Date(iso).getTime();
  return Number.isFinite(t) && t > Date.now();
}
export function trustSealFromParts(
  isVerified: boolean | null | undefined,
  planExpiresAt: string | null | undefined,
  adVerifiedUntil?: string | null | undefined,
): boolean {
  return Boolean(isVerified) || futureTs(planExpiresAt) || futureTs(adVerifiedUntil);
}

/**
 * Which seal a vendor carries (subscriptions P10): the same seal, in three variants. "vip"
 * (VIP trusted) and "gold" (Gold verified) while that paid plan is active; "verified" for any
 * other reason trustSealFromParts gives one; null for none. The app shows the Gold and VIP
 * variants only where the featured_listings switch is on for the viewer.
 */
export type SealTier = "verified" | "gold" | "vip";
export function sealTierFromParts(
  isVerified: boolean | null | undefined,
  planId: string | null | undefined,
  planExpiresAt: string | null | undefined,
  adVerifiedUntil?: string | null | undefined,
): SealTier | null {
  if (futureTs(planExpiresAt) && (planId === "vip" || planId === "gold")) return planId;
  return trustSealFromParts(isVerified, planExpiresAt, adVerifiedUntil) ? "verified" : null;
}

/** What each seal variant says. */
export const SEAL_TIER_LABEL: Record<SealTier, string> = {
  verified: "Verified seller",
  gold: "Gold verified seller",
  vip: "VIP trusted seller",
};

// ── Ad-location scope ─────────────────────────────────────────
export const AD_SCOPE_LABEL: Record<AdLocationScope, string> = {
  none: "Ads not included",
  state_1: "1 state",
  state_4: "Up to 4 states",
  pan_india: "Pan-India",
  global: "Custom / global",
};

// Max number of state targets a plan allows (Infinity = pan-India/global).
export function adStateAllowance(scope: AdLocationScope): number {
  switch (scope) {
    case "none": return 0;
    case "state_1": return 1;
    case "state_4": return 4;
    default: return Infinity; // pan_india / global
  }
}

export const canRunAds = (scope: AdLocationScope): boolean => scope !== "none";

// ── Formatting + pricing ──────────────────────────────────────
// Vendor billing is INR, always: this never converts (MPF-11's conversion is for
// buyer-facing product and quote prices only).
export function formatINR(n: number): string {
  return formatCurrency(n, "INR");
}

// Honest yearly discount vs. 12× monthly (seed uses 10× monthly = ~17%).
export function yearlySavingsPct(monthly: number, yearly: number): number {
  if (!monthly || !yearly) return 0;
  const full = monthly * 12;
  if (full <= 0) return 0;
  return Math.round(((full - yearly) / full) * 100);
}

export function yearlySavingsAmount(monthly: number, yearly: number): number {
  return Math.max(0, monthly * 12 - yearly);
}

// ── Per-tier visual treatment (badges / chips) ────────────────
export interface TierStyle {
  label: string;
  chip: string;   // tailwind classes for a small badge/chip
  ring: string;   // ring/border accent for cards
  /** The chip on the dark sidebar (2026-12-12: Silver's slate-on-slate chip couldn't be read there). */
  onDark: string;
}

export const TIER_STYLE: Record<PlanId, TierStyle> = {
  free:   { label: "Free",   chip: "bg-muted text-muted-foreground",                         ring: "border-border",        onDark: "bg-white/10 text-white/70" },
  basic:  { label: "Basic",  chip: "bg-sky-500/10 text-sky-600 dark:text-sky-400",           ring: "border-sky-500/30",    onDark: "bg-sky-400/20 text-sky-100" },
  silver: { label: "Silver", chip: "bg-slate-400/15 text-slate-600 dark:text-slate-300",     ring: "border-slate-400/40", onDark: "bg-slate-200/20 text-slate-50" },
  gold:   { label: "Gold",   chip: "bg-accent/15 text-accent",                               ring: "border-accent/40",     onDark: "bg-brand-vendor/40 text-white" },
  vip:    { label: "VIP",    chip: "bg-fuchsia-50 bg-gradient-to-r from-fuchsia-500/15 to-amber-400/15 text-fuchsia-700 hover:bg-fuchsia-100 dark:bg-fuchsia-950 dark:text-fuchsia-300", ring: "border-fuchsia-500/40", onDark: "bg-gradient-to-r from-fuchsia-500/40 to-amber-400/40 text-white" },
};

export function tierStyle(id: string | null | undefined): TierStyle {
  return TIER_STYLE[(id as PlanId)] ?? TIER_STYLE.free;
}
