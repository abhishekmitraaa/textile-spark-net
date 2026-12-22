// The filters of a short list of listings the page already holds: a seller's store, the Business Profile, Recently
// viewed, a saved collection (filters plan 2026-12-23, 3.4). The same filters as Search Results (lib/searchFacets.ts):
// the kinds the list holds ("Type"), the questions of the kind picked, Gender, Price, Colour, Size …, each only when the
// listings differ in it.
//
// The page's cards carry a few fields only, so the listings' full rows are read once, when the page is idle, touched or
// a filter is in the address (fetchCatalogueByIds, in groups of 100). The picks live in the address (?f=), so Back to
// the page keeps them; a pick is written 300 ms after the last change, so dragging the price slider doesn't replace the
// history entry dozens of times a second.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { fetchCatalogueByIds, type CatalogueRow } from "@/lib/queries/products";
import { useVocabulary } from "@/lib/queries/attributeDefinitions";
import { buildResultFacets, matchFacet } from "@/lib/searchFacets";
import type { Facet } from "@/lib/searchFilters";
import { whenIdleOrTouched } from "@/lib/whenReady";
import { afterOverlay } from "@/hooks/useBackCloses";
import { currentState } from "@/hooks/useUrlState";

export type Picks = Record<string, string[]>;

/** The facet picks from ?f=, or null when absent or not a { facet: string[] } object. */
export function parsePicks(raw: string | null): Picks | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as unknown;
    if (!v || typeof v !== "object" || Array.isArray(v)) return null;
    const out: Picks = {};
    for (const [k, vals] of Object.entries(v as Record<string, unknown>)) {
      if (Array.isArray(vals) && vals.every((x) => typeof x === "string")) out[k] = (vals as string[]).slice(0, 50);
    }
    return out;
  } catch {
    return null;
  }
}

export interface ListingFilters {
  /** The filters to show (empty until the rows are read). */
  facets: Facet[];
  picks: Picks;
  /** How many picks are in force. */
  active: number;
  /** The rows are read: `matches` answers. */
  ready: boolean;
  /** Does the listing with this id pass every pick? True for everything until the rows are read. */
  matches: (id: string) => boolean;
  /** How many of the listings pass every pick but one facet's (the Type row's "All"). */
  countWithout: (facetId: string) => number;
  /** The row behind a card, for its price or kind. */
  row: (id: string) => CatalogueRow | undefined;
  toggle: (facet: Facet, value: string) => void;
  /** One facet's picks at once (the Type row: one kind, or all). */
  setValues: (facet: Facet, values: string[]) => void;
  setRange: (facet: Facet, value: [number, number]) => void;
  clearFacet: (facet: Facet) => void;
  clear: () => void;
  /** Read the rows now (the panel was opened). */
  load: () => void;
}

export function useListingFilters({ ids, param = "f", exclude = [], categoryLabel = "Type", initial }: {
  ids: string[];
  /** The address key the picks live in. */
  param?: string;
  /** Facet ids that mean nothing here (on one seller's store: the seller's rating, seal and location). */
  exclude?: readonly string[];
  categoryLabel?: string;
  /** Picks to start from when the address has none (an old ?gender= link). */
  initial?: Picks;
}): ListingFilters {
  const [params, setParams] = useSearchParams();
  const raw = params.get(param);
  const fromUrl = useMemo(() => parsePicks(raw) ?? initial ?? {}, [raw, initial]);
  const [draft, setDraft] = useState<Picks | null>(null);
  useEffect(() => { setDraft(null); }, [raw]);
  const picks = draft ?? fromUrl;
  const picksRef = useRef(picks);
  picksRef.current = picks;
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const hasPicks = Object.values(picks).some((v) => v.length > 0);
  const [wanted, setWanted] = useState(false);
  useEffect(() => whenIdleOrTouched(() => setWanted(true)), []);
  const on = ids.length > 0 && (wanted || hasPicks);
  const sortedIds = useMemo(() => [...ids].sort(), [ids]);
  const { data: rows } = useQuery({
    queryKey: ["listing-filter-rows", sortedIds],
    enabled: on,
    staleTime: 60_000,
    queryFn: () => fetchCatalogueByIds(sortedIds),
  });
  const { vocabulary } = useVocabulary({ enabled: on });

  const facets = useMemo(() => {
    if (!rows) return [];
    const skip = new Set(exclude);
    return buildResultFacets({ rows, selections: picks, vocab: vocabulary, ranked: false, categoryLabel }).filter((f) => !skip.has(f.id));
  }, [rows, picks, vocabulary, categoryLabel, exclude]);
  const byId = useMemo(() => new Map((rows ?? []).map((r) => [r.id, r])), [rows]);

  const matches = useCallback((id: string) => {
    if (!rows) return true;
    const r = byId.get(id);
    if (!r) return !hasPicks;
    return facets.every((f) => matchFacet(r, f, picks[f.id]));
  }, [rows, byId, facets, picks, hasPicks]);

  const countWithout = useCallback((facetId: string) => ids.filter((id) => {
    const r = byId.get(id);
    if (!r) return true;
    return facets.every((f) => f.id === facetId || matchFacet(r, f, picks[f.id]));
  }).length, [ids, byId, facets, picks]);

  const write = useCallback((next: Picks) => {
    picksRef.current = next;
    setDraft(next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      // The filter sheet holds its own history entry while open: written on the page's entry once it's gone.
      afterOverlay(() => {
        const out = new URLSearchParams(window.location.search);
        const kept = Object.fromEntries(Object.entries(next).filter(([, v]) => v.length > 0));
        if (Object.keys(kept).length) out.set(param, JSON.stringify(kept));
        else out.delete(param);
        setParams(out, { replace: true, state: currentState() });
      });
    }, 300);
  }, [param, setParams]);

  const toggle = useCallback((facet: Facet, value: string) => {
    const prev = picksRef.current;
    const cur = prev[facet.id] ?? [];
    const has = cur.includes(value);
    const next = facet.multi === false ? (has ? [] : [value]) : has ? cur.filter((v) => v !== value) : [...cur, value];
    const out = { ...prev, [facet.id]: next };
    if (!next.length) delete out[facet.id];
    write(out);
  }, [write]);
  const setValues = useCallback((facet: Facet, values: string[]) => {
    const out = { ...picksRef.current };
    if (values.length) out[facet.id] = values;
    else delete out[facet.id];
    write(out);
  }, [write]);
  const setRange = useCallback((facet: Facet, [lo, hi]: [number, number]) => {
    const out = { ...picksRef.current };
    // The whole span is no filter.
    if (lo <= (facet.min ?? 0) && hi >= (facet.max ?? 0)) delete out[facet.id];
    else out[facet.id] = [String(lo), String(hi)];
    write(out);
  }, [write]);
  const clearFacet = useCallback((facet: Facet) => {
    const out = { ...picksRef.current };
    delete out[facet.id];
    write(out);
  }, [write]);
  const clear = useCallback(() => write({}), [write]);
  const load = useCallback(() => setWanted(true), []);

  const active = useMemo(
    () => facets.reduce((n, f) => n + (picks[f.id]?.length ? (f.kind === "range" ? 1 : picks[f.id].length) : 0), 0),
    [facets, picks],
  );
  return { facets, picks, active, ready: Boolean(rows), matches, countWithout, row: (id) => byId.get(id), toggle, setValues, setRange, clearFacet, clear, load };
}
