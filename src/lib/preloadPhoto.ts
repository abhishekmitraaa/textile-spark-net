import { cdnUrl } from "@/lib/imageCdn";
import { thumbUrl } from "@/lib/thumbs";

/** The address a card shows first for a listing photo: its thumbnail through the CDN (as <CardPhotos> does). */
export function cardPhotoUrl(src: string): string {
  return cdnUrl(thumbUrl(src) ?? src);
}

/**
 * Starts downloading the page's main photo as soon as its address is known, instead of once the page has been drawn
 * (phone speed, 2026-12-01). It must be exactly the address the page will show, or the photo downloads twice.
 */
export function preloadPhoto(url: string | null | undefined): void {
  if (!url || typeof document === "undefined") return;
  const link = document.createElement("link");
  link.rel = "preload";
  link.as = "image";
  link.setAttribute("fetchpriority", "high");
  link.href = url;
  document.head.appendChild(link);
}
