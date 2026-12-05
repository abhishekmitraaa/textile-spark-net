import { Crown } from "lucide-react";
import { cn } from "@/lib/utils";
import { SEAL_TIER_LABEL, type SealTier } from "@/lib/plan";
import { useFeaturedListingsOn } from "@/lib/queries/visibility";

/**
 * The Gold or VIP seal variant (subscriptions P10), for the store and product pages (VS-M6): the same chip search
 * shows, and only where the featured_listings switch is on for the viewer. Nothing for "verified" or no seal: the
 * page's own Trust Seal says that.
 */
export function SealTierChip({ tier, className }: { tier: SealTier | null | undefined; className?: string }) {
  const tiersOn = useFeaturedListingsOn();
  if (!tiersOn || (tier !== "gold" && tier !== "vip")) return null;
  return (
    <span data-testid="seal-tier-chip" title={SEAL_TIER_LABEL[tier]}
      className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold",
        tier === "vip" ? "bg-gray-900 text-amber-300" : "bg-amber-100 text-amber-800", className)}>
      <Crown className="h-3 w-3" aria-hidden /> {tier === "vip" ? "VIP trusted" : "Gold verified"}
    </span>
  );
}
