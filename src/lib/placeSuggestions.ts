// Place names suggested as a seller types a listing's location (2026-12-17: "if I am typing ma I should start getting
// suggestions of locations starting from ma"). Komoot's Photon, which searches OpenStreetMap's places and is built for
// search-as-you-type (Nominatim's usage policy forbids that). It receives only the text typed: no account, no position.
// Named in the Privacy Policy and allowed by the CSP's connect-src (vercel.json).
import { COUNTRIES, countryCodeFor } from "@/data/countries";

export interface PlaceSuggestion {
  /** What goes in the field: "Manali, Himachal Pradesh". */
  value: string;
  name: string;
  state: string | null;
  /** ISO 3166-1 alpha-2, upper case ("IN"), or null when the place has none. */
  countryCode: string | null;
  country: string | null;
}

const PHOTON = "https://photon.komoot.io/api/";
// Most sellers are in South Asia: its places are asked for first, then the world's, so "ma" offers Madurai before
// Madrid while a seller elsewhere still finds their own city.
const SOUTH_ASIA_BBOX = "60,5,98,38";
const LIMIT = 8;
const cache = new Map<string, PlaceSuggestion[]>();

interface PhotonFeature {
  properties?: { name?: string; state?: string; country?: string; countrycode?: string };
}

async function photon(q: string, bbox: string | null, signal: AbortSignal): Promise<PlaceSuggestion[]> {
  const params = new URLSearchParams({ q, limit: String(LIMIT), lang: "en" });
  // Cities and towns only: a village or a street of the same name buried the places people mean.
  params.append("osm_tag", "place:city");
  params.append("osm_tag", "place:town");
  if (bbox) params.set("bbox", bbox);
  const res = await fetch(`${PHOTON}?${params}`, { signal });
  if (!res.ok) return [];
  const body = (await res.json()) as { features?: PhotonFeature[] };
  return (body.features ?? []).flatMap((f) => {
    const p = f.properties ?? {};
    const name = p.name?.trim();
    if (!name) return [];
    const state = p.state?.trim() && p.state.trim() !== name ? p.state.trim() : null;
    const code = p.countrycode?.trim().toUpperCase() || null;
    return [{
      value: state ? `${name}, ${state}` : name,
      name,
      state,
      countryCode: code,
      country: COUNTRIES.find((c) => c.code === code)?.name ?? p.country?.trim() ?? null,
    }];
  });
}

/** Up to 8 places for what's typed (2 letters at least), those that start with it first; [] when the lookup fails. */
export async function placeSuggestions(typed: string, signal: AbortSignal): Promise<PlaceSuggestion[]> {
  const q = typed.trim();
  if (q.length < 2) return [];
  const key = q.toLowerCase();
  const hit = cache.get(key);
  if (hit) return hit;
  const [near, world] = await Promise.all([
    photon(q, SOUTH_ASIA_BBOX, signal).catch(() => [] as PlaceSuggestion[]),
    photon(q, null, signal).catch(() => [] as PlaceSuggestion[]),
  ]);
  if (signal.aborted) return [];
  const seen = new Set<string>();
  const merged = [...near, ...world].filter((p) => {
    const k = `${p.value}|${p.countryCode}`.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  // Stable: within each group the service's own order (its relevance) stands.
  const starts = merged.filter((p) => p.name.toLowerCase().startsWith(key));
  const rest = merged.filter((p) => !p.name.toLowerCase().startsWith(key));
  const out = [...starts, ...rest].slice(0, LIMIT);
  cache.set(key, out);
  return out;
}

/**
 * The Country of Origin answer for a picked place: the option naming its country (any spelling countryCodeFor knows),
 * else "Other" when the list has it, else null (leave the answer alone). With no list, the country's name.
 */
export function originOptionFor(code: string | null, options: string[] | undefined): string | null {
  if (!code) return null;
  if (!options || options.length === 0) return COUNTRIES.find((c) => c.code === code)?.name ?? null;
  const match = options.find((o) => countryCodeFor(o) === code);
  if (match) return match;
  return options.find((o) => o.trim().toLowerCase() === "other") ?? null;
}
