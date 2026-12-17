// The Home pages' first reads, started before the page renders (phone speed, 2026-12-01). New Arrivals asked for its
// data only after its first render, and drew the whole page again as each answer arrived. Each read is the page's own
// query, under the page's own key, so nothing is asked for twice.
import type { QueryClient } from "@tanstack/react-query";
import { adsForPlaceQuery } from "@/lib/queries/ads";
import { storedUserId } from "@/lib/storedUser";
import { feedQuery, feedSliceQuery, HOME_TRENDING_COUNT } from "@/lib/queries/feed";
import { PREF_MAP_QUERY } from "@/lib/queries/forYou";
import { topVendorsQuery } from "@/lib/queries/vendor";
import { videoCloseUpsQuery } from "@/lib/queries/videos";
import type { ProductCardData } from "@/lib/queries/products";
import { cardPhotoUrl, preloadPhoto } from "@/lib/preloadPhoto";
import { SITE_CONFIG_QUERY, type SiteConfig } from "@/lib/siteConfig";

export function startNewArrivalsReads(qc: QueryClient): Promise<unknown> {
  const trending = feedSliceQuery({ sort: "trending" }, HOME_TRENDING_COUNT);
  // The carousel's first photo (the page's largest), unless Cosora picked its slides: then it isn't this one.
  const hero = Promise.all([qc.prefetchQuery(trending), qc.prefetchQuery(SITE_CONFIG_QUERY)]).then(() => {
    const config = qc.getQueryData<SiteConfig>(SITE_CONFIG_QUERY.queryKey);
    if (!config || config.heroSlides.length > 0) return;
    const first = qc.getQueryData<ProductCardData[]>(trending.queryKey)?.[0];
    preloadPhoto(first ? cardPhotoUrl(first.image) : null);
  });
  return Promise.all([
    hero,
    qc.prefetchInfiniteQuery(feedQuery({ sort: "newest" })),
    ...(["newArrivalsSponsored", "newArrivalsBrandPicks"] as const).map((place) =>
      qc.prefetchQuery(adsForPlaceQuery(place, { viewer: storedUserId() }))),
    qc.prefetchQuery(topVendorsQuery(4)),
    qc.prefetchQuery(videoCloseUpsQuery),
    qc.prefetchQuery(PREF_MAP_QUERY),
  ]);
}

export function startTrendsReads(qc: QueryClient): Promise<unknown> {
  return qc.prefetchInfiniteQuery(feedQuery({ sort: "trending" }));
}

/** Sale as it opens: every tier, the biggest discount first. */
export function startSaleReads(qc: QueryClient): Promise<unknown> {
  return Promise.all([
    qc.prefetchInfiniteQuery(feedQuery({ sort: "discount", onSale: true, discountAbove: null, discountUpto: null })),
    qc.prefetchQuery(feedSliceQuery({ sort: "discount", onSale: true }, 6)),
  ]);
}

/** Search before anything is typed. */
export function startSearchReads(qc: QueryClient): Promise<unknown> {
  return qc.prefetchInfiniteQuery(feedQuery({ sort: "newest", categoryIds: null }));
}
