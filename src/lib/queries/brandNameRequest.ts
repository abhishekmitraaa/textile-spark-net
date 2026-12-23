import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";

// ─────────────────────────────────────────────────────────────
// Changing a business name (Mitra, 2026-12-23; migration 20261223160000_brand_name_review).
//
// The seller asks, Cosora approves in Cosora-Admin › Registrations › Business names, and until then everything keeps the
// old name: vendor_profiles.brand_name isn't touched, and the database refuses a browser's own write to it.
// ─────────────────────────────────────────────────────────────

export interface BrandNameRequest {
  status: "pending" | "approved" | "refused";
  newName: string;
  reason: string | null;
  decidedAt: string | null;
}

export const brandNameRequestKey = (accountId: string | undefined) => ["brand_name_request", accountId];

function parse(data: unknown): BrandNameRequest | null {
  const r = data as Record<string, unknown> | null;
  if (!r || typeof r.new_name !== "string") return null;
  if (r.status !== "pending" && r.status !== "approved" && r.status !== "refused") return null;
  return {
    status: r.status,
    newName: r.new_name,
    reason: typeof r.reason === "string" ? r.reason : null,
    decidedAt: typeof r.decided_at === "string" ? r.decided_at : null,
  };
}

/** The signed-in seller's latest request, or null. */
export function useBrandNameRequest(accountId: string | undefined) {
  return useQuery({
    queryKey: brandNameRequestKey(accountId),
    enabled: Boolean(accountId),
    queryFn: async () => {
      const { data, error } = await supabase.rpc("my_brand_name_request");
      if (error) throw error;
      return parse(data);
    },
  });
}

/** Ask for a new name. A request already waiting is replaced by this one. */
export async function requestBrandNameChange(name: string): Promise<BrandNameRequest | null> {
  const { data, error } = await supabase.rpc("request_brand_name_change", { p_name: name });
  if (error) throw error;
  return parse(data);
}

export async function withdrawBrandNameChange(): Promise<void> {
  const { error } = await supabase.rpc("withdraw_brand_name_change");
  if (error) throw error;
}
