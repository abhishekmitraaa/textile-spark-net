# Upload QA fixes: High and Medium (plan, 2026-12-16)

Mitra: "fix all the high and medium ones" (findings in `documentation/upload-route-qa-2026-12-16.md`). Branch
`fix/upload-qa-2026-12-16`; migration `20261216100000_upload_qa_fixes.sql`. Release = migration on production, then a
push to main, on Mitra's yes.

## Decisions taken (each can be changed)

- **H1 / H2 — service and freelancer listings are listings.** They are saved in `products` like any listing: the same
  review, photos, plan limit, `search_text`, embedding and lead matching. (The 70 sample service listings already live
  there; registration's first product already saves them.) No new table. The Pricing step hides the colour row, sizes
  and the customisation switch for them; the product page calls its specifications "Service details" and leaves out
  "Made in" and the customisation card.
- **H3 — corrected.** `/services` and `/freelancers` already show the sample providers as labelled "Sample profiles"
  with no ratings, reviews, Chat or Call (Mitra, 2026-11-18, "Keep, remove fakes"). Kept as decided; the pages now show
  the real service / freelancer listings first, and the unused made-up ratings and reviews are removed from the data files.
- **M1** Printing Machines' "Colors/Stations" key becomes `colorStations` (kept in attributes). Existing listings move.
- **M2** Paper weight is `paperGsm` (Hang Tags, Paper Bags, Tissue Paper); Woven Fabrics, Linings & Interlinings use `gsm`
  for "Weight (GSM)", so fabric weight is always `products.gsm`. Existing listings move.
- **M3** A required category-level question is asked in Details and checked (Upload and registration's first product),
  not in the collapsed Optional box.
- **M4** A category can give a base question its own options: a category-level question with the base question's key
  replaces it. Certifications get their own lists for Machinery, Chemicals & Dyes, Packaging and Cosmetics (Cosmetics'
  second "Certifications" is merged into the one). Sustainable Fabrics' "Certification" becomes the same key.
- **M5** Country of Origin offers 27 countries and "Other".
- **M6** The unit list depends on the category (litre, pair, cone, roll, carton, pack added; `moq_text()` and `moqWithUnit()`
  know them).
- **M7** Gender: a sub-category whose name says it gives it (Men's …, Women's …, Kids …, Unisex T-Shirts, Bras, Sarees…);
  Activewear, Winter Wear and Nightwear ask it; every answer is written in the filter's words (Men / Women / Kids / Unisex);
  a seller's own words (Boys, Girls) are kept and shown. Mannequins offer Men / Women / Kids / Unisex. Existing listings
  get their gender filled the same way.
- **M8** Buyers see every colour (page, specification, Request Quotation); the false "only the first colour is saved"
  warning goes.
- **M9** Picking a "product type" fills the matching Details answer; the type is kept separately only when no Details
  question asks it. The dead `mens-shorts` list goes.
- **M10** Fit reads `products.fit_type` for fit, `products.colour` for colour (as well as every colour), and the fibres
  for fabric; the requirement forms' certifications point at the listing key.
- **M11** `search_text` (and `fts`) become labelled: "Category: Packaging › Polybags. Fabric: …. Sizes: …. Gender: ….
  Made in: …. MOQ: 500 pieces. Material: …". SKU left out. Every listing is queued for a new embedding once (281 on
  production). New column `products.parent_category_name`, kept by the category triggers.
- **M12** One home each, for new listings and requirements: Dyes, Chemicals, Finishes → Chemicals & Dyes; Raw Materials ›
  Elastics and Tapes & Cords → Trims (Elastic, Lace & Tapes); Trims › Interlining → Raw Materials › Linings & Interlinings;
  Trims › Labels → Labels & Tags (Woven / Printed Labels). Existing listings move; old requirements keep their category.
  Raw Materials › Laces & Nets (lace and net fabric) stays apart from Trims › Lace & Tapes (narrow trims).

## Checks

Typecheck, build, i18n, rls, check:fields, search-facets, category slots; the migration's self-checks; the upload QA run
again (all 182 combinations) plus a spec for the fixes; Fit before/after on the local stack.
