import { useMemo } from "react";
import { Link } from "react-router-dom";
import { m as motion } from "framer-motion";
import { entrance } from "@/lib/entrance";
import BuyerShell from "@/components/buyer/BuyerShell";
import { SampleProfilesNotice, SampleTag } from "@/components/buyer/SampleProfile";
import { LiveServiceListings } from "@/components/buyer/LiveServiceListings";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Search, MapPin, SlidersHorizontal, ArrowUpDown, Check, ChevronDown,
} from "lucide-react";
import { FREELANCERS, FREELANCER_CATEGORIES, FREELANCER_LISTING_CATEGORIES } from "@/lib/freelancersData";
import { samePlace, useListingPlaceOptions, useUrlQuery } from "@/hooks/useListingPlaceOptions";
import { useUrlState } from "@/hooks/useUrlState";
import type { FeedSort } from "@/lib/queries/feed";
import { useDragScroll } from "@/hooks/useDragScroll";
import { cn } from "@/lib/utils";

// Sample profiles, not accounts (Mitra, 2026-11-18, "Keep, remove fakes"; review H-13): no rating, review count,
// "online" dot, Chat or Call. Call dialled a generated real-format number; Chat opened a thread with no account.

const E = [0.23, 1, 0.32, 1] as [number, number, number, number];
const listContainer = { show: { transition: { staggerChildren: 0.05 } } };
const listItem = { hidden: { opacity: 0, y: 12 }, show: { opacity: 1, y: 0, transition: { ease: E, duration: 0.3 } } };

const EXPERIENCE = [
  { key: 0, label: "Any experience" }, { key: 3, label: "3+ years" }, { key: 5, label: "5+ years" }, { key: 10, label: "10+ years" },
];
const SORTS = [
  { key: "recommended", label: "Recommended" },
  { key: "price-asc", label: "Price: Low to High" },
  { key: "price-desc", label: "Price: High to Low" },
  { key: "experience", label: "Most Experienced" },
] as const;
type SortKey = (typeof SORTS)[number]["key"];

const SAMPLE_LOCATIONS = FREELANCERS.map((f) => f.location);
/** The sort for the real listings. Years of experience is a sample profile's field; a listing has none. */
const LISTING_SORT: Record<SortKey, FeedSort> = {
  recommended: "newest", "price-asc": "price_asc", "price-desc": "price_desc", experience: "newest",
};

const Freelancers = () => {
  // In the address, so Back from a listing finds the page as it was.
  const [query, setQuery] = useUrlQuery();
  const [category, setCategory] = useUrlState<string>("category", "all");
  const [location, setLocation] = useUrlState<string>("place", "all");
  const [exp, setExp] = useUrlState("exp", "0", EXPERIENCE.map((x) => String(x.key)));
  const minExp = Number(exp);
  const setMinExp = (years: number) => setExp(String(years));
  const [sort, setSort] = useUrlState<SortKey>("sort", "recommended", SORTS.map((s) => s.key));

  // Click-and-drag horizontal scrolling for the category pills — the row hides
  // its scrollbar, so without this a desktop mouse user can't reach the
  // off-screen categories on the right.
  const categoryDrag = useDragScroll<HTMLDivElement>();

  const places = useListingPlaceOptions(FREELANCER_LISTING_CATEGORIES, SAMPLE_LOCATIONS);
  const locations = ["all", ...places];
  // A pill's label is its sub-category's name.
  const picked = useMemo(() => {
    const label = FREELANCER_CATEGORIES.find((c) => c.id === category && c.id !== "all")?.label;
    return label ? [label] : null;
  }, [category]);
  const clearFilters = () => { setCategory("all"); setLocation("all"); setMinExp(0); setQuery(""); };

  const results = useMemo(() => {
    let list = FREELANCERS.slice();
    const q = query.trim().toLowerCase();
    if (q) list = list.filter((f) => f.name.toLowerCase().includes(q) || f.title.toLowerCase().includes(q) || f.tags.some((t) => t.toLowerCase().includes(q)));
    if (category !== "all") list = list.filter((f) => f.categoryId === category);
    if (location !== "all") list = list.filter((f) => samePlace(f.location, location));
    if (minExp) list = list.filter((f) => f.experienceYears >= minExp);
    if (sort === "price-asc") list.sort((a, b) => a.hourlyRate - b.hourlyRate);
    else if (sort === "price-desc") list.sort((a, b) => b.hourlyRate - a.hourlyRate);
    else if (sort === "experience") list.sort((a, b) => b.experienceYears - a.experienceYears);
    return list;
  }, [query, category, location, minExp, sort]);

  const activeFilters = (location !== "all" ? 1 : 0) + (minExp ? 1 : 0);

  return (
    <BuyerShell>
      <div className="max-w-2xl lg:max-w-6xl mx-auto px-4 lg:px-6 pt-4 pb-24">
        {/* Header */}
        <div className="mb-4">
          <h1 className="text-xl font-extrabold text-gray-900">Freelancers &amp; Experts</h1>
          <p className="text-sm text-gray-500">Connect with skilled fashion industry professionals for your projects</p>
        </div>
        {/* Search, filters and categories come first: they choose the real listings and the samples (2026-12-22). */}
        <div className="relative mb-3">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            value={query} onChange={(e) => setQuery(e.target.value)}
            placeholder="Search freelancers by name or skill..."
            className="w-full rounded-xl border border-gray-200 bg-white pl-9 pr-3 py-2.5 text-sm placeholder:text-gray-400 focus:outline-none focus:border-brand-buyer"
          />
        </div>

        {/* Controls: Location · Filters · Sort */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-hide mb-3">
          <FilterChip icon={MapPin} label={location === "all" ? "Location" : location} active={location !== "all"}
            items={locations.map((l) => ({ key: l, label: l === "all" ? "All locations" : l }))} value={location} onSelect={(v) => setLocation(String(v))} />
          {/* Filters (experience) */}
          <DropdownMenu>
            <DropdownMenuTrigger className={cn("shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold focus:outline-none", activeFilters ? "border-brand-buyer text-brand-buyer" : "border-gray-200 text-gray-700")}>
              <SlidersHorizontal className="w-3.5 h-3.5" /> Filters{activeFilters ? ` (${activeFilters})` : ""}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-48">
              <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-gray-400">Experience</p>
              {EXPERIENCE.map((x) => (
                <DropdownMenuItem key={x.key} onClick={() => setMinExp(x.key)} className="gap-2 text-sm">
                  <Check className={cn("w-4 h-4", minExp === x.key ? "opacity-100 text-brand-buyer" : "opacity-0")} /> {x.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          {/* Sort */}
          <DropdownMenu>
            <DropdownMenuTrigger className={cn("shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold focus:outline-none", sort !== "recommended" ? "border-brand-buyer text-brand-buyer" : "border-gray-200 text-gray-700")}>
              <ArrowUpDown className="w-3.5 h-3.5" /> Sort
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              {SORTS.map((s) => (
                <DropdownMenuItem key={s.key} onClick={() => setSort(s.key)} className="gap-2 text-sm">
                  <Check className={cn("w-4 h-4", sort === s.key ? "opacity-100 text-brand-buyer" : "opacity-0")} /> {s.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Category pills */}
        <div
          ref={categoryDrag.ref}
          className={cn("flex gap-2 overflow-x-auto pb-1 scrollbar-hide mb-4", categoryDrag.className)}
          onMouseDown={categoryDrag.onMouseDown}
          onMouseMove={categoryDrag.onMouseMove}
          onMouseUp={categoryDrag.onMouseUp}
          onMouseLeave={categoryDrag.onMouseLeave}
          onClickCapture={categoryDrag.onClickCapture}
        >
          {FREELANCER_CATEGORIES.map((c) => (
            <button key={c.id} onClick={() => setCategory(c.id)}
              className={cn("shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors active:scale-95",
                category === c.id ? "border-brand-buyer bg-brand-buyer text-white" : "border-gray-200 text-gray-600 hover:border-brand-buyer/40")}>
              {c.label}
            </button>
          ))}
        </div>

        {/* Real listings first (upload QA H3, 2026-12-16); the labelled sample profiles stay below. */}
        <LiveServiceListings type="freelancer" title="Freelancer listings" categories={FREELANCER_LISTING_CATEGORIES} picked={picked}
          query={query} place={location === "all" ? null : location} sort={LISTING_SORT[sort]} onClear={clearFilters}
          note={minExp || sort === "experience" ? "These listings don't say years of experience, so that choice applies only to the sample profiles below." : undefined} />

        {/* Nothing to say about the samples when none match: the listings above say what matched. */}
        {results.length > 0 && <>
          <SampleProfilesNotice />
          <p className="text-sm text-gray-500 mb-3">{results.length === 1 ? "1 sample profile" : `${results.length} sample profiles`}</p>
          <motion.div variants={listContainer} initial={entrance()} animate="show" className="grid grid-cols-2 lg:grid-cols-3 gap-3">
            {results.map((f) => (
              <motion.div key={f.id} variants={listItem}>
                <Link to={`/freelancers/${f.id}`} className="block rounded-2xl border border-gray-200 bg-white p-3 hover:shadow-md hover:border-gray-300 transition-all">
                  <div className="flex flex-col items-center text-center">
                    <img src={f.avatar} alt={f.name} loading="lazy" decoding="async" className="w-16 h-16 rounded-full object-cover" />
                    <h3 className="mt-2 text-sm font-bold text-gray-900 leading-tight">{f.name}</h3>
                    <p className="text-[11px] text-brand-buyer font-medium">{f.title}</p>
                    <div className="mt-1"><SampleTag /></div>
                    <div className="mt-1 flex items-center gap-0.5 text-[10px] text-gray-400">
                      <MapPin className="w-2.5 h-2.5" /> {f.location}
                    </div>
                    <div className="mt-2 flex flex-wrap justify-center gap-1">
                      {f.tags.slice(0, 2).map((t) => (
                        <span key={t} className="rounded-full bg-gray-100 px-2 py-0.5 text-[9px] font-medium text-gray-600">{t}</span>
                      ))}
                    </div>
                    <p className="mt-2 text-base font-extrabold text-gray-900">₹{f.hourlyRate.toLocaleString("en-IN")}<span className="text-[11px] font-medium text-gray-400">/hr</span></p>
                  </div>
                </Link>
              </motion.div>
            ))}
          </motion.div>
        </>}
      </div>
    </BuyerShell>
  );
};

// Quick filter chip with dropdown
function FilterChip({ icon: Icon, label, active, items, value, onSelect }: {
  icon: typeof MapPin; label: string; active: boolean;
  items: { key: string | number; label: string }[]; value: string | number; onSelect: (v: string | number) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className={cn("shrink-0 inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold focus:outline-none", active ? "border-brand-buyer text-brand-buyer" : "border-gray-200 text-gray-700")}>
        <Icon className="w-3.5 h-3.5" /> {label} <ChevronDown className="w-3 h-3 text-gray-400" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-44 max-h-64 overflow-y-auto">
        {items.map((it) => (
          <DropdownMenuItem key={it.key} onClick={() => onSelect(it.key)} className="gap-2 text-sm">
            <Check className={cn("w-4 h-4", value === it.key ? "opacity-100 text-brand-buyer" : "opacity-0")} /> {it.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export default Freelancers;
