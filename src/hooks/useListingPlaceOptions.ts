import { useEffect, useMemo, useState } from "react";
import { useUrlState } from "@/hooks/useUrlState";
import { useCategoryIdsByName, useListingPlaces } from "@/lib/queries/feed";
import { useDebounced } from "@/lib/queries/search";

/** "Surat" of "Surat, Gujarat": the part of a location its filter goes by (feed_products() reads it the same way). */
export const placeOf = (location: string) => location.split(",")[0].trim();
export const samePlace = (location: string, place: string) => placeOf(location).toLowerCase() === place.toLowerCase();

/** A page's search box, kept in the address (?q=) once typing pauses, so Back from a listing brings it back. */
export function useUrlQuery(): [string, (next: string) => void] {
  const [saved, save] = useUrlState<string>("q", "");
  const [query, setQuery] = useState(saved);
  const settled = useDebounced(query, 300);
  useEffect(() => { if (settled !== saved) save(settled); }, [settled]); // eslint-disable-line react-hooks/exhaustive-deps
  return [query, setQuery];
}

/**
 * The Location list of /services and /freelancers: where the real listings in these categories come from, with the
 * sample profiles' places, each once, A to Z. The samples' own while the real ones load, or can't.
 */
export function useListingPlaceOptions(categories: readonly string[], sampleLocations: readonly string[]): string[] {
  const ids = useCategoryIdsByName(categories);
  const { data: real } = useListingPlaces(ids.data);
  return useMemo(() => {
    const byKey = new Map<string, string>();
    for (const p of [...(real ?? []), ...sampleLocations.map(placeOf)]) {
      if (p && !byKey.has(p.toLowerCase())) byKey.set(p.toLowerCase(), p);
    }
    return [...byKey.values()].sort((a, b) => a.localeCompare(b));
  }, [real, sampleLocations]);
}
