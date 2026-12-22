import { createClient } from "@supabase/supabase-js";

/**
 * GET /sitemap.xml  (rewritten to /api/sitemap in vercel.json)
 *
 * Emits the buyer app's public marketing routes plus every live blog post from
 * the shared Supabase project. The blog itself is a separate app (cosora-blogs)
 * reverse-proxied at /blogs, so it cannot publish its own sitemap on this
 * origin — the URLs have to be assembled here.
 *
 * Runs on Vercel's Node runtime. `VITE_SUPABASE_*` are the same project env vars
 * the Vite build already uses; at runtime a function reads them from process.env.
 * Anon key only — RLS on blog_posts already limits reads to published, past-dated
 * rows, so there is nothing here a crawler could not see anyway.
 */

/** Minimal structural types so this file needs no @vercel/node dependency. */
type Req = { method?: string };
type Res = {
  setHeader(name: string, value: string): void;
  status(code: number): Res;
  send(body: string): void;
  end(): void;
};

/** Canonical origin. Must match PUBLIC_BASE_URL in the cosora-blogs repo exactly. */
const ORIGIN = "https://www.cosora.in";

/**
 * Public, unauthenticated routes, taken from src/App.tsx rather than assumed.
 *
 * Deliberately excluded: auth and onboarding (/login, /register, /auth/*),
 * anything account- or transaction-scoped (/profile/*, /chats, /leads, /quotes,
 * /subscription, /my-payments, /saved, /recently-viewed, /requirement/*, /kyc,
 * /settings, /upload, /analytics, /my-store, /dashboard, /seller-home), and
 * /products, which is the vendor's own "My Products" screen, not a catalogue.
 * /search is omitted as a thin, query-dependent surface; /search/results without a query is the whole catalogue.
 * What each page says about itself (title, description, canonical, noindex) is src/lib/seo.ts: a page marked
 * noindex there never goes in this list.
 *
 * Note: the brief mentioned /who-we-are and /contact — neither route exists in
 * this router. /blogs/about is the closest equivalent and is included.
 *
 * /blogs/about is served by the Journal app, not this one, but it is the same
 * origin and this is the origin's only sitemap, so it belongs here. The bare
 * /about that used to live in this router now 308s to it (see vercel.json) and
 * is deliberately absent: a sitemap should list destinations, not redirects.
 */
const STATIC_ROUTES: { path: string; priority: string; changefreq: string }[] = [
  { path: "/", priority: "1.0", changefreq: "daily" },
  { path: "/blogs/about", priority: "0.7", changefreq: "monthly" },
  { path: "/seller", priority: "0.9", changefreq: "weekly" },
  { path: "/home/new-arrivals", priority: "0.9", changefreq: "daily" },
  { path: "/categories", priority: "0.8", changefreq: "weekly" },
  { path: "/home/trends", priority: "0.7", changefreq: "daily" },
  { path: "/home/sale", priority: "0.7", changefreq: "daily" },
  { path: "/search/results", priority: "0.7", changefreq: "daily" },
  // /services and /freelancers are left out: they show sample profiles, not real providers (2026-11-18 review, H-13).
  { path: "/cosora-studio", priority: "0.7", changefreq: "weekly" },
  { path: "/video-closeups", priority: "0.7", changefreq: "daily" },
  { path: "/help", priority: "0.5", changefreq: "monthly" },
  { path: "/terms", priority: "0.3", changefreq: "yearly" },
  // The Privacy Policy is public and linked from every footer (review L-100: it was missing).
  { path: "/privacy", priority: "0.3", changefreq: "yearly" },
  { path: "/refund-policy", priority: "0.3", changefreq: "yearly" },
  { path: "/contact", priority: "0.4", changefreq: "yearly" },
  { path: "/grievance", priority: "0.3", changefreq: "yearly" },
];

/**
 * The active help guides (/help/guides/:slug; review L-100: they were missing). help_guides is readable to visitors
 * (help_guides_select_active). Read apart from the blog, so a failure here only leaves the guides out.
 */
async function fetchGuides(): Promise<{ slug: string; updated_at: string | null }[]> {
  const url = process.env.VITE_SUPABASE_URL;
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return [];
  const supabase = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await supabase.from("help_guides").select("slug,updated_at").eq("active", true).order("position");
  if (error) throw new Error(error.message);
  return (data ?? []) as { slug: string; updated_at: string | null }[];
}

/** XML-escape. Slugs are URL-safe today, but a stray & would break the document. */
function xml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function urlEntry(loc: string, lastmod?: string, changefreq?: string, priority?: string): string {
  return [
    "  <url>",
    `    <loc>${xml(loc)}</loc>`,
    lastmod ? `    <lastmod>${xml(lastmod)}</lastmod>` : null,
    changefreq ? `    <changefreq>${changefreq}</changefreq>` : null,
    priority ? `    <priority>${priority}</priority>` : null,
    "  </url>",
  ]
    .filter(Boolean)
    .join("\n");
}

type BlogRow = {
  slug: string;
  updated_at: string | null;
  published_at: string | null;
  category: { slug: string } | { slug: string }[] | null;
  author: { slug: string } | { slug: string }[] | null;
  noindex: boolean | null;
  canonical_url: string | null;
};

// Paths the Journal serves itself (cosora-blogs src/app): a post with one of these slugs can't be reached
// at /blogs/<slug>, the static page answers instead.
const RESERVED_BLOG_SLUGS = new Set(["about", "authors", "category", "page", "api"]);

/**
 * A post the sitemap may list: not marked noindex, canonical here (no canonical_url, or one naming this
 * address), and reachable at /blogs/<slug>. Listing the others put "Submitted URL marked noindex" and
 * canonical conflicts in Search Console (2026-10-20 audit). They still count toward their category's and
 * author's lastmod: those pages list them.
 */
function listablePost(p: BlogRow): boolean {
  if (p.noindex) return false;
  if (RESERVED_BLOG_SLUGS.has(p.slug)) return false;
  const canonical = (p.canonical_url ?? "").trim().replace(/\/+$/, "");
  return !canonical || canonical === `${ORIGIN}/blogs/${p.slug}`;
}

type Listing = { slug: string; lastmod?: string };

type BlogData = { posts: BlogRow[]; categories: Listing[]; authors: Listing[] };

/**
 * The Journal reads a post with no author as Cosora's (cosora-blogs
 * DEFAULT_AUTHOR_SLUG), so the sitemap must too.
 */
const DEFAULT_AUTHOR_SLUG = "cosora";

async function fetchBlog(): Promise<BlogData> {
  const url = process.env.VITE_SUPABASE_URL;
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return { posts: [], categories: [], authors: [] };

  const supabase = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 'scheduled' is included because a scheduled post goes live the moment its
  // published_at passes; the RLS policy exposes it without any status flip.
  const [postsRes, catsRes] = await Promise.all([
    supabase
      .from("blog_posts")
      .select("slug,updated_at,published_at,noindex,canonical_url,category:blog_categories(slug),author:authors(slug)")
      .in("status", ["published", "scheduled"])
      .not("published_at", "is", null)
      .lte("published_at", new Date().toISOString())
      .order("published_at", { ascending: false }),
    supabase.from("blog_categories").select("slug").order("sort_order"),
  ]);

  if (postsRes.error) throw new Error(postsRes.error.message);
  if (catsRes.error) throw new Error(catsRes.error.message);

  const posts = (postsRes.data ?? []) as BlogRow[];

  // A category or author page's lastmod is the newest post on it, so a crawler
  // is told to recheck the listing when its contents actually change.
  const newest = new Map<string, string>();
  const newestByAuthor = new Map<string, string>();
  const bump = (map: Map<string, string>, key: string, when: string) => {
    if (!map.has(key) || when > (map.get(key) as string)) map.set(key, when);
  };
  for (const p of posts) {
    const when = p.updated_at ?? p.published_at;
    if (!when) continue;
    const cat = Array.isArray(p.category) ? p.category[0] : p.category;
    if (cat?.slug) bump(newest, cat.slug, when);
    const author = Array.isArray(p.author) ? p.author[0] : p.author;
    bump(newestByAuthor, author?.slug ?? DEFAULT_AUTHOR_SLUG, when);
  }

  const categories = ((catsRes.data ?? []) as { slug: string }[]).map((c) => ({
    slug: c.slug,
    lastmod: newest.get(c.slug),
  }));

  // Only authors with a live post: the Journal marks an author page with no
  // posts noindex, and a sitemap must not list a page it asks crawlers to skip.
  const authors = [...newestByAuthor].map(([slug, lastmod]) => ({ slug, lastmod }));

  return { posts, categories, authors };
}

export default async function handler(req: Req, res: Res) {
  if (req.method && req.method !== "GET" && req.method !== "HEAD") {
    res.status(405).send("Method Not Allowed");
    return;
  }

  let posts: BlogRow[] = [];
  let categories: Listing[] = [];
  let authors: Listing[] = [];
  let degraded = false;
  // A failed guides read still answers, with the short cache, like a failed blog read (code review).
  const guidesPromise = fetchGuides().catch(() => { degraded = true; return [] as { slug: string; updated_at: string | null }[]; });
  try {
    ({ posts, categories, authors } = await fetchBlog());
  } catch {
    // A sitemap missing its blog section still beats a 500: crawlers keep the
    // static routes, and the short s-maxage means the next crawl retries.
    degraded = true;
  }

  const entries = [
    ...STATIC_ROUTES.map((r) =>
      urlEntry(`${ORIGIN}${r.path === "/" ? "/" : r.path}`, undefined, r.changefreq, r.priority),
    ),
    ...(await guidesPromise).map((g) =>
      urlEntry(`${ORIGIN}/help/guides/${encodeURIComponent(g.slug)}`, g.updated_at ?? undefined, "monthly", "0.4"),
    ),
    // The blog index itself, then each category listing. Paginated pages
    // (/blogs/page/N) stay out on purpose: they are near-duplicate listings.
    ...(posts.length
      ? [
          urlEntry(
            `${ORIGIN}/blogs`,
            posts
              .map((p) => p.updated_at ?? p.published_at ?? "")
              .sort()
              .pop() || undefined,
            "daily",
            "0.9",
          ),
        ]
      : []),
    ...categories.map((c) =>
      urlEntry(`${ORIGIN}/blogs/category/${c.slug}`, c.lastmod, "weekly", "0.6"),
    ),
    ...authors.map((a) =>
      urlEntry(`${ORIGIN}/blogs/authors/${a.slug}`, a.lastmod, "monthly", "0.5"),
    ),
    // Full ISO-8601 rather than a date: a same-day correction is otherwise
    // invisible to a crawler that already fetched the page today.
    ...posts.filter(listablePost).map((p) =>
      urlEntry(
        `${ORIGIN}/blogs/${p.slug}`,
        p.updated_at ?? p.published_at ?? undefined,
        "weekly",
        "0.8",
      ),
    ),
  ];

  const body = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries,
    "</urlset>",
  ].join("\n");

  res.setHeader("Content-Type", "application/xml; charset=utf-8");
  // Short shared cache so new posts surface quickly without hitting Supabase on
  // every crawl; stale-while-revalidate keeps the edge warm during a refresh.
  res.setHeader(
    "Cache-Control",
    degraded
      ? "public, s-maxage=60, stale-while-revalidate=300"
      : "public, s-maxage=3600, stale-while-revalidate=86400",
  );
  res.status(200).send(body);
}
