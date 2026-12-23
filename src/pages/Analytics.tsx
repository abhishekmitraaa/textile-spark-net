import { useMemo, useState, type ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useVendorDashboard, profileScoreSignals } from "@/lib/queries/vendorDashboard";
import { useMyProducts } from "@/lib/queries/myProducts";
import { useVendorReviews } from "@/lib/queries/reviews";
import { useAdBenchmarks } from "@/lib/queries/ads";
import {
  TIME_WINDOWS, WINDOW_DAYS, METRIC_SCOPE_NOTE, type TimeWindowLabel,
  useVendorOrderValue, orderValueSince, formatInrCompact,
  useVendorResponsiveness, formatDelay,
  useLeadFunnelData, funnelForWindow,
  useRepeatBuyers, useVendorProductRatings,
  inWindow, inPriorWindow,
} from "@/lib/queries/vendorAnalytics";
import { useVendorCalls, callAnalyticsForWindow, MISSED_CALLS_UNAVAILABLE } from "@/lib/queries/callAnalytics";
import { useAdPerformance, campaignEconomics, REVENUE_PER_LEAD_LABEL } from "@/lib/queries/adPerformance";
import { useBuyerGeography, coverageSentence, coveragePct } from "@/lib/queries/buyerGeography";
import {
  useEngagementWindow, dailySeries, trafficSources, visitorCounts,
  queryPerformance, adAttribution, ctaPerformance, ENGAGEMENT_RAW_DAYS,
} from "@/lib/queries/engagement";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Activity, BarChart3, Star, CheckCircle2, Clock, Phone, PhoneIncoming, Megaphone, Info, ChevronRight,
  MapPin, Home, Search, MousePointerClick, UserCircle, Package, ArrowUpRight, ArrowDownRight, Minus, TrendingUp,
} from "lucide-react";
import { Recharts } from "@/components/vendor/Recharts";
import { brandHex } from "@/lib/brand";
import { entrance } from "@/lib/entrance";
import { cn } from "@/lib/utils";

// ─────────────────────────────────────────────────────────────
// Vendor Analytics.
//
// Every figure on this page is counted from a real row the vendor owns. The
// page previously shipped five hardcoded chart fixtures (viewsData, weeklyData,
// sourceData, categoryData, inquiryData) and a fabricated Ratings Snapshot;
// those are gone. What replaced each of them:
//
//   Views by Category  → grouped from the vendor's own products by
//                        category_name, weighted by real views_count.
//   Traffic Sources    → rebuilt on engagement_events.source, populated at each
//                        call site (search results → 'organic_search', an ad →
//                        'ad', …).
//   Ratings Snapshot   → useVendorReviews + per-product ratings, with a real
//                        window-over-window trend off reviews.created_at.
//   Performance Trends /
//   Weekly Views       → rebuilt on engagement_events' real per-event
//                        timestamps, so the range filter drives them.
//   Inquiries & Conversions
//                      → not restored. The Lead to Order funnel answers the
//                        same question from rows that actually exist.
//
// THE TIME FILTER IS HONEST. Figures the range filter narrows sit under the
// window's name; running totals that store no per-event date sit together
// under "Lifetime", and every card elsewhere names which kind it is. A filter
// click must never appear to do something it did not do.
//
// THREE STATES, NOT TWO, for every engagement_events panel: the function
// missing (migration not applied) is reported differently from an empty window.
//
// The look (2026-12-12, Mitra: "remake the UI … without changing any
// functionality"): one calm system on the seller colour. Surfaces are plain
// cards with a hairline border; a summary is one hairline grid, not a row of
// tinted tiles; every ranked list is the same bar list; charts are one style.
// Phone first: 360 px is the design width, and nothing scrolls sideways.
// ─────────────────────────────────────────────────────────────

const E = [0.23, 1, 0.32, 1] as [number, number, number, number];
const page = { hidden: {}, show: { transition: { staggerChildren: 0.05, delayChildren: 0.02 } } };
const section = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: { ease: E, duration: 0.32 } },
};

// Two series on one count axis: the seller colour, and an amber that passes the colour-blind checks against it
// (dataviz validate_palette: CVD ΔE 31.6, normal 36.9). Ad clicks also draw dashed, so colour is never the only cue.
const AD_CLICKS = "#d97706";
const GRID = "hsl(220 13% 91%)";
const AXIS = "hsl(220 9% 46%)";
const tooltipStyle = {
  backgroundColor: "hsl(0 0% 100%)", border: `1px solid ${GRID}`, borderRadius: 12,
  boxShadow: "0 8px 24px -12px rgb(16 24 40 / 0.25)", fontSize: 12, padding: "8px 10px",
};

const fmtNum = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}K` : String(n));

// ── Building blocks ──────────────────────────────────────────────────────

/** Which kind of figure a card is: narrowed by the range filter, or a lifetime total. Quiet text, never a chip that
 *  competes with the title. */
function ScopePill({ window, lifetime, reason }: { window?: TimeWindowLabel; lifetime?: boolean; reason?: string }) {
  if (lifetime) {
    return (
      <span title={reason ?? METRIC_SCOPE_NOTE}
        className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[11px] font-medium text-muted-foreground">
        <Info className="h-3 w-3" aria-hidden /> Lifetime
      </span>
    );
  }
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[11px] font-medium text-brand-vendor">
      <span className="h-1.5 w-1.5 rounded-full bg-brand-vendor" aria-hidden /> Last {window}
    </span>
  );
}

/** A card: title, what it covers, then its content. */
function Panel({
  title, icon: Icon, scope, description, children, className, muted = false, bodyClassName,
}: {
  title: ReactNode; icon?: typeof Info; scope?: ReactNode; description?: ReactNode; children: ReactNode;
  className?: string; muted?: boolean; bodyClassName?: string;
}) {
  return (
    <section
      className={cn(
        "min-w-0 overflow-hidden rounded-2xl border bg-card shadow-[0_1px_2px_rgb(16_24_40/0.04)]",
        muted ? "border-dashed border-brand-border" : "border-brand-border/70",
        className,
      )}
    >
      {/* Centred on the title: the scope sat a few pixels under it (2026-12-23). */}
      <header className="flex items-center justify-between gap-3 px-4 pt-4 lg:px-5 lg:pt-5">
        <h2 className={cn("flex min-w-0 items-center gap-2 text-[15px] font-semibold leading-tight", muted ? "text-muted-foreground" : "text-foreground")}>
          {Icon && <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />}
          <span className="min-w-0">{title}</span>
        </h2>
        {scope && <div className="flex shrink-0 items-center">{scope}</div>}
      </header>
      {description && <div className="mt-1.5 px-4 text-xs leading-relaxed text-muted-foreground lg:px-5">{description}</div>}
      <div className={cn("px-4 pb-4 pt-3 lg:px-5 lg:pb-5", bodyClassName)}>{children}</div>
    </section>
  );
}

/** A note set apart from figures: an icon and small text. */
function Note({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p className={cn("flex items-start gap-1.5 text-[11px] leading-relaxed text-muted-foreground", className)}>
      <Info className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

/** One figure in a hairline grid. */
function Stat({ label, value, note, valueClassName, title }: {
  label: ReactNode; value: ReactNode; note?: ReactNode; valueClassName?: string; title?: string;
}) {
  return (
    <div className="min-w-0 bg-card px-4 py-3.5 lg:px-5 lg:py-4" title={title}>
      <p className="text-xs font-medium leading-snug text-muted-foreground">{label}</p>
      <p className={cn("mt-1 text-[22px] font-semibold leading-none tracking-tight tabular-nums text-foreground lg:text-2xl", valueClassName)}>
        {value}
      </p>
      {note && <div className="mt-1.5 text-[11px] leading-snug text-muted-foreground">{note}</div>}
    </div>
  );
}

/** Figures divided by 1 px lines (the grid's gap shows the border colour through), running to the card's edges, so
 *  it reads as part of the card rather than a box inside it. `last`: the card's final block, no line under it. */
function StatGrid({ children, className, last = false }: { children: ReactNode; className?: string; last?: boolean }) {
  return (
    <div className={cn(
      "-mx-4 grid gap-px border-t border-brand-border/70 bg-brand-border/70 lg:-mx-5",
      last ? "-mb-4 lg:-mb-5" : "border-b",
      className,
    )}>
      {children}
    </div>
  );
}

/** A ranked list: label and value on one line, a thin bar under it in the seller colour. */
function BarList({ rows, className }: {
  rows: { key: string; label: ReactNode; value: number; display?: ReactNode; note?: ReactNode; muted?: boolean }[];
  className?: string;
}) {
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <ul className={cn("space-y-3", className)}>
      {rows.map((r) => (
        <li key={r.key} className="min-w-0">
          <div className="flex items-baseline justify-between gap-3">
            <p className="min-w-0 truncate text-sm text-foreground">{r.label}</p>
            <p className="shrink-0 text-sm font-semibold tabular-nums text-foreground">{r.display ?? r.value}</p>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className={cn("h-full rounded-full", r.muted ? "bg-muted-foreground/35" : "bg-brand-vendor")}
              style={{ width: `${r.value > 0 ? Math.max((r.value / max) * 100, 3) : 0}%` }}
            />
          </div>
          {r.note && <p className="mt-1 text-[11px] text-muted-foreground">{r.note}</p>}
        </li>
      ))}
    </ul>
  );
}

/** A row that goes somewhere: icon, text, chevron. */
function ActionRow({ icon: Icon, children, onClick, tone = "neutral" }: {
  icon: typeof Info; children: ReactNode; onClick: () => void; tone?: "neutral" | "attention";
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-vendor",
        tone === "attention"
          ? "border-amber-200 bg-amber-50 font-medium text-amber-900 hover:bg-amber-100"
          : "border-brand-border/70 bg-background text-foreground hover:bg-muted/50",
      )}
    >
      <span className="flex min-w-0 items-center gap-2.5">
        <Icon className={cn("h-4 w-4 shrink-0", tone === "attention" ? "text-amber-600" : "text-muted-foreground")} aria-hidden />
        <span className="min-w-0">{children}</span>
      </span>
      <ChevronRight className={cn("h-4 w-4 shrink-0", tone === "attention" ? "text-amber-600" : "text-muted-foreground")} aria-hidden />
    </button>
  );
}

/** A figure that changed against the period before. */
function Delta({ pct, children }: { pct: number; children: ReactNode }) {
  const Icon = pct === 0 ? Minus : pct > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={cn("inline-flex items-center gap-0.5 font-medium", pct >= 0 ? "text-emerald-700" : "text-red-600")}>
      <Icon className="h-3 w-3 shrink-0" aria-hidden />
      {children}
    </span>
  );
}

// Deliberately generic: the same notice serves the trend charts, Traffic
// Sources, search terms and the CTA panel, and every one of them is blocked by
// the same single fact.
const NO_EVENT_HISTORY =
  "Visit-level tracking is not switched on for this project yet. This panel needs one row per event, with its own timestamp, viewer and source; until the engagement_events table exists a view only bumps a lifetime counter on the product, so there is nothing here to read.";

/** Table exists, window simply has no rows in it — a real empty state. */
const NO_EVENTS_IN_WINDOW = (range: string) =>
  `No tracked activity in the last ${range}. This fills in as buyers browse, search and tap your listings.`;

const Empty = ({ children }: { children: ReactNode }) => (
  <p className="text-sm leading-relaxed text-muted-foreground">{children}</p>
);

// A panel over engagement_events. Keeps "not switched on" and "nothing
// happened" visibly distinct instead of rendering one for the other.
function EventPanel({
  title, icon, ready, hasData, range, scope, description, children,
}: {
  title: string; icon?: typeof Info; ready: boolean; hasData: boolean; range: string;
  scope?: ReactNode; description?: ReactNode; children: ReactNode;
}) {
  return (
    <Panel title={title} icon={icon} muted={!ready} scope={ready ? scope : undefined} description={ready && hasData ? description : undefined}>
      {!ready ? (
        <Note>{NO_EVENT_HISTORY}</Note>
      ) : hasData ? (
        children
      ) : (
        <Empty>{NO_EVENTS_IN_WINDOW(range)}</Empty>
      )}
    </Panel>
  );
}

// ── 3.8 Where your buyers are ────────────────────────────────────────────
//
// NO MAP YET, AND THAT IS A DELIBERATE STOP RATHER THAN AN OVERSIGHT.
// `maplibre-gl` is not in this project, and hand-drawing Indian state
// boundaries as inline SVG would mean inventing geography. So this ships the
// ranked list plus the coverage line; the data shape (`states`, each with a
// name and a count) is already what a choropleth needs.
function BuyerGeographyCard({ vendorId, days, rangeLabel }: { vendorId: string | undefined; days: number; rangeLabel: string }) {
  // isLoading, not isPending: with no vendor (signed out) the query never runs, and a query that
  // never runs is "pending" for ever, which showed "Loading…" for good (subscriptions sweep, 2026-10-09).
  const { data: geo, isLoading } = useBuyerGeography(vendorId, days);
  const coverage = coverageSentence(geo);
  const pct = coveragePct(geo);

  const body = () => {
    if (isLoading) return <Empty>Loading…</Empty>;
    // A refusal is not an empty result. Kept distinct on purpose.
    if (!geo || geo.denied) return <Empty>This breakdown is only visible to the vendor it describes.</Empty>;
    // Genuinely empty: nobody visited in this window.
    if (!geo.hasData) {
      return (
        <Empty>
          No buyer visits in the last {rangeLabel} yet. Product views, storefront visits and search
          clicks all count towards this.
        </Empty>
      );
    }
    // Visits happened, but not one of them carried a location. Different
    // statement from "no visits", and said differently.
    if (geo.coverage.eventsWithLocation === 0) {
      return (
        <div className="space-y-2">
          <Empty>
            {geo.coverage.totalEvents} buyer visit{geo.coverage.totalEvents === 1 ? "" : "s"} in the last {rangeLabel},
            but none of those buyers has a saved location yet — so there is nothing to place on a map.
          </Empty>
          <Note>
            Buyers who signed up before location was stored have none on file, and it cannot be recovered
            after the fact. This fills in as new buyers complete their profile.
          </Note>
        </div>
      );
    }

    return (
      <div className="space-y-4">
        {/* Vendor's own registered location, marked distinctly from demand. */}
        {geo.homeLocation?.city || geo.homeLocation?.state ? (
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <Home className="h-3.5 w-3.5 shrink-0 text-brand-vendor" aria-hidden />
            <span className="min-w-0">
              You are registered in{" "}
              <span className="font-semibold text-foreground">
                {[geo.homeLocation.city, geo.homeLocation.state].filter(Boolean).join(", ")}
              </span>
            </span>
          </p>
        ) : null}

        {geo.states.length > 0 && (
          <div>
            <p className="mb-2 text-xs font-medium text-muted-foreground">By state</p>
            <BarList rows={geo.states.map((st) => ({
              key: st.state, label: st.state, value: st.events,
              display: <>{st.events} visit{st.events === 1 ? "" : "s"} · {st.viewers} buyer{st.viewers === 1 ? "" : "s"}</>,
            }))} />
          </div>
        )}

        {geo.cities.length > 0 && (
          <div>
            <p className="mb-2 text-xs font-medium text-muted-foreground">By city</p>
            <ul className="divide-y divide-brand-border/60 rounded-xl border border-brand-border/70">
              {geo.cities.map((c) => (
                <li key={`${c.city}-${c.state ?? ""}`} className="flex items-baseline justify-between gap-3 px-3 py-2">
                  <p className="min-w-0 truncate text-sm text-foreground">
                    {c.city}
                    {c.state && <span className="text-muted-foreground">, {c.state}</span>}
                  </p>
                  <p className="shrink-0 text-xs tabular-nums text-muted-foreground">
                    {c.events} · {c.viewers} buyer{c.viewers === 1 ? "" : "s"}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Suppressed places. Shown, never silently dropped, so the totals add up. */}
        {geo.other.places > 0 && (
          <Note>
            {geo.other.events} visit{geo.other.events === 1 ? "" : "s"} from {geo.other.places} other
            place{geo.other.places === 1 ? "" : "s"} are grouped together — a place is only named once at
            least {geo.minViewers} different buyers there have visited, so no individual buyer can be
            identified from this.
          </Note>
        )}
      </div>
    );
  };

  return (
    <Panel
      title="Where your buyers are"
      icon={MapPin}
      scope={<ScopePill window={rangeLabel as never} />}
      // Always rendered when there is any traffic — a caveat that only shows up when the news is bad trains the
      // reader to ignore it.
      description={coverage ? (
        <>
          {coverage}
          {pct != null && pct < 50 && (
            <span className="text-amber-700"> That is {pct}% of recent visits — treat this as a partial picture.</span>
          )}
        </>
      ) : undefined}
    >
      {body()}
    </Panel>
  );
}

// ── Charts ───────────────────────────────────────────────────────────────

type SeriesPoint = { name: string; views: number; adClicks: number };

/** Visits per day, with ad clicks beside them: one count axis, light grid, labels that never clip. */
function TrendChart({ series }: { series: SeriesPoint[] }) {
  const vendor = brandHex("vendor"); // an SVG attribute can't read var(--brand-vendor)
  const showAds = series.some((d) => d.adClicks > 0);
  return (
    <div>
      <div className="h-[200px] lg:h-[240px]">
        <Recharts>{(R) => (
          <R.ResponsiveContainer width="100%" height="100%">
            <R.ComposedChart data={series} margin={{ top: 6, right: 6, left: -22, bottom: 0 }}>
              <defs>
                <linearGradient id="analytics-views" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={vendor} stopOpacity={0.18} />
                  <stop offset="100%" stopColor={vendor} stopOpacity={0} />
                </linearGradient>
              </defs>
              <R.CartesianGrid vertical={false} stroke={GRID} />
              <R.XAxis dataKey="name" stroke={AXIS} fontSize={11} tickLine={false} axisLine={false}
                interval="preserveStartEnd" minTickGap={18} tickMargin={8} />
              <R.YAxis stroke={AXIS} fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} width={44} />
              <R.Tooltip contentStyle={tooltipStyle} cursor={{ stroke: GRID }} />
              <R.Area type="monotone" dataKey="views" name="Views" stroke={vendor} strokeWidth={2}
                fill="url(#analytics-views)" dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "#fff" }} />
              {showAds && (
                <R.Line type="monotone" dataKey="adClicks" name="Ad clicks" stroke={AD_CLICKS} strokeWidth={2}
                  strokeDasharray="4 3" dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "#fff" }} />
              )}
            </R.ComposedChart>
          </R.ResponsiveContainer>
        )}</Recharts>
      </div>
      {/* The legend is HTML, so it wraps on a phone instead of running into the axis. */}
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 rounded-full bg-brand-vendor" aria-hidden /> Views
        </span>
        {showAds && (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0 w-4 border-t-2 border-dashed" style={{ borderColor: AD_CLICKS }} aria-hidden /> Ad clicks
          </span>
        )}
      </div>
    </div>
  );
}

function DailyBars({ series }: { series: SeriesPoint[] }) {
  return (
    <div className="h-[200px] lg:h-[220px]">
      <Recharts>{(R) => (
        <R.ResponsiveContainer width="100%" height="100%">
          <R.BarChart data={series} margin={{ top: 6, right: 6, left: -22, bottom: 0 }}>
            <R.CartesianGrid vertical={false} stroke={GRID} />
            <R.XAxis dataKey="name" stroke={AXIS} fontSize={11} tickLine={false} axisLine={false}
              interval="preserveStartEnd" minTickGap={18} tickMargin={8} />
            <R.YAxis stroke={AXIS} fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} width={44} />
            <R.Tooltip contentStyle={tooltipStyle} cursor={{ fill: "hsl(220 14% 96%)" }} />
            <R.Bar dataKey="views" fill={brandHex("vendor")} radius={[4, 4, 0, 0]} maxBarSize={18} name="Views" />
          </R.BarChart>
        </R.ResponsiveContainer>
      )}</Recharts>
    </div>
  );
}

// ── The page ─────────────────────────────────────────────────────────────

const Analytics = () => {
  const navigate = useNavigate();
  const reduced = useReducedMotion();
  const { user, loading: authLoading } = useAuth();
  const { data: dash } = useVendorDashboard(user?.id);
  const { data: myProducts = [] } = useMyProducts(user?.id);
  const { data: reviewData } = useVendorReviews(user?.id);
  const { data: productRatings = [] } = useVendorProductRatings(user?.id);
  const { data: orderValue } = useVendorOrderValue(user?.id);
  const { data: responsiveness } = useVendorResponsiveness(user?.id);
  const { data: funnelData } = useLeadFunnelData(user?.id);
  const { data: repeat } = useRepeatBuyers(user?.id);
  const { data: callRows } = useVendorCalls(user?.id);
  const { data: adPerf } = useAdPerformance(user?.id);
  const { data: benchmarks } = useAdBenchmarks(user?.id);

  const [activeTime, setActiveTime] = useState<TimeWindowLabel>("7 days");
  const [sortBy, setSortBy] = useState<"views" | "inquiries">("views");
  const days = WINDOW_DAYS[activeTime];

  // ── Lifetime KPIs (counter-backed — see ScopePill lifetime) ──
  const totalViews = myProducts.reduce((s, p) => s + p.views, 0);
  const liveCount = myProducts.filter((p) => p.status === "active").length;
  const inactiveCount = myProducts.length - liveCount;
  const inquiries = dash?.enquiries ?? myProducts.reduce((s, p) => s + p.inquiries, 0);
  const convRate = totalViews > 0 ? (inquiries / totalViews) * 100 : 0;
  // views_count and enquiries_count are two independent counters that were not
  // necessarily incremented over the same period, so their ratio can exceed
  // 100%. Above 100% the card shows the two counts it is built from and says
  // why, rather than a percentage that cannot mean what it claims.
  const convRateMeaningful = convRate > 0 && convRate <= 100;

  // ── 1.4 Total Order Value (windowed; shared with the Quotes page) ──
  const tovWindow = orderValueSince(orderValue, days);
  const tovPrior = (orderValue?.orders ?? [])
    .filter((o) => inPriorWindow(o.createdAt, days))
    .reduce((s, o) => s + o.value, 0);
  const tovDelta = tovPrior > 0 ? Math.round(((tovWindow - tovPrior) / tovPrior) * 100) : null;

  // ── 1.6 Quote acceptance rate (lifetime counts from useVendorDashboard) ──
  const quotesSent = dash?.quotesSent ?? 0;
  const quotesAccepted = dash?.quotesAccepted ?? 0;
  const acceptanceRate = quotesSent > 0 ? (quotesAccepted / quotesSent) * 100 : null;

  // ── 1.2 Views by Category — real, from the vendor's own rows ──
  const categoryBreakdown = useMemo(() => {
    const byCat = new Map<string, number>();
    for (const p of myProducts) {
      const key = p.categoryName?.trim() || "Uncategorised";
      byCat.set(key, (byCat.get(key) ?? 0) + p.views);
    }
    const rows = Array.from(byCat, ([name, views]) => ({ name, views }))
      .filter((r) => r.views > 0)
      .sort((a, b) => b.views - a.views);
    const total = rows.reduce((s, r) => s + r.views, 0);
    return rows.map((r) => ({ ...r, percent: total ? Math.round((r.views / total) * 100) : 0 }));
  }, [myProducts]);

  // ── 1.1 Ratings scorecard ──
  const reviews = reviewData?.reviews ?? [];
  const fiveStar = reviewData?.breakdown?.find((b) => b.stars === 5);
  const windowReviews = reviews.filter((r) => inWindow(r.createdAt, days));
  const priorReviews = reviews.filter((r) => inPriorWindow(r.createdAt, days));
  const avgOf = (rs: { rating: number }[]) => (rs.length ? rs.reduce((s, r) => s + r.rating, 0) / rs.length : null);
  const windowAvg = avgOf(windowReviews);
  const priorAvg = avgOf(priorReviews);
  const ratingTrend = windowAvg != null && priorAvg != null ? windowAvg - priorAvg : null;
  const topRated = productRatings[0] ?? null;
  const worstRated = productRatings.length > 1 ? productRatings[productRatings.length - 1] : null;

  // ── 2.1 Funnel ──
  const funnel = funnelForWindow(funnelData, days);

  // ── 2.3 Calls ──
  const calls = callAnalyticsForWindow(callRows, days);

  // ── Phase 3: the visit-level event log ──
  // `installed` is a THIRD state, distinct from "no events yet".
  const { data: events } = useEngagementWindow(user?.id, days);
  const eventsReady = events?.installed === true;
  const series = dailySeries(events, days);
  const sources = trafficSources(events);
  const visitors = visitorCounts(events);
  const searchTerms = queryPerformance(events);
  const adAttrib = adAttribution(events);
  const ctaRows = ctaPerformance(events, calls.total);
  const hasSeriesData = eventsReady && series.some((d) => d.views > 0 || d.adClicks > 0);

  // ── 2.8 Per-campaign economics ──
  const leadDates = (funnelData?.rfqs ?? []).map((r) => r.createdAt);
  const campaigns = campaignEconomics(adPerf, leadDates);

  // ── 2.7 Profile-score gaps, from the exact weights the dashboard ring uses ──
  const scoreGaps = dash?.scoreInput
    ? profileScoreSignals(dash.scoreInput).filter((s) => !s.met).sort((a, b) => b.points - a.points).slice(0, 2)
    : [];

  // ── Real top products by views / inquiries ──
  const realTop = myProducts.map((p) => ({ id: p.id, name: p.name, views: p.views, inquiries: p.inquiries }));
  const sorted = [...realTop]
    .sort((a, b) => b[sortBy] - a[sortBy])
    .slice(0, 5)
    .map((p, i) => ({ ...p, rank: i + 1 }));

  // Signed out, nothing here is anyone's (SH-079): the page used to render every card empty.
  if (!authLoading && !user) {
    return (
      <DashboardLayout>
        <div className="mx-auto max-w-md rounded-2xl border border-border bg-card p-8 text-center" data-testid="analytics-signed-out">
          <h1 className="text-lg font-bold text-foreground">Analytics</h1>
          <p className="mt-2 text-sm text-muted-foreground">Sign in with your seller account to see how your listings are doing.</p>
          <Link to="/login" className="mt-4 inline-block text-sm font-semibold text-brand-vendor hover:underline">Sign in</Link>
        </div>
      </DashboardLayout>
    );
  }

  const visitorsNote = visitors.includesDailyTotals
    ? "beyond the last 90 days, each day's visitors are added up"
    : visitors.signedOutViews > 0
      ? "a lower bound — signed-out visitors are deduped per session only"
      : "distinct signed-in buyers";

  return (
    <DashboardLayout>
      <motion.div
        variants={reduced ? {} : page}
        initial={reduced ? false : entrance()}
        animate="show"
        className="mx-auto max-w-6xl space-y-4 pb-24 lg:space-y-5"
      >
        {/* ── Header and the one control that scopes the page ── */}
        <motion.header variants={section} className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
            <div className="min-w-0">
              <h1 className="text-[26px] font-bold leading-tight tracking-tight text-foreground lg:text-3xl">Analytics</h1>
              <p className="mt-1 max-w-xl text-sm text-muted-foreground">How buyers find, contact and order from you.</p>
            </div>
            <div
              role="group"
              aria-label="Time range"
              className="grid w-full grid-cols-4 gap-1 rounded-xl border border-brand-border/70 bg-muted/60 p-1 sm:w-auto"
            >
              {TIME_WINDOWS.map((f) => (
                <button
                  key={f}
                  aria-pressed={activeTime === f}
                  onClick={() => setActiveTime(f)}
                  className={cn(
                    "h-9 whitespace-nowrap rounded-lg px-3 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-vendor",
                    activeTime === f
                      ? "bg-card text-brand-vendor shadow-[0_1px_3px_rgb(16_24_40/0.12)]"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
        </motion.header>

        {/* ── This period: what the range filter narrows ── */}
        <motion.div variants={section}>
          <Panel title={<>Last {activeTime}</>} icon={TrendingUp} bodyClassName="pt-3">
            <StatGrid last className="grid-cols-2 lg:grid-cols-4">
              <Stat
                label="Total Order Value"
                value={<span className="text-brand-vendor">{formatInrCompact(tovWindow)}</span>}
                note={
                  <>
                    {tovDelta != null ? (
                      <Delta pct={tovDelta}>{tovDelta >= 0 ? "+" : ""}{tovDelta}% vs previous {activeTime}</Delta>
                    ) : (
                      `${formatInrCompact(orderValue?.total ?? 0)} won all time`
                    )}
                    {(orderValue?.unpriced ?? 0) > 0 && (
                      <span className="mt-1 block">
                        {orderValue?.unpriced} accepted quote{orderValue?.unpriced === 1 ? "" : "s"} had no quantity on the requirement and count as ₹0.
                      </span>
                    )}
                  </>
                }
              />
              <Stat
                label="Product views"
                value={eventsReady ? visitors.totalViews : "—"}
                note="every view, including repeats"
              />
              <Stat
                label="Unique visitors"
                value={eventsReady ? visitors.uniqueVisitors : "—"}
                note={visitorsNote}
              />
              <Stat
                label="Call Volume"
                value={calls.total}
                note={calls.trendPct != null ? (
                  <Delta pct={calls.trendPct}>{calls.trendPct >= 0 ? "+" : ""}{calls.trendPct}% vs the previous {activeTime}</Delta>
                ) : `${calls.today} today`}
              />
            </StatGrid>
          </Panel>
        </motion.div>

        {/* ── Running totals: the range filter can't narrow these ── */}
        <motion.div variants={section}>
          <Panel
            title="Lifetime"
            scope={<ScopePill lifetime />}
            description="These are backed by running totals that store no per-event date, so the range filter cannot narrow them yet."
            bodyClassName="pt-3"
          >
            <StatGrid last className="grid-cols-2 lg:grid-cols-5">
              <Stat label="Total Views" value={fmtNum(totalViews)} note={`${liveCount} live product${liveCount === 1 ? "" : "s"}`} />
              <Stat label="Inquiries" value={fmtNum(inquiries)} note="From interested buyers" />
              <Stat
                label="Conversion"
                value={convRateMeaningful ? `${convRate.toFixed(1)}%` : "—"}
                note={convRateMeaningful
                  ? "inquiries ÷ views"
                  : totalViews === 0
                    ? "no views recorded yet"
                    : `${fmtNum(inquiries)} inquiries vs ${fmtNum(totalViews)} views — counters not comparable`}
              />
              <Stat
                label="Active Products"
                value={liveCount}
                note={inactiveCount > 0 ? <span className="text-amber-700">{`${inactiveCount} not live`}</span> : "all live"}
              />
              <div className="col-span-2 lg:col-span-1">
                <Stat
                  label="Quote Acceptance"
                  title="Counted over every quote you have ever sent."
                  value={<span className="text-emerald-700">{acceptanceRate != null ? `${acceptanceRate.toFixed(0)}%` : "—"}</span>}
                  note={quotesSent > 0 ? `${quotesAccepted} accepted of ${quotesSent} sent` : "Send your first quote to start this"}
                />
              </div>
            </StatGrid>
          </Panel>
        </motion.div>

        {/* ── Performance Trends: one point per India day across the range ── */}
        <motion.div variants={section}>
          <EventPanel
            title="Performance Trends"
            icon={Activity}
            ready={eventsReady}
            hasData={hasSeriesData}
            range={activeTime}
            scope={<ScopePill window={activeTime} />}
          >
            <TrendChart series={series} />
          </EventPanel>
        </motion.div>

        <motion.div variants={section} className="grid gap-4 lg:grid-cols-2 lg:gap-5">
          {/* ── 1.7 + 2.2 Responsiveness: one query, headline + action list ── */}
          <Panel
            title="Buyer Responsiveness"
            icon={Clock}
            scope={<ScopePill lifetime reason="Measured across every buyer thread you have, not a date range." />}
          >
            <div className="space-y-4">
              {responsiveness && responsiveness.measured > 0 ? (
                <div>
                  <p className="text-sm text-muted-foreground">
                    <span className="mr-1.5 text-[34px] font-semibold leading-none tracking-tight tabular-nums text-foreground">
                      {responsiveness.within24hPct}%
                    </span>
                    of buyer messages get a first reply within 24 hours
                  </p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    Across {responsiveness.measured} thread{responsiveness.measured === 1 ? "" : "s"} ·{" "}
                    {responsiveness.avgHours != null ? (
                      <>
                        average first reply{" "}
                        <span className="font-medium text-foreground">{formatDelay(responsiveness.avgHours)}</span>
                        {responsiveness.medianHours != null && (
                          <> · median <span className="font-medium text-foreground">{formatDelay(responsiveness.medianHours)}</span></>
                        )}
                      </>
                    ) : (
                      <>no thread has been answered yet, so there is no average to show</>
                    )}
                  </p>
                </div>
              ) : (
                <Empty>
                  No first-reply times to measure yet — a buyer has to open a thread before a response time exists.
                </Empty>
              )}

              <div className="space-y-2">
                {(responsiveness?.awaitingReply ?? 0) > 0 ? (
                  <ActionRow icon={Clock} tone="attention" onClick={() => navigate("/chat")}>
                    {responsiveness?.awaitingReply} buyer{responsiveness?.awaitingReply === 1 ? " is" : "s are"} waiting on a reply
                  </ActionRow>
                ) : (
                  <p className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm font-medium text-emerald-800">
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden /> Every buyer thread has your reply
                  </p>
                )}
                <ActionRow icon={PhoneIncoming} onClick={() => navigate("/chat?tab=calls")}>
                  {calls.total} call{calls.total === 1 ? "" : "s"} from buyers in the last {activeTime}
                </ActionRow>
                {/* Missed calls is deliberately absent as a number. See MISSED_CALLS_UNAVAILABLE. */}
                <Note className="px-1">Missed calls: {MISSED_CALLS_UNAVAILABLE}</Note>
              </div>
            </div>
          </Panel>

          {/* ── 2.1 Lead → order funnel ── */}
          <Panel title="Lead to Order" icon={TrendingUp} scope={<ScopePill window={activeTime} />}>
            {funnel.leads === 0 && funnel.quotesSent === 0 ? (
              <Empty>No buyer requirements or quotes in the last {activeTime}. Try a wider range.</Empty>
            ) : (
              <div className="space-y-4">
                <ol className="space-y-3">
                  {[
                    { label: "Buyer requirements you could quote on", value: funnel.leads, note: funnel.directLeads > 0 ? `${funnel.directLeads} sent to you directly` : null, opacity: 1 },
                    { label: "Quotes sent", value: funnel.quotesSent, note: null, opacity: 0.75 },
                    { label: "Quotes accepted", value: funnel.quotesAccepted, note: null, opacity: 0.55 },
                  ].map((stage) => {
                    const pct = funnel.leads > 0 ? Math.min(100, Math.round((stage.value / funnel.leads) * 100)) : 0;
                    return (
                      <li key={stage.label}>
                        <div className="flex items-baseline justify-between gap-3">
                          <p className="min-w-0 text-sm text-foreground">{stage.label}</p>
                          <p className="shrink-0 text-sm font-semibold tabular-nums text-foreground">{stage.value}</p>
                        </div>
                        <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-muted">
                          <div className="h-full rounded-full bg-brand-vendor"
                            style={{ width: `${Math.max(pct, stage.value > 0 ? 4 : 0)}%`, opacity: stage.opacity }} />
                        </div>
                        {stage.note && <p className="mt-1 text-[11px] text-muted-foreground">{stage.note}</p>}
                      </li>
                    );
                  })}
                </ol>
                <div className="flex items-center justify-between gap-3 border-t border-brand-border/70 pt-3">
                  <span className="text-xs font-medium text-muted-foreground">Total Order Value won</span>
                  <span className="text-lg font-semibold tabular-nums text-brand-vendor">{formatInrCompact(tovWindow)}</span>
                </div>
              </div>
            )}
          </Panel>
        </motion.div>

        {/* ── Sections ── */}
        <motion.div variants={section}>
          <Tabs defaultValue="overview">
            {/* Three a row on a phone, so every section is in sight; one row from a tablet up. */}
            <TabsList className="grid h-auto w-full grid-cols-3 gap-1 rounded-xl border border-brand-border/70 bg-muted/60 p-1 sm:grid-cols-6">
              {[
                { value: "overview", label: "Overview", icon: Activity },
                { value: "views", label: "Views", icon: BarChart3 },
                { value: "search", label: "Search", icon: Search },
                { value: "calls", label: "Actions", icon: Phone },
                { value: "ads", label: "Ads", icon: Megaphone },
                { value: "products", label: "Products", icon: Package },
              ].map((t) => (
                <TabsTrigger
                  key={t.value}
                  value={t.value}
                  className="h-9 gap-1.5 rounded-lg px-2 text-[13px] text-muted-foreground data-[state=active]:bg-card data-[state=active]:text-brand-vendor data-[state=active]:shadow-[0_1px_3px_rgb(16_24_40/0.12)]"
                >
                  <t.icon className="h-3.5 w-3.5 shrink-0" aria-hidden />{t.label}
                </TabsTrigger>
              ))}
            </TabsList>

            {/* ── Overview: benchmarks, repeat buyers, geography, profile score ── */}
            <TabsContent value="overview" className="mt-4 data-[state=inactive]:hidden grid gap-4 lg:grid-cols-2 lg:gap-5">
              {/* 2.6 You vs category average — reuses the CompetitorAds hook */}
              <Panel title="You vs Category Average" scope={<ScopePill lifetime reason="Anonymised aggregate across every seller in your categories." />}>
                {benchmarks?.has_data ? (
                  <div className="space-y-4">
                    {[
                      { label: "Buyer reviews", yours: benchmarks.reviews.yours, peer: benchmarks.reviews.peer_avg },
                      { label: "Profile photos", yours: benchmarks.photos.yours, peer: benchmarks.photos.peer_avg },
                    ].map((row) => {
                      const ahead = row.yours >= row.peer;
                      const max = Math.max(row.yours, row.peer, 1);
                      return (
                        <div key={row.label}>
                          <div className="flex items-baseline justify-between gap-3">
                            <p className="text-sm text-foreground">{row.label}</p>
                            <p className={cn("shrink-0 text-xs font-semibold", ahead ? "text-emerald-700" : "text-amber-700")}>
                              {row.yours} vs {row.peer} category avg
                            </p>
                          </div>
                          <div className="mt-1.5 space-y-1">
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                              <div className="h-full rounded-full bg-brand-vendor" style={{ width: `${(row.yours / max) * 100}%` }} />
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                              <div className="h-full rounded-full bg-muted-foreground/35" style={{ width: `${(row.peer / max) * 100}%` }} />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                    <Note>
                      Across {benchmarks.peer_vendor_count} seller{benchmarks.peer_vendor_count === 1 ? "" : "s"} in your categories.
                      No individual competitor is identified.
                    </Note>
                    <Button variant="outline" size="sm" className="text-xs" onClick={() => navigate("/competitor-ads")}>
                      Full benchmarks
                    </Button>
                  </div>
                ) : (
                  <Empty>No category benchmarks yet — list a product in a category with other sellers to unlock this.</Empty>
                )}
              </Panel>

              {/* 2.4 Repeat buyers */}
              <Panel title="Repeat Buyers" scope={<ScopePill lifetime reason="Counted across every call, thread and direct request you have ever had." />}>
                {(repeat?.totalBuyers ?? 0) > 0 ? (
                  <p className="text-sm text-muted-foreground">
                    <span data-testid="repeat-buyers-count" className="mr-1.5 text-[34px] font-semibold leading-none tracking-tight tabular-nums text-foreground">{repeat?.repeatBuyers}</span>
                    of {repeat?.totalBuyers} buyer{repeat?.totalBuyers === 1 ? "" : "s"} came back more than once
                    {repeat?.repeatPct != null && ` · ${repeat.repeatPct}%`}
                  </p>
                ) : (
                  <Empty>No buyers have contacted you yet.</Empty>
                )}
              </Panel>

              {/* 3.8 Where your buyers are. Raw visits are kept 90 days (AR2-H2), so it covers at most the last 90. */}
              <BuyerGeographyCard
                vendorId={user?.id}
                days={Math.min(days, ENGAGEMENT_RAW_DAYS)}
                rangeLabel={days > ENGAGEMENT_RAW_DAYS ? "90 days" : activeTime}
              />

              {/* 2.7 Profile-score gap nudge — same weights as the dashboard ring */}
              {scoreGaps.length > 0 && (
                <Panel title="Close your profile score gap">
                  <div className="space-y-2">
                    <p className="text-xs text-muted-foreground">
                      You are at <span className="font-semibold text-foreground">{dash?.profileScore ?? 0}/100</span>. The
                      two biggest wins left:
                    </p>
                    {scoreGaps.map((gap) => (
                      <button
                        key={gap.key}
                        onClick={() => navigate(gap.href)}
                        className="flex w-full items-center justify-between gap-3 rounded-xl border border-brand-border/70 bg-background px-3 py-2.5 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-vendor"
                      >
                        <span className="min-w-0 text-sm text-foreground">{gap.label}</span>
                        <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-brand-vendor">
                          +{gap.points} <ChevronRight className="h-3.5 w-3.5" aria-hidden />
                        </span>
                      </button>
                    ))}
                  </div>
                </Panel>
              )}
            </TabsContent>

            {/* ── Views ── */}
            <TabsContent value="views" className="mt-4 data-[state=inactive]:hidden grid gap-4 lg:grid-cols-2 lg:gap-5">
              <div className="lg:col-span-2">
                <EventPanel
                  title={days <= 7 ? "Daily Views" : "Views Over Time"}
                  icon={BarChart3}
                  ready={eventsReady}
                  hasData={hasSeriesData}
                  range={activeTime}
                  scope={<ScopePill window={activeTime} />}
                >
                  <DailyBars series={series} />
                </EventPanel>
              </div>

              <Panel title="Views by Category" scope={<ScopePill lifetime />}>
                {categoryBreakdown.length >= 2 ? (
                  <BarList rows={categoryBreakdown.map((c) => ({
                    key: c.name, label: c.name, value: c.views,
                    display: <>{c.percent}% <span className="font-normal text-muted-foreground">· {c.views.toLocaleString("en-IN")}</span></>,
                  }))} />
                ) : (
                  <Empty>
                    {categoryBreakdown.length === 1
                      ? `All your views so far are on ${categoryBreakdown[0].name}. List products in a second category to see a split.`
                      : "No views on your products yet — this fills in as buyers browse your listings."}
                  </Empty>
                )}
              </Panel>

              {/* Traffic Sources: engagement_events.source, set by each surface that sends a buyer. Never a default
                  breakdown for an empty window. */}
              <EventPanel
                title="Traffic Sources"
                ready={eventsReady}
                hasData={sources.length > 0}
                range={activeTime}
                scope={<ScopePill window={activeTime} />}
              >
                <BarList rows={sources.map((s) => ({
                  key: s.source, label: s.label, value: s.count,
                  display: <>{s.percent}% <span className="font-normal text-muted-foreground">· {s.count}</span></>,
                }))} />
              </EventPanel>
            </TabsContent>

            {/* ── 3.5 Search-query performance ── */}
            <TabsContent value="search" className="mt-4 data-[state=inactive]:hidden">
              <EventPanel
                title="Search Terms That Found You"
                icon={Search}
                ready={eventsReady}
                hasData={searchTerms.length > 0}
                range={activeTime}
                scope={<ScopePill window={activeTime} />}
                description={
                  <>
                    Impressions are the searches where one of your listings appeared, counted once per search.
                    These are <span className="font-medium text-foreground">your own impressions only</span> — they say
                    how a term performs for you, not how it ranks across Cosora.
                  </>
                }
              >
                <table className="w-full table-fixed text-sm">
                  <thead>
                    <tr className="border-b border-brand-border/70 text-[11px] font-medium text-muted-foreground">
                      <th className="pb-2 pr-2 text-left font-medium">Search term</th>
                      <th className="w-[70px] pb-2 text-right font-medium sm:w-24">Impressions</th>
                      <th className="w-[52px] pb-2 pl-2 text-right font-medium sm:w-20">Clicks</th>
                      <th className="w-[62px] pb-2 pl-2 text-right font-medium sm:w-24">Click rate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {searchTerms.slice(0, 12).map((t) => (
                      <tr key={t.term} className="border-b border-brand-border/50 last:border-0">
                        <td className="truncate py-2.5 pr-2 font-medium text-foreground" title={t.term}>{t.term}</td>
                        <td className="py-2.5 text-right tabular-nums text-muted-foreground">{t.impressions}</td>
                        <td className="py-2.5 pl-2 text-right tabular-nums text-muted-foreground">{t.clicks}</td>
                        <td className="py-2.5 pl-2 text-right font-medium tabular-nums text-brand-vendor">{t.ctr != null ? `${t.ctr}%` : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </EventPanel>
            </TabsContent>

            {/* ── 2.3 Calls + 3.7 CTA performance ── */}
            <TabsContent value="calls" className="mt-4 data-[state=inactive]:hidden grid gap-4 lg:grid-cols-2 lg:gap-5">
              <Panel title="Call Volume" icon={Phone} scope={<ScopePill window={activeTime} />} className="lg:col-span-2">
                <div className="space-y-3">
                  <StatGrid className="grid-cols-3">
                    <Stat label="Inbound" value={calls.inbound} note="Buyers calling you" />
                    <Stat label="Outbound" value={calls.outbound} note="Calls you placed" />
                    <Stat label="Total" value={calls.total} note={`${calls.today} today`} />
                  </StatGrid>
                  {calls.trendPct != null ? (
                    <p className="text-xs">
                      <Delta pct={calls.trendPct}>
                        {calls.trendPct >= 0 ? "+" : ""}{calls.trendPct}% vs the previous {activeTime} ({calls.priorTotal} call{calls.priorTotal === 1 ? "" : "s"})
                      </Delta>
                    </p>
                  ) : (
                    <p className="text-xs text-muted-foreground">No calls in the previous {activeTime} to compare against.</p>
                  )}
                  {calls.outbound === 0 && calls.inbound > 0 && (
                    <Note>
                      Only buyer-initiated calls are logged today — a call you place from a quote is not recorded, so
                      Outbound stays at zero.
                    </Note>
                  )}
                </div>
              </Panel>

              <Panel title="What Buyers Call About" scope={<ScopePill window={activeTime} />}>
                {calls.byContext.length > 0 ? (
                  <BarList rows={calls.byContext.slice(0, 6).map((c) => ({
                    key: c.context, label: c.context, value: c.count,
                    display: `${c.count} call${c.count === 1 ? "" : "s"}`,
                  }))} />
                ) : (
                  <Empty>
                    No calls in the last {activeTime}. The product a buyer was viewing when they tapped Call Now shows up here.
                  </Empty>
                )}
              </Panel>

              {/* 3.7 — every buyer-facing button in one place, Call Now included. */}
              <EventPanel
                title="Button Performance"
                icon={MousePointerClick}
                ready={eventsReady}
                hasData={ctaRows.length > 0}
                range={activeTime}
                scope={<ScopePill window={activeTime} />}
              >
                <div className="space-y-3">
                  <BarList rows={ctaRows.map((row) => ({ key: row.name, label: row.label, value: row.count }))} />
                  <Note>
                    Call Now is counted from the <span className="font-medium text-foreground">calls</span> table, which
                    predates the other buttons here — so its history goes back further than theirs.
                  </Note>
                </div>
              </EventPanel>
            </TabsContent>

            {/* ── 2.8 Per-campaign economics + 3.6 ad-attributed traffic ── */}
            <TabsContent value="ads" className="mt-4 data-[state=inactive]:hidden grid gap-4 lg:grid-cols-2 lg:gap-5">
              {/* Profile views and product views bought by ads are two numbers and never summed: different outcomes
                  sold by different campaign goals. */}
              <EventPanel
                title="Ad-Attributed Traffic"
                icon={Megaphone}
                ready={eventsReady}
                hasData={adAttrib.profileViews > 0 || adAttrib.productViews > 0}
                range={activeTime}
                scope={<ScopePill window={activeTime} />}
              >
                <StatGrid last className="grid-cols-2">
                  <Stat
                    label={<span className="inline-flex items-center gap-1.5"><UserCircle className="h-3.5 w-3.5" aria-hidden />Profile visits</span>}
                    value={adAttrib.profileViews}
                    note="from Store Promotion / Brand Ad placements"
                  />
                  <Stat
                    label={<span className="inline-flex items-center gap-1.5"><MousePointerClick className="h-3.5 w-3.5" aria-hidden />Product visits</span>}
                    value={adAttrib.productViews}
                    note="from every other placement"
                  />
                </StatGrid>
              </EventPanel>

              <Panel
                title="Campaign Performance"
                className="lg:col-span-2"
                description={
                  <>
                    Cosora ads are flat-rate prepaid placements, so there is no cost-per-click or return-on-ad-spend to
                    report. Each row shows <span className="font-medium text-foreground">{REVENUE_PER_LEAD_LABEL}</span> —
                    what you booked for the campaign against the buyer requirements that arrived while it was live.
                  </>
                }
              >
                {campaigns.length === 0 ? (
                  <Empty>
                    No campaigns yet.{" "}
                    <button className="font-medium text-brand-vendor underline underline-offset-2" onClick={() => navigate("/advertisements")}>
                      Run your first ad
                    </button>
                    .
                  </Empty>
                ) : (
                  <div className="space-y-3">
                    {/* A stacked list, not a five-column table: it reads on a 360 px phone. */}
                    <ul className="divide-y divide-brand-border/60 rounded-xl border border-brand-border/70">
                      {campaigns.map((c) => (
                        <li key={c.adId} className="px-3 py-3">
                          <div className="flex items-baseline justify-between gap-3">
                            <p className="min-w-0 truncate text-sm font-medium text-foreground" title={c.title}>{c.title}</p>
                            <p className="shrink-0 text-[11px] capitalize text-muted-foreground">{c.status}</p>
                          </div>
                          <dl className="mt-2 grid grid-cols-4 gap-2 text-[11px]">
                            {[
                              { k: "Impr.", v: c.impressions.toLocaleString("en-IN") },
                              { k: "Clicks", v: c.clicks.toLocaleString("en-IN") },
                              { k: "Booked", v: formatInrCompact(c.revenueBooked) },
                              { k: "Per lead", v: c.revenuePerLead != null ? formatInrCompact(c.revenuePerLead) : "—", accent: true },
                            ].map((x) => (
                              <div key={x.k} className="min-w-0">
                                <dt className="text-muted-foreground">{x.k}</dt>
                                <dd className={cn("mt-0.5 truncate text-sm font-semibold tabular-nums", x.accent ? "text-brand-vendor" : "text-foreground")}>{x.v}</dd>
                              </div>
                            ))}
                          </dl>
                        </li>
                      ))}
                    </ul>
                    {(adPerf?.unattributed ?? 0) > 0 && (
                      <Note>{formatInrCompact(adPerf?.unattributed ?? 0)} booked could not be matched to a specific campaign.</Note>
                    )}
                    {campaigns.every((c) => c.revenueBooked === 0) && (
                      <Note>
                        No paid ad orders on record, so every campaign shows ₹0 booked. Campaigns published without a
                        payment (demo mode) genuinely booked nothing.
                      </Note>
                    )}
                  </div>
                )}
              </Panel>
            </TabsContent>

            {/* ── Products ── */}
            <TabsContent value="products" className="mt-4 data-[state=inactive]:hidden grid gap-4 lg:grid-cols-2 lg:gap-5">
              <Panel
                title="Top Performing Products"
                scope={
                  <div className="flex items-center gap-2">
                    <ScopePill lifetime />
                  </div>
                }
              >
                <div className="space-y-3">
                  <div role="group" aria-label="Sort by" className="inline-grid grid-cols-2 gap-1 rounded-lg bg-muted/70 p-0.5">
                    {(["views", "inquiries"] as const).map((k) => (
                      <button
                        key={k}
                        aria-pressed={sortBy === k}
                        onClick={() => setSortBy(k)}
                        className={cn(
                          "h-7 rounded-md px-3 text-xs font-medium transition-colors",
                          sortBy === k ? "bg-card text-brand-vendor shadow-sm" : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {k === "views" ? "Views" : "Inquiries"}
                      </button>
                    ))}
                  </div>
                  {sorted.length === 0 ? (
                    <Empty>Add products and they'll start collecting views and inquiries here. Running an ad boosts reach fast.</Empty>
                  ) : (
                    <table className="w-full table-fixed text-sm">
                      <thead>
                        <tr className="border-b border-brand-border/70 text-[11px] text-muted-foreground">
                          <th className="w-7 pb-2 text-left font-medium">#</th>
                          <th className="pb-2 text-left font-medium">Name</th>
                          <th className="w-14 pb-2 text-right font-medium">Views</th>
                          <th className="w-[72px] pb-2 pl-2 text-right font-medium">Inquiries</th>
                        </tr>
                      </thead>
                      <tbody>
                        {sorted.map((p) => (
                          <tr key={p.rank} className="border-b border-brand-border/50 last:border-0">
                            <td className="py-2.5 tabular-nums text-muted-foreground">{p.rank}</td>
                            <td className="py-2.5 pr-2 font-medium text-foreground" title={p.name}><span className="line-clamp-2 break-words leading-snug">{p.name}</span></td>
                            <td className="py-2.5 text-right tabular-nums text-muted-foreground">{p.views.toLocaleString("en-IN")}</td>
                            <td className="py-2.5 pl-2 text-right font-semibold tabular-nums text-brand-vendor">{p.inquiries}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </Panel>

              {/* 2.5 Review-driven product insight */}
              <Panel title="Rated by Buyers" scope={<ScopePill lifetime reason="Every review ever left on your live products." />}>
                {productRatings.length === 0 ? (
                  <Empty>None of your live products have buyer reviews yet.</Empty>
                ) : (
                  <div className="space-y-2">
                    {[
                      topRated ? { ...topRated, tag: "Best rated", tone: "text-emerald-700" } : null,
                      worstRated ? { ...worstRated, tag: "Needs attention", tone: "text-amber-700" } : null,
                    ]
                      .filter((p): p is NonNullable<typeof p> => p !== null)
                      .map((p) => (
                        <button
                          key={p.productId}
                          onClick={() => navigate(`/product/${p.productId}`)}
                          className="flex w-full items-center justify-between gap-3 rounded-xl border border-brand-border/70 bg-background px-3 py-2.5 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-vendor"
                        >
                          <div className="min-w-0">
                            <p className={cn("text-[11px] font-semibold", p.tone)}>{p.tag}</p>
                            <p className="truncate text-sm font-medium text-foreground">{p.name}</p>
                            <p className="text-xs text-muted-foreground">
                              {p.avg} ★ from {p.count} review{p.count === 1 ? "" : "s"}
                            </p>
                          </div>
                          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                        </button>
                      ))}
                  </div>
                )}
              </Panel>
            </TabsContent>
          </Tabs>
        </motion.div>

        <motion.div variants={section} className="grid gap-4 lg:grid-cols-5 lg:gap-5">
          {/* ── 1.1 Ratings scorecard (real) ── */}
          <Panel
            title="Ratings Snapshot"
            icon={Star}
            className="lg:col-span-3"
            scope={<ScopePill lifetime reason="Your all-time rating; the trend below is windowed." />}
          >
            <div className="flex items-baseline gap-3">
              <p className="text-[34px] font-semibold leading-none tracking-tight tabular-nums text-foreground">
                {reviewData && reviewData.count > 0 ? `${reviewData.avg} / 5` : "—"}
              </p>
              <p className="text-sm text-muted-foreground">
                {reviewData && reviewData.count > 0
                  ? `${reviewData.count} review${reviewData.count === 1 ? "" : "s"}`
                  : "No reviews yet"}
              </p>
            </div>

            {reviewData && reviewData.count > 0 ? (
              <>
                <StatGrid className="mt-4 grid-cols-1 sm:grid-cols-3">
                  <Stat
                    label="5-star share"
                    value={<span className="text-base">{fiveStar?.percent ?? 0}%</span>}
                    note={`(${fiveStar?.count ?? 0} of ${reviewData.count})`}
                  />
                  <Stat
                    label="Top rated live listing"
                    value={<span className="block truncate text-base">{topRated ? `${topRated.name} (${topRated.avg} ★)` : "No product reviews yet"}</span>}
                  />
                  <Stat
                    label={`Trend vs previous ${activeTime}`}
                    value={
                      ratingTrend != null ? (
                        <span className={cn("text-base", ratingTrend >= 0 ? "text-emerald-700" : "text-red-600")}>
                          {ratingTrend >= 0 ? "+" : ""}{ratingTrend.toFixed(1)} ★
                        </span>
                      ) : (
                        <span className="text-base text-muted-foreground">—</span>
                      )
                    }
                    note={
                      ratingTrend != null
                        ? `(${windowAvg?.toFixed(1)} vs ${priorAvg?.toFixed(1)})`
                        : windowReviews.length > 0
                          ? `${windowReviews.length} new review${windowReviews.length === 1 ? "" : "s"}, none in the period before`
                          : "No reviews in this range"
                    }
                  />
                </StatGrid>
                <Button variant="outline" className="mt-4" onClick={() => navigate("/reviews")}>
                  View Reviews
                </Button>
              </>
            ) : (
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                Buyers who work with you can rate your business from your profile. Reviews are also worth{" "}
                <span className="font-medium text-foreground">11 points</span> on your profile score.
              </p>
            )}
          </Panel>

          {/* The page's one suggestion: the listing doing best, and the way to show it to more buyers. */}
          <Panel title="Your top listing" icon={TrendingUp} className="lg:col-span-2">
            <p className="text-sm leading-relaxed text-foreground">
              {sorted.length > 0 ? (
                <>Your <span className="font-semibold">{sorted[0].name}</span> is your top listing with <span className="font-semibold text-brand-vendor">{sorted[0].views === 1 ? "1 view" : `${sorted[0].views.toLocaleString("en-IN")} views`}</span> and {sorted[0].inquiries === 1 ? "1 inquiry" : `${sorted[0].inquiries} inquiries`}. An ad shows it to more buyers.</>
              ) : (
                <>Add products and they'll start collecting views and inquiries here. Running an ad boosts reach fast.</>
              )}
            </p>
            <Button
              size="sm"
              className="mt-4 bg-brand-vendor text-white hover:bg-brand-vendor-deep"
              // A seller's own taps aren't recorded (2026-12-12): Button Performance is what buyers press.
              onClick={() => navigate("/advertisements")}
            >
              Promote Product
            </Button>
          </Panel>
        </motion.div>
      </motion.div>
    </DashboardLayout>
  );
};

export default Analytics;
