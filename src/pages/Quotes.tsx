import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { useAuth } from "@/contexts/AuthContext";
import { useMySubmittedQuotes } from "@/lib/queries/rfqs";
import type { MySubmittedQuote } from "@/lib/queries/rfqs";
import { QuoteDetailDialog } from "@/components/vendor/QuoteDetailDialog";
import { useOverlayState } from "@/hooks/useBackCloses";
import { priceText } from "@/lib/currency";
import { useCallBuyer } from "@/lib/queries/calls";
import {
  useVendorOrderValue, useVendorResponsiveness, formatInrCompact, formatDelay,
} from "@/lib/queries/vendorAnalytics";
import { toast } from "@/lib/toast";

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
import { cn } from "@/lib/utils";
import {
  Search, ChevronDown, ChevronRight, Clock, Package,
  TrendingUp, CheckCircle2, Star, FileText, MessageSquare, Phone, X,
} from "lucide-react";
import { cdnUrl } from "@/lib/imageCdn";

// ─────────────────────────────────────────────────────────────
// SUBMITTED QUOTES
// Rows come from useMySubmittedQuotes (real `quotes` + `rfqs` + buyer
// profiles); the page holds no local quote types or fixtures any more.
//
// Desktop layout note: `DashboardLayout` eats 256px of sidebar + 48px of
// lg:p-6, so a vendor page only has ~976px at a 1280px viewport. The
// metrics rail therefore splits off at `min-[1400px]` (≈1096px of content),
// not at `xl:` — see CLAUDE.md "Vendor pages: Tailwind's breakpoints lie".
// Mobile markup is unchanged; every desktop rule is additive.
// ─────────────────────────────────────────────────────────────

type Stats = { total: number; accepted: number; negotiating: number; pending: number };

/** Real performance figures for the metrics rail. Nulls render as an em dash. */
type Performance = {
  quotesThisMonth: number;
  /** 0-100, or null when the vendor has sent no quotes at all. */
  acceptanceRate: number | null;
  /** Mean first-reply delay in hours, or null when nothing is measurable yet. */
  avgResponseHours: number | null;
  totalOrderValue: number;
};

// Sentence case, in the words a seller uses (plain words, Mitra 2026-12-23).
const statusConfig = {
  in_negotiation: { label: "In negotiation", bg: "bg-blue-50",   text: "text-blue-600",   border: "border-blue-200",   icon: MessageSquare },
  accepted:       { label: "Quote accepted", bg: "bg-green-50",  text: "text-green-600",  border: "border-green-200",  icon: CheckCircle2  },
  awaiting:       { label: "Waiting for the buyer", bg: "bg-orange-50", text: "text-orange-600", border: "border-orange-200", icon: Clock        },
  not_selected:   { label: "Not chosen",     bg: "bg-red-50",    text: "text-red-500",    border: "border-red-200",    icon: X            },
};

const buyerResponseBg = {
  in_negotiation: "bg-blue-50 border-blue-100",
  accepted:       "bg-green-50 border-green-100",
  awaiting:       "bg-gray-50 border-gray-100",
  not_selected:   "bg-red-50 border-red-100",
};

// ── Stats + performance. Full-width rows on mobile / tablet, a sticky
//    metrics rail beside the working column from 1400px up. ──
//
// The performance card used to print four fixtures: "This Month: 8 quotes",
// "Acceptance Rate 25%", "Avg. Response Time 1.5 days" and "Total Order Value
// ₹24.5L". All four are counted now, and Total Order Value comes from
// useVendorOrderValue — the SAME hook the Analytics page reads, so the vendor's
// single most important retention figure cannot differ between the two screens.
// Quoting happens on Leads; this page is the quotes sent (option A, Mitra 2026-12-23). Somewhere to go is a link.
const toRequirements = "flex items-center justify-center gap-1.5 px-4 py-2 bg-brand-vendor text-white text-xs font-bold rounded-xl hover:bg-brand-vendor/90 transition-colors";

function MetricsRail({ stats, perf }: { stats: Stats; perf: Performance }) {
  return (
    <div className="space-y-4 lg:space-y-5">
      {/* Stats: 2x2 on mobile, a 4-across strip on tablet, back to 2x2 in the rail */}
      <motion.div variants={listContainer} className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4 min-[1400px]:grid-cols-2 min-[1400px]:gap-3">
        {[
          { label: "Quotes sent",     value: stats.total,       icon: FileText,      color: "text-orange-400" },
          { label: "Accepted",        value: stats.accepted,    icon: CheckCircle2,  color: "text-green-500"  },
          { label: "In negotiation",  value: stats.negotiating, icon: MessageSquare, color: "text-blue-500"   },
          { label: "Waiting",         value: stats.pending,     icon: Clock,         color: "text-orange-400" },
        ].map(s => (
          <motion.div key={s.label} variants={listItem}
            className="bg-white rounded-2xl border border-gray-100 shadow-sm p-3.5 lg:p-4 lg:transition-shadow lg:hover:shadow-md">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs text-gray-400 lg:text-[13px]">{s.label}</span>
              <s.icon className={cn("w-4 h-4 shrink-0", s.color)} />
            </div>
            <p className="text-2xl font-bold text-gray-900 lg:text-[28px] lg:leading-tight lg:tabular-nums">{s.value}</p>
          </motion.div>
        ))}
      </motion.div>

      {/* Performance card */}
      <div className="bg-orange-50 border border-orange-100 rounded-2xl p-4 lg:p-5">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-orange-500 shrink-0" />
            <span className="text-sm font-bold text-gray-900">How you're doing</span>
          </div>
          <span className="text-[10px] font-semibold bg-orange-100 text-orange-600 px-2.5 py-1 rounded-full whitespace-nowrap">
            This month: {perf.quotesThisMonth} quote{perf.quotesThisMonth === 1 ? "" : "s"}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-4 mb-3 lg:grid-cols-4 min-[1400px]:grid-cols-2">
          <div>
            <p className="text-xs text-gray-500">Quotes accepted</p>
            <p className="text-lg font-bold text-green-600 lg:tabular-nums">
              {perf.acceptanceRate != null ? `${Math.round(perf.acceptanceRate)}%` : "—"}
            </p>
          </div>
          <div>
            <p className="text-xs text-gray-500">Average reply time</p>
            <p className="text-lg font-bold text-gray-900">{formatDelay(perf.avgResponseHours)}</p>
          </div>
          {/* Total order value repeats inside the grid on the wide tablet row so
              the metrics read as one strip; the mobile placement stays below. */}
          <div className="hidden lg:block min-[1400px]:hidden">
            <p className="text-xs text-gray-500">Total order value</p>
            <p className="text-lg font-bold text-brand-vendor">{formatInrCompact(perf.totalOrderValue)}</p>
          </div>
          <div className="hidden lg:flex lg:items-end min-[1400px]:hidden">
            <Link to="/leads" className={cn(toRequirements, "w-full")}>
              See buyer requirements <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
        <div className="flex items-center justify-between gap-3 lg:hidden min-[1400px]:flex">
          <div>
            <p className="text-xs text-gray-500">Total order value</p>
            <p className="text-lg font-bold text-brand-vendor">{formatInrCompact(perf.totalOrderValue)}</p>
          </div>
          <Link to="/leads" className={cn(toRequirements, "whitespace-nowrap")}>
            See buyer requirements <ChevronRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}

// ── The submitted-quote list: search + sort controls and the cards. ──
function SubmittedQuotesList({ quotes }: { quotes: MySubmittedQuote[] }) {
  const navigate = useNavigate();
  const callBuyer = useCallBuyer();

  // Deep-link into the thread with this specific buyer. useChatThread
  // find-or-creates the canonical conversation for the pair, so this is the
  // same thread the buyer sees from their side. Guard against the rare row
  // whose RFQ we could not resolve, rather than routing to /chats/undefined.
  const openChat = (buyerId: string) => {
    if (!buyerId) {
      toast("Buyer unavailable", { description: "This quote has no buyer on file." });
      return;
    }
    navigate(`/chats/${buyerId}`);
  };

  // "View quote" opens the quote and its request, read-only (SH-082, Mitra: "View only").
  const [viewing, setViewing] = useState<MySubmittedQuote | null>(null);
  // /quotes?quote=<id> opens that quote (Seller Home's "View quote", review L-76), once; the address then drops it.
  const [params, setParams] = useSearchParams();
  const wanted = params.get("quote");
  useEffect(() => {
    if (!wanted) return;
    const q = quotes.find((x) => x.id === wanted);
    if (q) setViewing(q);
    // A quote no longer in the list (withdrawn or removed meanwhile) says so instead of opening nothing (code review).
    else toast("That quote isn't in your list any more");
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete("quote");
      return next;
    }, { replace: true });
  }, [wanted, quotes, setParams]);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("recent");
  const [sortOpen, setSortOpen] = useOverlayState();

  const filtered = quotes.filter(q =>
    !search || q.rfqTitle.toLowerCase().includes(search.toLowerCase()) || q.buyerName.toLowerCase().includes(search.toLowerCase())
  );

  const sorted = [...filtered].sort((a, b) => {
    if (sort === "price_high") return b.pricePerUnit - a.pricePerUnit;
    if (sort === "price_low")  return a.pricePerUnit - b.pricePerUnit;
    if (sort === "status") return a.status.localeCompare(b.status);
    return 0;
  });

  return (
    <div className="space-y-4">
      {/* Search + Sort */}
      <div className="flex gap-2">
        <div className="flex-1 min-w-0 flex items-center gap-2 bg-white border border-gray-200 rounded-xl px-3 py-2.5 lg:max-w-sm lg:focus-within:border-gray-300 lg:transition-colors">
          <Search className="w-4 h-4 text-gray-400 shrink-0" />
          <input type="text" placeholder="Search your quotes" value={search}
            onChange={e => setSearch(e.target.value)}
            className="flex-1 min-w-0 text-sm text-gray-700 bg-transparent focus:outline-none placeholder-gray-400" />
        </div>
        <div className="relative shrink-0 lg:ml-auto">
          <button onClick={() => setSortOpen(p => !p)}
            className="flex items-center gap-1.5 px-3 py-2.5 bg-white border border-gray-200 rounded-xl text-sm text-gray-700 hover:bg-gray-50 transition-colors whitespace-nowrap">
            {sort === "recent" ? "Newest first" : sort === "price_high" ? "Highest price" : sort === "price_low" ? "Lowest price" : "By status"}
            <ChevronDown className="w-3.5 h-3.5 text-gray-400" />
          </button>
          {sortOpen && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setSortOpen(false)} />
              <div className="absolute right-0 top-11 z-20 bg-white border border-gray-100 rounded-xl shadow-xl py-1 w-40">
                {[
                  { v: "recent",     l: "Newest first"  },
                  { v: "price_high", l: "Highest price" },
                  { v: "price_low",  l: "Lowest price"  },
                  { v: "status",     l: "By status"     },
                ].map(o => (
                  <button key={o.v} onClick={() => { setSort(o.v); setSortOpen(false); }}
                    className={cn("w-full text-left px-4 py-2.5 text-sm hover:bg-gray-50 flex items-center gap-2",
                      sort === o.v ? "text-brand-vendor font-semibold" : "text-gray-700")}>
                    {sort === o.v && <CheckCircle2 className="w-3.5 h-3.5" />}
                    {o.l}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Quote cards. Stacked image-over-content on mobile; from lg the card
          turns side-on so the width goes to content instead of whitespace. */}
      <motion.div variants={listContainer} className="space-y-3 lg:space-y-4">
        {sorted.map(q => {
          const cfg = statusConfig[q.status];
          const respBg = buyerResponseBg[q.status];
          return (
            <motion.div key={q.id}
              variants={listItem}
              className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden lg:flex lg:items-stretch lg:transition-shadow lg:hover:shadow-md">

              {/* Image (only if present — screenshot 6) */}
              {q.image && (
                <img src={cdnUrl(q.image)} alt={q.rfqTitle}
                  className="w-full h-36 object-cover lg:h-auto lg:w-56 lg:shrink-0 min-[1400px]:w-64" />
              )}

              <div className="p-4 lg:flex-1 lg:min-w-0 lg:p-5">
                {/* Status badge + rank */}
                <div className="flex items-center gap-2 mb-2 flex-wrap">
                  <span className={cn(
                    "inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full border",
                    cfg.bg, cfg.text, cfg.border
                  )}>
                    <cfg.icon className="w-3.5 h-3.5" />
                    {cfg.label}
                  </span>
                  {q.rankBadge && (
                    <span className="text-[10px] font-semibold bg-orange-50 text-orange-500 border border-orange-200 px-2 py-0.5 rounded-full flex items-center gap-1">
                      <TrendingUp className="w-2.5 h-2.5" /> {q.rankBadge}
                    </span>
                  )}
                </div>

                {/* Code + date (screenshot 6 style) */}
                {q.image && (
                  <p className="text-[10px] text-gray-400 mb-1 lg:text-xs">{q.quoteCode} · Sent {q.submittedDate}</p>
                )}

                {/* Title + price */}
                <div className="flex items-start justify-between gap-2 mb-1 lg:gap-6">
                  <div className="flex-1 min-w-0">
                    <p data-no-translate className="text-sm font-bold text-gray-900 leading-snug lg:text-base">{q.rfqTitle}</p>
                    <p className="text-xs text-gray-400 lg:text-[13px]">{q.buyerName}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-lg font-bold text-brand-vendor lg:text-xl lg:tabular-nums">{priceText("₹", q.pricePerUnit)}</p>
                    <p className="text-[10px] text-gray-400 lg:text-xs">per unit</p>
                  </div>
                </div>

                {/* Requirement number / price / minimum order / delivery time — stacked on mobile, one wrapping meta row
                    once the card goes side-on. Plain words (2026-12-23): no "RFQ", "MOQ" or "Lead time". */}
                {q.image && (
                  <div className="lg:flex lg:flex-wrap lg:items-center lg:gap-x-5 lg:gap-y-1 lg:mb-2">
                    <p className="text-xs text-gray-600 mb-1 lg:mb-0">Requirement no. {q.rfqCode.replace(/^RFQ-/, "")}</p>
                    <p className="text-xs text-gray-700 mb-1 lg:mb-0">Price: {priceText("₹", q.pricePerUnit)} per unit</p>
                    <p className="text-xs text-gray-700 mb-1 lg:mb-0">Minimum order: {q.moq}</p>
                    <p className="text-xs text-gray-700 mb-2 lg:mb-0">Delivery time: {q.leadTime}</p>
                  </div>
                )}

                {/* Pcs + submitted date */}
                {!q.image && (
                  <div className="flex items-center gap-3 text-xs text-gray-400 mb-2">
                    <span className="flex items-center gap-1"><Package className="w-3 h-3" /> {q.pcs}</span>
                    <span className="flex items-center gap-1"><Clock className="w-3 h-3" /> Sent {q.submittedDate}</span>
                  </div>
                )}

                {/* Competing-quote count. Shown on every card: it used to be
                    gated on !q.image, which hid a real number on any RFQ that
                    happened to have a photo. */}
                <p className="text-xs text-gray-400 mb-3 flex items-center gap-1">
                  <Star className="w-3 h-3" /> {q.totalQuotes === 1 ? "1 quote on this requirement" : `${q.totalQuotes} quotes on this requirement`}
                </p>

                {/* Buyer Response box */}
                {q.buyerResponse && (
                  <div className={cn("rounded-xl border p-3 mb-3", respBg)}>
                    <p className="text-xs font-bold text-gray-700 mb-1">The buyer's answer:</p>
                    <p className="text-xs text-gray-600 leading-relaxed">{q.buyerResponse}</p>
                    {q.buyerResponseDate && (
                      <p className="text-[10px] text-gray-400 mt-1.5">{q.buyerResponseDate}</p>
                    )}
                  </div>
                )}

                {/* Last updated (screenshot 6) */}
                {q.image && (
                  <p className="text-[10px] text-gray-400 mb-3 lg:text-xs">Last updated: {q.lastUpdated}</p>
                )}

                {/* Action button(s). Full-bleed on mobile; sized to their label
                    on desktop so a 900px card isn't one giant button. */}
                {q.status === "in_negotiation" && (
                  <motion.button whileTap={TAP} transition={TAP_T} onClick={() => openChat(q.buyerId)}
                    className="w-full py-3 bg-brand-vendor text-white text-sm font-bold rounded-xl hover:bg-brand-vendor/90 transition-colors flex items-center justify-center gap-2 lg:w-auto lg:px-6 lg:py-2.5">
                    <MessageSquare className="w-4 h-4" /> Continue the chat
                  </motion.button>
                )}
                {q.status === "accepted" && !q.image && (
                  <motion.button whileTap={TAP} transition={TAP_T} onClick={() => openChat(q.buyerId)}
                    className="w-full py-3 bg-green-600 text-white text-sm font-bold rounded-xl hover:bg-green-700 transition-colors flex items-center justify-center gap-2 lg:w-auto lg:px-6 lg:py-2.5">
                    <CheckCircle2 className="w-4 h-4" /> Open the chat
                  </motion.button>
                )}
                {q.status === "accepted" && q.image && (
                  <div className="grid grid-cols-2 gap-2 lg:flex lg:gap-2">
                    <motion.button whileTap={TAP} transition={TAP_T} onClick={() => setViewing(q)}
                      className="py-2.5 border border-gray-200 text-gray-700 text-sm font-semibold rounded-xl hover:bg-gray-50 transition-colors flex items-center justify-center gap-1.5 lg:px-5">
                      <FileText className="w-3.5 h-3.5" /> View quote
                    </motion.button>
                    <motion.button whileTap={TAP} transition={TAP_T} onClick={() => callBuyer(q.buyerId)}
                      className="py-2.5 bg-green-600 text-white text-sm font-bold rounded-xl hover:bg-green-700 transition-colors flex items-center justify-center gap-1.5 lg:px-5">
                      <Phone className="w-3.5 h-3.5" /> Call the buyer
                    </motion.button>
                  </div>
                )}
                {q.status === "not_selected" && (
                  <Link to="/leads"
                    className="w-full py-2.5 border border-gray-200 text-gray-700 text-sm font-semibold rounded-xl hover:bg-gray-50 transition-colors flex items-center justify-center gap-1.5 lg:inline-flex lg:w-auto lg:px-5">
                    See buyer requirements <ChevronRight className="w-4 h-4" />
                  </Link>
                )}
                {q.status === "awaiting" && (
                  <motion.button whileTap={TAP} transition={TAP_T} onClick={() => setViewing(q)}
                    className="w-full py-2.5 border border-gray-200 text-gray-700 text-sm font-semibold rounded-xl hover:bg-gray-50 transition-colors flex items-center justify-center gap-1.5 lg:w-auto lg:px-5">
                    View quote <ChevronRight className="w-4 h-4" />
                  </motion.button>
                )}
                {/* Every other card can open its quote too (SH-082). */}
                {(q.status === "in_negotiation" || q.status === "not_selected" || (q.status === "accepted" && !q.image)) && (
                  <button type="button" onClick={() => setViewing(q)}
                    className="mt-1 flex min-h-[44px] items-center text-xs font-semibold text-gray-600 underline-offset-2 hover:underline lg:mt-2 lg:block lg:min-h-0 lg:text-sm">
                    View quote
                  </button>
                )}
              </div>
            </motion.div>
          );
        })}
        {sorted.length === 0 && (
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-8 text-center lg:py-14">
            <FileText className="w-9 h-9 text-gray-300 mx-auto mb-3 lg:w-11 lg:h-11" />
            <p className="text-sm font-semibold text-gray-900 lg:text-base">{quotes.length ? "No quotes match your search" : "No quotes sent yet"}</p>
            <p className="text-xs text-gray-400 mt-1 lg:text-sm lg:max-w-sm lg:mx-auto">Buyers' requirements are on Leads. Every quote you send shows here, with the buyer's answer.</p>
            <Link to="/leads"
              className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-brand-vendor px-4 py-2 text-xs font-bold text-white hover:bg-brand-vendor/90 transition-colors lg:text-sm lg:px-5 lg:py-2.5">
              See buyer requirements <ChevronRight className="w-4 h-4" />
            </Link>
          </div>
        )}
      </motion.div>
      <QuoteDetailDialog quote={viewing} onClose={() => setViewing(null)} />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// MAIN PAGE
// ─────────────────────────────────────────────────────────────

// Loading, error and empty are distinct (SH-079): a failed read used to say there were no requirements or quotes.
function ListState({ kind, title, onRetry, retrying }: { kind: "loading" | "error"; title?: string; onRetry?: () => void; retrying?: boolean }) {
  if (kind === "loading") {
    return (
      <div className="space-y-3" aria-busy="true">
        {[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-gray-100" />)}
      </div>
    );
  }
  return (
    <div role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center">
      <p className="text-sm font-bold text-amber-900">{title}</p>
      <p className="mx-auto mt-1 max-w-sm text-xs text-amber-800">Nothing has changed. Check your connection and try again.</p>
      {onRetry && (
        <button onClick={onRetry} disabled={retrying} className="mt-3 rounded-full bg-white px-4 py-1.5 text-xs font-bold text-amber-900 ring-1 ring-amber-300 disabled:opacity-60">
          {retrying ? "Trying again…" : "Try again"}
        </button>
      )}
    </div>
  );
}

const Quotes = () => {
  const reduced = useReducedMotion();
  const { user, loading: authLoading } = useAuth();
  const quotesQ = useMySubmittedQuotes(user?.id);
  const myQuotes = quotesQ.data ?? [];
  // Signed out, loading and a failed read each say so (SH-079); the stats used to show zeros in all three.
  const quotesState: "signedOut" | "loading" | "error" | "ready" =
    !authLoading && !user ? "signedOut" : authLoading || quotesQ.isPending ? "loading" : quotesQ.error ? "error" : "ready";

  const { data: orderValue } = useVendorOrderValue(user?.id);
  const { data: responsiveness } = useVendorResponsiveness(user?.id);

  const stats: Stats = {
    total: myQuotes.length,
    accepted: myQuotes.filter(q => q.status === "accepted").length,
    negotiating: myQuotes.filter(q => q.status === "in_negotiation").length,
    pending: myQuotes.filter(q => q.status === "awaiting").length,
  };

  // "This month" is the calendar month the vendor is looking at, not a rolling
  // 30 days — the badge says "This Month".
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);

  const perf: Performance = {
    quotesThisMonth: myQuotes.filter(q => new Date(q.submittedDateIso).getTime() >= monthStart.getTime()).length,
    acceptanceRate: stats.total > 0 ? (stats.accepted / stats.total) * 100 : null,
    avgResponseHours: responsiveness?.avgHours ?? null,
    totalOrderValue: orderValue?.total ?? 0,
  };

  return (
    <DashboardLayout registrationBanner>
      <div className="min-h-screen bg-gray-50 -m-4 lg:-m-6">
        <motion.div variants={reduced ? {} : page} initial="hidden" animate="show"
          className="max-w-2xl mx-auto px-4 py-4 space-y-4 pb-12 lg:max-w-[1400px] lg:px-6 lg:py-6 lg:space-y-6 lg:pb-16">

          {/* ── Header ── */}
          <motion.div variants={section} className="lg:flex lg:items-end lg:justify-between lg:gap-6 lg:border-b lg:border-gray-200/80 lg:pb-5">
            <div>
              {/* Option A (Mitra, 2026-12-23): Leads lists buyers' requirements to quote on; this page is the quotes sent.
                  It also showed the requirements, so a seller had two pages of the same list and couldn't tell which to use. */}
              <h1 className="text-xl font-bold text-gray-900 lg:text-[28px] lg:leading-tight lg:tracking-tight">My quotes</h1>
              <p className="text-xs text-gray-400 lg:text-sm lg:mt-1">Every quote you've sent, and what each buyer answered. To send a new one, open <Link to="/leads" className="font-semibold text-brand-vendor hover:underline">Leads</Link>.</p>
            </div>
            <div className="hidden lg:flex lg:items-center lg:gap-2 lg:shrink-0">
              <span className="text-sm text-gray-500">
                <span className="font-bold text-gray-900 tabular-nums">{stats.total}</span> quotes sent
              </span>
              <span className="h-4 w-px bg-gray-200" />
              <span className="text-sm text-gray-500">
                <span className="font-bold text-blue-600 tabular-nums">{stats.negotiating}</span> in negotiation
              </span>
            </div>
          </motion.div>

          {/* ── Working column + metrics rail. DOM order is the mobile order;
                 from 1400px the rail moves to column 2 and pins. ── */}
          <div className="flex flex-col gap-4 lg:gap-6 min-[1400px]:grid min-[1400px]:grid-cols-[minmax(0,1fr)_360px] min-[1400px]:items-start">

            {/* Stats + performance — inline on mobile, sticky rail on wide desktop */}
            <motion.div variants={section}
              className="min-w-0 min-[1400px]:col-start-2 min-[1400px]:row-start-1 min-[1400px]:self-start min-[1400px]:sticky min-[1400px]:top-24">
              {quotesState === "ready" ? (
                <MetricsRail stats={stats} perf={perf} />
              ) : quotesState === "signedOut" ? (
                <div className="rounded-2xl border border-gray-100 bg-white p-6 text-center shadow-sm">
                  <p className="text-sm font-semibold text-gray-900">Sign in to see your quotes</p>
                  <Link to="/login" className="mt-3 inline-block text-sm font-semibold text-brand-vendor hover:underline">Sign in</Link>
                </div>
              ) : null}
            </motion.div>

            {/* Search, sort, and the submitted-quote cards */}
            <motion.div variants={section} className="min-w-0 min-[1400px]:col-start-1 min-[1400px]:row-start-1">
              {quotesState === "ready" && <SubmittedQuotesList quotes={myQuotes} />}
              {quotesState === "loading" && <ListState kind="loading" />}
              {quotesState === "error" && <ListState kind="error" title="Your quotes couldn't be loaded" onRetry={() => void quotesQ.refetch()} retrying={quotesQ.isFetching} />}
            </motion.div>
          </div>
        </motion.div>
      </div>
    </DashboardLayout>
  );
};

export default Quotes;
