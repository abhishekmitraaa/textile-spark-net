import { cn } from "@/lib/utils";
import { useOverlayState } from "@/hooks/useBackCloses";
import { AD_SLOTS, type AdSlot } from "@/lib/adSlots";
import { AdTypeArt } from "@/components/vendor/AdTypeArt";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import openListing from "@/assets/ad-placements/openListing.jpg";
import searchListing from "@/assets/ad-placements/searchListing.jpg";
import featuredProduct from "@/assets/ad-placements/featuredProduct.jpg";
import wholesalerPick from "@/assets/ad-placements/wholesalerPick.jpg";
import storePromotion from "@/assets/ad-placements/storePromotion.jpg";
import brandAd from "@/assets/ad-placements/brandAd.jpg";

/**
 * Where an ad type shows, as a screenshot of Cosora's own buyer app with the paid spot outlined in the seller's blue
 * (Mitra, 2026-12-17: "put actual screenshots of where each type of ads placement will lie"). Taken on a phone
 * (390 px wide) from the local stack, with test campaigns of that type only, so each picture shows its own type:
 *   openListing     New Arrivals, "Featured products"
 *   searchListing   Search, "Featured products"
 *   featuredProduct Search results ("shirt"), "Featured products"
 *   wholesalerPick  Trends, "Featured products"
 *   storePromotion  New Arrivals, "Brand Picks"
 *   brandAd         Following, "Looking for New Brands?" (its paid slide)
 * The types the Cosora team runs outside the app (Facebook and Instagram, Google Shopping, messages to buyers) have
 * no screen of ours to show, so they keep the drawing (AdTypeArt). Retake a picture when its page changes:
 * scripts/ad-placements/shoot.cjs (local stack).
 */
const SHOTS: Partial<Record<string, string>> = {
  openListing, searchListing, featuredProduct, wholesalerPick, storePromotion, brandAd,
};

/**
 * Where the outlined spot starts, as a share of the picture's height, less a little room above it: the desktop card
 * shows a window of the picture from there. The pages were scrolled to put the spot 300 px down (of ~615), except
 * Following, whose carousel sits near the top (~120 px).
 */
const FOCUS: Partial<Record<string, number>> = {
  openListing: 0.44, searchListing: 0.44, featuredProduct: 0.44, wholesalerPick: 0.44, storePromotion: 0.44, brandAd: 0.15,
};

/** True when the ad type has a screenshot (the rest keep the drawing). */
export function hasAdTypeShot(id: string): boolean {
  return Boolean(SHOTS[id]);
}

const PAGE_LABEL: Record<AdSlot["page"], string> = {
  newArrivals: "New Arrivals", trends: "Trends", sale: "Sale", forYou: "For You",
  following: "Following", search: "Search", searchResults: "Search results",
};

/** The buyer pages an ad type shows on, read from AD_SLOTS (slots that render; a deferred slot shows nothing). */
export function adTypePages(id: string): string[] {
  const pages = (Object.values(AD_SLOTS) as AdSlot[])
    .filter((s) => !s.deferred && (s.types as readonly string[]).includes(id))
    .map((s) => PAGE_LABEL[s.page]);
  return Array.from(new Set(pages));
}

function Pages({ id, className }: { id: string; className?: string }) {
  const pages = adTypePages(id);
  if (pages.length === 0) return null;
  return (
    <span className={cn("flex flex-col gap-1.5", className)}>
      <span className="text-[10px] font-bold uppercase tracking-wider text-brand-vendor">Shown on</span>
      <span className="flex flex-wrap gap-1">
        {pages.map((p) => (
          <span key={p} className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-gray-700 shadow-sm">{p}</span>
        ))}
      </span>
    </span>
  );
}

/** The phone picture. Its height is the frame's; the width follows the picture (390 × ~615). */
function Phone({ src, className }: { src: string; className?: string }) {
  return (
    <span className={cn("block aspect-[480/758] overflow-hidden rounded-xl border-[3px] border-gray-900 bg-white shadow-md", className)}>
      <img src={src} alt="Where this ad shows to buyers" loading="lazy" decoding="async"
        className="h-full w-full object-cover object-top" />
    </span>
  );
}

/**
 * The ad type's picture for the builder. `card`: the desktop card's header, inside the card's own button, so nothing
 * here is a button. `panel`: the phone's expanded panel, where the picture opens full size.
 */
export function AdTypePicture({ id, variant, className }: { id: string; variant: "card" | "panel"; className?: string }) {
  const [open, setOpen] = useOverlayState();
  const src = SHOTS[id];
  if (!src) return <AdTypeArt id={id} className={className} />;

  if (variant === "card") {
    // A window of the phone's screen on the outlined spot: the whole phone is too small to read at this size.
    return (
      <span className={cn("flex items-end gap-4 bg-gradient-to-br from-brand-vendor/[0.06] to-brand-vendor/[0.16] px-4", className, "pb-0 pt-11")}>
        <Pages id={id} className="mb-3 min-w-0 flex-1" />
        <span className="relative h-full w-[54%] shrink-0 overflow-hidden rounded-t-xl border-[3px] border-b-0 border-gray-900 bg-white shadow-md">
          <img src={src} alt="Where this ad shows to buyers" loading="lazy" decoding="async"
            className="absolute left-0 top-0 h-auto w-full max-w-none"
            style={{ transform: `translateY(-${(FOCUS[id] ?? 0) * 100}%)` }} />
        </span>
      </span>
    );
  }

  return (
    <div className={cn("flex items-center gap-4 bg-gradient-to-br from-brand-vendor/[0.06] to-brand-vendor/[0.16] p-4", className)}>
      <button type="button" onClick={() => setOpen(true)}
        className="shrink-0 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-vendor">
        <Phone src={src} className="h-56" />
      </button>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <Pages id={id} />
        <button type="button" onClick={() => setOpen(true)}
          className="-my-2 self-start py-2 text-xs font-semibold text-brand-vendor underline-offset-2 hover:underline">
          Tap to enlarge
        </button>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="w-[min(92vw,400px)] max-w-none border-0 bg-transparent p-0 shadow-none">
          <DialogTitle className="sr-only">Where this ad shows to buyers</DialogTitle>
          <img src={src} alt="Where this ad shows to buyers" className="max-h-[85vh] w-full rounded-2xl object-contain" />
        </DialogContent>
      </Dialog>
    </div>
  );
}
