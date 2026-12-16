import { useEffect, useId, useRef, useState } from "react";
import { MapPin } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { placeSuggestions, type PlaceSuggestion } from "@/lib/placeSuggestions";

/**
 * A text field that suggests places as the seller types (src/lib/placeSuggestions.ts). Typing stays free: a place
 * that isn't suggested can still be written in full. Picking one fills the field and tells the form (`onPick`), which
 * sets Country of Origin from it.
 */
export function PlaceInput({ id, value, onChange, onPick, placeholder }: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  onPick?: (place: PlaceSuggestion) => void;
  placeholder?: string;
}) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<PlaceSuggestion[]>([]);
  const [active, setActive] = useState(-1);
  const [loading, setLoading] = useState(false);
  // Only what the seller typed is looked up: a value filled by a pick (or loaded with the listing) isn't.
  const typed = useRef(false);

  useEffect(() => {
    if (!typed.current) return;
    const q = value.trim();
    if (q.length < 2) { setItems([]); setLoading(false); return; }
    const ctrl = new AbortController();
    setLoading(true);
    const t = window.setTimeout(() => {
      void placeSuggestions(q, ctrl.signal).then((found) => {
        if (ctrl.signal.aborted) return;
        setItems(found);
        setActive(-1);
        setLoading(false);
      });
    }, 250);
    return () => { ctrl.abort(); window.clearTimeout(t); };
  }, [value]);

  const pick = (p: PlaceSuggestion) => {
    typed.current = false;
    onChange(p.value);
    onPick?.(p);
    setOpen(false);
    setItems([]);
  };

  const showList = open && value.trim().length >= 2 && (items.length > 0 || loading);

  return (
    <div className="relative">
      <Input
        id={id}
        value={value}
        autoComplete="off"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        placeholder={placeholder}
        onChange={(e) => { typed.current = true; setOpen(true); onChange(e.target.value); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === "Escape") { setOpen(false); return; }
          if (!showList || items.length === 0) return;
          if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => (i + 1) % items.length); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => (i <= 0 ? items.length - 1 : i - 1)); }
          else if (e.key === "Enter" && active >= 0) { e.preventDefault(); pick(items[active]); }
        }}
      />
      {showList && (
        <div className="absolute left-0 right-0 top-full z-40 mt-1 overflow-hidden rounded-lg border border-border bg-background shadow-lg">
          <ul id={listId} role="listbox" aria-label="Suggested places" className="max-h-64 overflow-y-auto py-1">
            {items.length === 0 && loading && (
              <li className="px-3 py-2 text-sm text-muted-foreground">Finding places…</li>
            )}
            {items.map((p, i) => (
              <li
                key={`${p.value}-${p.countryCode}-${i}`}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                // mousedown, not click: the field's blur would close the list before a click landed.
                onMouseDown={(e) => { e.preventDefault(); pick(p); }}
                onMouseEnter={() => setActive(i)}
                className={cn("flex cursor-pointer items-start gap-2 px-3 py-2 text-sm", i === active && "bg-muted")}
              >
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0">
                  <span className="block truncate font-medium text-foreground" data-no-translate>{p.value}</span>
                  {p.country && <span className="block truncate text-xs text-muted-foreground" data-no-translate>{p.country}</span>}
                </span>
              </li>
            ))}
          </ul>
          <p className="border-t border-border px-3 py-1 text-[10px] text-muted-foreground">Places © OpenStreetMap contributors</p>
        </div>
      )}
    </div>
  );
}
