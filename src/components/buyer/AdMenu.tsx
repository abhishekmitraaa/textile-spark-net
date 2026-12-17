import { MoreVertical } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { hideAd } from "@/lib/adHides";
import { BUYER_CATEGORY_LABEL } from "@/lib/buyerCategories";
import { errorMessage } from "@/lib/errorMessage";
import { useAdViewer, type ActiveAd } from "@/lib/queries/ads";
import { useFeatureFlag } from "@/lib/queries/featureFlags";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

/** Why this buyer sees this ad, in a sentence. The database decides (ads_for_place()); nothing here guesses. */
function reason(ad: ActiveAd): string {
  const about = ad.whyCategory ? BUYER_CATEGORY_LABEL[ad.whyCategory] ?? ad.whyCategory : null;
  if (ad.why === "activity" && about) return `Because you viewed, saved or asked for something in ${about}.`;
  if (ad.why === "interest" && about) return `Because ${about} is one of your interests.`;
  if (ad.why === "page") return "Because it matches what you're looking at.";
  return "Ads here take turns. This one isn't based on your activity.";
}

/**
 * The ⋯ on an ad: why it is shown, "Not interested", and the way to the personalised ads switch. Put it beside the card's
 * button, never inside it (a tap here must not open the ad or count a click); `className` places it. The tap target is
 * 40 px, the circle you see is smaller. Shown only while ads take turns (`why` is null otherwise).
 */
export default function AdMenu({ ad, className }: { ad: ActiveAd; className?: string }) {
  const viewer = useAdViewer();
  const [open, setOpen] = useState(false);
  const personalised = useFeatureFlag("ad_personalised");
  if (!ad.why) return null;

  const hide = async () => {
    setOpen(false);
    try {
      await hideAd(viewer, ad, true);
      toast.success("You won't see this ad again.", {
        action: {
          label: "Undo",
          onClick: () => void hideAd(viewer, ad, false).catch((e) => toast.error("Couldn't bring the ad back", { description: errorMessage(e) })),
        },
      });
    } catch (e) {
      toast.error("Couldn't hide this ad", { description: errorMessage(e) });
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="About this ad"
          className={cn("group/menu flex h-10 w-10 items-center justify-center", className)}
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/90 text-gray-700 shadow-sm group-hover/menu:bg-white group-focus-visible/menu:ring-2 group-focus-visible/menu:ring-brand-buyer">
            <MoreVertical className="h-3.5 w-3.5" aria-hidden />
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" collisionPadding={12} className="w-64 p-3 text-left">
        <p className="text-sm font-semibold text-gray-900">Why this ad?</p>
        <p className="mt-1 text-xs text-gray-600">{reason(ad)}</p>
        {viewer !== "anon" && (
          <div className="mt-2 flex flex-col border-t border-gray-100 pt-1">
            <button type="button" onClick={() => void hide()} className="min-h-10 text-left text-sm font-medium text-gray-900">
              Not interested
            </button>
            {personalised && (
              <Link to="/profile/interest-preference#personalised-ads" className="flex min-h-10 items-center text-sm font-medium text-gray-900">
                Ad settings
              </Link>
            )}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
