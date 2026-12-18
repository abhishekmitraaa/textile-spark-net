// ─────────────────────────────────────────────────────────────────────────────
// AD PRICING + CAMPAIGN ROW CONSTRUCTION — single source of truth.
//
// WHY THIS FILE EXISTS. Until 2026-09-14 the price table and the amount formula
// were copy-pasted into FOUR places that had to agree and had no way to prove
// they did:
//     supabase/functions/razorpay-create-order/index.ts   (computeAmountRupees)
//     supabase/functions/razorpay-verify-payment/index.ts (computeAmountPaise)
//     supabase/functions/razorpay-webhook/index.ts        (adRows)
//     src/pages/Advertisements.tsx                        (the price the vendor is SHOWN)
// The client copy is unavoidable (a browser cannot import a Deno edge module),
// but it now mirrors `src/lib/adPricing.ts`, and `scripts/ad-pricing-check.mjs`
// asserts the two tables and both formulas agree. The three edge functions all
// import THIS file, so there is exactly one server-side formula.
//
// ── THE BUG THIS FIXES (Mitra's decision, 2026-09-14) ──
//
// `trustedSeal` (₹44) and `verifiedCertificate` (₹199) are properties of the
// VENDOR, not of a product: buying either lights the verified badge on every one
// of that vendor's product cards, via vendor_ad_verifications →
// vendor_profiles.ad_verified_until. Proven live: Demo Textiles Co. bought the
// seal against ONE product and the badge renders on all six of their listings.
//
// But billing multiplied every placement by the number of products in the order
// AND by the number of days. So a vendor buying the ₹199 certificate across
// 3 products for 30 days was charged 199 × 30 × 3 = ₹17,910 for one printed
// certificate, and the fulfilment trigger created THREE parcels. On the 365-day
// ends_at the live certificate campaigns actually carry, it is ₹72,635.
//
// Vendor-level types are now:
//   * charged ONCE per order — not once per product, and not once per day
//   * materialised as ONE campaign row with product_id = null
//
// ── STILL WRONG, DELIBERATELY NOT CHANGED HERE (see todo.md) ──
//
// Six more types are ADVERTISED at a flat price (`period: ""` in the Advertise
// catalogue) but are still billed per-day by the `days` multiplier below:
// wholesalerPick ₹59, brandAd ₹69, webMobileCombo ₹129, fbInsta ₹59,
// googleProduct ₹59, socialCombo ₹99. Repricing six live products is a business
// decision, not an engineering one, so their behaviour is unchanged and the
// discrepancy is logged for Mitra rather than silently "fixed". The two
// vendor-level types above are the exception only because per-vendor billing
// that still scales with campaign length is not per-vendor billing in any
// useful sense.
// ─────────────────────────────────────────────────────────────────────────────

export const AD_PRICE: Record<string, number> = {
  openListing: 22, searchListing: 35, featuredProduct: 55, storePromotion: 99,
  directBroadcast: 15, wholesalerPick: 59, brandAd: 69, websiteBanner: 89,
  mobileBanner: 99, webMobileCombo: 129, fbInsta: 59, googleProduct: 59,
  socialCombo: 99, trustedSeal: 44, verifiedCertificate: 199,
};

/** Billed once per message, never per day. */
export const PER_MESSAGE_TYPES = new Set(["directBroadcast"]);

/**
 * Direct Broadcast is bought by the message (Mitra, 2026-11-17, "add the field for message"): ₹15 × messages, per
 * listing, whatever the days. The seller picks how many (10 to 10,000, 100 to start); the server clamps what it is sent
 * and keeps the count in the paid order's spec, where Cosora-Admin's Manual work reads it.
 */
export const BROADCAST_MESSAGES = { min: 10, max: 10_000, initial: 100 } as const;
export function clampMessages(n: unknown): number {
  const v = Math.floor(Number(n));
  if (!Number.isFinite(v)) return BROADCAST_MESSAGES.min;
  return Math.min(BROADCAST_MESSAGES.max, Math.max(BROADCAST_MESSAGES.min, v));
}

/**
 * About the VENDOR, not a product. Charged once for the whole order and
 * materialised as a single campaign row with no product_id.
 *
 * These are also the only types billed FLAT (no × days) today — see the header.
 */
export const VENDOR_LEVEL_TYPES = new Set(["trustedSeal", "verifiedCertificate"]);

/**
 * Ad types a seller can buy today (Seller Home audit SH-094, 2026-11-17): a slot buyers see, the badge, or the printed
 * certificate, or done by hand by the Cosora team (Facebook/Instagram, Google Shopping, their bundle, direct messages:
 * Mitra 2026-11-17). The website and mobile banners and their combo render nowhere yet, so they are refused before payment. The browser's copy is
 * sellableAdTypes() in src/lib/adSlots.ts; scripts/seller-medium-fixes-check.mjs holds them equal.
 */
export const SELLABLE_AD_TYPES = new Set([
  "brandAd", "directBroadcast", "fbInsta", "featuredProduct", "googleProduct", "openListing", "searchListing",
  "socialCombo", "storePromotion", "trustedSeal", "verifiedCertificate", "wholesalerPick",
]);
// fbInsta, googleProduct, socialCombo and directBroadcast are carried out by hand by the Cosora team after approval
// (Mitra, 2026-11-17; src/lib/adSlots.ts MANUAL_AD_TYPES). websiteBanner, mobileBanner and webMobileCombo stay unsold.

// ── Getting verified on its own (Seller Home audit SH-093, Mitra 2026-11-17: "Sell them to Free sellers") ──
// The Trusted Seal and the Verified Certificate are bought on their own, by any registered seller on any plan,
// Free included: they are about the seller, not an ad, so the plan's advertising reach doesn't apply. A purchase of
// only these needs no listing, and its length is set here, never by the browser: the seal 30 days; the certificate,
// printed and posted, a year (it carries the badge for that year too). Approval still grants the badge.
export const VERIFICATION_DAYS: Record<string, number> = { trustedSeal: 30, verifiedCertificate: 365 };
export const VERIFICATION_LABEL: Record<string, string> = { trustedSeal: "Trusted Seal", verifiedCertificate: "Verified Certificate" };

/** True when an order buys only the seal and/or the certificate (and nothing else, nothing unknown). */
export function isVerificationOnly(spec: { placementIds?: readonly string[] | null } | null | undefined): boolean {
  const ids = spec?.placementIds ?? [];
  return ids.length > 0 && ids.every((id) => VENDOR_LEVEL_TYPES.has(id));
}

/** A verification-only order as it is stored and published: no listings, no targeting, the server's length. */
export function verificationSpec<T extends { placementIds: string[] }>(spec: T): T & { days: number; items: []; campaignLabel: string } {
  const ids = [...new Set(spec.placementIds.filter((id) => VENDOR_LEVEL_TYPES.has(id)))];
  return {
    ...spec,
    placementIds: ids,
    days: Math.max(...ids.map((id) => VERIFICATION_DAYS[id] ?? 30)),
    items: [],
    campaignLabel: ids.map((id) => VERIFICATION_LABEL[id] ?? id).join(" + "),
    targetCategories: undefined,
    targetCities: undefined,
    targetStates: undefined,
    targetCountries: undefined,
  };
}

/** How many billing units one placement costs across a campaign of `days` (and `messages`, for a broadcast). */
export function unitsFor(id: string, days: number, messages?: unknown): number {
  if (PER_MESSAGE_TYPES.has(id)) return clampMessages(messages);
  if (VENDOR_LEVEL_TYPES.has(id)) return 1; // flat, for the life of the campaign
  return days;
}

export function clampDays(days: unknown): number {
  const n = Math.floor(Number(days) || 1);
  return Math.max(1, n);
}

/** Split a purchase's placements by how they are billed and materialised. */
export function splitPlacements(ids: readonly string[] | undefined | null): {
  perProduct: string[];
  vendorLevel: string[];
} {
  const list = (ids ?? []).filter((id) => AD_PRICE[id] != null);
  return {
    perProduct: list.filter((id) => !VENDOR_LEVEL_TYPES.has(id)),
    vendorLevel: list.filter((id) => VENDOR_LEVEL_TYPES.has(id)),
  };
}

/** Rupee subtotal for a set of placements over `days`, for ONE product. */
export function subtotalRupees(ids: readonly string[], days: number, messages?: unknown): number {
  return ids.reduce((sum, id) => {
    const price = AD_PRICE[id];
    return price ? sum + price * unitsFor(id, days, messages) : sum;
  }, 0);
}

export interface AdItem { productId: string; title: string; imageUrl: string | null }
export interface AdSpec {
  placementIds: string[];
  days: number;
  items: AdItem[];
  campaignLabel?: string;
  targetCategories?: string[];
  /** Older ads: a fixed list of cities and regions. Ads made with state targeting carry none. */
  targetCities?: string[];
  /** The states the ad reaches (india_states codes), and on VIP, countries outside India
   *  (subscriptions P5). Held to the vendor's plan by ../_shared/adReach.ts. */
  targetStates?: string[];
  targetCountries?: string[];
  /** Direct Broadcast's messages per listing (clampMessages). Absent when the order has no broadcast. */
  messages?: number;
  /** Set by razorpay-create-order, never by the browser: when each listing's campaign was expected to start, for those
   *  that had to wait for a place (_shared/adStart.ts). */
  startsTold?: Record<string, string>;
}

/**
 * The spec as it is priced and stored: a broadcast's message count clamped, and dropped when there is no broadcast,
 * so the count in ad_orders.spec is exactly what was charged.
 */
export function withMessages<T extends AdSpec>(spec: T): T {
  const next = { ...spec };
  if ((spec?.placementIds ?? []).some((id) => PER_MESSAGE_TYPES.has(id))) next.messages = clampMessages(spec.messages);
  else delete next.messages;
  return next;
}

/**
 * What the vendor actually owes, in rupees.
 *
 *   per-product placements × number of products   +   vendor-level placements × 1
 *
 * The vendor-level term is deliberately NOT multiplied by item count. That is
 * the whole fix.
 */
export function computeOrderRupees(spec: AdSpec): number {
  const days = clampDays(spec?.days);
  const items = Math.max(1, (spec?.items ?? []).length);
  const { perProduct, vendorLevel } = splitPlacements(spec?.placementIds);
  return subtotalRupees(perProduct, days, spec?.messages) * items + subtotalRupees(vendorLevel, days);
}

export function computeOrderPaise(spec: AdSpec): number {
  return computeOrderRupees(spec) * 100;
}

/**
 * The Cosora Verified Certificate: the only line a "certificate" discount code
 * takes money off (admin completion Phase 10). trustedSeal is vendor-level too,
 * but it is a badge, not a certificate, so it counts as an ad line.
 */
export const CERTIFICATE_TYPES = new Set(["verifiedCertificate"]);

/**
 * The order's total split the way discount codes see it: the certificate line,
 * and every other line (what an "ad_purchase" code applies to). The two always
 * add up to computeOrderRupees(spec); scripts/ad-pricing-check.mjs asserts it.
 */
export function orderLineRupees(spec: AdSpec): { certificate: number; ads: number; total: number } {
  const days = clampDays(spec?.days);
  const total = computeOrderRupees(spec);
  const { vendorLevel } = splitPlacements(spec?.placementIds);
  const certificate = subtotalRupees(vendorLevel.filter((id) => CERTIFICATE_TYPES.has(id)), days);
  return { certificate, ads: total - certificate, total };
}

export function campaignEndIso(spec: AdSpec): string {
  return new Date(Date.now() + clampDays(spec?.days) * 86_400_000).toISOString();
}

export interface AdRow {
  vendor_id: string;
  product_id: string | null;
  title: string;
  image_url: string | null;
  daily_budget: number;
  placement: string;
  status: string;
  starts_at: string;
  ends_at: string;
  target_categories: string[] | null;
  target_cities: string[] | null;
  target_states: string[];
  target_countries: string[];
}

/**
 * The campaign rows a paid order becomes.
 *
 *   * one row PER PRODUCT carrying the per-product placements
 *   * plus, if the order bought any vendor-level placement, exactly ONE more
 *     row carrying those, with product_id = null
 *
 * That second row is what stops a 3-product certificate order from creating
 * three campaigns, three seal grants and three physical parcels.
 *
 * Every row requests status 'active'; guard_ad_activation redirects it to
 * 'pending_review' on INSERT for any non-admin caller, service_role included.
 * Payment is never approval.
 */
export function buildAdRows(vendorId: string, spec: AdSpec): AdRow[] {
  const days = clampDays(spec?.days);
  const { perProduct, vendorLevel } = splitPlacements(spec?.placementIds);
  const startsAt = new Date().toISOString();
  const endsAt = campaignEndIso(spec);
  const label = spec?.campaignLabel || "Ad";
  const targetCategories =
    Array.isArray(spec?.targetCategories) && spec.targetCategories.length ? spec.targetCategories : null;
  const targetCities =
    Array.isArray(spec?.targetCities) && spec.targetCities.length ? spec.targetCities : null;
  const targetStates = Array.isArray(spec?.targetStates) ? spec.targetStates : [];
  const targetCountries = Array.isArray(spec?.targetCountries) ? spec.targetCountries : [];

  const rows: AdRow[] = [];

  if (perProduct.length > 0) {
    const perProductRupees = subtotalRupees(perProduct, days, spec?.messages);
    const dailyBudget = Math.max(1, Math.round(perProductRupees / days));
    for (const it of spec?.items ?? []) {
      rows.push({
        vendor_id: vendorId,
        product_id: it.productId,
        title: it.title ? `${it.title} — ${label}` : label,
        image_url: it.imageUrl ?? null,
        daily_budget: dailyBudget,
        placement: perProduct.join(","),
        status: "active",
        starts_at: startsAt,
        ends_at: endsAt,
        target_categories: targetCategories,
        target_cities: targetCities,
        target_states: targetStates,
        target_countries: targetCountries,
      });
    }
  }

  if (vendorLevel.length > 0) {
    const vendorRupees = subtotalRupees(vendorLevel, days);
    rows.push({
      vendor_id: vendorId,
      product_id: null,
      // Names the account, not a product — this row is not about a listing.
      title: `Account verification — ${label}`,
      image_url: null,
      daily_budget: Math.max(1, Math.round(vendorRupees / days)),
      placement: vendorLevel.join(","),
      status: "active",
      starts_at: startsAt,
      ends_at: endsAt,
      // A vendor-level entitlement is not targeted at a category or a place.
      target_categories: null,
      target_cities: null,
      target_states: [],
      target_countries: [],
    });
  }

  return rows;
}
