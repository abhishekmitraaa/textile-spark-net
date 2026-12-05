// Gender for apparel listings (2026-12-05, search filters analysis F6).
//
// Seven apparel types (Men's T-Shirts, Men's Shirts, Men's Pants, Men's Jeans, Women's Tops, Women's Dresses, Women's
// Ethnic Wear) ask gender as a multi-choice, `apparelGender`, kept in `products.attributes` on purpose: the column
// `products.gender` holds one value (sellerCategories.ts). The Gender filters (search results, the Following feed's
// `feed_products(p_gender)`) read the column only, so those listings had no gender for them and dropped out of a
// "mens …" search. A listing saved with `apparelGender` now also gets the column, from the one rule here.
//
// JSX-free and import-free, so `node scripts/search-facets-check.mjs` can run it.

const ADULT = new Set(["Men", "Women", "Unisex"]);
const CHILD = new Set(["Boys", "Girls", "Kids", "Baby"]);

/**
 * The one gender a set of answers means, in `products.gender`'s words (Men, Women, Unisex, Kids), or null.
 *  - Men or Women alone: that one. Unisex, or both Men and Women: Unisex.
 *  - Only children's answers (Boys, Girls, Kids, Baby): Kids.
 *  - Adult and children's answers together: the adult answer (a men's tee in boys' sizes is still a men's tee).
 */
export function genderFromApparel(values: unknown): string | null {
  const list = (Array.isArray(values) ? values : typeof values === "string" ? [values] : [])
    .map((v) => String(v ?? "").trim())
    .filter(Boolean);
  const adults = new Set(list.filter((v) => ADULT.has(v)));
  if (adults.has("Unisex") || (adults.has("Men") && adults.has("Women"))) return "Unisex";
  if (adults.has("Men")) return "Men";
  if (adults.has("Women")) return "Women";
  if (list.some((v) => CHILD.has(v))) return "Kids";
  return null;
}
