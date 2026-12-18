// How often this buyer saw each ad today, kept in their own browser (2026-12-18). An ad seen TIRED_AFTER times goes to the
// back of the queue for the rest of the day (`p_tired` of ads_for_place()); it still shows when there is nothing fresher,
// and every view still counts for the seller. Signed-in buyers only: a visitor's ads come from a shared cache.

const KEY = "cosora.ad-views.v1";
const TIRED_AFTER = 4;
/** ads_for_place() reads the first 100. */
const MAX_SENT = 100;

interface Seen { viewer: string; day: string; n: Record<string, number> }

/** Today in India, where "a day" of a campaign is counted. */
const today = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);

function read(viewer: string): Seen {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as Seen | null;
    if (s && s.viewer === viewer && s.day === today() && s.n && typeof s.n === "object") return s;
  } catch { /* unreadable or blocked: start again */ }
  return { viewer, day: today(), n: {} };
}

export function countAdView(viewer: string, adId: string): void {
  if (viewer === "anon") return;
  try {
    const s = read(viewer);
    s.n[adId] = (s.n[adId] ?? 0) + 1;
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch { /* storage full or blocked: the ad just isn't tired */ }
}

/** The ads this buyer has seen enough of today, the most seen first. */
export function tiredAds(viewer: string): string[] {
  if (viewer === "anon") return [];
  return Object.entries(read(viewer).n)
    .filter(([, n]) => n >= TIRED_AFTER)
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_SENT)
    .map(([id]) => id);
}
