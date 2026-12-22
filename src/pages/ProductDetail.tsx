import { moqWithUnit, unitKey } from "@/lib/moq";
import { CdnImg } from "@/components/CdnImg";
import { priceText } from "@/lib/currency";
import { useDisplayCurrency } from "@/contexts/DisplayCurrencyContext";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { m as motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { entrance, entrancesOn } from "@/lib/entrance";
import { useAfterFirstPaint } from "@/hooks/useAfterFirstPaint";
import BuyerShell from "@/components/buyer/BuyerShell";
import { BuyerViewShell } from "@/components/vendor/BuyerViewShell";
import ListingProductCard from "@/components/buyer/ListingProductCard";
import SponsoredRail from "@/components/buyer/SponsoredRail";
import type { ListingProduct, Gender } from "@/lib/listingProducts";
import { openSaveModal, useSaved } from "@/lib/savedStore";
import {
  useProductById, recordProductView, recordProductEnquiry,
  useYouMightLike, useVendorOtherProducts, type ProductCardData,
  type ProductDetail as ProductRow,
} from "@/lib/queries/products";
import { useProductReviews, useVendorReviewStats, useReviewMutations } from "@/lib/queries/reviews";
import { ReviewPhotoStrip } from "@/components/reviews/ReviewPhotoStrip";
import { useAuth } from "@/contexts/AuthContext";
import { rememberPendingEnquiry } from "@/hooks/usePendingEnquiry";
import { useCallVendor } from "@/lib/queries/calls";
import { useFollowing } from "@/lib/queries/follows";
import { recordView } from "@/lib/recentlyViewedStore";
import { logEngagement, consumeNavSource, unmarkedSource, markRecommendationClick } from "@/lib/queries/engagement";
import {
  ProductChatOptionsSheet, ProductQuoteRequestModal, ShareSheet, SizeChartSheet, WriteReviewModal, PhotoViewer,
} from "@/components/buyer/LazyModals";
import { useListingVideos } from "@/lib/queries/videos";
import { useProductDocuments, fileSizeLabel } from "@/lib/queries/productDocuments";
import { sizeChartFor, type SizeChart } from "@/data/sizeCharts";
import {
  Bookmark, BookmarkCheck, Share2, Star, MapPin, Phone, MessageCircle,
  ChevronDown, BadgeCheck, AlertCircle, ImageOff,
  CheckCircle2, Play, Package, X, Flag,
  Ruler, FileText,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { attributeSpecs } from "@/lib/attributeSpecs";
import { useCategoryVocabulary } from "@/lib/queries/categoryVocabulary";
import { sellerCategories, type Vocabulary } from "@/data/sellerCategories";

/** Product, service or freelancer, by the listing's top-level category (a legacy or unknown one reads as a product). */
function listingTypeOf(parentCategoryName: string | null): "product" | "service" | "freelancer" {
  return sellerCategories.find((c) => c.name === parentCategoryName)?.type ?? "product";
}
import trustedSeal from "@/assets/Trustedseal.png";
import { ReportReviewButton } from "@/components/reviews/ReportReviewButton";
import { useOverlayState } from "@/hooks/useBackCloses";
import { useReviewSignIn } from "@/hooks/useReviewSignIn";
import { SampleListingNotice } from "@/components/buyer/SampleProfile";
import { SealTierChip } from "@/components/buyer/SealTierChip";
import type { SealTier } from "@/lib/plan";
import { COLOUR_SWATCH, splitColours } from "@/lib/colours";
import { usePageMeta } from "@/lib/pageMeta";
import { useSampleVendorCheck } from "@/lib/samples";
import { clip } from "@/lib/seo";
import { breadcrumbLd, productLd } from "@/lib/structuredData";

// === Animation constants ===
const E = [0.23, 1, 0.32, 1] as [number, number, number, number];
const page = { hidden: {}, show: { transition: { staggerChildren: 0.06, delayChildren: 0.03 } } };
const sect = { hidden: { opacity: 0, y: 16 }, show: { opacity: 1, y: 0, transition: { ease: E, duration: 0.36 } } };

// Map a real catalogue row into the shared listing-card shape used by the
// "You might also like" / "Brand Picks" strips.
function cardToListing(p: ProductCardData): ListingProduct {
  return {
    id: p.id, vendorId: p.vendorId, name: p.name, manufacturer: p.manufacturer, location: p.location,
    price: p.price, priceValue: p.priceValue, moq: `MOQ: ${p.moq}`, views: p.views, enquiries: p.enquiries,
    rating: p.rating, fabric: p.fabric, gsm: p.gsm, fitType: p.fitType, image: p.image, secondaryImage: p.secondaryImage,
    vendorCountryCode: p.vendorCountryCode,
    gender: (p.gender.toLowerCase() as Gender),
  };
}

/** Where a listing sits, as links: Home, its main category, its own (buyer check, 2026-12-22; it was plain text). */
function trailOf(row: ProductRow): (readonly [name: string, path: string])[] {
  const type = listingTypeOf(row.parentCategoryName);
  const home = ["Home", "/home/new-arrivals"] as const;
  if (type === "service") return [home, ["Services", "/services"]];
  if (type === "freelancer") return [home, ["Freelancers", "/freelancers"]];
  const names = [row.parentCategoryName, row.categoryName].filter((n, i, all): n is string => Boolean(n) && all.indexOf(n) === i);
  return [home, ...names.map((n) => [n, `/search/results?category=${encodeURIComponent(n)}`] as const)];
}

// === Types ===
interface MediaItem { type: "image" | "video"; url: string; videoUrl?: string }
interface Spec { label: string; value: string }
interface Review { id: number; reviewId: string; authorId: string | null; name: string; rating: number; date: string; comment: string; sizeBought: string; photos: string[]; replyBody: string | null }
/**
 * The product page's view model — built ONLY from the database row.
 *
 * This used to be `{ ...mockChinos, ...realFields }`: a real listing layered
 * over a hardcoded "Premium Cotton Chinos" template, so every field the row did
 * not override was inherited fiction. Every live product claimed GOTS and
 * OEKO-TEX certification, a 4-hour vendor response time and product code
 * TF-MDS-0412; a product with no reviews showed four invented named reviewers
 * and a 100-review breakdown; one with no photos showed the chinos and a Google
 * sample MP4. There is no template now. A field with no real source is null and
 * the page says "not specified", or the section is not rendered.
 */
interface ProductData {
  id: string;
  name: string;
  /** Formatted, or null when the vendor listed no price — rendered as
   *  "Price on request", never as "₹0". */
  price: string | null;
  unit: string | null;
  /** MOQ exactly as listed; the unit is appended only to a bare number. */
  moq: string | null;
  category: string | null;
  /** The page's breadcrumb. */
  trail: (readonly [name: string, path: string])[];
  media: MediaItem[];
  vendor: { id: string; initials: string; name: string; location: string | null; verified: boolean; sealTier: SealTier | null };
  availableColors: string[];
  availableSizes: string[];
  /** The measurement chart for this garment type, or null (data/sizeCharts.ts, 2026-10-17). */
  sizeChart: SizeChart | null;
  /** What the chart marks as offered: the sizes, and the waist sizes of a trouser or lehenga. */
  chartOffered: string[];
  specifications: Spec[];
  customizationAvailable: boolean;
  description: string | null;
  countryOfOrigin: string | null;
  /** A service or freelancer listing (upload QA H1, 2026-12-16): no customisation card or "Made in". */
  isService: boolean;
}

// A malformed id can never match a row, and PostgREST answers a non-uuid with
// an ERROR (22P02) rather than an empty result — so without this, a mistyped
// link would render "couldn't load" instead of "not found".
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function toViewModel(row: ProductRow, vocab: Vocabulary | null): ProductData {
  const brand = row.vendor?.brandName?.trim() || null;
  const moq = row.moq?.trim() || null;
  // Multi-value attributes are stored as text[]; join for display and skip
  // empty arrays so a listing that didn't collect one shows no row.
  const list = (v: string[] | null) => (v && v.length ? v.join(", ") : null);
  const attrs = row.attributes ?? {};
  const colours = splitColours(Array.isArray(attrs.colours) && attrs.colours.length
    ? (attrs.colours as unknown[]).map(String)
    : row.colour ? [row.colour] : []);
  // Gender once, in the seller's own words when they gave them ("Boys"; "Men, Women"), else the column (upload QA).
  const gender = (typeof attrs.gender === "string" && attrs.gender.trim())
    || (Array.isArray(attrs.apparelGender) && attrs.apparelGender.length ? (attrs.apparelGender as unknown[]).map(String).join(", ") : null)
    || row.gender;
  return {
    id: row.id,
    name: row.name,
    price: row.priceValue != null ? priceText(row.currency, Number(row.priceValue)) : null,
    unit: row.unit,
    // An MOQ that already carries its unit ("50 pieces") is shown as listed; a bare number gets the listing's unit,
    // never a guessed one (moqWithUnit, the cards' rule too).
    moq: moqWithUnit(moq, row.unit),
    category: row.categoryName,
    trail: trailOf(row),
    media: row.images.map((url) => ({ type: "image" as const, url })),
    vendor: {
      id: row.vendorId,
      initials: (brand ?? "V").split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase(),
      name: brand ?? "Vendor",
      location: row.location ?? row.vendor?.city ?? null,
      // trustSealFromParts() — the same seal buyers see everywhere else.
      verified: row.vendor?.isVerified ?? false,
      sealTier: row.vendor?.sealTier ?? null,
    },
    // These drive the Request Quotation form, so only what the vendor listed. Every colour the seller picked
    // (attributes.colours), not only the first (upload QA M8, 2026-12-16).
    availableColors: colours,
    availableSizes: row.sizes ?? [],
    sizeChart: sizeChartFor(row.categoryName, row.gender),
    chartOffered: [...(row.sizes ?? []), ...(row.waistSizes ?? [])],
    customizationAvailable: row.customizationAvailable,
    specifications: [
      row.fabric && { label: "Fabric", value: row.fabric },
      row.gsm && { label: "GSM", value: row.gsm },
      list(row.pattern) && { label: "Pattern", value: list(row.pattern) },
      row.fitType && { label: "Fit Type", value: row.fitType },
      row.neckType && { label: "Neck Type", value: row.neckType },
      row.collarType && { label: "Collar Type", value: row.collarType },
      row.sleeveType && { label: "Sleeve Type", value: row.sleeveType },
      list(row.occasion) && { label: "Occasion", value: list(row.occasion) },
      gender && { label: "Gender", value: gender },
      colours.length > 0 && { label: colours.length > 1 ? "Colours" : "Colour", value: colours.join(", ") },
      list(row.waistSizes) && { label: "Waist Sizes", value: list(row.waistSizes) },
      list(row.lengths) && { label: "Length Options", value: list(row.lengths) },
      // The rest of the form's answers, with the form's own labels (2026-11-24).
      ...(vocab ? attributeSpecs(row.attributes, row.categoryName, vocab) : []),
    ].filter(Boolean).filter((s, i, all) =>
      // A form answer that repeats a column's row ("Gender: Men" twice) shows once.
      all.findIndex((o) => o && s && o.label.toLowerCase() === s.label.toLowerCase() && o.value === s.value) === i) as Spec[],
    description: row.description?.trim() || null,
    countryOfOrigin: row.countryOfOrigin,
    isService: listingTypeOf(row.parentCategoryName) !== "product",
  };
}

// === Tiled COSORA watermark overlay ===
function Watermark() {
  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-6 overflow-hidden">
      {[0, 1, 2, 3].map((r) => (
        <span key={r} className="whitespace-nowrap rotate-[-28deg] text-2xl font-black tracking-[0.35em] text-white/15 select-none">
          COSORA&nbsp;&nbsp;COSORA&nbsp;&nbsp;COSORA
        </span>
      ))}
    </div>
  );
}

// === Media carousel (center-peek, swipeable, video autoplay) ===
// `rating` is null unless the product has real product_reviews rows, and there
// is no sold-count chip at all: `products.sold_count` has no writer in either
// repo and there is no orders table, so every value in it is seed data.
// `hasTrustSeal` is the vendor's real seal (trustSealFromParts) — it was
// previously named `isInAd`, which described something it never measured.
function MediaCarousel({ media, name, rating, hasTrustSeal }: { media: MediaItem[]; name: string; rating: number | null; hasTrustSeal: boolean }) {
  const reduced = useReducedMotion();
  const [active, setActive] = useState(0);
  const total = media.length;
  const goNext = () => setActive((i) => (i + 1) % total);
  const goPrev = () => setActive((i) => (i - 1 + total) % total);
  const offsetFor = (i: number) => { let r = i - active; if (r > total / 2) r -= total; if (r < -total / 2) r += total; return r; };
  // The photos open full screen with zoom (pages themselves don't zoom, 2026-12-02); videos play where they are.
  const photos = media.filter((m) => m.type === "image").map((m) => m.url);
  const [viewerAt, setViewerAt] = useState<number | null>(null);
  // A pan that just ended swallows the click it ends in, so a swipe never opens the viewer.
  const panned = useRef(false);

  return (
    <div className="rounded-2xl bg-gray-100 overflow-hidden">
      {/* A swipe changes the photo; the stage itself never moves (it used to be dragged sideways, showing the dark
          photos beside it and a gap at the edge: "I could slide left towards a black side", 2026-12-02). */}
      <motion.div
        className="relative h-[380px] sm:h-[460px] lg:h-[520px] overflow-hidden touch-pan-y select-none"
        data-gallery-stage=""
        onPan={(_, info) => { if (Math.abs(info.offset.x) > 6) panned.current = true; }}
        onPanEnd={(_, info) => {
          if (info.offset.x < -60 || info.velocity.x < -500) goNext();
          else if (info.offset.x > 60 || info.velocity.x > 500) goPrev();
          window.setTimeout(() => { panned.current = false; }, 0);
        }}
      >
        {media.map((m, i) => {
          const off = offsetFor(i);
          const isActive = off === 0;
          const visible = Math.abs(off) <= 1;
          const showVideo = isActive && m.type === "video" && m.videoUrl;
          const photoAt = m.type === "image" ? photos.indexOf(m.url) : -1;
          return (
            <motion.div
              key={i}
              className={cn("absolute top-1/2 left-1/2 h-full aspect-[3/4]", visible && (isActive ? photoAt >= 0 && "cursor-zoom-in" : "cursor-pointer"))}
              initial={false}
              animate={{ x: `${-50 + off * 72}%`, y: "-50%", scale: isActive ? 1 : 0.82, opacity: visible ? (isActive ? 1 : 0.45) : 0, zIndex: isActive ? 20 : 10 - Math.abs(off) }}
              transition={reduced ? { duration: 0 } : { duration: 0.5, ease: [0.32, 0.72, 0, 1] }}
              onClick={() => {
                if (panned.current || !visible) return;
                if (!isActive) setActive(i);
                else if (photoAt >= 0) setViewerAt(photoAt);
              }}
              role={isActive && photoAt >= 0 ? "button" : undefined}
              tabIndex={isActive && photoAt >= 0 ? 0 : undefined}
              aria-label={isActive && photoAt >= 0 ? "View photo full screen" : undefined}
              onKeyDown={(e) => {
                if (isActive && photoAt >= 0 && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); setViewerAt(photoAt); }
              }}
            >
              <div className="relative w-full h-full rounded-2xl overflow-hidden bg-gray-200 shadow-lg">
                {showVideo ? (
                  <video src={m.videoUrl} autoPlay muted loop playsInline className="absolute inset-0 w-full h-full object-cover" />
                ) : (
                  <CdnImg src={m.url} alt={isActive ? name : ""} className="absolute inset-0 w-full h-full object-cover" draggable={false} />
                )}
                {m.type === "video" && !showVideo && (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-black/50 backdrop-blur-sm">
                      <Play className="h-5 w-5 fill-white text-white" />
                    </div>
                  </div>
                )}
                <Watermark />
              </div>
            </motion.div>
          );
        })}

        {/* The seal and the rating sit on the photo, which is narrower than the stage: at the stage's own corner the
            seal hung half off it (2026-12-22). */}
        <div className="pointer-events-none absolute inset-y-0 left-1/2 z-30 aspect-[3/4] max-w-full -translate-x-1/2">
          {hasTrustSeal && <img src={trustedSeal} alt="TrustedSEAL verified vendor" className="absolute top-3 left-3 h-6 w-auto drop-shadow" />}
          {rating != null && (
            <div className="absolute bottom-3 left-3 flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-sm">
              <span className="font-semibold">{rating.toFixed(1)}</span>
              <Star className="h-2.5 w-2.5 fill-yellow-400 text-yellow-400" />
            </div>
          )}
        </div>
      </motion.div>

      <div className="flex items-center justify-center gap-1.5 py-3">
        {media.map((_, i) => (
          <button key={i} onClick={() => setActive(i)} aria-label={`Slide ${i + 1}`}
            className={cn("h-1.5 rounded-full transition-all", i === active ? "w-5 bg-brand-buyer" : "w-1.5 bg-gray-300 hover:bg-gray-400")} />
        ))}
      </div>

      <PhotoViewer open={viewerAt !== null} onClose={() => setViewerAt(null)} photos={photos} index={viewerAt ?? 0}
        overlay={<Watermark />} />
    </div>
  );
}

// === Star row ===
function StarRow({ rating }: { rating: number }) {
  return (
    <div className="flex items-center justify-center gap-0.5">
      {[1, 2, 3, 4, 5].map((s) => (
        <Star key={s} className={cn("h-3.5 w-3.5", s <= Math.round(rating) ? "fill-yellow-400 text-yellow-400" : "text-gray-300")} />
      ))}
    </div>
  );
}

// === Review card ===
// "Helpful?" (a thumbs up/down tally) and a ⋮ menu used to sit on each review.
// The tally was component state written nowhere, so it reset on reload and
// counted nothing; the ⋮ had no handler. Removed rather than stubbed (Master
// Prompt 8, Phase 6); logged in ToDo.md as possible features.
function ReviewCard({ review }: { review: Review }) {
  return (
    <div className="border-b border-gray-100 pb-4 last:border-0 last:pb-0">
      <div className="flex items-start justify-between">
        <span className="text-sm font-medium text-gray-900">{review.name}</span>
        <ReportReviewButton kind="product" reviewId={review.reviewId} authorId={review.authorId} />
      </div>
      <div className="mt-1.5 flex items-center gap-2">
        <span className="inline-flex h-5 items-center gap-0.5 rounded bg-gray-900 px-1.5 text-[10px] font-semibold text-white">{review.rating}<Star className="h-2.5 w-2.5 fill-white text-white" /></span>
        <span className="text-xs text-gray-400">{review.date}</span>
      </div>
      {review.comment && <p data-no-translate className="mt-1.5 text-sm text-gray-700 leading-relaxed">{review.comment}</p>}
      {review.sizeBought && <p className="mt-1.5 inline-block rounded bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-gray-600">Size bought: {review.sizeBought}</p>}
      <ReviewPhotoStrip photos={review.photos} className="mt-2.5" />
      {review.replyBody && (
        <div className="mt-2.5 rounded-lg border-l-2 border-brand-buyer bg-gray-50 p-2.5">
          <p className="mb-0.5 text-[11px] font-bold text-brand-buyer">Reply from the seller</p>
          <p data-no-translate className="text-xs leading-relaxed text-gray-600">{review.replyBody}</p>
        </div>
      )}
    </div>
  );
}

// === Not-found state ===
// Deliberately identical for a product that never existed and one that exists but
// is RLS-blocked (rejected / under review / not the viewer's own). The copy leaks
// nothing about which ids are real — it must never branch on the id or its status.
function ProductNotFound() {
  const navigate = useNavigate();
  return (
    <div className="max-w-2xl mx-auto px-4 py-20 flex flex-col items-center text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-gray-100">
        <Package className="h-8 w-8 text-gray-400" />
      </div>
      <h1 className="mt-5 text-lg font-bold text-gray-900">Product not found</h1>
      <p className="mt-1.5 max-w-xs text-sm text-gray-500">
        This product isn't available. It may have been removed, or the link may be incorrect.
      </p>
      <button
        onClick={() => navigate("/search")}
        className="mt-6 rounded-xl bg-brand-buyer px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-brand-buyer/90 active:scale-[0.98]"
      >
        Browse products
      </button>
    </div>
  );
}

// === Load-error state ===
// Distinct from not-found on purpose: "this product does not exist" and "we
// could not reach the server" call for different actions, and collapsing them
// is how a network failure passes for a missing listing. Never falls back to
// showing some other product — a failed query is an error, not a cue for fiction.
function ProductLoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="max-w-2xl mx-auto px-4 py-20 flex flex-col items-center text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-red-50">
        <AlertCircle className="h-7 w-7 text-red-500" />
      </div>
      <h1 className="mt-5 text-lg font-bold text-gray-900">Couldn't load this product</h1>
      <p className="mt-1.5 max-w-xs text-sm text-gray-500">
        Something went wrong while fetching it. Check your connection and try again.
      </p>
      <button
        onClick={onRetry}
        className="mt-6 rounded-xl bg-brand-buyer px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-brand-buyer/90 active:scale-[0.98]"
      >
        Retry
      </button>
    </div>
  );
}

// === No-photos state ===
// A listing with no images used to borrow the demo chinos' four photos and a
// Google sample MP4. Now it says there are none.
function NoPhotos() {
  return (
    <div className="flex h-[380px] sm:h-[460px] lg:h-[520px] flex-col items-center justify-center rounded-2xl bg-gray-100 text-center">
      <ImageOff className="h-8 w-8 text-gray-400" />
      <p className="mt-2 text-sm font-medium text-gray-500">No photos yet</p>
      <p className="mt-0.5 text-xs text-gray-400">The vendor hasn't added images for this product.</p>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// MAIN
// ─────────────────────────────────────────────────────────────
/** The buyer's shell, or (a seller's preview of their own listing, /products/:id/preview) the seller's, with a banner. */
function PageShell({ preview, productId, children }: { preview: boolean; productId: string | undefined; children: ReactNode }) {
  return preview ? <BuyerViewShell productId={productId}>{children}</BuyerViewShell> : <BuyerShell>{children}</BuyerShell>;
}

/** `preview`: the seller looking at their own listing as buyers see it (2026-12-17); nothing is counted or logged. */
const ProductDetail = ({ preview = false }: { preview?: boolean }) => {
  const { active: converting, showText } = useDisplayCurrency();
  const { id } = useParams();
  const navigate = useNavigate();
  const callVendor = useCallVendor();
  const reduced = useReducedMotion();
  const saved = useSaved();

  // `row` is null for BOTH a missing id and an RLS-blocked one (non-live / not
  // the viewer's own) — maybeSingle() returns 0 rows either way, so the
  // not-found state below can't reveal which product ids actually exist.
  const validId = id && UUID_RE.test(id) ? id : undefined;
  const { data: row, isPending: rowPending, isError, refetch } = useProductById(validId);
  // A disabled query (invalid id) reports "pending" forever; that is not loading.
  const isPending = Boolean(validId) && rowPending;
  // The details, reviews and recommendations are below the first screen: drawn right after it (2026-12-01).
  const below = useAfterFirstPaint(Boolean(row));
  const vocabulary = useCategoryVocabulary(row?.categoryName);
  const baseProduct = row ? toViewModel(row, vocabulary) : null;
  // The listing's own approved videos (Video Closeups tagged to it, e.g. added in the product form) play in its
  // carousel after the photos; its PDFs are listed under the specifications (2026-10-17).
  const { data: listingVideos = [] } = useListingVideos(baseProduct?.id);
  const { data: documents = [] } = useProductDocuments(baseProduct?.id);
  const product = baseProduct && listingVideos.length
    ? {
        ...baseProduct,
        media: [
          ...baseProduct.media,
          ...listingVideos.map((v) => ({ type: "video" as const, url: v.thumbnail_url ?? baseProduct.media[0]?.url ?? "", videoUrl: v.video_url })),
        ],
      }
    : baseProduct;
  const isSaved = product ? Boolean(saved.products[product.id]) : false;

  const [tab, setTab] = useState<"details" | "reviews">("details");
  // Undefined until the buyer picks one; the first REAL colour shows as active.
  // This used to be seeded from the mock template on the first render — before
  // the row arrived — and useState never re-reads its initial value, so the
  // page showed "Beige" selected on products that are not beige.
  const [selectedColor, setSelectedColor] = useState<string | undefined>(undefined);
  const activeColor = selectedColor ?? product?.availableColors[0];
  const [selectedSize, setSelectedSize] = useState<string | null>(null);
  // Back closes each of these sheets instead of leaving the product (review M-29).
  const [sizeChartOpen, setSizeChartOpen] = useOverlayState();
  // Follow is the real follows table (signed out: the local store), exactly as
  // VendorProfile uses it. It was local useState, so it reset on every reload
  // and followed no one (Master Prompt 8, Phase 6).
  const { allBrands: followedBrands, follow, unfollow } = useFollowing();
  const isFollowingVendor = (vendorId: string) =>
    followedBrands.find((b) => b.id === vendorId)?.isFollowing ?? false;
  const [specsOpen, setSpecsOpen] = useState(true);
  const [reviewOpen, setReviewOpen] = useOverlayState();
  const [chatOptionsOpen, setChatOptionsOpen] = useOverlayState();
  const [quoteOpen, setQuoteOpen] = useOverlayState();
  const [shareOpen, setShareOpen] = useOverlayState();

  // Real product reviews — the ONLY source of a product rating on this page.
  // `products.rating_avg` / `reviews_count` are deliberately not used: on 23 of
  // the 26 live listings `reviews_count` is seed data with zero product_reviews
  // rows behind it ("Hand-Embroidered Kurta" claims 480).
  const {
    data: productReviews, isPending: reviewsPending, isError: reviewsError,
  } = useProductReviews(row?.id);
  // Same rule for the vendor: their rating comes from their `reviews` rows, not
  // vendor_profiles.rating_avg / reviews_count. "Lucknow Chikankari Co." carries
  // reviews_count = 4,800 with zero rows in `reviews`. The numbers only, from the database (review M-25: it
  // downloaded 100 reviews for them).
  const { data: vendorReviews, isError: vendorStatsFailed } = useVendorReviewStats(row?.vendorId);
  const { submitProductReview } = useReviewMutations();
  const { user } = useAuth();
  const reviewCount = productReviews?.count ?? 0;
  const hasReviews = reviewCount > 0;
  const avgRating = hasReviews ? productReviews!.avg : null;
  const vendorReviewCount = vendorReviews?.count ?? 0;
  // product_reviews.product_id is a real FK, so only a live DB product can be
  // reviewed — which, after the guards below, is the only kind rendered.
  // Nor by the seller who listed it: guard_review_write refuses that, so the
  // CTA is hidden rather than offered and refused.
  // Any buyer can review any listing, sample listings included (2026-12-03).
  const canReview = Boolean(row?.id) && row?.vendorId !== user?.id;
  const writeReview = useReviewSignIn();
  const myReview = (productReviews?.reviews ?? []).find((r) => r.buyerId && r.buyerId === user?.id);
  const breakdownPct = (star: number) => productReviews?.breakdown.find((b) => b.stars === star)?.percent ?? 0;
  const reviewCards: Review[] = (productReviews?.reviews ?? []).map((r, i) => ({
    id: i,
    reviewId: r.id,
    authorId: r.buyerId,
    name: r.reviewerName,
    rating: r.rating,
    date: new Date(r.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }),
    comment: r.body ?? "",
    sizeBought: r.sizeBought ?? "",
    replyBody: r.replyBody,
    photos: r.photos,
  }));

  // Real recommendation strips. "You might also like" = the buyer's preferred
  // categories (fallback: this product's category); "Brand Picks" = the same
  // vendor's other live products. Both exclude the current product and only
  // surface live listings; empty results hide the section (Part 3, no padding).
  // Not read in the seller's Buyer view (Mitra, 2026-12-17): other sellers' listings are no part of their own page.
  const { data: relatedRaw } = useYouMightLike(preview ? undefined : row?.id);
  const { data: brandPicksRaw } = useVendorOtherProducts(row?.vendorId, row?.id);
  const likeProducts: ListingProduct[] = (relatedRaw ?? []).map(cardToListing);
  const brandPickProducts: ListingProduct[] = (brandPicksRaw ?? []).map(cardToListing);

  // Record view — only for a real, visible product.
  useEffect(() => {
    // The seller's own preview is not a buyer's visit: no view, no Recently Viewed entry, no engagement event.
    if (preview || !row || !product) return;
    // Local Recently-Viewed list. No rating or review count is passed: the only
    // honest source is product_reviews, which is not loaded yet at this point,
    // and the denormalised columns on `products` are seed data (see above).
    recordView({
      id: product.id, vendorId: product.vendor.id, name: product.name, manufacturer: product.vendor.name,
      location: product.vendor.location ?? undefined, price: product.price ?? undefined,
      moq: product.moq ?? undefined, verified: product.vendor.verified,
      image: product.media[0]?.url, category: product.category ?? undefined,
    });
    // Real DB views_count — atomic +1, once per browser session per product (a
    // refresh in the same session doesn't recount; a new session does).
    //
    // The engagement_events row is written alongside it under the SAME dedup
    // key, not instead of it: views_count is what the buyer feed sorts on and
    // carries history from before the event log existed, while the event
    // carries the timestamp, viewer and source that make a trend possible.
    // Sharing the dedup key matters — two different dedup rules would make the
    // counter and the event log disagree about the same visit.
    const key = `cosora.viewed.${row.id}`;
    if (!sessionStorage.getItem(key)) {
      sessionStorage.setItem(key, "1");
      void recordProductView(row.id).catch(() => {});
      // consumeNavSource() is single-use: whichever surface sent the buyer here
      // left a short-lived marker. 'direct' is the honest answer when nothing
      // did, not a placeholder.
      void logEngagement({
        eventType: "product_view",
        productId: row.id,
        vendorId: product.vendor.id,
        source: consumeNavSource() ?? unmarkedSource(),
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [row?.id]);

  // What a search result and a link preview say about this listing (buyer check, 2026-12-22): the listing's own words
  // and real reviews. A sample seller's listings go before launch, so they stay out of search and carry no facts.
  const isSample = useSampleVendorCheck(row?.vendorId);
  usePageMeta(preview || isPending ? null : !row || !product
    ? { title: "Product not found | Cosora", index: false, canonical: null }
    : {
        title: `${clip(`${product.name} by ${product.vendor.name}`, 60)} | Cosora`,
        description: clip([
          product.category, product.price ? `${product.price}${product.unit ? ` / ${unitKey(product.unit)}` : ""}` : "Price on request",
          product.moq ? `MOQ ${product.moq}` : null, product.vendor.location, product.description,
        ].filter(Boolean).join(" · "), 155),
        index: isSample !== true,
        canonical: isSample === true ? null : `https://www.cosora.in/product/${row.id}`,
        jsonLd: isSample !== false || reviewsPending ? [] : [
          breadcrumbLd([...product.trail, [product.name, `/product/${row.id}`]]),
          ...(product.isService ? [] : [productLd({
            id: row.id, name: product.name, description: product.description, images: row.images, category: product.category,
            brand: product.vendor.name, price: row.currency === "₹" || row.currency === "INR" || !row.currency ? Number(row.priceValue) : null,
            rating: avgRating, reviews: reviewCount,
          })]),
        ],
      });

  const card = "rounded-2xl border border-gray-200 bg-white p-4";

  // Still resolving the row: the page's own shape, so nothing jumps when it arrives.
  if (isPending) {
    return (
      <PageShell preview={preview} productId={validId}>
        <div role="status" className="mx-auto max-w-2xl px-4 pt-3 lg:grid lg:max-w-6xl lg:grid-cols-2 lg:gap-8">
          <span className="sr-only">Loading…</span>
          <div className="h-[416px] animate-pulse rounded-2xl bg-gray-100 sm:h-[496px] lg:h-[556px]" />
          <div className="mt-3 space-y-3 lg:mt-0">
            <div className="h-3 w-40 animate-pulse rounded bg-gray-100" />
            <div className="h-6 w-3/4 animate-pulse rounded bg-gray-100" />
            <div className="h-7 w-28 animate-pulse rounded bg-gray-100" />
            <div className="h-20 animate-pulse rounded-2xl bg-gray-100" />
            <div className="h-11 animate-pulse rounded-xl bg-gray-100" />
          </div>
        </div>
      </PageShell>
    );
  }
  // A genuine failure — network or server — is NOT a missing product, and is
  // never papered over with a different listing.
  if (isError) {
    return (
      <PageShell preview={preview} productId={validId}>
        <ProductLoadError onRetry={() => void refetch()} />
      </PageShell>
    );
  }
  // Genuine not-found — missing id, malformed id, or RLS-blocked (non-live /
  // not yours). All render the exact same state (see ProductNotFound).
  if (!row || !product) {
    return (
      <PageShell preview={preview} productId={validId}>
        <ProductNotFound />
      </PageShell>
    );
  }

  // Unchanged direct-chat path, just moved behind the chooser sheet: still
  // records the enquiry, still lands on /chats/:vendorId.
  const openDirectChat = () => {
    setChatOptionsOpen(false);
    // Signed in: counted now. Signed out: only an account may count one (the chat asks them to sign in first),
    // so it's kept and counted when they reach this seller's chat signed in (hooks/usePendingEnquiry.ts).
    if (user) void recordProductEnquiry(row.id).catch(() => {});
    else rememberPendingEnquiry(row.id, product.vendor.id);
    // Additive: the button does exactly what it did, and also reports that it
    // was pressed. Until now `calls` was the only CTA in the app with any
    // record of being used.
    void logEngagement({
      eventType: "cta_click", ctaName: "message",
      vendorId: product.vendor.id, productId: row.id,
    });
    navigate(`/chats/${product.vendor.id}`);
  };

  const saveProduct = () => openSaveModal({
    id: product.id, vendorId: product.vendor.id, name: product.name, manufacturer: product.vendor.name,
    location: product.vendor.location ?? undefined, price: product.price ?? undefined,
    moq: product.moq ?? undefined, verified: product.vendor.verified,
    // Real review data only; omitted when there is none rather than a seed value.
    ...(avgRating != null ? { rating: avgRating, reviews: reviewCount } : {}),
    image: product.media[0]?.url, category: product.category ?? undefined,
  });

  return (
    <PageShell preview={preview} productId={validId}>
      <motion.div className="mx-auto max-w-2xl lg:max-w-6xl px-4 pt-3 pb-6" variants={reduced ? {} : page} initial={entrance()} animate="show">

        {/* Top: media on the left, product info on the right — two columns on desktop */}
        <motion.div className="lg:grid lg:grid-cols-2 lg:gap-8 lg:items-start" variants={reduced ? {} : page} initial={entrance()} animate="show">

        {/* Media — sticks alongside the info column on desktop */}
        <motion.div variants={sect} className="lg:sticky lg:top-20">
          {product.media.length > 0 ? (
            <div data-preview-ok><MediaCarousel media={product.media} name={product.name} rating={avgRating} hasTrustSeal={product.vendor.verified} /></div>
          ) : (
            <NoPhotos />
          )}
        </motion.div>

        {/* Product info column */}
        <motion.div className="mt-3 space-y-3 lg:mt-0" variants={reduced ? {} : page} initial={entrance()} animate="show">

        {/* A sample listing says so before anything else (2026-11-24). */}
        <SampleListingNotice vendorId={row?.vendorId} kind="listing" />

        {/* Breadcrumb + header */}
        <motion.div variants={sect}>
          <nav aria-label="Breadcrumb">
            <ol className="flex flex-wrap items-center gap-x-1 text-xs text-gray-500">
              {product.trail.map(([name, to], i) => (
                <li key={to} className="inline-flex items-center gap-x-1">
                  {i > 0 && <ChevronDown className="h-3 w-3 -rotate-90 text-gray-300" aria-hidden />}
                  <Link to={to} className="py-1 hover:text-gray-900 hover:underline">{name}</Link>
                </li>
              ))}
            </ol>
          </nav>
          <div className="mt-1 flex items-start justify-between gap-2">
            <h1 className="flex-1 text-lg font-bold leading-snug text-gray-900 sm:text-xl">{product.name}</h1>
            <div className="flex shrink-0 items-center gap-0.5">
              <button onClick={saveProduct} aria-label={isSaved ? "Edit saved folders" : "Save product"} className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-gray-100 active:scale-95">
                {isSaved ? <BookmarkCheck className="h-4 w-4 text-brand-buyer fill-brand-buyer/15" /> : <Bookmark className="h-4 w-4 text-gray-500" />}
              </button>
              <button aria-label="Share" onClick={() => setShareOpen(true)} className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-gray-100 active:scale-95">
                <Share2 className="h-4 w-4 text-gray-500" />
              </button>
              {/* Report this listing (2026-10-02): the report names it, and through it the seller. */}
              <button
                aria-label="Report this listing"
                onClick={() => navigate(/^[0-9a-f-]{36}$/i.test(product.id) ? `/report-fraud?entity_type=product&entity_id=${product.id}` : "/report-fraud")}
                className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-gray-100 active:scale-95"
              >
                <Flag className="h-4 w-4 text-gray-500" />
              </button>
            </div>
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            {product.price ? (
              <>
                <span className="text-2xl font-extrabold text-brand-buyer">{showText(product.price)}</span>
                  {/* The vendor's own price, beside a converted one (display only, MPF-11). */}
                  {converting && showText(product.price) !== product.price && (
                    <span className="text-sm font-semibold text-gray-500">({product.price})</span>
                  )}
                {/* Shown only when the vendor gave a unit — "/ Piece" used to be
                    hardcoded on every listing, whatever it sold in. */}
                {product.unit && <span className="text-sm text-gray-500">/ {unitKey(product.unit)}</span>}
              </>
            ) : (
              <span className="text-base font-bold text-gray-700">Price on request</span>
            )}
          </div>
          {product.moq && (
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 text-xs text-gray-500"><Package className="h-3.5 w-3.5" /> MOQ {product.moq}</span>
            </div>
          )}
        </motion.div>

        {/* Vendor card (clickable → profile) */}
        <motion.div variants={sect} data-buyer-action className={cn(card, "relative transition-shadow hover:shadow-md")}>
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-buyer/15 text-sm font-bold text-brand-buyer">{product.vendor.initials}</div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                {/* The seller's name is the link; it covers the card, so a tap anywhere on it opens the store. */}
                <Link to={`/vendor/${product.vendor.id}`} data-no-translate className="text-sm font-bold text-gray-900 after:absolute after:inset-0 after:rounded-2xl">{product.vendor.name}</Link>
                {product.vendor.verified && <BadgeCheck className="h-4 w-4 shrink-0 text-brand-buyer" />}
                <SealTierChip tier={product.vendor.sealTier} />
              </div>
              <div className="mt-0.5 flex items-center gap-0.5 text-xs text-gray-500">
                {vendorReviews === undefined ? (
                  vendorStatsFailed ? null : <span className="h-3 w-24 animate-pulse rounded bg-gray-100" aria-label="Loading vendor rating" />
                ) : vendorReviewCount > 0 ? (
                  <>
                    <Star className="h-3 w-3 fill-yellow-400 text-yellow-400" />
                    <span className="font-medium text-gray-800">{vendorReviews.avg.toFixed(1)}</span>
                    <span>({vendorReviewCount} {vendorReviewCount === 1 ? "review" : "reviews"})</span>
                  </>
                ) : (
                  <span>No vendor reviews yet</span>
                )}
              </div>
              {product.vendor.location && (
                <div className="mt-0.5 flex items-center gap-1 text-xs text-gray-500"><MapPin className="h-3 w-3" /> {product.vendor.location}</div>
              )}
            </div>
            <button onClick={() => { if (isFollowingVendor(product.vendor.id)) unfollow(product.vendor.id); else follow(product.vendor.id); }}
              className={cn("relative z-10 h-9 shrink-0 rounded-full border px-3 text-xs font-semibold transition-colors active:scale-95", isFollowingVendor(product.vendor.id) ? "border-gray-200 text-gray-600" : "border-brand-buyer text-brand-buyer hover:bg-brand-buyer/5")}>
              {isFollowingVendor(product.vendor.id) ? "✓ Following" : "+ Follow"}
            </button>
          </div>
          {/* "Usually responds within 4 hours" was printed here for every
              vendor. Nothing measures response time, so nothing is shown. */}
          {product.vendor.verified && (
            <div className="mt-2 inline-flex items-center gap-1 rounded-full border border-green-200 bg-green-50 px-2 py-0.5 text-[10px] font-semibold text-green-700">
              <CheckCircle2 className="h-3 w-3" /> Trust Seal Verified
            </div>
          )}
        </motion.div>

        {/* Tabs */}
        <motion.div variants={sect} data-preview-ok className="flex rounded-xl border border-gray-200 p-1">
          {(["details", "reviews"] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} className="relative flex-1 rounded-lg py-2 text-sm font-semibold capitalize">
              {tab === t && <motion.span layoutId="pd-tab" className="absolute inset-0 rounded-lg bg-brand-buyer" transition={{ type: "spring", stiffness: 400, damping: 32 }} />}
              <span className={cn("relative z-10", tab === t ? "text-white" : "text-gray-500")}>{t}</span>
            </button>
          ))}
        </motion.div>

        {/* ── DETAILS ── */}
        {below && tab === "details" && (
          <motion.div initial={reduced || !entrancesOn() ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-3">
            {/* Colors */}
            <div className={card} data-preview-ok>
              <h3 className="mb-3 text-sm font-bold text-gray-900">Available Colors</h3>
              {product.availableColors.length === 0 && (
                <p className="text-xs text-gray-500">Not specified by the vendor.</p>
              )}
              <div className="flex flex-wrap gap-2">
                {product.availableColors.map((c) => (
                  <button key={c} onClick={() => setSelectedColor(c)}
                    className={cn("flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-all active:scale-95",
                      activeColor === c ? "border-brand-buyer bg-brand-buyer/5 text-brand-buyer" : "border-gray-200 text-gray-600 hover:border-brand-buyer/40")}>
                    {COLOUR_SWATCH[c.toLowerCase()] && <span className="h-3.5 w-3.5 rounded-full border border-black/10" style={{ background: COLOUR_SWATCH[c.toLowerCase()] }} />}{c}
                  </button>
                ))}
              </div>
            </div>

            {/* Sizes */}
            <div className={card} data-preview-ok>
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-gray-900">Available Sizes</h3>
                {product.sizeChart && (
                  <button type="button" onClick={() => setSizeChartOpen(true)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-brand-buyer hover:underline">
                    <Ruler className="h-3.5 w-3.5" /> Size chart
                  </button>
                )}
              </div>
              {product.availableSizes.length === 0 && (
                <p className="text-xs text-gray-500">Not specified by the vendor.</p>
              )}
              <div className="flex flex-wrap gap-2">
                {product.availableSizes.map((s) => (
                  <button key={s} onClick={() => setSelectedSize((cur) => (cur === s ? null : s))}
                    className={cn("flex h-9 min-w-[38px] items-center justify-center rounded-lg border px-2 text-sm font-medium transition-all active:scale-95",
                      selectedSize === s ? "border-brand-buyer bg-brand-buyer text-white" : "border-gray-200 text-gray-800 hover:border-brand-buyer/40")}>{s}</button>
                ))}
              </div>
            </div>

            {product.sizeChart && (
              <SizeChartSheet chart={product.sizeChart} offered={product.chartOffered} open={sizeChartOpen} onOpenChange={setSizeChartOpen} />
            )}

            {/* Chat + Call Now (inline, per reference). */}
            <div className="flex items-center gap-2">
              <button onClick={() => setChatOptionsOpen(true)} className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-brand-buyer hover:bg-brand-buyer/90 text-white py-3 text-sm font-bold transition-colors active:scale-[0.98]">
                <MessageCircle className="h-4 w-4" /> Chat
              </button>
              <button onClick={() => callVendor(product.vendor.id, product.name)} className="flex-1 flex items-center justify-center gap-2 rounded-xl border border-brand-buyer text-brand-buyer py-3 text-sm font-bold hover:bg-brand-buyer/5 transition-colors active:scale-[0.98]">
                <Phone className="h-4 w-4" /> Call Now
              </button>
            </div>

            {/* Specifications (collapsible) */}
            <div className="rounded-2xl border border-gray-200 bg-white overflow-hidden" data-preview-ok>
              <button onClick={() => setSpecsOpen((o) => !o)} className="flex w-full items-center justify-between px-4 py-3.5">
                <h3 className="text-sm font-bold text-gray-900">{product.isService ? "Service Details" : "Product Specifications"}</h3>
                <ChevronDown className={cn("h-4 w-4 text-gray-500 transition-transform", specsOpen && "rotate-180")} />
              </button>
              <AnimatePresence initial={false}>
                {specsOpen && (
                  <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.26, ease: E }} className="overflow-hidden">
                    <div className="px-4 pb-4">
                      {product.specifications.length === 0 && documents.length === 0 && (
                        <p className="text-xs text-gray-500">Not specified by the vendor.</p>
                      )}
                      <div className="grid grid-cols-2 gap-x-6 gap-y-3.5">
                        {product.specifications.map((s, i) => (
                          <div key={`${i}-${s.label}`}>
                            <p className="text-[11px] text-gray-400">{s.label}</p>
                            <p className="mt-0.5 text-sm font-medium leading-snug text-gray-900">{s.value}</p>
                          </div>
                        ))}
                      </div>
                      {/* The vendor's PDFs (spec sheets, catalogues), stored since 2026-10-17. */}
                      {documents.length > 0 && (
                        <div className="mt-4 border-t border-gray-100 pt-3" data-testid="product-documents">
                          <p className="mb-2 text-[11px] text-gray-400">Documents</p>
                          <ul className="space-y-1.5">
                            {documents.map((d) => (
                              <li key={d.id}>
                                <a href={d.url} target="_blank" rel="noopener noreferrer"
                                  className="inline-flex max-w-full items-center gap-1.5 text-sm font-medium text-brand-buyer hover:underline">
                                  <FileText className="h-4 w-4 shrink-0" />
                                  <span className="truncate">{d.name}</span>
                                  {d.sizeBytes ? <span className="shrink-0 text-xs font-normal text-gray-400">{fileSizeLabel(d.sizeBytes)}</span> : null}
                                </a>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Customization: a product's; a service is made to order. */}
            {!product.isService && <div className={cn(card, "flex items-center justify-between gap-3")}>
              <div>
                <p className="text-sm font-bold text-gray-900">Customization Available</p>
                <p className="mt-0.5 text-xs text-gray-500">Can this product be customized for buyers?</p>
              </div>
              <span className={cn("shrink-0 rounded-md px-3 py-1 text-xs font-bold", product.customizationAvailable ? "bg-green-500 text-white" : "bg-gray-100 text-gray-500")}>
                {product.customizationAvailable ? "YES" : "NO"}
              </span>
            </div>}

            {/* Description */}
            <div className={card}>
              <div className="mb-2.5 flex items-center justify-between">
                <h3 className="text-sm font-bold text-gray-900">Product Description</h3>
                {/* A "Translate" button with no onClick was here (Master Prompt 8, Phase 6). */}
              </div>
              {product.description
                ? <p className="whitespace-pre-line text-sm leading-relaxed text-gray-600">{product.description}</p>
                : <p className="text-sm text-gray-500">The vendor hasn't added a description.</p>}
            </div>

            {/* Manufacturing: a product's origin; a service listing has none to show. */}
            {!product.isService && <div className={card}>
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-bold text-gray-900">Manufacturing Details</h3>
                <Link to={`/vendor/${product.vendor.id}`} className="rounded-full border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:border-gray-300">View Profile</Link>
              </div>
              {/* No certifications are rendered: there is no column for them.
                  "GOTS" and "OEKO-TEX Standard 100" used to be asserted, as fact,
                  on every live listing — inherited from the mock template. */}
              <div className="flex flex-wrap items-center gap-2">
                {product.countryOfOrigin ? (
                  <span className="inline-flex items-center gap-1.5 text-sm text-gray-800"><CheckCircle2 className="h-4 w-4 text-green-600" /> Made in {product.countryOfOrigin}</span>
                ) : (
                  <span className="text-sm text-gray-500">Country of origin not specified by the vendor.</span>
                )}
              </div>
            </div>}
          </motion.div>
        )}

        {/* ── REVIEWS ── */}
        {below && tab === "reviews" && (
          <motion.div initial={reduced || !entrancesOn() ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-3">
            {/* With no reviews this card isn't shown: the one below says it (it was said twice; Mitra, 2026-12-22). */}
            {(reviewsPending || reviewsError || hasReviews) && <div className={card}>
              {reviewsPending ? (
                <div className="h-20 animate-pulse rounded-xl bg-gray-100" />
              ) : reviewsError ? (
                <p className="py-4 text-center text-sm text-gray-500">Couldn't load ratings for this product.</p>
              ) : (
                <div className="flex items-start gap-5">
                  <div className="shrink-0 text-center">
                    <p className="text-4xl font-extrabold text-gray-900">{avgRating!.toFixed(1)}</p>
                    <StarRow rating={avgRating!} />
                    <p className="mt-1 text-xs text-gray-400">{reviewCount} {reviewCount === 1 ? "review" : "reviews"}</p>
                  </div>
                  <div className="flex-1 space-y-2">
                    {[5, 4, 3, 2, 1].map((star) => {
                      const pct = breakdownPct(star);
                      return (
                        <div key={star} className="flex items-center gap-2">
                          <span className="w-2.5 text-xs text-gray-500">{star}</span>
                          <Star className="h-2.5 w-2.5 fill-yellow-400 text-yellow-400" />
                          <div className="flex-1 h-1.5 overflow-hidden rounded-full bg-gray-100">
                            <motion.div className="h-full rounded-full bg-brand-buyer" initial={reduced ? false : { width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.6, ease: E }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>}

            <div className={card}>
              <div className="mb-4 flex items-center justify-between">
                <h3 className="text-sm font-bold text-gray-900">Customer Reviews</h3>
                {canReview && (
                  <button
                    onClick={() => {
                      void logEngagement({
                        eventType: "cta_click", ctaName: "view_reviews",
                        vendorId: product.vendor.id, productId: row?.id ?? null,
                      });
                      writeReview(() => setReviewOpen(true));
                    }}
                    className="rounded-full bg-brand-buyer px-3 py-1.5 text-xs font-bold text-white hover:bg-brand-buyer/90"
                  >
                    {myReview ? "Edit your Review" : "Write a Review"}
                  </button>
                )}
              </div>
              {reviewsPending || reviewsError ? null : reviewCards.length > 0 ? (
                <div className="space-y-4">{reviewCards.map((r) => <ReviewCard key={r.id} review={r} />)}</div>
              ) : (
                <p className="py-6 text-center text-sm text-gray-400">No reviews yet. Be the first to review this product.</p>
              )}
            </div>
          </motion.div>
        )}
        </motion.div>{/* end product info column */}
        </motion.div>{/* end two-column top */}

        {/* Recommendations — full width below the two-column top */}
        {below && <motion.div className="mt-3 space-y-3 lg:mt-8" variants={reduced ? {} : page} initial={entrance()} animate="show">

        {/* Brand Picks — the current vendor's other live products (real; excludes
            this product). Hidden entirely when the vendor has no others. */}
        {brandPickProducts.length > 0 && (
          <motion.div variants={sect} className="pt-2">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="inline-flex items-center gap-1 text-sm font-bold text-gray-900">Brand Picks <ChevronDown className="h-4 w-4 -rotate-90 text-gray-400" /></h2>
              <span className="text-[10px] text-gray-400">More from {product.vendor.name}</span>
            </div>
            <div className="flex gap-3 overflow-x-auto pb-1 scrollbar-hide -mx-1 px-1">
              {brandPickProducts.map((p) => (
                <div key={p.id} className="w-40 shrink-0">
                  <ListingProductCard product={p} />
                </div>
              ))}
            </div>
          </motion.div>
        )}

        {/* Real sponsored ads that match this product's category (its place is "productPage"). Renders nothing when
            none does. */}
        {/* Not in the seller's preview: showing an ad there would count an impression no buyer made. */}
        {!preview && row?.categoryId && (
          <motion.div variants={sect} className="pt-2">
            <SponsoredRail category={row.categoryId} />
          </motion.div>
        )}

        {/* You might also like — the buyer's preferred categories (or this
            product's category as a fallback), ranked by real engagement. Hidden
            when there are no other live products to show, and never in the
            seller's Buyer view (Mitra, 2026-12-17). */}
        {!preview && likeProducts.length > 0 && (
          <motion.div variants={sect} className="pt-2">
            <h2 className="mb-3 text-sm font-bold text-gray-900">You might also like</h2>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4" onClickCapture={markRecommendationClick}>
              {likeProducts.map((p) => <ListingProductCard key={p.id} product={p} />)}
            </div>
          </motion.div>
        )}
        </motion.div>}{/* end recommendations */}
      </motion.div>

      <WriteReviewModal
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        subjectName={product.name}
        allowPhotos
        initialRating={myReview?.rating ?? 0}
        initialBody={myReview?.body ?? ""}
        initialPhotos={myReview?.photos}
        placeholder="Share your experience with this product…"
        onSubmit={(rating, text, photos) => {
          if (!row?.id) throw new Error("Reviews are available on live products only");
          return submitProductReview(row.id, rating, text, photos);
        }}
      />

      <ProductChatOptionsSheet
        isOpen={chatOptionsOpen}
        onClose={() => setChatOptionsOpen(false)}
        onChatDirectly={openDirectChat}
        onRequestQuotation={() => {
          setChatOptionsOpen(false);
          setQuoteOpen(true);
        }}
        vendorName={product.vendor.name}
      />

      {row && (
        <ProductQuoteRequestModal
          isOpen={quoteOpen}
          onClose={() => setQuoteOpen(false)}
          product={{
            id: row.id,
            vendorId: row.vendorId,
            name: row.name,
            sizes: product.availableSizes,
            colours: product.availableColors,
            customizationAvailable: row.customizationAvailable,
          }}
        />
      )}

      {/* Share: WhatsApp and the rest, not just a copied link (2026-10-14). The address is the product's
          own page, without whatever query the buyer arrived with. */}
      <ShareSheet
        open={shareOpen}
        onOpenChange={setShareOpen}
        url={`${window.location.origin}/product/${product.id}`}
        title={`${product.name} on Cosora`}
        subtitle={product.price ? `${showText(product.price)}${product.moq ? ` · MOQ ${product.moq}` : ""}` : product.vendor.name}
        image={product.media[0]?.url ?? null}
        heading="Share this product"
      />
    </PageShell>
  );
};

export default ProductDetail;
