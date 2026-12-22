import { COMPANY } from "@/lib/company";
import { SUPPORT_INSTAGRAM } from "@/lib/supportContact";
import { SITE_ORIGIN } from "@/lib/seo";

/**
 * Facts for search engines as JSON-LD (buyer check, 2026-12-22). Only what the page itself shows, and only when it is
 * real: a rating needs reviews, a price needs a price. Nothing here is computed or guessed.
 */
type Json = Record<string, unknown>;

/** Who runs the site, on the landing page. */
export const HOME_LD: Json[] = [
  {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${SITE_ORIGIN}/#organization`,
    name: COMPANY.brand,
    legalName: COMPANY.legalName,
    url: `${SITE_ORIGIN}/`,
    logo: `${SITE_ORIGIN}/icon-192.png`,
    email: COMPANY.email,
    telephone: COMPANY.phone,
    sameAs: [SUPPORT_INSTAGRAM],
  },
  {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${SITE_ORIGIN}/#website`,
    name: COMPANY.brand,
    url: `${SITE_ORIGIN}/`,
    publisher: { "@id": `${SITE_ORIGIN}/#organization` },
  },
];

/** The trail above a page, as links: [["Home", "/home/new-arrivals"], ["Fabrics", "/search/results?category=Fabrics"]]. */
export function breadcrumbLd(trail: readonly (readonly [name: string, path: string])[]): Json {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: trail.map(([name, path], i) => ({
      "@type": "ListItem", position: i + 1, name, item: `${SITE_ORIGIN}${path}`,
    })),
  };
}

export function productLd(p: {
  id: string; name: string; description?: string | null; images?: string[]; category?: string | null; brand?: string | null;
  /** In rupees; 0 or null when the seller hasn't set one. */
  price?: number | null; rating?: number | null; reviews?: number | null;
}): Json {
  const url = `${SITE_ORIGIN}/product/${p.id}`;
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: p.name,
    url,
    ...(p.description ? { description: p.description } : {}),
    ...(p.images?.length ? { image: p.images } : {}),
    ...(p.category ? { category: p.category } : {}),
    ...(p.brand ? { brand: { "@type": "Brand", name: p.brand } } : {}),
    ...(p.price && p.price > 0
      ? { offers: { "@type": "Offer", price: p.price, priceCurrency: "INR", url, ...(p.brand ? { seller: { "@type": "Organization", name: p.brand } } : {}) } }
      : {}),
    ...(p.reviews && p.rating
      ? { aggregateRating: { "@type": "AggregateRating", ratingValue: Number(p.rating.toFixed(1)), reviewCount: p.reviews } }
      : {}),
  };
}
