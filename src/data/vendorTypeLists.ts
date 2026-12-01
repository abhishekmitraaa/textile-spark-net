// The choices themselves, apart from vendorTypes.ts, which also needs every category's questions (27 KB): the seller
// landing page lists the business types and nothing else (phone speed, 2026-12-01).

export const PRIMARY_TYPES = [
  { value: "manufacturer", label: "Manufacturer" },
  { value: "trader_wholesaler", label: "Trader / Wholesaler" },
  { value: "retailer", label: "Retailer" },
  { value: "job_worker", label: "Job worker" },
  { value: "service_provider", label: "Service provider" },
  { value: "freelancer", label: "Freelancer" },
] as const;
export type PrimaryType = (typeof PRIMARY_TYPES)[number]["value"];

export const CAPABILITIES = [
  { value: "private_label", label: "Private label" },
  { value: "made_to_order", label: "Made to order" },
  { value: "export_ready", label: "Export-ready" },
  { value: "sampling", label: "Sampling" },
  { value: "sustainable", label: "Sustainable" },
] as const;
export type Capability = (typeof CAPABILITIES)[number]["value"];

export const CAPACITY_UNITS = [
  { value: "pieces", label: "pieces" },
  { value: "metres", label: "metres" },
  { value: "kg", label: "kg" },
  { value: "litres", label: "litres" },
  { value: "orders", label: "orders" },
  { value: "projects", label: "projects" },
] as const;
export type CapacityUnit = (typeof CAPACITY_UNITS)[number]["value"];
