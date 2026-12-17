import { cn } from "@/lib/utils";

/**
 * Where an ad type shows, drawn as a small wireframe of the page with the paid spot in the seller's blue
 * (2026-12-12, seller-side feature test). The ad types used to carry Unsplash office photos (laptops, meetings, a
 * hand on a tablet) hotlinked from images.unsplash.com: nothing about where the ad appears, and not Cosora's.
 * Pure markup, so it follows the theme and costs no request.
 * Since 2026-12-17 the types that show inside the app use a real screenshot instead (AdPlacementShot.tsx); this
 * drawing stays for the ones the Cosora team runs outside it (Facebook and Instagram, Google Shopping, Direct Broadcast).
 */
const Bar = ({ className }: { className?: string }) => <span className={cn("block h-1.5 rounded-full bg-gray-200", className)} />;
const Card = ({ on, className }: { on?: boolean; className?: string }) => (
  <span className={cn("flex flex-col gap-1 rounded-md border p-1", on ? "border-brand-vendor bg-white shadow-sm shadow-brand-vendor/20" : "border-gray-200 bg-white", className)}>
    <span className={cn("block aspect-[4/3] rounded-sm", on ? "bg-brand-vendor/25" : "bg-gray-100")} />
    <Bar className={cn("w-4/5", on && "bg-brand-vendor/40")} />
    <Bar className="w-1/2" />
  </span>
);
const Tag = () => (
  <span className="absolute -top-1.5 left-1 rounded bg-brand-vendor px-1 text-[7px] font-bold uppercase leading-[11px] tracking-wide text-white">Ad</span>
);

export function AdTypeArt({ id, className }: { id: string; className?: string }) {
  let body: JSX.Element;
  switch (id) {
    case "searchListing":
      body = (
        <span className="flex w-full flex-col gap-1.5">
          <span className="flex h-4 items-center gap-1 rounded-full border border-gray-200 bg-white px-2"><Bar className="w-1/3" /></span>
          <span className="relative grid grid-cols-3 gap-1.5"><span className="relative"><Tag /><Card on /></span><Card /><Card /></span>
        </span>
      );
      break;
    case "featuredProduct":
      body = (
        <span className="grid w-full grid-cols-[1.3fr_1fr] gap-1.5">
          <span className="relative"><Tag /><Card on className="h-full" /></span>
          <span className="grid gap-1.5"><Card /><Card /></span>
        </span>
      );
      break;
    case "storePromotion":
    case "brandAd":
      body = (
        <span className="relative flex w-full flex-col gap-1.5">
          <Tag />
          <span className="flex items-center gap-1.5 rounded-md border border-brand-vendor bg-white p-1.5 shadow-sm shadow-brand-vendor/20">
            <span className="h-5 w-5 shrink-0 rounded-full bg-brand-vendor/30" />
            <span className="flex flex-1 flex-col gap-1"><Bar className="w-2/3 bg-brand-vendor/40" /><Bar className="w-1/3" /></span>
          </span>
          <span className="grid grid-cols-4 gap-1"><Card on /><Card on /><Card on /><Card on /></span>
        </span>
      );
      break;
    case "directBroadcast":
    case "fbInsta":
    case "socialCombo":
      body = (
        <span className="flex w-full flex-col gap-1.5">
          <span className="w-3/4 rounded-lg rounded-tl-sm border border-gray-200 bg-white p-1.5"><Bar className="w-full" /><Bar className="mt-1 w-2/3" /></span>
          <span className="relative ml-auto w-4/5 rounded-lg rounded-tr-sm bg-brand-vendor p-1.5">
            <span className="block h-1.5 w-full rounded-full bg-white/60" /><span className="mt-1 block h-1.5 w-1/2 rounded-full bg-white/60" />
          </span>
        </span>
      );
      break;
    case "websiteBanner":
    case "mobileBanner":
    case "webMobileCombo":
    case "googleProduct":
      body = (
        <span className="flex w-full flex-col gap-1.5">
          <span className="relative flex h-6 items-center rounded-md bg-brand-vendor/90 px-2"><Tag /><span className="h-1.5 w-1/3 rounded-full bg-white/70" /></span>
          <span className="grid grid-cols-4 gap-1"><Card /><Card /><Card /><Card /></span>
        </span>
      );
      break;
    default: // openListing, wholesalerPick: a paid card in the browse grid
      body = (
        <span className="grid w-full grid-cols-4 gap-1.5">
          <Card /><span className="relative"><Tag /><Card on /></span><Card /><Card />
        </span>
      );
  }
  return (
    <span aria-hidden className={cn("flex items-center bg-gradient-to-br from-brand-vendor/[0.06] to-brand-vendor/[0.14] px-5", className)}>
      {body}
    </span>
  );
}
