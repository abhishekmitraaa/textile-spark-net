# Filters on the buyer and seller side: research and plan (2026-12-23)

Mitra (2026-12-23): "fix the filters option in the buyer side and the vendor side, the filters option doesn't actually work
and are not relevant to the pages it's on … if someone on the buyer side has searched for shirts specifically, filters
relevant to just shirts should come up, and if someone uses the filter option in a vendor profile … filters like type of
garment that the vendor sells and filters relevant to them should show up … research about this and plan for all the
product types and all the places where the filter option shows up and then execute it. The filter UI is also not correct
so fix that as well."

Built on branch `fix/vendor-ui-qa-2026-12-23` after this plan; see "What was built" at the end.

## 1. Every place a filter shows

| Place | Address | What it had (2026-12-23) | What was wrong |
|---|---|---|---|
| Search results | `/search/results?q=` and `?category=` | GENDER, SORT, FILTER (a sheet on a phone, a column on a laptop) built from the results | see section 2 |
| A seller's store (buyer side) | `/vendor/:id` | search box, Gender (Men/Women/Unisex), Sort, the "Brand's Categories" tiles | no filter for what the seller sells, or for its kind of product; no Kids; nothing else to narrow by |
| Business Profile (the seller's own listings) | `/business-profile` | search, Gender, Sort | the same as the store: nothing about the types the seller lists |
| Recently viewed | `/recently-viewed` | GENDER, SORT, FILTER | FILTER held one switch, "TrustedSEAL verified"; no type, no price |
| A saved collection | `/saved/:id` | GENDER, SORT, FILTER | the same as Recently viewed |
| Following | `/home/followings` | GENDER, SORT, seal | read from the database by page (`feed_products`); works |
| For You | `/home/for-you` | interests and places (the sign-up questions) | a preference, not a product filter; works |
| Services, Freelancers | `/services`, `/freelancers` | search, category, place, order, experience | rebuilt and checked 2026-12-22; work |
| The seller's Products page | `/products` | search, category, status | works |
| Leads, Quotes, Ads, Reviews (seller) | | status tabs and selects | lists of the seller's own records, not products; checked, work |

## 2. What was wrong on Search Results (tried on a phone and a laptop, local copy)

1. **A search for one kind of product showed everything near it, and filtered over all of it.** "shirts" gave 36 results:
   10 shirts, 10 T-shirts, dresses, bras, buttons, printing and stitching services. The Category filter listed 12 rows,
   main categories ("Apparel & Home Categories") beside their own sub-categories, services beside clothes.
2. **The numbers beside the choices didn't match.** The choices came from the shirts, the counts from all 36: "Size S 25"
   with 10 shirts on the page.
3. **The 12 clothing categories buyers browse have no listing form** (Shirt, T-shirts/Tops, Jeans, Trousers, Dress, Ethnic
   Wear, Kidswear, Footwear, Activewear, Winter Wear, Accessories, Others (Custom); 120 of production's live listings). So no
   filter knew what a shirt is asked: the panel showed whatever columns were filled. A pair of jeans typed "Sleeveless"
   added a Sleeve filter to "jeans". (Open since the 2026-12-05 analysis, F2.)
4. **A kind named by the search was missed unless every typed word was in its name.** "denim fabric" was given the jeans
   filters (Fit, Waist, Size) because no category is called "Denim Fabric".
5. **Sizes out of order**: 2-3Y, 4-5Y, 6-7Y, 10-11Y, 8-9Y.
6. **Colour listed words that aren't colours** ("Checks", "Tropical Print", "Assorted Jewel Tones") and split one colour in
   two ("Light Blue", "Blue").
7. **A search with no results still showed a filter** ("lipstick": "Supplier location").
8. **The panel itself:** on a phone one long sheet of 13 groups and about 80 chips, with no way to jump to Size or Price;
   on a laptop the same wall in the left column. The picks were not shown above the results, so after closing the sheet a
   buyer couldn't see what was narrowing the list or take one pick off.

The filter matching itself worked: "Full Sleeve" left the 10 full-sleeve listings, and every pick was kept in the address.

## 3. The plan

### 3.1 Each kind of product has its own filters, from its listing form

The filters for a kind of product are the questions its listing form asks (`src/data/sellerCategories.ts`, the vocabulary
super admins edit), so a seller's answer is what a buyer filters by. The table in section 4 lists them for every type.

- The 12 buyer-side clothing categories use the form of the type they hold (`src/lib/categoryForms.ts`): Shirt → Men's
  Shirts, T-shirts/Tops → Unisex T-Shirts, Jeans → Men's Jeans, Trousers → Men's Pants/Trousers, Dress → Women's Dresses,
  Ethnic Wear → Women's Ethnic Wear, Kidswear → Kids Wear, Footwear → Footwear, Activewear → Activewear, Winter Wear →
  Winter Wear, Accessories → Fashion Accessories (Unisex), Others (Custom) → Other Ready-made Garments. The listings stay
  where they are.
- The questions of a kind are asked when the results are of that kind (the search named it, the buyer picked it, or a
  store sells only it); a filter shows only when those results answer it differently, and one that can't narrow anything
  (one listing in S, M and L) is left out.
- When the results mix kinds that ask a question differently, each gets its own filter ("Finish · Hang Tags"), as since
  2026-12-05.
- Every product also has Price (with its unit), Minimum order (per unit), Colour, Gender (where it has one), Seller rating,
  TrustedSEAL, Country of origin, Lead time, Certifications and Supplier location, each only when the results differ in it.

### 3.2 A search that names a kind shows that kind

- "shirts", "jeans", "hang tags", "denim fabric", "woven labels": the kind is found when the search names it either way
  round (all the typed words in its name, or all of its name in what was typed, or one of a "T-shirts / Tops" name's
  parts). Results are narrowed to it at once, shown as a pick the buyer can take off: "Shirt ✕". Taking it off shows all
  36, and "Clear all" does too. A service is a kind too: "printing" keeps the printers, not only the printing machine.
- The Category filter lists the kinds of the results (sub-categories, not main categories), most results first.
- Counts are always "how many results this choice would leave".
- Sizes in size order (XS … 5XL; 2-3Y … 14-15Y; 26 … 44; shoe sizes); colours as the colour names Cosora knows
  (`lib/colours.ts`: "Light blue" is Blue; "Checks" is no colour).
- No results and no picks: no filter panel. One price is no price range; on a search, Supplier location only when the
  results are on both sides.
- Plain names: Gender (was "Gender / Age"), Seller rating, TrustedSEAL, Length, and "Minimum order (pieces)" with its
  unit in the name when a list counts in two units. Category is listed first.

### 3.3 One filter panel everywhere (`src/components/filters/FilterPanels.tsx`)

- **Phone:** a tall sheet with the filter names down the left (each with how many are picked) and the choices of the one
  tapped on the right, as tick boxes with their counts, 44 px tall. A long list has a search box. Price has a slider and
  two boxes to type the lowest and highest price. Below: "Clear all" and "Show N results". Back and Escape close it.
- **Laptop:** the same filters in the left column, each a section that opens and closes, the first five open, tick boxes,
  "+ N more", and the search box on long lists.
- **Above the results:** the picks as chips, each with ✕, and "Clear all".
- The side's own colour (`brand-side`): coral on buyer pages, blue on seller pages.

### 3.4 Each place

| Place | After |
|---|---|
| Search results | the new panel (3.3) with 3.1 and 3.2; GENDER and SORT stay in the bar; Gender is in the panel too |
| Store page | a **Type** row (the kinds this seller sells, with counts, "All" first) and a **Filters** button with the same panel, built from the store's listings: its types' questions, Gender with Kids, Price, Colour, MOQ. The "Brand's Categories" tiles pick the same type |
| Business Profile | the same Type row and Filters as the store, so a seller sees what buyers see |
| Recently viewed, saved collections | FILTER opens the same panel over the listings in the list: Type, Gender, Price, TrustedSEAL; Gender includes Kids |
| Following, For You, Services, Freelancers, seller Products | unchanged (they work; Following's filters run in the database) |

### 3.5 Checks

- `node scripts/search-facets-check.mjs` gets cases for the named kind, the mapped clothing forms, the questions a form
  asks, size order, colour names and the empty result.
- A local browser spec, `tests/local/filters-2026-12-23.spec.ts`: shirts on a phone and a laptop (the kind picked, its
  filters only, a pick narrowing the list and its chip taking it off), the store page's Type and Filters, Recently viewed's
  filter.
- The specs that already drive these pages are run again.

## 4. The filters of every product type

Generated from the listing form (`src/data/sellerCategories.ts`) on 2026-12-23. "Gender" is shown only where the type has
one; Price, Minimum order, Seller rating, TrustedSEAL, Supplier location, Lead time and Certifications apply to every
product. A filter appears only when the results differ in it. Services and freelancers are filtered on their own pages.

#### Fashion Accessories (Unisex)

| Type | Its filters |
|---|---|
| Bags | Bag Type, Material, Closure Type, No. of Compartments (range), Colour |
| Belts | Material, Buckle Type, Width, Size, Colour |
| Caps & Hats | Type, Material, Size, Colour |
| Scarves & Stoles | Material, Pattern |
| Sunglasses | Frame Type, Frame Material, Lens Type, Colour |
| Watches | Type, Strap Material, Case Diameter, Water Resistance |
| Jewellery | Type, Material, Occasion |
| Socks | Type, Material, Size, Pack Of |
| Gloves | Type, Material, Size |

#### Raw Materials – Fabrics & Inputs

| Type | Its filters |
|---|---|
| Knitted Fabrics | Knit Type, Fibres, GSM, Width, Finish, Dye Type |
| Woven Fabrics | Weave Type, Fibres, Thread Count (range), GSM, Width, Finish |
| Denim | Denim Type, Oz Weight, Fibres, Stretch % (range), Width, Wash Type |
| Terry & Fleece | Type, GSM, Fibres, Width (range) |
| Sustainable Fabrics | Certification, Material Type, GSM, Fibres |
| Yarns | Yarn Type, Yarn count, Ply, Fibres, Twist Direction |
| Threads | Thread Type, Ticket Number, Cone Size |
| Linings & Interlinings | Type, GSM, Colour |
| Laces & Nets | Type, Width range |

#### Trims & Accessories

| Type | Its filters |
|---|---|
| Buttons | Button Type, Material, Finish |
| Zippers | Zipper Type, Size, End Type, Slider Type |
| Hook & Eye | Size, Material, Finish |
| Velcro Tape | Type, Width, Strength |
| Elastic | Type, Width |
| Drawcords & Toggles | Cord Type, Toggle Type, Material |
| Eyelets & Grommets | Size, Material, Finish |
| Lace & Tapes | Type, Width range |
| Rivets & Studs | Type, Size, Finish |
| Cord Locks & Stoppers | Type, Material |
| Patches | Type, Backing, Shape |
| Tassels & Fringes | Type |

#### Labels & Tags

| Type | Its filters |
|---|---|
| Woven Labels | Weave Type, Fold Type, Label size, Backing, Max Colors (range) |
| Printed Labels | Material, Print Method, Fold Type, Label size |
| Hang Tags | Material, Paper GSM, Finish, Tag size, Hole Type |
| Size Tags | Material, Shape, Size system |
| Care Labels | Material, Content Includes, Fold Type |
| Content Labels | Material, Languages |
| RFID / QR Code Labels | Technology, Form Factor, Read distance |

#### Packaging

| Type | Its filters |
|---|---|
| Polybags | Material, Micron, Bag size, Type, What can be customised, Certifications |
| Paper Bags | Paper Type, Paper GSM, Handle Type, What can be customised, Certifications |
| Corrugated Boxes | Flute Type, Ply, Bursting Strength (range), What can be customised, Certifications |
| Garment Boxes | Material, Style, Finish, What can be customised, Certifications |
| Envelope Packaging | Material, Closure, What can be customised, Certifications |
| Ziplock Bags | Material, Features, What can be customised, Certifications |
| Hang Tag String & Seal | String Type, Seal Type, What can be customised, Certifications |
| Tissue Paper | Paper GSM, Sheet size, Type, What can be customised, Certifications |
| Stickers & Labels | Material, Adhesive, Finish, What can be customised, Certifications |
| Packaging Inserts & Accessories | Type, Material type, What can be customised, Certifications |

#### Apparel & Home Categories

| Type | Its filters |
|---|---|
| Men's T-Shirts | Fabric, GSM, Neck Type, Sleeve, Fit, Size, Occasion, Pattern, Wash Care, Colour, Gender |
| Unisex T-Shirts | Fabric, GSM, Neck Type, Sleeve, Fit, Size, Occasion, Pattern, Wash Care, Colour |
| Men's Shirts | Fabric, Collar, Sleeve, Fit, Cuff Type, Size, Pattern, Occasion, Wash Care, Colour, Gender, Closure / Additional Details |
| Men's Pants/Trousers | Fabric, Style, Fit, Rise, Waist Size, Length (inseam), Closure, Pocket Style, Wash Care, Pattern, Colour, Gender, Closure / Additional Details |
| Men's Jeans | Denim Weight, Fibres, Fit, Rise, Wash Type, Waist Size, Length (inseam), Stretch, Features, Pattern, Colour, Gender, Closure / Additional Details |
| Women's Tops | Fabric, Top Type, Neck Type, Sleeve, Fit, Size, Occasion, Pattern, Colour, Gender, Collar, Closure / Additional Details |
| Women's Pants/Trousers | Fabric, Style, Fit, Rise, Size, Length (inseam), Closure, Occasion, Wash Care, Pattern, Colour |
| Women's Dresses | Fabric, Dress Type, Neck Type, Sleeve, Length, Size, Occasion, Closure, Pattern, Colour, Fit, Gender, Collar, Closure / Additional Details |
| Women's Ethnic Wear | Category, Fabric, Work/Embellishment, Occasion, Size, Length, Set Contains, Pattern, Colour, Fit, Gender, Neck Type, Collar, Sleeve, Bottom Type, Closure / Additional Details |
| Kids Wear | Age Group, Gender, Garment Type, Fabric, Size, Occasion, Features, Pattern, Colour, Fit, Neck Type, Collar, Sleeve, Bottom Type, Closure / Additional Details |
| Footwear | Type, Gender, Upper Material, Sole Material, Size, Occasion, Closure, Pattern, Colour |
| Home Textiles | Product Type, Fabric, Thread Count, Size class, Pattern, Wash Care, Colour |
| Activewear | Garment Type, Fabric, Fit, Size, Performance Features, Occasion, Pattern, Colour, Gender |
| Winter Wear | Garment Type, Fabric, Lining, Size, Closure, Occasion, Pattern, Colour, Gender |
| Bras | Bra Type, Fabric, Wiring, Coverage, Closure, Size, Pattern, Colour |
| Briefs & Panties | Style, Fabric, Size, Pack Of, Pattern, Colour |
| Lingerie Sets | Fabric, Set Contains, Size, Pattern, Colour |
| Shapewear | Type, Fabric, Size, Pattern, Colour |
| Nightwear & Loungewear | Garment Type, Fabric, Size, Pattern, Colour, Gender |
| Sarees | Fabric, Saree Length, Blouse, Work/Embellishment, Size, Occasion, Pattern, Colour |
| Lehengas | Fabric, Stitching, Set Contains, Waist Size, Length (inseam), Occasion, Pattern, Colour |
| Petticoats | Fabric, Style, Size, Length (inseam), Pattern, Colour |
| Men's Innerwear | Garment Type, Fabric, Size, Pack Of, Pattern, Colour |
| Men's Ethnic Wear | Category, Fabric, Size, Occasion, Pattern, Colour |
| Men's Footwear | Type, Upper Material, Sole Material, Size, Closure, Pattern, Colour |
| Women's Footwear | Type, Upper Material, Heel Height, Size, Closure, Pattern, Colour |
| Kids' Footwear | Type, Upper Material, Size, Closure, Pattern, Colour |
| Other Ready-made Garments | Gender, Fabric, Size, Occasion, Pattern, Colour, Fit, Neck Type, Collar, Sleeve, Length, Bottom Type, Closure / Additional Details |

#### Machinery & Equipment

| Type | Its filters |
|---|---|
| Sewing Machines | Machine Type, Brand, Max Speed (range), Drive Type, Condition, Power (range), Voltage, Certifications |
| Cutting Machines | Machine Type, Cutting Height (range), Condition, Certifications |
| Pressing & Finishing Machines | Machine Type, Steam Capacity (range), Condition, Certifications |
| Embroidery Machines | Machine Type, Brand, Number of Heads (range), Needles per Head, Max Speed (range), Condition, Certifications |
| Printing Machines | Print Type, Colors/Stations (range), Prints per Hour (range), Condition, Certifications |
| Washing & Finishing Machines | Machine Type, Capacity (range), Condition, Certifications |
| Packaging Machinery | Machine Type, Speed (range), Condition, Certifications |
| Testing & QC Equipment | Equipment Type, Condition, Calibration Status, Certifications |
| Gym Equipment | Equipment Type, Condition, Commercial Grade, Certifications |
| Mannequins & Display | Type, Gender, Material, Finish, Base Type, Certifications |
| Other Clothing Machinery | Condition, Certifications |

#### Chemicals & Dyes

| Type | Its filters |
|---|---|
| Textile Chemicals | Chemical Type, Application Process, Form, Pack size range, SDS Available, Certifications |
| Dyes | Dye Class, Suitable For, Form, Fastness Properties, Pack size range, Certifications |
| Washing & Finishing Chemicals | Type, Finish Effect, Pack size range, Eco-friendly, Certifications |

#### Cosmetics & Beauty

| Type | Its filters |
|---|---|
| Skincare | Product Type, Target Skin Type, Skin Concerns Addressed, Key Ingredients, Pack size range, SPF, Formulation, Fragrance, Private Label / White Label Available?, Custom Formulation Available?, Certifications, Testing Reports Available, Shelf Life, Packaging Type, Sample Available? |
| Face Makeup | Product Type, Finish, Coverage, Formulation, Best For Skin Type, Pack size range, Wear Time, Private Label / White Label Available?, Custom Formulation Available?, Certifications, Testing Reports Available, Shelf Life, Packaging Type, Sample Available? |
| Lip Products | Product Type, Finish, Longevity, Formulation, Pack size range, Features, Private Label / White Label Available?, Custom Formulation Available?, Certifications, Testing Reports Available, Shelf Life, Packaging Type, Sample Available? |
| Eye Makeup | Product Type, Finish, No. of Shades (range), Waterproof, Pack size range, Features, Private Label / White Label Available?, Custom Formulation Available?, Certifications, Testing Reports Available, Shelf Life, Packaging Type, Sample Available? |
| Haircare | Product Type, Target Hair Type, Hair Concerns, Key Ingredients, Pack size range, Private Label / White Label Available?, Custom Formulation Available?, Certifications, Testing Reports Available, Shelf Life, Packaging Type, Sample Available? |
| Nail Products | Product Type, Finish, Drying Time, Pack size range, Features, Private Label / White Label Available?, Custom Formulation Available?, Certifications, Testing Reports Available, Shelf Life, Packaging Type, Sample Available? |
| Fragrances | Product Type, Fragrance Family, Gender, Pack size range, Longevity, Sillage, Private Label / White Label Available?, Custom Formulation Available?, Certifications, Testing Reports Available, Shelf Life, Packaging Type, Sample Available? |
| Bath & Body | Product Type, Target Skin Type, Key Ingredients, Pack size range, Features, Private Label / White Label Available?, Custom Formulation Available?, Certifications, Testing Reports Available, Shelf Life, Packaging Type, Sample Available? |
| Beauty Tools & Accessories | Product Type, Material, Set Size, Features, Private Label / White Label Available?, Custom Formulation Available?, Certifications, Testing Reports Available, Shelf Life, Packaging Type, Sample Available? |
| Men's Grooming | Product Type, Skin Type, Key Ingredients, Pack size range, Features, Private Label / White Label Available?, Custom Formulation Available?, Certifications, Testing Reports Available, Shelf Life, Packaging Type, Sample Available? |
| Oral Care | Product Type, Key Ingredients, Pack size range, Features, Private Label / White Label Available?, Custom Formulation Available?, Certifications, Testing Reports Available, Shelf Life, Packaging Type, Sample Available? |
| Baby & Kids Care | Product Type, Age Group, Key Ingredients, Pack size range, Features, Private Label / White Label Available?, Custom Formulation Available?, Certifications, Testing Reports Available, Shelf Life, Packaging Type, Sample Available? |
| Essential Oils & Aromatherapy | Product Type, Extraction Method, Purity, Pack size range, Usage, Private Label / White Label Available?, Custom Formulation Available?, Certifications, Testing Reports Available, Shelf Life, Packaging Type, Sample Available? |
| Sun Care | Product Type, SPF, Protection Type, Formulation, Finish, Target Skin Type, Pack size range, Water Resistant, Private Label / White Label Available?, Custom Formulation Available?, Certifications, Testing Reports Available, Shelf Life, Packaging Type, Sample Available? |

## What was built (2026-12-23, branch `fix/vendor-ui-qa-2026-12-23`, not released)

| Part | Where |
|---|---|
| The rules (named kind, kinds not main categories, sizes, colours, forms of the buyer-side categories, empty results) | `src/lib/searchFacets.ts`, `src/lib/categoryForms.ts` |
| The panel: phone sheet, laptop sections, picks above the results, the Type row | `src/components/filters/FilterPanels.tsx`, `src/lib/filterPicks.ts` |
| Filters over a list the page holds (picks in `?f=`, rows read when idle) | `src/hooks/useListingFilters.ts` |
| Search results | `src/pages/SearchResults.tsx` |
| Store page (Type row, Filters, Kids, sort by price; an old `?gender=` link still works) | `src/pages/VendorProfile.tsx` |
| Business Profile (the same, in the seller's blue) | `src/pages/BusinessProfile.tsx` |
| Recently viewed, saved collections (SORT and FILTER; "no saved items match" told apart from an empty folder) | `src/pages/RecentlyViewed.tsx`, `src/pages/SavedCollectionDetail.tsx` |

No database change. Checks: `node scripts/search-facets-check.mjs` (109 checks), `tests/local/filters-2026-12-23.spec.ts`
(5 browser tests: shirts on a phone and a laptop, a store, the Business Profile, Recently viewed).
