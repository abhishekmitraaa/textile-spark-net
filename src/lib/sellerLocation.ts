// A seller's business address from the phone's position (Mitra, 2026-12-09: "when I use the my location option, the
// location it shows is not accurate"; documentation/vendor-onboarding-tweaks-plan-2026-12-09.md).
//
// Two things made it inaccurate:
//  · one reading was taken, the first the phone gave (often a coarse network fix), and the map then searched the
//    address text, so the pin sat on the PIN code's centre, not where the seller stood;
//  · BigDataCloud's keyless reverse geocoder knows the town and the PIN only (for VIT, Vellore it says city "Katpadi",
//    area "Katpadi"). OpenStreetMap's (Nominatim) knows the road and the neighbourhood or village (King Road,
//    Brammapuram, Vellore).
// So: several readings over up to 8 s, the most precise kept; OpenStreetMap first, BigDataCloud if it fails.
// Nominatim's policy (https://operations.osmfoundation.org/policies/nominatim/): at most one request a second, an
// identifying Referer (the browser sends cosora.in), attribution. One request per tap fits it.
//
// Buyers' location (AccountInfo, src/lib/reverseGeocode.ts) stays approximate on purpose: this is a business address.

export interface GpsFix {
  lat: number;
  lng: number;
  /** Metres, as the phone reports it. */
  accuracy: number;
}

/**
 * The most precise position the phone gives within `maxMs`, or as soon as one is within `goodEnoughM`. Rejects with
 * the GeolocationPositionError when there is none at all.
 */
export function bestPosition(maxMs = 8000, goodEnoughM = 25): Promise<GpsFix> {
  return new Promise((resolve, reject) => {
    let best: GpsFix | null = null;
    let done = false;
    const finish = (err?: GeolocationPositionError) => {
      if (done) return;
      done = true;
      navigator.geolocation.clearWatch(watch);
      clearTimeout(timer);
      if (best) resolve(best);
      else reject(err ?? new Error("no_position"));
    };
    const watch = navigator.geolocation.watchPosition(
      ({ coords }) => {
        if (!best || coords.accuracy < best.accuracy) {
          best = { lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy };
        }
        if (coords.accuracy <= goodEnoughM) finish();
      },
      (err) => {
        // A refusal ends it; a timeout or an unavailable reading keeps the best so far.
        if (err.code === err.PERMISSION_DENIED || !best) finish(err);
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: maxMs },
    );
    const timer = setTimeout(() => finish(), maxMs);
  });
}

export interface FoundAddress {
  /** Road and neighbourhood / village, as an "Area / Sector / Locality". */
  area: string;
  city: string;
  /** The state's name, as the geocoder gives it; the form matches it to its list. */
  state: string;
  postcode: string;
  source: "openstreetmap" | "bigdatacloud";
}

const first = (...v: (string | undefined | null)[]) => v.find((x) => typeof x === "string" && x.trim() !== "")?.trim() ?? "";

async function openStreetMap(lat: number, lng: number, signal: AbortSignal): Promise<FoundAddress | null> {
  const url = new URL("https://nominatim.openstreetmap.org/reverse");
  url.search = new URLSearchParams({
    format: "jsonv2", lat: String(lat), lon: String(lng), zoom: "18", addressdetails: "1", "accept-language": "en",
  }).toString();
  const res = await fetch(url, { signal });
  if (!res.ok) return null;
  const a = ((await res.json()) as { address?: Record<string, string> }).address;
  if (!a) return null;
  const locality = first(a.neighbourhood, a.suburb, a.quarter, a.village, a.hamlet, a.residential, a.city_district);
  const area = [first(a.road, a.pedestrian), locality].filter(Boolean).join(", ");
  const city = first(a.city, a.town, a.municipality, a.state_district, a.county, a.village);
  return { area: area || city, city, state: first(a.state), postcode: first(a.postcode), source: "openstreetmap" };
}

async function bigDataCloud(lat: number, lng: number, signal: AbortSignal): Promise<FoundAddress | null> {
  const url = new URL("https://api.bigdatacloud.net/data/reverse-geocode-client");
  url.search = new URLSearchParams({ latitude: String(lat), longitude: String(lng), localityLanguage: "en" }).toString();
  const res = await fetch(url, { signal });
  if (!res.ok) return null;
  const d = (await res.json()) as { city?: string; locality?: string; principalSubdivision?: string; postcode?: string };
  const city = first(d.city, d.locality);
  return { area: first(d.locality, d.city), city, state: first(d.principalSubdivision), postcode: first(d.postcode), source: "bigdatacloud" };
}

/** The address at a point: OpenStreetMap, else BigDataCloud, else null. */
export async function addressAt(lat: number, lng: number): Promise<FoundAddress | null> {
  for (const lookup of [openStreetMap, bigDataCloud]) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 6000);
    try {
      const found = await lookup(lat, lng, ctrl.signal);
      if (found && (found.city || found.area)) return found;
    } catch {
      /* the next one */
    } finally {
      clearTimeout(t);
    }
  }
  return null;
}
