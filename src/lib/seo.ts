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

  // The seller pages (vendor check 2026-12-23): each tab says which page it is; none is for search engines.
  "/help/requests/:ticketNo": { title: "Support Request | Cosora", description: "One of your support requests and its replies.", index: false },
  "/help/chat": { title: "Chat with Cosora Support | Cosora", description: "Write to the Cosora support team.", index: false },
  "/help/callback": { title: "Request a Callback | Cosora", description: "Ask the Cosora support team to call you.", index: false },
  "/onboarding": { title: "Register Your Business | Cosora", description: "Register your business to sell on Cosora.", index: false },
  "/seller-home": { title: "Seller Home | Cosora", description: "Your business on Cosora at a glance: listings, leads, quotes and messages.", index: false },
  "/products": { title: "My Products | Cosora", description: "The products you list on Cosora.", index: false },
  "/products/:id/preview": { title: "Buyer View of a Listing | Cosora", description: "How buyers see one of your listings.", index: false },
  "/upload": { title: "Add a Product | Cosora", description: "List a product on Cosora.", index: false },
  "/upload-video": { title: "Upload a Video Close-Up | Cosora", description: "Add a short video of one of your products.", index: false },
  "/upload-catalogue": { title: "Upload a Catalogue | Cosora", description: "Add a PDF catalogue to your store.", index: false },
  "/leads": { title: "Leads | Cosora", description: "Buyer requirements you can quote on.", index: false },
  "/lead-alerts": { title: "Lead Alerts | Cosora", description: "How you are told about new buyer requirements.", index: false },
  "/overseas-leads": { title: "Overseas Leads | Cosora", description: "Requirements from buyers outside India.", index: false },
  "/quotes": { title: "My Quotes to Buyers | Cosora", description: "The quotes you have sent to buyers and their answers.", index: false },
  "/advertisements": { title: "Advertise on Cosora | Cosora", description: "Promote your listings or your store, and buy a trust badge.", index: false },
  "/old-advertisements": { title: "Your Campaigns | Cosora", description: "Your running, waiting and past ad campaigns.", index: false },
  "/competitor-ads": { title: "Category Benchmarks | Cosora", description: "How your listings compare with other sellers in your categories.", index: false },
  "/settings": { title: "Seller Settings | Cosora", description: "Your seller account, notifications and preferences.", index: false },
  "/subscription": { title: "Plans & Billing | Cosora", description: "Your Cosora plan, what each plan includes, and your bills.", index: false },
  "/subscription/invoice/:id": { title: "Plan Invoice | Cosora", description: "A bill for your Cosora plan.", index: false },
  "/my-payments": { title: "My Payments | Cosora", description: "Everything you have paid Cosora, with a bill for each payment.", index: false },
  "/my-payments/receipt/:orderId": { title: "Payment Bill | Cosora", description: "A bill for an advertising or badge payment.", index: false },
  "/my-store": { title: "My Store | Cosora", description: "Your store on Cosora and its settings.", index: false },
  "/my-store/business": { title: "My Business | Cosora", description: "Everything about running your business on Cosora.", index: false },
  "/my-store/business/tools": { title: "Business Tools | Cosora", description: "Reply to reviews and collect new ones.", index: false },
  "/business-profile": { title: "Business Profile | Cosora", description: "The details buyers see on your store.", index: false },
  "/business-profile-score": { title: "Business Profile Score | Cosora", description: "What to add to your profile to reach more buyers.", index: false },
  "/add-social-links": { title: "Social Links | Cosora", description: "Links from your store to your social media pages.", index: false },
  "/analytics": { title: "Analytics | Cosora", description: "How buyers find, contact and order from you.", index: false },
  "/reviews": { title: "Reviews | Cosora", description: "Your store and product reviews, and your replies.", index: false },
  "/kyc": { title: "KYC Documents | Cosora", description: "Your business documents and their review.", index: false },
  "/crm": { title: "CRM | Cosora", description: "The buyers you are working with, lead by lead.", index: false },
  "/crm/follow-ups": { title: "CRM Follow-ups | Cosora", description: "What you planned to do next with each buyer.", index: false },
  "/crm/analytics": { title: "CRM Analytics | Cosora", description: "How your leads turn into orders.", index: false },
  "/account-manager": { title: "Account Manager | Cosora", description: "Write to your Cosora account team or ask for a call.", index: false },
  "/visibility": { title: "Visibility | Cosora", description: "Where your plan places your products and how often they were seen.", index: false },
  "/seller/blogs": { title: "Seller Blog | Cosora", description: "Cosora updates and advice for sellers.", index: false },
  "/seller/blogs/:blogId": { title: "Seller Blog Article | Cosora", description: "An article for sellers on Cosora.", index: false },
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
