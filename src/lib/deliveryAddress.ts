/**
 * Where a printed certificate goes: the address saved on the seller's profile, which registration fills in, as the
 * order will keep it. Null when there isn't enough of it to post to.
 *
 * The same rule as hasDeliveryAddress() in supabase/functions/_shared/adOrderChecks.ts, which refuses the sale.
 */
export function deliveryAddress(v: {
  addressLine?: string | null; area?: string | null; city?: string | null; state?: string | null; postalCode?: string | null;
} | null | undefined): string | null {
  const part = (s: string | null | undefined) => s?.trim() ?? "";
  if (!v) return null;
  const line = part(v.addressLine), area = part(v.area), city = part(v.city), pin = part(v.postalCode);
  if (!(line || area) || !city || !pin) return null;
  return [line, area, city, [part(v.state), pin].filter(Boolean).join(" ")].filter(Boolean).join(", ");
}
