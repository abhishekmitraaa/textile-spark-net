// A listing's category answers as the products columns and `attributes` the listing form writes (Upload.tsx's insert),
// for the first product at registration (Mitra, 2026-12-09: "make sure the category I am selecting I only get all the
// attributes of that product category"). submit_vendor_registration() stores them (migration 20261209100000). Pure.

import { genderFromApparel } from "@/lib/apparelGender";
import { productAttributes, type Attributes } from "@/lib/formAttributes";

type Values = Record<string, string | string[]>;

export interface ListingColumns {
  fabric: string | null;
  gsm: string | null;
  fit_type: string | null;
  gender: string | null;
  sizes: string[];
  colour: string | null;
  pattern: string[];
  occasion: string[];
  neck_type: string | null;
  sleeve_type: string | null;
  collar_type: string | null;
  country_of_origin: string | null;
  waist_sizes: string[];
  lengths: string[];
  location: string | null;
  attributes: Attributes;
}

/**
 * The columns and attributes of one listing's answers. `askedIds` are the questions the form showed: where it asked the
 * apparel types' Gender (apparelGender), that decides the gender column, as on the listing form.
 */
export function listingColumns(values: Values, askedIds: string[], extra: { subType?: string | null } = {}): ListingColumns {
  const str = (id: string): string | null => {
    const v = values[id];
    return typeof v === "string" && v.trim() !== "" ? v.trim() : null;
  };
  const arr = (id: string): string[] => {
    const v = values[id];
    return Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean) : [];
  };
  // Colour: a multi-select (colors), a single select (color) or a free-text count ("20+ colors"); the column holds one.
  const colours = arr("colors");
  const colour = colours[0] ?? str("color") ?? str("colors");
  const gender = askedIds.includes("apparelGender") ? genderFromApparel(arr("apparelGender")) : str("gender");
  const attributes = productAttributes(values);
  delete attributes.sku;
  if (extra.subType) attributes.subType = extra.subType;
  if (colours.length > 1) attributes.colours = colours;
  return {
    fabric: str("fabric"),
    gsm: str("gsm"),
    fit_type: str("fit") ?? str("fit_type"),
    gender,
    sizes: arr("sizes"),
    colour,
    pattern: arr("pattern"),
    occasion: arr("occasion"),
    neck_type: str("neckType"),
    sleeve_type: str("sleeveType"),
    collar_type: str("collarType"),
    country_of_origin: str("originCountry"),
    waist_sizes: arr("waistSizes"),
    lengths: arr("lengths"),
    location: str("location"),
    attributes,
  };
}
