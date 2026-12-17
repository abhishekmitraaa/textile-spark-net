import { useQuery } from "@tanstack/react-query";
import { showsInApp } from "@/lib/campaignRunState";
import { supabase } from "@/lib/supabase";
import { useFeatureFlag } from "@/lib/queries/featureFlags";

// Two lines of the ad builder about who will see the campaign and when it would start (2026-12-18). Each shows only where
// the rule it describes is switched on, and only for ad types that have a place in the app.

interface Category { id: string; name: string }

/** What the campaign is about: the categories chosen in the builder, else those of the listings picked. */
export function campaignCategories(chosen: string[], listingNames: (string | null)[], mine: Category[]): Category[] {
  if (chosen.length) return mine.filter((c) => chosen.includes(c.id));
  const names = new Set(listingNames.filter(Boolean));
  return mine.filter((c) => names.has(c.name));
}

/** "Denim", "Denim, Cotton", or null when there are more than two to name. */
const named = (cats: Category[]) => (cats.length === 1 ? cats[0].name : cats.length === 2 ? `${cats[0].name}, ${cats[1].name}` : null);

/** "Shown to buyers interested in Denim. About 40 active buyers match today …" */
export function AdAudienceNote({ types, categories, states }: { types: string[]; categories: Category[]; states: string[] }) {
  const on = useFeatureFlag("ad_personalised") === true && types.length > 0 && showsInApp(types.join(",")) && categories.length > 0;
  const ids = categories.map((c) => c.id).sort();
  const { data: buyers } = useQuery({
    queryKey: ["ad_audience", ids.join(","), [...states].sort().join(",")],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("ad_audience", { p_categories: ids, ...(states.length ? { p_states: states } : {}) });
      if (error) throw error;
      return data ?? 0;
    },
    enabled: on,
    staleTime: 10 * 60_000,
  });
  if (!on || buyers === undefined) return null;
  const name = named(categories);
  return (
    <div className="rounded-lg bg-brand-vendor/5 px-3 py-2.5 text-xs text-gray-600" data-testid="ad-audience">
      <p className="font-semibold text-gray-900">{name ? `Shown to buyers interested in ${name}` : "Shown to buyers interested in these categories"}</p>
      <p className="mt-0.5">
        {buyers > 0
          ? `About ${buyers.toLocaleString("en-IN")} active buyers match today, plus visitors who aren't signed in.`
          : "Fewer than 10 active buyers match today, plus visitors who aren't signed in."}
      </p>
    </div>
  );
}

/** Before Pay: a full place, and when the campaign would start. The date is decided when Cosora approves it. */
export function AdStartNote({ types, products, days, chosen, categories }: {
  types: string[]; products: string[]; days: number; chosen: string[]; categories: Category[];
}) {
  const on = useFeatureFlag("ad_place_cap") === true && types.length > 0 && products.length > 0 && showsInApp(types.join(","));
  const { data: latest } = useQuery({
    queryKey: ["ad_start", [...types].sort().join(","), products.join(","), days, [...chosen].sort().join(",")],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("ad_start_estimate", {
        p_types: types, p_products: products, p_days: days, ...(chosen.length ? { p_targets: chosen } : {}),
      });
      if (error) throw error;
      const late = (data ?? []).map((r) => r.starts_at).filter((d): d is string => !!d).sort();
      return late.length ? late[late.length - 1] : null;
    },
    enabled: on,
    staleTime: 60_000,
  });
  if (!on || !latest) return null;
  const date = new Date(latest).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
  const name = named(categories);
  return (
    <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900" role="status" data-testid="ad-start">
      <p className="font-semibold">{name ? `This place is full in ${name} for now` : "This place is full for now"}</p>
      <p className="mt-0.5">
        {products.length === 1
          ? `Your campaign will start around ${date}, and you'll still get all ${days} days.`
          : `Your campaigns will start by about ${date}, and each still gets all ${days} days.`}
      </p>
    </div>
  );
}
