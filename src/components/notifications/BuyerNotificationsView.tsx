import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { formatDistanceToNow } from "date-fns";
import {
  ArrowLeft,
  Bell,
  ClipboardCheck,
  FileText,
  IndianRupee,
  Megaphone,
  MessageCircle,
  ShieldCheck,
  Star,
  Store,
  UserPlus,
  X,
} from "lucide-react";
import BuyerShell from "@/components/buyer/BuyerShell";
import { useAuth } from "@/contexts/AuthContext";
import { useStepBack } from "@/hooks/useStepBack";
import { useHomePath } from "@/hooks/useHomePath";
import { cn } from "@/lib/utils";
import { errorMessage } from "@/lib/errorMessage";
import { toVendorNotification, type NotifGroup, type NotifType, type VendorNotification } from "@/lib/notificationsStore";
import {
  NOTIFICATION_PAGE,
  dismissNotification,
  markAllNotificationsRead,
  markNotificationRead,
  notificationUnreadKey,
  useNotifications,
} from "@/lib/queries/notifications";

// ─────────────────────────────────────────────────────────────────────────────
// The buyer side's notifications (buyer-five fixes, 2026-12-02): buyer + account notices only, in the buyer's own
// design (the frame, title row, rows and empty state of Recently Viewed, My Saves and My Quotes; coral accents only).
// Signed out, loading, error and empty stay four distinct states.
// ─────────────────────────────────────────────────────────────────────────────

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

type ChipKey = "all" | "quotes" | "messages" | "requirements" | "following" | "updates";
const CHIPS: { key: ChipKey; label: string }[] = [
  { key: "all", label: "All" },
  { key: "quotes", label: "Quotes" },
  { key: "messages", label: "Messages" },
  { key: "requirements", label: "Requirements" },
  { key: "following", label: "Sellers you follow" },
  { key: "updates", label: "Account" },
];
/** The buyer page's chip for a notice's group; payments (a seller's) fall under Account if one ever arrives. */
const chipOf = (g: NotifGroup): Exclude<ChipKey, "all"> => (g === "payments" ? "updates" : g);

type Bucket = "Today" | "This week" | "Earlier";
const BUCKETS: Bucket[] = ["Today", "This week", "Earlier"];
function bucketOf(iso: string): Bucket {
  const t = new Date(iso).getTime();
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (t >= startOfToday) return "Today";
  if (t >= startOfToday - 6 * 24 * 60 * 60 * 1000) return "This week";
  return "Earlier";
}

function NoticeRow({
  n,
  onOpen,
  onDismiss,
}: {
  n: VendorNotification;
  onOpen: (n: VendorNotification) => void;
  onDismiss: (id: string) => void;
}) {
  const Icon = TYPE_ICON[n.type];
  return (
    <li
      data-testid="buyer-notification"
      data-kind={n.type}
      data-read={n.read ? "true" : "false"}
      className={cn(
        "group relative rounded-xl border p-3 transition-colors",
        n.read ? "border-gray-200 bg-white" : "border-brand-buyer/30 bg-brand-buyer/[0.04]",
      )}
    >
      <button
        type="button"
        onClick={() => onOpen(n)}
        aria-label={n.href ? `Open notification: ${n.title}` : `Mark as read: ${n.title}`}
        className="flex w-full min-w-0 items-start gap-3 rounded-lg pr-7 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-buyer/40"
      >
        <span className="relative shrink-0">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-buyer/10 text-brand-buyer">
            <Icon className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden="true" />
          </span>
          {!n.read && (
            <span
              className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-brand-buyer"
              role="img"
              aria-label="Unread"
            />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className={cn("block text-sm leading-snug text-gray-900", n.read ? "font-medium" : "font-semibold")}>
            {n.title}
          </span>
          {n.body && (
            <span
              className="mt-0.5 block break-words text-xs leading-relaxed text-gray-500 line-clamp-2"
              {...(n.bodyIsUserText ? { "data-no-translate": "" } : {})}
            >
              {n.body}
            </span>
          )}
          <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <time dateTime={n.createdAt} className="text-[11px] text-gray-400">
              {formatDistanceToNow(new Date(n.createdAt), { addSuffix: true })}
            </time>
            {n.href && n.actionLabel && (
              <span className="text-[11px] font-semibold text-brand-buyer">{n.actionLabel}</span>
            )}
          </span>
        </span>
      </button>
      {/* Always visible on a touch screen (no hover there); on hover or focus on a desktop. */}
      <button
        type="button"
        onClick={() => onDismiss(n.id)}
        aria-label="Dismiss notification"
        title="Dismiss"
        className="absolute right-1.5 top-1.5 rounded-lg p-1.5 text-gray-400 opacity-0 transition-opacity hover:bg-gray-100 hover:text-gray-700 focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
      >
        <X className="h-4 w-4" strokeWidth={2.2} />
      </button>
    </li>
  );
}

const BuyerNotificationsView = () => {
  const navigate = useNavigate();
  const goBack = useStepBack(useHomePath());
  const qc = useQueryClient();
  const { user, loading: authLoading } = useAuth();
  const signedOut = !authLoading && !user;
  const [limit, setLimit] = useState(NOTIFICATION_PAGE);
  const { data: rows, isPending, error, isFetching, refetch } = useNotifications({ side: "buyer", limit, enabled: !signedOut });
  const more = (rows?.length ?? 0) >= limit;
  const [chip, setChip] = useState<ChipKey>("all");

  const all = useMemo(() => (rows ?? []).map(toVendorNotification), [rows]);
  const unread = useMemo(() => all.filter((n) => !n.read).length, [all]);

  // Only chips with something in them; the one being looked at goes back to All once it is empty.
  const totals = useMemo(() => {
    const c: Record<ChipKey, number> = { all: all.length, quotes: 0, messages: 0, requirements: 0, following: 0, updates: 0 };
    for (const n of all) c[chipOf(n.group)] += 1;
    return c;
  }, [all]);
  const visibleChips = CHIPS.filter((c) => c.key === "all" || totals[c.key] > 0);
  useEffect(() => {
    if (chip !== "all" && totals[chip] === 0) setChip("all");
  }, [chip, totals]);

  const grouped = useMemo(() => {
    const list = chip === "all" ? all : all.filter((n) => chipOf(n.group) === chip);
    const map = new Map<Bucket, VendorNotification[]>();
    for (const n of list) {
      const b = bucketOf(n.createdAt);
      if (!map.has(b)) map.set(b, []);
      map.get(b)!.push(n);
    }
    return BUCKETS.filter((b) => map.has(b)).map((b) => ({ bucket: b, items: map.get(b)! }));
  }, [all, chip]);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["notifications"] });
    void qc.invalidateQueries({ queryKey: notificationUnreadKey(user?.id) });
  };
  const onOpen = (n: VendorNotification) => {
    if (!n.read) void markNotificationRead(n.id).then(refresh);
    if (n.href) navigate(n.href);
  };
  const onDismiss = (id: string) => void dismissNotification(id).then(refresh);
  const onReadAll = () => void markAllNotificationsRead("buyer").then(refresh);

  return (
    <BuyerShell>
      <div className="mx-auto max-w-2xl px-4 pb-24 pt-3" data-testid="buyer-notifications">
        {/* Title row */}
        <div className="mb-3 flex items-center gap-2">
          <button onClick={goBack} aria-label="Back" className="-ml-1 p-1">
            <ArrowLeft className="h-5 w-5 text-gray-700" />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-bold text-gray-900">Notifications</h1>
            {!signedOut && !isPending && !error && (
              <p className="text-xs text-gray-500">
                {unread > 0 ? <>{unread} unread</> : "You're all caught up"}
              </p>
            )}
          </div>
          {!signedOut && (
            <button
              type="button"
              onClick={onReadAll}
              disabled={unread === 0}
              className="shrink-0 rounded-lg px-2 py-1 text-sm font-semibold text-brand-buyer transition-colors hover:bg-brand-buyer/10 disabled:cursor-not-allowed disabled:text-gray-300 disabled:hover:bg-transparent"
            >
              Read all
            </button>
          )}
        </div>

        {signedOut ? (
          <div className="flex flex-col items-center justify-center py-20 text-center" data-testid="notifications-signed-out">
            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-gray-100">
              <Bell className="h-8 w-8 text-gray-400" />
            </div>
            <h2 className="mb-1.5 text-base font-bold text-gray-900">Sign in to see your notifications</h2>
            <p className="mb-6 max-w-xs text-sm text-gray-500">
              Quotes on your requirements and replies from sellers show up here.
            </p>
            <Link
              to="/login"
              className="rounded-xl bg-brand-buyer px-6 py-2.5 text-sm font-bold text-white transition-colors hover:bg-brand-buyer/90"
            >
              Sign in
            </Link>
          </div>
        ) : isPending ? (
          <div className="space-y-3" aria-busy="true" aria-label="Loading notifications">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="rounded-xl border border-gray-200 p-3">
                <div className="flex gap-3">
                  <div className="h-10 w-10 shrink-0 animate-pulse rounded-full bg-gray-100" />
                  <div className="flex-1 space-y-2 pt-1">
                    <div className="h-3 w-3/4 animate-pulse rounded bg-gray-100" />
                    <div className="h-2.5 w-1/2 animate-pulse rounded bg-gray-100" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-center" role="alert">
            <p className="text-sm font-bold text-amber-900">Notifications could not be loaded</p>
            <p className="mx-auto mt-1 max-w-sm break-words text-xs text-amber-800">{errorMessage(error)}</p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="mt-3 rounded-lg border border-amber-300 bg-white px-4 py-1.5 text-sm font-semibold text-amber-900 hover:bg-amber-100"
            >
              Retry
            </button>
          </div>
        ) : all.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center" data-testid="notifications-empty">
            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-gray-100">
              <Bell className="h-8 w-8 text-gray-400" />
            </div>
            <h2 className="mb-1.5 text-base font-bold text-gray-900">No notifications yet</h2>
            <p className="mb-6 max-w-xs text-sm text-gray-500">
              Quotes on your requirements, replies from sellers and new listings from sellers you follow show up here.
            </p>
            <button
              type="button"
              onClick={() => navigate("/requirement/post-requirement")}
              className="rounded-xl bg-brand-buyer px-6 py-2.5 text-sm font-bold text-white transition-colors hover:bg-brand-buyer/90"
            >
              Post a requirement
            </button>
          </div>
        ) : (
          <>
            {/* Filter chips: the row scrolls sideways inside its own box, never the page. */}
            {visibleChips.length > 1 && (
              <div className="mb-3 overflow-x-auto overscroll-x-contain scrollbar-hide" role="group" aria-label="Filter notifications">
                <div className="flex w-max gap-2">
                  {visibleChips.map((c) => {
                    const active = chip === c.key;
                    return (
                      <button
                        key={c.key}
                        type="button"
                        onClick={() => setChip(c.key)}
                        aria-pressed={active}
                        className={cn(
                          "whitespace-nowrap rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors",
                          active
                            ? "border-brand-buyer bg-brand-buyer text-white"
                            : "border-gray-200 bg-white text-gray-600 hover:border-gray-300",
                        )}
                      >
                        {c.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-5">
              {grouped.map(({ bucket, items }) => (
                <section key={bucket} aria-label={bucket}>
                  <h2 className="mb-2 text-xs font-semibold text-gray-400">{bucket}</h2>
                  <ul className="space-y-2">
                    {items.map((n) => (
                      <NoticeRow key={n.id} n={n} onOpen={onOpen} onDismiss={onDismiss} />
                    ))}
                  </ul>
                </section>
              ))}
              {more && (
                <button
                  type="button"
                  onClick={() => setLimit((l) => l + NOTIFICATION_PAGE)}
                  disabled={isFetching}
                  className="mx-auto block rounded-xl border border-gray-200 bg-white px-5 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-60"
                >
                  {isFetching ? "Loading…" : "Show older notifications"}
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </BuyerShell>
  );
};

export default BuyerNotificationsView;
