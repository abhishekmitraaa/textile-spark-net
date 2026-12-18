import { useDisplayCurrency } from "@/contexts/DisplayCurrencyContext";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAdImpressions } from "@/hooks/useAdImpressions";
import { Link, useNavigate } from "react-router-dom";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { useT } from "@/lib/i18n";
import BuyerShell from "@/components/buyer/BuyerShell";
import { BuyerLoader } from "@/components/buyer/BuyerLoader";
import { HomeTabs } from "@/components/buyer/HomeTabs";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import QuickRfqModal from "@/components/buyer/QuickRfqModal";
import ListingProductCard from "@/components/buyer/ListingProductCard";
import SubmitRequirementCard from "@/components/buyer/SubmitRequirementCard";
import CategoryPickerGrid from "@/components/buyer/CategoryPickerGrid";
import SponsoredNote from "@/components/buyer/SponsoredNote";
import { makeListingProduct, type ListingProduct, type Gender } from "@/lib/listingProducts";
import { type ProductCardData } from "@/lib/queries/products";
import { useFeed, useFeedSlice } from "@/lib/queries/feed";
import { useAuth } from "@/contexts/AuthContext";
import { useForYouRanking, usePrefCategoryMap } from "@/lib/queries/forYou";
import AdMenu from "@/components/buyer/AdMenu";
import { useVisibleAds } from "@/lib/adHides";
import { useAdSlotBlocks, logAdClick, adDestination, type ActiveAd } from "@/lib/queries/ads";
import { logEngagement, markNavSource, markRecommendationClick } from "@/lib/queries/engagement";
import { interestLabel, OTHER_INTEREST_ID, tidyOtherInterest } from "@/lib/buyerCategories";
import {
  usePreferences,
  usePreferencesSync,
  retryPreferences,
  toggleCategory,
  setOtherInterest,
  toggleLocation,
  removeCategory,
  removeLocation,
  completeOnboarding,
  resetFilters,
} from "@/lib/preferencesStore";
import { PhoneSheet, PhoneSheetBody, PhoneSheetFooter, PhoneSheetHeader } from "@/components/buyer/PhoneSheet";
import {
  Search,
  SlidersHorizontal,
  X,
  Sparkles,
  Check,
  Phone,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useOverlayState } from "@/hooks/useBackCloses";
import { useStepParam } from "@/hooks/useStepParam";
import { toast } from "@/lib/toast";
import { cdnUrl } from "@/lib/imageCdn";

// ─────────────────────────────────────────────────────────────
// DATA
// ─────────────────────────────────────────────────────────────

const LOCATIONS = [
  { id: "tiruppur", label: "Tiruppur" },
  { id: "surat", label: "Surat" },
  { id: "ludhiana", label: "Ludhiana" },
  { id: "delhi", label: "Delhi NCR" },
  { id: "bangalore", label: "Bangalore" },
  { id: "mumbai", label: "Mumbai" },
  { id: "nopreference", label: "No preference" },
];

const LOCATION_LABEL = Object.fromEntries(LOCATIONS.map((l) => [l.id, l.label]));

const FILTERABLE_LOCATIONS = LOCATIONS.filter((l) => l.id !== "nopreference");

// REMOVED 2026-09-10 (Master Prompt 6, item 1b): PRODUCT_POOL — 48 fabricated
// products (deterministic names, fake manufacturers "Artisan Weaves Co." /
// "SilkThread Mills" / …, invented "5.6k enquiries") rendered whenever the real
// catalogue was loading or empty.
//
// This is the same "no mock data in production" violation removed from
// SearchResults.tsx in Master Prompt 1; ForYou was the one place it was
// deferred. It is worse here than it looks: `pool` fell back to it on
// `!live.length`, which is indistinguishable from a FAILED fetch, so a
// catalogue outage rendered a full page of plausible-looking fake suppliers
// with real-looking enquiry counts. A buyer could tap one and land on a dead
// product route.
//
// Loading, empty and populated are now three distinct rendered states, matching
// the rule SearchResults.tsx already follows: a spinner is not an empty
// catalogue, and an empty catalogue is not a failure.

// Map DB locations → preference location ids, so real products flow through the
// exact same preference-filter logic. Locations are still matched by keyword;
// only the CATEGORY side moved to the database (see below).
// Each place under every name it is written with (2026-11-19, review M-05: "Tiruppur", "Bengaluru", Noida and
// Gurugram matched nothing).
const PREF_LOC_KEYWORDS: Record<string, string[]> = {
  tiruppur: ["tiruppur", "tirupur"],
  surat: ["surat"],
  ludhiana: ["ludhiana"],
  delhi: ["delhi", "ncr", "noida", "gurugram", "gurgaon", "ghaziabad", "faridabad"],
  bangalore: ["bangalore", "bengaluru"],
  mumbai: ["mumbai", "bombay", "thane"],
};

// Category matching used to be a PREF_CAT_KEYWORDS substring scan over the
// product's category name + title. It is now a lookup against pref_category_map
// keyed on the real categories.id, which fixes two concrete misreads:
//   * "Mesh Panel Training Tee" (Activewear) matched the "tee" keyword and was
//     filed under tshirts.
//   * A product whose wording contained no keyword at all matched nothing and
//     silently vanished from every filtered view.
// The map is also the same source buyer_cold_start_embedding() reads, so the
// filter and the ranking can no longer disagree about what a preference means.
function prefLocationOf(p: ProductCardData): string | undefined {
  const loc = p.location.toLowerCase();
  for (const [id, kws] of Object.entries(PREF_LOC_KEYWORDS)) if (kws.some((kw) => loc.includes(kw))) return id;
  return undefined;
}
function toListing(p: ProductCardData): ListingProduct {
  return makeListingProduct(p.id, {
    name: p.name,
    manufacturer: p.manufacturer,
    vendorId: p.vendorId,
    location: p.location,
    price: p.price,
    priceValue: p.priceValue,
    moq: `MOQ: ${p.moq}`,
    rating: p.rating,
    views: p.views,
    enquiries: p.enquiries,
    fabric: p.fabric,
    gsm: p.gsm,
    fitType: p.fitType,
    vendorCountryCode: p.vendorCountryCode,
    image: p.image,
    secondaryImage: p.secondaryImage,
    gender: (p.gender.toLowerCase() as Gender),
    // The real categories.id. The preference filter matches it against every
    // category the buyer's interests cover: one category can sit under two
    // interests (Woven Fabrics is Fabrics and Raw Materials), so it can't be
    // reduced to a single preference id.
    category: p.categoryId ?? undefined,
    locationId: prefLocationOf(p),
  });
}

// REMOVED 2026-09-10 (Master Prompt 7, item 1a): RECENT_VIEW_ADS — four invented
// products ("Candy Knit Cardigan", "$22.30", placeholder images) whose buttons
// navigated to `/product/rv1`..`/product/rv4`, routes that have never existed.
// Every tap was a dead end, and the block was labelled "AD" while carrying no
// real campaign, so it also misrepresented paid inventory that nobody had
// bought. This was the last fabricated data on the page after Master Prompt 6
// removed PRODUCT_POOL.
//
// Replaced by RecentViewsAd below, which reads the same active_ads RPC that
// SponsoredRail.tsx uses and renders nothing at all when there is no inventory.

// Full-width insert blocks land after a product count that's a multiple of BOTH
// the mobile (2) and desktop (4) grid columns — lcm = 4 — so the product row
// right before an inserted block is always complete on both breakpoints. (Using
// a mobile-only multiple like 10/14 left a ragged half-row of 2 on desktop.)
const PRODUCTS_PER_REQUIREMENT_BOX = 12; // 6 mobile rows / 3 desktop rows
const PRODUCTS_PER_RECENT_VIEW = 16; // 8 mobile rows / 4 desktop rows

// ─────────────────────────────────────────────────────────────
// Related To Recent Views ad block (inserted every 7 rows)
// ─────────────────────────────────────────────────────────────

// Real ad inventory, or nothing. Deliberately mirrors SponsoredRail.tsx rather
// than reimplementing the routing: same active_ads RPC, same adDestination()
// goal handling, same impression/click RPCs, same nav-source attribution. The
// only differences are the placement label and the grid layout.
//
// `if (ads.length === 0) return null` is the load-bearing line, and it is a
// deliberate product decision (Master Prompt 7, item 1b): there is no live ad
// inventory on this project today — all three `advertisements` rows are
// status='active' but expired in July 2026, so `active_ads()` correctly returns
// zero — and a placeholder shown "so the block has something in it" is worse
// than no block. It fabricates demand that was never sold, and every tap is a
// dead end. The section simply does not render until a vendor buys a campaign.
// `ads` is passed in rather than fetched here so the FEED can decide not to
// emit the slot at all. Returning null from inside a grid cell still leaves an
// empty cell that consumes a `gap` row, which reads as an unexplained blank
// band in the middle of the feed.
function RecentViewsAd({ ads: served }: { ads: ActiveAd[] }) {
  const ads = useVisibleAds(served);
  const { showText } = useDisplayCurrency();
  const navigate = useNavigate();
  // Once per ad per mount, when the card is on screen (review M-33), matching SponsoredRail.
  const track = useAdImpressions("forYouSponsored");

  if (ads.length === 0) return null;

  // Honours the campaign goal the vendor paid for — storePromotion/brandAd open
  // the storefront, everything else opens the product — via the shared
  // adDestination() module. A hardcoded `/product/${id}` here would reintroduce
  // exactly the bug that module was written to fix.
  const open = (a: ActiveAd) => {
    void logAdClick(a.adId);
    const dest = adDestination(a);
    if (!dest) return;
    markNavSource("ad");
    if (dest.kind === "profile") {
      void logEngagement({ eventType: "profile_view", vendorId: a.vendorId, adId: a.adId, source: "ad" });
    }
    navigate(dest.path);
  };

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-3 lg:p-4">
      <div className="flex items-center justify-between mb-2.5 lg:mb-3">
        <h3 className="text-sm lg:text-lg font-bold text-gray-900">Related To Recent Views</h3>
        {/* The block's paid-placement disclosure: plain small grey text, not a bordered chip (2026-10-17), and
            gray-500 so it stays readable (4.8:1), same as everywhere. */}
        <SponsoredNote className="mt-0" />
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 lg:gap-5">
        {ads.map((a) => (
          <div key={a.adId} ref={track(a.adId)} className="relative aspect-[4/5]">
          <button
            onClick={() => open(a)}
            className="relative h-full w-full rounded-xl lg:rounded-2xl overflow-hidden bg-gray-100 text-left"
          >
            {a.imageUrl && (
              <img
                src={cdnUrl(a.imageUrl)}
                alt={a.productName ?? a.title}
                loading="lazy"
                className="absolute inset-0 w-full h-full object-cover"
              />
            )}
            <div className="absolute bottom-1.5 right-1.5 lg:bottom-2 lg:right-2 text-[8px] lg:text-[10px] font-semibold text-white/70 bg-black/30 px-1.5 py-0.5 rounded">COSORA</div>
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent p-2 lg:p-3">
              <p className="text-[11px] lg:text-sm font-semibold text-white truncate">{a.productName ?? a.title}</p>
              {a.price && <p className="text-[11px] lg:text-sm font-bold text-white">{showText(a.price)}</p>}
            </div>
          </button>
          <AdMenu ad={a} className="absolute right-0 top-0" />
          </div>
        ))}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Preference editor (used in onboarding steps AND the filter popup)
// ─────────────────────────────────────────────────────────────

// Markup now lives in CategoryPickerGrid so the registration interest step can
// render the identical control. This wrapper just binds it to the store: a tap
// saves at once, and the "Others" words save a moment after the buyer stops
// typing, on blur, and when the picker closes (Escape or the X close the popup
// without a blur). An "Others" left empty when it closes is unpicked: the
// Interest Preference screen won't save one either, and a bare "Others" says
// nothing (code review, 2026-10-12).
const OTHER_SAVE_DELAY_MS = 700;
function CategoryPicker({ selected }: { selected: string[] }) {
  const { otherInterest } = usePreferences();
  const [draft, setDraft] = useState(otherInterest);
  const draftRef = useRef(draft);
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const commit = () => {
    clearTimeout(timer.current);
    setOtherInterest(tidyOtherInterest(draftRef.current));
  };
  const change = (v: string) => {
    draftRef.current = v;
    setDraft(v);
    clearTimeout(timer.current);
    timer.current = setTimeout(commit, OTHER_SAVE_DELAY_MS);
  };
  // Take the store's value only when it says something else: a save comes back
  // tidied ("Leather " -> "Leather"), and replacing the draft then would eat the
  // space the buyer is in the middle of typing.
  useEffect(() => {
    if (tidyOtherInterest(draftRef.current) !== otherInterest) {
      draftRef.current = otherInterest;
      setDraft(otherInterest);
    }
  }, [otherInterest]);
  // The picker closing (Escape, the X, Next) saves what was typed, or unpicks
  // an "Others" that says nothing (one save either way; removing "others"
  // clears the words too). The database keeps a bare "Others" out regardless
  // (trg_buyer_profiles_interest_other), so a reload mid-edit can't save one;
  // this keeps the screen in step with it.
  useEffect(() => () => {
    clearTimeout(timer.current);
    if (selectedRef.current.includes(OTHER_INTEREST_ID) && tidyOtherInterest(draftRef.current) === "") {
      removeCategory(OTHER_INTEREST_ID);
    } else {
      commit();
    }
  }, []);
  return (
    <CategoryPickerGrid
      selected={selected}
      onToggle={toggleCategory}
      otherText={draft}
      onOtherTextChange={change}
      onOtherTextCommit={commit}
    />
  );
}

function LocationPicker({
  selected, query, setQuery,
}: { selected: string[]; query: string; setQuery: (v: string) => void }) {
  const filtered = LOCATIONS.filter((l) => l.label.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <div>
      <div className="relative mb-3">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search a country or city"
          className="w-full rounded-xl border border-gray-200 bg-white pl-9 pr-3 py-2.5 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:border-brand-buyer"
        />
      </div>
      <div className="space-y-2">
        {filtered.map((loc) => {
          const active = selected.includes(loc.id);
          return (
            <button
              key={loc.id}
              onClick={() => toggleLocation(loc.id)}
              className={cn(
                "flex w-full items-center justify-between rounded-xl border p-3.5 transition-all active:scale-[0.99]",
                active ? "border-brand-buyer bg-brand-buyer/5" : "border-gray-200 hover:border-brand-buyer/40"
              )}
            >
              <span className="text-sm font-medium text-gray-800">{loc.label}</span>
              <span className={cn(
                "flex h-5 w-5 items-center justify-center rounded border-2 transition-colors",
                active ? "border-brand-buyer bg-brand-buyer text-white" : "border-gray-300"
              )}>
                {active && <Check className="w-3 h-3" strokeWidth={3} />}
              </span>
            </button>
          );
        })}
        {filtered.length === 0 && <p className="py-4 text-center text-sm text-gray-400">No locations match</p>}
      </div>
    </div>
  );
}

function StepDots({ step }: { step: number }) {
  return (
    <div className="flex justify-center gap-2">
      {[0, 1, 2].map((i) => (
        <span key={i} className={cn("h-2 w-2 rounded-full", i <= step ? "bg-brand-buyer" : "bg-gray-200")} />
      ))}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// MAIN PAGE
// ─────────────────────────────────────────────────────────────

const INTRO_STEPS = ["welcome", "interests", "locations"] as const;

const ForYou = () => {
  const navigate = useNavigate();
  const reduced = useReducedMotion();
  const t = useT();
  const prefs = usePreferences();

  // The first-run screen's step is in the address, one history entry per step (review L-61): Back goes to the step
  // before, not off the page. Finishing replaces the entry without it, so the feed's address is plain again.
  const steps = useStepParam("intro", INTRO_STEPS, "welcome");
  const step = INTRO_STEPS.indexOf(steps.step) as 0 | 1 | 2;
  // How many step entries this visit pushed and still stands on (Back pops them).
  const pushed = useRef(0);
  const lastStep = useRef(step);
  useEffect(() => {
    if (step < lastStep.current) pushed.current = Math.max(0, pushed.current - (lastStep.current - step));
    lastStep.current = step;
  }, [step]);
  // Read through the ref: a step leaving the screen keeps its button for the exit animation, and a second tap on it
  // must not push the step again.
  const goStep = (next: (typeof INTRO_STEPS)[number]) => {
    if (INTRO_STEPS.indexOf(next) <= lastStep.current) return;
    lastStep.current = INTRO_STEPS.indexOf(next) as 0 | 1 | 2;
    pushed.current += 1;
    steps.go(next);
  };
  // Finishing goes back over the step entries it pushed, so the feed is on the page's own entry and one Back leaves
  // (code review). Opened at a step from a link, it replaces that entry instead. A refused finish stays on the step.
  const finishIntro = (skip: boolean) => {
    if (lastStep.current !== step) return; // a tap on a step that is leaving
    if (!completeOnboarding(skip)) {
      toast.error("Your interests are still loading", { description: "Try again in a moment." });
      return;
    }
    if (step > 0 && pushed.current >= step) {
      pushed.current = 0;
      navigate(-step);
    } else {
      steps.replace("welcome");
    }
  };
  const [locQuery, setLocQuery] = useState("");

  // Feed state
  const [search, setSearch] = useState("");
  const [filterOpen, setFilterOpen] = useOverlayState(); // Back closes it (review M-29)
  const [filterLocQuery, setFilterLocQuery] = useState("");
  const [quickRfqOpen, setQuickRfqOpen] = useState(false);
  // "Reset preferences" clears the interests saved to the account, so it asks first (review M-06).
  const [confirmReset, setConfirmReset] = useOverlayState();
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  const activeLocations = prefs.locations.filter((l) => l !== "nopreference");

  // Personalised ORDER for this buyer, straight from the database:
  // taste vector → onboarding-preference centroid → global popularity. The RPC
  // reports which tier it used; `ranking.source` is the honest answer to "is
  // this actually personalised?" and is never inferred client-side.
  //
  // Ids only (at most 200); the cards come from feed_products (2026-10-14).
  const { user, loading: authLoading } = useAuth();
  // Whether prefs are the account's yet (preferencesStore's sync rule): unknown is never "no interests".
  const prefsSync = usePreferencesSync(user?.id, authLoading);
  const rankingQuery = useForYouRanking(user?.id);
  const ranking = rankingQuery.data;
  const rankingSettled = !user || rankingQuery.isFetched;
  const { data: prefMap } = usePrefCategoryMap();

  // Real ad inventory for the in-feed sponsored slot. Fetched here rather than
  // inside the block so the feed can skip emitting the slot entirely when there
  // is nothing to serve — see feedItems below.
  //
  // Signed in, the page says nothing about the buyer: the database reads their
  // interests and their activity from the account, and only while personalised
  // ads are on (2026-12-18). The picks on screen are only part of the key, so a
  // new pick brings new ads. Signed out there is no account to read, so the
  // picks made in this browser are the page's subject, resolved through the same
  // PrefCategoryMap the ranking uses.
  const prefCategoryIds = useMemo(
    () => Array.from(new Set(prefs.categories.flatMap((p) => (prefMap ?? {})[p] ?? []))),
    [prefs.categories, prefMap],
  );
  // Blocks, not one array reused.
  //
  // THE BUG THIS FIXES. The feed emitted a "recent" block every 16 products and
  // handed EVERY one of them the same `recentAds` array. So a buyer who scrolled
  // 48 products saw the identical four campaigns three times, and because each
  // RecentViewsAd instance keeps its own `logged` ref, each showing fired its
  // own ad_impression — one page view billing three impressions per campaign
  // while the buyer saw one set of ads repeated. Blocks are disjoint slices of
  // one fetch, so the second block is four DIFFERENT campaigns and each ad is
  // counted once.
  const recentAdBlocks = useAdSlotBlocks(
    "forYouSponsored",
    user ? { interests: prefs.categories } : { context: prefCategoryIds },
    user ? prefsSync === "ready" || prefsSync === "error" : !authLoading && (prefs.categories.length === 0 || prefMap !== undefined),
  );

  // THE FEED (2026-10-14; it was the whole catalogue, filtered and paged in the browser, so
  // past 1,000 live listings older ones were never ranked or shown). Two parts, both filtered
  // by the database on the buyer's categories and the search box:
  //   1. the listings for_you_products ranked (at most 200), in its order;
  //   2. after them, the rest of those categories, a page at a time (paid tiers, then newest).
  // Interests that cover no category (only "Others") narrow nothing: the feed stays whole.
  // The location filter stays here: it reads the listing's place the way the picker names it.
  const prefsReady = prefs.categories.length === 0 || prefMap !== undefined;
  const categoryFilter = prefCategoryIds.length > 0 ? prefCategoryIds : null;
  const searchFilter = search.trim() || null;
  const rankedIds = useMemo(() => (ranking?.order ?? []).slice(0, 200), [ranking]);
  const rankedQuery = useFeedSlice(
    { sort: "newest", ids: rankedIds, categoryIds: categoryFilter, query: searchFilter },
    200,
    { enabled: prefsReady && rankedIds.length > 0 },
  );
  const restFeed = useFeed(
    { sort: "newest", categoryIds: categoryFilter, query: searchFilter, excludeIds: rankedIds.length ? rankedIds : null },
    { enabled: prefsReady && rankingSettled },
  );
  const catalogueLoading = !prefsReady || !rankingSettled || restFeed.isPending
    || (rankedIds.length > 0 && rankedQuery.isPending);

  const pool = useMemo<ListingProduct[]>(() => {
    const rankOf = ranking?.rankOf;
    const ranked = [...(rankedQuery.data ?? [])].sort(
      (a, b) => (rankOf?.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (rankOf?.get(b.id) ?? Number.MAX_SAFE_INTEGER),
    );
    const seen = new Set(ranked.map((p) => p.id));
    return [...ranked, ...restFeed.items.filter((p) => !seen.has(p.id))].map((p) => toListing(p));
  }, [ranking, rankedQuery.data, restFeed.items]);

  const filtered = useMemo(() => {
    if (activeLocations.length === 0) return pool;
    return pool.filter((p) => p.locationId && activeLocations.includes(p.locationId));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pool, prefs.locations]);

  const visible = filtered;
  // The place filter reads the listing's place the way the picker names it, so it filters what has loaded; it keeps
  // reading pages until there is a screenful or the feed ends (2026-11-19, review M-04: "No matches" could stay for
  // good while page 2 was never read).
  const filling = activeLocations.length > 0 && filtered.length < 24 && restFeed.hasNextPage;
  // A count is a claim about the catalogue: with more pages to come it is "at least".
  const countLabel = `${filtered.length}${restFeed.hasNextPage ? "+" : ""}`;
  const { fetchNextPage: nextRest } = restFeed;

  // Build interleaved feed: product cards + requirement box + recent-views ad.
  // Blocks span the full grid width and land on a multiple of 4 products so no
  // ragged half-row precedes them on desktop (see the constants above).
  type FeedItem =
    | { kind: "product"; product: ListingProduct }
    | { kind: "requirement" }
    | { kind: "recent"; block: number };
  const feedItems = useMemo<FeedItem[]>(() => {
    const items: FeedItem[] = [];
    let adsEmitted = 0;
    visible.forEach((product, i) => {
      items.push({ kind: "product", product });
      const productsDone = i + 1;
      if (productsDone % PRODUCTS_PER_REQUIREMENT_BOX === 0) items.push({ kind: "requirement" });
      // Only reserve the ad slot when there is real inventory to fill it — and
      // now, when there is inventory LEFT: the nth block is emitted only if the
      // nth slice is non-empty. With four live campaigns in a 3x4 slot that is
      // one block, not three. A block is never emitted empty, so the feed has
      // no unexplained gap where an ad would have gone.
      else if (productsDone % PRODUCTS_PER_RECENT_VIEW === 0) {
        if ((recentAdBlocks[adsEmitted]?.length ?? 0) > 0) {
          items.push({ kind: "recent", block: adsEmitted });
          adsEmitted++;
        }
      }
    });
    return items;
  }, [visible, recentAdBlocks]);

  useEffect(() => {
    if (filling && !restFeed.isFetchingNextPage) nextRest();
  }, [filling, restFeed.isFetchingNextPage, nextRest, filtered.length]);

  // Infinite scroll.
  useEffect(() => {
    const target = loadMoreRef.current;
    if (!target) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) nextRest();
      },
      { rootMargin: "200px" }
    );
    observer.observe(target);
    return () => observer.disconnect();
    // `prefs.hasCompleted` is load-bearing in this dep list, not decoration.
    //
    // The onboarding gate below is an EARLY RETURN, so while it is showing the
    // sentinel div is not in the DOM and `loadMoreRef.current` is null — this
    // effect attaches nothing and bails. When the buyer taps "Skip for now" the
    // feed mounts and the sentinel appears, but by then the catalogue has
    // usually already loaded, so `visible.length` and `filtered.length` are
    // UNCHANGED and the effect never re-runs. The observer was therefore never
    // attached at all for anyone who completed onboarding in-session: the feed
    // showed the first 8 products of 26 and "Scroll for more" never loaded
    // more, for the rest of that session.
    //
    // Found by instrumenting the callback and getting ZERO invocations while a
    // hand-attached IntersectionObserver on the same node fired normally —
    // which ruled out the observer and pointed at the attach step.
  }, [nextRest, visible.length, prefs.hasCompleted]);

  // ─── SAVED INTERESTS NOT KNOWN ───
  // A failed read used to look like "no interests": the first-run screen showed, and its "Skip for now" saved an
  // empty list over the buyer's picks (buyer sign-up audit item 2).
  if (prefsSync === "error") {
    return (
      <BuyerShell>
        <HomeTabs active="/home/for-you" />
        <div className="max-w-md mx-auto px-5 flex min-h-[60vh] flex-col items-center justify-center text-center" role="alert">
          <h1 className="text-lg font-bold text-gray-900">Couldn't load your interests</h1>
          <p className="mt-2 text-sm text-gray-500">Your saved picks are safe. Check your connection and try again.</p>
          <button
            onClick={() => void retryPreferences()}
            className="mt-5 px-6 py-3 rounded-xl bg-brand-buyer hover:bg-brand-buyer/90 text-white text-sm font-bold transition-colors"
          >
            Retry
          </button>
        </div>
      </BuyerShell>
    );
  }
  if (prefsSync === "loading" && !prefs.hasCompleted) {
    return (
      <BuyerShell>
        <HomeTabs active="/home/for-you" />
        <div className="max-w-md mx-auto" aria-busy="true">
          <BuyerLoader context="Loading your interests…" />
        </div>
      </BuyerShell>
    );
  }

  // ─── ONBOARDING ───
  if (!prefs.hasCompleted) {
    return (
      <BuyerShell>
        <HomeTabs active="/home/for-you" />
        <div className="max-w-md mx-auto px-5 flex min-h-[70vh] items-center justify-center">
          <AnimatePresence mode="wait">
            {step === 0 && (
              <motion.div
                key="welcome"
                initial={reduced ? false : { opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduced ? undefined : { opacity: 0, y: -16 }}
                className="w-full text-center"
              >
                <div className="mx-auto mb-5 w-44 h-44 rounded-full bg-brand-buyer/5 flex items-center justify-center overflow-hidden">
                  {/* Was a random picsum.photos picture: nothing is hotlinked from a placeholder service. */}
                  <Sparkles className="w-16 h-16 text-brand-buyer" aria-hidden="true" />
                </div>
                <h1 className="text-2xl font-bold text-gray-900">Welcome to Cosora 👋</h1>
                <p className="mt-3 text-sm text-gray-500 leading-relaxed">
                  Tell us what you usually source so we can match you with the right manufacturers.
                </p>
                <div className="my-7"><StepDots step={0} /></div>
                <button
                  onClick={() => goStep("interests")}
                  className="w-full py-3.5 rounded-xl bg-brand-buyer hover:bg-brand-buyer/90 text-white text-sm font-bold transition-colors active:scale-[0.99]"
                >
                  Start
                </button>
                <button onClick={() => finishIntro(true)} className="mt-3 text-sm text-gray-400 hover:text-gray-600">
                  Skip for now
                </button>
              </motion.div>
            )}

            {step === 1 && (
              <motion.div
                key="categories"
                initial={reduced ? false : { opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduced ? undefined : { opacity: 0, y: -16 }}
                className="w-full"
              >
                <div className="text-center mb-5">
                  <h1 className="text-xl font-bold text-gray-900">What are you looking to source?</h1>
                  <p className="mt-1.5 text-sm text-gray-500">Select all that apply</p>
                </div>
                <CategoryPicker selected={prefs.categories} />
                <div className="my-6"><StepDots step={1} /></div>
                <button
                  onClick={() => goStep("locations")}
                  className="w-full py-3.5 rounded-xl bg-brand-buyer hover:bg-brand-buyer/90 text-white text-sm font-bold transition-colors active:scale-[0.99]"
                >
                  Next
                </button>
              </motion.div>
            )}

            {step === 2 && (
              <motion.div
                key="locations"
                initial={reduced ? false : { opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduced ? undefined : { opacity: 0, y: -16 }}
                className="w-full"
              >
                <div className="text-center mb-5">
                  <h1 className="text-xl font-bold text-gray-900">Where do you prefer to source from?</h1>
                  <p className="mt-1.5 text-sm text-gray-500">Choose one or more locations</p>
                </div>
                <LocationPicker selected={prefs.locations} query={locQuery} setQuery={setLocQuery} />
                <div className="my-6"><StepDots step={2} /></div>
                <button
                  onClick={() => finishIntro(false)}
                  className="w-full py-3.5 rounded-xl bg-brand-buyer hover:bg-brand-buyer/90 text-white text-sm font-bold transition-colors active:scale-[0.99]"
                >
                  Next
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </BuyerShell>
    );
  }

  // ─── FEED ───
  return (
    <BuyerShell>
      <HomeTabs active="/home/for-you" />

      <div className="max-w-2xl lg:max-w-6xl mx-auto px-4 lg:px-6 pb-24">
        {/* Header toolbar — on desktop the title sits left and the search +
            controls group sits right on one row; on mobile they stack, matching
            the original single-column layout. */}
        <div className="lg:flex lg:items-start lg:justify-between lg:gap-8">
          <div className="lg:shrink-0">
            <div className="flex items-center gap-1.5 lg:gap-2">
              <Sparkles className="w-5 h-5 lg:w-6 lg:h-6 text-brand-buyer" />
              <h1 className="text-lg lg:text-3xl font-bold text-gray-900">For You</h1>
            </div>
            <p className="text-xs lg:text-sm text-gray-500 mt-0.5 lg:mt-1.5">Personalized recommendations based on your preferences</p>
          </div>

          {/* Preference controls. No in-page search here — the BuyerTopBar
              already provides the main product search; this page only needs to
              edit or reset the personalization preferences. */}
          <div className="mt-3 lg:mt-1 lg:shrink-0 flex items-center gap-3 lg:justify-end">
            <button
              onClick={() => setFilterOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 px-3.5 py-2 text-xs font-semibold text-brand-buyer hover:border-brand-buyer transition-colors"
            >
              <SlidersHorizontal className="w-4 h-4" /> Edit Preferences
            </button>
            <button onClick={() => setConfirmReset(true)} className="text-xs font-semibold text-gray-400 hover:text-gray-600">
              Reset preferences
            </button>
          </div>
        </div>

        {/* Active preference chips + result count — filter summary directly above
            the grid (chips left, count right on desktop; stacked on mobile). */}
        <div className="mt-4 lg:mt-6 flex flex-col gap-2 lg:flex-row lg:items-center lg:gap-4">
          {(prefs.categories.length > 0 || activeLocations.length > 0) && (
            <div className="flex flex-wrap gap-2">
              {prefs.categories.map((id) => (
                <span key={id} className="inline-flex items-center gap-1 bg-brand-buyer/10 text-brand-buyer rounded-full pl-2.5 pr-1.5 py-1 text-xs font-semibold">
                  {/* "Others" shows the buyer's own words, which are never translated;
                      the bare label "Others" is ours and is. */}
                  <span data-no-translate={(id === OTHER_INTEREST_ID && prefs.otherInterest.trim() !== "") || undefined}>{interestLabel(id, prefs.otherInterest)}</span>
                  <button onClick={() => removeCategory(id)} aria-label={`Remove ${interestLabel(id, prefs.otherInterest)}`}>
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
              {activeLocations.map((id) => (
                <span key={id} className="inline-flex items-center gap-1 bg-gray-100 text-gray-700 rounded-full pl-2.5 pr-1.5 py-1 text-xs font-semibold">
                  {LOCATION_LABEL[id] ?? id}
                  <button onClick={() => removeLocation(id)} aria-label={`Remove ${LOCATION_LABEL[id] ?? id}`}>
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
          {/* A count is a claim about the catalogue. While it is still loading
              we don't have one, and "0 products for you" would be a wrong
              answer rather than a pending one. */}
          <p className="text-xs text-gray-500 lg:ml-auto lg:shrink-0">
            {catalogueLoading ? "Loading your feed…" : `${countLabel} products for you`}
          </p>
        </div>

        {/* Loading / empty / results are three distinct states — the project
            rule, same as SearchResults.tsx. Until 2026-09-10 the loading and
            empty branches were both unreachable here, because the pool fell
            back to 48 fabricated products in exactly those cases. */}
        {catalogueLoading ? (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 lg:gap-5 mt-4" aria-busy="true" aria-label="Loading products">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="rounded-xl border border-gray-100 overflow-hidden">
                <div className="aspect-[4/5] bg-gray-100 animate-pulse" />
                <div className="p-2 space-y-1.5">
                  <div className="h-2.5 w-3/4 bg-gray-100 rounded animate-pulse" />
                  <div className="h-2 w-1/2 bg-gray-100 rounded animate-pulse" />
                </div>
              </div>
            ))}
          </div>
        ) : filtered.length === 0 && filling ? (
          <p className="mt-10 text-center text-sm text-gray-500" role="status">Looking through more listings…</p>
        ) : filtered.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-gray-200 bg-white lg:max-w-xl lg:mx-auto">
            <div className="flex flex-col items-center justify-center py-14 px-6 text-center">
              <Sparkles className="w-12 h-12 text-gray-300 mb-3" />
              {/* An empty CATALOGUE and an over-narrow FILTER are different
                  problems, and "reset your preferences" is useless advice for
                  the first one. */}
              {pool.length === 0 ? (
                <>
                  <h3 className="text-lg font-bold text-gray-900">No listings yet</h3>
                  <p className="text-sm text-gray-500 mt-1 mb-4">
                    There's nothing live in the catalogue right now. Post a requirement and let suppliers come to you.
                  </p>
                  <button
                    onClick={() => setQuickRfqOpen(true)}
                    className="px-4 py-2.5 rounded-xl bg-brand-buyer text-white text-sm font-bold"
                  >
                    Post a requirement
                  </button>
                </>
              ) : (
                <>
                  <h3 className="text-lg font-bold text-gray-900">No matches found</h3>
                  <p className="text-sm text-gray-500 mt-1 mb-4">Try adjusting your preferences or search</p>
                  <button
                    onClick={() => setConfirmReset(true)}
                    className="px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold text-gray-700 hover:border-gray-300 transition-colors"
                  >
                    Reset preferences
                  </button>
                </>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 lg:gap-5 mt-4" onClickCapture={markRecommendationClick}>
              {feedItems.map((item, idx) => {
                if (item.kind === "requirement") {
                  return <div key={`req-${idx}`} className="col-span-full lg:max-w-4xl lg:mx-auto"><SubmitRequirementCard onQuickRfq={() => setQuickRfqOpen(true)} /></div>;
                }
                if (item.kind === "recent") {
                  return <div key={`rv-${idx}`} className="col-span-full"><RecentViewsAd ads={recentAdBlocks[item.block] ?? []} /></div>;
                }
                return <ListingProductCard key={item.product.id} product={item.product} />;
              })}
            </div>

            <div ref={loadMoreRef} className="py-6 text-center text-xs text-gray-400">
              {restFeed.hasNextPage ? (restFeed.isFetchingNextPage ? "Loading more products..." : "Scroll for more") : "You're all caught up"}
            </div>
          </>
        )}

        {/* Bottom Submit Requirement bar */}
        <div className="mt-2 lg:mt-4 lg:max-w-2xl lg:mx-auto">
          <SubmitRequirementCard />
        </div>
      </div>

      <ConfirmDialog
        open={confirmReset}
        title="Reset your preferences?"
        body="This clears the categories and places you picked, on every device you use. You can pick them again any time."
        confirmLabel="Reset"
        onConfirm={() => { setConfirmReset(false); setSearch(""); resetFilters(); }}
        onCancel={() => setConfirmReset(false)}
      />

      {/* Filter popup = the first two onboarding questions */}
      <PhoneSheet open={filterOpen} onOpenChange={setFilterOpen} noDescription>
        <PhoneSheetHeader close title="Edit your preferences" />
        <PhoneSheetBody className="space-y-5">
          <div>
            <p className="text-sm font-bold text-gray-900 mb-2">What are you looking to source?</p>
            <CategoryPicker selected={prefs.categories} />
          </div>
          <div>
            <p className="text-sm font-bold text-gray-900 mb-2">Where do you prefer to source from?</p>
            <LocationPicker selected={prefs.locations} query={filterLocQuery} setQuery={setFilterLocQuery} />
          </div>
        </PhoneSheetBody>
        <PhoneSheetFooter>
          <button
            onClick={() => setConfirmReset(true)}
            className="flex-1 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold text-gray-700 hover:border-gray-300 transition-colors"
          >
            Reset
          </button>
          <button
            onClick={() => setFilterOpen(false)}
            className="flex-1 py-2.5 rounded-xl bg-brand-buyer hover:bg-brand-buyer/90 text-white text-sm font-bold transition-colors"
          >
            Show {countLabel} products
          </button>
        </PhoneSheetFooter>
      </PhoneSheet>

      <QuickRfqModal isOpen={quickRfqOpen} onClose={() => setQuickRfqOpen(false)} />
    </BuyerShell>
  );
};

export default ForYou;
