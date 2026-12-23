import { useDisplayCurrency } from "@/contexts/DisplayCurrencyContext";
import {
  BadgeCheck, Star, MapPin, Clock, IndianRupee, Package, FlaskConical,
  MessageCircle, Phone, Eye, X, Star as StarIcon, Check,
} from "lucide-react";
import { fmtMoney, samplingText, type QuoteStatus, type VendorQuote } from "@/lib/quotesData";
import { cn } from "@/lib/utils";
import { quoteRatingText } from "@/lib/quotesData";
import { QuoteFileButton } from "@/components/vendor/QuoteFormFields";

const STATUS_STYLES: Record<QuoteStatus, { label: string; cls: string }> = {
  pending: { label: "Pending", cls: "bg-blue-50 text-blue-600" },
  shortlisted: { label: "Shortlisted", cls: "bg-amber-50 text-amber-600" },
  accepted: { label: "Accepted", cls: "bg-emerald-50 text-emerald-600" },
  rejected: { label: "Rejected", cls: "bg-red-50 text-red-500" },
};

function StatCell({ icon: Icon, label, value }: { icon: typeof Package; label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="inline-flex items-center gap-1 text-[10px] text-gray-400">
        <Icon className="w-3 h-3" /> {label}
      </span>
      <span className="text-sm font-bold text-gray-900">{value}</span>
    </div>
  );
}

interface Props {
  quote: VendorQuote;
  forProduct: string;
  compareMode: boolean;
  selected: boolean;
  onToggleSelect: () => void;
  onChat: () => void;
  onCall: () => void;
  onDetails: () => void;
  onStatus: (status: QuoteStatus) => void;
}

export default function ReceivedQuoteCard({
  quote: q, forProduct, compareMode, selected, onToggleSelect, onChat, onCall, onDetails, onStatus,
}: Props) {
  const { showBoth } = useDisplayCurrency();
  const status = STATUS_STYLES[q.status];

  return (
    <div data-testid="received-quote" className={cn(
      "rounded-2xl border bg-white p-4 transition-colors",
      compareMode && selected ? "border-brand-buyer ring-1 ring-brand-buyer" : "border-gray-200"
    )}>
      {/* Header */}
      <div className="flex items-start gap-3">
        {compareMode && (
          <button
            onClick={onToggleSelect}
            aria-label={selected ? "Deselect" : "Select for comparison"}
            className={cn(
              "mt-0.5 w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 transition-colors",
              selected ? "bg-brand-buyer border-brand-buyer" : "border-gray-300"
            )}
          >
            {selected && <Check className="w-3 h-3 text-white" strokeWidth={3} />}
          </button>
        )}
        <div className="w-11 h-11 rounded-full bg-brand-vendor text-white flex items-center justify-center text-sm font-bold shrink-0">
          {q.vendorInitials}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h3 className="text-sm font-bold text-gray-900 truncate">{q.vendorName}</h3>
          </div>
          {q.verified && (
            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 font-medium">
              <BadgeCheck className="w-3.5 h-3.5" /> Verified
            </span>
          )}
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-0.5 text-[11px] text-gray-500">
            <span className="inline-flex items-center gap-0.5 text-gray-700 font-semibold">
              {q.rating > 0 && <Star className="w-3 h-3 text-yellow-400 fill-yellow-400" />} {quoteRatingText(q)}
            </span>
            <span className="inline-flex items-center gap-0.5"><MapPin className="w-3 h-3" /> {q.location}</span>
            {q.responseTime !== "—" && (
              <span className="inline-flex items-center gap-0.5"><Clock className="w-3 h-3" /> {q.responseTime}</span>
            )}
          </div>
        </div>
      </div>

      {/* Talking to the seller comes first, above the terms (Mitra, 2026-12-22: "place the cta higher"). */}
      <div className="mt-3 flex items-center gap-2">
        <button onClick={onChat} className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg bg-brand-buyer px-2 text-sm font-bold text-white transition-colors hover:bg-brand-buyer/90">
          <MessageCircle className="w-4 h-4" /> Chat
        </button>
        <button onClick={onCall} className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border border-brand-buyer px-2 text-sm font-bold text-brand-buyer transition-colors hover:bg-brand-buyer/5">
          <Phone className="w-4 h-4" /> Call
        </button>
      </div>

      {/* For + status */}
      <div className="mt-3 flex items-center justify-between gap-3">
        <p className="min-w-0 text-xs text-gray-500">For: <span data-no-translate className="font-semibold text-gray-800">{forProduct}</span></p>
        <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold", status.cls)}>
          {status.label}
        </span>
      </div>

      {/* Quote grid */}
      <div className="grid grid-cols-2 gap-y-3 gap-x-4 rounded-xl bg-gray-50 p-3 mt-3">
        <StatCell icon={IndianRupee} label="Price per unit" value={showBoth(q.pricePerUnit, fmtMoney(q.currency, q.pricePerUnit), q.currency)} />
        <StatCell icon={Package} label="Minimum order" value={`${q.moq.toLocaleString("en-IN")} units`} />
        <StatCell icon={Clock} label="Delivery time" value={q.leadTime} />
        <StatCell icon={FlaskConical} label="Sampling" value={samplingText(q, showBoth)} />
      </div>

      {/* Comment */}
      {q.comment && (
        <p data-no-translate className="mt-3 rounded-lg bg-blue-50/60 px-3 py-2 text-[11px] leading-relaxed text-gray-600">
          {q.comment}
        </p>
      )}

      {/* The photo or PDF the seller sent with it (2026-12-23). */}
      {q.file && (
        <div className="mt-2" data-no-translate>
          <QuoteFileButton path={q.file.path} name={q.file.name} />
        </div>
      )}

      <button onClick={onDetails} className="mt-3 flex min-h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-gray-200 text-xs font-semibold text-gray-700 hover:border-gray-300 transition-colors">
        <Eye className="w-3.5 h-3.5" /> View Details
      </button>

      {/* Actions by status */}
      {q.status === "pending" && (
        <div className="grid grid-cols-3 gap-2 mt-2.5">
          <button onClick={() => onStatus("rejected")} className="flex items-center justify-center gap-1 rounded-lg bg-red-500 text-white py-2 text-xs font-bold hover:bg-red-600 transition-colors">
            <X className="w-3.5 h-3.5" /> Reject
          </button>
          <button onClick={() => onStatus("shortlisted")} className="flex items-center justify-center gap-1 rounded-lg border border-amber-300 text-amber-600 py-2 text-xs font-bold hover:bg-amber-50 transition-colors">
            <StarIcon className="w-3.5 h-3.5" /> Shortlist
          </button>
          <button onClick={() => onStatus("accepted")} className="flex items-center justify-center gap-1 rounded-lg bg-emerald-600 text-white py-2 text-xs font-bold hover:bg-emerald-700 transition-colors">
            <Check className="w-3.5 h-3.5" /> Accept
          </button>
        </div>
      )}
      {q.status === "shortlisted" && (
        <div className="grid grid-cols-2 gap-2 mt-2.5">
          <button onClick={() => onStatus("rejected")} className="flex items-center justify-center gap-1 rounded-lg bg-red-500 text-white py-2 text-xs font-bold hover:bg-red-600 transition-colors">
            <X className="w-3.5 h-3.5" /> Reject
          </button>
          <button onClick={() => onStatus("accepted")} className="flex items-center justify-center gap-1 rounded-lg bg-emerald-600 text-white py-2 text-xs font-bold hover:bg-emerald-700 transition-colors">
            <Check className="w-3.5 h-3.5" /> Accept Quote
          </button>
        </div>
      )}

      <p className="mt-2.5 text-[11px] text-gray-400">Submitted {q.submittedAgo}</p>
    </div>
  );
}
