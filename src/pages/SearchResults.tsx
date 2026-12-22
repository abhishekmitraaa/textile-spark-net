import { byPrice, PRICE_ON_REQUEST, priceText } from "@/lib/currency";
import { ConvertedPriceNote } from "@/components/buyer/ConvertedPriceNote";
import { useDisplayCurrency } from "@/contexts/DisplayCurrencyContext";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { categoriesForBrowse } from "@/lib/categoryImageSlots";
import { CardSpecs } from "@/components/buyer/CardSpecs";
import { RatingChip } from "@/components/buyer/RatingChip";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { m as motion, AnimatePresence } from "framer-motion";
import { entrancesOn } from "@/lib/entrance";
import { MobileBottomNav } from "@/components/layout/MobileBottomNav";
import ToTopButton from "@/components/buyer/ToTopButton";
import { BuyerFooter } from "@/components/buyer/BuyerFooter";
import { usePageMeta } from "@/lib/pageMeta";
import { openSaveModal, useSaved } from "@/lib/savedStore";
import BrandResults, { BrandResultsSkeleton, type BrandResult } from "@/components/buyer/search/BrandResultCard";
import { fetchCatalogueByIds } from "@/lib/queries/products";
import { useBrowseCatalogue, useCategoryIdsByName, type FeedSort } from "@/lib/queries/feed";
import { useQuery } from "@tanstack/react-query";
import { useProductSearch } from "@/lib/queries/search";
import { logEngagement, markNavSource } from "@/lib/queries/engagement";
import SubmitRequirementCard from "@/components/buyer/SubmitRequirementCard";
import SponsoredRail from "@/components/buyer/SponsoredRail";
import { useResolvedCategoryId } from "@/lib/queries/ads";
import SpotlightRail from "@/components/buyer/SpotlightRail";
import { logFeaturedImpressions, useFeaturedListings, useFeaturedListingsOn, useMyStateCode } from "@/lib/queries/visibility";
import { SEAL_TIER_LABEL, type SealTier } from "@/lib/plan";
import { AD_SLOTS } from "@/lib/adSlots";
import { QuickRfqModal, VideoCloseUpsViewer } from "@/components/buyer/LazyModals";
import type { VideoCloseUp } from "@/components/buyer/VideoCloseUpsViewer";
import { devOnlyVideoCloseUps } from "@/data/videoCloseUps";
import { useVideoCloseUps } from "@/lib/queries/videos";
import { useDragScroll } from "@/hooks/useDragScroll";
import BuyerTopBar from "@/components/buyer/BuyerTopBar";
import { usePublishedHeight } from "@/hooks/usePublishedHeight";
import { cn } from "@/lib/utils";
import {
  ArrowLeft, Search as SearchIcon, X, Bookmark, BookmarkCheck, ChevronDown, Check,
  Filter, ArrowUpDown, Grid2X2, Grid3X3, Star, MapPin, Phone, ChevronRight, Play, Users,
} from "lucide-react";
import trustedSeal from "@/assets/Trustedseal.png";
import { resolveFilterSchema, defaultSelections, detectGender, supplierFromLabel, type Facet } from "@/lib/searchFilters";
import { buildResultFacets, matchFacet, namedKinds } from "@/lib/searchFacets";
import { AppliedFilters, FilterSheet, FilterSidebar } from "@/components/filters/FilterPanels";
import { countPicks, visibleFacets } from "@/lib/filterPicks";
// The same ?f= reading as every other list with filters (one module, so the filter code loads as one file).
import { parsePicks } from "@/hooks/useListingFilters";
import InternationalSupplierTag from "@/components/buyer/InternationalSupplierTag";
import { useVocabulary } from "@/lib/queries/attributeDefinitions";
import { whenIdleOrTouched } from "@/lib/whenReady";
import { useAfterFirstPaint } from "@/hooks/useAfterFirstPaint";
import { useCallVendor } from "@/lib/queries/calls";
import CardLinkOverlay, { ABOVE_CARD_LINK } from "@/components/buyer/CardLinkOverlay";
import { useT } from "@/lib/i18n";
import { useStepBack } from "@/hooks/useStepBack";
import { currentState, useUrlState } from "@/hooks/useUrlState";
import { afterOverlay, useBackCloses, useOverlayState } from "@/hooks/useBackCloses";
import { CardPhotos, PRIORITY_CARDS } from "@/components/buyer/CardPhotos";

// ── Animation constants ──
const E = [0.23, 1, 0.32, 1] as [number, number, number, number];

// ── Filters / sort options (per reference) ──
const GENDERS = ["Men", "Women", "Kids", "Unisex"] as const;

const SORTS = [
  { key: "new", label: "What's new" },
  { key: "popularity", label: "Popularity" },
  { key: "price-asc", label: "Price - low to high" },
  { key: "price-desc", label: "Price - high to low" },
  { key: "discount", label: "Discount" },
  { key: "rating", label: "Customer Rating" },
] as const;
type SortKey = (typeof SORTS)[number]["key"];

/** Browsing (nothing typed): the order feed_products gives for each sort (review M-15). */
const BROWSE_SORT: Record<SortKey, FeedSort> = {
  "new": "newest", "price-desc": "price_desc", "popularity": "trending", "discount": "discount",
  "price-asc": "price_asc", "rating": "rating",
};


// ── Data ──
interface RProduct {
  id: string; vendorId: string; name: string; manufacturer: string; location: string;
  priceValue: number; moq: string; views: string | null; enquiries: string; rating: number;
  popularity: number; discount: number; fabric: string; gsm: string; fit: string;
  /** Blank when the listing states none. */
  gender: string; colour: string; image: string; secondaryImage: string; verified: boolean;
  // Real vendor-entered attributes, carried through from CatalogueRow. Optional
  // because a product with no value for a field simply doesn't match a filter
  // on it, which is the honest answer rather than a hash-derived one.
  moqValue?: number | null;
  pattern?: string[]; occasion?: string[]; sizes?: string[];
  neckType?: string; sleeveType?: string; collarType?: string; countryOfOrigin?: string;
  waistSizes?: string[]; lengths?: string[];
  categoryName?: string; parentCategoryName?: string;
  /** The listing's other category answers (products.attributes): the filters' category questions. */
  attributes?: Record<string, unknown> | null;
  /** The unit its price and MOQ are in. */
  unit?: string | null;
  // Subscriptions P10: the seller's seal variant, plan boost and location (for "nearby buyers").
  sealTier?: SealTier | null; boost?: number; vendorStateCode?: string | null; vendorServedStates?: string[];
  /** The registered seller's country (2026-11-13): the Supplier location facet and the International label. */
  vendorCountryCode?: string | null;
}

// Thumbnails rendered in the Video Close-Ups teaser rail. The viewer still
// receives the full related list; this only caps images fetched by the page.
const VIDEO_RAIL_MAX = 12;
// Results rendered per step (speed plan 3.5): a multiple of every column count (2, 3, 4, 6) and of both ad intervals.
const RENDER_STEP = 24;
/** The page's width: the header's rows, the results and the filters line up on it. */
const WIDTH = "max-w-2xl lg:max-w-6xl xl:max-w-7xl";
/** Drawn first on the page Cosora was opened on: what a phone or a laptop shows before scrolling. */
const FIRST_SCREEN_CARDS = 8;


// ── Brand tab ───────────────────────────────────────────────
// Derived from the ranked product results, not from a fixture. Grouping the
// matched listings by vendor answers exactly the question the tab asks — which
// suppliers make what I searched for — using rows that are already on screen.
//
// What used to be here: BRAND_RESULTS, six invented manufacturers (Everest
// Outerwear Co., Denim Republic Mills, …) with invented ratings, review counts
// and follower numbers ("9,999+"), stock Unsplash photography, and product
// lines that existed nowhere in the database — so tapping one led to a vendor
// page that does not exist. Alongside it, BRAND_PICKS: a "Sponsored" rail of
// six more fake listings priced in USD ("$27.53") on an INR marketplace, with
// no ad system behind it. Both are gone.
//
// A card's rating, followers, listing count and logo are counted from real rows
// by search_brand_cards() (2026-12-02, <BrandResults>), and shown only when there.

/** Group the ranked product results by their owning vendor. Vendors appear in
 *  the order their best-ranked product did, so the tab inherits the server's
 *  relevance ordering rather than inventing one. */
function brandsFromProducts(rows: RProduct[]): BrandResult[] {
  const byVendor = new Map<string, BrandResult>();
  for (const p of rows) {
    let brand = byVendor.get(p.vendorId);
    if (!brand) {
      brand = {
        id: p.vendorId, name: p.manufacturer, location: p.location, verified: p.verified,
        sealTier: p.sealTier ?? null, countryCode: p.vendorCountryCode ?? null, products: [],
      };
      byVendor.set(p.vendorId, brand);
    }
    brand.products.push({ id: p.id, name: p.name, priceValue: p.priceValue, image: p.image });
  }
  return [...byVendor.values()];
}

// ─────────────────────────────────────────────────────────────
// Product card
// ─────────────────────────────────────────────────────────────
// Unchanged cards aren't drawn again when the page is (phone speed, 2026-12-01).
const ProductCard = memo(function ProductCard({ p, compact, query, featured, tiers, priority }: { p: RProduct; compact: boolean; query?: string; featured?: boolean; tiers?: boolean; priority?: boolean }) {
  const { show } = useDisplayCurrency();
  const callVendor = useCallVendor();
  const t = useT();
  const saved = useSaved();
  const isSaved = Boolean(saved.products[p.id]);
  const [hovered, setHovered] = useState(false);
  // Two writes, one tap: the click against the term that produced this result,
  // and the marker ProductDetail consumes to label the view 'organic_search'
  // instead of 'direct'. The picture and the text under it both open the product.
  const openFromSearch = () => {
    markNavSource(query?.trim() ? "organic_search" : "category_browse");
    if (query?.trim()) {
      void logEngagement({
        eventType: "search_click", vendorId: p.vendorId, productId: p.id,
        queryText: query.trim(), source: "organic_search",
      });
    }
  };

  return (
    <div className="rounded-xl border border-gray-200 overflow-hidden bg-white flex flex-col"
      onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
      <div className="relative aspect-[4/5] bg-gray-100">
        {/* The Save button sits beside the photo's link, not inside it (review L-12). */}
        <Link
          to={`/product/${p.id}`}
          onClick={openFromSearch}
          className="absolute inset-0 block"
        >
          <CardPhotos primary={p.image} secondary={p.secondaryImage} alt={p.name} hovered={hovered} priority={priority} />
          {p.verified && <img src={trustedSeal} alt="TrustedSEAL verified vendor" className="absolute top-0 left-0 h-5 lg:h-6 w-auto" />}
          {/* Subscriptions P10: the seal's Gold and VIP variants, and the Featured tag. */}
          {tiers && (p.sealTier === "gold" || p.sealTier === "vip") && (
            <span title={SEAL_TIER_LABEL[p.sealTier]} data-testid="seal-tier"
              className={cn("absolute left-0 rounded-r-full px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wide text-white lg:text-[9px]",
                p.verified ? "top-5 lg:top-6" : "top-0", p.sealTier === "vip" ? "bg-amber-500" : "bg-yellow-600")}>
              {p.sealTier === "vip" ? "VIP" : "Gold"}
            </span>
          )}
          {featured && (
            <span data-testid="featured-tag" className="absolute bottom-7 left-2 rounded-full bg-gray-900/80 px-1.5 py-0.5 text-[9px] font-bold text-white">Featured</span>
          )}
          <RatingChip rating={p.rating} className="absolute bottom-2 left-2" size="xs" />
        </Link>
          <button onClick={(e) => { e.preventDefault(); openSaveModal({ id: p.id, vendorId: p.vendorId, name: p.name, manufacturer: p.manufacturer, location: p.location, price: p.priceValue > 0 ? priceText("₹", p.priceValue) : PRICE_ON_REQUEST, priceValue: p.priceValue, moq: p.moq, image: p.image }); }}
            aria-label={isSaved ? "Edit saved folders" : "Save product"}
            className={cn("absolute top-2 right-2 bg-white/90 rounded-full flex items-center justify-center shadow-sm", compact ? "w-6 h-6" : "w-7 h-7")}>
            {isSaved ? <BookmarkCheck className={cn("text-brand-buyer fill-brand-buyer/15", compact ? "w-3 h-3" : "w-3.5 h-3.5")} /> : <Bookmark className={cn("text-gray-500", compact ? "w-3 h-3" : "w-3.5 h-3.5")} />}
          </button>
      </div>
      <div className={cn("relative flex flex-col flex-1", compact ? "p-1.5" : "p-2 lg:p-3")}>
        <CardLinkOverlay to={`/product/${p.id}`} onClick={openFromSearch} />
        <p className={cn("font-bold text-brand-buyer leading-snug", compact ? "text-[9px] truncate" : "text-xs lg:text-sm")}>{p.priceValue > 0 ? show(p.priceValue, priceText("₹", p.priceValue)) : PRICE_ON_REQUEST} | {p.moq}{p.views && <> | {p.views}</>}</p>
        <p className={cn("text-gray-600 mt-0.5", compact ? "text-[8px] truncate" : "text-[10px] lg:text-xs")}>{p.name} | <Link to={`/vendor/${p.vendorId}`} className={cn(ABOVE_CARD_LINK, "font-bold hover:underline")}>{p.manufacturer}</Link></p>
        <div className="flex items-center gap-0.5 mt-0.5">
          <MapPin className={cn("text-gray-500 shrink-0", compact ? "w-2 h-2" : "w-2.5 h-2.5 lg:w-3 lg:h-3")} />
          <span className={cn("font-bold text-gray-700 truncate", compact ? "text-[8px]" : "text-[10px] lg:text-xs")}>{p.location}</span>
        </div>
        <InternationalSupplierTag countryCode={p.vendorCountryCode} className={cn("mt-0.5 self-start", compact ? "text-[8px]" : "text-[9px] lg:text-[10px]")} />
        {!compact && (
          <>
            <CardSpecs fabric={p.fabric} gsm={p.gsm} fit={p.fit} className="mt-0.5" lineClassName="text-[10px] lg:text-[11px]" />
          </>
        )}
        {/* Pushes the button to the card's foot and always leaves a gap above it. */}
        <div className="mt-auto h-2 shrink-0" />
        <button onClick={() => callVendor(p.vendorId, p.name)}
          className={cn(ABOVE_CARD_LINK, "w-full flex items-center justify-center gap-1.5 bg-brand-buyer hover:bg-brand-buyer/90 text-white font-bold rounded-lg transition-colors", compact ? "text-[9px] py-1.5" : "text-xs lg:text-sm py-2 lg:py-2.5")}>
          <Phone className={compact ? "w-2.5 h-2.5" : "w-3 h-3 lg:w-3.5 lg:h-3.5"} /> {t("Call Now")}
        </button>
      </div>
    </div>
  );
});

// ─────────────────────────────────────────────────────────────
// Dropdown panel (GENDER / SORT / FILTER) — slides below the bar
// ─────────────────────────────────────────────────────────────
function FilterPanel({ children }: { children: React.ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.2, ease: E }}
      className="absolute inset-x-0 top-full z-30 bg-white border-b border-gray-200 shadow-lg"
      onClick={(e) => e.stopPropagation()}
    >
      <div className={cn(WIDTH, "mx-auto px-4 lg:px-6 py-3")}><div className="lg:max-w-xs">{children}</div></div>
    </motion.div>
  );
}

// ─────────────────────────────────────────────────────────────
// MAIN
// ─────────────────────────────────────────────────────────────
type Tab = "product" | "brand";
type Menu = "gender" | "sort" | null;

const SearchResults = () => {
  const { showText } = useDisplayCurrency();
  const navigate = useNavigate();
  const goBack = useStepBack("/search");
  const t = useT();
  const [params, setParams] = useSearchParams();
  // A New Arrivals tile (?category=<tile>) opens a browse of its categories, not a text search for its label (review
  // L-25): the category filter is picked with the tile's list and the database reads only those categories. Any other
  // ?category= (the Categories page's sub-category labels) is still a text search for the name.
  const rawCategory = params.get("category")?.trim() || null;
  const typedQ = params.get("q");
  const tileCategories = useMemo(() => (typedQ ? null : categoriesForBrowse(rawCategory)), [typedQ, rawCategory]);
  const categoryParam = tileCategories ? rawCategory : null;
  const query = params.get("q") || (tileCategories ? "" : rawCategory ?? "");

  // Tab, sort and the facet picks live in the address, so Back to the results keeps them (2026-11-19, review M-30).
  const [tab, setTab] = useUrlState<Tab>("tab", "product", ["product", "brand"]);
  const [menu, setMenu] = useState<Menu>(null);
  const [sort, setSort] = useUrlState<SortKey>("sort", "new", SORTS.map((s) => s.key));
  const [cols, setCols] = useState<2 | 3>(2);
  const [quickRfqOpen, setQuickRfqOpen] = useState(false);
  const [videoViewerOpen, setVideoViewerOpen] = useState(false);
  const [videoStartIndex, setVideoStartIndex] = useState(0);

  // Mouse click-and-drag panning for the horizontal Brand Picks / Video rails
  // (touch + trackpad already pan natively; this is for desktop mouse users).
  const brandPicksDrag = useDragScroll<HTMLDivElement>();
  const videoRailDrag = useDragScroll<HTMLDivElement>();

  // ── Results source ──
  // With a query, ranking happens server-side in match_products (keyword +
  // vector, fused by RRF, weighted by the vendor's paid boost) and only the
  // matched rows come back. The page no longer downloads the whole live table
  // to run `.includes()` over it in the browser.
  //
  // Without a typed query (?category= is a browse with the category filter picked) there is nothing to rank: the
  // live listings come in feed order, 96 at a time, and the facets filter what has loaded
  // (2026-10-14; it was the whole catalogue, cut silently at 1,000 rows). Both hooks are called
  // unconditionally (rules of hooks); `enabled` decides which one runs.
  const hasQuery = query.trim().length > 0;
  const { data: searchData, isLoading: searchLoading } = useProductSearch(query);
  // The facet picks, in the address as ?f=<json> once the buyer changes them; until then the query's defaults (a
  // gender pre-scope). A new search is a new address, so it starts from its own defaults.
  const rawSelections = params.get("f");
  const fromUrl = useMemo<Record<string, string[]>>(
    () => parsePicks(rawSelections)
      ?? (tileCategories
        // The tile's name pre-picks a gender ("Women's Apparel" → Women) only when the tile also opens a category that
        // doesn't name one ("Men's Jeans" includes "Jeans"); otherwise its categories already say it, and a listing
        // with no gender stated would be filtered out.
        ? { ...(tileCategories.every((n) => /^(Women's|Men's) /.test(n) || n === "Sarees" || n === "Lehengas")
              ? {} : defaultSelections(categoryParam)),
            category: tileCategories }
        : defaultSelections(query)),
    [rawSelections, query, categoryParam, tileCategories],
  );
  // The screen follows a pick at once; the address is written 300 ms after the last change, so dragging the price
  // slider doesn't replace the history entry dozens of times a second (browsers throttle and refuse that).
  const [draft, setDraft] = useState<Record<string, string[]> | null>(null);
  const selections = draft ?? fromUrl;
  const selectionsRef = useRef(selections);
  selectionsRef.current = selections;
  const writeTimer = useRef<number | undefined>(undefined);
  useEffect(() => { setDraft(null); }, [rawSelections, query, categoryParam]);
  // A new search drops a write still waiting for the last one's picks.
  useEffect(() => () => window.clearTimeout(writeTimer.current), [query, categoryParam]);
  useEffect(() => () => window.clearTimeout(writeTimer.current), []);
  const setSelections = useCallback(
    (next: Record<string, string[]> | ((prev: Record<string, string[]>) => Record<string, string[]>)) => {
      const value = typeof next === "function" ? next(selectionsRef.current) : next;
      selectionsRef.current = value;
      setDraft(value);
      window.clearTimeout(writeTimer.current);
      writeTimer.current = window.setTimeout(() => {
        // The filter sheet holds its own history entry while open: write on the page's entry once it's gone.
        afterOverlay(() => {
          const out = new URLSearchParams(window.location.search);
          out.set("f", JSON.stringify(value));
          setParams(out, { replace: true, state: currentState() });
        });
      }, 300);
    },
    [setParams],
  );
  // Browsing (nothing typed), the database applies Supplier location and the order (2026-11-19, review M-15: price,
  // rating, discount and popular sorted only the 96 listings loaded so far). With a query the 200 results are the
  // whole answer, so they are sorted and filtered here.
  const { data: tileCategoryIds = null } = useCategoryIdsByName(tileCategories);
  const browse = useBrowseCatalogue(
    !hasQuery && (!tileCategories || tileCategoryIds !== null), supplierFromLabel(selections.supplier), BROWSE_SORT[sort],
    tileCategories ? tileCategoryIds : null,
  );
  const browseData = hasQuery ? undefined : browse.rows;
  const browseLoading = browse.isLoading;
  const browseMoreRef = useRef<HTMLDivElement | null>(null);
  const { fetchNextPage: nextBrowse } = browse;

  const catalogue = hasQuery ? searchData?.rows : browseData;

  // ── Featured places (subscriptions P10) ──
  // On a category page (a category picked, no typed query), sellers whose plan features them
  // take the first places, tagged Featured: VIP, then Gold (nearby buyers first), then Silver,
  // rotating. Only on the default order: a buyer who sorts by price or rating gets that order.
  const tiersOn = useFeaturedListingsOn();
  const viewerState = useMyStateCode();
  const isLoading = hasQuery ? searchLoading : browseLoading;
  // False when the query had no cached embedding, so results were keyword-only.
  const semanticActive = hasQuery ? (searchData?.embeddingUsed ?? false) : false;

  // The filters are the questions these results answer (lib/searchFacets.ts, 2026-12-05): a facet only when a result
  // carries a value for it, an option only when a result has it, with how many it would leave. The category's own
  // questions (Jewellery's type and material, a fabric's knit…) come from the listings' attributes, labelled as the
  // listing form asks them. They used to be chosen from the words typed, so "earrings" was offered Fabric and GSM.
  // The labels and order come from the questions super admins edit (Ranking F3), or the code list until they load.
  // They are 58 KB, and competed with the first photos: asked for once the page is idle or touched (2026-12-01).
  const [vocabularyOn, setVocabularyOn] = useState(false);
  useEffect(() => whenIdleOrTouched(() => setVocabularyOn(true)), []);
  const { vocabulary } = useVocabulary({ enabled: vocabularyOn });
  // What the panel says it is refining: the category page's name, a known kind of item, or the words typed.
  const domainLabel = useMemo(() => {
    const known = resolveFilterSchema(query).domainLabel;
    return categoryParam ?? (known === "All Products" && query.trim() ? query.trim() : known);
  }, [query, categoryParam]);
  const impliedGender = useMemo(() => Boolean(detectGender(query.toLowerCase())), [query]);
  // A search that names a kind of product shows that kind (filters plan 2026-12-23, 3.2): "shirts" is narrowed to the
  // shirts, picked in Category so the buyer can take it off ("Shirt ✕"). Until the buyer touches Category; an empty list
  // there then means every kind.
  const autoKinds = useMemo(
    () => (hasQuery && selections.category === undefined
      ? namedKinds((catalogue ?? []) as unknown as RProduct[], query) : []),
    [hasQuery, selections.category, catalogue, query],
  );
  const picks = useMemo(
    () => (autoKinds.length ? { ...selections, category: autoKinds } : selections),
    [selections, autoKinds],
  );
  const picksRef = useRef(picks);
  picksRef.current = picks;
  const schema = useMemo(() => ({
    domainLabel,
    facets: buildResultFacets({
      rows: (catalogue ?? []) as unknown as RProduct[], selections: picks, vocab: vocabulary, ranked: hasQuery, impliedGender, query,
    }),
  }), [catalogue, picks, vocabulary, hasQuery, impliedGender, domainLabel, query]);

  // Back closes the filter sheet and the gender / sort menus (review M-29).
  const [filterOpen, setFilterOpen] = useOverlayState();
  useBackCloses(menu !== null, () => setMenu(null));

  // GENDER keeps its quick dropdown in the bar, and is in the filter panel too (2026-12-23). `genderFacet` is absent
  // when no result has a gender, and then the GENDER button hides. A facet with nothing to choose isn't listed.
  const sheetFacets = useMemo(() => visibleFacets(schema.facets), [schema]);
  const genderFacet = useMemo(() => schema.facets.find((f) => f.id === "gender"), [schema]);
  const genderOptions = genderFacet?.options ?? [...GENDERS];
  const genderSel = picks.gender?.[0] ?? null;

  const activeCount = useMemo(() => countPicks(picks, sheetFacets), [picks, sheetFacets]);

  const refining = <>{t("Refining")} <span className="font-semibold text-brand-buyer" data-no-translate>{schema.domainLabel}</span></>;
  // Clear all shows everything, the kind a search named too.
  const clearFilters = () => setSelections(hasQuery ? { ...defaultSelections(query), category: [] } : defaultSelections(query));
  const clearFacet = (facet: Facet) => setSelections((prev) => {
    const out = { ...prev };
    delete out[facet.id];
    return out;
  });
  // The header's height, so the laptop's filter column sticks just under it.
  const headerRef = useRef<HTMLDivElement>(null);
  usePublishedHeight(headerRef, "--sr-header-h");

  const setRange = (facet: Facet, [lo, hi]: [number, number]) => {
    setSelections((prev) => {
      const out = { ...prev };
      const min = facet.min ?? 0;
      const max = facet.max ?? 0;
      // Full-span selection = no active filter; drop it so it doesn't count
      // or needlessly filter.
      if (lo <= min && hi >= max) delete out[facet.id];
      else out[facet.id] = [String(lo), String(hi)];
      return out;
    });
  };

  const toggleFacet = (facet: Facet, value: string) => {
    setSelections((prev) => {
      // The kinds start from the one the search named, when the buyer hasn't touched them.
      const cur = (facet.id === "category" ? picksRef.current.category : prev[facet.id]) || [];
      const has = cur.includes(value);
      // multi defaults to true; single-select facets replace.
      const next = facet.multi === false
        ? (has ? [] : [value])
        : (has ? cur.filter((v) => v !== value) : [...cur, value]);
      const out = { ...prev, [facet.id]: next };
      // Category stays an empty list once touched: every kind, not the kind the search named again.
      if (next.length === 0 && facet.id !== "category") delete out[facet.id];
      return out;
    });
  };

  // A category page: opened from a category (?category=, no typed q), or browsing with a category picked.
  // A tile of several categories has no one category for Featured places (before L-25 its label resolved to none).
  const browsedName = (!hasQuery && !(tileCategories && tileCategories.length > 1) ? picks.category?.[0] : null) || null;
  // A sub-category link from the Categories page (?category=<name>, nothing typed, not a tile) is a text search for the
  // name since L-25, and showed no featured places (2026-12-04). It is that category's page too when the name is a real
  // category: its featured places go on top of the search's results. Only then: with no category the spotlight would be
  // the whole site's.
  const namedCategory = !browsedName && !typedQ && !tileCategories ? rawCategory : null;
  const categoryName = browsedName ?? namedCategory;
  const { data: browseCategoryId = null } = useResolvedCategoryId([categoryName]);
  const categoryBrowse = Boolean(browsedName) || Boolean(namedCategory && browseCategoryId);
  const { data: featuredPlaces = [] } = useFeaturedListings(categoryBrowse && tiersOn ? browseCategoryId : null);
  const featuredSlot = useMemo(() => new Map(featuredPlaces.map((f) => [f.productId, f.slot])), [featuredPlaces]);
  // The featured products themselves, in case the page's own results (a search for the
  // category's name) didn't bring one back.
  const featuredIds = useMemo(() => featuredPlaces.map((f) => f.productId), [featuredPlaces]);
  const { data: featuredRows = [] } = useQuery({
    queryKey: ["products", "featured-rows", featuredIds],
    enabled: featuredIds.length > 0,
    queryFn: () => fetchCatalogueByIds(featuredIds),
  });

  const products = useMemo(() => {
    // No placeholder rows while loading. The page previously stood in 8 fake
    // products to avoid an empty flash, which made a failed fetch look like a
    // populated catalogue — and the project's rule is that an empty catalogue
    // renders empty. Loading is its own state, rendered below.
    const base = (catalogue ?? []) as unknown as RProduct[];
    const have = new Set(base.map((p) => p.id));
    const source = categoryBrowse && sort === "new" && tiersOn
      ? [...base, ...(featuredRows as unknown as RProduct[]).filter((p) => !have.has(p.id))]
      : base;
    let list = source.filter((p) => schema.facets.every((f) => matchFacet(p, f, picks[f.id])));
    // "What's new" keeps the incoming order. For a search that order IS the
    // server's fused relevance ranking, so re-sorting here would throw away the
    // result of match_products. Browsing, the database already sorted (review M-15).
    if (!hasQuery) { /* feed_products' order */ }
    else if (sort === "price-asc") list = [...list].sort(byPrice(1));
    else if (sort === "price-desc") list = [...list].sort(byPrice(-1));
    else if (sort === "popularity") list = [...list].sort((a, b) => b.popularity - a.popularity);
    else if (sort === "discount") list = [...list].sort((a, b) => b.discount - a.discount);
    else if (sort === "rating") list = [...list].sort((a, b) => b.rating - a.rating);
    if (categoryBrowse && sort === "new" && tiersOn) {
      // Gold's "nearby buyers": within the same plan boost, a Gold or VIP seller based in or serving
      // the buyer's state comes first. Stable, so the existing order holds otherwise. Browsing only:
      // a search's order is match_products' relevance, which already weighs the plan.
      if (viewerState && !hasQuery) {
        const near = (p: RProduct) => (p.boost ?? 0) >= 3
          && (p.vendorStateCode === viewerState || (p.vendorServedStates ?? []).includes(viewerState));
        list = [...list].sort((a, b) => ((b.boost ?? 0) - (a.boost ?? 0)) || (Number(near(b)) - Number(near(a))));
      }
      if (featuredSlot.size) {
        const top = list.filter((p) => featuredSlot.has(p.id)).sort((a, b) => (featuredSlot.get(a.id) ?? 0) - (featuredSlot.get(b.id) ?? 0));
        list = [...top, ...list.filter((p) => !featuredSlot.has(p.id))];
      }
    }
    return list;
  }, [catalogue, schema, picks, sort, categoryBrowse, tiersOn, viewerState, featuredSlot, featuredRows, hasQuery]);

  // Browsing with a facet that only the browser can apply: keep reading pages until there is a screenful or the feed
  // ends (review M-15: "No products match" could stay for good while page 2 was never read).
  const browseFilling = !hasQuery && products.length < 24 && browse.hasNextPage;
  useEffect(() => {
    if (browseFilling && !browse.isFetchingNextPage) nextBrowse();
  }, [browseFilling, browse.isFetchingNextPage, nextBrowse, products.length]);

  // What was featured to this visitor, once per product per mount.
  const loggedFeatured = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!featuredSlot.size || sort !== "new") return;
    const shown = products.filter((p) => featuredSlot.has(p.id) && !loggedFeatured.current.has(p.id));
    shown.forEach((p) => loggedFeatured.current.add(p.id));
    void logFeaturedImpressions(shown.map((p) => ({ productId: p.id, placement: "featured" as const })));
  }, [products, featuredSlot, sort]);

  // ── Search-query performance: one impression per vendor per result set ──
  //
  // Per VENDOR, not per product: the panel this feeds answers "did buyers
  // searching <term> see me", and a vendor with six matching products did not
  // get six impressions of themselves from one search. Deduped per (query,
  // vendor) for the life of the mount, the same shape SponsoredRail uses for ad
  // impressions — re-filtering or re-sorting the SAME result set is not a new
  // search and must not double-count.
  //
  // Only fires for a real typed query. A category browse arrives here with
  // `?category=`, which is a different intent and is not a search term.
  const loggedImpressions = useRef<Set<string>>(new Set());
  const typedQuery = (params.get("q") || "").trim();
  useEffect(() => {
    if (!typedQuery || products.length === 0) return;
    const seen = new Set<string>();
    for (const p of products) {
      if (!p.vendorId || seen.has(p.vendorId)) continue;
      seen.add(p.vendorId);
      const key = `${typedQuery}::${p.vendorId}`;
      if (loggedImpressions.current.has(key)) continue;
      loggedImpressions.current.add(key);
      void logEngagement({
        eventType: "search_impression",
        vendorId: p.vendorId,
        queryText: typedQuery,
        source: "organic_search",
      });
    }
  }, [typedQuery, products]);

  // Suppliers who actually make what was searched for — grouped straight out of
  // the ranked, facet-filtered product results, so the tab can never disagree
  // with the Product tab beside it.
  const brandResults = useMemo(() => brandsFromProducts(products), [products]);

  // Video Close-Ups related to the search — vendor-uploaded reels only (the
  // sample set is dev-only, so an empty catalogue hides the whole section via
  // the `relatedVideos.length > 0` guard below). Ranked so the ones whose
  // category / product line / brand match the query tokens surface first.
  const { data: dbVideos } = useVideoCloseUps();
  const relatedVideos = useMemo(() => {
    const base: VideoCloseUp[] = dbVideos?.length ? dbVideos : devOnlyVideoCloseUps();
    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return base;
    const score = (v: VideoCloseUp) => {
      const hay = `${v.category} ${v.brandLine} ${v.brandName}`.toLowerCase();
      return tokens.reduce((s, tk) => s + (hay.includes(tk) ? 1 : 0), 0);
    };
    // Only the ones that match (2026-12-05): with none, the rail isn't shown. It used to fall back to every reel, so a
    // search for earrings opened on jeans and shirts.
    return base
      .map((v, i) => ({ v, i, s: score(v) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s || a.i - b.i)
      .map((x) => x.v);
  }, [dbVideos, query]);

  // ── Sponsored placement (searchListing) ───────────────────────────────────
  //
  // The results page is where `searchListing` carries real intent: the buyer has
  // named what they want. Category context is taken from the facet they picked
  // if there is one, otherwise the category most of the matched products sit in,
  // otherwise the raw term — resolved against the one taxonomy, so an ad
  // targeting "Jeans" serves on a jeans search and nowhere else. Campaigns near
  // the words typed match too, whatever their category. Nothing resolved and
  // nothing near: the ads go by the buyer.
  const dominantCategory = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of products) {
      if (p.categoryName) counts.set(p.categoryName, (counts.get(p.categoryName) ?? 0) + 1);
    }
    let best: string | null = null;
    let bestN = 0;
    for (const [name, n] of counts) if (n > bestN) { best = name; bestN = n; }
    return best;
  }, [products]);
  const { data: adCategoryId, isLoading: resolvingAdCategory } = useResolvedCategoryId(
    // A tile of several categories: the category most of its results are in, not its first one.
    // Browsing everything is about no category, whatever the first page of results happens to hold.
    [tileCategories && tileCategories.length > 1 ? null : picks.category?.[0],
      hasQuery || tileCategories ? dominantCategory : null, query.trim() || null],
  );
  const adSlot = AD_SLOTS.searchResultsSponsored;

  // Product feed with a "Submit Requirement" card interleaved every 5 rows —
  // same per-breakpoint cadence as New Arrivals. A row is `cols` cards on mobile
  // and `cols+1` on desktop, so each breakpoint shows the card at multiples of
  // its own interval and hides the other's.
  // Beside the filters a laptop row is one more than the phone's (2026-12-05; it was twice, at full width).
  const desktopCols = cols + 1;             // 3 (2-col) or 4 (3-col)
  const mobileInterval = cols * 5;          // 10 or 15
  const desktopInterval = desktopCols * 5;  // 15 or 20
  // Sponsored blocks recur on their own, tighter cadence. A multiple of BOTH
  // column counts, so a rail always lands on a row boundary at either
  // breakpoint instead of splitting a row in half.
  const adInterval = 12;                    // lcm of 2 & 3, and of 3 & 4
  // Render the results a screenful at a time (speed plan 3.5, 2026-11-27): all 200 at once built ~5,600 elements and
  // held a phone's main thread for 3-4 s. The rest render as the visitor nears the end of what is shown.
  const resetKey = `${query}|${sort}|${JSON.stringify(picks)}`;
  const [shownState, setShownState] = useState({ key: resetKey, n: RENDER_STEP });
  const shown = shownState.key === resetKey ? shownState.n : RENDER_STEP;
  const below = useAfterFirstPaint(products.length > 0);
  const shownProducts = products.slice(0, below ? shown : Math.min(shown, FIRST_SCREEN_CARDS));
  const renderMoreRef = useRef<HTMLDivElement | null>(null);
  // Neither "more" marker counts until the first 24 are drawn. With only the first screen's cards the page is so short
  // that they are already in reach: a laptop drew 48 results at once, not 24 (found 2026-12-02).
  const moreToRender = below && shown < products.length;
  useEffect(() => {
    const target = renderMoreRef.current;
    if (!target || !moreToRender) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) setShownState({ key: resetKey, n: shown + RENDER_STEP });
    }, { rootMargin: "800px" });
    observer.observe(target);
    return () => observer.disconnect();
  }, [moreToRender, resetKey, shown]);
  useEffect(() => {
    const target = browseMoreRef.current;
    if (!target || hasQuery || !below) return;
    const observer = new IntersectionObserver((entries) => { if (entries[0].isIntersecting) nextBrowse(); }, { rootMargin: "600px" });
    observer.observe(target);
    return () => observer.disconnect();
  }, [below, hasQuery, nextBrowse, browse.rows.length]);

  const feedNodes: JSX.Element[] = [];
  shownProducts.forEach((p, i) => {
    feedNodes.push(
      <div key={p.id}>
        <ProductCard p={p} compact={cols === 3} query={query} tiers={tiersOn} priority={i < PRIORITY_CARDS}
          featured={categoryBrowse && sort === "new" && featuredSlot.has(p.id)} />
      </div>
    );
    const n = i + 1;
    if (n >= shownProducts.length) return; // never trail the last product shown
    // Each breakpoint gets the card only where its own row ends: 15 cards fill a laptop's rows but left the phone's
    // two-column grid with one card alone above it (buyer check, 2026-12-22).
    const onLaptop = n % desktopInterval === 0, onPhone = n % mobileInterval === 0;
    if (onLaptop || onPhone) {
      feedNodes.push(
        <div key={`req-${i}`} className={cn("col-span-full lg:max-w-4xl lg:mx-auto my-2 lg:my-4", !onPhone && "hidden lg:block", !onLaptop && "lg:hidden")}>
          <SubmitRequirementCard onQuickRfq={() => setQuickRfqOpen(true)} />
        </div>
      );
    }
    if (n % adInterval === 0) {
      const block = n / adInterval - 1;
      if (block < adSlot.repeat.blocks) {
        feedNodes.push(
          <div key={`ad-${block}`} className="col-span-full my-1">
            <SponsoredRail slot="searchResultsSponsored" block={block} category={adCategoryId} searchQuery={query} ready={!isLoading && !resolvingAdCategory} />
          </div>
        );
      }
    }
  });
  // A short list (a search narrowed to the kind it names: ten shirts) still has its sponsored row, after the last result
  // (2026-12-23): the rows come every 12 results, so fewer than 12 had none.
  if (shownProducts.length > 0 && products.length < adInterval && shownProducts.length === products.length && adSlot.repeat.blocks > 0) {
    feedNodes.push(
      <div key="ad-end" className="col-span-full my-1">
        <SponsoredRail slot="searchResultsSponsored" block={0} category={adCategoryId} searchQuery={query} ready={!isLoading && !resolvingAdCategory} />
      </div>
    );
  }

  // The infinite-scroll batching that used to live here only ever grew the
  // FAKE placeholder set — the real catalogue was rendered in full on first
  // paint. With search served by match_products the result set is already
  // bounded (SEARCH_MATCH_COUNT), so a "Scroll for more" affordance that loads
  // nothing was advertising pagination this page has never had.

  // A category is a page of its own for a search engine, once it has listings; a typed search never is.
  const listed = isLoading || products.length > 0;
  usePageMeta(typedQ?.trim()
    ? { title: `${typedQ.trim().slice(0, 60)} | Cosora`, index: false }
    : rawCategory
      ? {
          title: `${rawCategory}: Manufacturers & Suppliers | Cosora`,
          description: `Compare ${rawCategory} from manufacturers and suppliers on Cosora by price, minimum order and location, and ask for quotes.`,
          index: listed,
          canonical: listed ? `https://www.cosora.in/search/results?category=${encodeURIComponent(rawCategory)}` : null,
        }
      : { canonical: "https://www.cosora.in/search/results" });

  const sortLabel = sort === "new" ? "SORT" : SORTS.find((s) => s.key === sort)?.label ?? "SORT";

  return (
    <div className="min-h-screen bg-white">
      {/* ── Header ── */}
      {/* The buyer top bar every buyer page has (logo, search, notices, chats, saved, the menu), then this page's
          own rows (2026-12-05: it had its own logo-and-search header without the menu). One sticky block. */}
      <div ref={headerRef} className="sticky top-0 z-40 bg-white border-b border-gray-100">
        <BuyerTopBar embedded searchText={query} onClearSearch={() => navigate("/search")} innerClassName={WIDTH} />
        <div className={cn(WIDTH, "mx-auto px-4 lg:px-6")}>
          <div className="flex items-center gap-3 lg:gap-5 min-w-0">
            <button onClick={goBack} aria-label={t("Go back")} className="shrink-0 p-1 -ml-1 rounded-full hover:bg-gray-100"><ArrowLeft className="w-5 h-5 text-gray-700" /></button>
            {/* A category page names its category (review L-25: it used to be the search box's text). */}
            {categoryParam
              ? <h1 className="min-w-0 truncate text-base lg:text-lg font-bold text-gray-900">{categoryParam}</h1>
              // Typed words are in the search box above; this names the page for a screen reader and a search engine.
              : <h1 className="sr-only">{query ? <>{t("Results for")} <span data-no-translate>{query}</span></> : t("Browse products")}</h1>}

          {/* Tabs */}
          <div className="flex gap-6 shrink-0">
            {/* Both counts are real. "Product" was a hardcoded `9,999+` sitting
                next to a genuine brand count — it now reports the filtered
                result set, so it moves as the buyer narrows the facets. */}
            {([["product", `Products ${products.length}`], ["brand", `Brands ${brandResults.length}`]] as const).map(([key, label]) => (
              <button key={key} onClick={() => { setTab(key); setMenu(null); }} className="relative py-2.5">
                <span className={cn("text-sm font-bold", tab === key ? "text-gray-900" : "text-gray-400")}>{label}</span>
                {tab === key && <motion.span layoutId="sr-tab" className="absolute inset-x-0 -bottom-px h-0.5 bg-gray-900 rounded-full" />}
              </button>
            ))}
          </div>
          </div>
        </div>

        {/* Filter bar (only on product tab) — GENDER | SORT | FILTER | grid,
            shown on every breakpoint. FILTER opens the context-aware sheet. */}
        {tab === "product" && (
          <div className="relative border-t border-gray-100">
            {/* Mobile/tablet: evenly-segmented grid. Desktop (lg): a left-aligned
                toolbar cluster (GENDER · SORT · FILTER) with the density toggle
                pushed to the right, instead of stretching edge-to-edge. */}
            <div className={cn(
              WIDTH, "mx-auto px-4 lg:px-6 grid lg:flex items-center",
              genderFacet ? "grid-cols-[1fr_1fr_1fr_auto]" : "grid-cols-[1fr_1fr_auto]"
            )}>
              {genderFacet && (
                <button onClick={() => setMenu((m) => (m === "gender" ? null : "gender"))} className={cn("flex items-center justify-center gap-1 py-2.5 lg:px-5 text-xs lg:text-sm font-semibold border-r border-gray-100", genderSel ? "text-brand-buyer" : "text-gray-700")}>
                  <Users className="w-3.5 h-3.5" /> {t(genderSel ?? "GENDER")}
                  <ChevronDown className={cn("w-3.5 h-3.5 transition-transform", menu === "gender" && "rotate-180")} />
                </button>
              )}
              <button onClick={() => setMenu((m) => (m === "sort" ? null : "sort"))} className={cn("flex items-center justify-center gap-1 py-2.5 lg:px-5 text-xs lg:text-sm font-semibold border-r border-gray-100", sort !== "new" ? "text-brand-buyer" : "text-gray-700")}>
                <ArrowUpDown className="w-3.5 h-3.5" /> {t(sortLabel)}
                <ChevronDown className={cn("w-3.5 h-3.5 transition-transform", menu === "sort" && "rotate-180")} />
              </button>
              {/* A laptop has the filters beside the results instead. */}
              <button onClick={() => setFilterOpen(true)} className={cn("flex items-center justify-center gap-1.5 py-2.5 lg:hidden text-xs font-semibold", activeCount > 0 ? "text-brand-buyer" : "text-gray-700")}>
                <Filter className="w-3.5 h-3.5" /> {t("FILTER")}
                {activeCount > 0 && (
                  <span className="inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full bg-brand-buyer text-white text-[10px] font-bold">{activeCount}</span>
                )}
              </button>
              <div className="flex items-center gap-1 pl-3 lg:pl-5 lg:ml-auto border-l border-gray-100 lg:border-l-0">
                {activeCount > 0 && (
                  <span className="hidden lg:inline mr-3 text-sm text-gray-500">{products.length} {products.length === 1 ? t("result") : t("results")}</span>
                )}
                <button onClick={() => setCols(2)} aria-label="2 columns" className={cn("p-1.5 rounded-md", cols === 2 ? "bg-brand-buyer text-white" : "text-gray-400 hover:text-gray-600")}><Grid2X2 className="w-3.5 h-3.5 lg:w-4 lg:h-4" /></button>
                <button onClick={() => setCols(3)} aria-label="3 columns" className={cn("p-1.5 rounded-md", cols === 3 ? "bg-brand-buyer text-white" : "text-gray-400 hover:text-gray-600")}><Grid3X3 className="w-3.5 h-3.5 lg:w-4 lg:h-4" /></button>
              </div>
            </div>

            <AnimatePresence>
              {menu === "gender" && (
                <FilterPanel key="gender-panel">
                  <p className="text-[10px] font-bold tracking-wider text-gray-400 mb-1">{(genderFacet?.label ?? "Gender").toUpperCase()}</p>
                  <button onClick={() => { clearFacet(genderFacet ?? ({ id: "gender" } as Facet)); setMenu(null); }} className="w-full flex items-center justify-between py-2.5 text-left border-b border-gray-50">
                    <span className={cn("text-sm", !genderSel ? "font-bold text-brand-buyer" : "text-gray-800")}>{t("Everyone")}</span>
                    {!genderSel && <Check className="w-4 h-4 text-brand-buyer" />}
                  </button>
                  {genderOptions.map((opt) => (
                    <button key={opt} onClick={() => { setSelections((prev) => ({ ...prev, gender: [opt] })); setMenu(null); }} className="w-full flex items-center justify-between py-2.5 text-left border-b border-gray-50 last:border-0">
                      <span className={cn("text-sm", genderSel === opt ? "font-bold text-brand-buyer" : "text-gray-800")}>{t(opt)}</span>
                      {genderSel === opt && <Check className="w-4 h-4 text-brand-buyer" />}
                    </button>
                  ))}
                </FilterPanel>
              )}
              {menu === "sort" && (
                <FilterPanel key="sort-panel">
                  <p className="text-[10px] font-bold tracking-wider text-gray-400 mb-1">SORT BY</p>
                  {SORTS.map((s) => (
                    <button key={s.key} onClick={() => { setSort(s.key); setMenu(null); }} className="w-full flex items-center justify-between py-2.5 text-left border-b border-gray-50 last:border-0">
                      {/* With words typed, the first order is the search's own ranking, not the newest first. */}
                      <span className={cn("text-sm", sort === s.key ? "font-bold text-brand-buyer" : "text-gray-800")}>{s.key === "new" && hasQuery ? "Best match" : s.label}</span>
                      {sort === s.key && <Check className="w-4 h-4 text-brand-buyer" />}
                    </button>
                  ))}
                </FilterPanel>
              )}
            </AnimatePresence>
          </div>
        )}
      </div>

      {/* Scrim while a menu is open */}
      <AnimatePresence>
        {menu && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-20 bg-black/40" onClick={() => setMenu(null)} />
        )}
      </AnimatePresence>

      {/* ── Content ── */}
      <main className={cn(WIDTH, "min-h-screen mx-auto px-4 lg:px-6 pb-8 lg:pb-12 pt-4")}>
        {tab === "brand" ? (
          brandResults.length === 0 && (isLoading || browseFilling) ? (
            <BrandResultsSkeleton />
          ) : brandResults.length === 0 ? (
            <div className="space-y-5">
              <div className="text-center py-2">
                <p className="text-sm text-gray-500">{t("No brands match")} {query && <span className="font-semibold text-gray-800">"{query}"</span>} {t("yet")}.</p>
                <p className="text-xs text-gray-400 mt-1">{t("Post a requirement and sellers on Cosora can send you quotes.")}</p>
              </div>
              <SubmitRequirementCard onQuickRfq={() => setQuickRfqOpen(true)} />
            </div>
          ) : (
            <>
              <BrandResults brands={brandResults} query={query} tiers={tiersOn} />

              {/* Post-requirement CTA under the brand results */}
              <div className="mt-5 lg:mt-6 lg:max-w-3xl lg:mx-auto">
                <SubmitRequirementCard onQuickRfq={() => setQuickRfqOpen(true)} />
              </div>
            </>
          )
        ) : (
          <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] xl:grid-cols-[16.5rem_minmax(0,1fr)] lg:gap-8">
            {/* A laptop's filters: always beside the results, under the header as the page scrolls (2026-12-05). The
                phone keeps the sheet. Same controls, same picks. */}
            <aside className="hidden lg:block" aria-label={t("Filters")}>
              <div className="sticky top-[calc(var(--sr-header-h,9rem)_+_1rem)] max-h-[calc(100vh_-_var(--sr-header-h,9rem)_-_2rem)] overflow-y-auto overscroll-contain pr-2 pb-6 [scrollbar-width:thin]">
                <FilterSidebar facets={sheetFacets} selections={picks} onToggle={toggleFacet} onRange={setRange} onClear={clearFilters}
                  loading={isLoading} subtitle={refining} />
              </div>
            </aside>
          <div className="min-w-0">
            {/* The "Brand Picks — sponsored" rail that used to sit here was six
                hardcoded listings in USD with a Call Now button wired to
                nothing, labelled sponsored despite no ad ever having been sold
                against it. Real sponsored placement belongs to the ad system
                (advertisements / ad_orders), which serves through ads_for_place —
                not to a literal array in a page component. */}

              {/* What is narrowing the list, each with its ✕ (2026-12-23): after the sheet closed a buyer couldn't see it. */}
              <AppliedFilters facets={schema.facets} selections={picks} onToggle={toggleFacet} onClearFacet={clearFacet}
                onClear={clearFilters} className="mb-3 -mx-4 px-4 lg:mx-0 lg:px-0" />

              {/* Video Close-Ups — related to the search */}
              {relatedVideos.length > 0 && (
                <div className="mb-6 lg:mb-8">
                  <h2 className="text-lg lg:text-xl font-bold text-gray-900 mb-2 lg:mb-3">
                    Video Close-Ups{query ? <span className="text-gray-400 font-semibold"> · {query}</span> : null}
                  </h2>
                  <div
                    ref={videoRailDrag.ref}
                    className={cn("flex gap-3 lg:gap-5 overflow-x-auto pb-1 scrollbar-hide -mx-1 px-1", videoRailDrag.className)}
                    onMouseDown={videoRailDrag.onMouseDown}
                    onMouseMove={videoRailDrag.onMouseMove}
                    onMouseUp={videoRailDrag.onMouseUp}
                    onMouseLeave={videoRailDrag.onMouseLeave}
                    onClickCapture={videoRailDrag.onClickCapture}
                  >
                    {relatedVideos.slice(0, VIDEO_RAIL_MAX).map((v, i) => (
                      <button
                        key={v.id}
                        onClick={() => { setVideoStartIndex(i); setVideoViewerOpen(true); }}
                        className="relative shrink-0 w-36 lg:w-52 aspect-[3/4] rounded-lg overflow-hidden bg-gray-100"
                      >
                        <img
                          src={v.thumbnail}
                          alt={v.brandLine}
                          loading="lazy"
                          decoding="async"
                          width={300}
                          height={400}
                          className="w-full h-full object-cover"
                          draggable={false}
                        />
                        <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/55 via-black/10 to-transparent pointer-events-none" />
                        <div className="absolute top-2 lg:top-3 right-2 lg:right-3 w-6 lg:w-8 h-6 lg:h-8 bg-white/85 rounded-full flex items-center justify-center backdrop-blur-sm">
                          <Play className="w-2.5 lg:w-3.5 h-2.5 lg:h-3.5 text-gray-900 fill-gray-900" />
                        </div>
                        <div className="absolute bottom-2 lg:bottom-3 left-2 lg:left-3 right-2 lg:right-3">
                          <p className="text-[10px] lg:text-xs font-bold text-white truncate drop-shadow">{v.category}</p>
                          <p className="text-[10px] lg:text-xs text-white/90 drop-shadow">{showText(v.price)}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Loading / empty / results stay three distinct states — the
                  project rule. A spinner is not an empty catalogue, and an
                  empty catalogue is not a failure. */}
              {isLoading ? (
                <div className={cn("grid gap-3 lg:gap-4", cols === 2 ? "grid-cols-2 lg:grid-cols-3" : "grid-cols-3 lg:grid-cols-4")}>
                  {Array.from({ length: cols * 4 }).map((_, i) => (
                    <div key={i} className="rounded-xl border border-gray-100 overflow-hidden">
                      <div className="aspect-[4/5] bg-gray-100 animate-pulse" />
                      <div className="p-2 space-y-1.5">
                        <div className="h-2.5 w-3/4 bg-gray-100 rounded animate-pulse" />
                        <div className="h-2 w-1/2 bg-gray-100 rounded animate-pulse" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : products.length === 0 && browseFilling ? (
                <p className="py-16 text-center text-sm text-gray-500" role="status">Looking through more listings…</p>
              ) : products.length === 0 ? (
                <div className="py-16 text-center">
                  <p className="text-sm font-semibold text-gray-700">
                    No products match {query ? <>&ldquo;{query}&rdquo;</> : "these filters"}
                  </p>
                  <p className="mt-1 text-xs text-gray-400">
                    {activeCount > 0
                      ? "Try clearing a filter, or search for a broader term."
                      : "Try a broader term, or post a requirement and let suppliers come to you."}
                  </p>
                  <button
                    onClick={() => setQuickRfqOpen(true)}
                    className="mt-4 px-4 py-2 rounded-lg bg-brand-buyer text-white text-xs font-bold"
                  >
                    Post a requirement
                  </button>
                </div>
              ) : (
                <>
                  <ConvertedPriceNote className="mb-3" />
                  {categoryBrowse && <SpotlightRail categoryId={browseCategoryId} className="mb-4" />}
                  {/* Product grid (Submit Requirement card interleaved every 5 rows) */}
                  {/* The grid fades in as one when a filter or the sort changes, not on a first visit. Each card used to
                      carry its own fade from see-through, which held the first photos back (phone speed, 2026-12-01). */}
                  <div key={`${JSON.stringify(picks)}-${sort}`}
                    className={cn("grid gap-3 lg:gap-4", cols === 2 ? "grid-cols-2 lg:grid-cols-3" : "grid-cols-3 lg:grid-cols-4",
                      entrancesOn() && "motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:duration-300")}>
                    {feedNodes}
                  </div>
                  {moreToRender && <div ref={renderMoreRef} aria-hidden="true" className="h-px" />}
                  <div ref={browseMoreRef} className="py-6 text-center text-xs text-gray-400" aria-live="polite">
                    {products.length}{!hasQuery && browse.hasNextPage ? "+" : ""} {products.length === 1 ? "result" : "results"}
                    {hasQuery && !semanticActive && " · keyword match only"}
                    {!hasQuery && browse.isFetchingNextPage && " · loading more"}
                  </div>
                </>
              )}
          </div>
          </div>
        )}
      </main>
      <BuyerFooter />

      {/* The phone's filters (components/filters/FilterPanels.tsx) */}
      <FilterSheet
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        subtitle={refining}
        facets={sheetFacets}
        selections={picks}
        onToggle={toggleFacet}
        onRange={setRange}
        onClear={clearFilters}
        resultCount={products.length}
      />

      {/* Quick RFQ (from interleaved Submit Requirement cards) */}
      <QuickRfqModal isOpen={quickRfqOpen} onClose={() => setQuickRfqOpen(false)} />

      {/* Video Close-Ups reel viewer */}
      <VideoCloseUpsViewer
        videos={relatedVideos}
        initialIndex={videoStartIndex}
        isOpen={videoViewerOpen}
        onClose={() => setVideoViewerOpen(false)}
      />

      <MobileBottomNav />
      <ToTopButton />
    </div>
  );
};

export default SearchResults;
