import { useRef } from "react";
import { FileText, Image as ImageIcon, Paperclip, X } from "lucide-react";
import { toast } from "@/lib/toast";
import { QUOTE_FILE_ACCEPT, quoteFileProblem, quoteFileUrl, type QuoteFormState } from "@/lib/quoteFiles";


const INPUT =
  "w-full rounded-lg border border-gray-200 px-2.5 py-2 text-sm transition-colors focus:outline-none focus:border-brand-vendor focus:ring-1 focus:ring-brand-vendor/20";
const LABEL = "mb-1 block text-xs font-semibold text-gray-700";

/**
 * The quote form's boxes, shared by Leads and direct requests (Mitra, 2026-12-23, seller suggestion 8). Each box has a
 * label above it, which stays while the seller types (the grey hint inside used to be the only name, and went as soon
 * as they typed), and a photo or PDF can go with the quote. The hints stay as examples.
 */
export function QuoteFormFields({ id, form, setForm }: {
  id: string;
  form: QuoteFormState;
  setForm: (update: (f: QuoteFormState) => QuoteFormState) => void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const pick = (file: File | undefined) => {
    if (!file) return;
    const problem = quoteFileProblem(file);
    if (problem) { toast.error(problem); return; }
    setForm((f) => ({ ...f, file }));
  };
  return (
    <>
      {/* Bottom-aligned: "Minimum order (optional)" takes two lines on a phone, and the boxes stood at two heights. */}
      <div className="grid grid-cols-2 items-end gap-2">
        <div>
          <label htmlFor={`${id}-price`} className={LABEL}>Price per unit (₹)</label>
          <input id={`${id}-price`} className={INPUT} inputMode="decimal" placeholder="Price / unit (₹)" value={form.price}
            onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))} />
        </div>
        <div>
          <label htmlFor={`${id}-moq`} className={LABEL}>Minimum order (optional)</label>
          <input id={`${id}-moq`} className={INPUT} inputMode="numeric" placeholder="MOQ" value={form.moq}
            onChange={(e) => setForm((f) => ({ ...f, moq: e.target.value }))} />
        </div>
      </div>
      <div>
        <label htmlFor={`${id}-lead`} className={LABEL}>Delivery time (optional)</label>
        <input id={`${id}-lead`} className={INPUT} placeholder="Lead time (e.g. 20 days)" value={form.leadTime}
          onChange={(e) => setForm((f) => ({ ...f, leadTime: e.target.value }))} />
      </div>
      <div>
        <label htmlFor={`${id}-comment`} className={LABEL}>Message to the buyer (optional)</label>
        <textarea id={`${id}-comment`} className={INPUT} rows={2} placeholder="Comment (optional)" value={form.comment}
          onChange={(e) => setForm((f) => ({ ...f, comment: e.target.value }))} />
      </div>
      <div>
        <span className={LABEL}>Photo or PDF (optional)</span>
        <input ref={fileInput} type="file" accept={QUOTE_FILE_ACCEPT} className="sr-only" aria-label="Add a photo or PDF to the quote"
          onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
        {form.file ? (
          <div className="flex items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-2 text-sm text-gray-800">
            {form.file.type === "application/pdf" ? <FileText className="h-4 w-4 shrink-0 text-gray-500" /> : <ImageIcon className="h-4 w-4 shrink-0 text-gray-500" />}
            <span className="min-w-0 flex-1 truncate">{form.file.name}</span>
            <button type="button" onClick={() => setForm((f) => ({ ...f, file: null }))} aria-label="Remove the file"
              className="rounded p-1 text-gray-500 hover:bg-gray-200">
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => fileInput.current?.click()}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-dashed border-gray-300 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50">
            <Paperclip className="h-4 w-4" /> Add a photo or PDF
          </button>
        )}
        <p className="mt-1 text-xs text-gray-500">A sample photo, a shade card or a price list. Up to 10 MB.</p>
      </div>
    </>
  );
}

/** Opens a quote's file in a new tab through a short-lived address. */
export function QuoteFileButton({ path, name, className }: { path: string; name: string | null; className?: string }) {
  const open = async () => {
    // Opened at once, filled in once the address is ready: a tab opened after an await is blocked as a pop-up.
    const tab = window.open("", "_blank");
    try {
      const url = await quoteFileUrl(path);
      if (tab) { tab.opener = null; tab.location.href = url; } else window.location.href = url;
    } catch {
      tab?.close();
      toast.error("The file couldn't be opened", { description: "Please try again in a minute." });
    }
  };
  const pdf = /\.pdf$/i.test(path);
  return (
    <button type="button" onClick={() => void open()}
      className={className ?? "inline-flex max-w-full items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-gray-800 hover:bg-gray-50"}>
      {pdf ? <FileText className="h-4 w-4 shrink-0 text-gray-500" /> : <ImageIcon className="h-4 w-4 shrink-0 text-gray-500" />}
      <span className="truncate">{name || (pdf ? "Attached PDF" : "Attached photo")}</span>
    </button>
  );
}
