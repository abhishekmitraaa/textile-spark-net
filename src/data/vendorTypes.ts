// What a vendor is, what it can do, and how its capacity is counted (Ranking Part 1, F2).
// The values are checked by vendor_profiles_primary_type_known,
// vendor_profiles_capabilities_known and vendor_capacity's unit check; keep them in step
// with migration 20261007052605_vendor_type_location_capacity.

import { sellerCategories } from "@/data/sellerCategories";
import { CAPABILITIES, PRIMARY_TYPES, type CapacityUnit } from "@/data/vendorTypeLists";

export * from "@/data/vendorTypeLists";

export const primaryTypeLabel = (v: string | null | undefined) => PRIMARY_TYPES.find((t) => t.value === v)?.label ?? "";
export const capabilityLabel = (v: string) => CAPABILITIES.find((c) => c.value === v)?.label ?? v;
export const categoryRootName = (id: string) => sellerCategories.find((c) => c.id === id)?.name ?? id;

/** The unit a category's capacity is usually counted in; the vendor can change it. */
export function defaultCapacityUnit(categoryRoot: string): CapacityUnit {
  const cat = sellerCategories.find((c) => c.id === categoryRoot);
  if (!cat) return "pieces";
  if (cat.type !== "product") return "projects";
  if (categoryRoot === "raw-materials") return "metres";
  if (categoryRoot === "chemicals-dyes") return "kg";
  return "pieces";
}
