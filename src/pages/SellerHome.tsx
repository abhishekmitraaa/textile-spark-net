import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight, BarChart2, Bell, Eye, FileText, Inbox, MessageCircle, Package, Plus, Search, Trophy, TrendingUp,
} from "lucide-react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { BusinessProfileScore } from "@/components/dashboard/BusinessProfileScore";
import { SellerQuickActionsGrid } from "@/components/dashboard/SellerQuickActionsGrid";
import { useAuth } from "@/contexts/AuthContext";
import { profileScoreSignals, useVendorDashboard } from "@/lib/queries/vendorDashboard";
import { useQuery } from "@tanstack/react-query";
import { fetchSellerHomeChats, sellerHomeChatsKey } from "@/lib/queries/sellerHome";
import { useVendorEntitlements } from "@/lib/queries/entitlements";
import { NextStepCard } from "@/components/dashboard/NextStepCard";
import { DocumentsMissingAlert, GettingStartedCard } from "@/components/dashboard/GettingStartedCard";
import { SellerPromoBanner } from "@/components/dashboard/SellerPromoBanner";
import { priceText, budgetRangeText } from "@/lib/currency";
import { requirementHeading } from "@/lib/requirementHeading";
import { SellerHomeState } from "@/components/dashboard/SellerHomeState";
import { RegistrationProgressCard } from "@/components/dashboard/RegistrationProgressCard";
import { EmailUnverifiedAlert } from "@/components/dashboard/EmailUnverifiedAlert";
import { useFeatureFlag } from "@/lib/queries/featureFlags";
import { useProfileScoreState } from "@/lib/queries/vendorDashboard";
import { useLeadAlerts, type LeadAlertChannel } from "@/lib/queries/leadAlerts";
import { CdnImg } from "@/components/CdnImg";
import { sellingUnit } from "@/lib/queries/myProducts";

/** The alert channels by their short names, as /lead-alerts shows them (review L-79). */
const CHANNEL_SHORT: Record<LeadAlertChannel, string> = {
  app: "Bell", email: "Email", whatsapp: "WhatsApp", sms: "SMS", digest: "Daily summary",
};

// Strong ease-out: starts fast, gives instant perceived feedback
const E = [0.23, 1, 0.32, 1] as [number, number, number, number];

const page = {
  hidden: {},
  show: { transition: { staggerChildren: 0.07, delayChildren: 0.04 } },
};

const section = {
  hidden: { opacity: 0, y: 18 },
  show: { opacity: 1, y: 0, transition: { ease: E, duration: 0.38 } },
};

// For lists inside sections — tighter stagger, shorter travel
const listContainer = {
  show: { transition: { staggerChildren: 0.055 } },
};

const listItem = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: { ease: E, duration: 0.26 } },
};

const TAP = { scale: 0.97 };
const TAP_T = { duration: 0.13, ease: E };

// The welcome band's greeting and date, in India time (claude.md: IST for Indian users).
const GREETINGS = { morning: "Good morning", afternoon: "Good afternoon", evening: "Good evening" };
function greetingNow(): string {
  const hour = Number(new Intl.DateTimeFormat("en-IN", { hour: "numeric", hourCycle: "h23", timeZone: "Asia/Kolkata" }).format(new Date()));
  return hour >= 5 && hour < 12 ? GREETINGS.morning : hour >= 12 && hour < 17 ? GREETINGS.afternoon : GREETINGS.evening;
}
const TODAY = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata" });

/** A section's heading with its icon, the same on every Seller Home card. */
function SectionTitle({ Icon, children }: { Icon: typeof Package; children: string }) {
  return (
    <h3 className="flex items-center gap-2 text-base font-bold text-gray-900">
      <span className="seller-icon-chip flex h-7 w-7 items-center justify-center rounded-lg" aria-hidden>
        <Icon className="h-3.5 w-3.5" />
      </span>
      {children}
    </h3>
  );
}

const SellerHome = () => {
  const navigate = useNavigate();
  const { user, loading, profile } = useAuth();
  const firstName = profile?.full_name?.trim().split(/\s+/)[0] ?? "";
  // One call (seller_home_summary) for the counts, the score and the three lists (SH-006).
  const dashQuery = useVendorDashboard(user?.id);
  // Before the registration is submitted there is no dashboard, only the registration (Mitra, 2026-12-13). Read from the
  // summary and the switches the page already loads: the page is held to 8 calls.
  const registrationRequired = useFeatureFlag("seller_registration_required") === true;
  const dash = dashQuery.data ?? undefined;
  const home = dash?.home;
  const { waiting: scoreWaiting } = useProfileScoreState();
  const listsLoading = Boolean(user) && dashQuery.isPending;
  const { data: entitlements } = useVendorEntitlements(user?.id);
  const alertsEntitled = Boolean(entitlements?.features.lead_alerts);
  // What is being sent today, read only for a seller the alerts belong to (review L-79: the card ignored it).
  const { data: leadAlerts } = useLeadAlerts(alertsEntitled ? user?.id : undefined);
  // Only what reaches this seller (code review): a channel going out today, that the plan includes, and that the
  // seller's own settings leave on (instant for the rest, the daily summary for the digest). /lead-alerts' rule.
  const liveChannels = leadAlerts?.available
    ? leadAlerts.channels.filter((c) => leadAlerts.liveChannels.includes(c)
        && (c === "digest" ? leadAlerts.settings.digest : leadAlerts.settings.instant))
    : [];
  const reduced = useReducedMotion();

  const topProducts = home?.topProducts ?? [];
  const recentLeads = home?.recentLeads ?? [];
  // The summary's chats on load; after a chat event, the chats read on their own (seller_home_chats, review M-68),
  // whichever is newer. Never fetched by this hook itself: chatUnread's hub handler fills it.
  const chatsQuery = useQuery({
    queryKey: sellerHomeChatsKey(user?.id ?? ""),
    queryFn: fetchSellerHomeChats,
    enabled: false,
  });
  const recentMessages = chatsQuery.data && chatsQuery.dataUpdatedAt > dashQuery.dataUpdatedAt
    ? chatsQuery.data
    : home?.recentChats ?? [];
  const when = (iso: string) => {
    const d = new Date(iso);
    return d.toDateString() === new Date().toDateString()
      ? d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })
      : d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  };
  const initialsOf = (name: string) => name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

  // Counts in the second line wait for the data too (review L-72: "0 under review" showed while loading).
  const analysisStats = [
    { label: "Live Products", value: String(dash?.productsLive ?? 0),  change: listsLoading ? "–" : `${dash?.productsUnderReview ?? 0} under review`, Icon: Package },
    { label: "Open Leads",    value: String((dash?.openLeads ?? 0) + (dash?.directRequests ?? 0)),     change: "Active buyer requirements",                     Icon: Eye },
    { label: "Inquiries",     value: String(dash?.enquiries ?? 0),     change: "Lifetime · from interested buyers",             Icon: TrendingUp },
    { label: "Your Quotes",   value: String(dash?.quotesSent ?? 0),    change: listsLoading ? "–" : `${dash?.quotesAccepted ?? 0} accepted`,         Icon: FileText },
  ];

  const blocked = loading
    ? "loading"
    : !user
      ? "signed-out"
      : dashQuery.isError && !dashQuery.data
        ? "error"
        : dashQuery.isSuccess && dashQuery.data === null
          ? "not-a-seller"
          : null;
  if (blocked) {
    return (
      <DashboardLayout>
        {blocked === "not-a-seller" && user
          ? <RegistrationProgressCard accountId={user.id} />
          : <SellerHomeState state={blocked} onRetry={() => void dashQuery.refetch()} />}
      </DashboardLayout>
    );
  }
  if (user && registrationRequired && home?.review.registrationStatus === "none") {
    return (
      <DashboardLayout>
        <RegistrationProgressCard accountId={user.id} />
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      {/* Mobile keeps the signed-off single 512px column, so every desktop rule
          below is gated behind `lg:` and nothing moves under 1024px.

          At desktop the eleven stacked sections become a 12-column grid. The DOM
          order is deliberately left untouched — grid auto-placement follows it —
          so the mobile reading order survives exactly. Spans are chosen so every
          row sums to 12 with no orphan cells (12 / 7+5 / 12 / 12 / 7+5 / 7+5 /
          7+5), which lands the list-style panels in the left column and the
          promo/action cards in the right without a second wrapper element. */}
      <motion.div
        className="mx-auto flex max-w-2xl flex-col gap-4 lg:grid lg:max-w-6xl lg:grid-cols-12 lg:gap-5"
        variants={reduced ? {} : page}
        initial="hidden"
        animate="show"
      >
        {/* 1. PAGE HEADER: a welcome band in the seller colour, woven like the loader's swatch (2026-12-14). */}
        <motion.div variants={section} className="lg:col-span-12">
          <div className="seller-hero rounded-2xl px-5 py-5 lg:px-7 lg:py-6">
            <WovenMark />
            <div className="relative">
              <div className="flex items-center justify-between gap-3">
                <p className="min-w-0 truncate text-xs font-medium text-white/85">
                  {greetingNow()}
                  {firstName && <>, <span data-no-translate>{firstName}</span></>}
                </p>
                <span className="shrink-0 rounded-full border border-white/20 bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                  {TODAY.format(new Date())}
                </span>
              </div>
              <h1 className="mt-2 text-2xl font-bold tracking-tight text-white lg:text-[28px]">Dashboard</h1>
              <p className="mt-0.5 text-sm text-white/85">Here's an overview of your business.</p>
            </div>
          </div>
        </motion.div>

        {/* 1b. GETTING STARTED: what is waiting on the seller or on Cosora's review (SH-001, SH-002). */}
        {dashQuery.isError && dashQuery.data && (
            <div role="status" className="lg:col-span-12 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
              Couldn't refresh your dashboard; this is what loaded earlier.{" "}
              <button onClick={() => void dashQuery.refetch()} className="font-semibold underline">Retry</button>
            </div>
          )}
        {home?.review ? (
          <motion.div variants={section} className="lg:col-span-12 space-y-3">
            <DocumentsMissingAlert review={home.review} />
            <EmailUnverifiedAlert ownerEmail={home.profile?.owner_email} />
            <GettingStartedCard review={home.review} />
          </motion.div>
        ) : listsLoading ? (
          // Its place is held while the summary loads (review L-84): it used to appear afterwards and push the page down.
          <div className="lg:col-span-12 h-24 seller-shimmer rounded-2xl" aria-hidden />
        ) : null}

        {/* 2. BANNER: Cosora-Admin's scheduled banners, else the two built-in slides (SH-009, SH-087). */}
        <motion.div variants={section} className="lg:col-span-7">
          <SellerPromoBanner />
        </motion.div>

        {/* 3. BUSINESS PROFILE SCORE — sits beside the banner and matches its
               height, so the two hero cards read as one band. */}
        <motion.div variants={section} className="lg:col-span-5">
          <BusinessProfileScore />
        </motion.div>

        {/* 4. QUICK ACTIONS GRID */}
        <motion.div variants={section} className="lg:col-span-12">
          <SellerQuickActionsGrid done={{ website: dash?.profileChecks.website, email: dash?.profileChecks.email }} />
        </motion.div>

        {/* 5. ANALYSIS PANEL */}
        <motion.div variants={section} className="lg:col-span-12">
          <div data-testid="analysis-panel" className="seller-card p-4 lg:p-5">
            <div className="mb-3"><SectionTitle Icon={BarChart2}>Analysis</SectionTitle></div>
            <motion.div
              className="grid grid-cols-2 gap-3 mb-3 lg:grid-cols-4 lg:gap-4"
              variants={listContainer}
              initial="hidden"
              animate="show"
            >
              {analysisStats.map(s => (
                <motion.div key={s.label} variants={listItem} data-testid={`stat-${s.label}`} className="seller-stat rounded-xl p-3 lg:p-4">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-medium text-gray-500">{s.label}</span>
                    <span className="seller-icon-chip flex h-7 w-7 items-center justify-center rounded-full" aria-hidden>
                      <s.Icon className="w-3.5 h-3.5" />
                    </span>
                  </div>
                  <p className="text-2xl font-bold tabular-nums text-gray-900">{listsLoading ? "–" : s.value}</p>
                  <p className="text-xs mt-0.5 text-muted-foreground">{s.change}</p>
                </motion.div>
              ))}
            </motion.div>

            <Link to="/analytics" className="inline-flex min-h-[44px] -mt-3 mb-1 md:mb-4 md:mt-0 md:min-h-0 items-center gap-1 text-sm font-medium text-gray-600 hover:text-accent transition-colors">
              View All <ArrowRight className="w-4 h-4" />
            </Link>

            {/* Lead alerts are a plan feature (subscriptions P6): only a seller it belongs to is sent there. Nobody is
                promised a channel that isn't running (claude.md). */}
            <div data-testid="alerts-card" className="rounded-xl border border-accent/20 bg-accent/5 p-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2.5">
                <Bell className="w-5 h-5 text-accent mt-0.5 shrink-0" />
                <div>
                  {/* Leads aren't filtered by category (they are ranked by fit), so the card doesn't say "in your
                      categories"; and it names only the channels going out today (review L-79). */}
                  <p className="text-sm font-semibold text-gray-900">
                    {alertsEntitled ? "Get alerts for new requirements" : "New buyer requirements"}
                  </p>
                  {alertsEntitled && leadAlerts ? (
                    liveChannels.length > 0 ? (
                      <p className="text-xs text-gray-500">
                        Sent today by:{" "}
                        {liveChannels.map((c) => (
                          <span key={c} className="mr-1 inline-block rounded-full bg-white px-1.5 py-0.5 text-[11px] font-medium text-gray-700">{CHANNEL_SHORT[c]}</span>
                        ))}
                      </p>
                    ) : (
                      <p className="text-xs text-gray-500">Alerts aren't being sent yet. Choose how you'll hear once they start.</p>
                    )
                  ) : (
                    <p className="text-xs text-gray-500">
                      {alertsEntitled
                        ? "Choose how you hear about requirements that match you."
                        : "New requirements appear on your Leads page, best fit first."}
                    </p>
                  )}
                </div>
              </div>
              <Link
                to={alertsEntitled ? "/lead-alerts" : "/leads"}
                className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-lg border border-accent px-4 py-2 text-xs font-bold text-accent transition-colors hover:bg-accent/10 sm:ml-3"
              >
                {alertsEntitled ? "Set up lead alerts" : "View Leads"}
              </Link>
            </div>
          </div>
        </motion.div>

        {/* 6. TOP PERFORMING PRODUCTS (left column on a laptop) */}
        <motion.div variants={section} className="order-1 lg:order-none lg:col-start-1 lg:col-span-7">
          <div className="seller-card p-4 lg:p-5">
            <div className="mb-3"><SectionTitle Icon={Trophy}>Top Performing Products</SectionTitle></div>
            <motion.div variants={listContainer} initial="hidden" animate="show" className="space-y-0">
              {topProducts.map((p) => (
                <motion.div
                  key={p.id}
                  variants={listItem}
                  onClick={() => navigate(`/upload?id=${p.id}`)} role="link"
                  tabIndex={0}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); navigate(`/upload?id=${p.id}`); } }}
                  data-product-id={p.id}
                  className="flex items-center gap-3 py-3 border-b border-gray-100 last:border-0 cursor-pointer hover:bg-gray-50 rounded-lg px-2 -mx-2 transition-colors"
                >
                  {p.image
                    ? <img src={p.image} alt={p.name} className="w-11 h-11 rounded-lg object-cover shrink-0" />
                    : <div className="seller-icon-chip flex w-11 h-11 items-center justify-center rounded-lg shrink-0" aria-hidden><Package className="h-4 w-4" /></div>}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 truncate" data-no-translate>{p.name}</p>
                    <p className="text-xs text-gray-500">{p.inquiries === 1 ? "1 inquiry" : `${p.inquiries} inquiries`}</p>
                  </div>
                  <div className="text-right shrink-0">
                    {/* With its unit, as on the listing (review L-75). */}
                    <p className="text-sm font-bold text-gray-900">
                      {p.priceValue != null ? priceText("₹", p.priceValue) : "Price not set"}
                      {p.priceValue != null && p.unit && <span className="text-xs font-medium text-gray-500" data-no-translate>{` / ${sellingUnit(p.unit)}`}</span>}
                    </p>
                    <p className="text-xs text-gray-400">{p.views === 1 ? "1 view" : `${p.views.toLocaleString("en-IN")} views`}</p>
                  </div>
                </motion.div>
              ))}
              {listsLoading && <div className="h-14 seller-shimmer rounded-lg" />}
              {!listsLoading && topProducts.length === 0 && (
                <p className="py-6 text-center text-sm text-gray-400">
                  No live products yet. <Link to="/upload" className="font-semibold text-accent">Add a product</Link> to start getting inquiries.
                </p>
              )}
            </motion.div>
            <Link to="/products" className="inline-flex min-h-[44px] -mb-3 md:mb-0 md:mt-3 md:min-h-0 items-center gap-1 text-sm font-medium text-gray-600 hover:text-accent transition-colors">
              View All <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </motion.div>

        {/* 7. RIGHT COLUMN on a laptop: one stack, so its cards sit together without gaps (SH-025). On a phone the
               wrapper is `contents` and each card keeps its place in the reading order through `order`. */}
        <div className="contents lg:col-start-8 lg:col-span-5 lg:row-span-3 lg:flex lg:flex-col lg:gap-5">
          <motion.div variants={section} className="order-2 lg:order-none space-y-2 lg:space-y-3">
            {[
              { Icon: Plus, iconBg: "bg-accent/10", iconColor: "text-accent", title: "Add New Product", subtitle: "Showcase your products to buyers", to: "/upload" },
              { Icon: Search, iconBg: "bg-brand-vendor/10", iconColor: "text-brand-vendor", title: "Browse Leads", subtitle: "Find new buyer requirements", to: "/leads" },
            ].map(cta => (
              <Link
                key={cta.title}
                to={cta.to}
                data-right-card
                className="group seller-card px-4 py-3.5 flex items-center justify-between transition-all hover:-translate-y-0.5 hover:border-brand-vendor/25"
              >
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-xl ${cta.iconBg} flex items-center justify-center shrink-0`}>
                    <cta.Icon className={`w-4 h-4 ${cta.iconColor}`} />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-gray-900">{cta.title}</p>
                    <p className="text-xs text-gray-400">{cta.subtitle}</p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-gray-400 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-vendor" />
              </Link>
            ))}
          </motion.div>

          {dash && (
            <motion.div variants={section} className="order-4 lg:order-none" data-right-card>
              <NextStepCard
                signals={profileScoreSignals(dash.scoreInput)}
                waiting={scoreWaiting}
              />
            </motion.div>
          )}

          <motion.div variants={section} className="order-6 lg:order-none" data-right-card>
            <div className="seller-hero rounded-2xl p-4 text-white lg:p-5">
              <div className="flex items-start gap-3 mb-4">
                <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center shrink-0">
                  <BarChart2 className="w-5 h-5 text-white" />
                </div>
                <div>
                  <p className="text-base font-bold">Category benchmarks</p>
                  <p className="text-sm text-white/80 mt-0.5">See how you compare in your categories</p>
                </div>
              </div>
              <Link
                to="/competitor-ads"
                className="w-full bg-white text-gray-900 text-sm font-bold py-2.5 rounded-xl hover:bg-white/90 transition-colors flex items-center justify-center gap-2"
              >
                View benchmarks <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </motion.div>
        </div>

        {/* 8. RECENT LEADS: direct requests first, then the newest (seller_home_summary). */}
        <motion.div variants={section} className="order-3 lg:order-none lg:col-start-1 lg:col-span-7">
          <div className="seller-card p-4 lg:p-5">
            <div className="flex items-center justify-between mb-3">
              <SectionTitle Icon={Inbox}>Recent Leads</SectionTitle>
              <Link to="/leads" className="-my-3 inline-flex min-h-[44px] items-center text-xs font-medium text-accent hover:underline md:my-0 md:min-h-0">View All</Link>
            </div>
            <motion.div variants={listContainer} initial="hidden" animate="show" className="space-y-3">
              {recentLeads.map((lead) => (
                <motion.div
                  key={lead.id}
                  variants={listItem}
                  onClick={() => navigate(`/leads?rfq=${lead.id}`)} role="link"
                  tabIndex={0}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); navigate(`/leads?rfq=${lead.id}`); } }}
                  data-lead-id={lead.id}
                  className="border border-brand-vendor/10 bg-gradient-to-b from-white to-brand-vendor/[0.025] rounded-xl p-3 cursor-pointer hover:border-accent/40 hover:shadow-[0_10px_24px_-18px_rgb(var(--brand-vendor)/0.7)] transition-all"
                >
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <LeadThumb src={lead.image} alt={lead.productName} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-semibold text-gray-900 truncate" data-no-translate>{lead.productName}</p>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${lead.quoted ? "bg-blue-100 text-blue-700" : "bg-green-100 text-green-700"}`}>
                            {lead.quoted ? "Quoted" : lead.direct ? "For you" : "New"}
                          </span>
                        </div>
                        {requirementHeading(lead).category ? (
                          <p className="text-xs text-gray-500 truncate">{requirementHeading(lead).category}</p>
                        ) : lead.title.trim() !== lead.productName.trim() && (
                          <p className="text-xs text-gray-500 truncate" data-no-translate>{lead.title}</p>
                        )}
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-gray-300 shrink-0 mt-1" />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-gray-600 mb-3">
                    {/* As /leads says it: units, a per-unit budget, and nothing for a quantity not given (review L-73). */}
                    {(lead.quantity ?? 0) > 0 && (
                      <span className="bg-gray-100 px-2 py-0.5 rounded-full">📦 {`${(lead.quantity ?? 0).toLocaleString("en-IN")} units`}</span>
                    )}
                    {budgetRangeText(lead.budgetMin, lead.budgetMax) && (
                      <span className="bg-gray-100 px-2 py-0.5 rounded-full">
                        {`${budgetRangeText(lead.budgetMin, lead.budgetMax)}/unit`}
                      </span>
                    )}
                    <span className="text-gray-400">🕐 {new Date(lead.createdAt).toLocaleDateString("en-IN", { year: "numeric", month: "long", day: "numeric" })}</span>
                  </div>
                  <motion.button
                    whileTap={TAP}
                    transition={TAP_T}
                    // "View quote" opens the quote itself (review L-76); the lead page has no quote to show.
                    onClick={(e) => { e.stopPropagation(); navigate(lead.quoteId ? `/quotes?quote=${lead.quoteId}` : `/leads?rfq=${lead.id}`); }}
                    className={`w-full flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition-colors ${lead.quoted
                      ? "border border-accent/40 bg-white text-accent hover:bg-accent/5"
                      : "bg-gradient-to-br from-brand-vendor to-brand-vendor-deep text-white shadow-[0_6px_14px_-8px_rgb(var(--brand-vendor)/0.9)] hover:opacity-95"}`}
                  >
                    {lead.quoted ? "View quote" : "Send a quote"}
                  </motion.button>
                </motion.div>
              ))}
              {listsLoading && <div className="h-24 seller-shimmer rounded-xl" />}
              {!listsLoading && recentLeads.length === 0 && (
                <p className="py-6 text-center text-sm text-gray-400">No open buyer requirements right now. Check back soon.</p>
              )}
            </motion.div>
          </div>
        </motion.div>

        {/* 9. RECENT MESSAGES */}
        <motion.div variants={section} className="order-5 lg:order-none lg:col-start-1 lg:col-span-7">
          <div className="seller-card p-4 lg:p-5">
            <div className="mb-3"><SectionTitle Icon={MessageCircle}>Recent Messages</SectionTitle></div>
            <motion.div variants={listContainer} initial="hidden" animate="show" className="space-y-0">
              {recentMessages.map((msg) => (
                <motion.div
                  key={msg.otherId}
                  variants={listItem}
                  onClick={() => navigate(`/chats/${msg.otherId}`)} role="link"
                  tabIndex={0}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); navigate(`/chats/${msg.otherId}`); } }}
                  data-chat-id={msg.otherId}
                  className="flex items-center gap-3 py-3 border-b border-gray-100 last:border-0 cursor-pointer hover:bg-gray-50 rounded-lg px-2 -mx-2 transition-colors"
                >
                  <div className="relative shrink-0">
                    {msg.avatar ? (
                      <img src={msg.avatar} alt={msg.name} className="w-10 h-10 rounded-full object-cover" />
                    ) : (
                      <div className="seller-icon-chip w-10 h-10 rounded-full flex items-center justify-center text-xs font-bold" data-no-translate>
                        {initialsOf(msg.name)}
                      </div>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-gray-900 truncate" data-no-translate>{msg.name}</p>
                    <p className="text-xs text-gray-500 truncate" data-no-translate>{msg.lastMessage}</p>
                    <p className="text-xs text-gray-400 mt-0.5">{when(msg.lastMessageAt)}</p>
                  </div>
                  {msg.unread > 0 && (
                    <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-[10px] font-bold text-white" aria-label={`${msg.unread} unread`}>
                      {msg.unread > 99 ? "99+" : msg.unread}
                    </span>
                  )}
                </motion.div>
              ))}
              {listsLoading && <div className="h-14 seller-shimmer rounded-lg" />}
              {!listsLoading && recentMessages.length === 0 && (
                <p className="py-6 text-center text-sm text-gray-400">No messages yet. Buyer conversations will show up here.</p>
              )}
            </motion.div>
            <Link to="/chat" className="inline-flex min-h-[44px] -mb-3 md:mb-0 md:mt-3 md:min-h-0 items-center gap-1 text-sm font-medium text-gray-600 hover:text-accent transition-colors">
              View All Messages <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </motion.div>

      </motion.div>
    </DashboardLayout>
  );
};

/** The welcome band's corner: a swatch of the same weave the seller loader draws, faint and still. */
function WovenMark() {
  const at = (i: number) => 2 + i * 10;
  const rows = [0, 1, 2, 3, 4, 5];
  return (
    <svg viewBox="0 0 60 60" aria-hidden="true" focusable="false"
      className="pointer-events-none absolute -bottom-6 -right-4 h-32 w-32 rotate-[-8deg] opacity-[0.16] lg:h-40 lg:w-40">
      {rows.map((i) => <rect key={`w${i}`} x={at(i)} y={0} width={6} height={60} fill="white" fillOpacity={0.5} />)}
      {/* Each weft row in pieces, broken where the warp passes over it. */}
      {rows.flatMap((j) => {
        const over = rows.filter((i) => (i + j) % 2 === 0).map(at);
        const edges = [0, ...over.flatMap((x) => [x, x + 6]), 60];
        const pieces: Array<[number, number]> = [];
        for (let k = 0; k < edges.length; k += 2) if (edges[k + 1] > edges[k]) pieces.push([edges[k], edges[k + 1]]);
        return pieces.map(([a, b]) => <rect key={`f${j}-${a}`} x={a} y={at(j)} width={b - a} height={6} fill="white" />);
      })}
    </svg>
  );
}

/** A lead's picture, or the package icon when it has none or it fails to load (SH-018). */
function LeadThumb({ src, alt }: { src: string | null; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <div className="w-8 h-8 rounded-lg bg-accent/10 flex items-center justify-center text-accent shrink-0">
        <Package className="w-4 h-4" />
      </div>
    );
  }
  return <CdnImg src={src} alt={alt} onError={() => setFailed(true)} className="w-8 h-8 rounded-lg object-cover shrink-0" />;
}

export default SellerHome;
