import { ChevronRight, FileText, MessageCircle } from "lucide-react";
import { PhoneSheet, PhoneSheetBody, PhoneSheetHeader } from "@/components/buyer/PhoneSheet";

interface ProductChatOptionsSheetProps {
  isOpen: boolean;
  onClose: () => void;
  /** Existing behaviour: straight into the direct chat thread with the vendor. */
  onChatDirectly: () => void;
  /** Opens the product-scoped Request Quotation form. */
  onRequestQuotation: () => void;
  vendorName: string;
}

const OPTIONS = [
  {
    key: "chat" as const,
    icon: MessageCircle,
    title: "Chat Directly",
    desc: "Open a conversation and ask anything.",
  },
  {
    key: "quote" as const,
    icon: FileText,
    title: "Request Quotation",
    desc: "Send sizes, quantity and budget for this product.",
  },
];

/**
 * Two-way chooser shown when the buyer taps Chat on a product page. A bottom sheet
 * on a phone, a dialog on a wide screen (<PhoneSheet>). The caller wires Back.
 */
export default function ProductChatOptionsSheet({
  isOpen,
  onClose,
  onChatDirectly,
  onRequestQuotation,
  vendorName,
}: ProductChatOptionsSheetProps) {
  return (
    <PhoneSheet
      open={isOpen}
      onOpenChange={(o) => { if (!o) onClose(); }}
      aria-label="How would you like to contact this vendor?"
      dialogClassName="sm:rounded-2xl"
    >
      <PhoneSheetHeader
        close
        title="Contact vendor"
        description={<span className="block truncate">{vendorName}</span>}
        className="border-b border-gray-100 pb-4"
      />

      <PhoneSheetBody className="space-y-2 py-5">
        {OPTIONS.map((o) => (
          <button
            key={o.key}
            onClick={o.key === "chat" ? onChatDirectly : onRequestQuotation}
            className="flex w-full items-center gap-3 rounded-xl border border-gray-200 px-4 py-3.5 text-left transition-colors hover:border-brand-buyer/40 hover:bg-brand-buyer/5 active:scale-[0.99]"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-buyer/10">
              <o.icon className="h-4 w-4 text-brand-buyer" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold text-gray-900">{o.title}</span>
              <span className="block text-xs text-gray-500">{o.desc}</span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-gray-300" />
          </button>
        ))}
      </PhoneSheetBody>
    </PhoneSheet>
  );
}
