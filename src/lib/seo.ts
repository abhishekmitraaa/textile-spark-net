/**
 * What a search engine and a link preview read about each page (buyer check, 2026-12-22). Every page used to carry the
 * landing page's title and description, so Google saw one page many times over.
 *
 * One table, read twice: `scripts/route-pages.mjs` writes it into each route's HTML (what a crawler that runs no script
 * reads), and `<PageMeta>` keeps it true as the visitor moves about. A page whose words depend on its data (a product,
 * a store, a guide) starts from its row here and fills in the rest with `usePageMeta()`.
 *
 * A new public page adds a row. Without one a page is `noindex`: an account page must never have to remember to say so.
 */
export const SITE_ORIGIN = "https://www.cosora.in";

export type Seo = {
  title: string;
  description: string;
  /** False keeps the page out of search results; its links are still followed. */
  index: boolean;
  /** The page's own address, or null where only the page knows it (a product, a store, a category's results). */
  canonical: string | null;
};

type Row = { title: string; description: string; index?: false; dynamic?: true; canonical?: string };

export const HOME_TITLE = "Cosora | B2B Fashion Marketplace for Manufacturers";
export const HOME_DESCRIPTION =
  "Connect with global fashion buyers. Upload products, create advertisements, and generate quality leads for your manufacturing business.";

const PAGES: Record<string, Row> = {
  "/": { title: HOME_TITLE, description: HOME_DESCRIPTION },
  "/seller": {
    title: "Sell on Cosora | Reach Fashion & Textile Buyers",
    description: "List your garments, fabrics, trims or services on Cosora and receive requirements from fashion and textile buyers.",
  },
  "/home/new-arrivals": {
    title: "New Arrivals: Wholesale Clothing & Fabrics | Cosora",
    description: "See the newest garments, fabrics and accessories listed by manufacturers and suppliers, with minimum order and price on each.",
  },
  "/categories": {
    title: "Fashion & Textile Categories | Cosora",
    description: "Browse clothing, fabrics, trims, packaging, machinery, services and freelancers across the fashion and textile supply chain.",
  },
  "/home/trends": {
    title: "Fashion Trends & Curated Styles | Cosora",
    description: "Curated colours, styles and looks for buyers planning their next order, with listings from manufacturers on Cosora.",
  },
  "/home/sale": {
    title: "Deals on Wholesale Clothing & Fabrics | Cosora",
    description: "Listings on Cosora whose sellers have marked a lower price, from garments and fabrics to accessories.",
  },
  "/video-closeups": {
    title: "Video Close-Ups of Garments & Fabrics | Cosora",
    description: "Short videos from sellers that show the fabric, finish and fit up close before you ask for a quote.",
  },
  "/search": {
    title: "Search Products & Suppliers | Cosora",
    description: "Search garments, fabrics, trims and suppliers by name, photo or voice.",
    index: false,
  },
  "/search/results": {
    title: "Browse Products | Cosora",
    description: "Compare garments, fabrics and accessories from manufacturers and suppliers by price, minimum order and location.",
    dynamic: true,
  },
  "/product/:id": {
    title: "Product | Cosora",
    description: "See the photos, price, minimum order and seller of this listing on Cosora.",
    dynamic: true,
  },
  "/vendor/:id": {
    title: "Seller Store | Cosora",
    description: "See this seller's products, location and reviews on Cosora.",
    dynamic: true,
  },
  "/services": {
    title: "Textile & Garment Services | Cosora",
    description: "Printing, dyeing, embroidery, packaging and other services for fashion and textile businesses.",
  },
  "/services/:vendorId": {
    title: "Service Provider | Cosora",
    description: "What this service provider offers to fashion and textile businesses.",
    index: false,
    dynamic: true,
  },
  "/freelancers": {
    title: "Fashion Freelancers: Designers & Pattern Makers | Cosora",
    description: "Find designers, pattern makers, 3D artists and other freelancers for your fashion business.",
  },
  "/freelancers/:id": {
    title: "Freelancer | Cosora",
    description: "What this freelancer does for fashion and textile businesses.",
    index: false,
    dynamic: true,
  },
  "/cosora-studio": {
    title: "Cosora Studio: Product Photography | Cosora",
    description: "Product photography for fashion and textile listings. We're bringing photographers on board; no studio can be booked yet.",
  },
  "/help": {
    title: "Help & Support | Cosora",
    description: "Answers for buyers and sellers, guides to using Cosora, and how to reach the support team.",
  },
  "/help/guides/:slug": {
    title: "Help Guide | Cosora",
    description: "A step-by-step guide to using Cosora.",
    dynamic: true,
  },
  "/contact": {
    title: "Contact Us | Cosora",
    description: "Phone, email, hours and registered office of Cosora, a brand of Fearce Textiles Private Limited.",
  },
  "/grievance": {
    title: "Grievance Officer | Cosora",
    description: "How to raise a complaint with Cosora's Grievance Officer, and how long an answer takes.",
  },
  "/privacy": { title: "Privacy Policy | Cosora", description: "What Cosora collects, why, who it is shared with, and the choices you have." },
  "/terms": { title: "Terms of Service | Cosora", description: "The terms for buying and selling on Cosora." },
  "/refund-policy": { title: "Refund Policy | Cosora", description: "When plans and advertisements bought on Cosora are refunded, and how long it takes." },
  "/careers": { title: "Careers | Cosora", description: "Open roles at Cosora." },

  // Pages of an account, or a step on the way to one. Named for the browser's tab; never in search results.
  "/login": { title: "Sign In | Cosora", description: "Sign in to Cosora with your mobile number.", index: false },
  "/register": { title: "Create an Account | Cosora", description: "Create your Cosora account.", index: false },
  "/post-requirement": { title: "Post Your Requirement | Cosora", description: "Tell sellers what you need and receive quotes.", index: false },
  "/requirement/post-requirement": { title: "Post Your Requirement | Cosora", description: "Tell sellers what you need and receive quotes.", index: false },
  "/requirement/my-quotes": { title: "My Quotes | Cosora", description: "Your requirements and the quotes you've received.", index: false },
  "/home/for-you": { title: "For You | Cosora", description: "Listings picked from your interests.", index: false },
  "/home/followings": { title: "Following | Cosora", description: "New listings from the sellers you follow.", index: false },
  "/home/followings/view-all": { title: "Following | Cosora", description: "The sellers you follow.", index: false },
  "/chats": { title: "Chats | Cosora", description: "Your conversations on Cosora.", index: false },
  "/chat": { title: "Chats | Cosora", description: "Your conversations on Cosora.", index: false },
  "/chats/:vendorId": { title: "Chat | Cosora", description: "A conversation on Cosora.", index: false },
  "/saved": { title: "Saved Products | Cosora", description: "The products you've saved.", index: false },
  "/saved/:collectionId": { title: "Saved Products | Cosora", description: "The products you've saved.", index: false },
  "/recently-viewed": { title: "Recently Viewed | Cosora", description: "The products you've looked at.", index: false },
  "/notifications": { title: "Notifications | Cosora", description: "Your notifications on Cosora.", index: false },
  "/profile": { title: "My Profile | Cosora", description: "Your Cosora account.", index: false },
  "/report-fraud": { title: "Report Fraud | Cosora", description: "Tell Cosora about something suspicious.", index: false },
  "/feedback": { title: "Give Feedback | Cosora", description: "Tell Cosora what to improve.", index: false },
  "/help/requests": { title: "My Requests | Cosora", description: "Your support requests.", index: false },
};

const PRIVATE: Row = { title: "Cosora", description: "Cosora, the sourcing marketplace for fashion and textiles.", index: false };
export const NOT_FOUND: Seo = { title: "Page not found | Cosora", description: "This page isn't on Cosora.", index: false, canonical: null };

/** The table's row for a path as visited ("/product/abc") or as the router writes it ("/product/:id"). */
export function seoFor(path: string): Seo {
  const clean = path.replace(/\/+$/, "") || "/";
  const pattern = PAGES[clean] ? clean : Object.keys(PAGES).find((p) => p.includes(":") && matches(p, clean));
  const row = pattern ? PAGES[pattern] : PRIVATE;
  const index = row.index !== false;
  return {
    title: row.title,
    description: row.description,
    index,
    canonical: !index || row.dynamic ? null : `${SITE_ORIGIN}${clean === "/" ? "/" : clean}`,
  };
}

function matches(pattern: string, path: string): boolean {
  const a = pattern.split("/"), b = path.split("/");
  return a.length === b.length && a.every((part, i) => (part.startsWith(":") ? !!b[i] : part === b[i]));
}

/** Cut at a word, so a long listing name or description never ends mid-word in a search result. */
export function clip(text: string, max: number): string {
  const s = text.replace(/\s+/g, " ").trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.–-]+$/, "")}…`;
}

function meta(attr: "name" | "property", key: string, content: string | null) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (content === null) { el?.remove(); return; }
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  if (el.content !== content) el.content = content;
}

/** Writes one page's words into <head>, replacing the last page's. */
export function applyPageMeta(seo: Seo, jsonLd: object[] = []): void {
  if (document.title !== seo.title) document.title = seo.title;
  meta("name", "description", seo.description);
  meta("property", "og:title", seo.title);
  meta("property", "og:description", seo.description);
  meta("property", "og:url", seo.canonical);
  meta("name", "robots", seo.index ? null : "noindex, follow");

  const link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!seo.canonical) link?.remove();
  else if (link) link.href = seo.canonical;
  else {
    const el = document.createElement("link");
    el.rel = "canonical";
    el.href = seo.canonical;
    document.head.appendChild(el);
  }

  document.head.querySelectorAll("script[data-page-ld]").forEach((s) => s.remove());
  for (const item of jsonLd) {
    const s = document.createElement("script");
    s.type = "application/ld+json";
    s.setAttribute("data-page-ld", "");
    s.textContent = JSON.stringify(item);
    document.head.appendChild(s);
  }
}
