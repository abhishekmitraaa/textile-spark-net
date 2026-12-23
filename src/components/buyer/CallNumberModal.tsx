import { toast } from "@/lib/toast";
import { PhoneSheet, PhoneSheetBody, PhoneSheetHeader } from "@/components/buyer/PhoneSheet";
import { Phone, Copy } from "lucide-react";
import { useCallNumber, closeCallNumber } from "@/lib/callStore";
import { displayPhone } from "@/lib/contactPhone";

// Global "here's the number to call" dialog, shown on desktop (where tel: does
// nothing); a bottom sheet where it opens on a touch screen. Mounted once in App.
// Displays the vendor's number big and legible, as a tel: link (works if a
// soft-phone is installed) with a copy button. Back closes it. Buyers and sellers
// both open it, so it wears the colour of the side it is on.
export default function CallNumberModal() {
  const info = useCallNumber();
  const open = info !== null;

  const copy = async () => {
    if (!info) return;
    try {
      await navigator.clipboard.writeText(info.phone);
      toast.success("Number copied");
    } catch {
      /* clipboard unavailable */
    }
  };

  return (
    // Above full-screen layers (z-[90], like the share sheet). Call Now in Video Closeups opens this over the
    // reel (z-[80]); at the default z-50 it opened underneath, and the dialog's pointer lock left every control
    // in the reel dead with nothing visible to close (2026-10-17).
    <PhoneSheet data-testid="call-number" open={open} onOpenChange={(v) => { if (!v) closeCallNumber(); }} aboveFullscreen backCloses dialogClassName="max-w-xs">
      <PhoneSheetHeader close title={<>Call {info?.name ?? "vendor"}</>} description="Dial this number from your phone" />
      <PhoneSheetBody className="pb-5">
        <div className="flex items-center gap-3 rounded-2xl border border-gray-200 bg-gray-50 px-4 py-4">
          <span className="w-10 h-10 rounded-full bg-brand-side/10 flex items-center justify-center shrink-0">
            <Phone className="w-5 h-5 text-brand-side" />
          </span>
          <a
            href={`tel:${(info?.phone ?? "").replace(/[^\d+]/g, "")}`}
            className="flex-1 min-w-0 text-lg font-bold text-gray-900 tabular-nums truncate hover:text-brand-side transition-colors"
          >
            {info ? displayPhone(info.phone) : null}
          </a>
        </div>

        <button
          onClick={copy}
          className="mt-3 w-full flex items-center justify-center gap-2 rounded-xl bg-brand-side hover:bg-brand-side/90 text-white py-3 text-sm font-bold transition-colors"
        >
          <Copy className="w-4 h-4" /> Copy number
        </button>
      </PhoneSheetBody>
    </PhoneSheet>
  );
}
