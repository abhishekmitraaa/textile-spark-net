/**
 * Public pictures through Bunny's CDN (performance audit 2026-11-29, R-1; documentation/image-cdn-pilot-2026-11-29.md).
 *
 * The pull zone `cosora-img` (https://cosora-img.b-cdn.net) has this project's PUBLIC Storage as its origin, so
 *   https://fjvwzcvaycjbzazcfpkj.supabase.co/storage/v1/object/public/<bucket>/<path>
 * is the same file at
 *   https://cosora-img.b-cdn.net/<bucket>/<path>
 * served from Bunny's Mumbai location (measured ~0.2 s to first byte against 0.6–1.1 s from the old Sydney project,
 * 2026-11-29; the project moved to Mumbai on 2026-11-30), as WebP where the browser
 * takes it (Bunny Optimizer). URLs are rewritten when a picture is SHOWN, never stored: the database keeps Supabase
 * URLs, and code that reads a Storage path back out of a URL (deleting an old photo) keeps working.
 *
 * Only an allow-list is rewritten: listing photos and thumbnails, Video Closeups stored in Supabase (the clip and its
 * poster; Bunny serves byte ranges, so seeking works) and Cosora's site pictures. Never the premises photos,
 * KYC or contract folders (they don't live in these buckets' public paths the CDN may cache), never a private bucket
 * (the origin is the public path, so Bunny can't fetch one anyway), and never a URL of another project, such as the
 * local stack's. A file deleted or replaced in Storage is purged from Bunny by the trigger in migration
 * 20261129150000. `VITE_IMAGE_CDN=off` turns it all off; another value replaces the host.
 */
const ENV = String(import.meta.env.VITE_IMAGE_CDN ?? "").trim();
/**
 * The pull zone's origin: this build's own Supabase project's public Storage, read from VITE_SUPABASE_URL so a region
 * move (documentation/region-move-runbook-2026-11-28.md) switches it with the apps' address, together with the zone's
 * OriginUrl at Bunny. Only a hosted project (https://<ref>.supabase.co) is rewritten: the local stack and any other
 * address never are.
 */
const SUPABASE = String(import.meta.env.VITE_SUPABASE_URL ?? "").trim().replace(/\/+$/, "");
const ORIGIN = /^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(SUPABASE) ? `${SUPABASE}/storage/v1/object/public/` : "";
const CDN = ENV === "off" || !ORIGIN ? "" : (ENV || "https://cosora-img.b-cdn.net").replace(/\/+$/, "");
const ALLOWED = /^(product-thumbs|product-images|product-videos|site-content)\//;
const NEVER = /^product-images\/[^/]+\/(office|kyc|contract)\//;

/** The CDN address of a public Storage picture on the allow-list; any other URL is returned unchanged. */
export function cdnUrl<T extends string | null | undefined>(url: T): T {
  if (!CDN || !url || !url.startsWith(ORIGIN)) return url;
  const rest = url.slice(ORIGIN.length);
  if (!ALLOWED.test(rest) || NEVER.test(rest)) return url;
  return `${CDN}/${rest}` as T;
}

/** The Supabase address behind a CDN address (the fallback when Bunny can't serve it); others unchanged. */
export function originUrl(url: string): string {
  return CDN && url.startsWith(`${CDN}/`) ? ORIGIN + url.slice(CDN.length + 1) : url;
}

/**
 * Any <img> showing a CDN address that fails to load is retried once from Supabase. Images that run their own fallback
 * chain (CardPhotos, CdnImg) carry data-cdn-managed and are left to it.
 */
export function installCdnFallback(): void {
  if (!CDN || typeof document === "undefined") return;
  document.addEventListener(
    "error",
    (e) => {
      const img = e.target;
      if (!(img instanceof HTMLImageElement) || img.dataset.cdnManaged !== undefined || img.dataset.cdnFallback) return;
      if (!img.currentSrc.startsWith(`${CDN}/`) && !img.src.startsWith(`${CDN}/`)) return;
      img.dataset.cdnFallback = "1";
      img.removeAttribute("srcset");
      img.src = originUrl(img.src);
    },
    true,
  );
}
