import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { motion, useReducedMotion } from "framer-motion";
import { formatDistanceToNow } from "date-fns";
import {
  Bell,
  FileText,
  ClipboardCheck,
  UserPlus,
  MessageCircle,
  Megaphone,
  Star,
  IndianRupee,
  ShieldCheck,
  CheckCheck,
  Check,
  X,
  ArrowRight,
  MapPin,
  Boxes,
  Wallet,
  Clock,
  Sparkles,
} from "lucide-react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { cn } from "@/lib/utils";
import { errorMessage } from "@/lib/errorMessage";
import {
  devOnlySampleNotifications,
  toVendorNotification,
  type VendorNotification,
  type NotifType,
  type NotifTone,
  type NotifGroup,
} from "@/lib/notificationsStore";
import {
  NOTIFICATION_PAGE,
  useNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  dismissNotification,
} from "@/lib/queries/notifications";

const E = [0.23, 1, 0.32, 1] as [number, number, number, number];
const TAP = { scale: 0.97 };
const TAP_T = { duration: 0.13, ease: E };
const page = { hidden: {}, show: { transition: { staggerChildren: 0.07, delayChildren: 0.04 } } };
const section = { hidden: { opacity: 0, y: 18 }, show: { opacity: 1, y: 0, transition: { ease: E, duration: 0.38 } } };

// Icon is chosen by type (what happened); colour by tone (how much it matters).
const TYPE_ICON: Record<NotifType, typeof Bell> = {
  requirement: FileText,
  quote: ClipboardCheck,
  lead: UserPlus,
  message: MessageCircle,
  ad: Megaphone,
  review: Star,
  payment: IndianRupee,
  system: ShieldCheck,
};

// Restrained, meaning-first palette. Brand blue leads; the rest fire only when
// they carry real state (money won, needs attention), so the eye lands right.
const TONE_STYLE: Record<NotifTone, { fg: string; bg: string }> = {
  brand: { fg: "text-brand-vendor", bg: "bg-brand-vendor/10" },
  positive: { fg: "text-emerald-600", bg: "bg-emerald-500/10" },
  warning: { fg: "text-amber-600", bg: "bg-amber-500/10" },
  neutral: { fg: "text-slate-500", bg: "bg-slate-500/10" },
};

type TabKey = "all" | NotifGroup;
const TABS: { key: TabKey; label: string }[] = [
  { key: "all", label: "All" },
  { key: "requirements", label: "Requirements" },
  { key: "quotes", label: "Quotes & Leads" },
  { key: "payments", label: "Payments" },
  { key: "updates", label: "Updates" },
];

// Today / Earlier this week / Earlier buckets.
function bucketOf(iso: string): "Today" | "Earlier this week" | "Earlier" {
  const t = new Date(iso).getTime();
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (t >= startOfToday) return "Today";
  if (t >= startOfToday - 6 * 24 * 60 * 60 * 1000) return "Earlier this week";
  return "Earlier";
}
const BUCKET_ORDER = ["Today", "Earlier this week", "Earlier"] as const;

function RequirementChips({ meta }: { meta: NonNullable<VendorNotification["requirement"]> }) {
  const chips = [
    { icon: Boxes, text: meta.category },
    { icon: MapPin, text: meta.location },
    { icon: Boxes, text: meta.quantity },
    { icon: Wallet, text: meta.budget },
  ];
  return (
    <div className="mt-3 flex flex-wrap items-center gap-1.5">
      {chips.map((c, i) => (
        <span
          key={i}
          className="inline-flex items-center gap-1 rounded-full bg-gray-50 px-2.5 py-1 text-[11px] font-semibold text-gray-600 ring-1 ring-inset ring-gray-200/80"
        >
          <c.icon className="h-3 w-3 text-gray-400" strokeWidth={2} />
          {c.text}
        </span>
      ))}
      <span className="inline-flex items-center gap-1 rounded-full bg-brand-vendor/10 px-2.5 py-1 text-[11px] font-bold text-brand-vendor">
        <Clock className="h-3 w-3" strokeWidth={2} />
        {meta.deadline}
      </span>
    </div>
  );
}

/**
 * A notice title, with the part a buyer wrote kept as written (SH-039): "New requirement: <their title>" and
 * "Follow-up due: <their title>" translate the words Cosora wrote, never the buyer's.
 */
const USER_TEXT_PREFIXES = ["New requirement: ", "Follow-up due: "];
function NoticeTitle({ title }: { title: string }) {
  const prefix = USER_TEXT_PREFIXES.find((p) => title.startsWith(p));
  if (!prefix) return <>{title}</>;
  return <>{prefix.trimEnd()} <span data-no-translate>{title.slice(prefix.length)}</span></>;
}

// Each card's entrance is CSS, not a framer-motion element (performance audit 2026-11-29, Notifications profile): 47
// animated cards were 47 motion elements plus their projection work on a slow phone. Same fade and 10 px rise, 260 ms,
// the same easing and 50 ms between cards; none with reduced motion (motion-safe).
const CARD_IN =
  "motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2.5 motion-safe:fill-mode-both " +
  "motion-safe:[animation-duration:260ms] motion-safe:[animation-timing-function:cubic-bezier(0.23,1,0.32,1)]";

function NotificationCard({
  n,
  index,
  onRead,
  onDismiss,
}: {
  n: VendorNotification;
  /** Position in its group: the entrance waits 50 ms per card before it. */
  index: number;
  onRead: (id: string) => void;
  onDismiss: (id: string) => void;
}) {
  const navigate = useNavigate();
  const Icon = TYPE_ICON[n.type];
  const tone = TONE_STYLE[n.tone];
  const primary = n.type === "requirement";

  // A notice with nowhere to go (n.href null) only marks itself read: it used to push /notifications onto itself.
  const open = () => {
    if (!n.read) onRead(n.id);
    if (n.href) navigate(n.href);
  };

  return (
    <div
      style={{ animationDelay: `${index * 50}ms` }}
      className={cn(
        CARD_IN,
        "group relative rounded-2xl border transition-all duration-200",
        "hover:border-gray-300 hover:shadow-[0_4px_16px_-6px_rgba(16,24,40,0.12)]",
        n.read ? "border-gray-200 bg-white" : "border-brand-vendor/25 bg-brand-vendor/[0.035]",
      )}
    >
      {/* Full-card click target (stretched-link pattern). */}
      <button
        onClick={open}
        aria-label={n.href ? `Open notification: ${n.title}` : `Mark as read: ${n.title}`}
        className="absolute inset-0 z-0 rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-vendor/45 focus-visible:ring-offset-1"
      />

      {/* Hover controls (above the stretched target). */}
      {/* A touch screen has no hover: the controls stay visible there, or a phone could never dismiss a notice (2026-12-12). */}
      <div className="pointer-events-none absolute right-2.5 top-2.5 z-20 flex items-center gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:bottom-1.5 [@media(hover:none)]:right-1.5 [@media(hover:none)]:top-auto [@media(hover:none)]:opacity-100">
        {!n.read && (
          <button
            onClick={() => onRead(n.id)}
            aria-label="Mark as read"
            title="Mark as read"
            className="pointer-events-auto rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-gray-100 hover:text-brand-vendor [@media(pointer:coarse)]:p-3"
          >
            <Check className="h-4 w-4" strokeWidth={2.2} />
          </button>
        )}
        <button
          onClick={() => onDismiss(n.id)}
          aria-label="Dismiss notification"
          title="Dismiss"
          className="pointer-events-auto rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 [@media(pointer:coarse)]:p-3"
        >
          <X className="h-4 w-4" strokeWidth={2.2} />
        </button>
      </div>

      <div className="pointer-events-none relative z-10 flex gap-3.5 p-4 [@media(hover:none)]:pb-14">
        {/* Unread marker + icon tile */}
        <div className="relative shrink-0">
          {!n.read && (
            <span className="absolute -left-2 top-1/2 h-2 w-2 -translate-y-1/2 rounded-full bg-brand-vendor" />
          )}
          <div className={cn("flex h-10 w-10 items-center justify-center rounded-xl", tone.bg)}>
            <Icon className={cn("h-[18px] w-[18px]", tone.fg)} strokeWidth={2} />
          </div>
        </div>

        <div className="min-w-0 flex-1">
          {/* On a phone the time goes under the title: "less than a minute ago" beside it left the title a narrow column. */}
          <div className="flex flex-col gap-0.5 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
            <h3
              className={cn(
                "min-w-0 text-sm leading-snug sm:pr-10",
                n.read ? "font-semibold text-gray-800" : "font-bold text-gray-900",
              )}
            >
              <NoticeTitle title={n.title} />
            </h3>
            <time className="shrink-0 text-xs font-medium text-gray-400 sm:mt-0.5">
              {formatDistanceToNow(new Date(n.createdAt), { addSuffix: true })}
            </time>
          </div>

          <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-gray-600">{n.body}</p>

          {n.requirement && <RequirementChips meta={n.requirement} />}

          {n.href && (
          <div className="mt-3.5">
            <button
              type="button"
              onClick={open}
              className={cn(
                "pointer-events-auto inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold transition-all active:translate-y-px motion-safe:active:scale-[0.97]",
                primary
                  ? "bg-brand-vendor text-white shadow-sm hover:bg-brand-vendor/90"
                  : "border border-gray-200 bg-white text-gray-700 hover:border-gray-300 hover:bg-gray-50",
              )}
            >
              {n.actionLabel}
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={2.4} />
            </button>
          </div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * The seller side's notifications (moved from src/pages/Notifications.tsx as it was, 2026-12-02): seller and account
 * notices only. The buyer side has its own view (BuyerNotificationsView).
 */
const SellerNotificationsView = () => {
  const reduced = useReducedMotion();
  const Layout = DashboardLayout;
  const qc = useQueryClient();
  // Signed out, the page says so instead of loading forever (SH-038).
  const { user, loading: authLoading } = useAuth();
  const signedOut = !authLoading && !user;
  // A page at a time; "Show older" reaches every notice, so "Read all" never clears one the reader couldn't see (SH-037).
  const [limit, setLimit] = useState(NOTIFICATION_PAGE);
  const { data: rows, isPending, error, isFetching } = useNotifications({ side: "seller", limit });
  const more = (rows?.length ?? 0) >= limit;
  const [tab, setTab] = useState<TabKey>("all");

  // Real rows first, then the dev-only samples beneath them. In a production
  // build devOnlySampleNotifications() returns [] and is tree-shaken, so what
  // renders is exactly what the database holds — see notificationsStore.ts.
  const all = useMemo(
    () => [...(rows ?? []).map(toVendorNotification), ...devOnlySampleNotifications()],
    [rows],
  );
  const unread = useMemo(() => all.filter((n) => !n.read).length, [all]);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["notifications"] });
    void qc.invalidateQueries({ queryKey: ["notification_unread"] });
  };

  // Writes go to the database and the list re-reads. A sample row (dev only)
  // has no database row, so its write matches nothing and returns false — the
  // refresh is harmless and the card simply stays as it was.
  const onRead = (id: string) => void markNotificationRead(id).then(refresh);
  const onDismiss = (id: string) => void dismissNotification(id).then(refresh);
  const onReadAll = () => void markAllNotificationsRead("seller").then(refresh);

  // Unread counts per tab (drive the little count pills).
  const counts = useMemo(() => {
    const c: Record<TabKey, number> = { all: 0, requirements: 0, quotes: 0, messages: 0, following: 0, payments: 0, updates: 0 };
    for (const n of all) {
      if (n.read) continue;
      c.all += 1;
      c[n.group] += 1;
    }
    return c;
  }, [all]);

  // Every notice per tab, read or not: a tab with nothing in it is hidden (SH-035). Nothing writes quote notices yet,
  // so "Quotes & Leads" stays hidden until something does; the tab being looked at always stays.
  const totals = useMemo(() => {
    const c: Record<TabKey, number> = { all: all.length, requirements: 0, quotes: 0, messages: 0, following: 0, payments: 0, updates: 0 };
    for (const n of all) c[n.group] += 1;
    return c;
  }, [all]);
  const visibleTabs = TABS.filter((t) => t.key === "all" || t.key === tab || totals[t.key] > 0);

  const filtered = useMemo(
    () =>
      (tab === "all" ? all : all.filter((n) => n.group === tab))
        .slice()
        .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt)),
    [all, tab],
  );

  // Group the filtered list into Today / Earlier this week / Earlier.
  const grouped = useMemo(() => {
    const map = new Map<string, VendorNotification[]>();
    for (const n of filtered) {
      const b = bucketOf(n.createdAt);
      if (!map.has(b)) map.set(b, []);
      map.get(b)!.push(n);
    }
    return BUCKET_ORDER.filter((b) => map.has(b)).map((b) => ({ bucket: b, items: map.get(b)! }));
  }, [filtered]);

  return (
    <Layout>
      <motion.div
        variants={reduced ? {} : page}
        initial="hidden"
        animate="show"
        className="mx-auto max-w-3xl pb-10"
      >
        {/* Header */}
        <motion.div variants={section} className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="flex items-center gap-2.5 text-xl font-semibold text-foreground lg:text-2xl">
              Notifications
              {unread > 0 && (
                <span className="inline-flex h-6 min-w-[24px] items-center justify-center rounded-full bg-brand-vendor px-1.5 text-xs font-bold text-white">
                  {unread}
                </span>
              )}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Updates on your listings, requirements, payments and account.
            </p>
          </div>
          <motion.button
            whileTap={reduced || unread === 0 ? undefined : TAP}
            transition={TAP_T}
            onClick={onReadAll}
            disabled={unread === 0}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-gray-200 px-3.5 py-2 text-xs font-bold text-gray-700 transition-colors hover:border-gray-300 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
          >
            <CheckCheck className="h-4 w-4" strokeWidth={2} />
            <span className="hidden sm:inline">Mark all read</span>
            <span className="sm:hidden">Read all</span>
          </motion.button>
        </motion.div>

        {/* Requirements spotlight — the headline event, only when there are unread ones */}
        {counts.requirements > 0 && (
          <motion.button
            variants={section}
            onClick={() => setTab("requirements")}
            whileTap={reduced ? undefined : { scale: 0.995 }}
            className="group mt-4 flex w-full items-center gap-3.5 rounded-2xl border border-brand-vendor/25 bg-gradient-to-r from-brand-vendor/[0.08] to-brand-vendor/[0.02] p-4 text-left transition-colors hover:border-brand-vendor/40"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-vendor text-white">
              <Sparkles className="h-5 w-5" strokeWidth={2} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-gray-900">
                {counts.requirements} new {counts.requirements === 1 ? "requirement notice" : "requirement notices"}
              </p>
              <p className="mt-0.5 text-xs text-gray-500">Open them to see the requirements on Leads.</p>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-brand-vendor">
              Review
              <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" strokeWidth={2.4} />
            </span>
          </motion.button>
        )}

        {/* Sticky filter tabs */}
        <motion.div
          variants={section}
          className="sticky top-14 z-20 -mx-4 mt-4 border-b border-gray-100 bg-background/90 px-4 py-2.5 backdrop-blur supports-[backdrop-filter]:bg-background/70 lg:top-16 lg:-mx-6 lg:px-6"
        >
          <div className="flex items-center gap-2 overflow-x-auto scrollbar-none">
            {visibleTabs.map((t) => {
              const active = tab === t.key;
              const badge = counts[t.key];
              return (
                <button
                  key={t.key}
                  onClick={() => setTab(t.key)}
                  aria-pressed={active}
                  className={cn(
                    "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-semibold transition-colors",
                    active
                      ? "bg-brand-vendor text-white"
                      : "border border-gray-200 bg-white text-gray-600 hover:border-gray-300 hover:bg-gray-50",
                  )}
                >
                  {t.label}
                  {badge > 0 && (
                    <span
                      className={cn(
                        "inline-flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] font-bold",
                        active ? "bg-white/25 text-white" : "bg-brand-vendor/10 text-brand-vendor",
                      )}
                    >
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </motion.div>

        {/* List. Loading, error and empty are three DISTINCT states: collapsing
            them is how a broken feed reads as an empty one, which is exactly the
            failure CLAUDE.md records for My Reviews. */}
        {signedOut ? (
          <div className="mt-5 rounded-2xl border border-gray-200 bg-white p-8 text-center" data-testid="notifications-signed-out">
            <p className="text-base font-bold text-gray-900">Sign in to see your notifications</p>
            <Link to="/login" className="mt-3 inline-block text-sm font-semibold text-brand-vendor hover:underline">Sign in</Link>
          </div>
        ) : isPending ? (
          <div className="mt-5 space-y-2.5" aria-busy="true">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-24 animate-pulse rounded-2xl bg-gray-100" />
            ))}
          </div>
        ) : error ? (
          <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center">
            <p className="text-sm font-bold text-amber-900">Notifications could not be loaded</p>
            <p className="mx-auto mt-1.5 max-w-sm text-xs text-amber-800">
              {errorMessage(error)}
            </p>
          </div>
        ) : filtered.length === 0 ? (
          <motion.div
            variants={section}
            className="mt-5 rounded-2xl border border-dashed border-gray-200 bg-white p-12 text-center"
          >
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-vendor/10">
              <Bell className="h-6 w-6 text-brand-vendor" strokeWidth={2} />
            </div>
            <p className="text-base font-bold text-gray-900">You're all caught up</p>
            <p className="mx-auto mt-1.5 max-w-sm text-sm text-gray-500">
              {tab === "all"
                ? "Nothing here right now. Cosora's decisions on your listings, payments and account show up here."
                : "Nothing in this tab right now."}
            </p>
            <p className="mx-auto mt-2 max-w-sm text-xs text-gray-400">
              Buyer requirements are always listed on{" "}
              <Link to="/leads" className="font-semibold text-brand-vendor hover:underline">Leads</Link>, whatever your
              plan sends you as alerts.
            </p>
          </motion.div>
        ) : (
          <div className="mt-5 space-y-6">
            {grouped.map(({ bucket, items }) => (
              <motion.div key={bucket} variants={section}>
                <p className="mb-2.5 px-1 text-xs font-semibold text-gray-400">{bucket}</p>
                <div className="space-y-2.5">
                  {items.map((n, i) => (
                    <NotificationCard key={n.id} n={n} index={i} onRead={onRead} onDismiss={onDismiss} />
                  ))}
                </div>
              </motion.div>
            ))}
            {more && (
              <button type="button" onClick={() => setLimit((l) => l + NOTIFICATION_PAGE)} disabled={isFetching}
                className="mx-auto block rounded-full border border-gray-200 bg-white px-5 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-60">
                {isFetching ? "Loading…" : "Show older notifications"}
              </button>
            )}
          </div>
        )}
      </motion.div>
    </Layout>
  );
};

export default SellerNotificationsView;
