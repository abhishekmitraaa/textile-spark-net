import ListingProductCard from "@/components/buyer/ListingProductCard";
import { useCategoryIdsByName, useFeed, type FeedSort } from "@/lib/queries/feed";
import { useDebounced } from "@/lib/queries/search";
import { makeListingProduct, type Gender, type ListingProduct } from "@/lib/listingProducts";
import type { ProductCardData } from "@/lib/queries/products";
import { cn } from "@/lib/utils";

// A feed row as the listing card's shape, as Following, For You and Search map it.
function toListing(p: ProductCardData): ListingProduct {
  return makeListingProduct(p.id, {
    name: p.name, manufacturer: p.manufacturer, vendorId: p.vendorId, location: p.location, price: p.price,
    priceValue: p.priceValue, moq: `MOQ: ${p.moq}`, rating: p.rating, views: p.views, enquiries: p.enquiries,
    fabric: p.fabric, gsm: p.gsm, fitType: p.fitType, vendorCountryCode: p.vendorCountryCode, image: p.image,
    secondaryImage: p.secondaryImage, gender: (p.gender.toLowerCase() as Gender),
  });
}

interface Props {
  type: "service" | "freelancer";
  title: string;
  /** Every category the page lists (public.categories names; sub-categories come with their parent). */
  categories: readonly string[];
  /** The picked pill's categories; null for all. Only those that are the page's own: "Photography & Videography" is a
   *  freelancer's sub-category and a marketing service's. */
  picked: readonly string[] | null;
  query: string;
  /** A place from the page's Location list (useListingPlaceOptions); null for everywhere. */
  place: string | null;
  sort: FeedSort;
  /** Puts the page's search and filters back to nothing. */
  onClear: () => void;
  /** Said above the listings: a filter they can't answer. */
  note?: string;
}

/**
 * Real service or freelancer listings, above the sample profiles on /services and /freelancers (upload QA H3,
 * 2026-12-16). Sellers' service listings were thrown away until then (H1), so these pages could only show the labelled
 * samples (Mitra, 2026-11-18, "Keep, remove fakes"). The page's search, category, place and sort choose the listings too
 * since 2026-12-22 (buyer check, 12): they changed the samples only. The database filters (feed_products), so nothing is
 * missed past the first page. Loading, error, empty and "nothing matches" are their own states.
 */
export function LiveServiceListings({ type, title, categories, picked, query, place, sort, onClear, note }: Props) {
  const all = useCategoryIdsByName(categories);
  const some = useCategoryIdsByName(picked);
  const ids = picked ? (all.data && some.data ? some.data.filter((id) => all.data.includes(id)) : undefined) : all.data;
  const typed = useDebounced(query.trim(), 300);
  const feed = useFeed({ sort, categoryIds: ids ?? [], query: typed || null, place }, { enabled: (ids?.length ?? 0) > 0, keepPrevious: true });
  const failed = all.isError || (picked !== null && some.isError) || feed.isError;
  const noCategory = ids?.length === 0;
  const filtered = Boolean(typed || picked || place);
  // A changed filter: the last answer stays, dimmed, instead of the page jumping to "Loading" and back.
  const changing = feed.isStale || typed !== query.trim();

  return (
    <section className="mb-6" data-testid={`live-${type}-listings`}>
      <h2 className="mb-2 text-base font-bold text-gray-900">{title}</h2>
      {note && <p className="mb-2 text-xs text-gray-500">{note}</p>}
      {failed ? (
        <p className="text-sm text-gray-500">
          Listings couldn't load.{" "}
          <button type="button" onClick={() => { void all.refetch(); if (picked) void some.refetch(); void feed.refetch(); }}
            className="font-semibold text-brand-buyer-deep underline">
            Try again
          </button>
        </p>
      ) : !noCategory && (feed.isPending || (feed.items.length === 0 && (ids === undefined || changing))) ? (
        <p className="text-sm text-gray-500">Loading listings…</p>
      ) : noCategory || feed.items.length === 0 ? (
        filtered ? (
          <div className="rounded-xl border border-dashed border-gray-200 px-4 py-6 text-center">
            <p className="text-sm text-gray-600">No listings match your search and filters.</p>
            <button type="button" onClick={onClear}
              className="mt-3 inline-flex min-h-11 items-center rounded-full border border-gray-200 px-5 text-sm font-semibold text-brand-buyer-deep hover:border-gray-300">
              Clear filters
            </button>
          </div>
        ) : (
          <p className="text-sm text-gray-500">No listings here yet.</p>
        )
      ) : (
        <div aria-busy={changing} className={cn("transition-opacity", changing && "opacity-60")}>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {feed.items.map((p) => <ListingProductCard key={p.id} product={toListing(p)} />)}
          </div>
          {feed.hasNextPage && (
            <button type="button" onClick={feed.fetchNextPage} disabled={feed.isFetchingNextPage}
              className="mt-3 w-full rounded-xl border border-gray-200 py-2.5 text-sm font-semibold text-gray-700 hover:border-gray-300 disabled:opacity-60">
              {feed.isFetchingNextPage ? "Loading…" : "Show more"}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
