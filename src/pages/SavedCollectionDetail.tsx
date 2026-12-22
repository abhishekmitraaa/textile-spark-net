import { byPrice } from "@/lib/currency";
import { moqLabel } from "@/lib/moq";
import { useDisplayCurrency } from "@/contexts/DisplayCurrencyContext";
import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "@/lib/toast";
import BuyerShell from "@/components/buyer/BuyerShell";
import { SavedSyncGate } from "@/pages/SavedCollections";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  useSaved,
  folderProducts,
  removeFromFolder,
  ALL_SAVES_ID,
  type SavedProduct,
} from "@/lib/savedStore";
import { useListingFilters } from "@/hooks/useListingFilters";
import { useOverlayState } from "@/hooks/useBackCloses";
import { AppliedFilters, FilterSheet, TypeChips } from "@/components/filters/FilterPanels";
import { useCallVendor } from "@/lib/queries/calls";
import CardLinkOverlay, { ABOVE_CARD_LINK } from "@/components/buyer/CardLinkOverlay";
import {
  ArrowLeft,
  LayoutGrid,
  List as ListIcon,
  Trash2,
  ArrowUpDown,
  Filter,
  Check,
  Bookmark,
  MapPin,
  Phone,
  MessageCircle,
  Star,
  Clock,
  BadgeCheck,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { cdnUrl } from "@/lib/imageCdn";
import { RatingChip } from "@/components/buyer/RatingChip";

type SortKey = "recent" | "price-asc" | "price-desc" | "rating";

// A list of listings from many sellers: where a seller is based filters little, the rest is as on Search Results.
const LIST_SKIP = ["supplier"] as const;
const SORTS: { key: SortKey; label: string }[] = [
  { key: "recent", label: "Recently Added" }, { key: "price-asc", label: "Price: Low to High" },
  { key: "price-desc", label: "Price: High to Low" }, { key: "rating", label: "Top Rated" },
];

// ── Grid card (Chat + Call Now + selectable) ──
function GridCard({ p, folderId, selected, onToggleSelect }: {
  p: SavedProduct; folderId: string; selected: boolean; onToggleSelect: () => void;
}) {
  const { showText } = useDisplayCurrency();
  const navigate = useNavigate();
  const callVendor = useCallVendor();
  return (
    <div className="rounded-xl border border-gray-200 overflow-hidden bg-white">
      <Link to={`/product/${p.id}`} className="relative aspect-[4/5] block bg-gray-100">
        <img src={cdnUrl(p.image)} alt={p.name} className="absolute inset-0 w-full h-full object-cover" />
        <div className="absolute bottom-1.5 right-1.5 text-[8px] font-semibold text-white/70 bg-black/30 px-1.5 py-0.5 rounded">COSORA</div>
        <button
          onClick={(e) => { e.preventDefault(); onToggleSelect(); }}
          aria-label={selected ? "Deselect" : "Select"}
          className={cn(
            "absolute top-2 right-2 w-6 h-6 rounded-md flex items-center justify-center border-2 transition-colors",
            selected ? "bg-brand-buyer border-brand-buyer" : "bg-white/90 border-gray-400"
          )}
        >
          {selected && <Check className="w-3.5 h-3.5 text-white" strokeWidth={3} />}
        </button>
        {/* The listing's real rating, and nothing without reviews (2026-12-07). */}
        <RatingChip rating={p.rating} size="xs" className="absolute bottom-2 left-2" />
      </Link>
      <div className="relative p-2">
        <CardLinkOverlay to={`/product/${p.id}`} />
        <p className="text-xs font-bold text-brand-buyer">{showText(p.price)}{p.moq && <> | {moqLabel(p.moq)}</>}</p>
        <p className="text-[10px] text-gray-600 mt-1 truncate">{p.name}{p.manufacturer && <> | <span className="font-bold">{p.manufacturer}</span></>}</p>
        <div className="flex items-center gap-0.5 mt-1 text-[10px] text-gray-500">
          <MapPin className="w-2.5 h-2.5 shrink-0" /> <span className="truncate">{p.location}</span>
        </div>
        <div className={cn(ABOVE_CARD_LINK, "flex gap-1.5 mt-2")}>
          <button onClick={() => navigate(`/chats/${p.vendorId}`)} className="flex-1 flex items-center justify-center gap-1 border border-gray-200 rounded-lg py-1.5 text-[11px] font-semibold text-gray-700">
            <MessageCircle className="w-3 h-3" /> Chat
          </button>
          <button onClick={() => callVendor(p.vendorId, p.name)} className="flex-1 flex items-center justify-center gap-1 bg-brand-buyer text-white rounded-lg py-1.5 text-[11px] font-bold">
            <Phone className="w-3 h-3" /> Call
          </button>
        </div>
      </div>
    </div>
  );
}

// ── List row (matches the wishlist list-view reference) ──
function ListRow({ p, folderId }: { p: SavedProduct; folderId: string }) {
  const { showText } = useDisplayCurrency();
  const navigate = useNavigate();
  const callVendor = useCallVendor();
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-3">
      <div className="flex gap-3">
        <Link to={`/product/${p.id}`} className="relative w-20 h-24 shrink-0 rounded-lg overflow-hidden bg-gray-100">
          <img src={cdnUrl(p.image)} alt={p.name} className="w-full h-full object-cover" />
          <span className="absolute top-1 left-1 w-6 h-6 rounded-full bg-white/90 flex items-center justify-center">
            <Bookmark className="w-3.5 h-3.5 fill-brand-buyer text-brand-buyer" />
          </span>
        </Link>
        <div className="relative min-w-0 flex-1">
          <CardLinkOverlay to={`/product/${p.id}`} />
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-gray-900 leading-snug">{p.name}</h3>
              <p className="inline-flex items-center gap-1 text-xs text-brand-buyer font-medium">
                {p.manufacturer} {p.verified && <BadgeCheck className="w-3 h-3" />}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 mt-0.5 text-[11px] text-gray-500">
            <MapPin className="w-3 h-3 shrink-0" /> <span className="truncate">{p.location}</span>
          </div>
          {p.rating > 0 && (
            <div className="flex items-center gap-1 mt-0.5 text-[11px] text-gray-600">
              <Star className="w-3 h-3 text-yellow-400 fill-yellow-400" />
              <span className="font-bold">{p.rating.toFixed(1)}</span>
              {p.reviews ? <span className="text-gray-400">({p.reviews} reviews)</span> : null}
            </div>
          )}
          <p className="text-sm font-bold text-gray-900 mt-1">{showText(p.price)}</p>
          <div className="flex items-center gap-2 text-[11px] text-gray-500">
            <span>{moqLabel(p.moq)}</span>
            <span className="inline-flex items-center gap-0.5"><Clock className="w-3 h-3" /> {p.timeAgo}</span>
          </div>
        </div>
      </div>
      <div className="flex items-center gap-2 mt-2.5">
        <button onClick={() => navigate(`/chats/${p.vendorId}`)} className="flex-1 flex items-center justify-center gap-1.5 border border-gray-200 rounded-lg py-2 text-xs font-semibold text-gray-700">
          <MessageCircle className="w-3.5 h-3.5" /> Chat
        </button>
        <button onClick={() => callVendor(p.vendorId, p.name)} className="flex-1 flex items-center justify-center gap-1.5 bg-brand-buyer text-white rounded-lg py-2 text-xs font-bold">
          <Phone className="w-3.5 h-3.5" /> Call Now
        </button>
        <button
          onClick={() => void removeFromFolder(folderId, p.id).then((ok) => { if (ok) toast(folderId === ALL_SAVES_ID ? "Removed from My Saves" : "Removed from this folder"); })}
          aria-label="Remove"
          className="shrink-0 w-9 h-9 rounded-lg border border-gray-200 flex items-center justify-center text-gray-400 hover:text-brand-buyer hover:border-brand-buyer/40 transition-colors"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

const SavedCollectionDetail = () => {
  const { collectionId = ALL_SAVES_ID } = useParams();
  const navigate = useNavigate();
  const saved = useSaved();

  const folder = saved.folders.find((f) => f.id === collectionId);
  const [view, setView] = useState<"grid" | "list">("grid");
  const [sort, setSort] = useState<SortKey>("recent");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // The same filters as Search Results, over the folder's listings (filters plan 2026-12-23): FILTER held one switch,
  // "Verified vendors only".
  const inFolder = useMemo(() => folderProducts(saved, collectionId), [saved, collectionId]);
  const folderIds = useMemo(() => inFolder.map((p) => p.id), [inFolder]);
  const listFilters = useListingFilters({ ids: folderIds, exclude: LIST_SKIP, categoryLabel: "Category" });
  const [filtersOpen, setFiltersOpen] = useOverlayState();

  const products = useMemo(() => {
    const sorted = inFolder.filter((p) => listFilters.matches(p.id));
    if (sort === "price-asc") sorted.sort(byPrice(1));
    else if (sort === "price-desc") sorted.sort(byPrice(-1));
    else if (sort === "rating") sorted.sort((a, b) => b.rating - a.rating);
    else sorted.sort((a, b) => b.savedAt - a.savedAt);
    return sorted;
  }, [inFolder, listFilters, sort]);

  const toggleSelect = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const deleteSelected = () => {
    if (selected.size === 0) { toast("Select items to remove"); return; }
    // Each removal waits for the database and is put back with a message when refused (review M-19).
    void Promise.all([...selected].map((id) => removeFromFolder(collectionId, id))).then((done) => {
      const n = done.filter(Boolean).length;
      if (n) toast(`Removed ${n} item${n > 1 ? "s" : ""}`);
    });
    setSelected(new Set());
  };

  if (!folder) {
    // While the saves are being read (or the read failed) the folder isn't known yet: SavedSyncGate says so, and
    // "no longer exists" is only for a folder the loaded saves don't have (review M-20).
    return (
      <BuyerShell>
        <div className="max-w-2xl mx-auto px-4">
          <SavedSyncGate>
            <div className="py-16 text-center">
              <p className="text-sm text-gray-500">This folder no longer exists.</p>
              <button onClick={() => navigate("/saved")} className="mt-4 text-sm font-semibold text-brand-buyer">Back to My Saves</button>
            </div>
          </SavedSyncGate>
        </div>
      </BuyerShell>
    );
  }

  const sortLabel = SORTS.find((s) => s.key === sort)?.label ?? "Sort";

  return (
    <BuyerShell>
      <div className="max-w-2xl mx-auto px-4 pt-3 pb-24">
        {/* Title row */}
        <div className="flex items-center gap-2 mb-3">
          <button onClick={() => navigate("/saved")} aria-label="Back" className="-ml-1 p-1">
            <ArrowLeft className="w-5 h-5 text-gray-700" />
          </button>
          <h1 className="flex-1 text-lg font-bold text-gray-900 truncate">{folder.name}</h1>
          <button onClick={deleteSelected} aria-label="Delete selected" className="p-1.5 text-gray-500 hover:text-brand-buyer">
            <Trash2 className="w-4 h-4" />
          </button>
          <div className="flex items-center rounded-lg border border-gray-200 p-0.5">
            <button onClick={() => setView("grid")} className={cn("p-1.5 rounded-md", view === "grid" ? "bg-brand-buyer text-white" : "text-gray-400")} aria-label="Grid view">
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
            <button onClick={() => setView("list")} className={cn("p-1.5 rounded-md", view === "list" ? "bg-brand-buyer text-white" : "text-gray-400")} aria-label="List view">
              <ListIcon className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Sort / Filter */}
        {inFolder.length > 0 && (
          <>
            <div className="grid grid-cols-2 border-y border-gray-200 divide-x divide-gray-200 mb-3">
              <DropdownMenu>
                <DropdownMenuTrigger className="flex min-h-[44px] items-center justify-center gap-1 py-2.5 text-xs font-semibold text-gray-700 focus:outline-none">
                  <ArrowUpDown className="w-3.5 h-3.5" /> {sort === "recent" ? "SORT" : sortLabel}
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-48">
                  {SORTS.map((o) => (
                    <DropdownMenuItem key={o.key} onClick={() => setSort(o.key)} className="gap-2 text-sm">
                      <Check className={cn("w-4 h-4", sort === o.key ? "opacity-100 text-brand-buyer" : "opacity-0")} /> {o.label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
              <button type="button" onClick={() => { listFilters.load(); setFiltersOpen(true); }}
                className={cn("flex min-h-[44px] items-center justify-center gap-1.5 py-2.5 text-xs font-semibold", listFilters.active ? "text-brand-buyer" : "text-gray-700")}>
                <Filter className="w-3.5 h-3.5" /> FILTER
                {listFilters.active > 0 && <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-brand-buyer px-1 text-[10px] font-bold text-white">{listFilters.active}</span>}
              </button>
            </div>
            <TypeChips facet={listFilters.facets.find((f) => f.id === "category")} selections={listFilters.picks}
              onOnly={listFilters.setValues} total={listFilters.countWithout("category")} className="mb-3 -mx-4 px-4" />
            <AppliedFilters facets={listFilters.facets} selections={listFilters.picks} onToggle={listFilters.toggle}
              onClearFacet={listFilters.clearFacet} onClear={listFilters.clear} className="mb-3 -mx-4 px-4" />
          </>
        )}

        {/* Items */}
        {products.length === 0 && inFolder.length > 0 ? (
          <div className="py-16 text-center">
            <Filter className="w-9 h-9 text-gray-300 mx-auto mb-3" />
            <p className="text-sm text-gray-500">No saved items match these filters.</p>
            <button onClick={listFilters.clear} className="mt-3 text-sm font-semibold text-brand-buyer">Clear filters</button>
          </div>
        ) : products.length === 0 ? (
          <div className="py-16 text-center">
            <Bookmark className="w-10 h-10 text-gray-300 mx-auto mb-3" />
            <p className="text-sm text-gray-500">No items in this folder yet.</p>
            <Link to="/home/new-arrivals" className="mt-4 inline-block text-sm font-semibold text-brand-buyer hover:underline">Browse products</Link>
          </div>
        ) : view === "grid" ? (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {products.map((p) => (
              <GridCard key={p.id} p={p} folderId={collectionId} selected={selected.has(p.id)} onToggleSelect={() => toggleSelect(p.id)} />
            ))}
          </div>
        ) : (
          <div className="space-y-3">
            {products.map((p) => <ListRow key={p.id} p={p} folderId={collectionId} />)}
          </div>
        )}
      </div>
      <FilterSheet open={filtersOpen} onClose={() => setFiltersOpen(false)} subtitle={<span data-no-translate>{folder.name}</span>}
        facets={listFilters.facets} selections={listFilters.picks} onToggle={listFilters.toggle} onRange={listFilters.setRange}
        onClear={listFilters.clear} resultCount={products.length} />
    </BuyerShell>
  );
};

export default SavedCollectionDetail;
