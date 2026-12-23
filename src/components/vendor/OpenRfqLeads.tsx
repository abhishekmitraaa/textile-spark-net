import { brand } from "@/lib/brand";
import { quotePrice, quoteMoq } from "@/lib/quotePrice";
import { errorMessage } from "@/lib/errorMessage";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { QuoteFormFields } from "@/components/vendor/QuoteFormFields";
import { EMPTY_QUOTE_FORM, quoteFileName, removeQuoteFile, uploadQuoteFile, type QuoteFormState } from "@/lib/quoteFiles";
import { toast } from "@/lib/toast";
import { Link } from "react-router-dom";
import { Send, Check, Loader2, Sparkles, Globe2, Clock, KanbanSquare, MapPin } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { LEADS_PAGE, useOpenRfqs, submitQuote } from "@/lib/queries/rfqs";
import { useNow, timeUntil } from "@/lib/queries/overseas";
import { countryByCode } from "@/data/countries";
import { useLang } from "@/lib/i18n";
import { useVendorEntitlements } from "@/lib/queries/entitlements";
import { trackRequirement, useTrackedRfqIds } from "@/lib/queries/crm";
import RfqThumb from "@/components/RfqThumb";
import { useFocusLead } from "@/lib/useFocusLead";
import { priceText, budgetRangeText } from "@/lib/currency";
import { requirementHeading } from "@/lib/requirementHeading";
import { cdnUrl } from "@/lib/imageCdn";

// ─────────────────────────────────────────────────────────────
// Live buyer RFQs (the real lead pool) with inline quoting, for the vendor
// Leads page. This is the vendor half of the RFQ→quote loop: a buyer's
// PostRequirement shows up here, and the vendor's quote flows back to the
// buyer's My Quotes. Renders nothing when signed-out or when there are no
// open RFQs, so it sits quietly above the existing (mock) leads UI.
//
// The same for every plan (RFQ/leads R2, Mitra 2026-10-02): every vendor sees
// the ranked pool with both match badges, and nothing caps how many leads a
// vendor quotes on. The old lead-cap trigger (enforce_lead_cap) was dropped on 2026-12-05 (VS-D2).
//
// The one exception (subscriptions P7): a requirement from a buyer outside India reaches
// only Gold and VIP vendors, VIP first. The database leaves it out for everyone else; here
// it carries an "Overseas" badge with the buyer's country, and during VIP's head start a
// countdown to when Gold sees it. `overseasOnly` shows just those, for /overseas-leads.
// ─────────────────────────────────────────────────────────────

const BLUE = brand("vendor");

// A lead card shows this many of the buyer's answers; the rest open on request, so a
// requirement with a dozen answers doesn't crowd out the pool (Ranking F1).
const SHOWN_DETAILS = 4;

function LeadDetails({ details }: { details: { label: string; value: string }[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? details : details.slice(0, SHOWN_DETAILS);
  const hidden = details.length - SHOWN_DETAILS;
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-600 lg:text-xs">
      {shown.map((d) => (
        <span key={d.label}>
          <span className="text-gray-400">{d.label}:</span>{" "}
          <span data-no-translate className="font-medium text-gray-700">{d.value}</span>
        </span>
      ))}
      {!all && hidden > 0 && (
        <button type="button" onClick={() => setAll(true)} className="-my-1.5 py-1.5 pr-2 font-semibold text-brand-vendor hover:underline">
          {`+${hidden} more`}
        </button>
      )}
    </div>
  );
}

function OverseasBadge({ code, vipUntil }: { code: string | null; vipUntil: string | null }) {
  const lang = useLang();
  const now = useNow();
  const c = countryByCode(code);
  const name = c ? (lang === "hi" ? c.hi : lang === "gu" ? c.gu : c.name) : null;
  const left = timeUntil(vipUntil, now);
  return (
    <>
      <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-800" data-testid="overseas-badge">
        <Globe2 className="h-3 w-3" aria-hidden /> Overseas{name && <>{" · "}<span data-no-translate>{name}</span></>}
      </span>
      {left && (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800" data-testid="vip-head-start">
          <Clock className="h-3 w-3" aria-hidden /> {`VIP first look: opens to Gold in ${left}`}
        </span>
      )}
    </>
  );
}

export default function OpenRfqLeads({ overseasOnly = false, focusRfqId = null, pageShowsError = false }: {
  overseasOnly?: boolean; focusRfqId?: string | null;
  /** The page shows its own failed-read state with Retry (/leads), so the list doesn't repeat it. */
  pageShowsError?: boolean;
}) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [limit, setLimit] = useState(LEADS_PAGE);
  const leadsQuery = useOpenRfqs(user?.id, limit, { overseasOnly });
  const { isLoading, isError, refetch, isFetching } = leadsQuery;
  const all = leadsQuery.data?.leads ?? [];
  const total = leadsQuery.data?.total ?? 0;
  const rfqs = all;
  // More open requirements than loaded (review M-69): the best-fitting first, the rest on request.
  const hasMore = Boolean(leadsQuery.data?.more) && total > all.length;
  // The CRM (subscriptions P8): a vendor whose plan includes it can track a lead from here.
  const { data: entitlements } = useVendorEntitlements(user?.id);
  const crm = Boolean(entitlements?.features.crm_pipeline);
  const { data: tracked } = useTrackedRfqIds(user?.id, crm);
  const [tracking, setTracking] = useState<string | null>(null);
  const track = async (rfqId: string) => {
    setTracking(rfqId);
    try {
      await trackRequirement(rfqId);
      await qc.invalidateQueries({ queryKey: ["crm"] });
      toast.success("Added to your CRM");
    } catch (e) {
      toast.error("Couldn't add it to your CRM", { description: errorMessage(e) });
    } finally {
      setTracking(null);
    }
  };

  const [openId, setOpenId] = useState<string | null>(null);
  const [form, setForm] = useState<QuoteFormState>(EMPTY_QUOTE_FORM);
  // One form serves every card, so opening another card starts it empty (2026-10-21): terms typed for one
  // buyer used to carry over, one tap from being sent to another.
  const openQuote = (id: string) => {
    if (id !== openId) setForm(EMPTY_QUOTE_FORM);
    setOpenId(id);
  };
  const [busy, setBusy] = useState(false);
  useFocusLead(focusRfqId, rfqs, openQuote);

  if (!user || isLoading) return null;
  // A failed read says so (it showed nothing, as if there were no requirements).
  if (isError && !leadsQuery.data) {
    if (pageShowsError) return null;
    return (
      <div className="bg-white rounded-2xl border border-gray-200 p-4 mb-4 lg:p-5 text-sm text-gray-600">
        <p className="font-semibold text-gray-900">Couldn't load buyer requirements</p>
        <p className="mt-1">Check your connection and try again.</p>
        <button
          onClick={() => void refetch()}
          disabled={isFetching}
          className="mt-3 rounded-lg bg-brand-vendor px-3 py-1.5 text-xs font-bold text-white disabled:opacity-60"
        >
          {isFetching ? "Trying again…" : "Try again"}
        </button>
      </div>
    );
  }
  if (rfqs.length === 0 && !hasMore) return null;

  const submit = async (rfqId: string) => {
    // A price above 0 with at most two decimals, and a whole-number MOQ (SH-081).
    const price = quotePrice(form.price);
    if (price === null) { toast.error("Enter a price per unit above 0, like 450 or 450.75"); return; }
    const moq = quoteMoq(form.moq);
    if (moq === undefined) { toast.error("Enter the minimum order as a whole number, or leave it blank"); return; }
    setBusy(true);
    let filePath: string | null = null;
    try {
      // The photo or PDF goes up first; if the quote then fails, it is taken down again (2026-12-23).
      if (form.file) filePath = await uploadQuoteFile(user.id, rfqId, form.file);
      try {
        await submitQuote(user.id, {
          rfqId, pricePerUnit: price,
          moq,
          leadTime: form.leadTime || null,
          comment: form.comment || null,
          ...(filePath && form.file ? { filePath, fileName: quoteFileName(form.file) } : {}),
        });
      } catch (e) {
        if (filePath) await removeQuoteFile(filePath);
        throw e;
      }
      qc.invalidateQueries({ queryKey: ["rfqs"] });
      qc.invalidateQueries({ queryKey: ["crm"] });   // a quote tracks the lead (P8)
      // Seller Home's counts and the seller's quote list read these (SH-015).
      qc.invalidateQueries({ queryKey: ["vendor_dashboard"] });
      qc.invalidateQueries({ queryKey: ["quotes", "mine"] });
      toast.success("Quote submitted", { description: "The buyer will see it in My Quotes." });
      setOpenId(null);
      setForm(EMPTY_QUOTE_FORM);
    } catch (e) {
      toast.error("Couldn't submit quote", { description: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-gray-200 p-4 mb-4 lg:p-5">
      <div className="flex items-center justify-between gap-2 mb-3 lg:mb-4">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-bold text-gray-900 lg:text-base">{overseasOnly ? "Open to you" : "Buyer requirements"}</h2>
          <span className="rounded-full bg-brand-vendor/10 text-brand-vendor text-[10px] font-bold px-2 py-0.5 lg:text-[11px]">{total} live</span>
        </div>
      </div>

      {/* One column on mobile; two across once there is real width to spend. */}
      <div className="flex flex-col gap-3 min-[1700px]:grid min-[1700px]:grid-cols-2 min-[1700px]:items-start">
        {rfqs.map((r) => (
          <div key={r.id} id={`lead-${r.id}`} className={`scroll-mt-20 rounded-xl border p-3 lg:p-3.5 lg:transition-colors ${r.matched || r.strongMatch ? "border-brand-vendor/40 bg-brand-vendor/[0.03] lg:hover:border-brand-vendor/60" : "border-gray-200 lg:hover:border-gray-300"}`}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                {/* Two distinct claims, deliberately not merged into one badge.
                    "Matches your category" asserts an exact category overlap and
                    has to stay literally true; "Strong match" is the semantic
                    signal — the RFQ text reads like this vendor's catalogue —
                    and says so in its own words rather than borrowing the
                    category badge's. The category badge wins when both hold,
                    being the more specific claim. */}
                {(r.matched || r.strongMatch || r.near || r.overseas) && (
                  <div className="mb-1 flex flex-wrap items-center gap-1.5">
                    {r.matched ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-brand-vendor/10 px-2 py-0.5 text-[10px] font-bold text-brand-vendor">
                        <Sparkles className="h-3 w-3" /> Matches your category
                      </span>
                    ) : r.strongMatch ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-brand-vendor/10 px-2 py-0.5 text-[10px] font-bold text-brand-vendor">
                        <Sparkles className="h-3 w-3" /> Strong match
                      </span>
                    ) : null}
                    {r.near && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-brand-vendor/10 px-2 py-0.5 text-[10px] font-bold text-brand-vendor">
                        <MapPin className="h-3 w-3" /> Near you
                      </span>
                    )}
                    {r.overseas && <OverseasBadge code={r.buyerCountryCode} vipUntil={r.vipUntil} />}
                  </div>
                )}
                <p data-no-translate className="text-sm font-bold text-gray-900 truncate lg:text-[15px]">{requirementHeading(r).name}</p>
                {requirementHeading(r).category && <p className="truncate text-xs text-gray-500">{requirementHeading(r).category}</p>}
                {/* Each fact stays whole: "Closes 30" used to end one line and "Dec" start the next (2026-12-23). */}
                <p className="mt-0.5 flex flex-wrap gap-x-1 text-xs text-gray-500 lg:text-[13px]">
                  {r.units ? <span className="whitespace-nowrap">{`${r.units.toLocaleString("en-IN")} units`} ·</span> : null}
                  {budgetRangeText(r.priceMin, r.priceMax) ? <span className="whitespace-nowrap">{`${budgetRangeText(r.priceMin, r.priceMax)}/unit`} ·</span> : null}
                  <span className="whitespace-nowrap">{r.date}{r.expiresAt ? " ·" : ""}</span>
                  {r.expiresAt ? <span className="whitespace-nowrap">{`Closes ${new Date(r.expiresAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`}</span> : null}
                </p>
                {r.details.length > 0 && <LeadDetails details={r.details} />}
                {/* Every picture the buyer added (2026-10-19: photos 2 to 5 were stored but never shown). */}
                {r.images.length > 1 && (
                  <div className="mt-2 flex gap-1.5 overflow-x-auto scrollbar-hide" data-testid="lead-photos">
                    {r.images.map((src, i) => (
                      <a key={src} href={src} target="_blank" rel="noreferrer" className="shrink-0"
                        aria-label={`Photo ${i + 1} of ${r.images.length}, opens in a new tab`}>
                        <img src={cdnUrl(src)} alt="" loading="lazy" className="h-14 w-14 rounded-lg bg-gray-100 object-cover" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
              <RfqThumb src={r.image} alt={r.productName} className="w-12 h-12 lg:w-14 lg:h-14" />
            </div>

            {r.alreadyQuoted ? (
              <p className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-emerald-600">
                <Check className="w-3.5 h-3.5" /> Quote submitted
              </p>
            ) : openId === r.id ? (
              // Capped on desktop: at full width the inputs stretch to ~1100px
              // on /leads, which reads as a form nobody designed.
              <div className="mt-3 space-y-2 lg:max-w-xl">
                <QuoteFormFields id={`quote-${r.id}`} form={form} setForm={setForm} />
                <div className="flex gap-2">
                  <button onClick={() => setOpenId(null)} className="flex-1 py-2 rounded-lg bg-gray-100 text-gray-600 text-sm font-semibold hover:bg-gray-200 transition-colors">Cancel</button>
                  <button onClick={() => submit(r.id)} disabled={busy} className="flex-1 py-2 rounded-lg text-white text-sm font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-60 transition-opacity hover:opacity-90" style={{ backgroundColor: BLUE }}>
                    {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Send quote
                  </button>
                </div>
              </div>
            ) : (
              <button onClick={() => openQuote(r.id)} className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors hover:bg-brand-vendor/5" style={{ borderColor: BLUE, color: BLUE }}>
                <Send className="w-3.5 h-3.5" /> Send quote
              </button>
            )}
            {crm && openId !== r.id && (
              tracked?.has(r.id) ? (
                <Link to="/crm" className="ml-3 mt-2 inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-gray-600 hover:text-brand-vendor" data-testid="crm-tracked">
                  <KanbanSquare className="h-3.5 w-3.5" /> In your CRM
                </Link>
              ) : (
                <button type="button" onClick={() => track(r.id)} disabled={tracking === r.id} data-testid="crm-track"
                  className="ml-2 mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-bold text-gray-700 transition-colors hover:bg-gray-50 disabled:opacity-50">
                  {tracking === r.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <KanbanSquare className="h-3.5 w-3.5" />} Track in CRM
                </button>
              )
            )}
          </div>
        ))}
      </div>
      {hasMore && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500">
          <span>{overseasOnly
            ? <>Showing the newest {all.length} of {total}</>
            : <>Showing the best {all.length} of {total} open requirements</>}</span>
          <button
            type="button"
            onClick={() => setLimit((n) => n + LEADS_PAGE)}
            disabled={isFetching}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            {isFetching && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Show more
          </button>
        </div>
      )}
    </div>
  );
}
