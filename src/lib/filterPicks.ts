// The picks of a filter panel (components/filters/FilterPanels.tsx, filters plan 2026-12-23), JSX-free.
import type { Facet } from "@/lib/searchFilters";

export type Selections = Record<string, string[]>;

/** Facets a buyer can see and change: not a hidden pre-scope, and with something to choose. */
export function visibleFacets(facets: Facet[]): Facet[] {
  return facets.filter((f) => !f.hidden && (f.kind === "range" || f.options.length > 0));
}

/** How many picks are in force: each chosen option, and a range as one. */
export function countPicks(selections: Selections, facets: Facet[]): number {
  return facets.reduce((sum, f) => {
    if (f.hidden) return sum;
    const sel = selections[f.id];
    if (!sel || sel.length === 0) return sum;
    return sum + (f.kind === "range" ? 1 : sel.length);
  }, 0);
}
