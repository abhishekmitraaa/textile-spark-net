import { ConvertedPriceNote } from "@/components/buyer/ConvertedPriceNote";
import { useOverlayState } from "@/hooks/useBackCloses";
import { useReviewSignIn } from "@/hooks/useReviewSignIn";
import StoreHeroBackground, { STORE_HERO_BOX } from "@/components/StoreHeroBackground";
import { useDisplayCurrency } from "@/contexts/DisplayCurrencyContext";
import { useEffect, useMemo, useState } from "react";
import { CardSpecs } from "@/components/buyer/CardSpecs";
import { Link, useNavigate, useParams } from "react-router-dom";
import { supportChatHref } from "@/lib/supportContact";
import { StoreMoreButton } from "@/components/vendor/storeMoreButton";
import { m as motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { entrance } from "@/lib/entrance";
import { useAfterFirstPaint } from "@/hooks/useAfterFirstPaint";
import { toast } from "@/lib/toast";
import { MobileBottomNav } from "@/components/layout/MobileBottomNav";
import { ShareSheet, VideoCloseUpsViewer, WriteReviewModal } from "@/components/buyer/LazyModals";
import { openSaveModal, useSaved } from "@/lib/savedStore";
import { useVendorProfile } from "@/lib/queries/vendor";
import { useVendorCatalogues, catalogueDownload } from "@/lib/queries/catalogues";
import { useVendorReviews, useReviewMutations } from "@/lib/queries/reviews";
import { useFollowing } from "@/lib/queries/follows";
import {
  useCallVendor, useContactGate, useVendorContact, useRevealVendorContact,
  CONTACT_REFUSAL_COPY, toastBlock, type VendorContactResult,
} from "@/lib/queries/calls";
import { errorMessage } from "@/lib/errorMessage";
import { memberSinceLabel } from "@/lib/memberSince";
import { messaging } from "@/lib/messaging";
import { logEngagement, consumeNavSource, unmarkedSource } from "@/lib/queries/engagement";
import { useAuth } from "@/contexts/AuthContext";
import { useDragScroll } from "@/hooks/useDragScroll";
import { cn } from "@/lib/utils";
import type { Gender as SavedGender } from "@/lib/listingProducts";
import {
  ArrowLeft, MapPin, Phone, MessageCircle, X, Check, SlidersHorizontal,
  Bookmark, BookmarkCheck, Star, ChevronDown, Users, Globe,
  Search, ArrowUpDown, Plus, Grid2X2, Grid3X3, Play, Factory, Send,
  FileText, Download, LogIn, Crown, Share2,
} from "lucide-react";
import trustedSeal from "@/assets/Trustedseal.png";
import { useCategoryPicture } from "@/hooks/useCategoryPicture";
import { tileForSellerSub } from "@/lib/categoryPicture";
import { categoryTileSlot } from "@/lib/categoryImageSlots";
import InternationalSupplierTag from "@/components/buyer/InternationalSupplierTag";
import { useCountryName } from "@/hooks/useCountryName";
import { useLang } from "@/lib/i18n";
import { ReportReviewButton } from "@/components/reviews/ReportReviewButton";
import CardLinkOverlay, { ABOVE_CARD_LINK } from "@/components/buyer/CardLinkOverlay";
import { useStepBack } from "@/hooks/useStepBack";
import { useUrlState } from "@/hooks/useUrlState";
import { useSavedVendors, useToggleSavedVendor } from "@/lib/queries/savedVendors";
import { SampleListingNotice } from "@/components/buyer/SampleProfile";
import { ThumbImg } from "@/components/buyer/CardPhotos";
import { SealTierChip } from "@/components/buyer/SealTierChip";
import { RatingChip } from "@/components/buyer/RatingChip";
import { usePageMeta } from "@/lib/pageMeta";
import { useSampleVendorCheck } from "@/lib/samples";
import { clip } from "@/lib/seo";
import { useListingFilters, type Picks } from "@/hooks/useListingFilters";
import { AppliedFilters, FilterSheet, TypeChips } from "@/components/filters/FilterPanels";
import { byPrice } from "@/lib/currency";

// === Animation constants (project convention) ===
const E = [0.23, 1, 0.32, 1] as [number, number, number, number];
const TAP = { scale: 0.97 };
const TAP_T = { duration: 0.13, ease: E };
// The store's Follow / Chat / Call Now buttons: at least 48 px tall, the type stepping up with the phone's width so
// "Unfollow" and "Call Now" sit on one line from a 320 px phone up; a longer Hindi or Gujarati label wraps inside
// its box instead of running past it.
const STORE_ACTION =
  "flex min-h-12 min-w-0 items-center justify-center gap-1 rounded-xl px-1.5 py-1 text-center text-[13px] font-bold leading-tight transition-colors min-[360px]:gap-1.5 min-[360px]:text-sm min-[400px]:text-[15px] sm:text-base";
const STORE_ACTION_ICON = "h-4 w-4 shrink-0 min-[400px]:h-[18px] min-[400px]:w-[18px]";
const page = { hidden: {}, show: { transition: { staggerChildren: 0.06, delayChildren: 0.03 } } };
const section = { hidden: { opacity: 0, y: 18 }, show: { opacity: 1, y: 0, transition: { ease: E, duration: 0.38 } } };
const listContainer = { show: { transition: { staggerChildren: 0.05 } } };
const listItem = { hidden: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0, transition: { ease: E, duration: 0.26 } } };

// ─────────────────────────────────────────────────────────────
// DATA. Everything on this page is the seller's own: identity, contact and business details from their row (a field
// they left empty isn't shown; Mitra, 2026-12-22), the category tiles from their live listings (2026-10-17), and since 2026-11-13 the premises
// photos Cosora approved and the business categories they registered with. The stock factory pictures and the
// invented "Sells" list that every store used to show are gone.
// ─────────────────────────────────────────────────────────────

const capacityOptions = [
  { key: "Small-batch", desc: "Small-batch manufacturers (10–200 pcs per design)" },
  { key: "Medium", desc: "Medium-scale manufacturers (200–5,000 pcs)" },
  { key: "Large", desc: "Large-scale mass manufacturers (5,000–1 lakh+)" },
  { key: "Export-grade", desc: "Export-grade manufacturers (international compliance)" },
];
// Which tiers this vendor operates at (read-only for buyers)

// The listings' gender as the filters write it (Men, Women, Kids, Unisex; blank for none). Deliberately NOT called
// `Gender`: the saved-items store has its own lowercase `Gender` union, and two types with one name is exactly how a
// "Unisex" ended up being asserted into a union containing "unisex". Convert at the boundary (see toSavePayload).
type GenderFilter = string;

// One seller's store: its rating, seal and location are the same on every listing, so they filter nothing.
const STORE_SKIP = ["supplier", "rating", "verified"] as const;
// The store's orders. "" is the store's own (newest first).
const STORE_SORTS = ["", "price-asc", "price-desc", "sold", "rating"] as const;
type StoreSort = (typeof STORE_SORTS)[number];

// ─────────────────────────────────────────────────────────────
// MAIN
// ─────────────────────────────────────────────────────────────
const VendorProfile = () => {
  const lang = useLang();
  const { showText } = useDisplayCurrency();
  const navigate = useNavigate();
  const goBack = useStepBack("/home/new-arrivals");
  const { id } = useParams();
  const reduced = useReducedMotion();
  const saved = useSaved();
  const videosDrag = useDragScroll<HTMLDivElement>();

  const [detailsOpen, setDetailsOpen] = useState(true);
  const [gridCols, setGridCols] = useState<2 | 3>(2);
  const [videoViewerOpen, setVideoViewerOpen] = useState(false);
  const [videoStartIndex, setVideoStartIndex] = useState(0);
  // The store's search and filters live in the address, so Back to the store keeps them (2026-11-19, review M-30).
  const [productSearch, setProductSearch] = useUrlState<string>("q", "");
  // A "Brand's Categories" tile, picked: the store's items narrowed to it (its slot).
  const [categoryParam, setCategoryParam] = useUrlState<string>("cat", "");
  const categoryFilter: string | null = categoryParam || null;
  const setCategoryFilter = (slot: string | null) => setCategoryParam(slot ?? "");
  // An old link's ?gender= is the Gender filter's pick (the filters moved to ?f= on 2026-12-23).
  const [legacyGender] = useUrlState<string>("gender", "", ["", "Men", "Women", "Kids", "Unisex"]);
  const legacyPicks = useMemo<Picks | undefined>(() => (legacyGender ? { gender: [legacyGender] } : undefined), [legacyGender]);
  const [sortKey, setSortKey] = useUrlState<StoreSort>("sort", "", STORE_SORTS);
  const [filtersOpen, setFiltersOpen] = useOverlayState();
  const [stuck, setStuck] = useState(false);
  const [reviewOpen, setReviewOpen] = useOverlayState();
  const [shareOpen, setShareOpen] = useOverlayState();

  const vendorId = id ?? "1";
  const chatHref = `/chats/${vendorId}`;

  // Real vendor identity + catalogue + reels.
  const { data: vendor, isPending: vendorPending, isError: vendorFailed, refetch: refetchVendor } = useVendorProfile(id);
  const below = useAfterFirstPaint(Boolean(vendor));
  const storeCountry = useCountryName(vendor?.countryCode, lang);
  // The resolved vendor_profiles id, never the route param: a slug would only
  // fail on the uuid cast (the same rule as the submit below; review L-35: a bad
  // address sent the catalogue read twice, 400 both times).
  const { data: catalogues = [] } = useVendorCatalogues(vendor?.id);
  const { data: reviewData } = useVendorReviews(vendor?.id);
  const { submit: submitReview } = useReviewMutations();
  const { user } = useAuth();
  const [showAllReviews, setShowAllReviews] = useState(false);
  const { allBrands: brands, follow, unfollow } = useFollowing();
  const callVendor = useCallVendor();
  // Same moderation rule the Call Now buttons run on click, resolved up front
  // so the contact card can decide whether it may render at all. Two
  // independent checks by design — neither can go stale against the other.
  const { loading: contactLoading, blocked: contactBlocked } = useContactGate(vendor?.id);
  // The single answer to "may this viewer see a way to reach this vendor?",
  // resolved once and consumed by both the Contact Details card and the
  // Website Address row further down. Unresolved counts as NOT visible — the
  // whole point is never to paint a contact channel and take it back.
  const contactVisible = Boolean(user) && !contactLoading && !contactBlocked;
  // The vendor's phone and WhatsApp are private (admin completion Phase 4).
  // call_vendor_contact() reveals them on request ("Show phone number", Call Now),
  // applying the same rule in the database and limiting how many
  // sellers' numbers one account opens. Nothing is revealed on page load, so
  // browsing sellers never uses up that limit.
  const { numbers, refusal: numbersRefusal, failed: numbersFailed, revealing, reveal } = useVendorContact(vendorId);
  const following = brands.find((b) => b.id === vendorId)?.isFollowing ?? false;
  const toggleFollow = () => (following ? unfollow(vendorId) : follow(vendorId));

  const brandName = vendor?.brandName ?? "";

  // Saved sellers (Mitra, 2026-11-19, review M-16: the bookmark changed colour and saved nothing). By the resolved
  // vendor_profiles id, never the route param (it can be a slug).
  const { vendors: savedVendors } = useSavedVendors();
  const toggleSavedVendor = useToggleSavedVendor();
  const pageSaved = Boolean(vendor?.id && savedVendors.some((v) => v.id === vendor.id));
  const [savingVendor, setSavingVendor] = useState(false);
  const toggleSaveVendor = async () => {
    if (!vendor?.id || savingVendor) return;
    setSavingVendor(true);
    try {
      await toggleSavedVendor(vendor.id, !pageSaved, brandName);
    } finally {
      setSavingVendor(false);
    }
  };

  const vendorLocation = [vendor?.city, vendor?.country].filter(Boolean).join(", ");
  // What a search result and a link preview say about this store (buyer check, 2026-12-22): the seller's own words.
  // A sample store goes before launch, so it stays out of search.
  const isSample = useSampleVendorCheck(vendor?.id);
  usePageMeta(!vendor
    ? (vendorPending && id ? null : { title: "Seller not found | Cosora", index: false, canonical: null })
    : {
        title: `${clip([brandName, vendor.city].filter(Boolean).join(", "), 60)} | Cosora`,
        description: clip([
          vendor.businessType, vendorLocation, vendor.categories.slice(0, 4).join(", "),
          vendor.about?.trim() || `See ${brandName}'s products and ask for a quote on Cosora.`,
        ].filter(Boolean).join(" · "), 155),
        index: isSample !== true,
        canonical: isSample === true ? null : `https://www.cosora.in/vendor/${vendor.id}`,
      });
  // The vendor's own words, or nothing. This used to be an invented paragraph
  // about T-shirts, sweaters and hospital uniforms, the same for every vendor.
  const aboutText = vendor?.about?.trim() || null;
  const fmtCount = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k` : String(n));

  // The vendor's own details; one they left empty has no row (Mitra, 2026-12-22: a list of "Not provided" says nothing
  // about the seller). Every one of these used to fall
  // back to a demo value (an owner, a phone, an email, a Gwalior street address, a
  // GSTIN and a PAN that belonged to no one), so a buyer could call a number or
  // trust a tax id that wasn't this seller's (securityflags.md, 2026-09-11). The
  // PAN, email and street address are private now and are not shown at all.
  const ownerName = vendor?.ownerName?.trim() || null;
  const place = [vendor?.city, vendor?.state, vendor?.country].filter(Boolean).join(", ");
  const websiteValue = vendor?.website?.trim() || null;
  const detailRowsResolved = [
    { label: "Business Type", value: vendor?.businessType?.trim() },
    { label: "Owner", value: ownerName },
    { label: "Total Number of Employees", value: vendor?.employeeCount?.trim() },
    { label: "Year of Establishment", value: vendor?.yearEstablished ? String(vendor.yearEstablished) : null },
    { label: "Cosora Member Since", value: memberSinceLabel(vendor?.createdAt) },
    { label: "Annual Turnover", value: vendor?.annualTurnover?.trim() },
    { label: "GST", value: vendor?.gstin?.trim() },
    { label: "CIN", value: vendor?.cin?.trim() },
  ].filter((r) => r.value);

  // Real reviews only (Master Prompt 8, Phase 2). A vendor with none shows
  // none. This used to fall back to the vendor_profiles aggregate — seed data
  // on four vendors, 4,800 "reviews" against 0 rows — then to 4.5 / 26 and a
  // made-up 90/5/0/0/15 breakdown, "so the section still looks alive".
  const hasRealReviews = (reviewData?.count ?? 0) > 0;
  const reviewAvg = hasRealReviews ? reviewData!.avg : 0;
  const reviewCount = hasRealReviews ? reviewData!.count : 0;
  const reviewBreakdown = hasRealReviews
    ? reviewData!.breakdown.map((b) => ({ stars: b.stars, percent: b.percent }))
    : [];
  const reviewList = reviewData?.reviews ?? [];
  const visibleReviews = showAllReviews ? reviewList : reviewList.slice(0, 3);
  // Reviews can only be written against a real vendor_profiles row. Mock/demo
  // vendor pages (slug ids) have no such row, so the CTA is hidden rather than
  // offering an action whose insert can only fail.
  // A seller can't review their own store (guard_review_write refuses it), so
  // the CTA is hidden on it rather than offered and refused.
  // Any buyer can review any seller, sample stores included (2026-12-03).
  const canReview = Boolean(vendor?.id) && vendor?.id !== user?.id;
  const writeReview = useReviewSignIn();
  const myReview = reviewList.find((r) => r.buyerId && r.buyerId === user?.id);
  const fmtReviewDate = (iso: string) =>
    new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

  // Vendor's real live products mapped to this page's compact card shape.
  const vpProducts = useMemo(
    () =>
      (vendor?.products ?? []).map((p) => ({
        id: p.id,
        name: p.name,
        price: p.price,
        priceValue: p.priceValue,
        moq: p.moq,
        views: p.views,
        location: p.location,
        // The /categories tile this listing belongs to, for "Brand's Categories" and its filter.
        categorySlot: (() => { const t = tileForSellerSub(p.categoryName); return t ? categoryTileSlot(t.topId, t.subLabel) : null; })(),
        fabric: p.fabric,
        gsm: p.gsm,
        fit: p.fitType,
        rating: p.rating,
        reviews: p.enquiries,
        enquiriesNum: p.enquiriesNum,
        gender: (p.gender as GenderFilter),
        image: p.image,
      })),
    [vendor],
  );
  const recommendationsList = useMemo(() => vpProducts.slice(0, 6), [vpProducts]);

  /**
   * What to hand `openSaveModal`.
   *
   * The card view-model above carries `reviews: p.enquiries` — a COMPACT
   * DISPLAY STRING of the enquiry count ("1.6k"), not a review count and not a
   * number. `SavedProduct.reviews` is a numeric review count, so spreading the
   * card straight in was a type error and would have saved an enquiry figure
   * under a reviews label. This drops it and lets savedStore default it to 0,
   * because a vendor-page card genuinely does not carry a review count.
   */
  const toSavePayload = (product: (typeof vpProducts)[number]) => {
    const { reviews: _formattedEnquiries, gender, ...rest } = product;
    return {
      ...rest,
      // Capitalised filter vocabulary → the lowercase union savedStore stores,
      // the same normalisation savedStore does at its other entry point.
      gender: gender.toLowerCase() as SavedGender,
      moq: `MOQ: ${product.moq}`,
      manufacturer: brandName,
    };
  };
  // Videos are this vendor's own or nothing — the section below hides itself on
  // an empty list. The old demo fallback was a correctness bug, not just a
  // cosmetic one: a real vendor with no videos rendered seven OTHER brands'
  // sample clips inside their profile, and the viewer's Call Now button then
  // fired callVendor() with the mock vendorId ("v5"), so the buyer both saw
  // content misattributed to a named business and dialled the wrong supplier.
  const vendorVideos = vendor?.videos ?? [];
  // The vendor's own live catalogues, or none: the section hides itself. Three demo catalogues
  // used to stand in for every vendor without one, and their "View catalogue" went nowhere (2026-10-14).
  const catalogueList = catalogues;

  // A store visit, once per store per browser session, as a listing view is (2026-12-12, analytics test plan): the
  // store page never recorded one, so Seller Analytics counted store visits only when they came from an ad. An ad tap
  // records its own visit (source 'ad') before it navigates, so a visit it marked isn't recorded twice. The database
  // leaves out the seller's own store and counts one visit a minute.
  useEffect(() => {
    if (!vendor?.id) return;
    const key = `cosora.store-visited.${vendor.id}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      return;
    }
    const marked = consumeNavSource();
    if (marked === "ad") return;
    void logEngagement({ eventType: "profile_view", vendorId: vendor.id, source: marked ?? unmarkedSource() });
  }, [vendor?.id]);

  // Scroll-aware sticky header (appears after the hero scrolls away)
  useEffect(() => {
    const onScroll = () => setStuck(window.scrollY > 220);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // The store's filters (filters plan 2026-12-23): the kinds it sells ("Type"), and the questions of those kinds, Gender,
  // Price, Colour, Size …, from its listings, as Search Results has them (hooks/useListingFilters.ts).
  const productIds = useMemo(() => vpProducts.map((p) => p.id), [vpProducts]);
  const storeFilters = useListingFilters({ ids: productIds, exclude: STORE_SKIP, initial: legacyPicks });
  const typeFacet = storeFilters.facets.find((f) => f.id === "category");
  const filteredProducts = useMemo(() => {
    let list = vpProducts.filter((p) => !productSearch || p.name.toLowerCase().includes(productSearch.toLowerCase()));
    list = list.filter((p) => storeFilters.matches(p.id));
    if (categoryFilter) list = list.filter((p) => p.categorySlot === categoryFilter);
    if (sortKey === "rating") list = [...list].sort((a, b) => b.rating - a.rating);
    // The count itself: "1.6k" read with parseInt was 1 (review L-27).
    else if (sortKey === "sold") list = [...list].sort((a, b) => b.enquiriesNum - a.enquiriesNum);
    else if (sortKey === "price-asc") list = [...list].sort(byPrice(1));
    else if (sortKey === "price-desc") list = [...list].sort(byPrice(-1));
    return list;
  }, [vpProducts, productSearch, storeFilters, sortKey, categoryFilter]);
  const narrowed = Boolean(productSearch || categoryFilter || storeFilters.active);

  // "Brand's Categories" (2026-10-17, Mitra: a category's picture is the same everywhere and follows the admin).
  // It used to be six bundled cut-outs (T-Shirt, Denim, Printing…) on every store, whatever it sold. Now the
  // categories of this seller's live listings, most listings first, each with its /categories picture.
  const categoryPics = useCategoryPicture();
  const storeCategories = useMemo(() => {
    const by = new Map<string, { slot: string; topId: string; label: string; count: number }>();
    for (const p of vendor?.products ?? []) {
      const t = tileForSellerSub(p.categoryName);
      if (!t) continue;
      const slot = categoryTileSlot(t.topId, t.subLabel);
      const hit = by.get(slot);
      if (hit) hit.count += 1;
      else by.set(slot, { slot, topId: t.topId, label: t.subLabel, count: 1 });
    }
    return [...by.values()].sort((a, b) => b.count - a.count);
  }, [vendor?.products]);

  // Loading, failed and not found are states of their own. All three used to
  // render a complete invented seller ("CARAMEL", 7,333 followers, a trust seal,
  // a phone number, a GSTIN and a PAN) that belonged to no one.
  if (!vendor) {
    const loading = vendorPending && Boolean(id);
    return (
      <div className="min-h-screen bg-gray-50">
        <div className="max-w-2xl lg:max-w-5xl mx-auto px-3 lg:px-4 pt-3 pb-24 space-y-3">
          <button onClick={goBack} aria-label="Back"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-gray-700 shadow-sm hover:bg-gray-100 transition-colors">
            <ArrowLeft className="h-4 w-4" />
          </button>
          {loading ? (
            <div aria-hidden="true" className="space-y-3">
              <div className="h-52 sm:h-60 animate-pulse rounded-2xl bg-gray-200" />
              <div className="h-24 animate-pulse rounded-2xl bg-gray-200" />
              <div className="h-40 animate-pulse rounded-2xl bg-gray-200" />
            </div>
          ) : (
            <div className="rounded-2xl border border-gray-200 bg-white px-6 py-10 text-center">
              <p className="text-base font-bold text-gray-900">
                {vendorFailed ? "Couldn't load this seller's page" : "Seller not found"}
              </p>
              <p className="mx-auto mt-1 max-w-sm text-sm text-gray-500">
                {vendorFailed
                  ? "Check your connection and try again."
                  : "This seller's page doesn't exist or is no longer available."}
              </p>
              <motion.button whileTap={TAP} transition={TAP_T}
                onClick={() => (vendorFailed ? void refetchVendor() : navigate("/home/new-arrivals"))}
                className="mt-5 rounded-xl bg-brand-buyer px-5 py-2.5 text-sm font-bold text-white hover:bg-brand-buyer/90">
                {vendorFailed ? "Try again" : "Browse new arrivals"}
              </motion.button>
            </div>
          )}
        </div>
        <MobileBottomNav />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* ── Scroll-aware sticky header ── */}
      <AnimatePresence>
        {stuck && (
          <motion.div
            initial={{ y: -48, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -48, opacity: 0 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            className="fixed top-0 inset-x-0 z-40 bg-white/95 backdrop-blur border-b border-gray-100"
          >
            <div className="max-w-2xl lg:max-w-5xl mx-auto flex items-center gap-3 px-4 py-2.5">
              <button onClick={goBack} aria-label="Back"><ArrowLeft className="w-5 h-5 text-gray-700" /></button>
              <h2 className="flex-1 text-base font-extrabold tracking-wide text-gray-900 truncate">{brandName}</h2>
              <button onClick={() => setShareOpen(true)} aria-label="Share" className="p-1">
                <Share2 className="w-5 h-5 text-gray-500" />
              </button>
              <button onClick={() => void toggleSaveVendor()} disabled={savingVendor} aria-pressed={pageSaved}
                aria-label={pageSaved ? "Remove seller from My Saves" : "Save seller to My Saves"} className="p-1">
                {pageSaved ? <BookmarkCheck className="w-5 h-5 text-brand-buyer fill-brand-buyer/15" /> : <Bookmark className="w-5 h-5 text-gray-500" />}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.div
        className="max-w-2xl lg:max-w-5xl mx-auto px-3 lg:px-4 pt-3 pb-24 space-y-3"
        variants={reduced ? {} : page} initial={entrance()} animate="show"
      >
        {/* ══ HERO ══ */}
        <motion.section variants={section} className="rounded-2xl overflow-hidden relative">
          <div className={STORE_HERO_BOX} data-testid="store-hero">
            {/* The seller's banner, or the drawn default (2026-10-17: the old default overflowed on phones). */}
            <StoreHeroBackground bannerUrl={vendor.bannerUrl} brandName={brandName} tone="buyer" />

            {/* Back button — top left */}
            <button onClick={goBack} aria-label="Back"
              className="absolute left-3 top-3 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-black/30 text-white backdrop-blur hover:bg-black/45 transition-colors">
              <ArrowLeft className="h-4 w-4" />
            </button>

            {/* Top right, in one row level with Back: the TrustedSEAL (verified vendors only), then the
                3-dot menu. The menu used to sit at a fixed top-14, the slot under the seal, so on a page
                without a seal it hung below Back with a gap above it (2026-10-14). */}
            <div className="absolute right-3 top-3 z-10 flex items-center gap-2">
            {vendor.isVerified && (
              // h-8, the buttons' height, so the menu sits exactly level with Back with or without a seal.
              <img src={trustedSeal} alt="TrustedSEAL" className="h-8 w-auto drop-shadow" />
            )}
            {/* Share, beside the menu and not a fourth main button (Mitra, 2026-12-22 and 2026-11-28). */}
            <button onClick={() => setShareOpen(true)} aria-label="Share" data-testid="store-share"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-black/30 text-white backdrop-blur hover:bg-black/45 transition-colors">
              <Share2 className="h-4 w-4" />
            </button>
            {/* 3-dot menu: report this seller (2026-10-02; the button had no action before).
                The report names this account, so a confirmed finding can say whose it was. */}
            <StoreMoreButton vendorId={vendorId} />
            </div>

            {/* Info — bottom left */}
            <div className="absolute bottom-0 left-0 right-0 px-4 pb-4 z-10">
              <h1 className="line-clamp-2 break-words pr-2 text-xl sm:text-2xl font-extrabold text-white tracking-wide leading-tight">{brandName}</h1>
              <div className="flex min-h-[1rem] items-center gap-1 mt-0.5 mb-2">
                {vendorLocation && (
                  <>
                    <MapPin className="h-3 w-3 text-white/80 shrink-0" />
                    <span className="text-xs text-white/80">{vendorLocation}</span>
                  </>
                )}
              </div>
              <div className="flex items-center gap-6 mb-1">
                <div>
                  <p className="text-[10px] text-white/70 uppercase tracking-wider leading-none">Followers</p>
                  <p className="text-lg font-bold text-white leading-tight">{fmtCount(vendor.followers)}</p>
                </div>
                <div>
                  <p className="text-[10px] text-white/70 uppercase tracking-wider leading-none">All Items</p>
                  <p className="text-lg font-bold text-white leading-tight">{vendor.liveCount}</p>
                </div>
              </div>
              {/* Wraps on a phone: the International label would otherwise squeeze the business type onto two lines. */}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                {vendor.businessType && <p className="text-xs text-white/80 font-medium">{vendor.businessType}</p>}
                <InternationalSupplierTag countryCode={vendor.countryCode} countryName={storeCountry}
                  className="bg-white/20 px-2 text-[10px] font-bold text-white backdrop-blur" />
                {/* The seller's paid plan in force (public, Mitra 2026-11-29). Free and lapsed plans show nothing. */}
                {vendor.planName && (
                  <span data-testid="store-plan" className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur">
                    <Crown className="h-3 w-3" /> <span><span>Plan</span>: <span>{vendor.planName}</span></span>
                  </span>
                )}
                <SealTierChip tier={vendor.sealTier} />                {vendor?.international && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur">
                    <Globe className="h-3 w-3" /> International-ready
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Action buttons (Follow / Chat / Call Now). The WhatsApp button is gone (2026-11-28, Mitra: "there
              should not be any WhatsApp button"): with four in a row the labels ran past their boxes on a phone.
              The three left share its room: taller, larger type, one line each. */}
          <div className="bg-white px-3 py-3 grid gap-2 grid-cols-3">
            <motion.button whileTap={TAP} transition={TAP_T} onClick={toggleFollow}
              className={cn(STORE_ACTION, following ? "bg-gray-100 text-gray-700 hover:bg-gray-200" : "bg-brand-buyer/10 text-brand-buyer hover:bg-brand-buyer/15")}>
              {following ? <X className={STORE_ACTION_ICON} /> : <Plus className={STORE_ACTION_ICON} />}
              {following ? "Unfollow" : "Follow"}
            </motion.button>
            <motion.button whileTap={TAP} transition={TAP_T} onClick={() => navigate(chatHref)}
              className={cn(STORE_ACTION, "border border-gray-200 text-gray-700 hover:border-gray-300")}>
              <MessageCircle className={STORE_ACTION_ICON} /> Chat
            </motion.button>
            <motion.button whileTap={TAP} transition={TAP_T} onClick={() => callVendor(vendorId, brandName)}
              className={cn(STORE_ACTION, "bg-brand-buyer text-white hover:bg-brand-buyer/90")}>
              <Phone className={STORE_ACTION_ICON} /> Call Now
            </motion.button>
          </div>
        </motion.section>

        {/* A sample store says so (2026-11-24). */}
        <SampleListingNotice vendorId={vendorId} kind="store" />

        {/* ══ ABOUT US ══ */}
        <motion.section variants={section} className="rounded-2xl border border-gray-200 bg-white p-4">
          <h2 className="text-sm font-bold text-gray-900 mb-2">About Us</h2>
          {aboutText ? (
            <p className="text-sm text-gray-600 leading-relaxed">{aboutText}</p>
          ) : (
            <p className="text-sm text-gray-400">This seller hasn't added a description yet.</p>
          )}
        </motion.section>

        {/* ══ CONTACT DETAILS ══ */}
        {/* Gated on exactly the same rule as calling (useCallVendor → callGate).
            A phone number printed on the page is as much of a leak as a dial
            button, so locking the chat has to close both or it closes neither.
            The number itself is private and is revealed on request by
            call_vendor_contact(), which applies the rule in the database. */}
        <motion.section variants={section} className="rounded-2xl border border-gray-200 bg-white p-4">
          <h2 className="text-sm font-bold text-gray-900 mb-3">Contact Details</h2>
          {!user ? (
            <div className="py-2 text-center">
              <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-brand-buyer/10">
                <LogIn className="h-5 w-5 text-brand-buyer" />
              </div>
              <p className="text-sm font-bold text-gray-900">Sign in to see contact details</p>
              <p className="mx-auto mt-1 max-w-xs text-xs text-gray-500">
                Phone and WhatsApp numbers are shared with signed-in Cosora accounts.
              </p>
              <motion.button whileTap={TAP} transition={TAP_T} onClick={() => navigate("/login")}
                className="mt-4 rounded-xl bg-brand-buyer px-5 py-2.5 text-sm font-bold text-white hover:bg-brand-buyer/90">
                Sign in
              </motion.button>
            </div>
          ) : contactLoading ? (
            /* Skeleton, never the real rows, while the gate resolves. */
            <div className="divide-y divide-gray-100" aria-hidden="true">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className={cn("flex items-center gap-3", i === 0 ? "pb-3" : "py-3 last:pb-0")}>
                  <div className="h-4 w-4 shrink-0 animate-pulse rounded bg-gray-200" />
                  <div className="h-3 flex-1 animate-pulse rounded bg-gray-200" style={{ maxWidth: `${72 - i * 8}%` }} />
                </div>
              ))}
            </div>
          ) : contactBlocked ? (
            /* callGate's own wording, verbatim, so the reason a buyer reads here
               is the same sentence the Call Now button gives them. */
            <div className="rounded-xl bg-amber-50 px-3 py-3">
              <p className="text-sm font-semibold text-amber-900">{contactBlocked.title}</p>
              {contactBlocked.support && (
                <Link to={supportChatHref({ category: "account" })} className="mt-1 inline-block text-xs font-semibold text-amber-900 underline">Contact support</Link>
              )}
              {contactBlocked.description && (
                <p className="mt-0.5 text-xs text-amber-800">{contactBlocked.description}</p>
              )}
            </div>
          ) : (
            <div className="divide-y divide-gray-100">
              {!ownerName && !place && !vendor.hasPhone && !websiteValue && (
                <p className="text-sm text-gray-500">This seller hasn't added contact details yet. Tap Chat to ask.</p>
              )}
              {ownerName && <div className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                <Users className="h-4 w-4 text-gray-400 shrink-0 mt-0.5" />
                <span className="text-sm text-gray-700">{ownerName}</span>
              </div>}
              {place && <div className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                <MapPin className="h-4 w-4 text-gray-400 shrink-0 mt-0.5" />
                <span className="text-sm text-gray-700">{place}</span>
              </div>}
              {vendor.hasPhone && <div className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                <Phone className="h-4 w-4 text-gray-400 shrink-0 mt-0.5" />
                {numbers ? (
                  <span data-clarity-mask="True" className="text-sm text-gray-700">{numbers.phone || "Not provided"}</span>
                ) : numbersRefusal ? (
                  <div className="rounded-lg bg-amber-50 px-2.5 py-2">
                    <p className="text-sm font-semibold text-amber-900">{CONTACT_REFUSAL_COPY[numbersRefusal].title}</p>
                    {CONTACT_REFUSAL_COPY[numbersRefusal].description && (
                      <p className="mt-0.5 text-xs text-amber-800">{CONTACT_REFUSAL_COPY[numbersRefusal].description}</p>
                    )}
                    {CONTACT_REFUSAL_COPY[numbersRefusal].support && (
                      <Link to={supportChatHref({ category: "account" })} className="mt-1 inline-block text-xs font-semibold text-amber-900 underline">Contact support</Link>
                    )}
                  </div>
                ) : (
                  <div>
                    <button onClick={reveal} disabled={revealing}
                      className="text-sm font-semibold text-brand-buyer hover:underline disabled:opacity-60">
                      {revealing ? "Loading…" : "Show phone number"}
                    </button>
                    {numbersFailed && !revealing && (
                      <p className="mt-0.5 text-xs text-red-600">Couldn't load the number. Try again.</p>
                    )}
                  </div>
                )}
              </div>}
              {websiteValue && <div className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                <Globe className="h-4 w-4 text-gray-400 shrink-0 mt-0.5" />
                <span className="text-sm text-gray-700 break-all">{websiteValue}</span>
              </div>}
            </div>
          )}
        </motion.section>

        {/* Below the first screen: drawn right after it (phone speed, 2026-12-01). */}
        {below && <>
        {/* ══ REVIEWS & RATINGS ══ */}
        <motion.section variants={section} className="rounded-2xl border border-gray-200 bg-white p-4">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-gray-900">Reviews and Ratings</h2>
            {canReview && (
              <motion.button whileTap={TAP} transition={TAP_T} onClick={() => writeReview(() => setReviewOpen(true))}
                className="rounded-full bg-brand-buyer px-3 py-1.5 text-xs font-bold text-white hover:bg-brand-buyer/90 transition-colors">
                {myReview ? "Edit your Review" : "Write a Review"}
              </motion.button>
            )}
          </div>

          <div className="flex items-center gap-4 mb-5">
            <div className="text-center">
              <span className="text-4xl font-extrabold text-gray-900">{hasRealReviews ? reviewAvg.toFixed(1) : "–"}</span>
              {hasRealReviews && <span className="text-base text-gray-400">/5</span>}
            </div>
            <div>
              <div className="flex items-center gap-0.5 mb-0.5">
                {[1, 2, 3, 4, 5].map((i) => (
                  <Star key={i} className={cn("h-5 w-5", i <= Math.round(reviewAvg) ? "text-yellow-400 fill-yellow-400" : "text-gray-200 fill-gray-200")} />
                ))}
              </div>
              <p className="text-xs text-gray-400">
                {hasRealReviews
                  ? `Reviewed by ${reviewCount.toLocaleString("en-IN")} ${reviewCount === 1 ? "User" : "Users"}`
                  : "No reviews yet"}
              </p>
            </div>
          </div>

          <motion.div variants={listContainer} className="space-y-2.5">
            {reviewBreakdown.map((row) => (
              <motion.div variants={listItem} key={row.stars} className="flex items-center gap-3">
                <span className="w-12 text-xs text-gray-500 shrink-0 text-right">{row.stars} Star</span>
                <div className="flex-1 h-2 bg-gray-100 rounded-full overflow-hidden">
                  <motion.div className="h-full rounded-full bg-brand-buyer"
                    initial={reduced ? false : { width: 0 }} whileInView={{ width: `${row.percent}%` }} viewport={{ once: true }} transition={{ duration: 0.6, ease: E }} />
                </div>
                <span className="w-8 text-right text-xs text-gray-500 shrink-0">{row.percent}%</span>
              </motion.div>
            ))}
          </motion.div>

          {/* Real review list */}
          {reviewList.length > 0 && (
            <div className="mt-5 space-y-3 border-t border-gray-100 pt-4">
              {visibleReviews.map((r) => (
                <div key={r.id} className="rounded-xl bg-gray-50/70 p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-buyer/10 text-[11px] font-bold text-brand-buyer">
                        {r.reviewerName.split(" ").map((n) => n[0]).join("").slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-gray-900">{r.reviewerName}</p>
                        {r.reviewerCompany && <p className="truncate text-[11px] text-gray-400">{r.reviewerCompany}</p>}
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-0.5 shrink-0">
                      <div className="flex gap-0.5">
                        {[1, 2, 3, 4, 5].map((i) => (
                          <Star key={i} className={cn("h-3 w-3", i <= r.rating ? "text-yellow-400 fill-yellow-400" : "text-gray-200 fill-gray-200")} />
                        ))}
                      </div>
                      <span className="text-[10px] text-gray-400">{fmtReviewDate(r.createdAt)}</span>
                    </div>
                  </div>
                  {r.body && <p data-no-translate className="mt-2 text-sm leading-relaxed text-gray-600">{r.body}</p>}
                  <div className="mt-1.5 flex justify-end empty:hidden">
                    <ReportReviewButton kind="store" reviewId={r.id} authorId={r.buyerId} />
                  </div>
                  {r.replyBody && (
                    <div className="mt-2.5 rounded-lg border-l-2 border-brand-buyer bg-white p-2.5">
                      <p className="mb-0.5 text-[11px] font-bold text-brand-buyer">Reply from {brandName}</p>
                      <p data-no-translate className="text-xs leading-relaxed text-gray-600">{r.replyBody}</p>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {reviewList.length > 3 && (
            <button onClick={() => setShowAllReviews((s) => !s)} className="mt-4 w-full text-center text-xs font-semibold text-brand-buyer">
              {showAllReviews ? "Show fewer reviews" : `View all ${reviewList.length} reviews`}
            </button>
          )}
        </motion.section>

        {/* ══ DETAILED INFORMATION ══ */}
        <motion.section variants={section} className="rounded-2xl border border-gray-200 bg-white overflow-hidden">
          <motion.button whileTap={TAP} transition={TAP_T} onClick={() => setDetailsOpen((p) => !p)}
            className="flex w-full items-center justify-between px-4 py-3.5 text-left">
            <h2 className="text-sm font-bold text-gray-900">Detailed information</h2>
            <ChevronDown className={cn("h-4 w-4 text-gray-500 transition-transform duration-200", detailsOpen && "rotate-180")} />
          </motion.button>

          <AnimatePresence initial={false}>
            {detailsOpen && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.28, ease: E }} className="overflow-hidden">
                <div className="border-t border-gray-100 px-4 py-4 space-y-5">
                  {/* Detail rows */}
                  <div className="divide-y divide-gray-50">
                    {detailRowsResolved.map((row) => (
                      <div key={row.label} className="flex items-center justify-between gap-4 text-sm py-2.5 first:pt-0">
                        <span className="text-gray-500">{row.label}</span>
                        <span className="font-semibold text-gray-800 text-right">{row.value}</span>
                      </div>
                    ))}
                  </div>

                  {/* Capacity — the vendor's REAL declared bands
                      (vendor_profiles.capacity). This was
                      `["Medium", "Export-grade"]`, a module-scope constant, so
                      every vendor on the platform advertised the same two.
                      A vendor who has not declared any renders nothing at all
                      rather than a row of empty checkboxes implying they
                      cannot do any of it.
                      `vendor &&` first: this block renders before the profile
                      query resolves, and reading `.capacity` off undefined
                      blanked the whole page for every vendor (live since
                      2279630, found 2026-09-11 in Master Prompt 8). */}
                  {vendor && vendor.capacity.length > 0 && (
                    <div>
                      <p className="inline-flex items-center gap-1.5 text-sm font-bold text-gray-900 mb-0.5">
                        <Factory className="w-4 h-4 text-brand-buyer" /> Capacity
                      </p>
                      <p className="text-xs text-gray-400 mb-3">Manufacturing scale this vendor operates at</p>
                      <div className="space-y-2">
                        {capacityOptions
                          .filter((opt) => vendor.capacity.includes(opt.key))
                          .map((opt) => (
                            <div key={opt.key}
                              className="flex items-start gap-3 rounded-xl border border-brand-buyer/40 bg-brand-buyer/5 px-3 py-2.5">
                              <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-brand-buyer">
                                <Check className="h-2.5 w-2.5 text-white" strokeWidth={3} />
                              </span>
                              <span className="text-xs leading-relaxed font-medium text-gray-800">{opt.desc}</span>
                            </div>
                          ))}
                      </div>
                    </div>
                  )}

                  {/* Sells: the business categories the seller registered with (2026-11-13); none, no row. */}
                  {vendor.categories.length > 0 && (
                    <div data-testid="store-sells">
                      <p className="text-sm font-bold text-gray-900 mb-2">Sells</p>
                      <div className="flex flex-wrap gap-2">
                        {vendor.categories.map((s) => (
                          <span key={s} className="rounded-full bg-brand-buyer/5 border border-brand-buyer/20 px-3 py-1 text-xs font-medium text-brand-buyer">{s}</span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Website — a contact channel, so it lives behind the same
                      gate as the phone even though it sits in this section.
                      The rest of these rows (Owner, Business Type, GST,
                      CIN, Capacity) are registry data, not a way to reach
                      anyone, and stay visible regardless. Reuses the gate
                      already resolved for the Contact Details card above rather
                      than running it a second time on the same page. */}
                  {contactVisible && websiteValue && (
                    <div className="flex items-center justify-between gap-4 text-sm">
                      <span className="text-gray-500">Website Address</span>
                      <a
                        href={websiteValue.startsWith("http") ? websiteValue : `https://${websiteValue}`}
                        target="_blank"
                        rel="noreferrer"
                        className="font-semibold text-brand-buyer text-right truncate"
                      >
                        {websiteValue}
                      </a>
                    </div>
                  )}

                  {/* Social links (SH-044, Mitra 2026-11-17: "Show on the store"): a way to reach the seller, so behind
                      the same gate as the website; only links that pass their platform's rules. */}
                  {contactVisible && vendor.socialLinks.length > 0 && (
                    <div className="flex items-start justify-between gap-4 text-sm" data-testid="store-social-links">
                      <span className="shrink-0 text-gray-500">Find us online</span>
                      <div className="flex min-w-0 flex-wrap justify-end gap-x-3 gap-y-1">
                        {vendor.socialLinks.map((l) => (
                          <a
                            key={l.url}
                            href={l.url}
                            target="_blank"
                            rel="noopener noreferrer nofollow"
                            className="font-semibold text-brand-buyer hover:underline"
                          >
                            {l.label}
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.section>

        {/* ══ OFFICE PICTURES (grid) ══ The seller's premises photos that Cosora approved (2026-11-13); a store
            without any shows no section, never a stock picture. */}
        {vendor.officePhotos.length > 0 && (
        <motion.section variants={section} className="rounded-2xl border border-gray-200 bg-white p-4" data-testid="office-pictures">
          <div className="flex items-center gap-2 mb-1">
            <Factory className="h-4 w-4 text-brand-buyer" />
            <h2 className="text-sm font-bold text-gray-900">Office Pictures</h2>
          </div>
          <p className="text-xs text-gray-400 mb-3">A look inside this brand's manufacturing & office premises</p>
          <motion.div variants={listContainer} className="grid grid-cols-3 gap-2 lg:grid-cols-6">
            {vendor.officePhotos.map((url, i) => (
              <motion.div variants={listItem} key={url}
                className="relative aspect-square overflow-hidden rounded-xl ring-1 ring-gray-100">
                <img src={url} alt={`Business premises photo ${i + 1}`} className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
              </motion.div>
            ))}
          </motion.div>
        </motion.section>
        )}

        {/* ══ BRAND'S CATEGORIES (horizontal scroll) ══ Hidden for a store with no live listings yet. A tap narrows
            the store's items below to that category. */}
        {storeCategories.length > 0 && (
        <motion.section variants={section} className="rounded-2xl border border-gray-200 bg-white p-4" data-testid="brand-categories">
          <h2 className="text-sm font-bold text-gray-900 mb-3">Brand's Categories</h2>
          <div className="flex gap-3 overflow-x-auto pb-2 scrollbar-hide">
            {storeCategories.map((cat) => {
              const src = categoryPics.pictureFor(cat.topId, cat.label);
              const active = categoryFilter === cat.slot;
              return (
                <button
                  key={cat.slot}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setCategoryFilter(active ? null : cat.slot);
                    document.getElementById("store-items")?.scrollIntoView({ behavior: "smooth", block: "start" });
                  }}
                  className="flex-shrink-0 text-center"
                >
                  <div className={cn("h-20 w-20 overflow-hidden rounded-xl border bg-gray-100", active ? "border-brand-buyer ring-2 ring-brand-buyer/30" : "border-gray-100")}>
                    {categoryPics.ready && src ? (
                      <img src={src} alt={cat.label} data-slot={cat.slot} className="h-full w-full object-cover" loading="lazy" draggable={false} />
                    ) : (
                      <div className="h-full w-full animate-pulse bg-gray-100" aria-hidden="true" />
                    )}
                  </div>
                  <p className="mt-1.5 text-xs font-medium text-gray-700 truncate w-20">{cat.label}</p>
                </button>
              );
            })}
          </div>
        </motion.section>
        )}

        {/* ══ BRAND'S RECOMMENDATIONS (top enquired items) ══ */}
        <motion.section variants={section} className="rounded-2xl border border-gray-200 bg-white p-4">
          <h2 className="text-sm font-bold text-gray-900 mb-3">Brand's Recommendations</h2>
          <ConvertedPriceNote className="mb-3" />
          <motion.div variants={listContainer} className="grid grid-cols-3 gap-2 lg:grid-cols-6">
            {recommendationsList.map((product) => {
              const isSaved = Boolean(saved.products[product.id]);
              return (
                <motion.div variants={listItem} key={product.id} className="rounded-xl border border-gray-200 overflow-hidden bg-white">
                  {/* The picture and the text open the product, as in the grid below (buyer check, 2026-12-22: neither did). */}
                  <div className="relative aspect-[3/4] bg-gray-100">
                    <Link to={`/product/${product.id}`} className="block h-full w-full">
                      <ThumbImg src={product.image} alt={product.name} className="h-full w-full object-cover" loading="lazy" />
                    </Link>
                    <button onClick={() => openSaveModal(toSavePayload(product))}
                      aria-label="Save" className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-white/90 shadow-sm">
                      {isSaved ? <BookmarkCheck className="h-3 w-3 text-brand-buyer fill-brand-buyer/15" /> : <Bookmark className="h-3 w-3 text-gray-500" />}
                    </button>
                    <RatingChip rating={product.rating} size="xs" className="absolute bottom-1.5 left-1.5" />
                  </div>
                  <div className="relative p-1.5">
                    <CardLinkOverlay to={`/product/${product.id}`} />
                    <p className="text-[10px] font-bold text-brand-buyer">{showText(product.price)} | MOQ: {product.moq}{product.views && <> | {product.views}</>}</p>
                    <p className="text-[9px] text-gray-500 truncate">{product.name} | <span className="font-bold">{brandName}</span></p>
                  </div>
                </motion.div>
              );
            })}
            {recommendationsList.length === 0 && (
              <p className="col-span-full py-6 text-center text-xs text-gray-400">No recommendations yet.</p>
            )}
          </motion.div>
        </motion.section>

        {/* ══ BRAND PRODUCT VIDEOS ══ */}
        {vendorVideos.length > 0 && (
          <motion.section variants={section} className="rounded-2xl border border-gray-200 bg-white p-4">
            <h2 className="text-sm font-bold text-gray-900 mb-3">Brand Product Videos</h2>
            {/* Mouse-drag slider. Mirrors the working New Arrivals reel rail:
                plain <div>/<button> + a non-draggable img. IMPORTANT: no
                scroll-snap here — `snap-x`/`snap-start` fought the JS
                `scrollLeft` drag and left the rail dead to the mouse when the
                press started on a tile (native swipe/trackpad still scrolled,
                which is why it only looked broken with a mouse). */}
            <div
              ref={videosDrag.ref}
              onMouseDown={videosDrag.onMouseDown}
              onMouseMove={videosDrag.onMouseMove}
              onMouseUp={videosDrag.onMouseUp}
              onMouseLeave={videosDrag.onMouseLeave}
              onClickCapture={videosDrag.onClickCapture}
              className={cn("flex gap-3 overflow-x-auto scrollbar-hide pb-1", videosDrag.className)}
            >
              {vendorVideos.map((video, index) => (
                <button key={video.id}
                  onClick={() => { setVideoStartIndex(index); setVideoViewerOpen(true); }}
                  className="relative aspect-[3/4] w-32 lg:w-40 shrink-0 overflow-hidden rounded-xl bg-gray-100">
                  <img src={video.thumbnail} alt={video.brandLine} draggable={false} className="absolute inset-0 h-full w-full object-cover pointer-events-none" loading="lazy" decoding="async" width={300} height={400} />
                  <div className="absolute inset-0 bg-black/25" />
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-white/80">
                      <Play className="h-4 w-4 text-brand-buyer fill-brand-buyer" />
                    </div>
                  </div>
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent px-2 py-2">
                    <p className="text-[9px] font-bold text-white truncate">{video.brandLine}</p>
                    <p className="text-[9px] text-white/85">{showText(video.price)}</p>
                  </div>
                </button>
              ))}
            </div>
          </motion.section>
        )}

        {/* ══ CATALOGUES / LOOKBOOKS ══ */}
        {catalogueList.length > 0 && (
          <motion.section variants={section} className="rounded-2xl border border-gray-200 bg-white p-4">
            <div className="flex items-center gap-2 mb-1">
              <FileText className="h-4 w-4 text-brand-buyer" />
              <h2 className="text-sm font-bold text-gray-900">Catalogues & Lookbooks</h2>
            </div>
            <p className="text-xs text-gray-400 mb-3">Download this brand's product range as PDF catalogues</p>
            <motion.div variants={listContainer} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {catalogueList.map((cat) => {
                // Tapping a catalogue downloads its PDF (Mitra, 2026-10-14); see catalogueDownload().
                const file = catalogueDownload(cat.fileUrl, cat.title);
                if (!file) return null;
                return (
                <motion.a
                  variants={listItem}
                  whileTap={TAP}
                  transition={TAP_T}
                  key={cat.id}
                  href={file.href}
                  {...(file.download ? { download: "" } : { target: "_blank", rel: "noreferrer" })}
                  data-testid="catalogue-download"
                  className="group flex flex-col rounded-xl border border-gray-200 overflow-hidden bg-white hover:border-brand-buyer/40 transition-colors"
                >
                  <div className="relative aspect-[3/4] bg-gray-50">
                    {cat.coverUrl ? (
                      <img src={cat.coverUrl} alt={cat.title} className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
                    ) : (
                      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-brand-buyer/5 to-gray-50">
                        <FileText className="h-9 w-9 text-brand-buyer/40" />
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">PDF</span>
                      </div>
                    )}
                    {cat.pageCount != null && (
                      <span className="absolute left-2 top-2 rounded-full bg-black/55 px-2 py-0.5 text-[9px] font-bold text-white backdrop-blur">
                        {cat.pageCount} pages
                      </span>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col p-2.5">
                    <p className="text-xs font-bold text-gray-900 line-clamp-1">{cat.title}</p>
                    {cat.description && <p className="mt-0.5 text-[10px] text-gray-500 line-clamp-2">{cat.description}</p>}
                    <span className="mt-auto pt-2 inline-flex items-center gap-1 text-[11px] font-bold text-brand-buyer">
                      <Download className="h-3 w-3 transition-transform group-hover:translate-y-0.5" /> Download PDF
                    </span>
                  </div>
                </motion.a>
                );
              })}
            </motion.div>
          </motion.section>
        )}

        {/* ══ ALL PRODUCTS ══ */}
        <motion.section variants={section} id="store-items" className="scroll-mt-16 rounded-2xl border border-gray-200 bg-white p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-gray-900">{brandName}</h2>
            <button onClick={() => void toggleSaveVendor()} disabled={savingVendor} aria-pressed={pageSaved}
              aria-label={pageSaved ? "Remove seller from My Saves" : "Save seller to My Saves"}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-gray-200">
              {pageSaved ? <BookmarkCheck className="h-4 w-4 text-brand-buyer fill-brand-buyer/15" /> : <Bookmark className="h-4 w-4 text-gray-500" />}
            </button>
          </div>

          {/* Search */}
          <div className="flex items-center gap-2 rounded-xl border border-gray-200 px-3 py-2.5 mb-3">
            <Search className="h-4 w-4 text-gray-400 shrink-0" />
            <input type="text" value={productSearch} onChange={(e) => setProductSearch(e.target.value)}
              aria-label="Search items" placeholder="Search items" className="flex-1 text-sm text-gray-700 placeholder-gray-400 focus:outline-none bg-transparent" />
          </div>

          {/* The kinds this store sells, one tap each (2026-12-23) */}
          <TypeChips facet={typeFacet} selections={storeFilters.picks} onOnly={storeFilters.setValues} total={storeFilters.countWithout("category")} className="mb-3 -mx-4 px-4" />

          {/* Filter row */}
          <div className="flex items-center gap-2 mb-3 flex-wrap">
            {categoryFilter && (
              <button type="button" onClick={() => setCategoryFilter(null)}
                className="inline-flex items-center gap-1 rounded-full bg-brand-buyer/10 px-3 py-1.5 text-xs font-semibold text-brand-buyer">
                {storeCategories.find((c) => c.slot === categoryFilter)?.label} <X className="h-3 w-3" />
              </button>
            )}
            <button type="button" onClick={() => { storeFilters.load(); setFiltersOpen(true); }}
              className={cn("inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors",
                storeFilters.active ? "border-brand-buyer bg-brand-buyer/10 text-brand-buyer" : "border-gray-200 text-gray-700 hover:border-gray-300")}>
              <SlidersHorizontal className="h-4 w-4" /> Filters
              {storeFilters.active > 0 && <span className="rounded-full bg-brand-buyer px-1.5 text-[11px] font-bold leading-5 text-white">{storeFilters.active}</span>}
            </button>
            <div className="relative">
              <select aria-label="Sort by" value={sortKey} onChange={(e) => setSortKey(e.target.value as StoreSort)}
                className="appearance-none min-h-[36px] rounded-full border border-gray-200 pl-3.5 pr-8 py-1.5 text-sm text-gray-700 font-semibold focus:outline-none">
                <option value="">Newest</option>
                <option value="price-asc">Lowest price</option><option value="price-desc">Highest price</option>
                <option value="sold">Most enquired</option><option value="rating">Top rated</option>
              </select>
              <ArrowUpDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
            </div>
            <div className="ml-auto flex items-center gap-1">
              <button onClick={() => setGridCols(2)} aria-label="2 columns"
                className={cn("flex h-7 w-7 items-center justify-center rounded-full border transition-colors", gridCols === 2 ? "border-brand-buyer text-brand-buyer" : "border-gray-200 text-gray-400")}>
                <Grid2X2 className="h-3.5 w-3.5" />
              </button>
              <button onClick={() => setGridCols(3)} aria-label="3 columns"
                className={cn("flex h-7 w-7 items-center justify-center rounded-full border transition-colors", gridCols === 3 ? "border-brand-buyer text-brand-buyer" : "border-gray-200 text-gray-400")}>
                <Grid3X3 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          <AppliedFilters facets={storeFilters.facets} selections={storeFilters.picks} onToggle={storeFilters.toggle}
            onClearFacet={storeFilters.clearFacet} onClear={storeFilters.clear} className="mb-3 -mx-4 px-4" />

          <p className="text-sm font-semibold text-gray-700 mb-3">Products <span className="text-brand-buyer">{narrowed ? filteredProducts.length : vendor.liveCount}</span></p>
          {vendor.liveCount > vpProducts.length && (
            <p className="-mt-2 mb-3 text-xs text-gray-500">
              Showing the newest {vpProducts.length} of {vendor.liveCount} listings.
            </p>
          )}

          {/* Product grid */}
          <div className={cn("grid", gridCols === 2 ? "grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-4" : "grid-cols-3 gap-2 lg:grid-cols-5 xl:grid-cols-6")}>
            {filteredProducts.map((product) => {
              const isSaved = Boolean(saved.products[product.id]);
              return (
                <div key={product.id} className="rounded-xl border border-gray-200 overflow-hidden bg-white flex flex-col">
                  {/* The picture and the text under it open the product (2026-10-14: neither did). */}
                  <Link to={`/product/${product.id}`} className="relative block aspect-[3/4] bg-gray-100 shrink-0">
                    <ThumbImg src={product.image} alt={product.name} className="h-full w-full object-cover" loading="lazy" />
                    <button onClick={(e) => { e.preventDefault(); openSaveModal({ ...toSavePayload(product), location: product.location }); }}
                      aria-label="Save" className={cn("absolute top-2 right-2 flex items-center justify-center rounded-full bg-white/90 shadow", gridCols === 2 ? "h-7 w-7" : "h-6 w-6")}>
                      {isSaved ? <BookmarkCheck className={cn("text-brand-buyer fill-brand-buyer/15", gridCols === 2 ? "h-3.5 w-3.5" : "h-3 w-3")} /> : <Bookmark className={cn("text-gray-500", gridCols === 2 ? "h-3.5 w-3.5" : "h-3 w-3")} />}
                    </button>
                    <RatingChip rating={product.rating} size={gridCols === 2 ? "sm" : "xs"} className="absolute bottom-2 left-2" />
                  </Link>
                  <div className={cn("relative flex flex-col flex-1", gridCols === 2 ? "p-2" : "p-1.5")}>
                    <CardLinkOverlay to={`/product/${product.id}`} />
                    <p className={cn("font-bold text-brand-buyer leading-tight", gridCols === 2 ? "text-xs" : "text-[9px] truncate")}>
                      {showText(product.price)} | MOQ: {product.moq}{product.views && <> | {product.views}</>}
                    </p>
                    <p className={cn("text-gray-600 mt-0.5", gridCols === 2 ? "text-[10px]" : "text-[8px] truncate")}>
                      {product.name} | <span className="font-bold">{brandName}</span>
                    </p>
                    <div className="flex items-center gap-0.5 mt-0.5">
                      <MapPin className={cn("text-gray-500 shrink-0", gridCols === 2 ? "h-2.5 w-2.5" : "h-2 w-2")} />
                      <span className={cn("font-bold text-gray-700 truncate", gridCols === 2 ? "text-[10px]" : "text-[8px]")}>{product.location}</span>
                    </div>
                    <CardSpecs fabric={product.fabric} gsm={product.gsm} fit={product.fit} className="mt-0.5" lineClassName={cn(gridCols === 2 ? "text-[10px]" : "text-[8px] truncate")} />
                    <div className="mt-auto pt-2">
                    <button onClick={() => callVendor(vendorId, product.name)}
                      className={cn(ABOVE_CARD_LINK, "w-full flex items-center justify-center gap-1.5 bg-brand-buyer hover:bg-brand-buyer/90 text-white font-bold rounded-lg transition-colors", gridCols === 2 ? "text-xs py-2" : "text-[9px] py-1.5")}>
                      <Phone className={gridCols === 2 ? "h-3 w-3" : "h-2.5 w-2.5"} /> Call Now
                    </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {filteredProducts.length === 0 && (
            <div className="py-12 text-center">
              <Send className="w-9 h-9 text-gray-300 mx-auto mb-3" />
              <p className="text-sm text-gray-500">No products found</p>
            </div>
          )}
        </motion.section>
        </>}
      </motion.div>

      {/* The store's filters (components/filters/FilterPanels.tsx) */}
      <FilterSheet open={filtersOpen} onClose={() => setFiltersOpen(false)} subtitle={<span data-no-translate>{brandName}</span>}
        facets={storeFilters.facets} selections={storeFilters.picks} onToggle={storeFilters.toggle} onRange={storeFilters.setRange}
        onClear={storeFilters.clear} resultCount={filteredProducts.length} />

      {/* Full-screen reel viewer for the vendor's product videos */}
      <VideoCloseUpsViewer
        videos={vendorVideos}
        initialIndex={videoStartIndex}
        isOpen={videoViewerOpen}
        onClose={() => setVideoViewerOpen(false)}
      />

      {/* The store's own address on www.cosora.in, without whatever query the buyer arrived with. */}
      <ShareSheet
        open={shareOpen}
        onOpenChange={setShareOpen}
        url={`${window.location.origin}/vendor/${vendor.id ?? vendorId}`}
        title={`${brandName} on Cosora`}
        subtitle={vendorLocation || vendor.businessType || undefined}
        image={vendor.bannerUrl ?? null}
        heading="Share this seller"
      />

      <WriteReviewModal
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        subjectName={brandName}
        initialRating={myReview?.rating ?? 0}
        initialBody={myReview?.body ?? ""}
        placeholder="Share details about product quality, communication, delivery…"
        onSubmit={(rating, text) => {
          // Must be the resolved vendor_profiles UUID, never the route param:
          // buyer-side vendor links use slugs, and reviews.vendor_id is a uuid
          // FK, so submitting `id` blew up on the cast and the review was lost.
          if (!vendor?.id) throw new Error("Reviews aren't available for this vendor yet");
          return submitReview(vendor.id, rating, text);
        }}
      />
      <MobileBottomNav />
    </div>
  );
};

export default VendorProfile;
