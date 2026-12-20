import { sellerCategories, getCategoryById } from "@/data/sellerCategories";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";

const GROUPS = [
  { type: "product", label: "Products" },
  { type: "service", label: "Services" },
  { type: "freelancer", label: "Freelancer" },
] as const;

/**
 * A listing's category and sub-category as two dropdowns (Mitra, 2026-12-20): registration's first product, where the
 * wall of tiles made it look compulsory, and editing a listing that was saved without one. Upload's first step keeps
 * the tiles.
 */
export function CategoryDropdowns({ category, subCategory, onCategory, onSubCategory }: {
  category: string | null;
  subCategory: string | null;
  onCategory: (id: string) => void;
  onSubCategory: (id: string) => void;
}) {
  const picked = category ? getCategoryById(category) : undefined;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-2">
        <Label htmlFor="listing-category">Category</Label>
        <Select value={category ?? ""} onValueChange={onCategory}>
          <SelectTrigger id="listing-category"><SelectValue placeholder="Select a category" /></SelectTrigger>
          <SelectContent>
            {GROUPS.map((g) => (
              <SelectGroup key={g.type}>
                <SelectLabel>{g.label}</SelectLabel>
                {sellerCategories.filter((c) => c.type === g.type && !c.buyerOnly).map((c) => (
                  <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                ))}
              </SelectGroup>
            ))}
          </SelectContent>
        </Select>
      </div>
      {picked && (
        <div className="space-y-2">
          <Label htmlFor="listing-subcategory">Sub-category</Label>
          {/* Keyed by the category: a new category starts with no sub-category picked. */}
          <Select key={picked.id} value={subCategory ?? ""} onValueChange={onSubCategory}>
            <SelectTrigger id="listing-subcategory"><SelectValue placeholder="Select a sub-category" /></SelectTrigger>
            <SelectContent>
              {picked.subCategories.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      )}
    </div>
  );
}
