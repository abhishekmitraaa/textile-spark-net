import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { Switch } from "@/components/ui/switch";
import { errorMessage } from "@/lib/errorMessage";
import { ADS_KEY } from "@/lib/queries/ads";
import { useFeatureFlag } from "@/lib/queries/featureFlags";
import { fetchPersonalisedAds, savePersonalisedAds } from "@/lib/queries/profile";
import { toast } from "@/lib/toast";

/**
 * The buyer's own switch for personalised ads (2026-12-18), on Profile › Interest Preference. It saves at once, apart from
 * the page's Save. The database reads it in ads_for_place(); off means the ads go by the page, and take turns otherwise.
 * Not shown while Cosora's switch `ad_personalised` is off: nothing is personalised then (ads_for_place() reads interests
 * only while it is on, with ads taking turns or not), so there is nothing to turn off. The Privacy Policy follows the same
 * switch (PERSONALISED_ADS).
 */
export default function PersonalisedAdsCard({ userId }: { userId: string }) {
  const qc = useQueryClient();
  // Shown whenever Cosora may personalise: before ads take turns, For You's ads already follow the buyer's interests.
  const offered = Boolean(useFeatureFlag("ad_personalised"));
  const key = ["buyer_profile", "personalised_ads", userId];
  const { data: on, isError, refetch } = useQuery({ queryKey: key, queryFn: () => fetchPersonalisedAds(userId), enabled: offered });
  const save = useMutation({
    mutationFn: (next: boolean) => savePersonalisedAds(userId, next),
    onMutate: (next) => { qc.setQueryData(key, next); return !next; },
    // The ads already fetched were chosen the other way.
    onSuccess: () => qc.removeQueries({ queryKey: [ADS_KEY] }),
    onError: (e, _next, before) => {
      qc.setQueryData(key, before);
      toast.error("Couldn't save", { description: errorMessage(e) });
    },
  });
  // "Ad settings" on an ad leads here; the card is below the interests.
  const card = useRef<HTMLElement>(null);
  const asked = useLocation().hash === "#personalised-ads";
  useEffect(() => {
    if (offered && asked) card.current?.scrollIntoView({ block: "center" });
  }, [offered, asked]);
  if (!offered) return null;

  return (
    <section ref={card} className="mt-6 rounded-xl border border-gray-200 px-4 py-3.5">
      <div className="flex items-center justify-between gap-4">
        <h2 id="personalised-ads" className="text-sm font-semibold text-gray-900">Personalised ads</h2>
        {isError ? (
          <button type="button" onClick={() => void refetch()} className="shrink-0 text-xs font-semibold text-brand-buyer">
            Retry
          </button>
        ) : (
          <Switch
            checked={on ?? false}
            disabled={on === undefined || save.isPending}
            onCheckedChange={(next) => save.mutate(next)}
            aria-labelledby="personalised-ads"
          />
        )}
      </div>
      {isError ? (
        <p className="mt-1 text-xs text-gray-700" role="alert">Couldn't load this setting.</p>
      ) : (
        <p className="mt-1 text-xs text-gray-500">
          See ads that match your interests and what you view, save and ask for on Cosora. If you turn this off you'll still see ads, chosen by the page you're on.
        </p>
      )}
    </section>
  );
}
