import { Link } from "react-router-dom";
import { AlertCircle, AlertTriangle, Building2, ChevronRight, Clock, FileSignature, FileText, Package, PauseCircle, Upload } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { SellerHomeReview } from "@/lib/queries/sellerHome";

interface Row {
  key: string;
  label: string;
  href: string;
  Icon: LucideIcon;
  /** Something the seller has to do, rather than something Cosora is doing. */
  action: boolean;
}

/** What still stands between this seller and selling, in the order it matters. Empty when nothing does. */
export function gettingStartedRows(r: SellerHomeReview): Row[] {
  const rows: Row[] = [];
  const status = r.registrationStatus;
  if (status === "none") rows.push({ key: "finish", label: "Finish your seller registration", href: "/onboarding", Icon: AlertCircle, action: true });
  else if (status === "rejected") rows.push({ key: "rejected", label: "Your seller registration needs changes", href: "/onboarding", Icon: AlertCircle, action: true });
  // Waiting on documents the seller hasn't sent is said by <DocumentsMissingAlert>, not as Cosora's wait.
  else if (status === "pending" && r.documentsMissing === 0) rows.push({ key: "pending", label: "Your registration is waiting for Cosora's approval", href: "/kyc", Icon: Clock, action: false });
  else if (status === "registered" && !r.contractSigned) rows.push({ key: "sign", label: "Sign the Supplier Agreement", href: "/kyc", Icon: FileSignature, action: true });
  if (r.documentsRejected > 0) rows.push({ key: "doc-rejected", label: "A document needs replacing", href: "/kyc", Icon: AlertCircle, action: true });
  // While some are still missing (<DocumentsMissingAlert>, right above), it counts the ones Cosora has: "Your documents
  // are being checked" read as if nothing were left to send (2026-12-23).
  if (r.documentsPending > 0) rows.push({
    key: "docs", href: "/kyc", Icon: FileText, action: false,
    label: r.documentsMissing === 0 ? "Your documents are being checked (usually 3–5 days)"
      : r.documentsPending === 1 ? "1 document is being checked (usually 3–5 days)"
      : `${r.documentsPending} documents are being checked (usually 3–5 days)`,
  });
  // Sent back or paused, said here with where to deal with it (review L-77: Seller Home showed neither).
  if (r.productsRejected === 1) rows.push({ key: "rejected-listings", label: "1 listing needs changes. See Cosora's reason", href: "/products?status=rejected", Icon: AlertCircle, action: true });
  else if (r.productsRejected > 1) rows.push({ key: "rejected-listings", label: `${r.productsRejected} listings need changes. See Cosora's reasons`, href: "/products?status=rejected", Icon: AlertCircle, action: true });
  // Removed by Cosora: said apart from "needs changes", because editing won't bring it back (code review).
  if (r.productsRemoved === 1) rows.push({ key: "removed-listings", label: "1 listing was removed by Cosora. See why", href: "/products?status=rejected", Icon: AlertCircle, action: false });
  else if (r.productsRemoved > 1) rows.push({ key: "removed-listings", label: `${r.productsRemoved} listings were removed by Cosora. See why`, href: "/products?status=rejected", Icon: AlertCircle, action: false });
  if (r.productsPaused === 1) rows.push({ key: "paused-listings", label: "1 listing is paused: it's over your plan's limit", href: "/products?status=paused", Icon: PauseCircle, action: true });
  else if (r.productsPaused > 1) rows.push({ key: "paused-listings", label: `${r.productsPaused} listings are paused: they're over your plan's limit`, href: "/products?status=paused", Icon: PauseCircle, action: true });
  if (r.productsInReview === 1) rows.push({ key: "listings", label: "1 listing waiting for review (24–48 hours)", href: "/products", Icon: Package, action: false });
  else if (r.productsInReview > 1) rows.push({ key: "listings", label: `${r.productsInReview} listings waiting for review (24–48 hours)`, href: "/products", Icon: Package, action: false });
  if (r.premisesInReview > 0) rows.push({ key: "premises", label: "Premises photos waiting for review", href: "/business-profile?focus=office-pictures", Icon: Building2, action: false });
  return rows;
}

/**
 * The first thing a new seller sees on Seller Home (SH-001, SH-002): what they still have to do (sign the agreement,
 * replace a document, finish registering) and what Cosora is reviewing, each linked to where it's dealt with. The
 * unsigned-agreement prompt lives here and on the publishing pages, not on every seller page (Mitra, 2026-11-15).
 */
export function GettingStartedCard({ review }: { review: SellerHomeReview }) {
  const rows = gettingStartedRows(review);
  if (rows.length === 0) return null;
  return (
    <div data-testid="getting-started" className="rounded-2xl border border-brand-vendor/20 bg-gradient-to-br from-brand-vendor/[0.07] to-white p-4 shadow-[0_12px_28px_-22px_rgb(var(--brand-vendor)/0.6)] lg:p-5">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Getting started</p>
      <ul className="mt-2 divide-y divide-brand-vendor/10">
        {rows.map(({ key, label, href, Icon, action }) => (
          <li key={key}>
            <Link to={href} className="flex items-center gap-3 py-2.5 text-sm hover:underline">
              <Icon className={`h-4 w-4 shrink-0 ${action ? "text-destructive" : "text-brand-vendor"}`} />
              <span className={`min-w-0 flex-1 ${action ? "font-semibold text-foreground" : "text-foreground"}`}>{label}</span>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Seller Home's alert for a seller whose required documents aren't on file (Mitra, 2026-12-08): skipped at
 * registration, or registered before they were asked for. It stays until each one has a row on /kyc; a document in
 * review or rejected is the Getting started card's to say. Nothing is blocked by it, except what already needs an
 * approved document (paid ad campaigns; an overseas seller's approval).
 */
export function DocumentsMissingAlert({ review }: { review: SellerHomeReview }) {
  const n = review.documentsMissing;
  if (n <= 0) return null;
  const pending = review.registrationStatus === "pending";
  return (
    <div role="alert" data-testid="documents-missing"
      className="flex flex-col gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 sm:flex-row sm:items-center lg:p-5">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100">
        <AlertTriangle className="h-5 w-5 text-amber-700" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-foreground">
          {n === 1 ? "1 business document is missing" : `${n} business documents are missing`}
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {pending
            ? "Cosora approves your registration once you've uploaded them and they're checked (usually 3–5 days)."
            : "Upload them so Cosora can verify your business (usually 3–5 days). Paid ad campaigns need them approved."}
        </p>
      </div>
      <Link to="/kyc"
        className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-full bg-brand-vendor px-4 text-sm font-semibold text-white hover:bg-brand-vendor-deep">
        <Upload className="h-4 w-4" /> Upload documents
      </Link>
    </div>
  );
}
