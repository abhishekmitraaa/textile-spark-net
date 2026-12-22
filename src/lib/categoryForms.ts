// The listing form behind the buyer-side clothing categories (filters plan 2026-12-23, 3.1).
//
// Buyers browse twelve clothing categories that no listing form files into ("Shirt", "Jeans", "Dress", …; 120 of
// production's live listings sit in them). Each holds one kind of garment the form does know, so its listings are asked,
// and filtered by, that kind's questions: a shirt's collar and sleeve, a pair of jeans' waist and wash. Only where the
// form has no category of that name. JSX-free: scripts/search-facets-check.mjs runs it.

export const FORM_FOR_CATEGORY: Readonly<Record<string, string>> = {
  "Shirt": "Men's Shirts",
  "T-shirts/Tops": "Unisex T-Shirts",
  "Jeans": "Men's Jeans",
  "Trousers": "Men's Pants/Trousers",
  "Dress": "Women's Dresses",
  "Ethnic Wear": "Women's Ethnic Wear",
  "Kidswear": "Kids Wear",
  "Accessories": "Fashion Accessories (Unisex)",
};

/** The form category or sub-category a category name is asked by: its own name, else the one it holds. */
export function formNameFor(name: string): string | null {
  return FORM_FOR_CATEGORY[name.trim()] ?? null;
}
