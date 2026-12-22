// One filter panel for every list of listings (filters plan 2026-12-23, documentation/filters-plan-2026-12-23.md, 3.3).
//
// Search results, a seller's store, the Business Profile, Recently viewed and saved collections used to draw their own:
// on a phone one long sheet of about 80 chips with no way to jump to Size or Price, and on a laptop the same wall. Now:
//  - a phone gets <FilterSheet>: the filter names down the left (each with how many are picked), the choices of the one
//    tapped on the right as tick boxes with their counts, a search box on a long list, and "Clear all" / "Show N results";
//  - a laptop gets <FilterSidebar>: each filter a section that opens and closes, the first five open;
//  - both show what is picked above the results with <AppliedFilters>, each pick with its ✕.
// The facets come from lib/searchFacets.ts (buildResultFacets); the page keeps the picks and the open state (Back closes
// the sheet through useOverlayState). Colours are the side's own (`brand-side`): coral for buyers, blue for sellers.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as SliderPrimitive from "@radix-ui/react-slider";
import { m as motion, AnimatePresence } from "framer-motion";
import { Check, ChevronDown, Search, X } from "lucide-react";
import type { Facet } from "@/lib/searchFilters";
import { COLOUR_SWATCH } from "@/lib/colours";
import { countPicks, visibleFacets, type Selections } from "@/lib/filterPicks";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

interface FacetHandlers {
  selections: Selections;
  onToggle: (facet: Facet, value: string) => void;
  onRange: (facet: Facet, value: [number, number]) => void;
}


/** "₹1,200" for a price, "140 GSM" for another number. */
function rangeText(facet: Facet, n: number): string {
  return facet.field === "price"
    ? `₹${n.toLocaleString("en-IN")}`
    : `${n.toLocaleString("en-IN")}${facet.unit ? ` ${facet.unit}` : ""}`;
}

/** A colour option's swatch, when it is one of the colour names Cosora knows. */
function swatch(facet: Facet, option: string): string | null {
  return facet.field === "colour" ? COLOUR_SWATCH[option.toLowerCase()] ?? null : null;
}

/** A list long enough to need a search box. */
const SEARCHABLE = 12;

// ── One facet's choices ──────────────────────────────────────

function OptionRows({ facet, selections, onToggle, limit, dense }: {
  facet: Facet; selections: Selections; onToggle: FacetHandlers["onToggle"]; limit?: number; dense?: boolean;
}) {
  const t = useT();
  const [query, setQuery] = useState("");
  const [all, setAll] = useState(false);
  const sel = selections[facet.id] ?? [];
  const single = facet.multi === false;
  const matching = query.trim()
    ? facet.options.filter((o) => o.toLowerCase().includes(query.trim().toLowerCase()))
    : facet.options;
  // A long list shows its first `limit` and anything picked, until "+ N more".
  const shown = limit && !all && !query.trim()
    ? matching.filter((o, i) => i < limit || sel.includes(o))
    : matching;
  const hidden = matching.length - shown.length;
  return (
    <div>
      {facet.options.length > SEARCHABLE && (
        <label className="relative mb-2 block">
          <span className="sr-only">{t("Search")} {facet.label}</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`${t("Search")} ${facet.label.toLowerCase()}`}
            className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-9 pr-3 text-base lg:text-sm text-gray-800 placeholder:text-gray-400 focus:border-brand-side focus:outline-none" />
        </label>
      )}
      <ul role={single ? "radiogroup" : "group"} aria-label={facet.label} className="space-y-0.5">
        {shown.map((opt) => {
          const on = sel.includes(opt);
          const count = facet.optionCounts?.[opt];
          const dot = swatch(facet, opt);
          return (
            <li key={opt}>
              <button type="button" role={single ? "radio" : "checkbox"} aria-checked={on} aria-label={opt}
                onClick={() => onToggle(facet, opt)}
                className={cn("flex w-full items-center gap-3 rounded-lg px-2 text-left transition-colors hover:bg-gray-50",
                  dense ? "min-h-[36px] py-1.5" : "min-h-[44px] py-2")}>
                <span aria-hidden="true" className={cn("flex h-5 w-5 shrink-0 items-center justify-center border-2 transition-colors",
                  single ? "rounded-full" : "rounded-[4px]",
                  on ? "border-brand-side bg-brand-side text-white" : "border-gray-300 bg-white")}>
                  {on && (single ? <span className="h-2 w-2 rounded-full bg-white" /> : <Check className="h-3.5 w-3.5" strokeWidth={3} />)}
                </span>
                {dot && <span aria-hidden="true" className="h-4 w-4 shrink-0 rounded-full ring-1 ring-black/10" style={{ backgroundColor: dot }} />}
                <span className={cn("min-w-0 flex-1 text-sm leading-snug", on ? "font-semibold text-gray-900" : "text-gray-700")}>{opt}</span>
                {count != null && <span className="shrink-0 text-xs tabular-nums text-gray-400">{count}</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {matching.length === 0 && <p className="px-2 py-3 text-sm text-gray-400">{t("Nothing matches")}</p>}
      {(hidden > 0 || (all && limit && matching.length > limit)) && !query.trim() && (
        <button type="button" onClick={() => setAll((v) => !v)} aria-expanded={all}
          className="mt-1 px-2 py-1.5 text-sm font-semibold text-brand-side hover:underline">
          {all ? t("Show less") : `+ ${hidden} ${t("more")}`}
        </button>
      )}
    </div>
  );
}

// ── A range: a slider and two boxes to type in ───────────────

function RangeControl({ facet, value, onChange }: { facet: Facet; value: string[]; onChange: (v: [number, number]) => void }) {
  const t = useT();
  const min = facet.min ?? 0;
  const max = facet.max ?? 2000;
  const step = facet.step ?? 1;
  const cur: [number, number] = value.length === 2 ? [Number(value[0]), Number(value[1])] : [min, max];
  const [lo, setLo] = useState(String(cur[0]));
  const [hi, setHi] = useState(String(cur[1]));
  useEffect(() => { setLo(String(cur[0])); setHi(String(cur[1])); }, [cur[0], cur[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  const commit = (a: string, b: string) => {
    let x = Number(a), y = Number(b);
    if (!Number.isFinite(x)) x = min;
    if (!Number.isFinite(y)) y = max;
    x = Math.min(Math.max(x, min), max);
    y = Math.min(Math.max(y, min), max);
    if (x > y) [x, y] = [y, x];
    onChange([x, y]);
  };
  const box = "w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-base lg:text-sm tabular-nums text-gray-900 focus:border-brand-side focus:outline-none";
  const what = facet.field === "price" ? t("price") : facet.label;
  return (
    <div className="px-1 pt-1">
      <p className="mb-3 text-sm font-semibold text-gray-900 tabular-nums">
        {rangeText(facet, cur[0])} – {rangeText(facet, cur[1])}{cur[1] >= max && facet.field === "price" ? "+" : ""}
      </p>
      <SliderPrimitive.Root min={min} max={max} step={step} value={cur} minStepsBetweenThumbs={1}
        onValueChange={(v) => onChange([v[0], v[1]] as [number, number])}
        className="relative flex w-full touch-none select-none items-center py-3">
        <SliderPrimitive.Track className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-gray-200">
          <SliderPrimitive.Range className="absolute h-full bg-brand-side" />
        </SliderPrimitive.Track>
        <SliderPrimitive.Thumb aria-label={`${t("Lowest")} ${what}`} className="block h-6 w-6 rounded-full border-2 border-brand-side bg-white shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-side/40" />
        <SliderPrimitive.Thumb aria-label={`${t("Highest")} ${what}`} className="block h-6 w-6 rounded-full border-2 border-brand-side bg-white shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-side/40" />
      </SliderPrimitive.Root>
      <div className="mt-2 flex items-end gap-2">
        <label className="flex-1">
          <span className="mb-1 block text-xs text-gray-500">{t("From")}{facet.field === "price" ? " (₹)" : facet.unit ? ` (${facet.unit})` : ""}</span>
          <input inputMode="decimal" value={lo} onChange={(e) => setLo(e.target.value.replace(/[^\d.]/g, ""))}
            onBlur={() => commit(lo, hi)} onKeyDown={(e) => { if (e.key === "Enter") commit(lo, hi); }} className={box} />
        </label>
        <span className="pb-2 text-gray-400">–</span>
        <label className="flex-1">
          <span className="mb-1 block text-xs text-gray-500">{t("To")}{facet.field === "price" ? " (₹)" : facet.unit ? ` (${facet.unit})` : ""}</span>
          <input inputMode="decimal" value={hi} onChange={(e) => setHi(e.target.value.replace(/[^\d.]/g, ""))}
            onBlur={() => commit(lo, hi)} onKeyDown={(e) => { if (e.key === "Enter") commit(lo, hi); }} className={box} />
        </label>
      </div>
    </div>
  );
}

function FacetBody({ facet, selections, onToggle, onRange, limit, dense }: FacetHandlers & { facet: Facet; limit?: number; dense?: boolean }) {
  return (
    <>
      {facet.hint && <p className="mb-2 px-1 text-xs text-gray-500">{facet.hint}</p>}
      {facet.kind === "range"
        ? <RangeControl facet={facet} value={selections[facet.id] ?? []} onChange={(v) => onRange(facet, v)} />
        : <OptionRows facet={facet} selections={selections} onToggle={onToggle} limit={limit} dense={dense} />}
    </>
  );
}

// ── Phone: a sheet with the filter names on the left ─────────

export function FilterSheet({
  open, onClose, subtitle, facets, selections, onToggle, onRange, onClear, resultCount,
}: FacetHandlers & {
  open: boolean; onClose: () => void; subtitle?: ReactNode; facets: Facet[]; onClear: () => void; resultCount: number;
}) {
  const t = useT();
  const shown = useMemo(() => visibleFacets(facets), [facets]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const active = shown.find((f) => f.id === activeId) ?? shown[0];
  const picks = countPicks(selections, shown);
  const panel = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  // The sheet is a dialog: a keyboard or a screen reader starts in it, not on the page behind.
  useEffect(() => { if (open) panel.current?.focus({ preventScroll: true }); }, [open]);
  // A new filter opens at its top.
  useEffect(() => { body.current?.scrollTo({ top: 0 }); }, [active?.id]);
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-[60] bg-black/50" onClick={onClose} />
          <motion.div
            initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }}
            transition={{ type: "tween", duration: 0.28, ease: [0.23, 1, 0.32, 1] }}
            ref={panel} role="dialog" aria-modal="true" aria-label={t("Filters")} tabIndex={-1}
            /* Above the phone's bottom bar (z-50). */
            className="fixed inset-x-0 bottom-0 z-[60] flex h-[88dvh] flex-col rounded-t-2xl bg-white outline-none sm:mx-auto sm:max-w-lg"
          >
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-gray-100 px-4 py-3">
              <div className="min-w-0">
                <h2 className="text-base font-bold text-gray-900">{t("Filters")}</h2>
                {subtitle && <p className="truncate text-xs text-gray-500">{subtitle}</p>}
              </div>
              <button type="button" onClick={onClose} aria-label={t("Close")} className="-mr-1 rounded-full p-2 text-gray-500 hover:bg-gray-100 hover:text-gray-800">
                <X className="h-5 w-5" />
              </button>
            </div>

            {shown.length === 0 ? (
              <p className="flex-1 px-5 py-10 text-center text-sm text-gray-500">{t("Nothing to filter by in these results.")}</p>
            ) : (
              <div className="flex min-h-0 flex-1">
                <div role="tablist" aria-orientation="vertical" aria-label={t("Filters")}
                  className="w-[38%] max-w-[11rem] shrink-0 overflow-y-auto overscroll-contain bg-gray-50">
                  {shown.map((f) => {
                    const on = f.id === active?.id;
                    const n = countPicks(selections, [f]);
                    return (
                      <button key={f.id} type="button" role="tab" aria-selected={on} id={`ft-${f.id}`} aria-controls="filter-choices"
                        onClick={() => setActiveId(f.id)}
                        className={cn("relative flex min-h-[52px] w-full items-center gap-1.5 px-3 py-2 text-left text-[13px] leading-tight transition-colors",
                          on ? "bg-white font-bold text-gray-900" : "text-gray-600 hover:bg-gray-100")}>
                        {on && <span aria-hidden="true" className="absolute inset-y-2 left-0 w-1 rounded-r bg-brand-side" />}
                        <span className="min-w-0 flex-1 break-words">{f.label}</span>
                        {n > 0 && <span className="shrink-0 rounded-full bg-brand-side px-1.5 text-[11px] font-bold leading-5 text-white">{n}</span>}
                      </button>
                    );
                  })}
                </div>
                <div ref={body} id="filter-choices" role="tabpanel" aria-labelledby={active ? `ft-${active.id}` : undefined}
                  className="min-w-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3">
                  {active && <FacetBody key={active.id} facet={active} selections={selections} onToggle={onToggle} onRange={onRange} />}
                </div>
              </div>
            )}

            <div className="flex shrink-0 items-center gap-3 border-t border-gray-100 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <button type="button" onClick={onClear} disabled={picks === 0}
                className="flex-1 rounded-xl bg-gray-100 py-3 text-sm font-bold text-gray-700 transition-colors hover:bg-gray-200 disabled:opacity-40">
                {t("Clear all")}
              </button>
              <button type="button" onClick={onClose}
                className="flex-[1.5] rounded-xl bg-brand-side py-3 text-sm font-bold text-white transition-colors hover:bg-brand-side-deep">
                {t("Show")} {resultCount.toLocaleString("en-IN")} {resultCount === 1 ? t("result") : t("results")}
              </button>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

// ── Laptop: sections that open and close ─────────────────────

/** Sections open at first. */
const OPEN_AT_FIRST = 5;
/** Choices a laptop section shows before "+ N more". */
const SIDEBAR_SHOWN = 6;

export function FilterSidebar({
  facets, selections, onToggle, onRange, onClear, subtitle, loading,
}: FacetHandlers & { facets: Facet[]; onClear: () => void; subtitle?: ReactNode; loading?: boolean }) {
  const t = useT();
  const shown = useMemo(() => visibleFacets(facets), [facets]);
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const picks = countPicks(selections, shown);
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between gap-2 border-b border-gray-100 pb-3">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-gray-900">{t("Filters")}</h2>
          {subtitle && <p className="truncate text-xs text-gray-500">{subtitle}</p>}
        </div>
        {picks > 0 && (
          <button type="button" onClick={onClear} className="shrink-0 text-sm font-semibold text-brand-side hover:underline">
            {t("Clear all")}
          </button>
        )}
      </div>
      {loading ? (
        <div className="space-y-5 pt-3" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="space-y-2">
              <div className="h-3 w-24 animate-pulse rounded bg-gray-100" />
              <div className="h-3 w-36 animate-pulse rounded bg-gray-100" />
              <div className="h-3 w-28 animate-pulse rounded bg-gray-100" />
            </div>
          ))}
        </div>
      ) : shown.length === 0 ? (
        <p className="py-4 text-sm text-gray-500">{t("Nothing to filter by in these results.")}</p>
      ) : (
        <div className="divide-y divide-gray-100">
          {shown.map((f, i) => {
            const n = countPicks(selections, [f]);
            const open = toggled[f.id] ?? (i < OPEN_AT_FIRST || n > 0);
            return (
              <section key={f.id} className="py-2">
                <button type="button" aria-expanded={open} onClick={() => setToggled((s) => ({ ...s, [f.id]: !open }))}
                  className="flex w-full items-center gap-2 py-2 text-left">
                  <span className="min-w-0 flex-1 text-sm font-bold text-gray-900">{f.label}</span>
                  {n > 0 && <span className="rounded-full bg-brand-side px-1.5 text-[11px] font-bold leading-5 text-white">{n}</span>}
                  <ChevronDown className={cn("h-4 w-4 shrink-0 text-gray-400 transition-transform", open && "rotate-180")} />
                </button>
                {open && (
                  <div className="pb-2">
                    <FacetBody facet={f} selections={selections} onToggle={onToggle} onRange={onRange} limit={SIDEBAR_SHOWN} dense />
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── The picks above the results ──────────────────────────────

export function AppliedFilters({
  facets, selections, onToggle, onClearFacet, onClear, className,
}: {
  facets: Facet[]; selections: Selections; onToggle: (facet: Facet, value: string) => void;
  /** Takes a range off. */
  onClearFacet: (facet: Facet) => void;
  onClear: () => void; className?: string;
}) {
  const t = useT();
  const chips: { key: string; label: string; remove: () => void }[] = [];
  for (const f of facets) {
    if (f.hidden) continue;
    const sel = selections[f.id];
    if (!sel?.length) continue;
    if (f.kind === "range") {
      chips.push({ key: f.id, label: `${f.field === "price" ? t("Price") : f.label}: ${rangeText(f, Number(sel[0]))} – ${rangeText(f, Number(sel[1]))}`, remove: () => onClearFacet(f) });
    } else {
      for (const v of sel) chips.push({ key: `${f.id}:${v}`, label: v, remove: () => onToggle(f, v) });
    }
  }
  if (!chips.length) return null;
  return (
    <div className={cn("flex items-center gap-2 overflow-x-auto scrollbar-hide lg:flex-wrap lg:overflow-visible", className)} aria-label={t("Filters in use")}>
      {chips.map((c) => (
        <button key={c.key} type="button" onClick={c.remove} aria-label={`${t("Remove")} ${c.label}`}
          className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full border border-brand-side/30 bg-brand-side/10 py-1.5 pl-3 pr-2 text-sm font-semibold text-brand-side">
          <span data-no-translate={c.label.includes(":") ? undefined : true}>{c.label}</span>
          <X className="h-4 w-4" />
        </button>
      ))}
      {chips.length > 1 && (
        <button type="button" onClick={onClear} className="shrink-0 px-2 py-1.5 text-sm font-semibold text-gray-600 underline-offset-2 hover:underline">
          {t("Clear all")}
        </button>
      )}
    </div>
  );
}

// ── The kinds a list holds, as a row above it ────────────────

/**
 * "All · Shirt 4 · Jeans 3": the kinds of product a store (or a list) holds, one tap to see one kind (filters plan
 * 2026-12-23, 3.4). Shown only when the list holds more than one kind. The panel's Type filter picks several.
 */
export function TypeChips({ facet, selections, onOnly, total, className }: {
  facet: Facet | undefined; selections: Selections; onOnly: (facet: Facet, values: string[]) => void; total: number; className?: string;
}) {
  const t = useT();
  if (!facet || facet.options.length < 2) return null;
  const sel = selections[facet.id] ?? [];
  const chip = (on: boolean) => cn(
    "inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors",
    on ? "border-brand-side bg-brand-side text-white" : "border-gray-200 bg-white text-gray-700 hover:border-gray-300",
  );
  return (
    <div role="group" aria-label={facet.label} className={cn("flex gap-2 overflow-x-auto scrollbar-hide lg:flex-wrap lg:overflow-visible", className)}>
      <button type="button" aria-pressed={sel.length === 0} onClick={() => onOnly(facet, [])} className={chip(sel.length === 0)}>
        {t("All")} <span className={sel.length === 0 ? "text-white/80" : "text-gray-400"}>{total}</span>
      </button>
      {facet.options.map((o) => {
        const on = sel.length === 1 && sel[0] === o;
        return (
          <button key={o} type="button" aria-pressed={on} onClick={() => onOnly(facet, on ? [] : [o])} className={chip(on)}>
            <span>{o}</span>
            {facet.optionCounts?.[o] != null && <span className={on ? "text-white/80" : "text-gray-400"}>{facet.optionCounts[o]}</span>}
          </button>
        );
      })}
    </div>
  );
}
