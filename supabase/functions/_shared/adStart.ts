// What a seller is told, before paying, about when each listing's campaign would start (2026-12-18; a full place, switch
// ad_place_cap, migration 20261218110000). Kept with the order, so a reviewer sees it when approving would start the
// campaign much later (admin_ad_start). The date itself is decided at approval.
import type { AdSpec } from "./adPricing.ts";

/** Listing id → start, only for those that must wait. Null when none must, or when it couldn't be worked out: an
 *  estimate never stops a purchase. */
export async function startsTold(url: string, key: string, spec: AdSpec): Promise<Record<string, string> | null> {
  const products = (spec.items ?? []).map((i) => i.productId).filter((id): id is string => typeof id === "string");
  if (!products.length) return null;
  try {
    const r = await fetch(`${url}/rest/v1/rpc/ad_start_estimate`, {
      method: "POST",
      headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({
        p_types: spec.placementIds, p_products: products, p_days: Math.round(Number(spec.days)) || 1,
        p_targets: spec.targetCategories?.length ? spec.targetCategories : null,
      }),
      signal: AbortSignal.timeout(3000),
    });
    if (!r.ok) return null;
    const rows = (await r.json()) as { product_id: string; starts_at: string | null }[];
    const late = rows.filter((x) => x.starts_at).map((x) => [x.product_id, x.starts_at as string] as const);
    return late.length ? Object.fromEntries(late) : null;
  } catch {
    return null;
  }
}
