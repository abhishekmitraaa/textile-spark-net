import { errorMessage } from "@/lib/errorMessage";
import { useState, useEffect, useRef, type Dispatch, type SetStateAction } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";

const E = [0.23, 1, 0.32, 1] as [number, number, number, number];
const TAP = { scale: 0.97 };
const TAP_T = { duration: 0.13, ease: E };

const page = {
  hidden: {},
  show: { transition: { staggerChildren: 0.07, delayChildren: 0.04 } },
};
const section = {
  hidden: { opacity: 0, y: 18 },
  show: { opacity: 1, y: 0, transition: { ease: E, duration: 0.38 } },
};
const listContainer = {
  show: { transition: { staggerChildren: 0.055 } },
};
const listItem = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: { ease: E, duration: 0.26 } },
};
import { useNavigate, Link, useSearchParams } from "react-router-dom";
import { supportChatHref } from "@/lib/supportContact";
import { useQueryClient } from "@tanstack/react-query";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { useAuth } from "@/contexts/AuthContext";
import { useMyAds, setCampaignRunning, deleteAd, useVendorCategories, useVendorHomeState, useAdReasonLabels, useMyAdManualWork, type AdRow } from "@/lib/queries/ads";
import { useFeatureFlag } from "@/lib/queries/featureFlags";
import { INDIA_STATES } from "@/data/indiaStates";
import { useLang } from "@/lib/i18n";
import { isBadgeCampaign, runStateOf, moderationReasonText } from "@/lib/campaignRunState";
import { AdTypePicture, hasAdTypeShot } from "@/components/vendor/AdPlacementShot";
import { EditCampaignDialog } from "@/components/vendor/EditCampaignDialog";
import { paidAdOutcome, freeAdOutcome, type AdCheckoutMessage } from "@/lib/adPaymentOutcome";
import { useMyProducts, type VendorProductRow } from "@/lib/queries/myProducts";
import { useVendorCalls, callAnalyticsForWindow, MISSED_CALLS_UNAVAILABLE } from "@/lib/queries/callAnalytics";
import { useAdPerformance, adCountersTotal, revenueBookedSince } from "@/lib/queries/adPerformance";
import { useLeadFunnelData, funnelForWindow, formatInrCompact } from "@/lib/queries/vendorAnalytics";
import { MarketingOptIn } from "@/components/MarketingOptIn";
import { useCheckoutOptIn } from "@/lib/marketingConsent";
import { AdAudienceNote, AdStartNote, campaignCategories } from "@/components/vendor/AdBuilderNotes";
import { createRazorpayOrder, openRazorpayCheckout, verifyRazorpayPayment, publishDemoAds, publishFreeAdOrder, adReachRefusal, type AdSpec } from "@/lib/queries/payments";
import { quoteAdDiscount, discountRefusal, DISCOUNT_CHECKOUT_TIMEOUT_S, type AdQuote } from "@/lib/queries/discounts";
import { DiscountCodeField } from "@/components/vendor/DiscountCodeField";
import { useVendorPlan } from "@/lib/queries/subscriptions";
import { useSellerRegistration, canPublish, type SellerRegistration } from "@/lib/queries/sellerRegistration";
import { useMyVendorProfile } from "@/lib/queries/vendorStore";
import { deliveryAddress } from "@/lib/deliveryAddress";
import { adStateAllowance, canRunAds, AD_SCOPE_LABEL, type AdLocationScope } from "@/lib/plan";
import { computeOrderRupees, priceLines, VERIFICATION_DAYS, VERIFICATION_LABEL, BROADCAST_MESSAGES, clampMessages, PER_MESSAGE_TYPES } from "@/lib/adPricing";
import { gstOn } from "@/lib/gst";
import { sellableAdTypes, MANUAL_AD_TYPES, hasManualAdType } from "@/lib/adSlots";
import { cn } from "@/lib/utils";
import { toast } from "@/lib/toast";
import {
  Phone, Eye, Users, TrendingUp, TrendingDown, PhoneMissed,
  MousePointerClick, ChevronLeft, ChevronRight, X, Plus, Check,
  Building2, ShoppingBag, List, Zap, Shield, BadgeCheck,
  Globe, Smartphone, Monitor, Facebook, BarChart3, Award, Radio,
  Search, Star, Store, Megaphone,
  Factory, Shirt, Boxes, ShieldCheck, PauseCircle,
} from "lucide-react";
import { cdnUrl } from "@/lib/imageCdn";
import { priceText } from "@/lib/currency";
import { useBackCloses } from "@/hooks/useBackCloses";

// ─────────────────────────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────────────────────────

interface AdType {
  id: string;
  name: string;
  price: string;
  period: string;
  description: string;
  Icon: React.ElementType;
}

// ─────────────────────────────────────────────────────────────
// DATA
// ─────────────────────────────────────────────────────────────

// The stats strip is windowed to 30 days where the data allows it, matching the
// "in the last one month" wording it has always carried. Which figures can and
// cannot be windowed is not a choice — see the StatsGrid comment below.
const ADS_STATS_WINDOW_DAYS = 30;

const AD_TYPES: AdType[] = [
  { id: "openListing",          name: "Open Listing Ad",             price: "₹22",  period: "/day", Icon: Megaphone,    description: "Boost your visibility in the open marketplace. Your products will be showcased to a wider audience browsing the general listings." },
  { id: "searchListing",        name: "Search Listing Ad",           price: "₹35",  period: "/day", Icon: Search,       description: "Appear at the top of search results when buyers look for products in your category. Targeted visibility for intent-driven buyers." },
  { id: "featuredProduct",      name: "Featured Product",            price: "₹55",  period: "/day", Icon: Star,         description: "Premium placement for your key products on category pages. The highest-visibility position for serious buyers." },
  { id: "storePromotion",       name: "Store Promotion",             price: "₹99",  period: "/day", Icon: Store,        description: "Promote your entire store for maximum brand exposure. Best for building long-term relationships with bulk buyers." },
  { id: "directBroadcast",      name: "Direct Broadcast",            price: "₹15",  period: "/msg", Icon: Radio,        description: "Cosora's team sends a message about your listing to buyers in its category. You choose how many messages, at ₹15 each." },
  { id: "wholesalerPick",       name: "Wholesaler Pick Ad",          price: "₹59",  period: "/day",     Icon: ShoppingBag,  description: "Get featured in the exclusive Wholesaler Pick section. 72-hour guaranteed exposure with bumps." },
  { id: "brandAd",              name: "Brand Ad",                    price: "₹69",  period: "/day",     Icon: Award,        description: "Showcase your entire brand story and collection. Drives visits via store and key product exposures." },
  { id: "websiteBanner",        name: "Website Banner Ad",           price: "₹89",  period: "/day", Icon: Globe,        description: "Large scale visibility on the Cosora desktop website. Maximum impact for site-wide brand awareness." },
  { id: "mobileBanner",         name: "Mobile Banner Ad",            price: "₹99",  period: "/day", Icon: Smartphone,   description: "Optimized banners for the Cosora mobile app. Reach on-the-go buyers with high-converting mobile placements." },
  { id: "webMobileCombo",       name: "Web & Mobile Combo",          price: "₹129", period: "/day",     Icon: Monitor,      description: "The ultimate visibility package. Reach buyers across all devices with synchronized desktop and mobile banners." },
  { id: "fbInsta",              name: "Facebook & Instagram Ad",     price: "₹59",  period: "/day",     Icon: Facebook,     description: "Cosora's team promotes your listing on Facebook and Instagram, with a link back to it on Cosora." },
  { id: "googleProduct",        name: "Google Product Ad",           price: "₹59",  period: "/day",     Icon: BarChart3,    description: "Cosora's team lists your product on Google Shopping, with a link back to it on Cosora." },
  { id: "socialCombo",          name: "Social Media Combo",          price: "₹99",  period: "/day",     Icon: Megaphone,    description: "Facebook, Instagram and Google Shopping together: Cosora's team sets up all three for your listing." },
  { id: "trustedSeal",          name: "Trusted Seal & Verified Badge",price: "₹44", period: "",     Icon: Shield,       description: "Boost conversion with a trusted seller badge on your profile and all product cards." },
  { id: "verifiedCertificate",  name: "Cosora Verified Certificate", price: "₹199", period: "",     Icon: BadgeCheck,   description: "Official premium trust signal. Verified certificate displayed on your full profile." },
];

/** A campaign sold only per message (Direct Broadcast): a per-day figure would be the order spread over its days. */
function perMessageOnly(placement: string | null | undefined): boolean {
  const ps = (placement ?? "").split(",").map((p) => p.trim()).filter(Boolean);
  return ps.length > 0 && ps.every((p) => PER_MESSAGE_TYPES.has(p));
}

// Ad types that grant a time-bound trust seal (mirrors the edge function).
const SEAL_AD_TYPES = new Set(["trustedSeal", "verifiedCertificate"]);
// What the campaign builder offers (SH-093, SH-094): ad types buyers actually see. The seal and the certificate are
// bought on their own in "Get verified"; types with no live slot yet aren't sold.
const SELLABLE = new Set<string>(sellableAdTypes());
const BUILDER_AD_TYPES = AD_TYPES.filter((a) => SELLABLE.has(a.id) && !SEAL_AD_TYPES.has(a.id));
// Done by hand by the Cosora team after approval (Mitra, 2026-11-17): they run outside the app, so the builder says so.
const MANUAL = new Set<string>(MANUAL_AD_TYPES);
function ManualTag() {
  return (
    <span className="mt-0.5 block text-[11px] font-semibold leading-snug text-amber-700">
      Set up by hand by the Cosora team
    </span>
  );
}
// A campaign goal pre-selects the placement types that actually serve it — this
// is what makes the goal picker do something real (see toggleGoal).
// Only types that are sold (SH-094): "Visit your website" and "Message you" picked website banners, Google Shopping and
// direct messages, which no buyer sees yet, so those goals aren't offered until they are.
const GOAL_PLACEMENTS: Record<string, string[]> = Object.fromEntries(
  Object.entries({
    visitProfile: ["storePromotion", "brandAd"],
    visitWebsite: ["websiteBanner", "googleProduct"],
    messageYou: ["directBroadcast"],
    mixOfActions: ["featuredProduct", "searchListing"],
  }).map(([goal, ids]) => [goal, ids.filter((id) => SELLABLE.has(id))]),
);

// Every line is something a vendor can check on Cosora (2026-11-14). It used to say every buyer is vetted, that
// ads reach millions and that thousands of suppliers had joined: none of it was measured.
const WHY_FEATURES = [
  { title: "Built for Business Buying",   desc: "Buyers post requirements and ask for quotes in bulk.",                         Icon: Boxes },
  { title: "Fashion & Sourcing Focus",    desc: "Built specifically for fashion, textiles, and related industries.",                   Icon: Shirt },
  { title: "Built for Suppliers",         desc: "Manufacturers, wholesalers, job workers and service providers sell here.",            Icon: Factory },
  { title: "India & Overseas Buyers",     desc: "Buyers in India and abroad post requirements on the same platform.",                  Icon: Globe },
  { title: "Reviewed Before It Runs",     desc: "Cosora checks every ad's picture, text and products before buyers see it.",           Icon: ShieldCheck },
  { title: "You See the Numbers",         desc: "Impressions, clicks and click-through rate for every campaign, on this page.",       Icon: BarChart3 },
];

const MANUFACTURERS_CARDS = [
  { title: "For Suppliers",       desc: "Manufacturers to job workers", Icon: Factory      },
  { title: "Export + Domestic",   desc: "Buyers in India and abroad",   Icon: Globe        },
  { title: "Reviewed Ads",        desc: "Checked before they run",      Icon: ShieldCheck  },
  { title: "Pause Anytime",       desc: "Stop or resume a campaign",    Icon: PauseCircle  },
];

// What happens after "Create": replaces the "Success Stories" carousel of six invented advertisers and
// "5.9 Lakh+ Advertisers" (Mitra 2026-11-05: "Replace with honest copy"; claude.md exception lifted).
const HOW_IT_WORKS = [
  { title: "Pick the ad and products", desc: "Choose an ad type, the products it promotes, how long it runs and where it shows. You see the total before you pay." },
  { title: "Cosora reviews it",        desc: "After you pay, Cosora checks the picture, text and products. If something needs changing, you're told why." },
  { title: "It runs, you track it",    desc: "Once approved it runs for the days you chose. Your Campaigns shows its impressions, clicks and click-through rate." },
];

const FAQS = [
  { q: "How does advertising on Cosora work?",    a: "An ad puts your products or store in front of buyers on Cosora: in the open listings, search results, category pages and store promotions. You choose the ad type, the products, how long it runs and where it shows, and track its impressions and clicks." },
  { q: "What is the minimum budget required?",    a: "The lowest rate is ₹22 a day (Open Listing Ad), and a campaign runs for at least 3 days. You see the total before you pay." },
  { q: "How long does it take for my ad to go live?", a: "After you pay, Cosora reviews the ad's picture, text and products, and it runs once approved. Your Campaigns shows where it is." },
  { q: "Can I target specific cities or regions?", a: "Yes, on a paid plan. How many locations an ad can target depends on your plan; the plan page lists each one's reach." },
  { q: "How do I track my ad performance?",       a: "Your Campaigns, on this page, shows each campaign's impressions, clicks and click-through rate." },
  { q: "Can I pause or stop my ad campaign?",     a: "Absolutely. You can pause, resume, or stop your ads at any time. A paused ad keeps its remaining days until you resume it; Trusted Seal and Verified Certificate keep running while paused. No long-term commitments or cancellation fees." },
];

// ─────────────────────────────────────────────────────────────
// SUB-COMPONENTS
// ─────────────────────────────────────────────────────────────

// ── Header ──
function AdvHeader() {
  const navigate = useNavigate();
  return (
    // Desktop already has the sidebar + dashboard header for orientation, so the
    // mobile back-bar would just be a second stacked chrome row — hide it there.
    <div className="bg-white border-b border-gray-200 sticky top-0 z-10 lg:hidden">
      <div className="max-w-4xl mx-auto px-2 py-2">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate(-1)} aria-label="Back"
            className="p-2 hover:bg-gray-100 rounded-full transition-colors">
            <ChevronLeft className="w-6 h-6 text-gray-700" />
          </button>
          <h1 className="text-lg font-bold text-gray-900">Advertisements</h1>
        </div>
      </div>
    </div>
  );
}

// ── HeroSection ──
function HeroSection() {
  return (
    <div className="bg-white rounded-2xl p-6 border border-gray-200 shadow-sm lg:p-10">
      <div className="flex flex-col items-start gap-4 sm:flex-row sm:justify-between lg:items-center lg:gap-10">
        <div className="lg:max-w-2xl">
          {/* On desktop this eyebrow carries the page title the hidden back-bar used to. */}
          <div className="hidden lg:block text-[11px] font-bold uppercase tracking-[0.18em] text-brand-vendor mb-3">
            Advertise
          </div>
          <h2 className="text-2xl font-bold mb-2 text-gray-900 lg:text-4xl lg:mb-3 lg:text-balance">Boost Your Visibility</h2>
          <p className="text-gray-600 text-sm leading-relaxed lg:text-base">
            Promote your products to reach more buyers and get quality leads
          </p>
          <div className="hidden lg:flex items-center gap-6 mt-6">
            {[
              { k: "From ₹22", v: "per day" },
              { k: "Reviewed", v: "before it runs" },
              { k: "Anytime", v: "pause or stop" },
            ].map((m) => (
              <div key={m.k} className="flex flex-col">
                <span className="text-sm font-bold text-gray-900">{m.k}</span>
                <span className="text-xs text-gray-500">{m.v}</span>
              </div>
            ))}
          </div>
        </div>
        <a href="#adCreationSteps"
          className="bg-brand-vendor text-white px-4 py-2.5 rounded-lg text-sm font-semibold hover:bg-brand-vendor-deep transition-colors whitespace-nowrap shrink-0 lg:rounded-xl lg:px-7 lg:py-3.5 lg:text-base lg:shadow-lg lg:shadow-brand-vendor/20">
          Start Advertising
        </a>
      </div>
    </div>
  );
}

// ── StatsGrid ──
//
// Was a six-tile STATS constant of invented numbers ("77 calls", "27.2K views",
// "186 leads", "₹3 avg. cost/lead", "17 missed calls", "5K ad clicks"). Every
// tile now counts real rows, and the two that cannot be counted say so instead
// of showing a figure:
//
//   • Missed Calls — `calls` records (buyer_id, vendor_id, direction,
//     product_context, created_at) and nothing else. A row means the dialer was
//     opened, not that a call connected, so there is no missed-call signal to
//     count. Rendered as an em dash with the reason, never as a number.
//   • Business Profile Views / Ad Clicks — lifetime counters
//     (products.views_count, advertisements.clicks) with no per-event date, so
//     they cannot be narrowed to 30 days. Labelled "lifetime".
//
// "Avg. Cost/Lead" is gone on purpose and must not come back: Cosora ads are
// flat-rate prepaid placements, not an auction, so there is no cost per lead to
// compute. Its replacement is revenue booked over leads across the same window
// — the same wording Cosora-Admin AdsMonitoring.tsx uses.
function StatsGrid() {
  const { user } = useAuth();
  const { data: myProducts = [] } = useMyProducts(user?.id);
  const { data: callRows } = useVendorCalls(user?.id);
  const { data: funnelData } = useLeadFunnelData(user?.id);
  const { data: adPerf } = useAdPerformance(user?.id);

  const days = ADS_STATS_WINDOW_DAYS;
  const calls = callAnalyticsForWindow(callRows, days);
  const funnel = funnelForWindow(funnelData, days);
  const counters = adCountersTotal(adPerf);
  const revenueBooked = revenueBookedSince(adPerf, days);
  const profileViews = myProducts.reduce((sum, p) => sum + p.views, 0);
  const campaignCount = adPerf?.campaigns.length ?? 0;

  const trendWord = (n: number | null): "up" | "down" | "flat" =>
    n == null ? "flat" : n > 0 ? "up" : n < 0 ? "down" : "flat";

  const stats: {
    Icon: React.ElementType; value: string; label: string; subtext: string;
    trend: "up" | "down" | "flat"; color: string; bg: string; unavailable?: boolean;
  }[] = [
    {
      Icon: Phone, value: String(calls.inbound), label: "Phone Calls Received",
      subtext: calls.trendPct != null
        ? `${calls.trendPct >= 0 ? "+" : ""}${calls.trendPct}% vs previous 30 days`
        : `${calls.today} today · last 30 days`,
      trend: trendWord(calls.trendPct), color: "text-brand-vendor", bg: "bg-brand-vendor/10",
    },
    {
      Icon: Eye, value: profileViews.toLocaleString("en-IN"), label: "Listing Views",
      subtext: "lifetime, across your listings", trend: "flat",
      color: "text-brand-vendor", bg: "bg-brand-vendor/10",
    },
    {
      // Posted in the last 30 days, closed ones included: not "Open Leads", which Seller Home counts (2026-12-23: 205
      // here against 101 there).
      Icon: Users, value: String(funnel.leads), label: "Buyer requirements",
      subtext: funnel.directLeads > 0
        ? `${funnel.directLeads} sent to you directly · last 30 days`
        : "you could quote on · last 30 days",
      trend: "flat", color: "text-brand-vendor", bg: "bg-brand-vendor/10",
    },
    {
      Icon: TrendingUp,
      value: funnel.leads > 0 && revenueBooked > 0 ? formatInrCompact(revenueBooked / funnel.leads) : "—",
      label: "Revenue Booked / Lead",
      subtext: revenueBooked > 0
        ? `${formatInrCompact(revenueBooked)} booked over ${funnel.leads} lead${funnel.leads === 1 ? "" : "s"}`
        : "no paid ad orders in the last 30 days",
      trend: "flat", color: "text-brand-vendor", bg: "bg-brand-vendor/10",
      unavailable: !(funnel.leads > 0 && revenueBooked > 0),
    },
    {
      Icon: PhoneMissed, value: "—", label: "Missed Calls",
      subtext: MISSED_CALLS_UNAVAILABLE, trend: "flat",
      color: "text-gray-400", bg: "bg-gray-100", unavailable: true,
    },
    {
      Icon: MousePointerClick, value: counters.clicks.toLocaleString("en-IN"), label: "Ad Clicks",
      subtext: `lifetime across ${campaignCount} campaign${campaignCount === 1 ? "" : "s"}`,
      trend: "flat", color: "text-brand-vendor", bg: "bg-brand-vendor/10",
    },
  ];

  return (
    // The vendor sidebar eats 256px, so the six-across strip only earns its keep
    // past ~1400px — below that three columns keeps the labels readable.
    <motion.div variants={listContainer} className="grid grid-cols-2 gap-3 lg:grid-cols-3 min-[1400px]:grid-cols-6">
      {stats.map((s) => (
        <motion.div key={s.label} variants={listItem} className="bg-white rounded-xl p-4 border border-gray-200 hover:shadow-md transition-shadow min-[1400px]:p-5">
          <div className="flex items-start justify-between mb-3">
            <div className="flex items-center gap-2">
              <div className={cn("p-2 rounded-lg", s.bg)}>
                <s.Icon className={cn("w-5 h-5", s.color)} />
              </div>
              <div className={cn("text-2xl font-bold lg:tabular-nums", s.unavailable ? "text-gray-400" : "text-gray-900")}>
                {s.value}
              </div>
            </div>
            {s.trend === "up"
              ? <TrendingUp className="w-4 h-4 text-green-500" />
              : s.trend === "down"
                ? <TrendingDown className="w-4 h-4 text-red-500" />
                : null}
          </div>
          <div className="text-xs text-gray-600 mb-1">{s.label}</div>
          <div className={cn(
            "text-xs font-medium leading-snug",
            s.unavailable ? "text-gray-400" : s.trend === "up" ? "text-green-600" : s.trend === "down" ? "text-red-600" : "text-gray-500",
          )}>
            {s.subtext}
          </div>
        </motion.div>
      ))}
    </motion.div>
  );
}

// ── CompetitorAds ──
// `inRail` — the panel sits beside the campaigns table on wide screens, so it
// stays a single stacked column there; on its own it pairs up side by side
// rather than leaving a full-width row mostly empty.
function CompetitorAdsLink({ inRail }: { inRail: boolean }) {
  const navigate = useNavigate();
  return (
    <div className={cn(
      "bg-white rounded-xl p-4 border border-gray-200 space-y-4 lg:h-full lg:p-6 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-6 lg:content-start",
      inRail && "min-[1400px]:grid-cols-1 min-[1400px]:gap-5",
    )}>
      {/* Competitor Ads */}
      <div>
        <div className="flex items-center gap-3 mb-2">
          <Building2 className="w-5 h-5 text-brand-vendor" />
          <h3 className="text-sm font-semibold text-gray-900">Category Benchmarks</h3>
        </div>
        <p className="text-xs text-gray-600 mb-1">How your listings compare with sellers in your categories. No seller is named.</p>
        <button onClick={() => navigate("/competitor-ads")}
          className="flex min-h-[44px] items-center gap-1 text-xs text-brand-vendor font-semibold hover:underline">
          View benchmarks <ChevronRight className="w-3 h-3" />
        </button>
      </div>

      <div className={cn("border-t border-gray-100 lg:hidden", inRail && "min-[1400px]:block")} />

      {/* Old Advertisements */}
      <div>
        <div className="flex items-center gap-3 mb-2">
          <BarChart3 className="w-5 h-5 text-brand-vendor" />
          <h3 className="text-sm font-semibold text-gray-900">Your Campaigns</h3>
        </div>
        <p className="text-xs text-gray-600 mb-1">Running, waiting for review and past campaigns</p>
        <button onClick={() => navigate("/old-advertisements")}
          className="flex min-h-[44px] items-center gap-1 text-xs text-brand-vendor font-semibold hover:underline">
          View your campaigns <ChevronRight className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
}

// ── PricingHeader ──
function PricingHeader() {
  return (
    <div className="bg-white rounded-xl p-6 border border-gray-200 lg:py-10">
      <div className="text-center">
        <div className="text-brand-vendor text-xs font-semibold mb-2 tracking-[0.18em] uppercase">Pay per ad</div>
        <h2 className="text-2xl font-bold text-gray-900 mb-2 lg:text-3xl">Simple, Transparent Pricing</h2>
        <p className="text-sm text-gray-600 leading-relaxed lg:max-w-2xl lg:mx-auto lg:text-base">
          Choose your listings, how long the campaign runs and who sees it. You pay once for each campaign, at the price shown before you pay.
        </p>
        <p className="mt-2 text-xs font-semibold text-gray-500" data-testid="prices-exclude-gst">Prices exclude 18% GST, added at checkout.</p>
      </div>
    </div>
  );
}

// ── AdCreationSteps ──
function AdCreationSteps({
  products,
  selectedAdTypes, setSelectedAdTypes,
  selectedProducts, setSelectedProducts,
  selectedDuration, setSelectedDuration,
  selectedCities, setSelectedCities,
  selectedCategories, setSelectedCategories,
  selectedGoals, setSelectedGoals,
  showMoreAdTypes, setShowMoreAdTypes,
  cityLimit, scopeLabel, vendorCats, planGrantsSeal, planName,
  stateTargeting, allowCountries, selectedCountries, setSelectedCountries,
  broadcastMessages, setBroadcastMessages,
}: {
  products: VendorProductRow[];
  /** Direct Broadcast's messages per listing, as typed (clamped when it's priced). */
  broadcastMessages: string; setBroadcastMessages: (v: string) => void;
  selectedAdTypes: string[]; setSelectedAdTypes: Dispatch<SetStateAction<string[]>>;
  selectedProducts: string[]; setSelectedProducts: (v: string[]) => void;
  selectedDuration: string; setSelectedDuration: (v: string) => void;
  selectedCities: string[]; setSelectedCities: (v: string[]) => void;
  selectedCategories: string[]; setSelectedCategories: (v: string[]) => void;
  selectedGoals: string[]; setSelectedGoals: (v: string[]) => void;
  showMoreAdTypes: boolean; setShowMoreAdTypes: (v: boolean) => void;
  cityLimit: number; scopeLabel: string;
  vendorCats: { id: string; name: string }[];
  planGrantsSeal: boolean; planName: string;
  /** State targeting (subscriptions P5): selectedCities then holds state codes, not city keys. */
  stateTargeting: boolean;
  /** VIP: the ad may also reach buyers in chosen countries outside India. */
  allowCountries: boolean;
  selectedCountries: string[]; setSelectedCountries: (v: string[]) => void;
}) {
  const [expandedId, setExpandedId] = useState<string | null>("openListing");
  // Once ads take turns, a campaign with no category chosen is matched by its listing's own (ads_for_place()).
  const adsMatchBuyers = useFeatureFlag("ad_rotation") === true;
  const lang = useLang();
  // Country names in the reader's language, from the browser (P7 brings Cosora's own list).
  const countryName = (code: string) => {
    try {
      return new Intl.DisplayNames([lang === "hi" ? "hi" : lang === "gu" ? "gu" : "en"], { type: "region" }).of(code) ?? code;
    } catch {
      return code;
    }
  };
  const toggleCountry = (code: string) => {
    setSelectedCountries(selectedCountries.includes(code) ? selectedCountries.filter((c) => c !== code) : [...selectedCountries, code]);
  };

  const toggleAdType = (ad: AdType) => {
    // Don't let a vendor pay for a trust seal their plan already includes.
    if (SEAL_AD_TYPES.has(ad.id) && planGrantsSeal && !selectedAdTypes.includes(ad.id)) {
      toast.info(`Trust seal is already included in your ${planName} plan`, { description: "No need to buy it separately." });
      return;
    }
    if (selectedAdTypes.includes(ad.id)) {
      setSelectedAdTypes(selectedAdTypes.filter(id => id !== ad.id));
      if (expandedId === ad.id) setExpandedId(null);
    } else {
      setSelectedAdTypes([...selectedAdTypes, ad.id]);
      setExpandedId(ad.id);
    }
  };

  const toggleProduct = (id: string) => {
    setSelectedProducts(
      selectedProducts.includes(id) ? selectedProducts.filter(p => p !== id) : [...selectedProducts, id]
    );
  };

  const toggleCity = (v: string) => {
    const isOn = selectedCities.includes(v);
    // Plan ad-location scope: cap how many locations a tier can target
    // (1 state / 4 states / pan-India = unlimited). Removing is always allowed.
    if (!isOn && cityLimit === 0) {
      // The Free plan: "Your plan targets up to 0 location (No ad targeting)" (2026-12-23).
      toast.error("Ads need a paid plan", { description: "Upgrade to choose where your ads are shown." });
      return;
    }
    if (!isOn && Number.isFinite(cityLimit) && selectedCities.length >= cityLimit) {
      toast.error(`Your plan targets up to ${cityLimit} location${cityLimit > 1 ? "s" : ""} (${scopeLabel})`, {
        description: "Upgrade for wider ad reach.",
      });
      return;
    }
    setSelectedCities(isOn ? selectedCities.filter(c => c !== v) : [...selectedCities, v]);
  };

  // Real DB category ids (no "all" pseudo-value — empty = untargeted = all buyers).
  const toggleCategory = (v: string) => {
    setSelectedCategories(
      selectedCategories.includes(v) ? selectedCategories.filter(c => c !== v) : [...selectedCategories, v]
    );
  };

  // Goals do something real: toggling a goal on pre-selects the placement types
  // that best serve it (union with the current selection).
  const toggleGoal = (v: string) => {
    if (selectedGoals.includes(v)) {
      setSelectedGoals(selectedGoals.filter(g => g !== v));
      return;
    }
    setSelectedGoals([...selectedGoals, v]);
    const suggested = GOAL_PLACEMENTS[v] ?? [];
    const toAdd = suggested.filter((id) => !selectedAdTypes.includes(id));
    if (!toAdd.length) return;
    const names = toAdd.map((id) => AD_TYPES.find((a) => a.id === id)?.name).filter(Boolean).join(", ");
    // A goal only suggests once an ad type is chosen: "Message you" used to add Direct Broadcast (₹1,500 for 100
    // messages) to the bill with nothing but a 4-second message to say so (vendor check 2026-12-23).
    if (selectedAdTypes.length) {
      toast("Suits this goal: " + names, {
        description: "Add it to this campaign if you want it. The total below changes when you do.",
        duration: 10_000,
        action: { label: "Add", onClick: () => setSelectedAdTypes((cur) => [...cur, ...toAdd.filter((id) => !cur.includes(id))]) },
      });
      return;
    }
    setSelectedAdTypes(toAdd);
    toast.success("Ad types suggested for your goal", { description: names });
  };

  const displayed = showMoreAdTypes ? BUILDER_AD_TYPES : BUILDER_AD_TYPES.slice(0, 5);

  const DURATIONS = [{ value: "3", label: "3" }, { value: "7", label: "7" }, { value: "14", label: "14" }, { value: "30", label: "30" }];
  const CITIES = ["mumbai", "delhi", "allIndia", "south", "chennai", "kolkata", "west", "export", "pune", "ahmedabad"];
  const CITY_LABELS: Record<string, string> = { mumbai: "Mumbai", delhi: "Delhi", allIndia: "All India", south: "South", chennai: "Chennai", kolkata: "Kolkata", west: "West", export: "Export", pune: "Pune", ahmedabad: "Ahmedabad" };
  // Where Indian textiles are bought most from abroad (ISO codes; names come from the browser).
  const AD_COUNTRIES = "US GB AE SA DE FR IT ES NL BD LK NP AU CA JP SG".split(" ");
  const GOALS = [
    { value: "visitProfile",  title: "Visit your profile",  desc: "Best for brand awareness and follows"   },
    { value: "visitWebsite",  title: "Visit your website",  desc: "Best for online sales and bookings"     },
    { value: "messageYou",    title: "Message you",         desc: "Best for building direct trust"         },
    { value: "mixOfActions",  title: "A mix of actions",    desc: "Best for multiple goals"                },
  ].filter((g) => (GOAL_PLACEMENTS[g.value] ?? []).length > 0);

  return (
    <section id="adCreationSteps" className="bg-white rounded-xl p-4 md:p-6 border border-gray-200 lg:p-8 xl:scroll-mt-24">
      <div className="mb-6 lg:mb-8">
        <h3 className="text-lg md:text-xl font-bold text-gray-900 mb-2 lg:text-2xl">Create Your Ad in 3 Steps</h3>
        <p className="text-sm text-gray-600">Select products from your catalogue, choose targeting, and send it for review</p>
      </div>

      <div className="space-y-12 lg:space-y-14">
        {/* ── Step 1: Ad Type ── */}
        <div>
          <div className="flex items-center gap-3 mb-6">
            <div className="w-8 h-8 rounded-full bg-brand-vendor text-white flex items-center justify-center text-sm font-bold shadow-md">1</div>
            <h4 className="text-base md:text-lg font-bold text-gray-900">Choose Ad Type</h4>
          </div>

          <div className="space-y-3 pl-0 md:pl-11">
            {/* Desktop: every placement shows its artwork and description up front,
                so there is nothing to expand — the accordion below is mobile-only. */}
            <div className="hidden lg:grid lg:grid-cols-2 min-[1700px]:grid-cols-3 gap-4">
              {displayed.map(ad => {
                const on = selectedAdTypes.includes(ad.id);
                const included = SEAL_AD_TYPES.has(ad.id) && planGrantsSeal;
                return (
                  <button key={ad.id} onClick={() => toggleAdType(ad)} aria-pressed={on}
                    className={cn(
                      "group flex flex-col overflow-hidden rounded-2xl border-2 text-left transition-colors",
                      on ? "border-brand-vendor bg-brand-vendor/5" : "border-gray-100 bg-white hover:border-gray-200"
                    )}>
                    <div className="relative h-56 w-full overflow-hidden bg-gray-100">
                      <AdTypePicture id={ad.id} variant="card" className="h-full w-full pt-6" />
                      <span className="absolute left-3 top-3 flex h-7 w-7 items-center justify-center rounded-lg bg-white/95 shadow-sm">
                        <ad.Icon className="h-4 w-4 text-brand-vendor" />
                      </span>
                      <span className={cn(
                        "absolute right-3 top-3 flex h-6 w-6 items-center justify-center rounded-full border-2 transition-colors",
                        on ? "border-brand-vendor bg-brand-vendor" : "border-white/80 bg-white/90"
                      )}>
                        {on && <Check className="h-3.5 w-3.5 text-white" strokeWidth={4} />}
                      </span>
                    </div>
                    <div className="flex flex-1 flex-col p-4">
                      <h5 className="text-sm font-bold text-gray-900">{ad.name}</h5>
                      {MANUAL.has(ad.id) && <ManualTag />}
                      <p className="mt-1.5 text-xs leading-relaxed text-gray-500">{ad.description}</p>
                      <div className="mt-4 flex items-end justify-between border-t border-gray-100 pt-3">
                        {included ? (
                          <span className="rounded-full bg-green-100 px-2 py-1 text-[10px] font-bold text-green-700">
                            Included in {planName}
                          </span>
                        ) : (
                          <div className="flex items-baseline gap-1">
                            <span className="text-lg font-bold lg:tabular-nums text-gray-900">{ad.price}</span>
                            <span className="text-xs font-medium text-gray-500">{ad.period || "one-time"}</span>
                          </div>
                        )}
                        <span className={cn("text-[10px] font-bold uppercase tracking-wider transition-colors",
                          on ? "text-brand-vendor" : "text-gray-300 group-hover:text-gray-400")}>
                          {on ? "Selected" : "Select"}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 gap-3 lg:hidden">
              {displayed.map(ad => (
                <div key={ad.id} className="space-y-2">
                  <button
                    onClick={() => toggleAdType(ad)}
                    className={cn(
                      "w-full flex items-center justify-between p-4 rounded-xl border-2 transition-all",
                      selectedAdTypes.includes(ad.id)
                        ? "border-brand-vendor bg-brand-vendor/5"
                        : "border-gray-100 bg-white hover:border-gray-200"
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className={cn("w-5 h-5 shrink-0 rounded-full border-2 flex items-center justify-center",
                        selectedAdTypes.includes(ad.id) ? "border-brand-vendor" : "border-gray-300")}>
                        {selectedAdTypes.includes(ad.id) && <div className="w-3 h-3 bg-brand-vendor rounded-full" />}
                      </div>
                      <div className="min-w-0 text-left">
                        <span className="block text-sm font-bold text-gray-800">{ad.name}</span>
                        {MANUAL.has(ad.id) && <ManualTag />}
                      </div>
                    </div>
                    {SEAL_AD_TYPES.has(ad.id) && planGrantsSeal ? (
                      <span className="rounded-full bg-green-100 text-green-700 text-[10px] font-bold px-2 py-1 whitespace-nowrap">
                        Included in {planName}
                      </span>
                    ) : (
                      <div className="ml-3 flex shrink-0 items-center gap-1 text-right">
                        <span className="text-base font-bold text-gray-900">{ad.price}</span>
                        <span className="text-xs text-gray-500 font-medium">{ad.period}</span>
                      </div>
                    )}
                  </button>

                  {expandedId === ad.id && (
                    <div className="mx-1 overflow-hidden bg-white border border-brand-vendor/20 rounded-2xl shadow-sm">
                      <div className="flex flex-col md:flex-row">
                        <div className={cn("w-full overflow-hidden", hasAdTypeShot(ad.id) ? "md:w-80" : "md:w-48 h-32 md:h-auto")}>
                          <AdTypePicture id={ad.id} variant="panel" className="h-full w-full py-4" />
                        </div>
                        <div className="flex-1 p-5 flex flex-col justify-between bg-gradient-to-br from-white to-brand-vendor/5">
                          <div>
                            <h5 className="text-sm font-bold text-gray-900 mb-2">{ad.name}</h5>
                            <p className="text-xs text-gray-600 leading-relaxed font-medium">{ad.description}</p>
                          </div>
                          <div className="mt-3 flex justify-end">
                            <button onClick={() => setExpandedId(null)}
                              className="inline-flex min-h-[44px] items-center rounded-full border border-brand-vendor/30 px-5 text-xs font-bold text-brand-vendor transition-colors hover:bg-brand-vendor/5">
                              Close
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>

            <button
              onClick={() => setShowMoreAdTypes(!showMoreAdTypes)}
              className="w-full py-3 rounded-xl font-bold text-sm text-brand-vendor bg-brand-vendor/5 hover:bg-brand-vendor/10 transition-all border border-brand-vendor/20 lg:mx-auto lg:block lg:w-auto lg:px-12">
              {showMoreAdTypes ? "Show Less" : `More (${BUILDER_AD_TYPES.length - 5} more options)`}
            </button>

            {/* A manual ad type picked: what happens to it (Mitra, 2026-11-17). */}
            {selectedAdTypes.some((id) => MANUAL.has(id)) && (
              <div role="note" data-testid="manual-ad-banner" className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                <p className="font-bold">The Cosora team sets these up by hand</p>
                <p className="mt-1 text-xs leading-relaxed text-amber-800">
                  {selectedAdTypes.filter((id) => MANUAL.has(id)).map((id) => AD_TYPES.find((a) => a.id === id)?.name ?? id).join(", ")}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-amber-800">
                  These run outside the app. Once Cosora approves your campaign, our team sets them up for you and marks them
                  done under Your Campaigns, and you get a notice.
                </p>
              </div>
            )}

            {/* Direct Broadcast is bought by the message (Mitra, 2026-11-17, "add the field for message"). */}
            {selectedAdTypes.some((id) => PER_MESSAGE_TYPES.has(id)) && (
              <div className="rounded-2xl border border-gray-200 bg-white p-4" data-testid="broadcast-messages">
                <label htmlFor="broadcast-messages" className="text-sm font-bold text-gray-900">Messages per listing</label>
                <input
                  id="broadcast-messages"
                  type="number"
                  inputMode="numeric"
                  min={BROADCAST_MESSAGES.min}
                  max={BROADCAST_MESSAGES.max}
                  step={10}
                  value={broadcastMessages}
                  onChange={(e) => setBroadcastMessages(e.target.value)}
                  onBlur={() => setBroadcastMessages(String(clampMessages(broadcastMessages)))}
                  className="mt-2 w-40 rounded-xl border border-gray-300 px-3 py-2 text-base tabular-nums focus:border-brand-vendor-deep focus:outline-none"
                />
                <p className="mt-1.5 text-xs leading-relaxed text-gray-500">
                  {`₹15 a message, from ${BROADCAST_MESSAGES.min.toLocaleString("en-IN")} to ${BROADCAST_MESSAGES.max.toLocaleString("en-IN")}. Cosora's team sends them to buyers in your listing's category after approval.`}
                </p>
                {String(clampMessages(broadcastMessages)) !== broadcastMessages.trim() && (
                  <p className="mt-1 text-xs font-medium text-amber-700">
                    {`You'll be charged for ${clampMessages(broadcastMessages).toLocaleString("en-IN")} messages.`}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        {/* ── Step 2: Products & Duration ── */}
        <div>
          <div className="flex items-center gap-3 mb-6">
            <div className="w-8 h-8 rounded-full bg-brand-vendor text-white flex items-center justify-center text-sm font-bold shadow-md">2</div>
            <h4 className="text-base md:text-lg font-bold text-gray-900">Select Products</h4>
          </div>

          <div className="pl-0 md:pl-11 space-y-8 xl:grid xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] xl:items-start xl:gap-6 xl:space-y-0">
            {/* Product tiles — the vendor's real live products */}
            <div className="bg-gray-50/50 p-6 rounded-2xl border border-gray-100">
              <h5 className="text-sm font-bold text-gray-700 mb-4 flex items-center gap-2">
                <Building2 className="w-4 h-4" /> Pick the products to promote
              </h5>
              {products.length === 0 ? (
                <div className="rounded-xl border-2 border-dashed border-gray-200 bg-white p-6 text-center">
                  <p className="text-sm text-gray-500 mb-3">You have no live listings yet. Ads run on listings Cosora has approved.</p>
                  <Link to="/upload" className="inline-flex items-center gap-1.5 rounded-full bg-brand-vendor px-4 py-2 text-xs font-bold text-white hover:bg-brand-vendor-deep transition-colors">
                    <Plus className="w-4 h-4" /> Add a product
                  </Link>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-3 mb-3 sm:grid-cols-3 md:grid-cols-4">
                    {products.map(p => {
                      const on = selectedProducts.includes(p.id);
                      return (
                        <button key={p.id} onClick={() => toggleProduct(p.id)}
                          className={cn(
                            "group relative rounded-2xl border-2 overflow-hidden transition-all text-left",
                            on ? "border-brand-vendor shadow-lg shadow-brand-vendor/10" : "border-gray-200 hover:border-gray-300"
                          )}>
                          <div className="aspect-square bg-gray-100">
                            <img src={cdnUrl(p.image)} alt={p.name} className="h-full w-full object-cover" loading="lazy" />
                          </div>
                          {on && (
                            <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-brand-vendor text-white shadow">
                              <Check className="w-3 h-3" strokeWidth={4} />
                            </span>
                          )}
                          <div className="p-2">
                            <p className="line-clamp-2 text-xs font-semibold leading-snug text-gray-800" title={p.name}>{p.name}</p>
                            <p className="mt-0.5 text-[11px] text-gray-500">{p.priced ? priceText("₹", Number(p.price)) : "Price not set"}</p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-xs text-gray-500 font-medium">{selectedProducts.length} selected · each promoted product is a separate campaign</p>
                </>
              )}
            </div>

            {/* Duration */}
            <div className="bg-gray-50/50 p-6 rounded-2xl border border-gray-100">
              {/* No "Date Range" button (SH-099): it did nothing. The paid days start when Cosora approves the campaign. */}
              <div className="flex items-center justify-between mb-4">
                <h5 className="text-sm font-bold text-gray-700 flex items-center gap-2">
                  <MousePointerClick className="w-4 h-4" /> Duration
                </h5>
              </div>
              {/* Once the checkout rail claims 300px this column is too narrow for
                  four abreast — fold to 2×2 until there is room again. */}
              <div className="grid grid-cols-4 gap-2 mt-4 sm:gap-3 min-[1400px]:grid-cols-2 min-[1700px]:grid-cols-4">
                {DURATIONS.map(d => (
                  <button key={d.value} onClick={() => setSelectedDuration(d.value)}
                    className={cn(
                      "py-4 px-1 sm:px-2 rounded-xl text-center font-bold transition-all border-2",
                      selectedDuration === d.value
                        ? "bg-brand-vendor text-white border-brand-vendor shadow-lg shadow-brand-vendor/20"
                        : "bg-white text-gray-700 border-gray-100 hover:border-gray-200"
                    )}>
                    <div className="text-xl">{d.label}</div>
                    <div className="whitespace-nowrap text-[10px] uppercase tracking-wide opacity-80">Days</div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* ── Step 3: Target Audience ── */}
        <div>
          <div className="flex items-center gap-3 mb-6">
            <div className="w-8 h-8 rounded-full bg-brand-vendor text-white flex items-center justify-center text-sm font-bold shadow-md">3</div>
            <h4 className="text-base md:text-lg font-bold text-gray-900">Target Audience</h4>
          </div>

          <div className="pl-0 md:pl-11 space-y-6">
            <p className="text-sm text-gray-500 font-medium">Leave both empty to show your ad to every buyer.</p>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
              {/* Category — REAL: filters which buyers see the ad on category
                  pages (e.g. product-detail). Empty = shown to everyone. */}
              <div className="bg-gray-50/50 p-5 rounded-2xl border border-gray-100">
                <div className="flex items-center gap-2 mb-2">
                  <List className="w-4 h-4 text-gray-600" />
                  <span className="text-xs font-bold text-gray-700 uppercase tracking-wider">Category</span>
                </div>
                <p className="text-[11px] text-gray-400 mb-3">
                  {adsMatchBuyers
                    ? "Show this ad to buyers interested in these categories. Leave empty to go by each listing's own category."
                    : "Show this ad to buyers browsing these categories. Leave empty to show it to everyone."}
                </p>
                {vendorCats.length === 0 ? (
                  <p className="text-xs text-gray-400">Add products with a category to target by category.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {vendorCats.map(c => (
                      <button key={c.id} onClick={() => toggleCategory(c.id)}
                        className={cn(
                          "min-h-10 px-4 py-2 rounded-xl text-sm font-bold transition-all",
                          selectedCategories.includes(c.id)
                            ? "bg-brand-vendor text-white shadow-md"
                            : "bg-white text-gray-600 border border-gray-100 hover:border-gray-200"
                        )}>
                        {c.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <AdAudienceNote
                types={selectedAdTypes}
                states={stateTargeting ? selectedCities : []}
                categories={campaignCategories(selectedCategories,
                  products.filter((p) => selectedProducts.includes(p.id)).map((p) => p.categoryId), vendorCats)}
              />

              {/* Where the ad reaches (subscriptions P5): states, held to the plan, and on
                  VIP also countries. A buyer known to be in another state doesn't see it. */}
              {stateTargeting && (
                <div className="bg-gray-50/50 p-5 rounded-2xl border border-gray-100" data-testid="ad-states">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-gray-600" />
                      <span className="text-xs font-bold text-gray-700 uppercase tracking-wider">States</span>
                    </div>
                    <span className="rounded-full bg-brand-vendor/10 text-brand-vendor text-[10px] font-bold px-2 py-0.5">
                      Plan: {scopeLabel}
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-500 mb-3">
                    {Number.isFinite(cityLimit)
                      ? "Buyers in other states won't see this ad. Buyers whose state we don't know still can."
                      : "Choose states to reach only those. Leave them all unchosen to reach all of India."}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {INDIA_STATES.map((st) => (
                      <button key={st.code} onClick={() => toggleCity(st.code)} data-no-translate
                        aria-pressed={selectedCities.includes(st.code)} data-testid={`ad-state-${st.code}`}
                        className={cn(
                          "min-h-10 px-3 py-2 rounded-lg text-xs font-bold transition-all",
                          selectedCities.includes(st.code)
                            ? "bg-brand-vendor text-white shadow-md"
                            : "bg-white text-gray-600 border border-gray-100 hover:border-gray-200"
                        )}>
                        {lang === "hi" ? st.hi : lang === "gu" ? st.gu : st.name}
                      </button>
                    ))}
                  </div>
                  {allowCountries && (
                    <div className="mt-5 border-t border-gray-100 pt-4" data-testid="ad-countries">
                      <span className="text-xs font-bold text-gray-700 uppercase tracking-wider">Outside India</span>
                      <p className="mt-1 text-[11px] text-gray-500 mb-3">
                        Buyers in the countries you choose see this ad too. Part of your VIP plan.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {AD_COUNTRIES.map((code) => (
                          <button key={code} onClick={() => toggleCountry(code)} data-no-translate
                            aria-pressed={selectedCountries.includes(code)}
                            className={cn(
                              "min-h-10 px-3 py-2 rounded-lg text-xs font-bold transition-all",
                              selectedCountries.includes(code)
                                ? "bg-brand-vendor text-white shadow-md"
                                : "bg-white text-gray-600 border border-gray-100 hover:border-gray-200"
                            )}>
                            {countryName(code)}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* City — the older targeting, for accounts state targeting isn't on for yet. */}
              <div className={cn("bg-gray-50/50 p-5 rounded-2xl border border-gray-100", stateTargeting && "hidden")}>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-gray-600" />
                    <span className="text-xs font-bold text-gray-700 uppercase tracking-wider">City / Area</span>
                  </div>
                  <span className="rounded-full bg-brand-vendor/10 text-brand-vendor text-[10px] font-bold px-2 py-0.5">
                    Plan: {scopeLabel}
                  </span>
                </div>
                <p className="text-[11px] text-gray-400 mb-3">
                  Recorded on your campaign and limited by your plan's reach. Geo-based delivery is rolling out.
                </p>
                <div className="flex flex-wrap gap-2">
                  {CITIES.map(c => (
                    <button key={c} onClick={() => toggleCity(c)}
                      className={cn(
                        "min-h-10 px-3 py-2 rounded-lg text-xs font-bold transition-all",
                        selectedCities.includes(c)
                          ? "bg-brand-vendor text-white shadow-md"
                          : "bg-white text-gray-600 border border-gray-100 hover:border-gray-200"
                      )}>
                      {CITY_LABELS[c]}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Goal */}
            <div className="bg-white p-6 rounded-3xl border-2 border-brand-vendor/10 shadow-sm">
              <div className="flex items-center gap-2 mb-4">
                <TrendingUp className="w-5 h-5 text-brand-vendor" />
                <span className="text-xs font-bold text-gray-900 uppercase tracking-widest">Goal</span>
              </div>
              <div className="mb-6">
                <h3 className="text-lg md:text-xl font-bold text-gray-900 mb-2">What is the main goal of this ad?</h3>
                <p className="text-sm text-gray-500 font-medium">Choose a primary action for your potential customers.</p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {GOALS.map(g => (
                  <button key={g.value} onClick={() => toggleGoal(g.value)}
                    className={cn(
                      "w-full text-left p-5 rounded-2xl border-2 transition-all group",
                      selectedGoals.includes(g.value)
                        ? "border-brand-vendor bg-brand-vendor/5"
                        : "border-gray-100 bg-white hover:border-gray-200"
                    )}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1">
                        <div className="font-bold text-gray-900 mb-1 group-hover:text-brand-vendor transition-colors">{g.title}</div>
                        <div className="text-[11px] text-gray-500 font-medium leading-relaxed">{g.desc}</div>
                      </div>
                      <div className={cn(
                        "w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5",
                        selectedGoals.includes(g.value) ? "border-brand-vendor bg-brand-vendor" : "border-gray-200 bg-white"
                      )}>
                        {selectedGoals.includes(g.value) && <Check className="w-3 h-3 text-white" strokeWidth={4} />}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

// ── Payment modal (mock checkout — activates the ads on "pay") ──
function PaymentModal({
  open, onClose, amount, days, productCount, onPaid,
}: {
  open: boolean; onClose: () => void; amount: number; days: number; productCount: number;
  onPaid: () => Promise<void>;
}) {
  const [method, setMethod] = useState<"upi" | "card">("upi");
  const [paying, setPaying] = useState(false);
  useBackCloses(open, () => { if (!paying) onClose(); });

  const pay = async () => {
    setPaying(true);
    try {
      // Simulated gateway latency; a real integration (Razorpay/Stripe) would
      // open its checkout here and activate the ad on the webhook.
      await new Promise((r) => setTimeout(r, 900));
      await onPaid();
      onClose();
    } catch (e) {
      toast.error("Payment failed", { description: errorMessage(e) });
    } finally {
      setPaying(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[95] flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div className="w-full max-w-md bg-white rounded-t-2xl sm:rounded-2xl p-5"
            initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }}
            transition={{ type: "spring", stiffness: 300, damping: 28 }} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-gray-900">Complete payment</h3>
              <button onClick={onClose} aria-label="Close"><X className="w-5 h-5 text-gray-400" /></button>
            </div>

            <div className="rounded-2xl bg-brand-vendor/5 border border-brand-vendor/20 p-4 mb-4 text-center">
              <p className="text-xs text-gray-500">Amount payable</p>
              <p className="text-3xl font-extrabold text-gray-900 mt-0.5">₹{amount.toLocaleString("en-IN")}</p>
              {productCount > 0
                ? <p className="text-[11px] text-gray-500 mt-1">{productCount} product{productCount > 1 ? "s" : ""} · {days} days</p>
                : <p className="text-[11px] text-gray-500 mt-1">{days} days</p>}
            </div>

            <div className="grid grid-cols-2 gap-2 mb-4">
              {(["upi", "card"] as const).map((m) => (
                <button key={m} onClick={() => setMethod(m)}
                  className={cn("rounded-xl border-2 py-2.5 text-sm font-bold transition-all",
                    method === m ? "border-brand-vendor bg-brand-vendor/5 text-gray-900" : "border-gray-200 text-gray-500 hover:border-gray-300")}>
                  {m === "upi" ? "UPI" : "Card"}
                </button>
              ))}
            </div>

            {method === "upi" ? (
              <input inputMode="text" placeholder="yourname@upi"
                className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm mb-4 focus:outline-none focus:border-brand-vendor" />
            ) : (
              <div className="space-y-2 mb-4">
                <input inputMode="numeric" placeholder="Card number"
                  className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm focus:outline-none focus:border-brand-vendor" />
                <div className="grid grid-cols-2 gap-2">
                  <input placeholder="MM / YY" className="rounded-xl border border-gray-200 px-3 py-2.5 text-sm focus:outline-none focus:border-brand-vendor" />
                  <input inputMode="numeric" placeholder="CVV" className="rounded-xl border border-gray-200 px-3 py-2.5 text-sm focus:outline-none focus:border-brand-vendor" />
                </div>
              </div>
            )}

            <button onClick={pay} disabled={paying}
              className="w-full bg-brand-vendor-deep text-white py-3.5 rounded-2xl font-bold text-base hover:bg-brand-vendor/80 transition-all flex items-center justify-center gap-2 disabled:opacity-60">
              {paying ? "Processing…" : `Pay ₹${amount.toLocaleString("en-IN")}`}
            </button>
            <p className="mt-3 text-center text-[11px] text-amber-600">Demo checkout — no real charge. Add Razorpay keys to take live payments.</p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// The order the checkout sends: what the server prices, charges and publishes.
function buildAdSpec(
  products: VendorProductRow[], selectedAdTypes: string[], selectedProducts: string[], days: number,
  selectedCategories: string[], selectedCities: string[],
  stateTargeting = false, selectedCountries: string[] = [], broadcastMessages = "",
): AdSpec {
  return {
    placementIds: selectedAdTypes,
    days,
    // Only an order with a broadcast carries a message count; the server clamps it the same way.
    messages: selectedAdTypes.some((id) => PER_MESSAGE_TYPES.has(id)) ? clampMessages(broadcastMessages) : undefined,
    campaignLabel: selectedAdTypes.map(id => AD_TYPES.find(a => a.id === id)?.name).filter(Boolean).join(", ") || "Ad",
    items: selectedProducts.map((pid) => {
      const prod = products.find(p => p.id === pid);
      return { productId: pid, title: prod?.name ?? "Product", imageUrl: prod?.image ?? null };
    }),
    // Real targeting persisted on the campaign row (see edge functions).
    targetCategories: selectedCategories.length ? selectedCategories : undefined,
    // With state targeting the selection is state codes; without it, the older city keys.
    targetCities: !stateTargeting && selectedCities.length ? selectedCities : undefined,
    targetStates: stateTargeting && selectedCities.length ? selectedCities : undefined,
    targetCountries: stateTargeting && selectedCountries.length ? selectedCountries : undefined,
  };
}

// ── CostSummary ──
function CostSummary({
  products, selectedAdTypes, selectedProducts, selectedDuration, selectedCategories, selectedCities, vendorId, onCreated, canAds,
  stateTargeting, selectedCountries, broadcastMessages, planState, vendorCats,
}: {
  products: VendorProductRow[]; selectedAdTypes: string[]; selectedProducts: string[]; selectedDuration: string;
  selectedCategories: string[]; selectedCities: string[];
  vendorId?: string; onCreated: () => void; canAds: boolean;
  stateTargeting: boolean; selectedCountries: string[]; broadcastMessages: string;
  vendorCats: { id: string; name: string }[];
  /** Whether the plan is known yet (SH-099): signed out or loading, nothing says "your Free plan". */
  planState: "signedOut" | "loading" | "error" | "ready";
}) {
  const messages = clampMessages(broadcastMessages);
  const [payOpen, setPayOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  // A discount code (admin completion Phase 10). The quote is the server's: it
  // prices the order and says what the code takes off. When the order changes,
  // the same code is quoted again, and Pay waits for the new numbers.
  const [quote, setQuote] = useState<AdQuote | null>(null);
  const [quoteNote, setQuoteNote] = useState<string | null>(null);
  const [requoting, setRequoting] = useState(false);
  // Offers by WhatsApp and email (Mitra, 2026-11-24): never ticked for you, recorded with "checkout" on Pay.
  const optIn = useCheckoutOptIn();
  const quotedFor = useRef("");
  const specKey = [selectedAdTypes.join(","), selectedDuration, selectedProducts.join(","), messages].join("|");
  useEffect(() => {
    if (!quote || quotedFor.current === specKey || !selectedAdTypes.length || !selectedProducts.length) return;
    let cancelled = false;
    setRequoting(true);
    const t = setTimeout(async () => {
      const spec = buildAdSpec(products, selectedAdTypes, selectedProducts, parseInt(selectedDuration) || 1, selectedCategories, selectedCities, stateTargeting, selectedCountries, broadcastMessages);
      const res = await quoteAdDiscount(spec, quote.code);
      if (cancelled) return;
      setRequoting(false);
      if (res.quote) {
        quotedFor.current = specKey;
        setQuote(res.quote);
        setQuoteNote(null);
      } else {
        setQuote(null);
        setQuoteNote(res.message);
      }
    }, 400);
    return () => { cancelled = true; clearTimeout(t); setRequoting(false); };
    // specKey covers the order's contents; quote.code is the only part of the quote that matters here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [specKey, quote?.code]);

  if (!selectedAdTypes.length || !selectedProducts.length || !selectedDuration) {
    // Mobile keeps its original behaviour — nothing appears until the form is
    // complete. The desktop rail is a fixed column, so instead of collapsing to
    // an empty gutter it holds its place and names what is still missing.
    const checklist = [
      { label: "Choose an ad type", done: selectedAdTypes.length > 0 },
      { label: "Select products to promote", done: selectedProducts.length > 0 },
      { label: "Pick a duration", done: Boolean(selectedDuration) },
    ];
    return (
      <div className="hidden min-[1400px]:block bg-white rounded-xl p-6 border border-dashed border-gray-200">
        <h3 className="text-sm font-bold text-gray-900">Your campaign</h3>
        <p className="mt-1 text-xs leading-relaxed text-gray-500">
          Finish the steps and your cost appears here before you pay.
        </p>
        <ul className="mt-5 space-y-3">
          {checklist.map((c) => (
            <li key={c.label} className="flex items-center gap-2.5">
              <span className={cn("flex h-5 w-5 items-center justify-center rounded-full border-2",
                c.done ? "border-brand-vendor bg-brand-vendor" : "border-gray-200 bg-white")}>
                {c.done && <Check className="h-3 w-3 text-white" strokeWidth={4} />}
              </span>
              <span className={cn("text-xs font-semibold", c.done ? "text-gray-400 line-through" : "text-gray-700")}>
                {c.label}
              </span>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  // Free tier can't run ads (ad_location_scope = none) — show an upsell instead
  // of the checkout so enforcement happens at the point of action.
  if (planState !== "ready") {
    return (
      <div className="bg-white rounded-xl p-6 border border-gray-200 mt-6 text-center min-[1400px]:mt-0 min-[1400px]:text-left" data-testid="ads-plan-state">
        {planState === "signedOut" ? (
          <>
            <p className="text-base font-bold text-gray-900 mb-1">Sign in to advertise</p>
            <Link to="/login" className="text-sm font-semibold text-brand-vendor-deep hover:underline">Sign in</Link>
          </>
        ) : planState === "error" ? (
          <p className="text-sm text-gray-600">We couldn't check your plan. Reload the page to try again.</p>
        ) : (
          <p className="text-sm text-gray-500">Checking your plan…</p>
        )}
      </div>
    );
  }

  if (!canAds) {
    return (
      <div className="bg-white rounded-xl p-6 border border-amber-200 mt-6 text-center min-[1400px]:mt-0 min-[1400px]:text-left">
        <p className="text-base font-bold text-gray-900 mb-1">Advertising is a paid feature</p>
        <p className="text-sm text-gray-500 mb-4">Your current (Free) plan can't run ad campaigns. Upgrade to a paid plan to promote your products.</p>
        <p className="text-sm text-gray-500 mb-2">You can still get the Trusted Seal or the Verified Certificate on the Free plan.</p>
        <a href="#get-verified" className="mb-4 inline-block text-sm font-semibold text-brand-vendor-deep hover:underline">Get verified</a>
        <Link to="/subscription" className="inline-flex items-center gap-1.5 rounded-2xl bg-brand-vendor-deep px-6 py-3 text-sm font-bold text-white hover:bg-brand-vendor/80 transition-colors">
          View plans <ChevronRight className="w-4 h-4" />
        </Link>
      </div>
    );
  }

  const days = parseInt(selectedDuration) || 1;
  // The price shown here comes from the SAME module the payment path charges
  // from (src/lib/adPricing.ts mirrors supabase/functions/_shared/adPricing.ts,
  // and scripts/ad-pricing-check.mjs asserts they agree across 4000 generated
  // orders). It used to be a fourth hand-maintained copy of the formula.
  //
  // The visible change: trustedSeal and verifiedCertificate are now charged
  // ONCE for the account instead of once per product per day. A ₹199
  // certificate across 3 products on a 30-day campaign quoted ₹17,910 before.
  const total = computeOrderRupees(selectedAdTypes, days, selectedProducts.length, messages);
  const lines = priceLines(selectedAdTypes, days, selectedProducts.length, messages);
  // With a code applied, what the vendor pays is the server's quote. GST is on top of what is left (Mitra, 2026-12-06):
  // the same gstOn() the payment path charges with (src/lib/gst.ts, held to _shared/gst.ts by scripts/ad-pricing-check.mjs).
  const taxed = gstOn(quote ? quote.base : total);
  const payable = quote ? quote.total : taxed.total;

  const buildSpec = (): AdSpec =>
    buildAdSpec(products, selectedAdTypes, selectedProducts, days, selectedCategories, selectedCities, stateTargeting, selectedCountries, broadcastMessages);

  const applyCode = async (code: string): Promise<string | null> => {
    setQuoteNote(null);
    const res = await quoteAdDiscount(buildSpec(), code);
    if (!res.quote) return res.message;
    quotedFor.current = specKey;
    setQuote(res.quote);
    return null;
  };

  // The code was refused at the last step (its last use went, or it changed).
  const dropCode = (reason: string | undefined) => {
    setQuote(null);
    setQuoteNote(discountRefusal(reason));
  };

  const say = (m: AdCheckoutMessage) =>
    (m.kind === "success" ? toast.success : toast.error)(m.title, { description: m.description, duration: m.long ? 60_000 : undefined });

  // Fallback (no Razorpay keys): publish server-side from the spec after the
  // simulated checkout. Used by the mock PaymentModal. Ads are still created by
  // the server (the edge function), never inserted directly by the client.
  const publishDemo = async () => {
    const res = await publishDemoAds(buildSpec(), quote?.code);
    if (!res.ok && res.error === "discount") {
      setPayOpen(false);
      dropCode(res.reason);
      toast.error("Your discount code couldn't be used", { description: discountRefusal(res.reason) });
      return;
    }
    // The plan doesn't let the ad reach what was chosen (subscriptions P5).
    if (!res.ok && res.error === "ad_reach") throw new Error(adReachRefusal(res.reason));
    if (!res.ok) throw new Error(res.message || res.error || "Could not publish ads");
    onCreated();
    setQuote(null);
    toast.success("Your ads are waiting for Cosora's review", {
      description: `${res.count ?? selectedProducts.length} campaign${(res.count ?? selectedProducts.length) > 1 ? "s" : ""} sent for review. Your days start when Cosora approves them.`,
    });
  };

  // Primary path: real Razorpay checkout. Server creates the order + amount,
  // Razorpay collects payment, the server verifies the signature and publishes.
  const startCheckout = async () => {
    if (!vendorId) { toast.error("Sign in as a vendor to advertise"); return; }
    optIn.commit();
    const spec = buildSpec();
    setBusy(true);
    try {
      const order = await createRazorpayOrder(spec, quote?.code);
      if (order.discountReason) {
        dropCode(order.discountReason);
        return;
      }
      if (!order.configured) {
        // Gateway not wired yet → simulated checkout.
        setPayOpen(true);
        return;
      }
      if (order.free) {
        // The code took the order to ₹0: nothing to pay, so no Razorpay checkout.
        const published = await publishFreeAdOrder(order.orderId!);
        if (published.ok) {
          onCreated();
          setQuote(null);
        }
        say(freeAdOutcome(published, selectedProducts.length));
        return;
      }
      const res = await openRazorpayCheckout({
        keyId: order.keyId!,
        orderId: order.orderId!,
        amount: order.amount,
        name: "Cosora Ads",
        description: `${selectedProducts.length} campaign${selectedProducts.length > 1 ? "s" : ""} · ${days} days`,
        // A code's use is held for this order for 30 minutes; don't let checkout outlive it.
        timeout: quote ? DISCOUNT_CHECKOUT_TIMEOUT_S : undefined,
      });
      const verified = await verifyRazorpayPayment({
        orderId: res.razorpay_order_id,
        paymentId: res.razorpay_payment_id,
        signature: res.razorpay_signature,
      });
      if (verified.ok) {
        onCreated();
        setQuote(null);
      }
      // What happened to the money, in words (src/lib/adPaymentOutcome.ts): never "not charged" after a payment.
      say(paidAdOutcome(verified, res.razorpay_payment_id, selectedProducts.length));
    } catch (e) {
      if (e instanceof Error && e.message === "dismissed") toast.info("Payment cancelled");
      else toast.error("Checkout failed", { description: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-white rounded-xl p-6 border border-gray-200 mt-6 min-[1400px]:mt-0 min-[1400px]:shadow-sm">
      <div className="text-center mb-6 min-[1400px]:text-left">
        {/* One inline sentence reads well full-width; on a phone and in the 360px rail it
            stacks, so the amount gets its own line. */}
        <div className="flex flex-col items-center justify-center mb-3 sm:mb-2 sm:flex-row sm:gap-2 min-[1400px]:flex-col min-[1400px]:items-start min-[1400px]:gap-0 min-[1400px]:mb-3">
          <span className="text-gray-600 text-base min-[1400px]:text-xs min-[1400px]:font-semibold min-[1400px]:uppercase min-[1400px]:tracking-wider min-[1400px]:text-gray-400">Estimated Cost:</span>
          <span className="text-4xl font-bold text-gray-900 lg:tabular-nums min-[1400px]:leading-tight">₹{payable.toLocaleString("en-IN")}</span>
          <span className="text-gray-600 text-base min-[1400px]:text-sm">for {selectedDuration} days, incl. GST</span>
        </div>
        {/* A real per-line breakdown, not one blanket "× days × products"
            sentence. That sentence is now false for account-level placements —
            a Trusted Seal does not multiply by product count — and a vendor
            who cannot see WHY the total changed just sees a different number. */}
        <ul className="space-y-1 text-left text-sm text-gray-500 min-[1400px]:text-xs min-[1400px]:leading-relaxed">
          {lines.map((l) => (
            <li key={l.id} className="flex items-baseline justify-between gap-3">
              <span className="min-w-0">
                <span className="text-gray-700">{AD_TYPES.find(a => a.id === l.id)?.name ?? l.id}</span>
                <span className="block text-xs text-gray-400">{l.basis}</span>
              </span>
              <span className="shrink-0 tabular-nums text-gray-700">₹{l.rupees.toLocaleString("en-IN")}</span>
            </li>
          ))}
          {quote && quote.discount > 0 && (
            <li className="flex items-baseline justify-between gap-3">
              <span className="flex min-w-0 items-center gap-1.5 text-gray-700">
                <span>Discount</span>
                <span className="font-mono text-xs text-gray-500" data-no-translate>{quote.code}</span>
              </span>
              <span className="shrink-0 tabular-nums text-brand-success">−₹{quote.discount.toLocaleString("en-IN")}</span>
            </li>
          )}
          {total > 0 && (
            <li className="flex items-baseline justify-between gap-3" data-testid="campaign-gst">
              <span className="text-gray-700">GST (18%)</span>
              <span className="shrink-0 tabular-nums text-gray-700">₹{taxed.gst.toLocaleString("en-IN")}</span>
            </li>
          )}
        </ul>
      </div>

      <div className="mb-4">
        <DiscountCodeField
          applied={quote ? { code: quote.code, discount: quote.discount } : null}
          onApply={applyCode}
          onRemove={() => { setQuote(null); setQuoteNote(null); }}
          disabled={busy}
        />
        {requoting && <p className="mt-1.5 text-xs text-gray-500" role="status">Updating the discount for this order…</p>}
        {quoteNote && <p className="mt-1.5 text-xs text-destructive" role="alert">{quoteNote}</p>}
      </div>

      <MarketingOptIn value={optIn.offers} onChange={optIn.setOffers} hide={optIn.hide} idPrefix="ads-offers" className="mb-4" />

      <AdStartNote
        types={selectedAdTypes} products={selectedProducts} days={days} chosen={selectedCategories}
        categories={campaignCategories(selectedCategories,
          products.filter((p) => selectedProducts.includes(p.id)).map((p) => p.categoryId), vendorCats)}
      />

      <button onClick={startCheckout} disabled={busy || requoting}
        className="w-full bg-brand-vendor-deep text-white py-4 rounded-2xl font-bold text-lg hover:bg-brand-vendor/80 transition-all shadow-lg hover:shadow-xl flex items-center justify-center gap-2 disabled:opacity-60 min-[1400px]:text-base">
        {busy ? "Processing…"
          : payable > 0 ? <>Pay &amp; Publish · ₹{payable.toLocaleString("en-IN")}<ChevronRight className="w-5 h-5" /></>
          : <>Publish for free<ChevronRight className="w-5 h-5" /></>}
      </button>

      <div className="grid grid-cols-2 gap-4 mt-6 min-[1400px]:grid-cols-1 min-[1400px]:gap-2.5 min-[1400px]:mt-5 min-[1400px]:border-t min-[1400px]:border-gray-100 min-[1400px]:pt-5">
        {/* "Go live instantly" was false and is now "Reviewed before it runs":
            since the v3 ads work, a paid campaign lands on `pending_review` and
            reaches no buyer until an admin approves it. Payment is never
            approval — the checkout panel should not promise otherwise. */}
        {["No minimum spend", "Start from ₹22/day", "Reviewed before it runs", "Pause or stop anytime"].map(b => (
          <div key={b} className="flex items-center gap-2">
            <div className="w-2 h-2 bg-brand-vendor rounded-full shrink-0" />
            <span className="text-sm text-gray-600 min-[1400px]:text-xs">{b}</span>
          </div>
        ))}
      </div>

      <PaymentModal
        open={payOpen}
        onClose={() => setPayOpen(false)}
        amount={payable}
        days={days}
        productCount={selectedProducts.length}
        onPaid={publishDemo}
      />
    </div>
  );
}

// ── HowAdvertisingWorks ──
function HowAdvertisingWorks() {
  return (
    <div className="bg-brand-vendor/5 rounded-2xl p-6 border border-brand-vendor/15 mt-10 lg:p-8">
      <h2 className="text-2xl font-bold text-gray-900 mb-6 lg:text-3xl lg:mb-8">How Advertising Works</h2>
      <ol className="grid gap-4 md:grid-cols-3">
        {HOW_IT_WORKS.map((h, i) => (
          <li key={h.title} className="bg-white rounded-2xl p-5 shadow-sm border border-gray-100">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-vendor/10 text-sm font-bold text-brand-vendor">{i + 1}</span>
            <h3 className="mt-3 text-base font-bold text-gray-900">{h.title}</h3>
            <p className="mt-1 text-sm text-gray-600">{h.desc}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}

// ── FAQSection ──
function FAQSection() {
  const [open, setOpen] = useState<number | null>(null);

  return (
    <div>
      <div className="text-center mb-8 lg:mb-10">
        <h2 className="text-2xl font-bold text-gray-900 mb-2 lg:text-3xl">Frequently Asked Questions</h2>
        <p className="text-gray-600">Everything you need to know about advertising on Cosora</p>
      </div>
      <div className="max-w-3xl mx-auto space-y-4 lg:max-w-none lg:grid lg:grid-cols-2 lg:gap-4 lg:space-y-0 lg:items-start">
        {FAQS.map((faq, i) => (
          <div key={i} className="bg-white rounded-xl border border-gray-200 overflow-hidden">
            <button onClick={() => setOpen(open === i ? null : i)}
              className="w-full px-6 py-4 flex items-center justify-between text-left hover:bg-gray-50 transition-colors">
              <span className="font-semibold text-gray-900">{faq.q}</span>
              <div className="bg-[#e8f4fc] rounded-full p-2">
                <ChevronRight className={cn("w-5 h-5 text-gray-500 transition-transform duration-300",
                  open === i ? "rotate-90" : "")} />
              </div>
            </button>
            <div className={cn("overflow-hidden transition-all duration-300", open === i ? "max-h-96" : "max-h-0")}>
              <div className="px-6 pb-4 text-gray-600">{faq.a}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── WhyCosoraSection ──
function WhyCosoraSection() {
  return (
    <div className="py-6 lg:py-10">
      <div className="text-center mb-8 lg:mb-10">
        <div className="text-brand-vendor text-sm font-bold mb-2 uppercase tracking-wide lg:text-xs lg:tracking-[0.18em]">WHY COSORA</div>
        <h2 className="text-3xl font-bold text-gray-900 mb-3 lg:text-4xl lg:text-balance">Why Advertise on Cosora</h2>
        <p className="text-gray-600 text-sm leading-relaxed max-w-2xl mx-auto">
          We understand what manufacturers need. That's why every feature is designed to connect you with serious buyers.
        </p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {WHY_FEATURES.map((f, i) => (
          <div key={i} className="bg-white border border-gray-200 rounded-2xl p-5 hover:shadow-lg transition-shadow">
            <div className="w-12 h-12 rounded-full flex items-center justify-center mb-4 bg-brand-vendor/10">
              <f.Icon className="w-6 h-6 text-brand-vendor" />
            </div>
            <h3 className="text-lg font-bold text-gray-900 mb-2">{f.title}</h3>
            <p className="text-sm text-gray-600">{f.desc}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── ManufacturersSection ──
function ManufacturersSection() {
  return (
    // In the seller blue, two to a row on a phone (2026-12-12): a near-black block four screens tall sat in a blue page.
    <div className="bg-brand-vendor/5 border border-brand-vendor/15 rounded-2xl grid grid-cols-2 gap-2 p-2 lg:grid-cols-4 lg:gap-0 lg:p-0 lg:divide-x lg:divide-brand-vendor/15">
      {MANUFACTURERS_CARDS.map((c, i) => (
        <div key={i} className="p-3 flex flex-col items-center justify-center text-center sm:p-5 lg:px-6 lg:py-10">
          <div className="w-10 h-10 bg-brand-vendor/10 rounded-full flex items-center justify-center mb-3 sm:w-12 sm:h-12 sm:mb-4">
            <c.Icon className="w-5 h-5 text-brand-vendor sm:w-6 sm:h-6" />
          </div>
          <h3 className="text-sm font-bold text-gray-900 mb-1 sm:text-lg sm:mb-2">{c.title}</h3>
          <p className="text-xs text-gray-600 sm:text-sm">{c.desc}</p>
        </div>
      ))}
    </div>
  );
}

// ── CTASection ──
function CTASection() {
  return (
    <div className="bg-brand-vendor/5 border border-brand-vendor/15 rounded-2xl p-6 text-center sm:p-8 lg:py-16">
      <h2 className="text-3xl sm:text-4xl font-bold text-gray-900 mb-3 lg:text-5xl lg:text-balance lg:max-w-3xl lg:mx-auto">
        Your Products Deserve{" "}
        <span className="text-brand-vendor">the Right Buyers.</span>
      </h2>
      <p className="text-gray-600 text-base sm:text-lg mb-8 max-w-2xl mx-auto">
        Stop waiting for buyers to find you. Start advertising on the platform built for manufacturers like you.
      </p>
      <a href="#adCreationSteps"
        className="inline-flex items-center gap-2 whitespace-nowrap bg-brand-vendor hover:bg-brand-vendor-deep text-white font-bold py-4 px-6 rounded-2xl text-base sm:px-8 sm:text-lg transition-all shadow-lg hover:shadow-xl">
        Advertise on Cosora
        <ChevronRight className="w-5 h-5" />
      </a>
      <p className="text-gray-500 text-sm mt-6">From ₹22/day • No long-term commitment • Pause anytime</p>
    </div>
  );
}

// ── MyCampaigns — the vendor's real, DB-backed ad campaigns ──
function MyCampaigns({ ads, onToggle, onDelete }: {
  ads: AdRow[]; onToggle: (id: string, status: "active" | "paused") => void; onDelete: (id: string) => void;
}) {
  const { data: reasonLabels } = useAdReasonLabels();
  const { user } = useAuth();
  const { data: manualWork } = useMyAdManualWork(user?.id);
  // The campaign open in "Edit and resubmit" (SH-089): "changes needed" used to be a dead end.
  const [editing, setEditing] = useState<AdRow | null>(null);
  // Old Advertisements' "Edit and resubmit" links here with ?edit=<id> (2026-12-12): it used to open this page at the
  // top, with nothing saying which campaign to change. The campaign must be the seller's and waiting for changes.
  const [params, setParams] = useSearchParams();
  const editParam = params.get("edit");
  useEffect(() => {
    if (!editParam) return;
    const match = ads.find((a) => a.id === editParam);
    if (!match) return;
    if (runStateOf(match, undefined, reasonLabels).action === "edit_and_resubmit") setEditing(match);
    setParams((p) => { p.delete("edit"); return p; }, { replace: true });
  }, [editParam, ads, reasonLabels, setParams]);
  if (ads.length === 0) return null;
  // Tone per run state, not per raw status: the states a vendor needs to tell
  // apart are "running", "waiting on Cosora", "needs your attention" and
  // "stopped" — not the twelve values the column can hold.
  const toneStyle: Record<string, string> = {
    live: "bg-green-100 text-green-700",
    waiting: "bg-blue-100 text-blue-700",
    attention: "bg-orange-100 text-orange-700",
    stopped: "bg-gray-100 text-gray-500",
  };
  const totalImpr = ads.reduce((s, a) => s + a.impressions, 0);
  const totalClicks = ads.reduce((s, a) => s + a.clicks, 0);
  const ctr = (clicks: number, impr: number) => (impr > 0 ? ((clicks / impr) * 100).toFixed(1) : "0.0");
  const activeCount = ads.filter((a) => a.status === "active").length;
  return (
    <div className="bg-white rounded-xl p-4 border border-gray-200 lg:h-full lg:p-6">
      <h3 className="text-sm font-bold text-gray-900 mb-3 lg:text-base lg:mb-4">Your Campaigns ({ads.length})</h3>

      {/* Analytics summary across all campaigns */}
      <div className="grid grid-cols-2 gap-2 mb-4 sm:grid-cols-4 lg:gap-3 lg:mb-5">
        {[
          { label: "Active", value: String(activeCount) },
          { label: "Impressions", value: totalImpr.toLocaleString("en-IN") },
          { label: "Clicks", value: totalClicks.toLocaleString("en-IN") },
          { label: "CTR", value: `${ctr(totalClicks, totalImpr)}%` },
        ].map((s) => (
          <div key={s.label} className="rounded-xl bg-brand-vendor/5 border border-brand-vendor/15 p-2.5 text-center lg:p-4">
            <p className="whitespace-nowrap text-base font-extrabold tabular-nums text-gray-900 leading-none lg:text-2xl">{s.value}</p>
            <p className="text-[10px] text-gray-500 mt-1 uppercase tracking-wide">{s.label}</p>
          </div>
        ))}
      </div>

      <div className="space-y-2.5">
        {ads.map((a) => {
          // Phase 8.1: the campaign's run state in words the vendor can act on.
          // The raw status used to be printed verbatim, which meant a paid
          // campaign showed the bare word "pending_review" with nothing saying
          // that payment had gone through, that Cosora was reviewing it, or
          // that there was nothing for the vendor to do.
          const rs = runStateOf(a, undefined, reasonLabels);
          return (
            <div key={a.id} className="rounded-xl border border-gray-100 p-3">
              {/* On a phone the status and its action go on their own line under the title: in one row they left the
                  title a one-letter column. */}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <div className="w-9 h-9 rounded-lg bg-brand-vendor/5 flex items-center justify-center shrink-0 overflow-hidden">
                  {a.imageUrl ? <img src={cdnUrl(a.imageUrl)} alt="" className="h-full w-full object-cover" /> : <Megaphone className="w-4 h-4 text-brand-vendor" />}
                </div>
                <div className="min-w-0 flex-1 basis-[calc(100%-3rem)] sm:basis-0">
                  <p className="text-sm font-semibold text-gray-900 truncate">{a.title}</p>
                  <p className="text-[11px] text-gray-400">
                    {/* Direct Broadcast is sold per message, not per day: its line under the campaign says how many. */}
                    {isBadgeCampaign(a.placement) ? "A badge on your store and product cards" : (
                      <>{a.dailyBudget != null && !perMessageOnly(a.placement) ? `₹${a.dailyBudget}/day · ` : ""}{a.impressions.toLocaleString("en-IN")} impressions · {a.clicks.toLocaleString("en-IN")} clicks · {ctr(a.clicks, a.impressions)}% CTR</>
                    )}
                  </p>
                </div>
                <div className="ml-12 flex shrink-0 items-center gap-3 sm:ml-0">
                <span className={cn("text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0", toneStyle[rs.tone])}>
                  {rs.label}
                </span>
                {/* Only offered where the RPC would actually allow it. An admin
                    pause shows no Resume button because resume_ad_campaign
                    refuses the vendor, and a button that always fails is worse
                    than no button. */}
                {(rs.action === "pause" || rs.action === "resume") && (
                  <button
                    onClick={() => onToggle(a.id, rs.action === "pause" ? "paused" : "active")}
                    className="-my-3 min-h-[44px] shrink-0 px-1 text-[11px] font-semibold text-brand-vendor hover:underline sm:my-0 sm:min-h-0 sm:px-0"
                  >
                    {rs.action === "pause" ? "Pause" : "Resume"}
                  </button>
                )}
                {rs.action === "edit_and_resubmit" && (
                  <button
                    onClick={() => setEditing(a)}
                    className="-my-3 min-h-[44px] shrink-0 px-1 text-[11px] font-semibold text-brand-vendor hover:underline sm:my-0 sm:min-h-0 sm:px-0"
                  >
                    Edit and resubmit
                  </button>
                )}
                {/* Only a draft can be deleted (SH-099): every submitted campaign has a review history, which nobody
                    deletes (guard_ad_deletion), so the X failed on every paid campaign. */}
                {a.status === "draft" && (
                  <button onClick={() => onDelete(a.id)} aria-label="Delete draft" className="p-1 text-gray-400 hover:text-red-500 shrink-0">
                    <X className="w-4 h-4" />
                  </button>
                )}
                </div>
              </div>
              <p className="mt-1.5 pl-12 text-[11px] text-gray-500">{rs.reason}</p>
              {/* The part the Cosora team does by hand (Mitra, 2026-11-17). */}
              {hasManualAdType(a.placement) && (() => {
                const work = manualWork?.get(a.id);
                const doneAt = work?.doneAt ?? null;
                const approved = !["pending_review", "changes_requested", "rejected"].includes(a.status);
                return (
                  <p className="mt-1 pl-12 text-[11px] font-medium text-amber-800" data-testid="manual-ad-status">
                    {doneAt
                      ? `Set up by the Cosora team on ${new Date(doneAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}.`
                      : approved
                        ? "The Cosora team is setting up the part that runs outside the app."
                        : "After approval, the Cosora team sets up the part that runs outside the app."}
                    {work?.messages ? ` ${work.messages.toLocaleString("en-IN")} broadcast messages per listing.` : ""}
                  </p>
                );
              })()}
              {/* Cosora stopped or flagged it: the vendor can ask why, about this campaign (P3e). */}
              {rs.tone === "attention" && (
                <Link
                  to={supportChatHref({ category: "vendor_ads", entityType: "ad", entityId: a.id })}
                  className="-mb-2 ml-12 inline-flex min-h-[44px] items-center text-[11px] font-semibold text-brand-vendor underline sm:mb-0 sm:mt-1 sm:min-h-0"
                >
                  Contact support
                </Link>
              )}
            </div>
          );
        })}
      </div>
      <EditCampaignDialog
        adId={editing?.id ?? null}
        reason={moderationReasonText(editing?.moderationReason, reasonLabels)}
        onClose={() => setEditing(null)}
      />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// MAIN PAGE
// ─────────────────────────────────────────────────────────────

// ── Get verified (SH-093, Mitra 2026-11-17: "Sell them to Free sellers") ──
// The Trusted Seal and the Verified Certificate, bought on their own by any registered seller on any plan. The server
// fixes what is bought (_shared/adPricing.ts verificationSpec: the seal 30 days, the certificate a year, no listing);
// payment is never approval: the badge appears when Cosora approves it, and the certificate is printed and posted.
const VERIFY_OPTIONS = [
  { id: "trustedSeal" as const, title: "Trusted Seal", Icon: Shield,
    body: "A trusted-seller badge on your store and on every one of your product cards.",
    term: `${VERIFICATION_DAYS.trustedSeal} days from approval` },
  { id: "verifiedCertificate" as const, title: "Cosora Verified Certificate", Icon: BadgeCheck,
    body: "A printed certificate posted to your business address, and the badge on your store and product cards.",
    term: "1 year of the badge from approval" },
];

function GetVerified({ vendorId, planGrantsSeal, planName, registered, onCreated }: {
  vendorId?: string; planGrantsSeal: boolean; planName: string;
  registered: SellerRegistration | undefined; onCreated: () => void;
}) {
  const [chosen, setChosen] = useState<"trustedSeal" | "verifiedCertificate" | null>(null);
  const [busy, setBusy] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [quote, setQuote] = useState<AdQuote | null>(null);
  const [quoteNote, setQuoteNote] = useState<string | null>(null);
  const [bought, setBought] = useState<string | null>(null);
  // Offers by WhatsApp and email (Mitra, 2026-11-24), as on the campaign checkout.
  const optIn = useCheckoutOptIn();
  const spec = (id: string): AdSpec => ({ placementIds: [id], days: VERIFICATION_DAYS[id] ?? 30, items: [], campaignLabel: id });
  const price = chosen ? computeOrderRupees([chosen], VERIFICATION_DAYS[chosen] ?? 30, 0) : 0;
  // GST on top of what is left after a code (Mitra, 2026-12-06), as the payment path charges it.
  const taxed = gstOn(quote ? quote.base : price);
  const payable = quote ? quote.total : taxed.total;
  // The server refuses an unregistered seller too (_shared/adOrderChecks.ts, SH-096); this says so before they pick.
  const notRegistered = registered ? !canPublish(registered) : false;
  // The certificate is posted to the address on the seller's profile, so the server doesn't sell it without one. Only
  // once the profile is in: one that hasn't loaded isn't a missing address.
  const { data: store } = useMyVendorProfile(vendorId);
  const postTo = deliveryAddress(store);
  const needsAddress = Boolean(store) && !postTo;
  const noParcel = chosen === "verifiedCertificate" && needsAddress;

  const choose = (id: "trustedSeal" | "verifiedCertificate") => {
    setChosen(id); setQuote(null); setQuoteNote(null); setBought(null);
  };
  const done = (title: string, description: string) => {
    onCreated(); setQuote(null); setBought(chosen); setChosen(null);
    toast.success(title, { description, duration: 20_000 });
  };
  const applyCode = async (code: string): Promise<string | null> => {
    if (!chosen) return null;
    setQuoteNote(null);
    const res = await quoteAdDiscount(spec(chosen), code);
    if (!res.quote) return res.message;
    setQuote(res.quote);
    return null;
  };
  const publishDemo = async () => {
    if (!chosen) return;
    const res = await publishDemoAds(spec(chosen), quote?.code);
    if (!res.ok && res.error === "discount") { setPayOpen(false); setQuote(null); setQuoteNote(discountRefusal(res.reason)); return; }
    if (!res.ok) throw new Error(res.message || res.error || "Couldn't complete the purchase");
    done("Sent for Cosora's review", "Your badge appears once Cosora approves it. Your days start then.");
  };
  const buy = async () => {
    if (!vendorId || !chosen) { toast.error("Sign in as a seller first"); return; }
    optIn.commit();
    setBusy(true);
    try {
      const order = await createRazorpayOrder(spec(chosen), quote?.code);
      if (order.discountReason) { setQuote(null); setQuoteNote(discountRefusal(order.discountReason)); return; }
      if (!order.configured) { setPayOpen(true); return; }
      if (order.free) {
        const published = await publishFreeAdOrder(order.orderId!);
        if (published.ok) done("Sent for Cosora's review", "Your badge appears once Cosora approves it.");
        else toast.error("We couldn't set it up", { description: "Nothing was charged. Please try again." });
        return;
      }
      const res = await openRazorpayCheckout({
        keyId: order.keyId!, orderId: order.orderId!, amount: order.amount,
        name: "Cosora", description: chosen === "trustedSeal" ? "Trusted Seal" : "Cosora Verified Certificate",
        timeout: quote ? DISCOUNT_CHECKOUT_TIMEOUT_S : undefined,
      });
      const verified = await verifyRazorpayPayment({
        orderId: res.razorpay_order_id, paymentId: res.razorpay_payment_id, signature: res.razorpay_signature,
      });
      const m = paidAdOutcome(verified, res.razorpay_payment_id, 1);
      // m.title speaks of ads; this bought a badge (vendor check 2026-12-23).
      if (verified.ok) done("Payment received. Cosora will review it", "Your badge appears once Cosora approves it. It's listed under Your Campaigns.");
      else (m.kind === "success" ? toast.success : toast.error)(m.title, { description: m.description, duration: m.long ? 60_000 : undefined });
    } catch (e) {
      if (e instanceof Error && e.message === "dismissed") toast.info("Payment cancelled");
      else toast.error("Checkout failed", { description: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section id="get-verified" className="scroll-mt-24 rounded-xl border border-gray-200 bg-white p-4 md:p-6 lg:p-8" data-testid="get-verified">
      <h3 className="text-lg font-bold text-gray-900 md:text-xl lg:text-2xl">Get verified</h3>
      <p className="mt-1 text-sm text-gray-600">
        On any plan, Free included. Bought on its own: no campaign or listing needed. Cosora reviews it first.
      </p>
      {notRegistered && (
        <p role="alert" className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Finish your seller registration first. Once Cosora approves it, you can get verified.
        </p>
      )}
      <div className="mt-5 grid gap-3 md:grid-cols-2">
        {VERIFY_OPTIONS.map((o) => {
          const included = o.id === "trustedSeal" && planGrantsSeal;
          const unposted = o.id === "verifiedCertificate" && needsAddress;
          const on = chosen === o.id;
          return (
            <button key={o.id} type="button" disabled={included || Boolean(notRegistered) || unposted} aria-pressed={on}
              onClick={() => choose(o.id)} data-testid={`verify-${o.id}`}
              className={cn("flex items-start gap-3 rounded-2xl border-2 p-4 text-left transition-colors disabled:cursor-not-allowed",
                on ? "border-brand-vendor bg-brand-vendor/5" : "border-gray-100 hover:border-gray-200",
                (included || notRegistered || unposted) && "opacity-70")}>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-vendor/5">
                <o.Icon className="h-5 w-5 text-brand-vendor" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-bold text-gray-900">{o.title}</span>
                  {included
                    ? <span className="rounded-full bg-green-100 px-2 py-0.5 text-[10px] font-bold text-green-700">Included in {planName}</span>
                    : <span className="text-base font-bold tabular-nums text-gray-900">₹{computeOrderRupees([o.id], VERIFICATION_DAYS[o.id], 0)}</span>}
                </span>
                <span className="mt-1 block text-xs leading-relaxed text-gray-500">{o.body}</span>
                <span className="mt-1.5 block text-xs font-semibold text-gray-700">{included ? "Already on your profile while your plan runs" : o.term}</span>
              </span>
            </button>
          );
        })}
      </div>
      {needsAddress && !notRegistered && (
        <p data-testid="certificate-needs-address" className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          The certificate is posted to your registered business address. Add the area, city and PIN code first.{" "}
          <Link to="/business-profile?focus=contact-details" className="font-semibold underline">Add your address</Link>
        </p>
      )}
      {bought && !chosen && (
        <p className="mt-4 text-sm text-gray-600" role="status">Bought. It's listed under Your Campaigns while Cosora reviews it.</p>
      )}
      {chosen && !noParcel && (
        <div className="mt-5 space-y-3 md:max-w-md">
          {chosen === "verifiedCertificate" && postTo && (
            <p data-testid="certificate-address" className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-700">
              <span>Posted to your registered address:</span> <span className="font-semibold" data-no-translate>{postTo}</span>{" "}
              <Link to="/business-profile?focus=contact-details" className="font-semibold text-brand-vendor underline">Change</Link>
            </p>
          )}
          <ul className="space-y-1 rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-700">
            <li className="flex justify-between gap-3" data-testid="verify-price">
              <span>{VERIFICATION_LABEL[chosen]}</span><span className="tabular-nums">₹{price.toLocaleString("en-IN")}</span>
            </li>
            {quote && quote.discount > 0 && (
              <li className="flex justify-between gap-3">
                <span>Discount <span className="font-mono text-xs text-gray-500" data-no-translate>{quote.code}</span></span>
                <span className="shrink-0 whitespace-nowrap tabular-nums text-brand-success">−₹{quote.discount.toLocaleString("en-IN")}</span>
              </li>
            )}
            <li className="flex justify-between gap-3" data-testid="verify-gst">
              <span>GST (18%)</span><span className="tabular-nums">₹{taxed.gst.toLocaleString("en-IN")}</span>
            </li>
            <li className="flex justify-between gap-3 border-t border-gray-100 pt-1 font-bold text-gray-900" data-testid="verify-total">
              <span>Total</span><span className="tabular-nums">₹{payable.toLocaleString("en-IN")}</span>
            </li>
          </ul>
          <DiscountCodeField
            applied={quote ? { code: quote.code, discount: quote.discount } : null}
            onApply={applyCode}
            onRemove={() => { setQuote(null); setQuoteNote(null); }}
            disabled={busy}
          />
          {quoteNote && <p className="text-xs text-destructive" role="alert">{quoteNote}</p>}
          <MarketingOptIn value={optIn.offers} onChange={optIn.setOffers} hide={optIn.hide} idPrefix="verify-offers" />
          <button onClick={buy} disabled={busy} data-testid="verify-buy"
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-brand-vendor-deep py-3.5 text-base font-bold text-white transition-all hover:bg-brand-vendor/80 disabled:opacity-60">
            {busy ? "Processing…" : payable > 0 ? <>{`Pay · ₹${payable.toLocaleString("en-IN")}`}<ChevronRight className="h-5 w-5" /></> : <>Get it for free<ChevronRight className="h-5 w-5" /></>}
          </button>
        </div>
      )}
      <PaymentModal open={payOpen} onClose={() => setPayOpen(false)} amount={payable}
        days={chosen ? VERIFICATION_DAYS[chosen] : 30} productCount={0} onPaid={publishDemo} />
    </section>
  );
}

const Advertisements = () => {
  const reduced = useReducedMotion();
  const { user, loading: authLoading } = useAuth();
  const qc = useQueryClient();
  const { data: myAds = [] } = useMyAds(user?.id);
  const { data: myProducts = [] } = useMyProducts(user?.id);
  const { data: vplan, isError: planError } = useVendorPlan(user?.id);
  const planState: "signedOut" | "loading" | "error" | "ready" =
    !authLoading && !user ? "signedOut" : vplan ? "ready" : planError ? "error" : "loading";
  const { data: vendorCats = [] } = useVendorCategories(user?.id);
  // Plan ad-location scope drives ad enforcement: Free can't run ads; paid tiers
  // can target up to 1 / 4 / unlimited locations (pan-India / global).
  const adScope = (vplan?.limits.ad_location_scope ?? "none") as AdLocationScope;
  const canAds = canRunAds(adScope);
  const cityLimit = adStateAllowance(adScope);
  const scopeLabel = AD_SCOPE_LABEL[adScope];
  // State targeting (subscriptions P5), for accounts the ad_state_targeting switch lists:
  // the picker offers states, and on VIP countries, in place of the older city chips.
  const stateTargeting = useFeatureFlag("ad_state_targeting") === true;
  const { data: homeState } = useVendorHomeState(user?.id, stateTargeting);
  // Whether the vendor's plan already grants the trust seal (so they aren't
  // charged again for the trustedSeal/verifiedCertificate ad types).
  const planGrantsSeal = Boolean(vplan?.limits.has_verified_badge);
  const planName = vplan?.plan.name ?? "your";
  const refreshAds = () => qc.invalidateQueries({ queryKey: ["advertisements"] });
  // A paid order clears the builder (SH-091): Pay used to come back with the same selection, and a second tap bought
  // the campaign again (create-order makes a new order every time).
  const afterPurchase = () => {
    refreshAds();
    setSelectedProducts([]);
    setSelectedGoals([]);
  };
  // Only live listings can be advertised (SH-095): ads serve live listings only, and the server refuses the rest.
  const liveProducts = myProducts.filter((p) => p.status === "active");
  const sellerRegistered = useSellerRegistration(user?.id).data;
  // Goes through pause_ad_campaign_by_vendor / resume_ad_campaign, not a bare
  // UPDATE: an RLS-denied UPDATE matches zero rows and reports success, so the
  // vendor would be told the campaign paused while it kept running. The RPCs
  // raise, so a refusal actually lands in the catch below — including the
  // deliberate refusal to let a vendor lift an admin's pause.
  const toggleAd = async (id: string, status: "active" | "paused") => {
    try { await setCampaignRunning(id, status === "active"); refreshAds(); } catch (e) { toast.error("Update failed", { description: errorMessage(e) }); }
  };
  const removeAd = async (id: string) => {
    try { await deleteAd(id); refreshAds(); toast.success("Campaign removed"); } catch (e) { toast.error("Delete failed", { description: errorMessage(e) }); }
  };
  const [selectedAdTypes, setSelectedAdTypes] = useState<string[]>(["openListing"]);
  const [selectedProducts, setSelectedProducts] = useState<string[]>([]);
  const [selectedDuration, setSelectedDuration] = useState("7");
  const [broadcastMessages, setBroadcastMessages] = useState(String(BROADCAST_MESSAGES.initial));
  // Targeting defaults are empty = untargeted (shown to everyone); the vendor
  // opts in to category/city targeting.
  const [selectedCities, setSelectedCities] = useState<string[]>([]);
  const [selectedCountries, setSelectedCountries] = useState<string[]>([]);
  // A plan that reaches one or four states starts on the vendor's own state, once.
  const seededState = useRef(false);
  useEffect(() => {
    if (!stateTargeting || seededState.current || !homeState || !Number.isFinite(cityLimit) || cityLimit < 1) return;
    seededState.current = true;
    setSelectedCities((cur) => (cur.length ? cur : [homeState]));
  }, [stateTargeting, homeState, cityLimit]);
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [selectedGoals, setSelectedGoals] = useState<string[]>([]);
  const [showMoreAdTypes, setShowMoreAdTypes] = useState(false);
  const hasAds = myAds.length > 0;

  return (
    <DashboardLayout registrationBanner>
        <motion.div variants={reduced ? {} : page} initial="hidden" animate="show" className="pb-20 lg:pb-4">
          <AdvHeader />
          {/* Mobile keeps the 4xl reading column; desktop opens up to a real
              dashboard canvas so the content stops sitting in a narrow strip. */}
          <div className="max-w-4xl mx-auto px-4 py-6 space-y-6 lg:max-w-6xl lg:px-0 lg:py-0 lg:space-y-8 xl:max-w-[1400px]">
            <motion.div variants={section}>
              <HeroSection />
            </motion.div>
            <motion.div variants={section}>
              <StatsGrid />
            </motion.div>
            {/* Campaigns and the shortcut panel pair up into one row on desktop. */}
            <motion.div
              variants={section}
              className={cn(
                "space-y-6 lg:space-y-8",
                hasAds && "min-[1400px]:grid min-[1400px]:grid-cols-3 min-[1400px]:gap-6 min-[1400px]:items-stretch min-[1400px]:space-y-0",
              )}
            >
              {hasAds && (
                <div className="min-[1400px]:col-span-2">
                  <MyCampaigns ads={myAds} onToggle={toggleAd} onDelete={removeAd} />
                </div>
              )}
              <CompetitorAdsLink inRail={hasAds} />
            </motion.div>
            <motion.div variants={section}>
              <PricingHeader />
            </motion.div>
            {/* Builder + checkout: stacked on mobile, side-by-side with a sticky
                summary rail once there is room for both. */}
            <motion.div variants={section} className="space-y-6 min-[1400px]:space-y-0 min-[1400px]:grid min-[1400px]:grid-cols-[minmax(0,1fr)_300px] min-[1400px]:gap-6 min-[1400px]:items-start">
              <AdCreationSteps
                products={liveProducts}
                selectedAdTypes={selectedAdTypes} setSelectedAdTypes={setSelectedAdTypes}
                selectedProducts={selectedProducts} setSelectedProducts={setSelectedProducts}
                selectedDuration={selectedDuration} setSelectedDuration={setSelectedDuration}
                selectedCities={selectedCities} setSelectedCities={setSelectedCities}
                selectedCategories={selectedCategories} setSelectedCategories={setSelectedCategories}
                selectedGoals={selectedGoals} setSelectedGoals={setSelectedGoals}
                showMoreAdTypes={showMoreAdTypes} setShowMoreAdTypes={setShowMoreAdTypes}
                cityLimit={cityLimit} scopeLabel={scopeLabel}
                vendorCats={vendorCats} planGrantsSeal={planGrantsSeal} planName={planName}
                stateTargeting={stateTargeting} allowCountries={adScope === "global"}
                selectedCountries={selectedCountries} setSelectedCountries={setSelectedCountries}
                broadcastMessages={broadcastMessages} setBroadcastMessages={setBroadcastMessages}
              />
              <div className="min-[1400px]:sticky min-[1400px]:top-24">
                <CostSummary
                  products={liveProducts}
                  selectedAdTypes={selectedAdTypes}
                  selectedProducts={selectedProducts}
                  selectedDuration={selectedDuration}
                  selectedCategories={selectedCategories}
                  selectedCities={selectedCities}
                  vendorId={user?.id}
                  onCreated={afterPurchase}
                  canAds={canAds}
                  stateTargeting={stateTargeting}
                  selectedCountries={selectedCountries}
                  broadcastMessages={broadcastMessages}
                  planState={planState}
                  vendorCats={vendorCats}
                />
              </div>
            </motion.div>
            <motion.div variants={section}>
              <GetVerified
                vendorId={user?.id}
                planGrantsSeal={planGrantsSeal}
                planName={planName}
                registered={sellerRegistered}
                onCreated={refreshAds}
              />
            </motion.div>
            <motion.div variants={section}>
              <HowAdvertisingWorks />
            </motion.div>
            <motion.div variants={section}>
              <FAQSection />
            </motion.div>
            <motion.div variants={section}>
              <WhyCosoraSection />
            </motion.div>
            <motion.div variants={section}>
              <ManufacturersSection />
            </motion.div>
            <motion.div variants={section}>
              <CTASection />
            </motion.div>
          </div>
        </motion.div>
      </DashboardLayout>
  );
};

export default Advertisements;