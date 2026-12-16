// A listing's category answers as the products columns and `attributes` the listing form writes (Upload.tsx's insert),
// for the first product at registration (Mitra, 2026-12-09: "make sure the category I am selecting I only get all the
// attributes of that product category"). submit_vendor_registration() stores them (migration 20261209100000). Pure.

import { genderFromApparel, impliedGender } from "@/lib/apparelGender";
import { productAttributes, type Attributes } from "@/lib/formAttributes";
import { keepSubType } from "@/lib/uploadForm";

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
export function listingColumns(
  values: Values,
  askedIds: string[],
  extra: {
    subType?: string | null;
    /** The sub-category picked (sellerCategories ids): its name may say the gender (impliedGender). */
    subCategoryId?: string | null;
    /** The questions shown, so a picked "product type" a question already answers isn't stored twice (keepSubType). */
    subTypeFields?: { id: string; label: string; type?: string; options?: string[] }[];
  } = {},
): ListingColumns {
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
  // Gender in the filter's words (Men, Women, Kids, Unisex; upload QA M7, 2026-12-16): the apparel types' multi-choice
  // where asked, else a single answer ("Boys" is Kids), else what the sub-category's name says. A children's type is
  // Kids whatever the boys / girls answer; that answer is kept in attributes for the product page.
  const implied = impliedGender(extra.subCategoryId);
  const said = str("gender");
  let gender = askedIds.includes("apparelGender") ? genderFromApparel(arr("apparelGender")) : null;
  if (!gender && said) gender = genderFromApparel([said]);
  if (implied === "Kids") gender = "Kids";
  gender = gender ?? implied ?? said;
  const attributes = productAttributes(values);
  delete attributes.sku;
  if (said && said !== gender) attributes.gender = said;
  if (extra.subType && keepSubType(extra.subTypeFields ?? [], extra.subType, values)) attributes.subType = extra.subType;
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
