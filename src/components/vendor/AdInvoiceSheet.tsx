import type { AdInvoice } from "@/lib/queries/vendorPayments";

// ─────────────────────────────────────────────────────────────
// The document for an ad purchase (2026-12-06; public.ad_invoices, migration 20261206100000), as
// /my-payments/receipt/:orderId shows and prints it. ENGLISH ONLY, like the plans' InvoiceSheet (Mitra, 2026-10-08):
// marked data-no-translate, and scripts/i18n-coverage-check.mjs skips this file.
//
// It shows what was frozen when the order was paid (Cosora's billing details, the seller's details, place of supply,
// the CGST + SGST or IGST split, SAC), never today's profile. GST is on top of the price (Mitra, 2026-12-06). The title
// says what the document is: a tax invoice, a payment receipt (paid before Cosora's billing details were set), or a
// test document that took no money.
// ─────────────────────────────────────────────────────────────

const TITLES = { tax_invoice: "TAX INVOICE", receipt: "PAYMENT RECEIPT", test: "TEST DOCUMENT", demo: "DEMO DOCUMENT" } as const;
const NOTICES = {
  tax_invoice: null,
  receipt: "Payment receipt. This is not a GST tax invoice.",
  test: "Issued in Razorpay test mode: no money was taken. Not a tax invoice.",
  demo: "Demo checkout: no payment was taken. Not a tax invoice.",
} as const;

/** Display names for the placement ids stored in the order spec. */
const PLACEMENT_LABELS: Record<string, string> = {
  openListing: "Open Listing", searchListing: "Search Listing", featuredProduct: "Featured Product",
  storePromotion: "Store Promotion", directBroadcast: "Direct Broadcast", wholesalerPick: "Wholesaler Pick",
  brandAd: "Brand Ad", websiteBanner: "Website Banner", mobileBanner: "Mobile Banner", webMobileCombo: "Web + Mobile Combo",
  fbInsta: "Facebook / Instagram", googleProduct: "Google Product", socialCombo: "Social Combo",
  trustedSeal: "Trusted Seal", verifiedCertificate: "Verified Certificate",
};

const fmtDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }) : "—";
const INR = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const paise = (p: number) => INR.format(p / 100);

export function AdInvoiceSheet({ invoice, status }: { invoice: AdInvoice; status: string }) {
  const doc = invoice.documentType;
  const notice = NOTICES[doc];
  const s = invoice.supplier;
  const r = invoice.recipient;
  const l = invoice.lines;
  const outsideIndia = !invoice.placeOfSupply && Boolean(r?.country_code && r.country_code !== "IN");
  const posLabel = outsideIndia ? `Outside India${r?.country ? ` (${r.country})` : ""}` : invoice.placeOfSupply
    ? r?.state_code === invoice.placeOfSupply && r?.state ? `${r.state}${r.gst_state_code ? ` (${r.gst_state_code})` : ""}` : invoice.placeOfSupply
    : null;
  const placements = l.placements ?? [];
  const basis = [
    l.days ? `${l.days} day${l.days === 1 ? "" : "s"}` : null,
    l.products ? `${l.products} product${l.products === 1 ? "" : "s"}` : null,
    l.messages ? `${l.messages} messages` : null,
  ].filter(Boolean).join(" · ");
  const inter = invoice.supplyType === "inter" || invoice.igstPaise > 0;

  return (
    <div lang="en" data-no-translate
      className="mx-auto max-w-2xl rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8 print:border-0 print:shadow-none">
      {/* As on the plan invoice: side by side from sm, so the number never hangs in the middle (2026-12-23). */}
      <div className="flex flex-col gap-4 border-b border-border pb-6 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wider text-brand-vendor">Cosora</p>
          <h1 className="mt-0.5 text-xl font-bold text-foreground" data-testid="invoice-title">{TITLES[doc]}</h1>
          {notice && <p className="mt-2 text-sm font-semibold text-amber-700" data-testid="invoice-notice">{notice}</p>}
        </div>
        <div className="sm:shrink-0 sm:text-right">
          <p className="font-mono text-base font-bold text-foreground">{invoice.invoiceNumber}</p>
          <p className="text-sm text-muted-foreground">Issued: <span className="text-foreground">{fmtDate(invoice.createdAt)}</span></p>
          <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${status === "refunded" ? "bg-amber-500/10 text-amber-700" : "bg-green-500/10 text-green-700"}`}>
            {status === "refunded" ? "Refunded" : "Paid"}
          </span>
        </div>
      </div>

      <div className="grid gap-6 py-6 sm:grid-cols-2">
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">From</p>
          {s ? (
            <div>
              <p className="text-sm font-semibold text-foreground">{s.legal_name}</p>
              {s.trade_name && s.trade_name !== s.legal_name && <p className="text-sm text-muted-foreground">({s.trade_name})</p>}
              {s.address && <p className="text-sm text-muted-foreground">{s.address}</p>}
              <p className="text-sm text-muted-foreground">{[s.city, s.state_name, s.postal_code].filter(Boolean).join(", ")}</p>
              {s.gstin && <p className="mt-1 text-sm text-muted-foreground">GSTIN: {s.gstin}</p>}
              {s.pan && <p className="text-sm text-muted-foreground">PAN: {s.pan}</p>}
            </div>
          ) : (
            <p className="text-sm font-semibold text-foreground">Cosora</p>
          )}
        </div>
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Billed to</p>
          {r && (
            <div data-testid="invoice-recipient">
              <p className="text-sm font-semibold text-foreground">{r.name}</p>
              {r.address && <p className="text-sm text-muted-foreground">{r.address}</p>}
              <p className="text-sm text-muted-foreground">{[r.city, r.state, r.postal_code].filter(Boolean).join(", ")}</p>
              {r.gst_state_code && <p className="text-sm text-muted-foreground">State code: {r.gst_state_code}</p>}
              <p className="mt-1 text-sm text-muted-foreground">Recipient GSTIN: {r.gstin ?? "not registered"}</p>
            </div>
          )}
        </div>
      </div>

      <dl className="grid grid-cols-[minmax(0,7.5rem)_1fr] gap-x-4 sm:grid-cols-[minmax(0,11rem)_1fr] gap-y-1.5 border-t border-border py-4 text-sm">
        {posLabel && (<><dt className="text-muted-foreground">Place of supply</dt><dd className="text-foreground">{posLabel}</dd></>)}
        {doc === "tax_invoice" && (
          <>
            <dt className="text-muted-foreground">Supply</dt>
            <dd className="text-foreground">{inter ? "Inter-state (IGST)" : "Intra-state (CGST + SGST)"}</dd>
            <dt className="text-muted-foreground">Tax payable on reverse charge</dt>
            <dd className="text-foreground">No</dd>
          </>
        )}
        {invoice.sacCode && (<><dt className="text-muted-foreground">SAC</dt><dd className="font-mono text-foreground">{invoice.sacCode}</dd></>)}
        <dt className="text-muted-foreground">Order</dt>
        <dd className="break-all font-mono text-foreground">{invoice.orderId}</dd>
      </dl>

      <table className="w-full border-t border-border">
        <thead>
          <tr className="border-b border-border">
            <th className="py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">Description</th>
            <th className="py-3 text-right text-xs font-semibold uppercase tracking-wide text-muted-foreground">Amount</th>
          </tr>
        </thead>
        <tbody>
          <tr className="border-b border-border">
            <td className="py-3 text-sm text-foreground">
              {/* A badge alone isn't advertising: the bill names it (vendor check 2026-12-23). */}
              <span className="block">
                {placements.length > 0 && placements.every((p) => p === "trustedSeal" || p === "verifiedCertificate")
                  ? placements.map((p) => (p === "verifiedCertificate" ? "Cosora Verified Certificate" : "Trusted Seal")).join(" + ")
                  : `Advertising on Cosora${l.campaign ? `: ${l.campaign}` : ""}`}
              </span>
              {placements.length > 0 && (
                <span className="block text-xs text-muted-foreground">{placements.map((p) => PLACEMENT_LABELS[p] ?? p).join(", ")}</span>
              )}
              {basis && <span className="block text-xs text-muted-foreground">{basis}</span>}
            </td>
            <td className="py-3 text-right text-sm text-foreground">{paise(invoice.grossPaise)}</td>
          </tr>
          {invoice.discountPaise > 0 && (
            <tr className="border-b border-border">
              <td className="py-3 text-sm text-muted-foreground">
                <span>Discount</span>
                {invoice.discountCode && <span className="ml-1.5 font-mono text-xs">{invoice.discountCode}</span>}
              </td>
              <td className="py-3 text-right text-sm text-muted-foreground">−{paise(invoice.discountPaise)}</td>
            </tr>
          )}
          <tr className="border-b border-border">
            <td className="py-3 text-sm text-foreground">Taxable value</td>
            <td className="py-3 text-right text-sm text-foreground">{paise(invoice.taxablePaise)}</td>
          </tr>
          {inter ? (
            <tr className="border-b border-border" data-testid="gst-igst">
              <td className="py-3 text-sm text-muted-foreground">IGST (18%)</td>
              <td className="py-3 text-right text-sm text-muted-foreground">{paise(invoice.igstPaise)}</td>
            </tr>
          ) : (
            <>
              <tr className="border-b border-border" data-testid="gst-cgst">
                <td className="py-3 text-sm text-muted-foreground">CGST (9%)</td>
                <td className="py-3 text-right text-sm text-muted-foreground">{paise(invoice.cgstPaise)}</td>
              </tr>
              <tr className="border-b border-border" data-testid="gst-sgst">
                <td className="py-3 text-sm text-muted-foreground">SGST (9%)</td>
                <td className="py-3 text-right text-sm text-muted-foreground">{paise(invoice.sgstPaise)}</td>
              </tr>
            </>
          )}
          <tr>
            <td className="py-4 text-base font-bold text-foreground">Total</td>
            <td className="py-4 text-right text-base font-bold text-foreground" data-testid="invoice-total">{paise(invoice.totalPaise)}</td>
          </tr>
        </tbody>
      </table>

      {invoice.creditNotes.length > 0 && (
        <div className="mt-4 rounded-lg border border-border bg-muted/30 p-3 text-sm" data-testid="invoice-credit-notes">
          <p className="font-semibold text-foreground">Credit notes</p>
          {invoice.creditNotes.map((n) => (
            <p key={n.number} className="text-muted-foreground">
              <span className="font-mono">{n.number}</span>, {fmtDate(n.createdAt)}: {paise(n.totalPaise)} refunded
            </p>
          ))}
        </div>
      )}

      <p className="mt-6 border-t border-border pt-4 text-center text-xs text-muted-foreground">
        {doc === "tax_invoice" ? (
          <>
            <span className="block">This is a computer-generated invoice.</span>
            {s?.legal_name && <span className="block">{`For ${s.legal_name}: authorised signatory.`}</span>}
          </>
        ) : notice}
      </p>
    </div>
  );
}
