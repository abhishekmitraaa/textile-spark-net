// Shared types + mock-data helpers for the compact buyer listing card.
// Kept separate from the card component so fast-refresh stays happy and
// the data layer can be reused without importing JSX.

export type Gender = "women" | "men" | "kids" | "unisex";

export interface ListingProduct {
  id: string;
  vendorId: string;
  name: string;
  manufacturer: string;
  location: string;
  price: string;
  priceValue: number; // numeric, for sorting
  moq: string;
  /** "1.2k views" or null (2026-10-17: was "N+ sold"). */
  views: string | null;
  enquiries: string;
  /** The listing's real average from its reviews; 0 when it has none, and the card then shows no rating (2026-12-07). */
  rating: number;
  fabric: string;
  gsm: string;
  fitType: string;
  image: string;
  secondaryImage: string;
  gender: Gender;
  /** Optional taxonomy used by preference-filtered feeds (e.g. For You). */
  category?: string;
  locationId?: string;
  /** The registered seller's country (2026-11-13); outside India shows "International supplier". */
  vendorCountryCode?: string | null;
}

export const img = (seed: string, w = 500, h = 650) => `https://picsum.photos/seed/${seed}/${w}/${h}`;

const PRICE_POOL = [
  { label: "₹399", value: 399 },
  { label: "₹499", value: 499 },
  { label: "₹599", value: 599 },
];
const GENDER_POOL: Gender[] = ["women", "men", "kids", "unisex"];

export function makeListingProduct(
  seed: string,
  overrides: Partial<ListingProduct> = {}
): ListingProduct {
  // Deterministic-ish variety from the seed string so sort/filter visibly change order.
  const hash = Array.from(seed).reduce((a, c) => a + c.charCodeAt(0), 0);
  const price = PRICE_POOL[hash % PRICE_POOL.length];
  const gender = GENDER_POOL[hash % GENDER_POOL.length];

  return {
    id: seed,
    vendorId: `v-${seed}`,
    name: "Product name",
    manufacturer: "Manufacturer",
    location: "Bangalore",
    price: price.label,
    priceValue: price.value,
    moq: "MOQ: 2",
    views: null,
    // Never an invented number (2026-12-07): a caller passes the listing's own.
    enquiries: "",
    rating: 0,
    fabric: "Cotton",
    gsm: "200",
    fitType: "Regular",
    image: img(seed),
    secondaryImage: img(`${seed}-b`),
    gender,
    ...overrides,
  };
}
