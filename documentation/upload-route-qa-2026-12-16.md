# Upload route QA: every category × sub-category (2026-12-16)

Mitra: "act as a senior QA … test the entire upload route … file each category of product as a vendor manually through
the seller side, each type with each sub category … check if the details are relevant to the category I selected (if I
select Services I should not get Fabric type or GSM) … check each data entry is connected to the table and not
abandoned, and is shown to the buyer (what is relevant to the buyer). This information will be needed for optimising
the vector database for vendor matching to the buyer."

Scope taken: test and report. No app code was changed; every fix below is a proposal for Mitra to pick.

> **Status (2026-12-16, later the same day):** Mitra, "fix all the high and medium ones". Every High and Medium item is
> fixed on branch `fix/upload-qa-2026-12-16` (plan `documentation/upload-qa-fixes-plan-2026-12-16.md`, migration
> `20261216100000`); **LIVE 2026-12-16** (main d5aaab2). **H3 was corrected:** the sample profiles are labelled and show no ratings or reviews
> (see H3). **Low items:** L5 went with M7 / M8; L1–L4, L6 and L7 are fixed on branch `fix/upload-qa-lows-2026-12-16`
> (plan `documentation/upload-qa-lows-plan-2026-12-16.md`, migration `20261216120000`).

## How it was tested

- **What sellers see is production's.** The listing form builds its questions from `public.attribute_definitions`
  (super admins edit them). Production's rows were exported read-only and compared with the code lists
  (`src/data/sellerCategories.ts`): 0 differences. The local stack's questions and category rows hash equal to
  production's.
- **182 combinations**, every category and sub-category `/upload` offers: 110 product, 49 service and 23 freelancer.
- **Filled through the real form** in a browser, as a seller fills it, one combination at a time
  (`tests/local/upload-qa.spec.ts`, app from `main` 6b1a48c on the local stack, a registered VIP test seller): the
  category, the sub-category, the "product type" when offered, every Details question, every question in the collapsed
  Optional box, one photo, a price and a unit, then Publish.
- **Then checked, for every answer:** where the database kept it (a `products` column, `products.attributes`, or
  nowhere), whether it reaches `products.search_text` (the text the embedding is made from), and whether a signed-out
  buyer sees it on the product page once the listing is approved.
- Two targeted checks: the cosmetics "Brand Name *" question, and a service's Save as Draft.
- Read-only checks on production: live listings, the lead-alert matching function, the live `/services` bundle.
- Raw results: `.claude/tmp/upload-qa/` (matrix, per-combination JSON, screenshots of each Details, Pricing and buyer
  page). The full answer-by-answer table is `documentation/upload-field-matrix-2026-12-16.csv`.

## Results in numbers

184 browser tests passed (the 182 combinations and the 2 targeted checks) in 44 minutes, with no page errors.

| | Answers | Result |
|---|---|---|
| Product listings published | 110 of 110 | every one saved, approved, opened as a buyer |
| Product answers stored | 1,481 of 1,481 | exactly as entered: 640 in a `products` column, 841 in `attributes`; **none lost** |
| Shown to a signed-out buyer | 1,453 of 1,481 | 985 as specification rows, 110 MOQ in the header, 110 "Made in …", 110 customisation badge, 110 location line, 28 sizes block |
| Shown only in part | 28 | colour lists: only the first colour (UQ-M8) |
| In the embedding text (`search_text`) | 1,001 of 1,481 | not in it: location 110, country 110, customisation 110, MOQ 109, sizes 26, lengths 5, gender 5, waist sizes 3 (UQ-M11) |
| Service and freelancer listings | 72 of 72 told "submitted" | **0 saved**: 588 answers written nowhere; a dump of the whole database holds none of their names or answers; all 72 left their answers in the form (UQ-H1) |

So for products, nothing a seller types is abandoned: every answer reaches the table and the buyer's page. What goes
wrong is what some answers mean (UQ-M1, M2, M7, M9), what matching can read (UQ-M10, M11), and services, which are
dropped whole.

## The answer to "Services shouldn't get Fabric or GSM"

Correct today: no service or freelancer form asks Fabric, GSM, sizes or any garment question. Their questions are
about the service (print types, capacity, software, turnaround, years of experience). The relevance problems are
inside the product side and on the Pricing step (below). The much bigger problem for services is that **nothing they
fill in is kept** (UQ-H1).

## Findings

Severity: **High** loses data or shows buyers something false; **Medium** stores or shows a wrong or misleading value,
or breaks matching; **Low** is a form that asks the wrong thing or asks twice.

### High

- **UQ-H1 Service and freelancer listings are thrown away, with a false confirmation.** All 72 service and freelancer
  combinations: the seller fills every step, taps Publish, and sees "Service submitted! Your … is now pending review"
  (freelancers: "Profile submitted!"). Nothing is written anywhere: no row in any table, no photo uploaded
  (`Upload.tsx` returns before any write: "Only product listings are persisted in this phase"). Save as Draft shows the
  same "submitted … pending review". The answers stay in the tab, and the next visit to Upload says "We kept what you
  typed before". This breaks the rule "a registration that was not saved must never look like one that was".
- **UQ-H2 Real service sellers can never be matched to a buyer.** Buyers can post requirements for software, design,
  marketing, photography and freelance work (requirement forms `software`, `designer`, `marketing`, `photography`,
  `freelancer`). Lead alerts (`admin.lead_alert_fanout`) choose sellers who have live listings in the category, or whose
  catalogue embedding (built from their live listings) is near the requirement. A service seller can't create a
  listing (UQ-H1), so has no listing and no catalogue embedding, and is never told. The only service "listings" on
  production are the 70 seeded sample listings.
- **UQ-H3 (corrected) The buyer's B2B Services and Freelancer pages could only show sample profiles.** `/services` and
  `/freelancers` render `src/lib/serviceVendorsData.ts` and `src/lib/freelancersData.ts`: made-up companies and people.
  As first written here, this finding said they showed made-up ratings and reviews; they don't. The pages say "Sample
  profiles" at the top, tag every card, and render no rating, review, Chat or Call: Mitra decided that on 2026-11-18
  ("Keep, remove fakes", review H-13). The data files still carried unused invented ratings and reviews. What was wrong:
  a real seller's service never reached these pages (UQ-H1). Fixed: real listings first, samples below, the unused
  ratings and reviews deleted.

### Medium

- **UQ-M1 Printing Machines' "Colors/Stations" is saved as the listing's colour.** The question's key is `colors`
  (a number), which the form writes to `products.colour`. The buyer sees "Colour: 8" in the specifications and an
  "Available Colors: 8" chip, and the Request Quotation offers colour "8". One live production listing shows
  "Colour: 6".
- **UQ-M2 "GSM" means two things, and fabric weight is in two places.** Hang Tags (paper GSM), Paper Bags and Tissue
  Paper write paper weight into `products.gsm`, the fabric-weight column behind the buyer's "GSM (fabric weight)"
  filter, the "GSM" specification and the Fit ranking. Woven Fabrics, Linings & Interlinings and Trims › Interlining ask
  "Weight (GSM)" under the key `weight`, kept in `attributes`, so real fabric GSM for those never reaches the GSM filter
  or Fit.
  Production: three non-fabric sub-categories carry `gsm`.
- **UQ-M3 Cosmetics' required "Brand Name *" and "Private Label / White Label Available? *" are never required.** They
  are category-level questions, which the form puts in the collapsed "Optional" box, with a red star. The required
  check reads only the Details box. A skincare listing published with neither (targeted check passed: both absent from
  the row).
- **UQ-M4 "Certifications" offers textile certifications to every product category.** The base question lists
  OEKO-TEX, GOTS, BCI, GRS, Fair Trade, SA8000, WRAP, Sedex, BSCI, OCS and ISO 9001 to machinery, chemicals and dyes,
  cosmetics, packaging, watches and sunglasses. Machinery needs CE / BIS / ISO; chemicals ZDHC, REACH, bluesign;
  packaging FSC or recyclable / compostable. Cosmetics is asked "Certifications" twice (the textile list in Details, its
  own list in Optional); Sustainable Fabrics asks "Certification *" and "Certifications".
- **UQ-M5 Country of Origin (required) offers 8 countries.** India, China, Vietnam, Bangladesh, Turkey, Pakistan,
  Indonesia, Sri Lanka. A Juki or Brother machine (Japan), Korean or French cosmetics, German or Swiss dyes, a Swiss
  watch, Italian fabric: the seller must pick a wrong country to publish.
- **UQ-M6 The unit list doesn't fit most categories.** Every product category gets Per Yard / Meter / Kilogram /
  Piece / Dozen / Set. No litre or millilitre (cosmetics, chemicals, dyes), pair (footwear, socks, gloves), cone or
  roll (threads, yarn, tapes, elastics, labels), box / carton / ream (packaging) or per 1,000 (labels, buttons). The
  MOQ is shown in the same unit ("MOQ 150 yards").
- **UQ-M7 Gender is missing on most apparel, so the Gender filter can't find it.** Only seven sub-categories ask
  gender, and only in the collapsed Optional box (plus Kids Wear, Footwear and Other Ready-made Garments). Women's
  Pants, Unisex T-Shirts, Activewear, Winter Wear, Bras, Briefs & Panties, Lingerie Sets, Shapewear, Nightwear, Sarees,
  Lehengas, Petticoats, Men's Innerwear, Men's Ethnic Wear and Men's / Women's / Kids' Footwear never ask, although
  most names say it: `products.gender` stays empty, the buyer's Gender filter skips them, and gender isn't in the
  embedding text. Mannequins' "Gender" (Male / Female / Abstract) writes words the buyer filter doesn't use (one live
  listing says "Female").
- **UQ-M8 Buyers see only the first colour.** A seller picks several colours; all are kept (`attributes.colours`), but
  the product page and Request Quotation show only the first. The form still warns "Only the first colour is saved …
  Multiple colours per product are not supported yet", which has been untrue since 2026-10-17.
- **UQ-M9 The "product type" step asks the same question again (29 of 34).** The sub-category step offers a "Select
  product type" list for 34 sub-categories; 29 repeat a Details question, most with the identical list (Bags › Bag
  Type, Sewing Machines › Machine Type, Knitted Fabrics › Knit Type, every cosmetics sub-category › Product Type, Men's
  Jeans' types are its Fit list). Both answers are kept, shown and embedded, and they can disagree: the test listing
  shows "Type: Tote Bag" and "Bag Type: Backpack". The list also names a sub-category that doesn't exist (`mens-shorts`).
- **UQ-M10 Matching (Fit ranking) can't read three listing answers.** Fit compares a buyer's requirement answers with
  the seller's live listings by `match_key`. (a) **Fit**: listings keep it in `products.fit_type`; Fit looks in
  `attributes.fit`, which is never there, so a buyer's fit never counts. (b) **Colour**: Fit reads `attributes.colours`,
  which exists only when 2+ colours are picked, and never `products.colour`; a single-colour listing never matches on
  colour. (c) **Certifications**: the requirement key is `certifications`; listings answer `productCertifications` (or
  `certification` in cosmetics), so it never matches. Fabric suppliers (knitted, woven, denim) never fill `fabric`, so a
  buyer's Fabric answer never matches a mill; their fibre answers are in `fibres` and `composition`.
- **UQ-M11 The embedding text misses what buyers search by, and carries noise.** `products.search_text` (the only input
  to the listing embedding, and so to the seller's catalogue embedding and lead matching) holds name, description,
  fabric, GSM, fit, colour, pattern, occasion, neck / sleeve / collar, the sub-category's name and every `attributes`
  value. Missing: sizes, waist sizes, lengths, gender, country of origin, location, MOQ and unit, price, customisation
  and the parent category (a Polybag's text says "Polybags", never "Packaging"). Noise: the seller's own SKU, and every
  value without its question ("7-15 days 101 Refurbished 150"), so a number means nothing to the embedding. The test's
  skincare listing embeds "… No Gel Lightly Scented … Bottle No OEKO-TEX Standard 100 GOTS (Organic) Serum Yes (Paid)
  12 Months … SKU-UQA-169 SPF 15 Moisturizer …": textile certifications (UQ-M4), two different product types (UQ-M9)
  and bare "No" / "Yes (Paid)".
- **UQ-M12 The same product has two homes with different questions.** Dyes (Raw Materials and Chemicals & Dyes);
  Chemicals and Finishes (Raw Materials) beside Textile Chemicals and Washing & Finishing Chemicals; Elastics (Raw
  Materials) and Elastic (Trims); Linings & Interlinings and Interlining; Laces & Nets / Tapes & Cords and Lace &
  Tapes; Trims › Labels beside the whole Labels & Tags category. A buyer browsing one never finds the other, and the two
  question sets make their listings hard to compare or match.

### Low

- **UQ-L1 One fact asked twice, both required in places.** Yarns: "Yarn Count *" (text) and "Yarn count (Ne) *"; Home
  Textiles: "Size *" and "Size class *"; Women's Dresses: "Dress Type *" (A-Line, Maxi, Midi…) and "Length *" (Mini,
  Midi, Maxi); CRM & Automation: "Pricing Model" twice with different lists. Free text beside a range on many others
  (width / width range, volume / pack size range, size / label size, size / bag size, read range / read distance).
  The ranges feed the filters; one input that fills both would ask once.
- **UQ-L2 Customisation asked up to three times.** "Customization Available?" (Details), the Pricing step's
  "Customization available" switch, plus "Customization Options" (Packaging) or "Custom Formulation Available?"
  (Cosmetics).
- **UQ-L3 Garment questions offered where they don't fit (Optional box).** Footwear: "Closure / Additional Details"
  with Back Zip, Elastic Waist, Hook & Eye (no lace-up, slip-on, buckle). Men's Jeans and Pants: "Bottom Type" (Skirt,
  Dhoti, Salwar, Churidar…), which repeats Style. T-Shirts: "Collar Type" beside a Neck Type that has "Polo Collar", and
  a zip / hook closure. Kids Wear: "Length" (Mini / Midi / Maxi) for any kids' garment.
- **UQ-L4 The Pricing step shows product things to everyone.** A "Colour" row ("Not set. Buyers see no colour on this
  listing.") on machinery, chemicals, services and freelancers; "Colour 8" on a printing machine. The customisation
  switch ("send custom design notes and reference images") on services and freelancers. Services and freelancers are
  also asked "Pricing Model" / "Hourly Rate" in Details and a price and unit on Pricing.
- **UQ-L5 Gender shows twice on the product page, with different values**: "Gender: Unisex" (the column) and
  "Gender: Men, Women" (the seller's answer).
- **UQ-L6 Free-text colour lands in the colour column.** "Available Colors" is free text on fabrics, buttons, trims,
  T-shirts and footwear ("50+ colors"); it becomes the listing's colour, the buyer's colour chip and a Request
  Quotation colour option.
- **UQ-L7 Words that fit garments only.** The product name placeholder is "e.g., Premium Cotton Blend Fabric" in every
  product category; "Location / Origin" (required, shown as the seller's place) sits beside "Country of Origin".

## Recommendations for the vector database and matching

1. **Keep service and freelancer listings** (UQ-H1, UQ-H2): a listing type on `products`, or a table of their own,
   with the same review, embedding and `search_text`, so a service seller gets a catalogue embedding and lead alerts.
   Then build `/services` and `/freelancers` from them and remove the invented data (UQ-H3).
2. **Build the embedding text as labelled pairs** from the form's own labels: "Bag Type: Tote; Material: Canvas;
   Sizes: S, M, L; Gender: Women; Made in: India; MOQ: 500 pieces; Category: Packaging › Polybags". Leave out the SKU.
   Re-embed every listing after the change (the trigger enqueues on any change to `search_text`'s inputs; a one-off
   touch would do it).
3. **One key, one meaning:** fabric GSM only in `gsm` (paper GSM under its own key; Woven Fabrics' `weight` into
   `gsm`); `colors` only for colour (Printing Machines' stations renamed); one certifications key across both forms;
   gender in one vocabulary (Men / Women / Unisex / Kids), filled from the sub-category when its name says it.
4. **Make Fit read what listings store:** `products.fit_type` for `fit`, `products.colour` with `attributes.colours`
   for `colors`, and `composition` / `fibres` beside `fabric`.
5. **Drop the duplicate "product type" step** where Details asks the same thing, or fill the Details answer from it.
6. **Decide the overlapping sub-categories** (one home each), and a unit list and certifications list per category.

## Raw material

- `documentation/upload-field-matrix-2026-12-16.csv`: one row per question per combination (2,069 rows): category,
  sub-category, section (Details / Optional), the question, its kind, required, the value the test gave, where it was
  stored, whether it is in `search_text`, whether the buyer sees it.
- `.claude/tmp/upload-qa/`: `matrix.mjs` (builds the question matrix from production's rows), `analyze.mjs`, run results
  and screenshots (`run1/<n>-details.png`, `-pricing.png`, `-buyer.png`).
- Rerun: the spec and its config are kept in `.claude/tmp/upload-qa/` (`upload-qa.spec.ts`,
  `playwright.uqa.config.ts`; also in the worktree `.worktrees/upload-qa-1216`, not committed). Copy them into a
  checkout of main without a `.env` (spec into `tests/local/`), start the local stack and the app on :8096 against it,
  then `LOCAL_STACK_ENV=… LOCAL_BUYER_URL=http://localhost:8096 UQA_MATRIX=… npx playwright test -c
  playwright.uqa.config.ts` (`UQA_ONLY` takes a regex over `category|sub-category`). The test seller is
  `vft-uqa…@cosora.test`; `scripts/vendor-feature-test/cleanup.sql` removes it and its listings (done after this run).
