import { byPrice } from "@/lib/currency";
import { moqLabel } from "@/lib/moq";
import { useDisplayCurrency } from "@/contexts/DisplayCurrencyContext";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import BuyerShell from "@/components/buyer/BuyerShell";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  ArrowLeft,
  Trash2,
  ArrowUpDown,
  Filter,
  Check,
  Bookmark,
  MapPin,
  Phone,
  MessageCircle,
  Star,
  Clock,
  BadgeCheck,
} from "lucide-react";
import {
  useRecentlyViewed,
  useRecentlyViewedHydrating,
  useRecentlyViewedOwner,
  refreshRecentCards,
  removeRecent,
  clearRecent,
  relativeTime,
  type RecentProduct,
} from "@/lib/recentlyViewedStore";
import { useAuth } from "@/contexts/AuthContext";
import { openSaveModal, useSaved } from "@/lib/savedStore";
import { useCallVendor } from "@/lib/queries/calls";
import CardLinkOverlay from "@/components/buyer/CardLinkOverlay";
import { useListingFilters } from "@/hooks/useListingFilters";
import { useOverlayState } from "@/hooks/useBackCloses";
import { AppliedFilters, FilterSheet, TypeChips } from "@/components/filters/FilterPanels";
import { cn } from "@/lib/utils";
import { useStepBack } from "@/hooks/useStepBack";
import { cdnUrl } from "@/lib/imageCdn";

type SortKey = "recent" | "price-asc" | "price-desc" | "rating";

// A list of listings from many sellers: where a seller is based filters little, the rest is as on Search Results.
const LIST_SKIP = ["supplier"] as const;
const SORTS: { key: SortKey; label: string }[] = [
  { key: "recent", label: "Recently Viewed" }, { key: "price-asc", label: "Price: Low to High" },
  { key: "price-desc", label: "Price: High to Low" }, { key: "rating", label: "Top Rated" },
];

// ── Card row (image + heart, details, Chat / CALL NOW / instant-delete) ──
function RecentRow({ p }: { p: RecentProduct }) {
  const { showText } = useDisplayCurrency();
  const navigate = useNavigate();
  const callVendor = useCallVendor();
  const saved = useSaved();
  const isSaved = Boolean(saved.products[p.id]);

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ duration: 0.2 }}
      className="rounded-xl border border-gray-200 bg-white p-3"
    >
      <div className="flex gap-3">
        <Link to={`/product/${p.id}`} className="relative w-24 h-28 shrink-0 rounded-lg overflow-hidden bg-gray-100">
          <img src={cdnUrl(p.image)} alt={p.name} className="w-full h-full object-cover" />
          <button
            onClick={(e) => { e.preventDefault(); openSaveModal(p); }}
            aria-label={isSaved ? "Edit saved folders" : "Save product"}
            className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-white/90 backdrop-blur flex items-center justify-center shadow-sm hover:bg-white transition-colors"
          >
            <Bookmark className={cn("w-3.5 h-3.5", isSaved ? "fill-brand-buyer text-brand-buyer" : "text-gray-500")} />
          </button>
        </Link>

        <div className="relative min-w-0 flex-1">
          <CardLinkOverlay to={`/product/${p.id}`} />
          <Link to={`/product/${p.id}`}>
            <h3 className="text-sm font-bold text-gray-900 leading-snug line-clamp-2">{p.name}</h3>
          </Link>
          <p className="inline-flex items-center gap-1 text-xs text-brand-buyer font-medium mt-0.5">
            {p.manufacturer} {p.verified && <BadgeCheck className="w-3 h-3" />}
          </p>
          <div className="flex items-center gap-1 mt-0.5 text-[11px] text-gray-500">
            <MapPin className="w-3 h-3 shrink-0" /> <span className="truncate">{p.location}</span>
          </div>
          {p.rating > 0 && (
            <div className="flex items-center gap-1 mt-0.5 text-[11px] text-gray-600">
              <Star className="w-3 h-3 text-yellow-400 fill-yellow-400" />
              <span className="font-bold">{p.rating.toFixed(1)}</span>
            </div>
          )}
          <div className="flex items-end justify-between gap-2 mt-1">
            <div>
              <p className="text-sm font-bold text-gray-900">{showText(p.price)}</p>
              <p className="text-[11px] text-gray-500">{moqLabel(p.moq)}</p>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] text-gray-400">
              <Clock className="w-3 h-3" /> {relativeTime(p.viewedAt)}
            </span>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 mt-2.5">
        <button onClick={() => navigate(`/chats/${p.vendorId}`)} className="flex-1 flex items-center justify-center gap-1.5 border border-gray-200 rounded-lg py-2 text-xs font-semibold text-gray-700 hover:border-gray-300 transition-colors">
          <MessageCircle className="w-3.5 h-3.5" /> Chat
        </button>
        <button onClick={() => callVendor(p.vendorId, p.name)} className="flex-1 flex items-center justify-center gap-1.5 bg-brand-buyer text-white rounded-lg py-2 text-xs font-bold hover:bg-brand-buyer/90 transition-colors">
          <Phone className="w-3.5 h-3.5" /> Call Now
        </button>
        {/* Deletes instantly — no confirm (per reference note) */}
        <button
          onClick={() => removeRecent(p.id)}
          aria-label="Remove from history"
          className="shrink-0 w-9 h-9 rounded-lg border border-gray-200 flex items-center justify-center text-gray-400 hover:text-brand-buyer hover:border-brand-buyer/40 transition-colors"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </motion.div>
  );
}

const RecentlyViewed = () => {
  const navigate = useNavigate();
  const goBack = useStepBack("/home/new-arrivals");
  const reduced = useReducedMotion();
  const recent = useRecentlyViewed();
  const hydrating = useRecentlyViewedHydrating();
  const syncedFor = useRecentlyViewedOwner();
  const { user, loading: authLoading } = useAuth();

  // Loading, empty and populated are three distinct states — the project rule,
  // as on SearchResults and ForYou. Until 2026-09-10 the empty state was
  // unreachable for exactly the people most likely to see it (first-time
  // visitors), because the store filled any empty history with six fabricated
  // products; with those gone, "not loaded yet" has to be told apart from
  // "nothing here" or a signed-in buyer's real history would flash up as
  // "No recently viewed products" while it is still being fetched.
  //
  //   * Signed in → the DB is authoritative, so show loading until the store
  //     holds THIS user's rows: StoreSync has not handed it the user yet (one
  //     render, its effect runs after this page's first commit), or the fetch
  //     is in flight. The local list is not shown in the meantime — it is not
  //     this account's history.
  //   * Auth still restoring the session and nothing local to show → we do not
  //     yet know whose history this is, so do not claim it is empty.
  const signedInPending = Boolean(user) && (syncedFor !== user?.id || hydrating);
  const loading = signedInPending || (authLoading && recent.length === 0);

  // Show each listing's real card, never what a view guessed (2026-11-18 review, H-05): once the right history is in
  // the store (this account's, or this browser's when signed out), re-read the cards for its ids.
  useEffect(() => {
    if (!authLoading && !signedInPending) void refreshRecentCards();
  }, [authLoading, signedInPending]);
  const hasItems = !loading && recent.length > 0;

  const [sort, setSort] = useState<SortKey>("recent");
  // The same filters as Search Results, over the listings in the history (filters plan 2026-12-23): FILTER held one
  // switch, "Verified vendors only", and GENDER read a gender the card guessed.
  const recentIds = useMemo(() => recent.map((p) => p.id), [recent]);
  const listFilters = useListingFilters({ ids: recentIds, exclude: LIST_SKIP, categoryLabel: "Category" });
  const [filtersOpen, setFiltersOpen] = useOverlayState();

  const products = useMemo(() => {
    const list = recent.filter((p) => listFilters.matches(p.id));
    if (sort === "price-asc") list.sort(byPrice(1));
    else if (sort === "price-desc") list.sort(byPrice(-1));
    else if (sort === "rating") list.sort((a, b) => b.rating - a.rating);
    else list.sort((a, b) => b.viewedAt - a.viewedAt);
    return list;
  }, [recent, listFilters, sort]);

  const sortLabel = SORTS.find((s) => s.key === sort)?.label ?? "Sort";

  return (
    <BuyerShell>
      <div className="max-w-2xl mx-auto px-4 pt-3 pb-24">
        {/* Title row */}
        <div className="flex items-center gap-2 mb-3">
          <button onClick={goBack} aria-label="Back" className="-ml-1 p-1">
            <ArrowLeft className="w-5 h-5 text-gray-700" />
          </button>
          <div className="flex-1 min-w-0">
            <h1 className="text-lg font-bold text-gray-900">Recently Viewed</h1>
            {/* A count is a claim about the history; while it is loading we do
                not have one, and "0 products" would be a wrong answer. */}
            <p className="text-xs text-gray-500">
              {loading ? "Loading…" : `${recent.length} product${recent.length === 1 ? "" : "s"}`}
            </p>
          </div>

          {hasItems && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <button aria-label="Clear viewing history" className="p-1.5 text-brand-buyer hover:bg-brand-buyer/10 rounded-lg transition-colors">
                  <Trash2 className="w-5 h-5" />
                </button>
              </AlertDialogTrigger>
              <AlertDialogContent className="max-w-xs rounded-2xl">
                <AlertDialogHeader>
                  <AlertDialogTitle className="text-center">Clear viewing history?</AlertDialogTitle>
                  <AlertDialogDescription className="text-center">
                    This will remove all recently viewed products. This action cannot be undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter className="flex-col gap-2 sm:flex-col sm:space-x-0">
                  <AlertDialogAction
                    onClick={clearRecent}
                    className="w-full bg-brand-buyer hover:bg-brand-buyer/90 text-white"
                  >
                    Clear All
                  </AlertDialogAction>
                  <AlertDialogCancel className="w-full mt-0">Cancel</AlertDialogCancel>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>

        {/* Sort / Filter */}
        {hasItems && (
          <>
            <div className="grid grid-cols-2 border-y border-gray-200 divide-x divide-gray-200 mb-3">
              <DropdownMenu>
                <DropdownMenuTrigger className="flex min-h-[44px] items-center justify-center gap-1 py-2.5 text-xs font-semibold text-gray-700 focus:outline-none">
                  <ArrowUpDown className="w-3.5 h-3.5" /> {sort === "recent" ? "SORT" : sortLabel}
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-48">
                  {SORTS.map((o) => (
                    <DropdownMenuItem key={o.key} onClick={() => setSort(o.key)} className="gap-2 text-sm">
                      <Check className={cn("w-4 h-4", sort === o.key ? "opacity-100 text-brand-buyer" : "opacity-0")} /> {o.label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
              <button type="button" onClick={() => { listFilters.load(); setFiltersOpen(true); }}
                className={cn("flex min-h-[44px] items-center justify-center gap-1.5 py-2.5 text-xs font-semibold", listFilters.active ? "text-brand-buyer" : "text-gray-700")}>
                <Filter className="w-3.5 h-3.5" /> FILTER
                {listFilters.active > 0 && <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-brand-buyer px-1 text-[10px] font-bold text-white">{listFilters.active}</span>}
              </button>
            </div>
            <TypeChips facet={listFilters.facets.find((f) => f.id === "category")} selections={listFilters.picks}
              onOnly={listFilters.setValues} total={listFilters.countWithout("category")} className="mb-3 -mx-4 px-4" />
            <AppliedFilters facets={listFilters.facets} selections={listFilters.picks} onToggle={listFilters.toggle}
              onClearFacet={listFilters.clearFacet} onClear={listFilters.clear} className="mb-3 -mx-4 px-4" />
          </>
        )}

        {/* Items */}
        {loading ? (
          <div className="space-y-3" aria-busy="true" aria-label="Loading recently viewed products">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="rounded-xl border border-gray-200 bg-white p-3">
                <div className="flex gap-3">
                  <div className="w-24 h-28 shrink-0 rounded-lg bg-gray-100 animate-pulse" />
                  <div className="flex-1 space-y-2 pt-1">
                    <div className="h-3 w-3/4 rounded bg-gray-100 animate-pulse" />
                    <div className="h-2.5 w-1/2 rounded bg-gray-100 animate-pulse" />
                    <div className="h-2.5 w-1/3 rounded bg-gray-100 animate-pulse" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : recent.length === 0 ? (
          <motion.div
            initial={reduced ? false : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex flex-col items-center justify-center py-20 text-center"
          >
            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-gray-100">
              <Clock className="w-8 h-8 text-gray-400" />
            </div>
            <h3 className="mb-1.5 text-base font-bold text-gray-900">No recently viewed products</h3>
            <p className="mb-6 max-w-xs text-sm text-gray-500">
              Products you view will appear here so you can easily find them again.
            </p>
            <button
              onClick={() => navigate("/home/new-arrivals")}
              className="rounded-xl bg-brand-buyer hover:bg-brand-buyer/90 text-white px-6 py-2.5 text-sm font-bold transition-colors"
            >
              Browse Products
            </button>
          </motion.div>
        ) : products.length === 0 ? (
          <div className="py-16 text-center">
            <Filter className="w-9 h-9 text-gray-300 mx-auto mb-3" />
            <p className="text-sm text-gray-500">No products match these filters.</p>
            <button
              onClick={listFilters.clear}
              className="mt-3 text-sm font-semibold text-brand-buyer"
            >
              Clear filters
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {products.map((p) => <RecentRow key={p.id} p={p} />)}
          </div>
        )}
      </div>
      <FilterSheet open={filtersOpen} onClose={() => setFiltersOpen(false)} subtitle="Recently viewed"
        facets={listFilters.facets} selections={listFilters.picks} onToggle={listFilters.toggle} onRange={listFilters.setRange}
        onClear={listFilters.clear} resultCount={products.length} />
    </BuyerShell>
  );
};

export default RecentlyViewed;
