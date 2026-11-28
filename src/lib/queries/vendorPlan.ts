import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import type { VendorPlan } from "@/lib/plan";

// The current vendor's effective plan + limits + live usage. Its own small file (performance audit 2026-11-29, R-9):
// the seller sidebar reads it on every seller page, and importing it from subscriptions.ts put the checkout code
// (Razorpay, discounts) in every visitor's first script. subscriptions.ts re-exports both, so the query key and the
// cache are the same everywhere.
export async function fetchVendorPlan(vendorId: string): Promise<VendorPlan | null> {
  const { data, error } = await supabase.rpc("get_vendor_plan", { v: vendorId });
  if (error) throw error;
  return (data as unknown as VendorPlan) ?? null;
}

export function useVendorPlan(vendorId: string | undefined) {
  return useQuery({
    queryKey: ["vendor_plan", vendorId],
    queryFn: () => fetchVendorPlan(vendorId as string),
    enabled: Boolean(vendorId),
    staleTime: 60 * 1000,
  });
}
