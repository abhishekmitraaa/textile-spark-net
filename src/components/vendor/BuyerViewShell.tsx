import { useRef, type MouseEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Edit2, Eye } from "lucide-react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { useAuth } from "@/contexts/AuthContext";
import { useMyProducts, type VendorProductRow } from "@/lib/queries/products";
import { toast } from "@/lib/toast";

// Why buyers can't see the listing yet, by its status on Products. Live listings need no note.
const HIDDEN_BECAUSE: Record<Exclude<VendorProductRow["status"], "active">, string> = {
  pending: "Buyers can't see it yet: it's under review (24–48h).",
  draft: "Buyers can't see it yet: it's a draft.",
  paused: "Buyers can't see it yet: it's paused, over your plan's limit.",
  rejected: "Buyers can't see it yet: it needs changes before it can go live.",
};

/**
 * The product page as a buyer sees it, inside the seller side (2026-12-17: a seller wanted to see their listing the
 * way buyers do without switching to the buyer side). The page is the buyer's own (ProductDetail with `preview`),
 * so it can't drift from what buyers get; it counts no view and logs nothing. Its buttons are shown but do nothing
 * here, except the ones that only change what's on screen (photos, tabs, colours, sizes, the specifications), which
 * carry `data-preview-ok`. Sheets and the photo viewer open in a portal, outside this box, and work as usual.
 */
export function BuyerViewShell({ productId, children }: { productId: string | undefined; children: ReactNode }) {
  const { user } = useAuth();
  const { data: mine } = useMyProducts(user?.id);
  const listing = productId ? mine?.find((p) => p.id === productId) : undefined;
  const removed = listing?.moderation?.state === "removed";
  const note = listing
    ? removed
      ? "Buyers can't see it: Cosora removed this listing."
      : listing.moderation?.state === "flagged"
        ? "Buyers can't see it while Cosora reviews it."
        : listing.status !== "active" ? HIDDEN_BECAUSE[listing.status] : null
    : null;
  const pageRef = useRef<HTMLDivElement>(null);

  const holdBuyerActions = (e: MouseEvent<HTMLDivElement>) => {
    const box = pageRef.current;
    const target = e.target as HTMLElement | null;
    if (!box || !target || !box.contains(target)) return;
    const control = target.closest<HTMLElement>("a[href], button, [role='button'], [data-buyer-action]");
    if (!control || !box.contains(control) || control.closest("[data-preview-ok]")) return;
    e.preventDefault();
    e.stopPropagation();
    toast.info("This is a preview", { description: "Buyers can use this on your live listing." });
  };

  return (
    <DashboardLayout>
      <div className="-mx-4 -mt-4 lg:-mx-6 lg:-mt-6">
        <div
          data-testid="buyer-view-banner"
          className="border-b border-brand-vendor/15 bg-white px-4 py-3 lg:px-6"
        >
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2">
            <div className="flex min-w-0 flex-1 items-start gap-2.5">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-vendor/10">
                <Eye className="h-4 w-4 text-brand-vendor" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-gray-900">Buyer view</p>
                <p className="text-xs leading-snug text-gray-500">This is how buyers see this listing. Its buttons don't work here.</p>
                {note && <p className="mt-0.5 text-xs font-medium leading-snug text-amber-700">{note}</p>}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Link
                to="/products"
                className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Products
              </Link>
              {productId && !removed && (
                <Link
                  to={`/upload?id=${productId}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-brand-vendor px-3 py-1.5 text-xs font-semibold text-brand-vendor hover:bg-brand-vendor/5"
                >
                  <Edit2 className="h-3.5 w-3.5" /> Edit
                </Link>
              )}
            </div>
          </div>
        </div>
        <div ref={pageRef} onClickCapture={holdBuyerActions} className="bg-white">
          {children}
        </div>
      </div>
    </DashboardLayout>
  );
}
