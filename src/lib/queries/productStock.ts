import { supabase } from "@/lib/supabase";

// "Mark out of stock" on the seller's Products page (2026-12-23), in a module of its own: lib/queries/products.ts is in
// the first script every visitor loads, and only the seller's Products page calls this.
/**
 * Marks a live listing out of stock (hidden from buyers, no plan slot) or shows it again (Mitra, 2026-12-23, seller
 * suggestion 9). Returns the listing's status after: "paused", "live", or "under_review" when it was edited meanwhile.
 */
export async function setProductOutOfStock(id: string, out: boolean): Promise<string> {
  const { data, error } = await supabase.rpc("product_set_out_of_stock", { p_product: id, p_out: out });
  if (error) throw error;
  return String(((data ?? {}) as { status?: string }).status ?? "");
}
