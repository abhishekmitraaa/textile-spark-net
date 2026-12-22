import { useDisplayCurrency } from "@/contexts/DisplayCurrencyContext";
import { useCategoryPicture } from "@/hooks/useCategoryPicture";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { CardSpecs } from "@/components/buyer/CardSpecs";
import { RatingChip } from "@/components/buyer/RatingChip";
import { Link } from "react-router-dom";
import { HomeTabs } from "@/components/buyer/HomeTabs";
import { useT } from "@/lib/i18n";
import BuyerTopBar from "@/components/buyer/BuyerTopBar";
import ToTopButton from "@/components/buyer/ToTopButton";
import { MobileBottomNav } from "@/components/layout/MobileBottomNav";
import { BuyerFooter } from "@/components/buyer/BuyerFooter";
import {
  Bookmark,
  BookmarkCheck,
  ChevronDown,
  ChevronRight,
  MapPin,
  Phone,
  RefreshCw,
  Search as SearchIcon,
  Star,
  TrendingUp,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { openSaveModal, useSaved } from "@/lib/savedStore";
import { type ProductCardData } from "@/lib/queries/products";
import { useFeed } from "@/lib/queries/feed";
import { useResolvedCategoryId } from "@/lib/queries/ads";
import { AD_SLOTS } from "@/lib/adSlots";
import SponsoredRail from "@/components/buyer/SponsoredRail";
import { useCallVendor } from "@/lib/queries/calls";
import CardLinkOverlay, { ABOVE_CARD_LINK } from "@/components/buyer/CardLinkOverlay";
import InternationalSupplierTag from "@/components/buyer/InternationalSupplierTag";
import { useDragScroll } from "@/hooks/useDragScroll";
import { QuickRfqModal } from "@/components/buyer/LazyModals";
import SubmitRequirementCard from "@/components/buyer/SubmitRequirementCard";
import { CardPhotos } from "@/components/buyer/CardPhotos";

// Adapt a live product row to the compact card shape used on this page
// (moq gets the "MOQ:" prefix the card renders inline).
function toCompact(p: ProductCardData): CompactProduct {
  return { ...p, moq: `MOQ: ${p.moq}` };
}

// ─────────────────────────────────────────────────────────────
// HELPERS / TYPES
// ─────────────────────────────────────────────────────────────

// A picture is a /categories tile, [top id, tile label], drawn through useCategoryPicture: the category's one
// picture, as set in Cosora-Admin (2026-10-17). These were hotlinked picsum.photos stock images.
type Pic = readonly [string, string];

interface CompactProduct {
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
}

// makeProduct() and brandProducts() lived here. They generated cards named
// literally "Product name" with alternating "5.6k"/"1.6k" figures and a fixed
// "800+ sold", and fed three sections of this page. Deleted — see below.

// ─────────────────────────────────────────────────────────────
// DATA
//
// EDITORIAL, NOT DATA. The categories, looks and suggested searches below are
// chosen by hand. No trends job exists in this codebase (there is no Google
// Trends integration, no search-volume log), so nothing on this page may
// claim to be live, trending or measured — it is labelled "curated". Building
// a real trends pipeline is logged in documentation/ToDo.md as a future
// feature. Product cards on this page come ONLY from the real catalogue.
// ─────────────────────────────────────────────────────────────

interface TrendCategory {
  id: string;
  label: string;
  hashtag: string;
  thumb: Pic;
  /** The categories row the sponsored rail targets: a top-level name (scripts/trends-chips-check.mjs). */
  category: string;
  featured: { image: Pic; sub: string };
  /** The two extra pictures beside the featured one on a wide screen. */
  more: readonly [Pic, Pic];
}

// EDITORIAL (no trends job exists — see ToDo.md): trending categories — keywords fetched from Google Trends.
const CATEGORIES: TrendCategory[] = [
  {
    id: "denim",
    category: "Jeans",
    label: "Denim",
    hashtag: "Denim",
    // Pictures that are denim: the jeans tiles show trousers (buyer check, 2026-12-22).
    thumb: ["trims-home", "Rivets & Studs"],
    featured: { image: ["services", "Upcycled & Reworked"], sub: "Jeans" },
    more: [["womenswear", "Jackets & Shrugs"], ["services", "Vintage & Retro"]],
  },
  {
    id: "long-dress",
    category: "Dress",
    label: "Long Dress",
    hashtag: "LongDress",
    thumb: ["womenswear", "Dresses"],
    featured: { image: ["womenswear", "Dresses"], sub: "Maxi Dress" },
    more: [["womenswear", "Ethnic Wear"], ["womenswear", "Jumpsuits & Playsuits"]],
  },
  {
    id: "short-tee",
    category: "T-shirts/Tops",
    label: "Short-sleeved T-shirt",
    hashtag: "Tshirt",
    thumb: ["womenswear", "T-Shirts"],
    featured: { image: ["womenswear", "T-Shirts"], sub: "T-shirts/Tops" },
    more: [["menswear", "T-Shirts"], ["womenswear", "Tops / Blouses / Shirts"]],
  },
  {
    id: "pleats",
    category: "Dress",
    label: "Pleats",
    hashtag: "pleats",
    thumb: ["womenswear", "Skirts"],
    featured: { image: ["womenswear", "Skirts"], sub: "Pleated Dress" },
    more: [["womenswear", "Dresses"], ["womenswear", "Formal Suits"]],
  },
  {
    id: "cargo",
    category: "Trousers",
    label: "Cargo",
    hashtag: "Cargo",
    thumb: ["womenswear", "Bottomwear"],
    featured: { image: ["womenswear", "Bottomwear"], sub: "Cargo Pants" },
    more: [["menswear", "Bottomwear"], ["menswear", "Sportswear — Lower Body"]],
  },
  {
    id: "knitwear",
    category: "Winter Wear",
    label: "Knitwear",
    hashtag: "Knitwear",
    thumb: ["womenswear", "Winterwear"],
    featured: { image: ["womenswear", "Winterwear"], sub: "Knit Sets" },
    more: [["menswear", "Winterwear"], ["womenswear", "Jackets & Shrugs"]],
  },
];

interface StyledTrend {
  id: string;
  image: Pic;
  title: string;
  /** What a tap searches for: broad enough to find listings, apart from the descriptive title. */
  search: string;
  tags: string[];
}

// EDITORIAL (no trends job exists — see ToDo.md): "Hot Trends, Styled for You" — refreshed via "View More Styles".
// Each title and tag says what its picture shows (review L-24: "Wide-Leg Denim" showed mustard trousers, and a plain
// white tee was tagged "#Screen printing #Gray"). A tap searches `search`, not the title.
const STYLED_TRENDS: StyledTrend[] = [
  {
    id: "st1",
    image: ["menswear", "T-Shirts"],
    title: "Plain Crew-Neck Tee",
    search: "T-shirts/Tops",
    tags: ["#White", "#Basics"],
  },
  {
    id: "st2",
    image: ["womenswear", "Dresses"],
    title: "Floral Sundress",
    search: "Floral dress",
    tags: ["#Summer", "#Floral print"],
  },
  {
    id: "st3",
    image: ["womenswear", "Bottomwear"],
    title: "Wide-Leg Trousers",
    search: "Trousers",
    tags: ["#High-waist", "#Mustard"],
  },
];

// EDITORIAL (no trends job exists — see ToDo.md): "Hot Keywords" — trend deltas fetched from Google Trends.
const APPAREL_GROUPS = ["Women's Apparel/Simple", "Men's Apparel/Casual", "Kids/Everyday", "Accessories"];

interface HotKeyword {
  label: string;
  thumb: Pic;
}

const HOT_KEYWORDS: Record<string, HotKeyword[]> = {
  "Women's Apparel/Simple": [
    { label: "rugby tee", thumb: ["womenswear", "T-Shirts"] },
    { label: "V-neck T-shirt", thumb: ["womenswear", "Tops / Blouses / Shirts"] },
    { label: "pinafore", thumb: ["womenswear", "Dresses"] },
    { label: "boat neck", thumb: ["womenswear", "Tops / Blouses / Shirts"] },
  ],
  "Men's Apparel/Casual": [
    { label: "camp collar", thumb: ["menswear", "Shirts"] },
    { label: "linen shirt", thumb: ["menswear", "Shirts"] },
    { label: "oversized tee", thumb: ["menswear", "T-Shirts"] },
  ],
  "Kids/Everyday": [
    { label: "co-ord set", thumb: ["kidswear", "Co-ords / Sets"] },
    { label: "dungarees", thumb: ["kidswear", "Bottomwear"] },
  ],
  "Accessories": [
    { label: "bucket hat", thumb: ["accessories", "Caps & Hats"] },
    { label: "canvas tote", thumb: ["accessories", "Bags"] },
  ],
};

// ─────────────────────────────────────────────────────────────
// COMPACT PRODUCT CARD — matches the listing card used across buyer pages
// ─────────────────────────────────────────────────────────────

const ProductCard = memo(function ProductCard({ product }: { product: CompactProduct }) {
  const { showText } = useDisplayCurrency();
  const callVendor = useCallVendor();
  const savedState = useSaved();
  const saved = Boolean(savedState.products[product.id]);
  const [hovered, setHovered] = useState(false);

  return (
    <div
      className="h-full flex flex-col rounded-xl border border-gray-200 overflow-hidden bg-white"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div className="relative aspect-[4/5] bg-gray-100">
        {/* The Save button sits beside the photo's link, not inside it (review L-12). */}
        <Link to={`/product/${product.id}`} className="absolute inset-0 block">
          <CardPhotos primary={product.image} secondary={product.secondaryImage} alt={product.name} hovered={hovered} />
          <div className="absolute bottom-1.5 right-1.5 lg:bottom-2 lg:right-2 text-[8px] lg:text-[10px] font-semibold text-white/70 bg-black/30 px-1.5 lg:px-2 py-0.5 rounded">COSORA</div>
  
          <RatingChip rating={product.rating} className="absolute bottom-2 lg:bottom-3 left-2 lg:left-3" />
        </Link>
          <button
            onClick={(e) => { e.preventDefault(); openSaveModal(product); }}
            className="absolute top-2 lg:top-3 right-2 lg:right-3 w-7 lg:w-9 h-7 lg:h-9 bg-white/90 rounded-full flex items-center justify-center shadow-sm"
            aria-label={saved ? "Edit saved folders" : "Save product"}
          >
            {saved ? <BookmarkCheck className="w-3.5 lg:w-4 h-3.5 lg:h-4 text-brand-buyer fill-brand-buyer/15" /> : <Bookmark className="w-3.5 lg:w-4 h-3.5 lg:h-4 text-gray-500" />}
          </button>
      </div>

      <div className="relative flex flex-1 flex-col p-2 lg:p-3.5">
        <CardLinkOverlay to={`/product/${product.id}`} />
        <p className="text-xs lg:text-sm font-bold text-brand-buyer leading-snug">
          {showText(product.price)} | {product.moq}{product.views && <> | {product.views}</>}
        </p>
        <p className="text-[10px] lg:text-xs text-gray-600 mt-1 lg:mt-1.5 truncate">
          {product.name} | <Link to={`/vendor/${product.vendorId}`} className={cn(ABOVE_CARD_LINK, "font-bold hover:underline")}>{product.manufacturer}</Link>
        </p>
        <div className="flex items-center gap-0.5 mt-1 lg:mt-1.5">
          <MapPin className="w-2.5 lg:w-3 h-2.5 lg:h-3 text-gray-500 shrink-0" />
          <span className="text-[10px] lg:text-xs font-bold text-gray-700">{product.location}</span>
        </div>
        <InternationalSupplierTag countryCode={product.vendorCountryCode} className="mt-1 self-start text-[9px] lg:text-[10px]" />
        <CardSpecs fabric={product.fabric} gsm={product.gsm} fit={product.fitType} className="mt-1 lg:mt-1.5" lineClassName="text-[10px] lg:text-xs" />

        {/* Spacer: every Call Now sits at the card's bottom edge (review L-19). */}
        <div className="flex-1" />
        <button
          onClick={() => callVendor(product.vendorId, product.name)}
          className="relative z-10 mt-2 lg:mt-3 w-full flex items-center justify-center gap-1.5 bg-brand-buyer hover:bg-brand-buyer/90 text-white text-xs lg:text-sm font-bold py-2 lg:py-2.5 rounded-lg transition-colors"
        >
          <Phone className="w-3 lg:w-3.5 h-3 lg:h-3.5" /> Call Now
        </button>
      </div>
    </div>
  );
});

// ─────────────────────────────────────────────────────────────
// MAIN PAGE
// ─────────────────────────────────────────────────────────────

const Trends = () => {
  const { pictureFor } = useCategoryPicture();
  const pic = (p: Pic) => pictureFor(p[0], p[1]);
  const t = useT();

  const [categoryId, setCategoryId] = useState(CATEGORIES[0].id);
  const [categoryChosen, setCategoryChosen] = useState(false);
  const [styledIndex, setStyledIndex] = useState(0);
  const [styledSpin, setStyledSpin] = useState(false);
  const [apparelGroup, setApparelGroup] = useState(APPAREL_GROUPS[0]);
  const [groupOpen, setGroupOpen] = useState(false);
  const [quickRfqOpen, setQuickRfqOpen] = useState(false);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const categoryChipsDrag = useDragScroll<HTMLDivElement>();

  // Real listings, trending order (paid tiers, then sold + enquiries), a page at a time from
  // feed_products (2026-10-14; it was the whole catalogue, sorted in the browser). The trend
  // chrome (categories / keywords / styled heroes) stays curated.
  const feed = useFeed({ sort: "trending" });
  const { isPending: livePending, isError: liveError, refetch: refetchLive, fetchNextPage } = feed;
  const hasLive = feed.items.length > 0;

  const category = useMemo(() => CATEGORIES.find((c) => c.id === categoryId) ?? CATEGORIES[0], [categoryId]);

  // Phase 3.3 — category context for the sponsored rail below.
  //
  // The chips are EDITORIAL ("Denim", "Long Dress"): `category.id` is a slug,
  // not a categories.id, so it cannot be handed to active_ads(filter_category
  // uuid). Each chip names its categories row (`category.category`, a top-level
  // name; `featured.sub` is only the card's caption). scripts/trends-chips-check.mjs
  // holds every chip to a row. Only a chip the buyer tapped is what the page is
  // about: the first one is open by default, and says nothing about them, so
  // until they choose, the ads go by the buyer (2026-12-18).
  const { data: trendCategoryId = null, isLoading: resolvingChip } = useResolvedCategoryId([categoryChosen ? category.category : null]);
  const keywords = HOT_KEYWORDS[apparelGroup] ?? [];

  const selectCategory = (id: string) => {
    const next = CATEGORIES.find((c) => c.id === id);
    if (!next) return;
    setCategoryId(id);
    setCategoryChosen(true);
  };

  const selectGroup = (group: string) => {
    setApparelGroup(group);
    setGroupOpen(false);
  };

  const refreshStyles = () => {
    setStyledSpin(true);
    setStyledIndex((i) => (i + 1) % STYLED_TRENDS.length);
    window.setTimeout(() => setStyledSpin(false), 500);
  };

  // Bottom feed: real listings, trending order, as many pages as the buyer has scrolled. An
  // empty catalogue is EMPTY — this used to generate cards whenever there was nothing real to
  // show, including during every initial load.
  const feedProducts = useMemo(() => feed.items.map(toCompact), [feed.items]);

  // Interleave a Submit Requirement card every 5 rows, different per breakpoint:
  // every 10 products on mobile (2-col) and every 20 on desktop (4-col). Cards at
  // a multiple of 20 show on both; the in-between multiples of 10 are mobile-only
  // (`lg:hidden`, collapsing out of the desktop grid). Must live in ONE grid.
  // Sponsored blocks recur down the same feed. Block 0 is the rail above the
  // curated looks; blocks 1 and 2 land here, at 8 and 16 products — a multiple
  // of both the mobile (2) and desktop (4) column counts, so a rail never
  // splits a row. Each block is a disjoint slice of one fetch, and the same
  // category context as block 0, so a recurrence is more trending campaigns for
  // this chip and never the same campaign twice.
  const AD_EVERY = 8;
  const feedNodes: JSX.Element[] = [];
  feedProducts.forEach((product, i) => {
    feedNodes.push(<ProductCard key={product.id} product={product} />);
    const n = i + 1;
    if (n >= feedProducts.length) return;
    if (n % 20 === 0) {
      feedNodes.push(
        <div key={`req-${i}`} className="col-span-full lg:max-w-4xl lg:mx-auto my-2 lg:my-4">
          <SubmitRequirementCard onQuickRfq={() => setQuickRfqOpen(true)} />
        </div>
      );
    } else if (n % 10 === 0) {
      feedNodes.push(
        <div key={`req-m-${i}`} className="col-span-full lg:hidden my-2">
          <SubmitRequirementCard onQuickRfq={() => setQuickRfqOpen(true)} />
        </div>
      );
    }
    if (n % AD_EVERY === 0) {
      const block = n / AD_EVERY; // block 0 is the rail higher up the page
      if (block < AD_SLOTS.trendsSponsored.repeat.blocks) {
        feedNodes.push(
          <div key={`ad-${block}`} className="col-span-full my-1">
            <SponsoredRail
              slot="trendsSponsored"
              block={block}
              category={trendCategoryId}
              ready={!resolvingChip}
            />
          </div>
        );
      }
    }
  });

  // Infinite scroll: the next page as the sentinel comes near. The observer is re-created per
  // page, so a sentinel still in view after a page lands asks for the next one, and it stops
  // once the feed has run out.
  const allShown = !feed.hasNextPage;
  useEffect(() => {
    const target = loadMoreRef.current;
    if (!target || allShown) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) fetchNextPage();
      },
      { rootMargin: "400px" }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [fetchNextPage, feedProducts.length, allShown]);

  return (
    <div className="min-h-screen bg-white">
      <BuyerTopBar />

      <HomeTabs />

      <main className="max-w-2xl lg:max-w-6xl mx-auto px-4 lg:px-6 pb-24 space-y-6 lg:space-y-10">

        {/* ── NEW TREND INSIGHTS ── */}
        <div className="text-center pt-1 lg:pt-2">
          {/* Was "NEW TREND INSIGHTS — Discover Trending Arrivals for You". There is
              no trends pipeline behind this page, so it does not claim one. */}
          <h1 className="text-base lg:text-4xl font-extrabold tracking-tight text-gray-900">CURATED TREND PICKS</h1>
          <p className="text-xs lg:text-lg text-gray-500 mt-0.5 lg:mt-2">Editor-picked looks. Tap one to browse real listings on Cosora.</p>
        </div>

        {/* ── Curated category chips (editorial; no trends data source exists) ──
             Outer div is the actual scroll viewport; inner row gets lg:w-max lg:mx-auto so
             it centers on desktop when it fits (same pattern as the New Arrivals categories
             slider) instead of hugging the left edge. Chips are also sized up for desktop. */}
        <div
          ref={categoryChipsDrag.ref}
          className={cn("overflow-x-auto scrollbar-hide -mx-1 px-1 pb-1", categoryChipsDrag.className)}
          onMouseDown={categoryChipsDrag.onMouseDown}
          onMouseMove={categoryChipsDrag.onMouseMove}
          onMouseUp={categoryChipsDrag.onMouseUp}
          onMouseLeave={categoryChipsDrag.onMouseLeave}
          onClickCapture={categoryChipsDrag.onClickCapture}
        >
          <div className="flex gap-2.5 lg:gap-3.5 lg:w-max lg:mx-auto">
            {CATEGORIES.map((cat) => {
              const active = cat.id === categoryId;
              return (
                <button
                  key={cat.id}
                  onClick={() => selectCategory(cat.id)}
                  className={cn(
                    "flex items-center gap-2 lg:gap-2.5 shrink-0 rounded-full pl-1 pr-3.5 py-1 lg:pl-1.5 lg:pr-5 lg:py-1.5 border transition-colors",
                    active ? "bg-gray-900 border-gray-900 text-white" : "bg-white border-gray-200 text-gray-700 hover:border-gray-300"
                  )}
                >
                  <img src={pic(cat.thumb)} alt="" className="w-6 h-6 lg:w-8 lg:h-8 rounded-full object-cover" />
                  <span className="text-xs lg:text-sm font-semibold whitespace-nowrap">{cat.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* ── Featured category image → search results for this category ──
             On a tablet and a desktop this becomes a 3-up row instead of one huge full-width
             photo: the real featured card plus two more "trending look" cards
             (same category, different seeded imagery) — smaller each, more of
             them. Mobile is untouched — a single full-width card exactly as
             before (the extra two are `hidden sm:block`). */}
        <div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 lg:gap-4">
            <Link
              to={`/search/results?q=${encodeURIComponent(category.label)}`}
              className="relative block aspect-[4/5] sm:aspect-[3/4] lg:aspect-[3/4] rounded-2xl overflow-hidden bg-gray-100"
            >
              <img src={pic(category.featured.image)} alt={category.label} className="w-full h-full object-cover" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />
              {/* No Save button and no price or MOQ: this is a curated image, not
                  a product. It used to save itself into the buyer's collections as
                  "featured-denim" at an invented USD price ($16.22). */}
              <div className="absolute bottom-3 left-3 text-white drop-shadow">
                <p className="text-sm font-bold">{category.featured.sub}</p>
                <p className="text-xs font-semibold">Browse {category.label}</p>
              </div>
            </Link>

            {["More Looks", "Explore More"].map((label, n) => (
              <Link
                key={label}
                to={`/search/results?q=${encodeURIComponent(category.label)}`}
                className="hidden sm:block relative aspect-[3/4] rounded-2xl overflow-hidden bg-gray-100"
              >
                <img src={pic(category.more[n])} alt={category.label} className="w-full h-full object-cover" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />
                <div className="absolute bottom-3 left-3 text-white drop-shadow">
                  <p className="text-sm font-bold">{label}</p>
                  <p className="text-xs font-semibold">{category.label}</p>
                </div>
              </Link>
            ))}
          </div>

          <Link
            to={`/search/results?q=${encodeURIComponent(category.label)}`}
            className="mt-3 w-full flex items-center justify-center gap-2 border border-gray-200 rounded-xl py-2.5 text-sm font-semibold text-gray-700 hover:border-gray-300 transition-colors"
          >
            View More {category.label}
            <SearchIcon className="w-4 h-4" />
          </Link>
        </div>

        {/* ── Sponsored — trending in #{hashtag} (Phase 5) ──
            Featured Product + Wholesaler Pick campaigns, filtered to the
            selected chip's resolved category. Renders nothing when no eligible
            campaign matches — never a placeholder. */}
        <SponsoredRail
          slot="trendsSponsored"
          category={trendCategoryId}
          ready={!resolvingChip}
        />

        {/* "Top Brands for #hashtag" was here: six invented brand names per
            category ("BLESSING", "favor", "J.Holic", ...) with picsum logos, none
            of them a vendor on Cosora. With a live catalogue its grid showed the
            SAME three real products whichever invented brand was tapped — real
            listings attributed to brands that do not exist — and "Visit Brand"
            opened /vendor/blessing, which does not exist either. There is no real
            per-trend brand data to wire it to, so the section is removed. */}

        {/* ── Curated looks ── */}
        <div>
          <h2 className="text-base lg:text-xl font-bold text-gray-900 mb-3">Curated looks</h2>

          {/* A curated look, not a product. "View Item" used to link to
              /product/st1 — an id that has never existed — and a Save button
              stored the look in the buyer's collections with an invented MOQ.
              It opens a real search for the look instead. */}
          {/* One at a time on a phone, all of them side by side from a tablet up (2026-12-22: one look was stretched
              across a laptop, cropped to a strip of it). */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 lg:gap-4">
            {STYLED_TRENDS.map((look, i) => (
              <Link
                key={look.id}
                to={`/search/results?q=${encodeURIComponent(look.search)}`}
                className={cn("relative block aspect-[4/5] sm:aspect-[3/4] rounded-2xl overflow-hidden bg-gray-100", i !== styledIndex && "hidden sm:block")}
              >
                <img src={pic(look.image)} alt={look.title} loading="lazy" className="w-full h-full object-cover" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent" />
                <div className="absolute bottom-3 left-3 right-3 text-white drop-shadow">
                  <p className="text-base font-bold">{look.title}</p>
                  <p className="text-xs font-medium opacity-90">{look.tags.join("  ")}</p>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold mt-1">
                    Browse similar <ChevronRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </Link>
            ))}
          </div>

          {/* No product grid under the look. It used to show either three
              generated products or the catalogue's trending items 4-6, laid out
              as though they matched this look. Neither was true. */}

          {/* Cycles through the curated looks (a phone shows one) */}
          <button
            onClick={refreshStyles}
            className="mt-3 sm:hidden w-full flex items-center justify-center gap-2 border border-gray-200 rounded-xl py-2.5 text-sm font-semibold text-gray-700 hover:border-gray-300 transition-colors"
          >
            View More Styles
            <RefreshCw className={cn("w-4 h-4 transition-transform", styledSpin && "animate-spin")} />
          </button>
        </div>

        {/* ── Apparel group dropdown + Hot Keywords + infinite product feed ── */}
        <div>
          {/* Group dropdown */}
          <div className="relative inline-block">
            <button
              onClick={() => setGroupOpen((o) => !o)}
              className="flex items-center gap-1 text-sm font-bold text-gray-900"
            >
              {apparelGroup}
              <ChevronDown className={cn("w-4 h-4 text-gray-500 transition-transform", groupOpen && "rotate-180")} />
            </button>
            {groupOpen && (
              <div className="absolute left-0 top-full mt-1 z-20 w-56 bg-white border border-gray-200 rounded-xl shadow-lg py-1">
                {APPAREL_GROUPS.map((group) => (
                  <button
                    key={group}
                    onClick={() => selectGroup(group)}
                    className={cn(
                      "w-full text-left px-4 py-2 text-sm hover:bg-gray-50 transition-colors",
                      group === apparelGroup ? "text-brand-buyer font-semibold" : "text-gray-700"
                    )}
                  >
                    {group}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Hot Keywords */}
          <div className="mt-3">
            <div className="flex items-center gap-1.5 mb-2">
              <TrendingUp className="w-4 h-4 text-brand-buyer" />
              {/* "Hot Keywords" with "↑ 800%" / "↑ 540%" growth figures sat here.
                  Nothing measures search growth — the figures were invented. These
                  are editorial suggestions and are labelled as such. */}
              <p className="text-sm font-bold text-gray-900">Suggested searches</p>
            </div>
            <div className="flex gap-2.5 overflow-x-auto pb-1 scrollbar-hide -mx-1 px-1">
              {keywords.map((kw) => (
                // A real search. These used to set local state that only re-seeded
                // the generated fallback cards — with a live catalogue, tapping a
                // chip changed nothing on the page.
                <Link
                  key={kw.label}
                  to={`/search/results?q=${encodeURIComponent(kw.label)}`}
                  className="flex items-center gap-2 shrink-0 rounded-full pl-1 pr-3 py-1 border bg-white border-gray-200 text-gray-700 hover:border-gray-300 transition-colors"
                >
                  <img src={pic(kw.thumb)} alt="" className="w-6 h-6 rounded-full object-cover" />
                  <span className="text-xs font-semibold whitespace-nowrap">{kw.label}</span>
                </Link>
              ))}
            </div>
          </div>

          {/* Product feed (infinite scroll) — one continuous grid so the
              mobile-only (`lg:hidden`) requirement cards collapse out on desktop. */}
          {/* Loading / error / empty / populated stay four distinct states. An
              empty catalogue used to be filled with generated cards. */}
          {livePending ? (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 lg:gap-5 mt-4" aria-label="Loading listings">
              {Array.from({ length: 4 }, (_, i) => (
                <div key={i} className="aspect-[4/5] rounded-xl bg-gray-100 animate-pulse" />
              ))}
            </div>
          ) : liveError ? (
            <div className="mt-6 flex flex-col items-center text-center py-8">
              <p className="text-sm font-bold text-gray-900">Couldn't load listings</p>
              <p className="text-xs text-gray-500 mt-1">Check your connection and try again.</p>
              <button onClick={() => void refetchLive()} className="mt-3 px-4 py-2 rounded-xl bg-brand-buyer text-white text-xs font-bold">
                Retry
              </button>
            </div>
          ) : !hasLive ? (
            <div className="mt-6 flex flex-col items-center text-center py-8">
              <p className="text-sm font-bold text-gray-900">No listings to show yet</p>
              <p className="text-xs text-gray-500 mt-1">When vendors' products go live, they'll appear here.</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 lg:gap-5 mt-4">
              {feedNodes}
            </div>
          )}

          {/* Always mounted: the infinite-scroll observer attaches to it once. */}
          <div ref={loadMoreRef} className="py-6 text-center text-xs lg:text-sm text-gray-400">
            {hasLive && (allShown
              ? "That's everything listed right now."
              : feed.isFetchingNextPage ? "Loading more products..." : "Scroll for more")}
          </div>

          {/* Submit Requirement — same card + Quick RFQ modal as New Arrivals */}
          <div className="mt-2 lg:max-w-4xl lg:mx-auto">
            <SubmitRequirementCard onQuickRfq={() => setQuickRfqOpen(true)} />
          </div>
        </div>
      </main>
      <BuyerFooter />

      <QuickRfqModal isOpen={quickRfqOpen} onClose={() => setQuickRfqOpen(false)} />

      {/* Bottom nav retracts on scroll-down, returns on scroll-up */}
      <MobileBottomNav autoHide />
      <ToTopButton />
    </div>
  );
};

export default Trends;
