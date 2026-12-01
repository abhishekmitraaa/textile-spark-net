import type { QueryClient } from "@tanstack/react-query";
import { categoryBannerSlot } from "@/lib/categoryImageSlots";
import { CATEGORY_TAXONOMY } from "@/lib/categoryTaxonomy";
import { preloadPhoto } from "@/lib/preloadPhoto";
import { categoryImageUrl, SITE_CONFIG_QUERY, type SiteConfig } from "@/lib/siteConfig";

/** The banner /categories opens on, as soon as the site's pictures are known (phone speed, 2026-12-01). */
export function preloadFirstBanner(qc: QueryClient): void {
  const config = qc.getQueryData<SiteConfig>(SITE_CONFIG_QUERY.queryKey);
  const first = CATEGORY_TAXONOMY[0];
  if (config) preloadPhoto(categoryImageUrl(config.categoryImages, categoryBannerSlot(first.id), first.image));
}
