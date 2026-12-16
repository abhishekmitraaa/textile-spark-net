import ListingProductCard from "@/components/buyer/ListingProductCard";
import { sellerCategories } from "@/data/sellerCategories";
import { useCategoryIdsByName, useFeed } from "@/lib/queries/feed";
import { makeListingProduct, type Gender, type ListingProduct } from "@/lib/listingProducts";
import type { ProductCardData } from "@/lib/queries/products";

// A feed row as the listing card's shape, as Following, For You and Search map it.
function toListing(p: ProductCardData): ListingProduct {
  return makeListingProduct(p.id, {
    name: p.name, manufacturer: p.manufacturer, vendorId: p.vendorId, location: p.location, price: p.price,
    priceValue: p.priceValue, moq: `MOQ: ${p.moq}`, rating: p.rating, views: p.views, enquiries: p.enquiries,
    fabric: p.fabric, gsm: p.gsm, fitType: p.fitType, vendorCountryCode: p.vendorCountryCode, image: p.image,
    secondaryImage: p.secondaryImage, gender: (p.gender.toLowerCase() as Gender),
  });
}

/**
 * Real service or freelancer listings, newest first, above the sample profiles on /services and /freelancers (upload
 * QA H3, 2026-12-16). Sellers' service listings were thrown away until then (H1), so these pages could only show the
 * labelled samples (Mitra, 2026-11-18, "Keep, remove fakes"). Loading, error and empty are their own states.
 */
export function LiveServiceListings({ type, title }: { type: "service" | "freelancer"; title: string }) {
  const names = sellerCategories.filter((c) => c.type === type).map((c) => c.name);
  const ids = useCategoryIdsByName(names);
  const ready = (ids.data?.length ?? 0) > 0;
  const feed = useFeed({ sort: "newest", categoryIds: ids.data ?? [] }, { enabled: ready });

  return (
    <section className="mb-6" data-testid={`live-${type}-listings`}>
      <h2 className="mb-2 text-base font-bold text-gray-900">{title}</h2>
      {ids.isError || feed.isError ? (
        <p className="text-sm text-gray-500">
          Listings couldn't load.{" "}
          <button type="button" onClick={() => { void ids.refetch(); void feed.refetch(); }} className="font-semibold text-brand-buyer underline">
            Try again
          </button>
        </p>
      ) : ids.isPending || feed.isPending ? (
        <p className="text-sm text-gray-500">Loading listings…</p>
      ) : feed.items.length === 0 ? (
        <p className="text-sm text-gray-500">No listings here yet.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {feed.items.map((p) => <ListingProductCard key={p.id} product={toListing(p)} />)}
          </div>
          {feed.hasNextPage && (
            <button type="button" onClick={feed.fetchNextPage} disabled={feed.isFetchingNextPage}
              className="mt-3 w-full rounded-xl border border-gray-200 py-2.5 text-sm font-semibold text-gray-700 hover:border-gray-300 disabled:opacity-60">
              {feed.isFetchingNextPage ? "Loading…" : "Show more"}
            </button>
          )}
        </>
      )}
    </section>
  );
}
