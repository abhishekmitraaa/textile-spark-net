// "Not interested" (2026-12-18). The database keeps a buyer's hidden ads (public.ad_hides) and leaves them, and any other
// campaign for the same listing, out of what it sends from then on. This list takes them off the pages already open:
// a page keeps one set of ads per visit (adsForPlaceQuery).
import { useMemo, useSyncExternalStore } from "react";
import { supabase } from "@/lib/supabase";
import { useAdViewer, type ActiveAd } from "@/lib/queries/ads";

let hidden: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => { listeners.add(cb); return () => listeners.delete(cb); };
const snapshot = () => hidden;

/** What a hidden ad is remembered by: its listing, or itself when it promotes none; per person on this phone. */
const keyOf = (viewer: string, ad: ActiveAd) => `${viewer}:${ad.productId ?? ad.adId}`;

function set(key: string, on: boolean) {
  const next = new Set(hidden);
  if (on) next.add(key); else next.delete(key);
  hidden = next;
  listeners.forEach((cb) => cb());
}

/** Hides or brings back an ad. It leaves the page at once; a refusal puts it back as it was, and throws. */
export async function hideAd(viewer: string, ad: ActiveAd, hide: boolean): Promise<void> {
  const key = keyOf(viewer, ad);
  set(key, hide);
  const { error } = await supabase.rpc("ad_hide", { p_ad: ad.adId, p_hide: hide });
  if (error) {
    set(key, !hide);
    throw error;
  }
}

/** The ads without the ones this person hid. Use it where cards are drawn, after they are cut into blocks. */
export function useVisibleAds(ads: ActiveAd[]): ActiveAd[] {
  const viewer = useAdViewer();
  const gone = useSyncExternalStore(subscribe, snapshot, snapshot);
  return useMemo(() => (gone.size ? ads.filter((a) => !gone.has(keyOf(viewer, a))) : ads), [ads, gone, viewer]);
}
