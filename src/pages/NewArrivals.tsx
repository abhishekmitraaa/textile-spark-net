import { useDisplayCurrency } from "@/contexts/DisplayCurrencyContext";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { CardSpecs } from "@/components/buyer/CardSpecs";
import { RatingChip } from "@/components/buyer/RatingChip";
import { useAdImpressions } from "@/hooks/useAdImpressions";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { HomeTabs } from "@/components/buyer/HomeTabs";
import { useT } from "@/lib/i18n";
import BuyerShell from "@/components/buyer/BuyerShell";
import SponsoredRail from "@/components/buyer/SponsoredRail";
import SpotlightRail from "@/components/buyer/SpotlightRail";
import EverydayFashionHero from "@/components/buyer/EverydayFashionHero";
import SponsoredNote from "@/components/buyer/SponsoredNote";
import { QuickRfqModal, VideoCloseUpsViewer } from "@/components/buyer/LazyModals";
import type { VideoCloseUp } from "@/components/buyer/VideoCloseUpsViewer";
import SubmitRequirementCard from "@/components/buyer/SubmitRequirementCard";
import { BadgeCheck, Bookmark, BookmarkCheck, ChevronRight, Grid2X2, Grid3X3, MapPin, Phone, Play, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import { openSaveModal, useSaved } from "@/lib/savedStore";
import { useVideoCloseUps } from "@/lib/queries/videos";
import AdMenu from "@/components/buyer/AdMenu";
import { useVisibleAds } from "@/lib/adHides";
import { useAdSlotBlocks, logAdClick, adDestination, type ActiveAd } from "@/lib/queries/ads";
import { AD_SLOTS, type AdSlotId } from "@/lib/adSlots";
import { logEngagement, markNavSource } from "@/lib/queries/engagement";
import { useTopVendors } from "@/lib/queries/vendor";
import { useCallVendor } from "@/lib/queries/calls";
import CardLinkOverlay, { ABOVE_CARD_LINK } from "@/components/buyer/CardLinkOverlay";
import InternationalSupplierTag from "@/components/buyer/InternationalSupplierTag";
import { HOME_TRENDING_COUNT, useFeed, useFeedSlice } from "@/lib/queries/feed";
import { NEW_ARRIVALS_TILES, categoryTileSlot } from "@/lib/categoryImageSlots";
import { useCategoryPicture } from "@/hooks/useCategoryPicture";
import { useAuth } from "@/contexts/AuthContext";
import { useDragScroll } from "@/hooks/useDragScroll";
import { useAfterFirstPaint } from "@/hooks/useAfterFirstPaint";
import trustedSeal from "@/assets/Trustedseal.png";

// ─────────────────────────────────────────────────────────────
// DATA
// ─────────────────────────────────────────────────────────────

interface Product {
  /** The registered seller's country (2026-11-13); outside India shows "International supplier". */
  vendorCountryCode?: string | null;
  id: string;
  vendorId: string;
  name: string;
  manufacturer: string;
  location: string;
  price: string;
  moq: string;
  views: string | null;
  enquiries: string;
  rating: number;
  fabric: string;
  gsm: string;
  fitType: string;
  image: string;
  secondaryImage: string;
  verified?: boolean;
}

// NOTE: videoUrl values are freely-licensed public sample clips
// (Google's GCS sample-videos bucket), used here only as stand-ins so
// playback is genuinely testable. Swap for real vendor-uploaded video
// URLs once the catalogue has them — the viewer component already
// falls back to the thumbnail image automatically if videoUrl is
// absent or fails to load, so removing these is also safe.
import { devOnlyVideoCloseUps, rankVideoCloseUps } from "@/data/videoCloseUps";
import { usePreferences } from "@/lib/preferencesStore";
import { usePrefCategoryMap } from "@/lib/queries/forYou";
import { usePreferredVideoCategoryNames } from "@/lib/queries/forYou";
import { CardPhotos, PRIORITY_CARDS, ThumbImg } from "@/components/buyer/CardPhotos";
import { useShowsSampleTag } from "@/lib/samples";

// First 3 are the mobile-visible set (unchanged). The extra 3 only render at
// the lg breakpoint (see `hidden lg:block` on the card below) so desktop's
// 6-column grid fills a complete row without adding anything to mobile's
// existing 3-column/3-item view. Reuses existing images already in this file.
// "Looking for these?" was six made-up products ("$499", a fixed 3.9 rating, Unsplash photos) whose
// links opened "Product not found" and whose Call Now dialled a number made up from the card's id
// (2026-10-18 buyer audit; Mitra: fill it with real listings). It now shows six live listings in
// trending order (recent demand), and Call Now goes through the same gated seller-contact path as
// every other card.
const LOOKING_FOR_COUNT = 6;

// Brand Picks and Recommended Premium Brands were static mock arrays whose
// cards all routed to the same placeholder (`/search/results` and
// `/vendor/premium-1`). Both now read real data:
//   Brand Picks     → the newArrivalsBrandPicks slot: storePromotion + brandAd
//                     campaigns specifically, routed to the vendor's storefront.
//   Premium Brands  → useTopVendors(), routed to the real vendor.
//
// THE DE-DUPLICATION HACK IS GONE. Both surfaces used to draw from ONE
// window of ads and split it by array index — SponsoredRail took the
// first three rows, Brand Picks took the rest. That kept the same ad off the
// page twice, but it also meant the two sections COMPETED for one pool, so
// Brand Picks stayed empty until more than three campaigns were live, and a
// storefront campaign could land in the product rail and vice versa.
//
// Phase 5 routes them to disjoint ad types instead (openListing vs
// storePromotion/brandAd), kept by the database's list of places (ads_for_place()).
// Disjoint pools cannot overlap, so no index arithmetic is needed and neither
// section starves the other.
// Thumbnails shown in the Video Close-Ups teaser rail. The viewer still gets
// the full ranked list; this just caps how many images the feed page fetches.
const VIDEO_RAIL_MAX = 12;

// ─────────────────────────────────────────────────────────────
// PRODUCT CARD — standard card format used across all listing pages
// ─────────────────────────────────────────────────────────────

// Unchanged cards aren't drawn again when one of the page's reads arrives (phone speed, 2026-12-01).
const ProductCard = memo(function ProductCard({ product, priority }: { product: Product; priority?: boolean }) {
  const { showText } = useDisplayCurrency();
  const callVendor = useCallVendor();
  // A sample listing (2026-11-24) carries a tag where Call Now would be.
  const isSample = useShowsSampleTag(product.vendorId);
  const savedState = useSaved();
  const saved = Boolean(savedState.products[product.id]);
  const [hovered, setHovered] = useState(false);

  return (
    <div
      className="rounded-xl border border-gray-200 overflow-hidden bg-white flex flex-col h-full"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div className="relative aspect-[4/5] bg-gray-100">
        {/* The Save button sits beside the photo's link, not inside it (review L-12). */}
        <Link to={`/product/${product.id}`} className="absolute inset-0 block">
          <CardPhotos primary={product.image} secondary={product.secondaryImage} alt={product.name} hovered={hovered} priority={priority} />
          <div className="absolute bottom-1.5 right-1.5 lg:bottom-2 lg:right-2 text-[8px] lg:text-[10px] font-semibold text-white/70 bg-black/30 px-1.5 lg:px-2 py-0.5 rounded">COSORA</div>
  
          {product.verified && (
            <img
              src={trustedSeal}
              alt="TrustedSEAL verified vendor"
              className="absolute top-2 lg:top-3 left-2 lg:left-3 h-4 lg:h-5 w-auto rounded shadow-sm"
            />
          )}
  
          <RatingChip rating={product.rating} className="absolute bottom-2 lg:bottom-3 left-2 lg:left-3" />
        </Link>
          <button
            onClick={e => { e.preventDefault(); openSaveModal(product); }}
            className="absolute top-2 lg:top-3 right-2 lg:right-3 w-7 lg:w-9 h-7 lg:h-9 bg-white/90 rounded-full flex items-center justify-center shadow-sm"
            aria-label={saved ? "Edit saved folders" : "Save product"}
          >
            {saved ? <BookmarkCheck className="w-3.5 lg:w-4 h-3.5 lg:h-4 text-brand-buyer fill-brand-buyer/15" /> : <Bookmark className="w-3.5 lg:w-4 h-3.5 lg:h-4 text-gray-500" />}
          </button>
      </div>

      <div className="relative p-2 lg:p-3.5 flex flex-col flex-1">
        <CardLinkOverlay to={`/product/${product.id}`} />
        <p className="text-xs lg:text-sm font-bold text-brand-buyer leading-snug">
          {showText(product.price)} | MOQ: {product.moq}{product.views && <> | {product.views}</>}
        </p>
        <p className="text-[10px] lg:text-xs text-gray-600 mt-1 lg:mt-1.5">
          {product.name} | <Link to={`/vendor/${product.vendorId}`} className={cn(ABOVE_CARD_LINK, "font-bold hover:underline")}>{product.manufacturer}</Link>
        </p>
        <div className="flex items-center gap-0.5 mt-1 lg:mt-1.5">
          <MapPin className="w-2.5 lg:w-3 h-2.5 lg:h-3 text-gray-500 shrink-0" />
          <span className="text-[10px] lg:text-xs font-bold text-gray-700">{product.location}</span>
        </div>
        <InternationalSupplierTag countryCode={product.vendorCountryCode} className="mt-1 self-start text-[9px] lg:text-[10px]" />
        <CardSpecs fabric={product.fabric} gsm={product.gsm} fit={product.fitType} className="mt-1 lg:mt-1.5" lineClassName="text-[10px] lg:text-xs" />

        {/* Spacer absorbs uneven text height so every Call Now aligns at the card's bottom edge */}
        <div className="flex-1" />

        {isSample ? (
          <p className="mt-2 lg:mt-3 w-full rounded-lg border border-amber-300 bg-amber-50 py-2 lg:py-2.5 text-center text-[10px] lg:text-xs font-bold uppercase tracking-wide text-amber-800">
            Sample listing · not for sale
          </p>
        ) : (
          <button
            onClick={() => callVendor(product.vendorId, product.name)}
            className={cn(ABOVE_CARD_LINK, "mt-2 lg:mt-3 w-full flex items-center justify-center gap-1.5 bg-brand-buyer hover:bg-brand-buyer/90 text-white text-xs lg:text-sm font-bold py-2 lg:py-2.5 rounded-lg transition-colors")}
          >
            <Phone className="w-3 lg:w-3.5 h-3 lg:h-3.5" /> Call Now
          </button>
        )}
      </div>
    </div>
  );
});

// ─────────────────────────────────────────────────────────────
// LOOKING FOR THESE? — a compact card for a real live listing (2026-10-18)
// ─────────────────────────────────────────────────────────────

const LookingForCard = memo(function LookingForCard({ product, className }: { product: Product; className?: string }) {
  const { showText } = useDisplayCurrency();
  const callVendor = useCallVendor();
  const isSample = useShowsSampleTag(product.vendorId);
  return (
    <div className={cn("relative rounded-lg overflow-hidden border border-gray-100 bg-white flex flex-col", className)}>
      <CardLinkOverlay to={`/product/${product.id}`} />
      {/* The photo is the card's link for a keyboard and a screen reader (review L-11); the text's overlay link is
          mouse and touch only. */}
      <Link to={`/product/${product.id}`} className="relative block aspect-square bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-buyer">
        <ThumbImg src={product.image} alt={product.name} loading="lazy" className="w-full h-full object-cover" />
        <RatingChip rating={product.rating} size="xs" className="absolute bottom-1 left-1" />
      </Link>
      <div className="p-1.5 lg:p-2.5 flex flex-col flex-1">
        <p className="text-[9px] lg:text-xs font-bold text-brand-buyer leading-tight">{showText(product.price)} | MOQ: {product.moq}</p>
        <p className="text-[8px] lg:text-[11px] text-gray-500 truncate">
          {product.name} | <Link to={`/vendor/${product.vendorId}`} className={cn(ABOVE_CARD_LINK, "font-bold hover:underline")}>{product.manufacturer}</Link>
        </p>
        <div className="flex-1" />
        {isSample ? (
          <p className="mt-1 lg:mt-1.5 w-full rounded border border-amber-300 bg-amber-50 py-1.5 lg:py-2 text-center text-[9px] lg:text-xs font-bold uppercase tracking-wide text-amber-800">
            Sample listing · not for sale
          </p>
        ) : (
          <button
            onClick={() => callVendor(product.vendorId, product.name)}
            className={cn(ABOVE_CARD_LINK, "mt-1 lg:mt-1.5 w-full flex items-center justify-center gap-1 bg-brand-buyer text-white text-[9px] lg:text-xs font-bold py-1.5 lg:py-2 rounded")}
          >
            <Phone className="w-2.5 lg:w-3 h-2.5 lg:h-3" /> Call Now
          </button>
        )}
      </div>
    </div>
  );
});

// ─────────────────────────────────────────────────────────────
// BRAND PICKS RAIL — one block of the newArrivalsBrandPicks slot
//
// Lifted out of the page body so the slot can appear at more than one depth
// (Mitra, 2026-09-13: ad slots recur, they are not one rail at the top). Each
// instance renders a DISJOINT slice of one shared fetch, so the second rail
// shows different vendors from the first rather than the same ones again.
//
// It owns its own impression logging and drag hook for the same reason
// SponsoredRail does: a caller that forgot either would silently under-report a
// vendor's reach or ship a rail desktop mice cannot move.
// ─────────────────────────────────────────────────────────────
function BrandPicksRail({ ads: served, onOpen }: { ads: ActiveAd[]; onOpen: (a: ActiveAd) => void }) {
  const ads = useVisibleAds(served);
  const { showText } = useDisplayCurrency();
  const callVendor = useCallVendor();
  const drag = useDragScroll<HTMLDivElement>();
  // Counted once each card is on screen (review M-33), not when the rail renders.
  const track = useAdImpressions("newArrivalsBrandPicks");

  // Renders nothing when no vendor has a live campaign in this block, same rule
  // as SponsoredRail: a sponsored rail with no sponsors should be absent, not
  // filled with placeholders.
  if (ads.length === 0) return null;

  return (
    <div>
      <div className="flex items-center justify-between mb-2 lg:mb-4 px-1">
        {/* No arrow: there's no page of every Brand Pick for it to open (review L-14). */}
        <h2 className="text-base lg:text-xl font-bold text-gray-900">Brand Picks</h2>
      </div>
      {/* The lowercase "sponsored" that used to sit here, above the rail in
          text-gray-300, is replaced by the shared SponsoredNote below the
          rail — same wording, position and colour as every other paid
          placement. Two disclosures on one section is not twice as clear. */}
      <div
        ref={drag.ref}
        className={cn("flex gap-3 lg:gap-5 overflow-x-auto pb-1 px-1 scrollbar-hide", drag.className)}
        onMouseDown={drag.onMouseDown}
        onMouseMove={drag.onMouseMove}
        onMouseUp={drag.onMouseUp}
        onMouseLeave={drag.onMouseLeave}
        onClickCapture={drag.onClickCapture}
      >
        {/* Card body and Call Now are siblings, not nested buttons — the
            old markup nested a button inside a Link, which is invalid. */}
        {ads.map((a) => (
          <div key={a.adId} ref={track(a.adId)} className="relative shrink-0 w-32 lg:w-48">
            <AdMenu ad={a} className="absolute right-0 top-0 z-10" />
            <button onClick={() => onOpen(a)} className="w-full text-left">
              <div className="aspect-[3/4] rounded-xl overflow-hidden bg-gray-100 mb-1.5 lg:mb-2.5">
                {a.imageUrl && <ThumbImg src={a.imageUrl} alt={a.productName ?? a.title} className="w-full h-full object-cover" loading="lazy" />}
              </div>
              <p className="text-[10px] lg:text-sm font-semibold text-gray-700 truncate">{a.productName ?? a.title}</p>
              <p className="text-[10px] lg:text-sm font-semibold text-gray-700 truncate">{a.categoryName ?? a.vendorName ?? ""}</p>
              <p className="text-[10px] lg:text-sm font-semibold text-gray-700">{showText(a.price ?? "")}</p>
            </button>
            <button
              onClick={() => { if (a.vendorId) void callVendor(a.vendorId, a.productName ?? a.title); }}
              className="mt-1.5 lg:mt-2.5 w-full flex items-center justify-center gap-1 bg-brand-buyer text-white text-[9px] lg:text-xs font-bold py-1.5 lg:py-2 rounded"
            >
              <Phone className="w-2.5 lg:w-3 h-2.5 lg:h-3" /> Call Now
            </button>
          </div>
        ))}
      </div>
      <SponsoredNote className="px-1" />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// MAIN PAGE
// ─────────────────────────────────────────────────────────────

const NewArrivals = () => {
  const { showText } = useDisplayCurrency();
  const t = useT();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  // No page-level useCallVendor: the only caller left was the Brand Picks rail,
  // which now owns its own (see BrandPicksRail).
  const { profile } = useAuth();
  const firstName = (profile?.full_name?.trim().split(/\s+/)[0]) || "there";

  // ── Brand Picks: storePromotion + brandAd campaigns only ──
  // Its own slot, so it cannot collide with the Sponsored rail above and does
  // not need the old index-splitting workaround. Two blocks: one below the
  // Video Close-Ups where it has always been, one further down the product
  // feed. Disjoint slices of one fetch — the second rail is different vendors,
  // not the first rail again. Empty blocks render nothing.
  const brandPickBlocks = useAdSlotBlocks("newArrivalsBrandPicks");
  // Impressions are logged by BrandPicksRail itself, per block, so a block that
  // never renders (no inventory left) reports no impression for ads nobody saw.

  // Same goal-aware routing as SponsoredRail — see adDestination(). Both
  // surfaces render the same ads, so a click had to mean the same thing in both.
  const openAd = (a: ActiveAd) => {
    void logAdClick(a.adId);
    const dest = adDestination(a);
    if (!dest) return;
    markNavSource("ad");
    if (dest.kind === "profile") {
      void logEngagement({ eventType: "profile_view", vendorId: a.vendorId, adId: a.adId, source: "ad" });
    }
    navigate(dest.path);
  };

  // ── Recommended Premium Brands: real vendors, ranked paid-plan-first ──
  const { data: topVendors = [] } = useTopVendors(4);

  // Mouse click-and-drag scrolling for the horizontal rails below — touch/
  // trackpad already scroll them natively, this is what makes desktop mouse
  // users able to slide them at all.
  const categoriesDrag = useDragScroll<HTMLDivElement>();
  // Each tile shows its category's one picture (lib/categoryPicture.ts), the same as on /categories (2026-10-17).
  const categoryPictures = useCategoryPicture();
  const videoRailDrag = useDragScroll<HTMLDivElement>();
  // The Brand Picks rail keeps its own drag hook — there are now two of them on
  // the page, and one shared hook would bind both rails to a single ref.

  // Vendor-uploaded reels. The sample set is dev-only, so in production an
  // empty catalogue means the section is genuinely omitted (see the rail below).
  const { data: dbVideos } = useVideoCloseUps();
  const videoCatalogue = dbVideos?.length ? dbVideos : devOnlyVideoCloseUps();
  const [viewMode, setViewMode] = useState<"2-col" | "3-col">("2-col");
  const [quickRfqOpen, setQuickRfqOpen] = useState(false);
  const [videoViewerOpen, setVideoViewerOpen] = useState(false);
  const [videoStartIndex, setVideoStartIndex] = useState(0);
  // Snapshot of the ranked reel taken when the viewer opens — see the mount.
  const [openList, setOpenList] = useState<VideoCloseUp[]>([]);
  const [bookmarkedVideoIds, setBookmarkedVideoIds] = useState<Set<string>>(new Set());

  // Categories the buyer is interested in, from two sources that answer
  // different questions and are deliberately both used:
  //   - buyer_profiles.preferred_categories — what they told us at
  //     registration, account-tied and durable. Mapped into the
  //     `categories.name` vocabulary product_videos.category actually stores.
  //     This is the same signal products.ts's useYouMightLike runs on; the
  //     reel was the one surface still ignoring it.
  //   - bookmarkedVideoIds — what caught their eye in the last few minutes.
  // Recomputed only when either actually changes. See rankVideoCloseUps for
  // what this feeds into.
  const { categories: preferredIds } = usePreferences();
  const preferredNames = usePreferredVideoCategoryNames(preferredIds);

  // ── "we recommend": the buyer's own preferences, not the top of the feed ──
  //
  // pref_category_map is the single source of truth for preference → real
  // categories.id (the For You page ranks on the same map), so this section and
  // For You cannot disagree about what a preference means.
  //
  // `displayProducts` is what the organic feed above renders, including its
  // padding fillers; excluding those ids is what stops this being a duplicate
  // of the rows already on screen. Renders nothing when the buyer has no
  // preferences or nothing matches — see the note at the render site.
  const { data: prefMap } = usePrefCategoryMap();
  const prefCategoryIds = useMemo(
    () => new Set(preferredIds.flatMap((p) => (prefMap ?? {})[p] ?? [])),
    [preferredIds, prefMap],
  );
  const interestedCategories = useMemo(() => {
    const cats = new Set<string>(preferredNames);
    for (const video of videoCatalogue) {
      if (bookmarkedVideoIds.has(video.id)) cats.add(video.category);
    }
    return cats;
  }, [bookmarkedVideoIds, videoCatalogue, preferredNames]);

  const rankedVideoCloseUps = useMemo(
    () => rankVideoCloseUps(videoCatalogue, interestedCategories),
    [videoCatalogue, interestedCategories]
  );
  // The rail is a teaser, not the catalogue — a 30-item horizontal scroller
  // eagerly fetching every thumbnail off-screen is pure waste. Indices still
  // line up with the full ranked list the viewer receives, since this is a
  // prefix slice.
  const railVideoCloseUps = useMemo(() => rankedVideoCloseUps.slice(0, VIDEO_RAIL_MAX), [rankedVideoCloseUps]);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  // The carousel and the category tiles are the first screen; they don't wait for anything.
  const below = useAfterFirstPaint(true);

  // "Today's New In": live listings a page at a time from feed_products (2026-10-14), paid
  // tiers first, then newest, as before. It used to download the whole catalogue and show it
  // all; and when the catalogue was empty it showed invented sample products. An empty
  // catalogue now says so (claude.md: no mock data in production).
  const feed = useFeed({ sort: "newest" });
  const products = feed.items;
  const { fetchNextPage } = feed;

  // "Looking for these?": the six live listings with the most recent demand. Not de-duplicated
  // against Today's New In below: on a small catalogue its first page holds every listing, and
  // leaving those out would leave this row empty.
  // The hero's trending slice, shared (review M-31): one request for both.
  const { data: trending = [] } = useFeedSlice({ sort: "trending" }, HOME_TRENDING_COUNT);
  const lookingFor = useMemo(() => trending.slice(0, LOOKING_FOR_COUNT), [trending]);

  // Next page as the buyer nears the end of what's loaded.
  useEffect(() => {
    const target = loadMoreRef.current;
    if (!target) return;
    const observer = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting) fetchNextPage();
    }, { rootMargin: "400px" });
    observer.observe(target);
    return () => observer.disconnect();
  }, [fetchNextPage, products.length, below]);

  // Grid columns per breakpoint, derived from the active toggle. Desktop shows
  // twice the mobile column count (see the grid className below).
  const cols = viewMode === "2-col" ? 2 : 3;
  const desktopCols = cols * 2; // 4 (2-col) or 6 (3-col)

  // The feed as it is. The last row may be short: it used to be topped up with copies of the first listings under
  // made-up ids ("<id>-fill0"), whose links opened "Product not found" and whose Save stored a fake id
  // (2026-11-18 review, H-01).
  const displayProducts = products;

  // One Submit Requirement card after 5 rows (review L-22). A row is `cols` cards on a phone but `desktopCols` on a
  // laptop, so each has its own position (the other's is hidden there).
  const mobileInterval = cols * 5;         // 10 (2-col) or 15 (3-col)
  const desktopInterval = desktopCols * 5; // 20 (2-col) or 30 (3-col)

  // ── Sponsored blocks interleaved down the feed ──
  //
  // Block 0 of each slot renders in its original position near the top of the
  // page; these are the recurrences. They are listed in the order they appear,
  // one per interval, so the feed alternates between the two slots instead of
  // stacking three identical rails. Every entry is a distinct (slot, block)
  // pair, and blocks within a slot are disjoint, so no campaign renders twice
  // on this page.
  const adInterval = desktopCols * 2;      // 8 (2-col) or 12 (3-col)
  const FEED_ADS: { slot: AdSlotId; block: number }[] = [
    { slot: "newArrivalsSponsored", block: 1 },
    { slot: "newArrivalsBrandPicks", block: 1 },
    { slot: "newArrivalsSponsored", block: 2 },
  ];

  // Products matching the buyer's stored preferences that the feed above has
  // NOT already rendered. Capped at one row of four. The row sits under the feed,
  // so it is asked for once the feed has run out, leaving out what's on screen.
  // (When the whole catalogue was one list it never had anything to show.)
  const { data: recommendedRows = [] } = useFeedSlice(
    { sort: "newest", categoryIds: [...prefCategoryIds], excludeIds: products.slice(0, 200).map((p) => p.id) },
    4,
    { enabled: prefCategoryIds.size > 0 && !feed.isPending && !feed.hasNextPage },
  );
  const recommended = recommendedRows;

  const feedNodes: JSX.Element[] = [];
  displayProducts.forEach((product, i) => {
    feedNodes.push(<ProductCard key={product.id} product={product} priority={i < PRIORITY_CARDS} />);
    const n = i + 1;
    if (n >= displayProducts.length) return; // never trail the last loaded product
    // Once per device, not every 5 rows (review L-22: "Looking for products?" twice on the first screens): after the
    // first 5 rows on a phone, the first 5 rows on a laptop.
    if (n === desktopInterval) {
      feedNodes.push(
        <div key={`req-${i}`} className="col-span-full hidden lg:block lg:max-w-4xl lg:mx-auto lg:my-4">
          <SubmitRequirementCard onQuickRfq={() => setQuickRfqOpen(true)} />
        </div>
      );
    }
    if (n === mobileInterval) {
      feedNodes.push(
        <div key={`req-m-${i}`} className="col-span-full lg:hidden my-2">
          <SubmitRequirementCard onQuickRfq={() => setQuickRfqOpen(true)} />
        </div>
      );
    }
    if (n % adInterval === 0) {
      const entry = FEED_ADS[n / adInterval - 1];
      if (entry) {
        feedNodes.push(
          <div key={`ad-${entry.slot}-${entry.block}`} className="col-span-full my-1">
            {entry.slot === "newArrivalsBrandPicks"
              ? <BrandPicksRail ads={brandPickBlocks[entry.block] ?? []} onOpen={openAd} />
              : <SponsoredRail slot={entry.slot} block={entry.block} />}
          </div>
        );
      }
    }
  });

  return (
    <BuyerShell>
      <HomeTabs />

      <div className="max-w-2xl lg:max-w-6xl mx-auto px-4 lg:px-6 space-y-5 lg:space-y-10 pb-4">

        {/* ── Everyday Fashion Hero — center-emphasis auto-advancing carousel ── */}
        <EverydayFashionHero />

        {/* ── What's on your mind — categories slider (2 rows, scrolls horizontally) ── */}
        <div>
          <div className="flex items-center justify-between mb-2 lg:mb-3 px-1">
            <h2 className="text-sm lg:text-lg font-bold text-gray-900 tracking-tight text-center w-full">WHAT'S ON YOUR MIND</h2>
          </div>
          <div
            ref={categoriesDrag.ref}
            className={cn("overflow-x-auto overscroll-x-contain scrollbar-hide snap-x snap-mandatory pb-1 -mx-1 px-1", categoriesDrag.className)}
            style={{ WebkitOverflowScrolling: "touch" }}
            onMouseDown={categoriesDrag.onMouseDown}
            onMouseMove={categoriesDrag.onMouseMove}
            onMouseUp={categoriesDrag.onMouseUp}
            onMouseLeave={categoriesDrag.onMouseLeave}
            onClickCapture={categoriesDrag.onClickCapture}
          >
            {/* lg:w-max + lg:mx-auto centers the strip when it fits the row (typical
                desktop widths); if a future viewport/category count makes it wider
                than the container, auto margins collapse to 0 and the parent's
                native overflow-x-auto scrolling takes over unchanged — this avoids
                the flex `justify-center` + overflow scrolling bug. Mobile (no lg:
                override) keeps its original percentage-based edge-to-edge layout. */}
            <div className="grid grid-flow-col grid-rows-2 auto-cols-[22%] lg:auto-cols-[128px] gap-3 lg:gap-5 lg:w-max lg:mx-auto">
              {NEW_ARRIVALS_TILES.map(cat => (
                <Link
                  key={cat.key}
                  to={`/search/results?category=${encodeURIComponent(cat.name)}`}
                  className="text-center group snap-start"
                >
                  <div className="aspect-square rounded-xl overflow-hidden bg-gray-100 border border-gray-100 mb-1.5 lg:mb-2 group-hover:border-gray-200 group-hover:shadow-sm transition-all">
                    {/* Until a first visit knows which picture is set, a blank tile, not the default and then a swap. */}
                    {categoryPictures.ready ? (
                      <img
                        src={categoryPictures.pictureFor(cat.tile[0], cat.tile[1])}
                        alt={cat.name}
                        data-slot={categoryTileSlot(cat.tile[0], cat.tile[1])}
                        className="w-full h-full object-cover"
                        draggable={false}
                        loading="lazy"
                      />
                    ) : (
                      <div className="w-full h-full bg-gray-100 animate-pulse" aria-hidden="true" />
                    )}
                  </div>
                  <span className="block text-[11px] lg:text-xs text-gray-700 font-medium leading-tight">{cat.name}</span>
                </Link>
              ))}
            </div>
          </div>
          {/* Not on a laptop: all twelve fit there, and there is nothing to slide (buyer check, 2026-12-22). */}
          <div className="mt-3 flex items-center justify-center gap-2 text-[10px] font-bold tracking-widest text-gray-400 lg:hidden">
            <span>&lt;</span>
            <span>SLIDE TO SEE</span>
            <span>&gt;</span>
          </div>
        </div>

        {/* Below the first screen: drawn right after it (phone speed, 2026-12-01). */}
        {below && <>
        {/* ── Sponsored (vendor ad campaigns) ──
            Explicit max so Brand Picks below knows exactly how many rows to
            skip; the component itself is unchanged. */}
        <SponsoredRail slot="newArrivalsSponsored" />

        {/* ── Spotlight (subscriptions P10): VIP sellers, rotating. Absent when off or empty. */}
        <SpotlightRail />

        {/* ── Video Close-Ups — Reels style ──
            Omitted entirely when no supplier has posted one, rather than
            rendering a heading above an empty scroller. */}
        <div>
          {railVideoCloseUps.length > 0 && (
          <>
          <h2 className="text-base lg:text-xl font-bold text-gray-900 mb-2 lg:mb-4 px-1">Video Close-Ups</h2>
          <div
            ref={videoRailDrag.ref}
            className={cn("flex gap-3 lg:gap-5 overflow-x-auto pb-1 scrollbar-hide px-1", videoRailDrag.className)}
            onMouseDown={videoRailDrag.onMouseDown}
            onMouseMove={videoRailDrag.onMouseMove}
            onMouseUp={videoRailDrag.onMouseUp}
            onMouseLeave={videoRailDrag.onMouseLeave}
            onClickCapture={videoRailDrag.onClickCapture}
          >
            {railVideoCloseUps.map((v, i) => (
              <button
                key={v.id}
                onClick={() => { setOpenList(rankedVideoCloseUps); setVideoStartIndex(i); setVideoViewerOpen(true); }}
                className="relative shrink-0 w-36 lg:w-56 aspect-[3/4] rounded-md overflow-hidden bg-gray-100"
              >
                <img
                  src={v.thumbnail}
                  alt={v.brandLine}
                  loading="lazy"
                  decoding="async"
                  width={300}
                  height={400}
                  className="w-full h-full object-cover"
                />
                {/* Bottom gradient only — keeps the image clear, just ensures the text below stays legible */}
                <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/55 via-black/10 to-transparent pointer-events-none" />
                {/* Small play indicator, corner-placed instead of a large centered overlay */}
                <div className="absolute top-2 lg:top-3 right-2 lg:right-3 w-6 lg:w-8 h-6 lg:h-8 bg-white/85 rounded-full flex items-center justify-center backdrop-blur-sm">
                  <Play className="w-2.5 lg:w-3.5 h-2.5 lg:h-3.5 text-gray-900 fill-gray-900" />
                </div>
                <div className="absolute bottom-2 lg:bottom-3 left-2 lg:left-3 right-2 lg:right-3">
                  <p className="text-[10px] lg:text-xs font-bold text-white truncate drop-shadow">{v.category}</p>
                  <p className="text-[10px] lg:text-xs text-white/90 drop-shadow">{showText(v.price)}</p>
                </div>
              </button>
            ))}
            {/* The row ends in the full page, so one or two videos don't sit alone in an empty row (review L-20). */}
            <Link
              to="/video-closeups"
              className="shrink-0 w-36 lg:w-56 aspect-[3/4] rounded-md border border-dashed border-gray-300 bg-gray-50 flex flex-col items-center justify-center gap-2 text-center px-3 hover:bg-gray-100"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white shadow-sm">
                <Play className="h-4 w-4 text-gray-900 fill-gray-900" />
              </span>
              <span className="text-xs lg:text-sm font-bold text-gray-800">Watch all Video Close-Ups</span>
            </Link>
          </div>
          </>
          )}

          {/* Looking for these? Real live listings; absent when there are none to show. */}
          {lookingFor.length > 0 && (
            <>
              <h3 className="text-sm lg:text-lg font-bold text-gray-900 mt-4 lg:mt-6 mb-2 lg:mb-4 px-1">Looking for these?</h3>
              <div className="grid grid-cols-3 lg:grid-cols-6 gap-2 lg:gap-4">
                {lookingFor.map((item, i) => (
                  <LookingForCard key={item.id} product={item} className={i >= 3 ? "hidden lg:flex" : undefined} />
                ))}
              </div>
            </>
          )}
        </div>

        {/* ── Brand Picks — real paid ad campaigns (block 0) ──
            Block 1 of the same slot recurs further down the product feed; see
            FEED_ADS. Disjoint slices, so the two rails never share a vendor. */}
        <BrandPicksRail ads={brandPickBlocks[0] ?? []} onOpen={openAd} />

        {/* ── Today's New In + first 2 rows + Submit Requirement Box + more rows ── */}
        <div>
          <div className="flex items-center justify-between mb-2 lg:mb-4 px-1">
            <div>
              <h2 className="text-base lg:text-xl font-bold text-gray-900">Today's New In</h2>
            </div>
            <div className="flex items-center gap-1 border border-gray-200 rounded-lg p-0.5">
              <button
                onClick={() => setViewMode("2-col")}
                aria-label="Two products per row"
                aria-pressed={viewMode === "2-col"}
                className={cn("p-1.5 lg:p-2 rounded-md transition-colors", viewMode === "2-col" ? "bg-brand-buyer text-white" : "text-gray-400")}
              >
                <Grid2X2 className="w-3.5 lg:w-4 h-3.5 lg:h-4" />
              </button>
              <button
                onClick={() => setViewMode("3-col")}
                aria-label="Three products per row"
                aria-pressed={viewMode === "3-col"}
                className={cn("p-1.5 lg:p-2 rounded-md transition-colors", viewMode === "3-col" ? "bg-brand-buyer text-white" : "text-gray-400")}
              >
                <Grid3X3 className="w-3.5 lg:w-4 h-3.5 lg:h-4" />
              </button>
            </div>
          </div>

          {/* One continuous grid so a mobile-only (`lg:hidden`) Submit Requirement
              card can collapse out of the desktop grid without leaving a gap. */}
          <div className={cn(
            "grid gap-3 lg:gap-5",
            viewMode === "2-col" ? "grid-cols-2 lg:grid-cols-4" : "grid-cols-3 lg:grid-cols-6"
          )}>
            {feedNodes}
          </div>

          <div ref={loadMoreRef} className="py-6 text-center text-xs lg:text-sm text-gray-400">
            {feed.isPending ? "Loading products..."
              : feed.isError ? <button onClick={() => void feed.refetch()} className="font-semibold text-brand-buyer">Couldn't load products. Try again</button>
              : products.length === 0 ? "No products yet. Suppliers' new listings appear here."
              : feed.isFetchingNextPage ? "Loading more products..."
              : feed.hasNextPage ? "Scroll for more"
              : feed.capped ? <>That's the newest {products.length}. <Link to="/categories" className="font-semibold text-brand-buyer">Browse by category</Link> for more.</>
              : "You've seen everything new"}
          </div>
        </div>

        {/* ── Personalized recommendations ──
            HISTORY, because this section has been wrong twice.
            1. It carried an "AD" chip while rendering unpaid catalogue rows —
               a false paid-placement disclosure, removed 2026-09-13.
            2. It then rendered `products.slice(0, 4)`: the first four rows of
               the same catalogue array "Today's New In" renders directly above,
               so the "we recommend" heading was a personalisation claim with no
               personalisation behind it, and the cards were literal duplicates.

            Now it is what it says. `recommended` (below) filters the live
            catalogue to the buyer's OWN stored preferences, resolved through
            pref_category_map — the same single source of truth the For You page
            ranks on, so the two cannot disagree about what a preference means —
            and excludes anything the feed above has already shown.

            If the buyer has set no preferences, or nothing matches, the section
            does not render at all. An empty personalised rail is the honest
            answer; padding it back out with the top of the catalogue is what
            made it a duplicate in the first place. */}
        {recommended.length > 0 && (
        <div>
          <p className="text-sm lg:text-base mb-2 lg:mb-4 px-1">
            <Link to="/profile" className="text-brand-buyer font-semibold hover:underline">{firstName}</Link>
            <span className="text-gray-900 font-bold">, we recommend</span>
            <span className="ml-2 text-[10px] lg:text-xs font-medium text-gray-500">based on your interests</span>
          </p>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 lg:gap-5">
            {recommended.map(p => <ProductCard key={"rec-" + p.id} product={p} />)}
          </div>
        </div>
        )}

        {/* ── Recommended Premium Brands — real vendors ──
            Ranked paid-plan-first, then rating (see useTopVendors). There is
            no vendor-level ad placement to sell yet, so the old "AD" label is
            dropped: this is a merit ranking, not paid inventory. Labelling it
            AD would misrepresent it. */}
        {topVendors.length > 0 && (
        <div>
          <h2 className="text-base lg:text-xl font-bold text-gray-900 mb-1 lg:mb-2 px-1">Recommended Premium Brands</h2>
          <p className="text-[10px] lg:text-xs text-gray-400 px-1 mb-2 lg:mb-4">Sellers on paid plans first, then by their reviews</p>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 lg:gap-5">
            {topVendors.map((v) => (
              <Link key={v.id} to={`/vendor/${v.id}`} className="relative rounded-xl overflow-hidden aspect-square bg-gray-100">
                {v.imageUrl && <ThumbImg src={v.imageUrl} alt={v.brandName} className="w-full h-full object-cover" loading="lazy" />}
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                {v.verified && (
                  <span className="absolute top-2 left-2 inline-flex items-center gap-0.5 rounded-full bg-white/90 px-1.5 py-0.5 text-[9px] lg:text-[10px] font-bold text-brand-success">
                    <BadgeCheck className="w-2.5 lg:w-3 h-2.5 lg:h-3" /> Verified
                  </span>
                )}
                <div className="absolute bottom-2 lg:bottom-4 left-2 lg:left-4 right-2">
                  <p className="text-xs lg:text-base font-bold text-white truncate">{v.brandName}</p>
                  {v.city && <p className="text-[10px] lg:text-xs text-white/80 truncate">{v.city}</p>}
                  {/* A star only for a vendor with real reviews: rating_avg is 0
                      until one exists, and "★ 0.0" reads as a bad rating rather
                      than none. Master Prompt 8, Phase 2. */}
                  <p className="inline-flex items-center gap-0.5 text-xs lg:text-base font-bold text-white">
                    {v.reviewsCount > 0 && (
                      <>
                        <Star className="w-2.5 lg:w-3.5 h-2.5 lg:h-3.5 text-yellow-400 fill-yellow-400" />
                        {v.ratingAvg.toFixed(1)}
                        <span className="font-normal text-[10px] lg:text-xs text-white/70">&nbsp;·&nbsp;</span>
                      </>
                    )}
                    <span className="font-normal text-[10px] lg:text-xs text-white/70">{v.liveProducts === 1 ? "1 product" : `${v.liveProducts} products`}</span>
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </div>
        )}
        </>}

      </div>

      <QuickRfqModal isOpen={quickRfqOpen} onClose={() => setQuickRfqOpen(false)} />
      {/* `openList` is the ranked list frozen at the moment the reel opened.
          Bookmarking inside the viewer feeds interestedCategories, which
          re-ranks and returns a differently-ordered array — passing that
          straight through reshuffled the reel under the user's finger. */}
      <VideoCloseUpsViewer
        videos={openList}
        initialIndex={videoStartIndex}
        isOpen={videoViewerOpen}
        onClose={() => setVideoViewerOpen(false)}
        onBookmarkChange={setBookmarkedVideoIds}
      />
    </BuyerShell>
  );
};

export default NewArrivals;