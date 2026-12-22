/**
 * A listing's minimum order as text (2026-11-20, review L-18). Upload stores the MOQ as typed and the price unit
 * apart, so a bare number ("2") gets the listing's unit ("2 pieces"); an MOQ that already says its unit, or a listing
 * without one, is shown as listed. The unit is read like `sellingUnit()` (lower case, "pcs" → "piece", "meter" →
 * "metre"), then made plural for any count but 1. `public.moq_text()` (migration 20261120110000) is the same rule for
 * `feed_products()`: change both together.
 */
const UNIT_SINGULAR: Record<string, string> = {
  pieces: "piece", pcs: "piece", pc: "piece", sets: "set", metres: "metre", meters: "metre", meter: "metre",
  kgs: "kg", dozens: "dozen", yards: "yard", rolls: "roll", pairs: "pair",
  projects: "project", hours: "hour", days: "day", months: "month",
  // The category units added with the upload QA fixes (2026-12-16, M6).
  litres: "litre", liters: "litre", liter: "litre", cones: "cone", cartons: "carton", packs: "pack",
};
const COUNTABLE = new Set(["piece", "set", "metre", "dozen", "yard", "roll", "pair", "project", "hour", "day", "month",
  "litre", "cone", "carton", "pack"]);

/**
 * A listing's unit as one key for the search filters ("Pcs", "pieces" → "piece"; "Meters" → "metre"; "cones" → "cone"),
 * or null. Separate from moqWithUnit() on purpose: that one must stay equal to the database's `moq_text()`.
 */
export function unitKey(unit: string | null | undefined): string | null {
  const raw = unit?.trim().toLowerCase() || null;
  if (!raw) return null;
  if (UNIT_SINGULAR[raw]) return UNIT_SINGULAR[raw];
  return /^[a-z]{3,}s$/.test(raw) && !raw.endsWith("ss") ? raw.slice(0, -1) : raw;
}

/** Units that read the same for one and many ("50 kg", "50 sq ft / month"). */
const SAME_PLURAL = new Set(["kg", "g", "gm", "gsm", "ml", "l", "lb", "oz", "mm", "cm", "m", "ft", "inch"]);

/** "piece" → "pieces", "cone" → "cones", "kg" → "kg": the unit as a count of more than one is written. */
export function unitPlural(key: string): string {
  return /^[a-z]+$/.test(key) && !SAME_PLURAL.has(key) ? `${key}s` : key;
}

export function moqWithUnit(moq: string | null | undefined, unit: string | null | undefined): string | null {
  const m = moq?.trim() || null;
  const raw = unit?.trim().toLowerCase() || null;
  if (!m || !raw || !/^\d+$/.test(m)) return m;
  const u = UNIT_SINGULAR[raw] ?? raw;
  return `${m} ${u}${m !== "1" && COUNTABLE.has(u) ? "s" : ""}`;
}

/** A card's minimum order with its label once: some cards hand over "MOQ: 100 pieces", others "100 pieces". */
export function moqLabel(moq: string | null | undefined): string {
  const m = (moq ?? "").trim();
  return !m || /^MOQ\b/i.test(m) ? m : `MOQ: ${m}`;
}
