import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { ArrowLeft, Download, Loader2, Printer } from "lucide-react";
import { toast } from "@/lib/toast";
import { supabase } from "@/lib/supabase";
import { fetchInvoiceById, invoicePdfLink, type SubscriptionInvoice } from "@/lib/queries/subscriptions";
import { fetchBillTo, type BillTo } from "@/lib/queries/vendorStore";
import { InvoiceSheet } from "@/components/vendor/InvoiceSheet";
import LoadFailed from "@/components/LoadFailed";
import { useStepBack } from "@/hooks/useStepBack";
import { useVendorTheme } from "@/hooks/useVendorTheme";
import { errorMessage } from "@/lib/errorMessage";

// ─────────────────────────────────────────────────────────────
// A subscription invoice (/subscription/invoice/:id).
//
// The document is InvoiceSheet, English only (Mitra, 2026-10-08): what was frozen on the
// invoice when it was issued, never today's profile. This page around it is translated as
// usual: the back link, Print, and "Download PDF", which fetches the stored PDF
// (invoice-render, subscriptions P1). Printing the page still works.
//
// Invoices from before 8 Oct 2026 froze nothing, so their "Billed to" is the vendor's
// current details, read through my_vendor_private() (the vendor's own row only).
// ─────────────────────────────────────────────────────────────

export default function InvoiceDetail() {
  useVendorTheme();
  const { id } = useParams<{ id: string }>();
  const [invoice, setInvoice] = useState<SubscriptionInvoice | null>(null);
  const [billTo, setBillTo] = useState<BillTo | null>(null);
  const [planName, setPlanName] = useState<string>("");
  const [loading, setLoading] = useState(true);
  // A read that failed is not "not found" (VS-M1): it says so and offers Try again.
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [downloading, setDownloading] = useState(false);
  // Back to where the invoice was opened from, never a new entry on top of it (VS-M3).
  const back = useStepBack("/subscription");

  useEffect(() => {
    let active = true;
    (async () => {
      if (!id) return;
      setLoading(true);
      setFailed(false);
      let inv: SubscriptionInvoice | null;
      try {
        inv = await fetchInvoiceById(id);
      } catch {
        if (!active) return;
        setFailed(true);
        setLoading(false);
        return;
      }
      if (!active) return;
      setInvoice(inv);
      if (inv) {
        const [vp, { data: plan }] = await Promise.all([
          inv.recipient ? Promise.resolve(null) : fetchBillTo(inv.vendorId).catch(() => null),
          inv.planId
            ? supabase.from("subscription_plans").select("name").eq("id", inv.planId).maybeSingle()
            : Promise.resolve({ data: null }),
        ]);
        if (!active) return;
        setBillTo(vp);
        setPlanName((plan as { name?: string } | null)?.name ?? inv.planId ?? "Subscription");
      }
      setLoading(false);
    })();
    return () => { active = false; };
  }, [id, attempt]);

  const download = async () => {
    if (!invoice) return;
    setDownloading(true);
    try {
      const { url, fileName } = await invoicePdfLink(invoice.id);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      a.rel = "noopener";
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setDownloading(false);
    }
  };

  if (loading) {
    return <div className="flex min-h-screen items-center justify-center bg-muted/30"><Loader2 className="h-6 w-6 animate-spin text-brand-vendor" /></div>;
  }
  if (failed) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-muted/30 p-6 text-center">
        <LoadFailed label="We couldn't load this invoice." onRetry={() => setAttempt((n) => n + 1)} className="py-4 text-center" />
        <button type="button" onClick={back} className="text-sm font-medium text-brand-vendor hover:underline">← Back to Plans & billing</button>
      </div>
    );
  }
  if (!invoice) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-muted/30 p-6 text-center">
        <p className="text-lg font-semibold text-foreground">Invoice not found</p>
        <button type="button" onClick={back} className="text-sm font-medium text-brand-vendor hover:underline">← Back to Plans & billing</button>
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-muted/30 px-4 py-8 print:bg-white print:py-0">
      <style>{`@media print { .no-print { display: none !important; } @page { margin: 16mm; } }`}</style>

      {/* Controls (hidden on print) */}
      <div className="no-print mx-auto mb-4 flex max-w-2xl flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={back} className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> Back to Plans & billing
        </button>
        <div className="flex items-center gap-2">
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-lg border border-brand-border bg-card px-3 py-2 text-sm font-medium text-foreground hover:bg-muted"
          >
            <Printer className="h-4 w-4" /> Print
          </button>
          <button
            onClick={download}
            disabled={downloading}
            className="inline-flex items-center gap-2 rounded-lg bg-brand-vendor px-4 py-2 text-sm font-semibold text-white hover:bg-brand-vendor-deep disabled:opacity-60"
          >
            {downloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Download PDF
          </button>
        </div>
      </div>

      <InvoiceSheet invoice={invoice} planName={planName} legacyBillTo={billTo} />
    </main>
  );
}
