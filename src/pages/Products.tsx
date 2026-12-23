import { errorMessage } from "@/lib/errorMessage";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { useQueryClient } from "@tanstack/react-query";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/contexts/AuthContext";
import { useMyProducts, useProductCap, deleteProduct, duplicateProduct, type VendorProductRow } from "@/lib/queries/myProducts";
import { setProductOutOfStock } from "@/lib/queries/productStock";
import { priceText } from "@/lib/currency";
import { LiveListingsDialog } from "@/components/vendor/LiveListingsDialog";
import { cn } from "@/lib/utils";
import { toast } from "@/lib/toast";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Plus, Search, Share2, MoreVertical,
  Eye, MessageSquare, Edit2, Trash2, Copy, PackageX, PackageCheck,
  ChevronDown, Camera, PackageOpen, SearchX, LogIn, PauseCircle, AlertTriangle,
} from "lucide-react";
import { cdnUrl } from "@/lib/imageCdn";
import { useOverlayCloses } from "@/hooks/useOverlayCloses";

// The status values the filter offers; a notice may open the page on one (/products?status=rejected).
const STATUS_FILTERS = ["all", "active", "draft", "pending", "paused", "out_of_stock", "rejected"] as const;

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
// `hidden` is declared even though it's empty: the list mounts *after* the page's
// one-shot stagger has finished, so it drives its own initial/animate. Without a
// `hidden` key it would keep whatever the previously-rendered branch resolved.
const listContainer = {
  hidden: {},
  show: { transition: { staggerChildren: 0.055 } },
};
const listItem = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: { ease: E, duration: 0.26 } },
};

// One grid definition shared by the desktop row and its skeleton so the columns
// stay locked together: thumb | name | price | performance | actions.
// Widths are sized against the narrowest desktop case (1024px viewport minus the
// 256px sidebar), which is why the columns step up again at xl instead of
// starting wide.
const DESKTOP_GRID =
  "lg:grid lg:items-center lg:gap-3 lg:grid-cols-[72px_minmax(0,1fr)_100px_176px_auto] " +
  "xl:gap-4 xl:grid-cols-[80px_minmax(0,1fr)_132px_208px_auto]";

const STATUS = {
  active:  { label: "Published",    pill: "bg-green-100 text-green-700" },
  pending: { label: "Under review", pill: "bg-amber-100 text-amber-700" },
  draft:   { label: "Draft",        pill: "bg-gray-100 text-gray-500" },
  // Over the plan's limit: hidden from buyers until the plan allows it again (subscriptions P4).
  paused:  { label: "Paused",       pill: "bg-blue-100 text-blue-700" },
  // Hidden by the seller, not the plan (2026-12-23): "Show again" in its menu brings it back.
  outOfStock: { label: "Out of stock", pill: "bg-orange-100 text-orange-700" },
  // Turned down by Cosora's review, with its reason under the name (2026-10-21; it showed as "Draft").
  rejected: { label: "Rejected",    pill: "bg-red-100 text-red-700" },
} as const;

/** Cosora's reason on a rejected listing; edit and save to send it for review again. */
function RejectionNote({ product }: { product: VendorProductRow }) {
  // A removal is a rejection too; its own box below says so, in full.
  if (product.status !== "rejected" || !product.rejectionReason || product.moderation) return null;
  return (
    <p className="mt-1.5 text-[11px] leading-snug text-red-700 line-clamp-3 lg:text-xs">
      <span className="font-semibold">Reason:</span> {product.rejectionReason}
    </p>
  );
}

const DAY = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" });

// Cosora's takedown or flag overrides the plain status pill (product moderation, released 2026-11-18).
const MODERATION = {
  removed: { label: "Removed by Cosora",     pill: "bg-red-100 text-red-700",     note: "Cosora removed this listing. It can't be edited or resubmitted.", box: "border-red-200 bg-red-50 text-red-800" },
  flagged: { label: "Under review: flagged", pill: "bg-amber-100 text-amber-700", note: "Hidden from buyers while Cosora reviews it.",                     box: "border-amber-200 bg-amber-50 text-amber-900" },
} as const;

// ─────────────────────────────────────────────────────────────
// PRODUCT ROW CARD
// Mobile keeps the compact stacked card; desktop spreads the same data across
// aligned columns so a catalog can be scanned instead of read one card at a time.
// Data comes from Supabase (the vendor's own products, any status).
// ─────────────────────────────────────────────────────────────

function ShareButton({ id, className }: { id: string; className?: string }) {
  return (
    <button
      onClick={() => { navigator.clipboard.writeText(window.location.origin + "/product/" + id); toast.success("Link copied!"); }}
      aria-label="Copy product link"
      className={cn("p-1.5 hover:bg-gray-100 rounded-lg transition-colors [@media(pointer:coarse)]:p-3", className)}
    >
      <Share2 className="w-4 h-4 text-gray-500" />
    </button>
  );
}

function RowMenu({ id, open, onOpenChange, onDelete, onDuplicate, stock, onStock }: {
  id: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDelete: (id: string) => void;
  onDuplicate: (id: string) => void;
  /** "live": can be marked out of stock; "out": can be shown again; null: neither (2026-12-23). */
  stock: "live" | "out" | null;
  onStock: (id: string, out: boolean) => void;
}) {
  return (
    <div className="relative">
      <button
        onClick={() => onOpenChange(!open)}
        aria-label="More actions"
        aria-expanded={open}
        className="p-1.5 hover:bg-gray-100 rounded-lg transition-colors [@media(pointer:coarse)]:p-3"
      >
        <MoreVertical className="w-4 h-4 text-gray-500" />
      </button>
      <AnimatePresence>
        {open && (
          <>
            <div className="fixed inset-0 z-10" onClick={() => onOpenChange(false)} />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: -4 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: -4 }}
              transition={{ duration: 0.1 }}
              className="absolute right-0 top-8 z-20 bg-white border border-gray-100 rounded-xl shadow-xl py-1 w-48"
            >
              {stock === "live" && (
                <button
                  onClick={() => { onStock(id, true); onOpenChange(false); }}
                  className="w-full flex items-center gap-2 px-3 py-2.5 text-sm text-gray-700 hover:bg-gray-50"
                >
                  <PackageX className="w-4 h-4" /> Mark out of stock
                </button>
              )}
              {stock === "out" && (
                <button
                  onClick={() => { onStock(id, false); onOpenChange(false); }}
                  className="w-full flex items-center gap-2 px-3 py-2.5 text-sm text-gray-700 hover:bg-gray-50"
                >
                  <PackageCheck className="w-4 h-4" /> Show again
                </button>
              )}
              <button
                onClick={() => { onDuplicate(id); onOpenChange(false); }}
                className="w-full flex items-center gap-2 px-3 py-2.5 text-sm text-gray-700 hover:bg-gray-50"
              >
                <Copy className="w-4 h-4" /> Duplicate
              </button>
              <button
                onClick={() => { onDelete(id); onOpenChange(false); }}
                className="w-full flex items-center gap-2 px-3 py-2.5 text-sm text-red-500 hover:bg-red-50"
              >
                <Trash2 className="w-4 h-4" /> Delete
              </button>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}

function ScoreBar({ value, barClass }: { value: number; barClass?: string }) {
  return (
    <div className="flex items-center gap-1.5">
      <div className={cn("h-1.5 bg-gray-100 rounded-full overflow-hidden w-16", barClass)}>
        <div className="h-full bg-brand-vendor rounded-full" style={{ width: `${value}%` }} />
      </div>
      <span className="text-[10px] text-gray-400 whitespace-nowrap">{value}% Score</span>
    </div>
  );
}

function ProductRow({ product, onDelete, onDuplicate, onStock }: {
  product: VendorProductRow;
  onDelete: (id: string) => void;
  onDuplicate: (id: string) => void;
  onStock: (id: string, out: boolean) => void;
}) {
  const navigate = useNavigate();
  const reduced = useReducedMotion();
  const [menuOpen, setMenuOpen] = useState(false);
  // Here, not in RowMenu: the row draws the menu twice (phone and laptop layouts), and each would hold a Back entry.
  useOverlayCloses(menuOpen, () => setMenuOpen(false));
  const mod = product.moderation ? MODERATION[product.moderation.state] : null;
  // A flagged listing the plan has paused still reads "Paused"; its box says it is flagged.
  const status = product.outOfStock ? STATUS.outOfStock : mod && product.status !== "paused" ? mod : STATUS[product.status];
  const removed = product.moderation?.state === "removed";
  // Out of stock (2026-12-23): a live listing can be hidden by its seller, and one they hid shown again.
  const stock: "live" | "out" | null = product.outOfStock ? "out" : product.status === "active" && !product.moderation ? "live" : null;
  const editHref = `/upload?id=${product.id}`;
  // The listing as buyers see it, without leaving the seller side (2026-12-17).
  const previewHref = `/products/${product.id}/preview`;

  return (
    <motion.div
      variants={reduced ? {} : listItem}
      // No `overflow-hidden` here: it would clip the row's own dropdown. The
      // open row is lifted above its siblings so the menu isn't painted over
      // by the next card.
      className={cn(
        "group relative bg-white border border-gray-200 rounded-xl transition-colors hover:bg-gray-50 lg:hover:border-gray-300",
        menuOpen ? "z-20" : "z-0",
      )}
    >
      {/* The whole row opens the editor. It sits *under* the content as a
          stretched overlay so the inline controls stay real buttons instead of
          being nested inside another button. */}
      <button
        type="button"
        disabled={removed}
        onClick={() => navigate(editHref)}
        aria-label={removed ? `${product.name}: removed by Cosora` : `Edit ${product.name}`}
        className="absolute inset-0 z-0 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-vendor focus-visible:ring-inset"
      />

      {/* ── Mobile card ── */}
      <div className="relative z-10 pointer-events-none p-3 text-left lg:hidden">
      <div className="flex items-start gap-3">
        <div className="w-20 h-20 rounded-lg overflow-hidden bg-gray-100 shrink-0 relative">
          <img src={cdnUrl(product.image)} alt={product.name} className="w-full h-full object-cover" />
          <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors flex items-end justify-start p-1">
            <Camera className="w-3 h-3 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
          </div>
        </div>

        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-gray-900 leading-snug line-clamp-2">
            {product.name}
          </p>
          <div className="flex items-center gap-1 mt-1">
            <span className="text-sm font-bold text-gray-900">{product.priced ? priceText("₹", Number(product.price)) : "Price not set"}</span>
            {product.priced && <span className="text-xs text-gray-400">/ {product.unit}</span>}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5">
            <div className="flex items-center gap-1 whitespace-nowrap text-xs text-gray-500">
              <Eye className="w-3.5 h-3.5 shrink-0" />
              <span>{product.views.toLocaleString("en-IN")}</span>
            </div>
            <div className="flex items-center gap-1 whitespace-nowrap text-xs text-gray-500">
              <MessageSquare className="w-3.5 h-3.5 shrink-0" />
              <span>{product.inquiries === 1 ? "1 inquiry" : `${product.inquiries} inquiries`}</span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1.5">
            <ScoreBar value={product.profileScore} />
            {(product.status !== "active" || mod) && (
              <span className={cn("text-[10px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap", status.pill)}>
                {status.label}
              </span>
            )}
          </div>
          <RejectionNote product={product} />
        </div>

        <div className="pointer-events-auto flex flex-col items-end gap-2 shrink-0">
          <div className="flex items-center gap-1">
            <ShareButton id={product.id} />
            <RowMenu id={product.id} open={menuOpen} onOpenChange={setMenuOpen} onDelete={onDelete} onDuplicate={onDuplicate} stock={stock} onStock={onStock} />
          </div>
          <span className="text-[10px] text-gray-500 font-mono">{product.productCode}</span>
        </div>
      </div>
      {/* One line, a thumb's height (2026-12-23): stacked at the card's edge they were 26 px tall. */}
      <div className="pointer-events-auto mt-2.5 flex gap-2">
        {!removed && (
          <button
            onClick={() => navigate(editHref)}
            className="flex min-h-10 flex-1 items-center justify-center gap-1.5 border border-brand-vendor text-brand-vendor rounded-lg text-xs font-semibold hover:bg-blue-50 transition-colors"
          >
            <Edit2 className="w-3.5 h-3.5" /> Edit
          </button>
        )}
        <button
          onClick={() => navigate(previewHref)}
          className="flex min-h-10 flex-1 items-center justify-center gap-1.5 border border-gray-200 text-gray-700 rounded-lg text-xs font-semibold hover:bg-gray-50 transition-colors"
        >
          <Eye className="w-3.5 h-3.5" /> Buyer view
        </button>
      </div>
      </div>

      {/* ── Desktop row ── */}
      <div className={cn("relative z-10 pointer-events-none hidden px-4 py-3 text-left", DESKTOP_GRID)}>
        {/* Thumbnail */}
        <div className="w-[72px] h-[72px] xl:w-20 xl:h-20 rounded-lg overflow-hidden bg-gray-100 relative">
          <img src={cdnUrl(product.image)} alt={product.name} className="w-full h-full object-cover" />
          <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors flex items-end p-1">
            <Camera className="w-3.5 h-3.5 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
          </div>
        </div>

        {/* Name + code + status */}
        <div className="min-w-0">
          <p className="text-[15px] font-semibold text-gray-900 leading-snug line-clamp-2">
            {product.name}
          </p>
          {/* Wraps as whole items so the code never breaks mid-token when the
              name column is at its narrowest. */}
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-[11px] text-gray-400 font-mono whitespace-nowrap">{product.productCode}</span>
            <span className={cn("text-[10px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap", status.pill)}>
              {status.label}
            </span>
          </div>
          <RejectionNote product={product} />
        </div>

        {/* Price */}
        <div className="min-w-0">
          <p className="text-[15px] font-bold text-gray-900 truncate">{product.priced ? priceText("₹", Number(product.price)) : "Price not set"}</p>
          {product.priced && <p className="text-[11px] text-gray-400">per {product.unit}</p>}
        </div>

        {/* Performance: engagement + listing completeness */}
        <div className="space-y-2 min-w-0">
          {/* Wraps rather than overflowing once the counts get into the thousands. */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] xl:text-xs text-gray-500">
            <span className="flex items-center gap-1 whitespace-nowrap">
              <Eye className="w-3.5 h-3.5 shrink-0" />{product.views === 1 ? "1 view" : `${product.views.toLocaleString("en-IN")} views`}
            </span>
            <span className="flex items-center gap-1 whitespace-nowrap">
              <MessageSquare className="w-3.5 h-3.5 shrink-0" />{product.inquiries === 1 ? "1 inquiry" : `${product.inquiries} inquiries`}
            </span>
          </div>
          <ScoreBar value={product.profileScore} barClass="w-20 xl:w-24" />
        </div>

        {/* Actions */}
        <div className="pointer-events-auto flex items-center justify-end gap-1">
          <button
            onClick={() => navigate(previewHref)}
            className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-200 text-gray-700 rounded-lg text-xs font-semibold hover:bg-gray-50 transition-colors"
          >
            <Eye className="w-3.5 h-3.5" /> Buyer view
          </button>
          {!removed && (
            <button
              onClick={() => navigate(editHref)}
              className="flex items-center gap-1.5 px-3 py-1.5 border border-brand-vendor text-brand-vendor rounded-lg text-xs font-semibold hover:bg-blue-50 transition-colors"
            >
              <Edit2 className="w-3.5 h-3.5" /> Edit
            </button>
          )}
          <ShareButton id={product.id} />
          <RowMenu id={product.id} open={menuOpen} onOpenChange={setMenuOpen} onDelete={onDelete} onDuplicate={onDuplicate} stock={stock} onStock={onStock} />
        </div>
      </div>

      {/* Cosora's reason, in full: what was wrong and, where it can be fixed, what to do. */}
      {mod && product.moderation && (
        <div
          role="note"
          data-testid="product-moderation-note"
          className={cn("relative z-10 pointer-events-none mx-3 mb-3 lg:mx-4 rounded-lg border px-3 py-2 text-xs", mod.box)}
        >
          <p className="font-semibold">{mod.note}</p>
          <p className="mt-0.5 whitespace-pre-wrap">{product.moderation.reason}</p>
        </div>
      )}
    </motion.div>
  );
}

// ─────────────────────────────────────────────────────────────
// LOADING / EMPTY STATES
// ─────────────────────────────────────────────────────────────

function RowSkeleton() {
  return (
    <div className="bg-white border border-gray-200 rounded-xl p-3 lg:px-4 lg:py-3">
      <div className={cn("flex items-start gap-3", DESKTOP_GRID)}>
        <Skeleton className="w-20 h-20 lg:w-[72px] lg:h-[72px] xl:w-20 xl:h-20 rounded-lg shrink-0" />
        <div className="flex-1 space-y-2 py-1">
          <Skeleton className="h-3.5 w-2/3" />
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-3 w-32 lg:hidden" />
        </div>
        <Skeleton className="hidden lg:block h-4 w-16" />
        <div className="hidden lg:block space-y-2">
          <Skeleton className="h-3 w-32" />
          <Skeleton className="h-3 w-28" />
        </div>
        <Skeleton className="hidden lg:block h-7 w-28" />
      </div>
    </div>
  );
}

function StatePanel({ icon: Icon, title, body, children }: {
  icon: typeof PackageOpen;
  title: string;
  body: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 px-6 py-16 text-center lg:py-24">
      <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-gray-50 text-gray-400">
        <Icon className="h-5 w-5" />
      </div>
      <p className="mt-3 text-sm font-semibold text-gray-700">{title}</p>
      <p className="mx-auto mt-1 max-w-sm text-xs text-gray-400 lg:text-sm">{body}</p>
      {children}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// MAIN PAGE
// ─────────────────────────────────────────────────────────────

/** The filter value for listings with no category. Not a category name a listing can carry. */
const UNCATEGORISED = "__none__";

const Products = () => {
  const reduced = useReducedMotion();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { data: products = [], isLoading, error: productsError, refetch: refetchProducts, isFetching } = useMyProducts(user?.id);
  const [search, setSearch] = useState("");
  const searchBox = useRef<HTMLInputElement>(null);
  const [categoryFilter, setCategoryFilter] = useState("all");
  // /products?status=paused is where the "listings paused" notice sends the vendor (and ?status=rejected / active the
  // listing decisions, SH-034).
  const [params] = useSearchParams();
  const [statusFilter, setStatusFilter] = useState<string>(() => {
    const s = params.get("status");
    return s && (STATUS_FILTERS as readonly string[]).includes(s) ? s : "all";
  });
  // The header's search sends the seller here with ?q= (SH-028): start from it and put the cursor in the box.
  const q = params.get("q");
  useEffect(() => {
    if (q === null) return;
    setSearch(q);
    searchBox.current?.focus();
  }, [q]);

  // Listings and the plan's limit (subscriptions P4): what is paused, and a smaller limit
  // that is coming. The picker saves picks (keep) or swaps which are live (swap).
  const { data: cap } = useProductCap(user?.id);
  const [picker, setPicker] = useState<"keep" | "swap" | null>(null);
  const pausedNow = cap?.paused ?? 0;
  const pickerLimit = picker === "keep" ? cap?.next?.cap ?? 0 : cap?.cap ?? 0;
  const counted = products.filter((p) => p.status === "active" || p.status === "pending");
  // Keep starts from the vendor's earlier picks, else from what the database would keep
  // (published before in-review, then the most viewed); swap starts from what is live.
  const pickerIds = picker === "keep"
    ? (cap?.keepIds.length
      ? cap.keepIds
      : [...counted].sort((a, b) => (a.status === "active" ? 0 : 1) - (b.status === "active" ? 0 : 1) || b.views - a.views).map((p) => p.id))
    : counted.map((p) => p.id);

  // The seller's own categories (SH-065): the filter listed three fixed names and was never applied.
  const categoryOptions = useMemo(
    () => Array.from(new Set(products.map((p) => p.categoryName?.trim() || UNCATEGORISED))).sort((a, b) =>
      a === UNCATEGORISED ? 1 : b === UNCATEGORISED ? -1 : a.localeCompare(b)),
    [products],
  );
  const filtered = products.filter(p => {
    const matchSearch = !search || p.name.toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter === "all"
      || (statusFilter === "out_of_stock" ? p.outOfStock : statusFilter === "paused" ? p.status === "paused" && !p.outOfStock : p.status === statusFilter);
    const matchCategory = categoryFilter === "all" || (p.categoryName?.trim() || UNCATEGORISED) === categoryFilter;
    return matchSearch && matchStatus && matchCategory;
  });

  const filtersActive = Boolean(search) || statusFilter !== "all" || categoryFilter !== "all";
  const pendingCount = products.filter(p => p.status === "pending").length;

  const clearFilters = () => { setSearch(""); setStatusFilter("all"); setCategoryFilter("all"); };

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["products"] });

  // Delete asks first (2026-10-21): one tap in the row menu used to delete a listing for good.
  const [deleting, setDeleting] = useState<VendorProductRow | null>(null);
  useOverlayCloses(deleting !== null, () => setDeleting(null));
  const handleDelete = async (id: string) => {
    try {
      await deleteProduct(id);
      void queryClient.invalidateQueries({ queryKey: ["vendor_dashboard"] }); // Seller Home's counts and top products (review M-66)
      refresh();
      toast.success("Product deleted");
    } catch (e) {
      toast.error("Delete failed", { description: errorMessage(e) });
    }
  };

  const handleStock = async (id: string, out: boolean) => {
    try {
      const after = await setProductOutOfStock(id, out);
      refresh();
      if (out) toast.success("Marked out of stock", { description: "Buyers don't see it now. Choose Show again from its menu when you have stock." });
      else if (after === "live") toast.success("Shown to buyers again");
      else toast.success("Sent for review", { description: "You edited it while it was out of stock, so Cosora checks it first (24–48h)." });
    } catch (e) {
      toast.error(out ? "Couldn't mark it out of stock" : "Couldn't show it again", { description: errorMessage(e) });
    }
  };

  const handleDuplicate = async (id: string) => {
    if (!user) return;
    try {
      await duplicateProduct(user.id, id);
      refresh();
      toast.success("Product duplicated", { description: "Saved as a draft." });
    } catch (e) {
      toast.error("Duplicate failed", { description: errorMessage(e) });
    }
  };

  return (
    <DashboardLayout>
      <div className="min-h-screen bg-gray-50 -m-4 lg:-m-6">
        <motion.div
          variants={reduced ? {} : page}
          initial="hidden"
          animate="show"
          className="max-w-2xl lg:max-w-6xl mx-auto px-4 py-4 lg:py-6 xl:px-6 space-y-3 lg:space-y-4 pb-24 lg:pb-10"
        >

          {/* ── Header ── */}
          <motion.div variants={section} className="lg:flex lg:items-center lg:justify-between lg:gap-6">
            <div>
              <h1 className="text-xl lg:text-2xl font-bold text-gray-900">Products</h1>
              <p className="text-xs lg:text-sm text-gray-400">Manage your product catalog</p>
            </div>
            {/* Desktop keeps the primary action in the header, where it stays in
                view; mobile gets the full-width button and the floating one. */}
            <Link to="/upload" className="hidden lg:block shrink-0">
              <motion.button
                whileTap={TAP}
                transition={TAP_T}
                className="flex items-center gap-2 px-5 py-2.5 bg-brand-vendor hover:bg-brand-vendor/90 text-white text-sm font-bold rounded-xl transition-colors shadow-sm"
              >
                <Plus className="w-4 h-4" /> Upload New Product
              </motion.button>
            </Link>
          </motion.div>

          {/* ── Upload New Product button (mobile) ── */}
          <motion.div variants={section} className="lg:hidden">
            <Link to="/upload">
              <motion.button
                whileTap={TAP}
                transition={TAP_T}
                className="w-full flex items-center justify-center gap-2 py-3 bg-brand-vendor hover:bg-brand-vendor/90 text-white text-sm font-bold rounded-xl transition-colors shadow-sm"
              >
                <Plus className="w-4 h-4" /> Upload New Product
              </motion.button>
            </Link>
          </motion.div>

          {/* ── Listings over the plan's limit: paused now, or about to be ── */}
          {user && cap && pausedNow > 0 ? (
            <motion.div
              variants={section} role="status" data-testid="listings-cap-banner" data-state="paused"
              className="flex flex-col gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-3">
                <PauseCircle className="mt-0.5 h-5 w-5 shrink-0 text-brand-vendor" />
                <div>
                  <p className="text-sm font-semibold text-gray-900">
                    {pausedNow === 1 ? "1 listing is paused" : `${pausedNow} listings are paused`}
                  </p>
                  <p className="mt-0.5 text-xs text-gray-600 lg:text-sm">
                    {cap.cap === 1
                      ? `Your ${cap.planName} plan allows 1 listing. Paused listings are hidden from buyers, not deleted.`
                      : `Your ${cap.planName} plan allows ${cap.cap} listings. Paused listings are hidden from buyers, not deleted.`}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {cap.cap > 0 && (
                  <button
                    onClick={() => setPicker("swap")}
                    className="rounded-lg border border-brand-vendor px-3 py-2 text-xs font-semibold text-brand-vendor transition-colors hover:bg-blue-100 lg:text-sm"
                  >
                    Choose which are live
                  </button>
                )}
                <Link to="/subscription" className="rounded-lg bg-brand-vendor px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-vendor/90 lg:text-sm">
                  Upgrade plan
                </Link>
              </div>
            </motion.div>
          ) : user && cap?.next ? (
            <motion.div
              variants={section} role="status" data-testid="listings-cap-banner" data-state="next"
              className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-3">
                <PauseCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                <div>
                  <p className="text-sm font-semibold text-gray-900">
                    {cap.next.reason === "downgrade"
                      ? `Your plan changes to ${cap.next.planName} on ${DAY.format(new Date(cap.next.at))}`
                      : "Your plan is about to end"}
                  </p>
                  <p className="mt-0.5 text-xs text-gray-600 lg:text-sm">
                    {cap.next.reason === "downgrade"
                      ? `${cap.next.planName} allows ${cap.next.cap} listings and you have ${cap.active}. Choose which stay live, or the most viewed ones will.`
                      : `If it isn't renewed by ${DAY.format(new Date(cap.next.at))}, your account moves to the Free plan, which allows ${cap.next.cap} listings. You have ${cap.active}. Choose which stay live, or the most viewed ones will.`}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  onClick={() => setPicker("keep")}
                  className="rounded-lg border border-amber-600 px-3 py-2 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-100 lg:text-sm"
                >
                  Choose listings
                </button>
                {cap.next.reason === "plan_end" && (
                  <Link to="/subscription" className="rounded-lg bg-brand-vendor px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-vendor/90 lg:text-sm">
                    Renew plan
                  </Link>
                )}
              </div>
            </motion.div>
          ) : null}

          {/* ── Search + Filter ── */}
          <motion.div
            variants={section}
            className="bg-white rounded-xl border border-gray-200 p-3 space-y-2.5 lg:flex lg:items-center lg:gap-3 lg:space-y-0"
          >
            <div className="flex items-center gap-2 bg-gray-50 rounded-lg px-3 py-2 border border-gray-200 lg:flex-1">
              <Search className="w-4 h-4 text-gray-400 shrink-0" />
              <input
                ref={searchBox}
                type="text"
                placeholder="Search products..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="flex-1 text-sm text-gray-700 bg-transparent focus:outline-none placeholder-gray-500"
              />
              {search && (
                <button onClick={() => setSearch("")} aria-label="Clear search" className="text-gray-400 hover:text-gray-600">
                  ✕
                </button>
              )}
            </div>

            <div className="flex gap-2 lg:gap-3 lg:shrink-0">
              {/* Category */}
              <div className="relative flex-1 lg:flex-none lg:w-44">
                <select
                  value={categoryFilter}
                  onChange={e => setCategoryFilter(e.target.value)}
                  aria-label="Filter by category"
                  className="w-full appearance-none bg-white border border-gray-200 rounded-lg px-3 py-2 text-xs font-medium text-gray-700 focus:outline-none focus:border-brand-vendor pr-7 lg:text-sm lg:py-2.5"
                >
                  <option value="all">All Categories</option>
                  {categoryOptions.map((c) => (
                    <option key={c} value={c}>{c === UNCATEGORISED ? "No category" : c}</option>
                  ))}
                </select>
                <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400 pointer-events-none" />
              </div>
              {/* Status */}
              <div className="relative flex-1 lg:flex-none lg:w-44">
                <select
                  value={statusFilter}
                  onChange={e => setStatusFilter(e.target.value)}
                  aria-label="Filter by status"
                  className="w-full appearance-none bg-white border border-gray-200 rounded-lg px-3 py-2 text-xs font-medium text-gray-700 focus:outline-none focus:border-brand-vendor pr-7 lg:text-sm lg:py-2.5"
                >
                  <option value="all">All Status</option>
                  <option value="active">Published</option>
                  <option value="draft">Draft</option>
                  <option value="pending">Pending Review</option>
                  <option value="paused">Paused (plan limit)</option>
                  <option value="out_of_stock">Out of stock</option>
                  <option value="rejected">Rejected</option>
                </select>
                <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400 pointer-events-none" />
              </div>
            </div>
          </motion.div>

          {/* ── Product count ── */}
          <motion.div variants={section} className="flex min-h-[1.25rem] items-center justify-between gap-3 px-1">
            <p className="text-xs lg:text-sm text-gray-500">
              {!user || productsError ? ""
                : isLoading ? "Loading your products…"
                : `${filtered.length} product${filtered.length !== 1 ? "s" : ""}`}
              {/* Counts the whole catalog, so only shown against the unfiltered total. */}
              {!isLoading && user && !filtersActive && pendingCount > 0 && (
                <span className="hidden lg:inline text-gray-400"> · {pendingCount} awaiting review</span>
              )}
            </p>
            {filtersActive && !isLoading && (
              <button
                onClick={clearFilters}
                className="text-xs lg:text-sm font-semibold text-brand-vendor hover:underline shrink-0"
              >
                Clear filters
              </button>
            )}
          </motion.div>

          {/* ── Product list ──
              Each branch below resolves after the page's entry stagger has already
              run, so it carries its own initial/animate and a distinct key. Sharing
              a key would let React reuse one DOM node across branches, which leaves
              Framer Motion holding the previous branch's resolved variant. */}
          {!user ? (
            <motion.div key="signed-out" variants={reduced ? {} : section} initial="hidden" animate="show">
              <StatePanel
                icon={LogIn}
                title="You're signed out"
                body="Sign in with your vendor account to add products and manage the ones you've already listed."
              >
                <Link to="/login">
                  <motion.button whileTap={TAP} transition={TAP_T} className="mt-3 text-brand-vendor text-sm font-semibold hover:underline">
                    Sign in
                  </motion.button>
                </Link>
              </StatePanel>
            </motion.div>
          ) : isLoading ? (
            <motion.div key="loading" variants={reduced ? {} : section} initial="hidden" animate="show" className="space-y-2.5 lg:space-y-2">
              {[0, 1, 2].map(i => <RowSkeleton key={i} />)}
            </motion.div>
          ) : productsError ? (
            // A failed read is never "your catalog is empty" (SH-062): that invited a seller with listings to upload
            // them again and hit the plan's limit.
            <motion.div key="error" variants={reduced ? {} : section} initial="hidden" animate="show">
              <StatePanel
                icon={AlertTriangle}
                title="Your products couldn't be loaded"
                body={`Nothing is lost: your listings are still there. ${errorMessage(productsError)}`}
              >
                <motion.button
                  whileTap={TAP}
                  transition={TAP_T}
                  onClick={() => void refetchProducts()}
                  disabled={isFetching}
                  className="mt-3 text-brand-vendor text-sm font-semibold hover:underline disabled:opacity-60"
                >
                  {isFetching ? "Trying again…" : "Try again"}
                </motion.button>
              </StatePanel>
            </motion.div>
          ) : filtered.length === 0 ? (
            <motion.div key="empty" variants={reduced ? {} : section} initial="hidden" animate="show">
              {filtersActive ? (
                <StatePanel
                  icon={SearchX}
                  title="No products match these filters"
                  body="Try a different search term, or reset the category and status filters to see your full catalog."
                >
                  <motion.button
                    whileTap={TAP}
                    transition={TAP_T}
                    onClick={clearFilters}
                    className="mt-3 text-brand-vendor text-sm font-semibold hover:underline"
                  >
                    Clear filters
                  </motion.button>
                </StatePanel>
              ) : (
                <StatePanel
                  icon={PackageOpen}
                  title="No products yet"
                  body="Your catalog is empty. Upload a product and it goes live once our team reviews it, usually within 24 to 48 hours."
                >
                  <Link to="/upload" className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-brand-vendor hover:underline">
                    + Upload your first product
                  </Link>
                </StatePanel>
              )}
            </motion.div>
          ) : (
            <motion.div key="list" variants={reduced ? {} : listContainer} initial="hidden" animate="show" className="space-y-2.5 lg:space-y-2">
              {filtered.map(p => (
                <ProductRow
                  key={p.id}
                  product={p}
                  onDelete={(id) => setDeleting(filtered.find((x) => x.id === id) ?? null)}
                  onDuplicate={handleDuplicate}
                  onStock={handleStock}
                />
              ))}
            </motion.div>
          )}

        </motion.div>

        <AlertDialog open={deleting !== null} onOpenChange={(open) => { if (!open) setDeleting(null); }}>
          <AlertDialogContent className="max-w-sm rounded-2xl">
            <AlertDialogHeader>
              <AlertDialogTitle>Delete this listing?</AlertDialogTitle>
              <AlertDialogDescription>
                <span data-no-translate className="font-semibold text-foreground">{deleting?.name}</span> and its photos and
                PDFs are deleted for good. Buyers' requests about it keep their details.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                className="bg-red-600 text-white hover:bg-red-700"
                onClick={() => { if (deleting) void handleDelete(deleting.id); setDeleting(null); }}
              >
                Delete
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <LiveListingsDialog
          open={picker !== null}
          mode={picker ?? "swap"}
          limit={pickerLimit}
          planName={picker === "keep" ? cap?.next?.planName ?? "" : cap?.planName ?? ""}
          products={products.filter((p) => !p.outOfStock)}
          initialIds={pickerIds}
          onClose={() => setPicker(null)}
          onSaved={(res) => {
            setPicker(null);
            refresh();
            if (res.mode === "keep") {
              toast.success("Your choice is saved", { description: "These listings stay live when your plan changes. You can change them until then." });
            } else {
              toast.success("Your live listings are updated", {
                description: res.resumed > 0 ? "A listing you edited while it was paused goes through review first." : undefined,
              });
            }
          }}
        />

      </div>
    </DashboardLayout>
  );
};

export default Products;
