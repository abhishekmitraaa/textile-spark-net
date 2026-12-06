// Resolve a display name to a categories row id. Import-free, so scripts/trends-chips-check.mjs can run it.
//
// Each candidate is tried in order: an exact match first, then case-insensitive. A few names are used at two levels
// ("Winter Wear", "Footwear", "Activewear" are a top-level category and an apparel sub-category); the top-level row
// wins, because that is where listings are filed, so the answer doesn't depend on the order the rows arrived in.

export interface CategoryNameRow {
  id: string;
  name: string;
  parent_id: string | null;
}

export function pickCategoryId(
  cats: readonly CategoryNameRow[],
  candidates: readonly (string | null | undefined)[],
): string | null {
  const best = (rows: CategoryNameRow[]) => (rows.find((c) => !c.parent_id) ?? rows[0])?.id ?? null;
  for (const raw of candidates) {
    const n = raw?.trim();
    if (!n) continue;
    const exact = best(cats.filter((c) => c.name === n));
    if (exact) return exact;
    const lower = n.toLowerCase();
    const ci = best(cats.filter((c) => c.name.toLowerCase() === lower));
    if (ci) return ci;
  }
  return null;
}
