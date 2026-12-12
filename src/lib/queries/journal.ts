import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { cdnUrl } from "@/lib/imageCdn";

/**
 * The Journal's published posts (`public.blog_posts`, written in Cosora-Admin › Blog), for the seller side's
 * Blogs page. Each post opens in the Journal itself, at `/blogs/<slug>`.
 *
 * Until 2026-12-12 /seller/blogs listed five articles hardcoded in the app, dated Nov 2024 – Jan 2025 (before Cosora
 * existed), with photos hotlinked from Unsplash: the page never showed a real post.
 */
export interface JournalPost {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  author: string | null;
  publishedAt: string;
  readTime: string | null;
  category: string | null;
  /** Cosora's own Storage, through the picture CDN; null without a picture. */
  image: string | null;
  imageAlt: string | null;
  tags: string[];
  /** The post in the Journal app (proxied onto this site at /blogs). */
  href: string;
}

const POST_COLUMNS =
  "id, slug, title, excerpt, author, published_at, read_time, hero_image, hero_image_alt, thumbnail, thumbnail_alt, tags, blog_categories(name)" as const;

/** A picture stored as a `site-content` path ("blog/…jpg"); a full address only when it is this project's own. */
function pictureUrl(path: string | null): string | null {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return null;
  return cdnUrl(supabase.storage.from("site-content").getPublicUrl(path).data.publicUrl);
}

export function useJournalPosts() {
  return useQuery({
    queryKey: ["journal", "posts"],
    staleTime: 5 * 60 * 1000,
    queryFn: async (): Promise<JournalPost[]> => {
      // The read policy admits published posts whose time has come; the filter says so too.
      const { data, error } = await supabase
        .from("blog_posts")
        .select(POST_COLUMNS)
        .not("published_at", "is", null)
        .lte("published_at", new Date().toISOString())
        .order("published_at", { ascending: false })
        .limit(60);
      if (error) throw error;
      return (data ?? []).map((p) => {
        const cat = (Array.isArray(p.blog_categories) ? p.blog_categories[0] : p.blog_categories) as { name: string } | null;
        const thumb = p.thumbnail ?? p.hero_image;
        return {
          id: p.id, slug: p.slug, title: p.title, excerpt: p.excerpt, author: p.author,
          publishedAt: p.published_at as string, readTime: p.read_time, category: cat?.name ?? null,
          image: pictureUrl(thumb), imageAlt: (p.thumbnail ? p.thumbnail_alt : p.hero_image_alt) ?? null,
          tags: p.tags ?? [], href: `/blogs/${encodeURIComponent(p.slug)}`,
        };
      });
    },
  });
}
