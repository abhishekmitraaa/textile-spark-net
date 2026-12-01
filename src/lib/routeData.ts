import type { QueryClient } from "@tanstack/react-query";
import { prefetchProductById, relatedProductsQuery, startCatalogueReads, vendorOtherProductsQuery } from "@/lib/queries/products";
import { prefetchVendorProfile } from "@/lib/queries/vendor";
import { SITE_CONFIG_QUERY } from "@/lib/siteConfig";
import { cdnUrl } from "@/lib/imageCdn";
import { cardPhotoUrl, preloadPhoto } from "@/lib/preloadPhoto";
import type { SearchResult } from "@/lib/queries/search";

// The first page's own data starts with the app, not after the page's file has loaded (speed plan 4.4, 2026-11-27).
// A product or store page loads as its own file; its first read used to begin only once that file had arrived and
// rendered, a round trip or two after the app started. Each entry below starts the same query, under the same key,
// that the page then reads, so nothing is fetched twice. Only pages whose first read depends on the address alone.
//
// Since 2026-12-01 (phone speed) the build runs this too, to write each route's first reads into its HTML, so a
// signed-out visitor's browser starts them before this script arrives (scripts/route-pages.mjs, lib/earlyReads.ts).

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Starts the route's first reads. Resolves (never rejects) when the ones its HTML started have been read, so a page
 * that is already showing its drawn first screen can render once, with its data, instead of empty and then again
 * (src/main.tsx, which doesn't wait long).
 */
export function prefetchRouteData(qc: QueryClient, pathname: string, search = ""): Promise<unknown> {
  const reads: Promise<unknown>[] = [];
  try {
    // Every page reads the site's theme, pictures and carousel picks (SiteThemeApplier).
    const config = qc.prefetchQuery(SITE_CONFIG_QUERY);
    reads.push(config);
    const route = pathname.replace(/\/+$/, "");
    const product = route.match(/^\/product\/([^/]+)$/);
    const store = route.match(/^\/vendor\/([^/]+)$/);

    // Sale with a tier or sort in its address reads something else.
    const sale = route === "/home/sale" && !search;
    if (route === "/home/new-arrivals" || route === "/home/trends" || route === "/search" || sale) {
      reads.push(import("@/lib/reads/home").then((m) =>
        route === "/home/new-arrivals" ? m.startNewArrivalsReads(qc)
          : route === "/home/trends" ? m.startTrendsReads(qc)
          : sale ? m.startSaleReads(qc)
          : m.startSearchReads(qc)));
    } else if (route === "/categories") {
      reads.push(Promise.all([import("@/lib/reads/categories"), config]).then(([m]) => m.preloadFirstBanner(qc)));
    } else if (product && UUID_RE.test(product[1])) {
      const id = product[1];
      // Everything keyed by the listing's id starts now, together (speed plan 4.2, 2026-11-27): the page used to
      // read the row first and the rest in two more waves. What needs the seller's id starts when the row arrives.
      const rowReady = prefetchProductById(qc, id).then(() => {
        const row = qc.getQueryData<{ vendorId?: string | null; images?: string[] } | null>(["products", "detail", id]);
        // The carousel's first photo, at the address <CdnImg> shows.
        preloadPhoto(row?.images?.[0] ? cdnUrl(row.images[0]) : null);
        return row?.vendorId ?? null;
      });
      reads.push(rowReady, qc.prefetchQuery(relatedProductsQuery(id)));
      // The page's other reads live in files the product page loads anyway; fetched here only for a product address,
      // so they add nothing to the first script of other pages.
      reads.push(Promise.all([
        import("@/lib/queries/videos"),
        import("@/lib/queries/productDocuments"),
        import("@/lib/queries/reviews"),
      ]).then(([videos, documents, reviews]) => {
        // Needs the seller's id, so the HTML couldn't start it: not waited for.
        void rowReady.then((vendorId) => {
          if (!vendorId) return;
          void qc.prefetchQuery(reviews.vendorReviewStatsQuery(vendorId));
          void qc.prefetchQuery(vendorOtherProductsQuery(vendorId, id));
        });
        return Promise.all([
          qc.prefetchQuery(videos.listingVideosQuery(id)),
          qc.prefetchQuery(documents.productDocumentsQuery(id)),
          qc.prefetchQuery(reviews.productReviewsQuery(id)),
        ]);
      }));
    } else if (route === "/search/results") {
      // A typed search (?q=) reads search_products with the same key the page uses; it starts with the app.
      const q = new URLSearchParams(search).get("q")?.trim();
      if (q) {
        // What every search's listings are completed with, alongside the search itself.
        startCatalogueReads();
        reads.push(import("@/lib/queries/search").then(async (m) => {
          const query = m.productSearchQuery(q);
          await qc.prefetchQuery(query);
          // The first row of cards. Only while the first page is loading: a later search draws its cards at once.
          const rows = qc.getQueryData<SearchResult>(query.queryKey)?.rows ?? [];
          for (const r of rows.slice(0, 2)) preloadPhoto(cardPhotoUrl(r.image));
        }));
      }
    } else if (store) {
      const id = decodeURIComponent(store[1]);
      reads.push(prefetchVendorProfile(qc, id));
      // Catalogues and reviews need only the store's id: start them with the row, not a wave after it.
      if (UUID_RE.test(id)) {
        reads.push(Promise.all([import("@/lib/queries/catalogues"), import("@/lib/queries/reviews")]).then(([catalogues, reviews]) =>
          Promise.all([
            qc.prefetchQuery(catalogues.vendorCataloguesQuery(id)),
            qc.prefetchQuery(reviews.vendorReviewsQuery(id)),
          ])));
      }
    }
  } catch {
    // A prefetch is only a head start: the page reads its data itself either way.
  }
  return Promise.allSettled(reads);
}
