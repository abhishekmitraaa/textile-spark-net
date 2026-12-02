import { useEffect, useState } from "react";
import { toast } from "@/lib/toast";
import { errorMessage } from "@/lib/errorMessage";
import { PhoneSheet, PhoneSheetBody, PhoneSheetFooter, PhoneSheetHeader } from "@/components/buyer/PhoneSheet";
import { StarPicker } from "./StarRating";
import { ReviewPhotoPicker, type ReviewPhoto } from "./ReviewPhotoPicker";

/**
 * The one Write-a-Review sheet, shared by every review surface.
 *
 * Replaces four near-identical page-local copies (ProductDetail, VendorProfile,
 * ServiceVendorProfile, FreelancerProfile) that had drifted apart in props,
 * copy and star colours. `allowPhotos` is product-only — `photos` exists on
 * product_reviews and on no other review table.
 */
export function WriteReviewModal({
  open,
  onClose,
  subjectName,
  initialRating = 0,
  initialBody = "",
  initialPhotos,
  allowPhotos = false,
  placeholder = "Share your experience…",
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  subjectName?: string;
  initialRating?: number;
  initialBody?: string;
  initialPhotos?: string[];
  allowPhotos?: boolean;
  placeholder?: string;
  onSubmit: (rating: number, body: string, photos: ReviewPhoto[]) => Promise<void>;
}) {
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState("");
  const [photos, setPhotos] = useState<ReviewPhoto[]>([]);
  const [saving, setSaving] = useState(false);

  // Reset to the incoming values each time the sheet opens, so editing an
  // existing review pre-fills and a fresh one starts blank.
  const seedPhotos = initialPhotos?.join("|") ?? "";
  useEffect(() => {
    if (!open) return;
    setRating(initialRating);
    setBody(initialBody);
    setPhotos(initialPhotos ?? []);
    setSaving(false);
    // seedPhotos keeps the effect stable across a new array identity with the same urls
  }, [open, initialRating, initialBody, seedPhotos]); // eslint-disable-line react-hooks/exhaustive-deps

  const isEdit = initialRating > 0;

  const submit = async () => {
    if (rating === 0) {
      toast.error("Please pick a star rating");
      return;
    }
    setSaving(true);
    try {
      await onSubmit(rating, body, photos);
      toast.success(isEdit ? "Your review has been updated" : "Thanks! Your review has been submitted");
      onClose();
    } catch (e) {
      // errorMessage, not instanceof Error: a database refusal (your own
      // business, a suspended account) is a plain object and its reason matters.
      toast.error(errorMessage(e) || "Could not submit your review");
      setSaving(false);
    }
  };

  return (
    // Above full-screen layers, as it always sat (z-[90]).
    <PhoneSheet
      open={open}
      onOpenChange={(o) => { if (!o) onClose(); }}
      dismissible={!saving}
      aboveFullscreen
      noDescription={!subjectName}
      dialogClassName="sm:rounded-2xl"
    >
      <PhoneSheetHeader
        close
        title={isEdit ? "Edit your review" : "Write a Review"}
        description={subjectName ? <>Rate your experience with {subjectName}</> : undefined}
      />

      <PhoneSheetBody>
        <StarPicker value={rating} onChange={setRating} size="xl" className="mb-4" />

        <textarea
          rows={4}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={placeholder}
          className="w-full resize-none rounded-xl border border-gray-200 px-3 py-2.5 text-sm placeholder:text-gray-400 focus:outline-none focus:border-brand-buyer"
        />

        {allowPhotos && (
          <div className="mt-3">
            <p className="text-xs font-semibold text-gray-500 mb-1.5">Add photos (optional)</p>
            <ReviewPhotoPicker photos={photos} onChange={setPhotos} disabled={saving} />
          </div>
        )}
      </PhoneSheetBody>

      <PhoneSheetFooter>
        <button
          onClick={submit}
          disabled={saving}
          className="w-full rounded-xl bg-brand-buyer hover:bg-brand-buyer/90 disabled:opacity-60 text-white py-3 text-sm font-bold transition-colors"
        >
          {saving ? "Submitting…" : isEdit ? "Update Review" : "Submit Review"}
        </button>
      </PhoneSheetFooter>
    </PhoneSheet>
  );
}
