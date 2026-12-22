import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useRecentSearches } from "@/lib/recentSearches";
import { m as motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { entrance, entrancesOn } from "@/lib/entrance";
import { MobileBottomNav } from "@/components/layout/MobileBottomNav";
import ListingProductCard from "@/components/buyer/ListingProductCard";
import SponsoredRail from "@/components/buyer/SponsoredRail";
import { makeListingProduct, type Gender, type ListingProduct } from "@/lib/listingProducts";
import { type ProductCardData } from "@/lib/queries/products";
import { useFeed, useLiveCategoryCounts } from "@/lib/queries/feed";
import { useResolvedCategoryId } from "@/lib/queries/ads";
import { AD_SLOTS } from "@/lib/adSlots";
import { useSearchSuggestions, useDebounced } from "@/lib/queries/search";
import { useTrendingSearches } from "@/lib/queries/searchTrends";
import {
  ArrowLeft, Search as SearchIcon, Mic, Camera, ImagePlus, X, BadgeCheck,
  Gift, Truck, Shirt, Briefcase, Flame, LayoutGrid, Loader2, Store, TrendingUp,
} from "lucide-react";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import CosoraLogo from "@/components/CosoraLogo";
import { useSpeechSearch } from "@/hooks/useSpeechSearch";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { useStepBack } from "@/hooks/useStepBack";

function toListing(p: ProductCardData): ListingProduct {
  return makeListingProduct(p.id, {
    name: p.name, manufacturer: p.manufacturer, vendorId: p.vendorId, location: p.location,
    price: p.price, priceValue: p.priceValue, moq: `MOQ: ${p.moq}`, rating: p.rating,
    views: p.views, enquiries: p.enquiries, fabric: p.fabric, gsm: p.gsm, fitType: p.fitType,
    vendorCountryCode: p.vendorCountryCode,
    image: p.image, secondaryImage: p.secondaryImage, gender: (p.gender.toLowerCase() as Gender),
  });
}

// ─────────────────────────────────────────────────────────────
// Animation constants (project convention)
// ─────────────────────────────────────────────────────────────
const E = [0.23, 1, 0.32, 1] as [number, number, number, number];
const page = { hidden: {}, show: { transition: { staggerChildren: 0.05, delayChildren: 0.02 } } };
const section = { hidden: { opacity: 0, y: 14 }, show: { opacity: 1, y: 0, transition: { ease: E, duration: 0.32 } } };
const listContainer = { show: { transition: { staggerChildren: 0.04 } } };
const listItem = { hidden: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0, transition: { ease: E, duration: 0.26 } } };

// ─────────────────────────────────────────────────────────────
// DATA
//
// What used to live here — and why it is gone:
//
//   SEARCH_SUGGESTIONS   invented search volumes ("Handbags For Clothes
//                        2,348,215") for terms no vendor lists.
//   BRAND_SUGGESTIONS    real trademarked brands (H&M, Zara, Levi's) that are
//                        not vendors on this marketplace, with invented
//                        follower counts and fake storefront ids that routed to
//                        /vendor/<id> pages which do not exist.
//   POPULAR_KEYWORDS     a hardcoded list rendered under a "Popular keywords"
//                        heading stamped with today's date, implying a daily
//                        trending job that was never built.
//   TRENDING_KEYWORDS    fabricated "trending" labels with picsum placeholder
//                        imagery.
//   RECOMMENDED_PRODUCTS 15 fake listings with picsum images, shown whenever the
//                        real catalogue was empty — which the project's own rule
//                        forbids ("No mock data in production. An empty
//                        catalogue is meant to render empty.").
//
// All of it is now derived from real rows: autocomplete comes from the
// search_suggestions RPC, and the category rail is counted off the live
// catalogue this page already loads.
//
// Trending came back on 2026-10-18 as MEASURED data (lib/searchTrends.ts): the
// terms at least 3 different visitors searched yesterday (or this week / month
// when yesterday is thin), and the categories people searched for, computed
// nightly by the database. The heading names the window it really covers, and
// no count is shown.
// ─────────────────────────────────────────────────────────────

// Navigational shortcuts. These are search terms, not claims about data — each
// one just runs the search it names.
const QUICK_PICKS = [
  { label: "T-Shirts", icon: Shirt },
  { label: "Shirts", icon: Shirt },
  { label: "Jeans", icon: Flame },
  { label: "Kurta", icon: Gift },
  { label: "Activewear", icon: Briefcase },
  { label: "Jackets", icon: Truck },
];

// ─────────────────────────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────────────────────────
function HighlightMatch({ text, query }: { text: string; query: string }) {
  const idx = query ? text.toLowerCase().indexOf(query.toLowerCase()) : -1;
  if (idx === -1) return <span className="truncate text-sm text-gray-800">{text}</span>;
  return (
    <span className="truncate text-sm text-gray-800">
      {text.slice(0, idx)}
      <span className="font-bold">{text.slice(idx, idx + query.length)}</span>
      {text.slice(idx + query.length)}
    </span>
  );
}

// ─────────────────────────────────────────────────────────────
// MAIN PAGE
// ─────────────────────────────────────────────────────────────
const Search = () => {
  const navigate = useNavigate();
  const goBack = useStepBack("/home/new-arrivals");
  const reduced = useReducedMotion();
  const inputRef = useRef<HTMLInputElement>(null);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  const [query, setQuery] = useState("");
  // Category chip filtering the feed below. Null = everything.
  const [selectedCat, setSelectedCat] = useState<string | null>(null);

  const isSearching = query.trim().length > 0;

  // The greeting above the live feed (Mitra, 2026-10-18): a signed-in buyer's own first name from their
  // account (profiles.full_name), "Guest" for a visitor who isn't signed in. Never a default person: it used
  // to fall back to profileStore's demo "Rajesh". `loading` lasts until a signed-in visitor's profile has
  // loaded, so nobody signed in is ever called Guest; an account with no name gets no name.
  const { session, profile: authProfile, loading: authLoading } = useAuth();
  const greetName = authLoading ? null : session ? authProfile?.full_name?.trim().split(/\s+/)[0] || "" : "Guest";

  // Recent searches stay on this device, per account (review M-17).
  const recent = useRecentSearches(session?.user?.id ?? null);
  const recentKeywords = recent.terms;

  // Trending searches, measured from Cosora's own searches (see the DATA note above).
  const { trends, loading: trendsLoading } = useTrendingSearches();

  // Real autocomplete: categories (with live listing counts), live product
  // names, and actual vendor storefronts. Debounced so it is one request per
  // pause in typing, not one per keystroke.
  const debouncedQuery = useDebounced(query, 200);
  const { data: suggestionRows, isLoading: suggestLoading } = useSearchSuggestions(debouncedQuery);
  const suggestions = (suggestionRows ?? []).filter((s) => s.kind !== "vendor");
  const vendorSuggestions = (suggestionRows ?? []).filter((s) => s.kind === "vendor");

  // Category rail: the categories with the most live listings, counted by the database
  // (live_category_counts, 2026-10-14; it was counted off the whole catalogue in the browser).
  // Every count is a real number of live listings.
  const { data: categoryCounts = [] } = useLiveCategoryCounts(8);
  const categoryRail = useMemo(
    () => categoryCounts.map((c) => ({ label: c.categoryName, count: c.liveCount, id: c.categoryId })),
    [categoryCounts],
  );
  const selectedCatId = categoryRail.find((c) => c.label === selectedCat)?.id ?? null;

  // The feed below: live listings, optionally one category, a page at a time. No fabricated
  // fallback pool: an empty catalogue renders empty (claude.md).
  const feed = useFeed({ sort: "newest", categoryIds: selectedCatId ? [selectedCatId] : null });
  const recommended = useMemo(() => feed.items.map(toListing), [feed.items]);
  const { fetchNextPage } = feed;

  // Infinite scroll for the recommendation feed (paused while searching).
  useEffect(() => {
    const target = loadMoreRef.current;
    if (!target || isSearching) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) fetchNextPage();
    }, { rootMargin: "400px" });
    observer.observe(target);
    return () => observer.disconnect();
  }, [fetchNextPage, isSearching, recommended.length]);

  const runSearch = (term: string) => {
    const trimmed = term.trim();
    if (!trimmed) return;
    recent.add(trimmed);
    navigate(`/search/results?q=${encodeURIComponent(trimmed)}`);
  };

  const removeRecent = recent.remove;
  const closeDropdown = () => { setQuery(""); inputRef.current?.blur(); };

  // ── Voice search (browser Web Speech API — no plugin/key) ──
  const { listening, supported: voiceSupported, toggle: toggleVoice } = useSpeechSearch((text, isFinal) => {
    setQuery(text);
    if (isFinal && text.trim()) runSearch(text);
  }, (why) => {
    if (why === "blocked") toast.error("Your microphone is turned off for Cosora", { description: "Allow it in your browser's settings, or type what you need." });
    else if (why === "no_mic") toast.error("No microphone found", { description: "Type what you need instead." });
    else if (why === "no_speech") toast.info("We didn't hear anything", { description: "Tap the microphone and try again." });
    else toast.error("Voice search isn't working right now", { description: "Type what you need instead." });
  });
  const onMicClick = () => {
    if (!voiceSupported) {
      toast.error("Voice search isn't supported in this browser", { description: "Try Chrome, Edge or Safari." });
      return;
    }
    toggleVoice();
  };

  // ── Image search (photo → vision query → catalogue search) ──
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);

  const fileToDataUrl = (file: File) =>
    new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.onerror = () => reject(new Error("read failed"));
      r.readAsDataURL(file);
    });

  // A phone camera hands us a 3–12 MB, 4000px+ original, and it used to go up
  // as-is — slow on a mobile connection, and pointless: the vision call runs at
  // detail:"low", so OpenAI downsamples to 512px on arrival anyway. Downscale to
  // a 1024px longest edge and re-encode as JPEG before sending. Never upscale,
  // and pass an already-small image through byte-for-byte rather than
  // recompressing it into worse quality. If the browser can't decode the file
  // (e.g. HEIC outside Safari) the original bytes go up — exactly the old
  // behaviour, so this can never make a working upload fail.
  const UPLOAD_MAX_EDGE = 1024;
  const UPLOAD_JPEG_QUALITY = 0.8;
  const compressForUpload = (dataUrl: string, mimeType: string) =>
    new Promise<{ image: string; mimeType: string }>((resolve) => {
      const passThrough = () => resolve({ image: dataUrl, mimeType });
      const img = new Image();
      img.onerror = passThrough;
      img.onload = () => {
        // naturalWidth/Height and drawImage both honour EXIF orientation in
        // current browsers, so a portrait phone photo stays upright.
        const longest = Math.max(img.naturalWidth, img.naturalHeight);
        if (!longest || longest <= UPLOAD_MAX_EDGE) { passThrough(); return; }
        const scale = UPLOAD_MAX_EDGE / longest;
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.naturalWidth * scale);
        canvas.height = Math.round(img.naturalHeight * scale);
        const ctx = canvas.getContext("2d");
        if (!ctx) { passThrough(); return; }
        // JPEG has no alpha channel — paint white first so a transparent PNG
        // doesn't arrive as a black rectangle.
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        try {
          resolve({ image: canvas.toDataURL("image/jpeg", UPLOAD_JPEG_QUALITY), mimeType: "image/jpeg" });
        } catch {
          passThrough();
        }
      };
      img.src = dataUrl;
    });

  const handleImageFile = async (file?: File | null) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) { toast.error("Please choose an image file"); return; }
    let dataUrl: string;
    try { dataUrl = await fileToDataUrl(file); } catch { toast.error("Couldn't read that image"); return; }
    setImagePreview(dataUrl);
    setAnalyzing(true);
    try {
      const upload = await compressForUpload(dataUrl, file.type);
      const { data, error } = await supabase.functions.invoke("image-search", { body: upload });
      if (error) throw error;
      setAnalyzing(false);
      setImagePreview(null);
      if (data?.query) { runSearch(data.query); return; }
      // Every code the function can return gets its own branch. The old catch-all
      // used "Couldn't recognise that image" for everything, so a throttled or
      // failed call told the buyer their photo was the problem.
      if (data?.error === "not_configured") {
        toast.error("Photo search isn't available right now", { description: "Type what you need instead." });
      } else if (data?.error === "rate_limited") {
        toast.error("Too many photo searches", { description: "Try again in a few minutes, or search by text." });
      } else if (data?.error === "no_match") {
        // The model looked and said this is not an apparel/textile product photo.
        toast.error("Couldn't recognise that image", { description: "Try another photo or search by text." });
      } else {
        // vision_failed / request_failed / bad_model_output, or a code added
        // later: a failure of the service, not a verdict on the photo — so it
        // must not borrow the "couldn't recognise" copy.
        toast.error("Photo search isn't working right now", { description: "Please try again." });
      }
    } catch {
      setAnalyzing(false);
      setImagePreview(null);
      toast.error("Photo search isn't working right now", { description: "Type what you need instead." });
    }
  };

  // Restart the recommendation feed when the trending filter changes.

  // ── Sponsored placement (searchListing) ───────────────────────────────────
  //
  // This is where `searchListing` finally delivers. It was sold at ₹35/day and
  // rendered nowhere at all until Mitra's decision on 2026-09-13: the slot goes
  // on the page the buyer lands on from the Search button, down in the scrolled
  // feed rather than above it — someone who has just tapped Search is typing,
  // not reading a rail, so an ad at the top would be both ignored and in the way.
  //
  // Category context is the chip the buyer has selected, resolved to a real
  // taxonomy row so targeting is evaluated against the ONE taxonomy. No chip
  // means the page is about nothing in particular: the ads go by the buyer.
  const { data: searchCategoryId, isLoading: resolvingCategory } = useResolvedCategoryId([selectedCat]);
  const adSlot = AD_SLOTS.searchSponsored;

  // The slot recurs down the feed instead of appearing once. Each block is a
  // disjoint slice of one fetch (see adSlotBlock), so a buyer who keeps
  // scrolling meets new campaigns, never the same one again — and a block with
  // no inventory left behind it renders nothing at all.
  const AD_EVERY = 8; // 4 rows on mobile (2-col), 2 on desktop (4-col)
  const feedNodes: JSX.Element[] = [];
  recommended.forEach((p, i) => {
    feedNodes.push(
      <motion.div variants={reduced ? {} : listItem} key={p.id}>
        <ListingProductCard product={p} />
      </motion.div>
    );
    const n = i + 1;
    // Never trail the last loaded card: a rail below the final row reads as the
    // end of the catalogue rather than a break in it.
    if (n >= recommended.length) return;
    if (n % AD_EVERY !== 0) return;
    const block = n / AD_EVERY - 1;
    if (block >= adSlot.repeat.blocks) return;
    feedNodes.push(
      <div key={`ad-${block}`} className="col-span-full my-1">
        <SponsoredRail slot="searchSponsored" block={block} category={searchCategoryId} ready={!resolvingCategory} />
      </div>
    );
  });

  return (
    <main className="min-h-screen bg-white">
      <h1 className="sr-only">Search Cosora</h1>
      {/* ── Top bar: logo + back/input/mic ── */}
      <div className="sticky top-0 z-30 bg-white border-b border-gray-100">
        <div className="max-w-2xl lg:max-w-6xl mx-auto px-4 lg:px-6 pt-3 pb-2.5">
          <Link to="/home/new-arrivals" className="mb-2 inline-block">
            <CosoraLogo height={22} />
          </Link>

          <div className="flex items-center gap-2">
            <button onClick={goBack} aria-label="Go back" className="shrink-0 p-1 -ml-1">
              <ArrowLeft className="w-5 h-5 text-gray-700" />
            </button>
            <div className="flex-1 flex items-center gap-2 bg-gray-100 rounded-full px-3.5 py-2 lg:py-2.5">
              <SearchIcon className="w-4 h-4 text-gray-400 shrink-0" />
              <input
                ref={inputRef}
                autoFocus
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") runSearch(query); if (e.key === "Escape") closeDropdown(); }}
                aria-label="Search for items or brands"
                placeholder="Search for items or brands"
                className="flex-1 min-w-0 bg-transparent text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none"
              />
              {query && (
                <button onClick={() => setQuery("")} aria-label="Clear search" className="shrink-0">
                  <X className="w-4 h-4 text-gray-400" />
                </button>
              )}
              <button
                onClick={onMicClick}
                aria-label={listening ? "Stop voice search" : "Search by voice"}
                aria-pressed={listening}
                className={cn(
                  "shrink-0 flex items-center justify-center rounded-full transition-colors",
                  listening ? "w-6 h-6 bg-brand-buyer text-white animate-pulse" : "text-brand-buyer"
                )}
              >
                <Mic className={cn(listening ? "w-3.5 h-3.5" : "w-4 h-4")} />
              </button>
            </div>
          </div>

          {/* Live "listening" hint */}
          <AnimatePresence>
            {listening && (
              <motion.p
                initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }}
                className="mt-2 flex items-center gap-2 text-xs font-medium text-brand-buyer"
              >
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand-buyer/60" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-brand-buyer" />
                </span>
                Listening… speak now
              </motion.p>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* ── Content area (default state) with search-overlay layered on top ── */}
      <div className="relative">
        <motion.div
          className="max-w-2xl lg:max-w-6xl mx-auto px-4 lg:px-6 pb-24"
          variants={reduced ? {} : page} initial={entrance()} animate="show"
        >
          {/* Photo search */}
          <motion.div variants={section} className="pt-4">
            <p className="text-xs font-bold text-gray-400 tracking-wider mb-2">PHOTO SEARCH</p>
            <div className="grid grid-cols-2 gap-3">
              <motion.button
                whileTap={{ scale: 0.97 }}
                onClick={() => cameraRef.current?.click()}
                className="flex items-center justify-center gap-2 border border-gray-200 rounded-xl py-3 text-sm font-semibold text-gray-700 hover:border-gray-300 transition-colors"
              >
                <Camera className="w-4 h-4" /> Click a photo
              </motion.button>
              <motion.button
                whileTap={{ scale: 0.97 }}
                onClick={() => galleryRef.current?.click()}
                className="flex items-center justify-center gap-2 border border-gray-200 rounded-xl py-3 text-sm font-semibold text-gray-700 hover:border-gray-300 transition-colors"
              >
                <ImagePlus className="w-4 h-4" /> Select a photo
              </motion.button>
            </div>
            {/* Hidden inputs: camera capture + gallery pick */}
            <input
              ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden"
              onChange={(e) => { void handleImageFile(e.target.files?.[0]); e.currentTarget.value = ""; }}
            />
            <input
              ref={galleryRef} type="file" accept="image/*" className="hidden"
              onChange={(e) => { void handleImageFile(e.target.files?.[0]); e.currentTarget.value = ""; }}
            />
          </motion.div>

          {/* Trending: what buyers searched, measured nightly. Loading shows a skeleton; with nothing
              that qualifies (or the switch off) the section isn't there at all. Terms are what people
              typed, so they aren't translated; categories are Cosora's own names, so they are. */}
          {trendsLoading ? (
            <div className="pt-5" aria-hidden="true">
              <div className="h-4 w-36 rounded bg-gray-100 mb-2" />
              <div className="flex gap-2">
                {[0, 1, 2, 3].map((i) => <div key={i} className="h-7 w-20 rounded-full bg-gray-100" />)}
              </div>
            </div>
          ) : trends && (
            <motion.div variants={section} className="pt-5" data-testid="trending-searches">
              <p className="inline-flex items-center gap-1.5 text-sm font-bold text-gray-900 mb-2">
                <TrendingUp className="w-4 h-4 text-brand-buyer" />
                {trends.window === "day" ? "Trending yesterday" : trends.window === "week" ? "Trending this week" : "Trending this month"}
              </p>
              {trends.terms.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {trends.terms.map((term) => (
                    <motion.button
                      whileTap={{ scale: 0.96 }}
                      key={term}
                      onClick={() => runSearch(term)}
                      data-testid="trending-term"
                      className="inline-flex items-center gap-1.5 bg-gray-100 hover:bg-gray-200 rounded-full px-3 py-1.5 transition-colors"
                    >
                      <SearchIcon className="w-3 h-3 text-gray-400" />
                      <span className="text-xs font-medium text-gray-700" data-no-translate>{term}</span>
                    </motion.button>
                  ))}
                </div>
              )}
              {trends.categories.length > 0 && (
                <>
                  {/* Typed terms are off for now (switch search_trending_terms, 2026-10-18): then the heading
                      leads straight into the categories, with no sub-label. */}
                  {trends.terms.length > 0 && (
                    <p className="text-xs font-semibold text-gray-500 mt-3 mb-2">Most searched categories</p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {trends.categories.map((name) => (
                      <motion.button
                        whileTap={{ scale: 0.96 }}
                        key={name}
                        onClick={() => runSearch(name)}
                        data-testid="trending-category"
                        className="inline-flex items-center gap-1.5 border border-gray-200 hover:border-gray-300 rounded-full px-3 py-1.5 transition-colors"
                      >
                        <LayoutGrid className="w-3 h-3 text-brand-buyer" />
                        <span className="text-xs font-medium text-gray-700">{name}</span>
                      </motion.button>
                    ))}
                  </div>
                </>
              )}
            </motion.div>
          )}

          {/* Recent keywords */}
          {recentKeywords.length > 0 && (
            <motion.div variants={section} className="pt-5">
              <div className="flex items-center justify-between mb-2">
                <p className="text-sm font-bold text-gray-900">Recent keywords</p>
                <button onClick={recent.clear} className="text-xs text-gray-400 hover:text-gray-600 transition-colors">Delete all</button>
              </div>
              <div className="flex flex-wrap gap-2">
                <AnimatePresence mode="popLayout">
                  {recentKeywords.map((k) => (
                    <motion.span
                      key={k} layout
                      initial={entrancesOn() ? { opacity: 0, scale: 0.9 } : false} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.85 }}
                      transition={{ duration: 0.18 }}
                      className="inline-flex items-center gap-1.5 bg-gray-100 rounded-full pl-3 pr-2 py-1.5"
                    >
                      <button onClick={() => runSearch(k)} className="text-xs font-medium text-gray-700">{k}</button>
                      <button onClick={() => removeRecent(k)} aria-label={`Remove ${k}`}><X className="w-3 h-3 text-gray-400" /></button>
                    </motion.span>
                  ))}
                </AnimatePresence>
              </div>
            </motion.div>
          )}

          {/* Browse by category — counted off the live catalogue. The number on
              each chip is how many live listings it actually holds, so an empty
              marketplace shows no chips rather than fabricated ones. */}
          {categoryRail.length > 0 && (
            <motion.div variants={section} className="pt-5">
              <p className="inline-flex items-center gap-1.5 text-sm font-bold text-gray-900 mb-2">
                <LayoutGrid className="w-4 h-4 text-brand-buyer" /> Browse by category
              </p>
              <div className="flex gap-2.5 overflow-x-auto pb-1 scrollbar-hide">
                {categoryRail.map((c) => {
                  const active = selectedCat === c.label;
                  return (
                    <motion.button
                      whileTap={{ scale: 0.96 }}
                      key={c.label}
                      onClick={() => setSelectedCat((cur) => (cur === c.label ? null : c.label))}
                      aria-pressed={active}
                      className={cn(
                        "flex items-center gap-1.5 shrink-0 rounded-full py-1.5 px-3.5 transition-colors",
                        active ? "bg-gray-900" : "bg-gray-100 hover:bg-gray-200"
                      )}
                    >
                      <span className={cn("text-xs font-medium whitespace-nowrap", active ? "text-white" : "text-gray-700")}>{c.label}</span>
                      <span className={cn("text-[10px] font-semibold", active ? "text-white/70" : "text-gray-400")}>{c.count}</span>
                    </motion.button>
                  );
                })}
              </div>
            </motion.div>
          )}

          {/* Live catalogue feed, optionally scoped by the category chip above.
              Previously headed "Sponsored" — nothing here is paid placement, so
              the label was a false claim on the buyer's read of the ranking.
              The greeting names the signed-in buyer, or "Guest" (see greetName). */}
          <motion.div variants={section} className="pt-6">
            {greetName === null ? (
              <div className="h-5 w-44 rounded bg-gray-100 mb-3" aria-hidden="true" />
            ) : (
              <p className="text-sm mb-3" data-testid="search-greeting">
                {greetName && (
                  <>
                    {/* A person's own name is never translated; "Guest" is Cosora's word, so it is. */}
                    <span className="text-blue-600 font-semibold" data-no-translate={session ? true : undefined}>{greetName}</span>
                    <span className="text-gray-900 font-bold">, </span>
                  </>
                )}
                <span className="text-gray-900 font-bold">
                  {selectedCat
                    ? (greetName ? `browsing ${selectedCat}` : `Browsing ${selectedCat}`)
                    : (greetName ? "here's what's live" : "Here's what's live")}
                </span>
              </p>
            )}
            <motion.div key={selectedCat ?? "all"} variants={reduced ? {} : listContainer} initial={entrance()} animate="show" className="grid grid-cols-2 lg:grid-cols-4 gap-3 lg:gap-5">
              {feedNodes}
            </motion.div>
            <div ref={loadMoreRef} className="py-6 text-center text-xs text-gray-400">
              {feed.isFetchingNextPage ? "Loading more..." : feed.hasNextPage ? "Scroll for more" : recommended.length > 0 ? "That's everything listed right now." : ""}
            </div>
          </motion.div>

          {/* Quick picks — plain search shortcuts. The old version framed these
              as "Father's Day gifting top picks", a seasonal claim tied to no
              campaign and no data, and sat beside a "Popular search categories /
              For Him" grid built on picsum placeholder photography. */}
          <motion.div variants={section} className="pt-2">
            <div className="rounded-xl bg-brand-buyer/5 p-4">
              <p className="text-sm font-bold text-gray-900">Jump to a category</p>
              <div className="flex gap-3 mt-3 overflow-x-auto scrollbar-hide">
                {QUICK_PICKS.map((g) => (
                  <motion.button whileTap={{ scale: 0.95 }} key={g.label} onClick={() => runSearch(g.label)} className="flex flex-col items-center gap-1.5 shrink-0">
                    <div className="w-12 h-12 rounded-full bg-white flex items-center justify-center shadow-sm">
                      <g.icon className="w-5 h-5 text-brand-buyer" />
                    </div>
                    <span className="text-[10px] text-gray-600 font-medium whitespace-nowrap">{g.label}</span>
                  </motion.button>
                ))}
              </div>
            </div>
          </motion.div>
        </motion.div>

        {/* ── Autocomplete overlay (scrim dims content; dropdown = products then brands) ── */}
        <AnimatePresence>
          {isSearching && (
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="absolute inset-0 z-20 bg-black/40" onClick={closeDropdown}
            >
              <motion.div
                initial={reduced ? false : { opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2, ease: E }}
                className="bg-white shadow-sm" onClick={(e) => e.stopPropagation()}
              >
                <div className="max-w-2xl lg:max-w-6xl mx-auto px-4 lg:px-6 py-1">
                  {suggestLoading && suggestions.length === 0 && vendorSuggestions.length === 0 ? (
                    <p className="py-6 text-center text-sm text-gray-400">Searching…</p>
                  ) : suggestions.length === 0 && vendorSuggestions.length === 0 ? (
                    <p className="py-6 text-center text-sm text-gray-400">No matches for &ldquo;{query}&rdquo;</p>
                  ) : (
                    <>
                      {/* Categories and live listings. The trailing number is the
                          real count — live listings for a category, enquiries for
                          a product — not an invented search volume. */}
                      {suggestions.map((s) => (
                        <button
                          key={`${s.kind}-${s.refId}`}
                          onClick={() => (s.kind === "product" ? navigate(`/product/${s.refId}`) : runSearch(s.label))}
                          className="w-full flex items-center justify-between gap-3 py-2.5 border-b border-gray-50 last:border-0 text-left"
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            {s.kind === "category"
                              ? <LayoutGrid className="w-3.5 h-3.5 text-gray-300 shrink-0" />
                              : <SearchIcon className="w-3.5 h-3.5 text-gray-300 shrink-0" />}
                            <HighlightMatch text={s.label} query={query} />
                          </span>
                          {/* Nothing is said about a zero: "0 enquiries" reads as a warning. */}
                          {s.countHint > 0 && (
                          <span className="text-xs text-gray-500 shrink-0">
                            {s.kind === "category"
                              ? `${s.countHint} listing${s.countHint === 1 ? "" : "s"}`
                              : s.countHint === 1 ? "1 enquiry" : `${s.countHint.toLocaleString("en-IN")} enquiries`}
                          </span>
                          )}
                        </button>
                      ))}

                      {/* Real vendor storefronts on this marketplace, with real
                          follower counts, routing to a vendor id that exists. */}
                      {vendorSuggestions.map((b) => (
                        <button
                          key={`vendor-${b.refId}`}
                          onClick={() => navigate(`/vendor/${b.refId}`)}
                          className="w-full flex items-center gap-3 py-2.5 border-b border-gray-50 last:border-0 text-left"
                        >
                          <span className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center shrink-0">
                            <Store className="w-4 h-4 text-gray-400" />
                          </span>
                          <div className="min-w-0">
                            <p className="flex items-center gap-1 text-sm font-medium text-gray-800 truncate">
                              {b.label}
                              {b.verified && <BadgeCheck className="w-3.5 h-3.5 text-brand-buyer shrink-0" />}
                            </p>
                            {b.countHint > 0 && (
                            <p className="text-xs text-gray-500">
                              {b.countHint.toLocaleString("en-IN")} follower{b.countHint === 1 ? "" : "s"}
                            </p>
                            )}
                          </div>
                        </button>
                      ))}
                    </>
                  )}
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* ── Image-search analyzing overlay ── */}
      <AnimatePresence>
        {imagePreview && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-6"
            onClick={() => { if (!analyzing) setImagePreview(null); }}
          >
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.96, opacity: 0 }}
              className="w-full max-w-xs rounded-2xl bg-white overflow-hidden" onClick={(e) => e.stopPropagation()}
            >
              <div className="relative aspect-square bg-gray-100">
                <img src={imagePreview} alt="Selected" className="absolute inset-0 h-full w-full object-cover" />
                {analyzing && <div className="absolute inset-0 bg-black/40" />}
                {analyzing && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white">
                    <Loader2 className="w-8 h-8 animate-spin" />
                    <p className="text-sm font-semibold">Analyzing image…</p>
                    <p className="text-[11px] text-white/80">Finding matching products</p>
                  </div>
                )}
              </div>
              {!analyzing && (
                <button
                  onClick={() => setImagePreview(null)}
                  className="w-full py-3 text-sm font-semibold text-gray-600 hover:text-gray-900 transition-colors"
                >
                  Cancel
                </button>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <MobileBottomNav />
    </main>
  );
};

export default Search;
