# Search filters per article type — analysis (2026-12-05)

Mitra asked (2026-12-05): "do a complete analysis of per article type filters, leave the ones you have already worked on".
Filters built from the results (`src/lib/searchFacets.ts`), LIVE 2026-12-05 (buyer main 0ace2c3) with the F4 and F6
fixes; F3 and F5 LIVE 2026-12-05 (migration `20261205180000`, main 73db32d). Open: F2 (production data, Mitra's call).

**Scope.** The listing form's product article types (`attribute_definitions`, the vocabulary super admins edit): 110
sub-categories in 9 product categories. Left out: the 51 already tested through the Categories page tiles and the typed
searches (Jewellery, Bags, Belts, Buttons, Zippers, Dyes, Skincare, …), and services and freelancers (not articles; they
have their own pages). **59 article types are analysed here.**

**Method.** Read only, on production (Mumbai), signed out, from the branch's dev app: every live listing (281), the
category tree (210 categories), the listing form's questions. For each article type: its questions sorted into filterable
(a choice) and not (free text, a number), how many of its live listings answer each, and the filter panel the branch
builds when a buyer picks that category. No search was run and nothing was written.

## Summary

1. **The filters are designed per article type, and they are the right ones.** Every article type's panel is its own
   listing form's choice questions (Knit type, Width, Dye type for knitted fabrics; Micron, Material, Type for polybags;
   Condition, Machine type for machinery; SPF, Water resistance for sun care) plus the shared ones that apply (Size,
   Colour, Fabric…), price, MOQ, lead time and supplier location. Nothing from another article type is offered.
2. **Today almost none of them show, because of the catalogue, not the filters.** 37 of the 59 have 1–2 live listings
   (the samples, one per type) and 22 have none. A filter needs at least two listings that differ; with one listing
   there is nothing to choose between, so the panel hides it. A category filter shows today only where two listings
   differ or one listing ticks two answers of a multi-choice question: Woven Fabrics, Denim, the label types, the
   packaging types (Customisation), the two chemical types, Women's Dresses, Unisex T-Shirts, Home Textiles,
   Activewear, Winter Wear and Footwear.
3. **One bug will hit real sellers' listings** (F6): seven apparel types save gender where the Gender filter doesn't look,
   so their listings drop out of a "mens …" search. **Four design problems** will matter once real listings arrive:
   free-text questions buyers would filter on (composition, size, width…), MOQ and price compared across units
   (pieces, metres, kg), one question id meaning different things in different types (type, size, finish, material),
   and 81 listings in buyer-side categories that have no listing form at all.

## Findings

### F1. Most article types have too few listings to filter (data, expected before launch)

281 live listings, almost all of them the sample stores' listings. Every analysed article type has 0–2 listings except Footwear, Activewear and
Winter Wear (10 each). Article types with **no listings**: Terry & Fleece, Elastic, Labels, Lace & Tapes, Interlining,
Men's Shirts, Men's Pants/Trousers, Men's Jeans, Women's Pants/Trousers, Women's Ethnic Wear, Briefs & Panties, Lehengas,
Petticoats, Men's Ethnic Wear, Other Ready-made Garments, Gym Equipment, Other Clothing Machinery, Eye Makeup, Oral Care,
Baby & Kids Care, Essential Oils & Aromatherapy, Sun Care. Nothing to fix in code; the panel fills in as sellers list.

### F2. 81 listings sit in categories that have no listing form (structural)

The category tree mixes buyer-side names and the listing form's names. **Jeans, Shirt, T-shirts/Tops, Dress, Trousers,
Kidswear, Ethnic Wear and Accessories** (10 listings each, plus 1 with no category) match no article type in the form, so
they can never have category questions: a buyer gets only the shared filters (Fabric, Fit, Size…). The form's own types
for the same goods (Men's Jeans, Men's Shirts, Women's Dresses, Kids Wear, Women's Ethnic Wear…) have 0–1 listings.
Footwear, Activewear and Winter Wear do match the form, but their 30 sample listings answer only the shared columns:
Footwear Type, Upper Material, Sole Material, Garment Type, Lining and Features are unanswered on all of them.

*Fix:* map each buyer-side category to its form type (or move the listings), and fill the sample listings' category
answers. The tile pages then get the form's filters (e.g. Jeans: Denim weight, Rise, Wash, Stretch).

### F3. Questions buyers would filter on are asked as free text or numbers — **LIVE 2026-12-05**

*Built* (Mitra, "go ahead and fix the 2nd and the 3rd"; migration `20261205180000_search_filter_choices.sql`): the form's
rule is that a question's key and kind never change, so each typed question stays as the detail and gets a choice
beside it — Fibres, Label size, Tag size, Bag size, Sheet size, Size class, Size system, Read distance, Width range,
Yarn count, Pack size range (chemicals and cosmetics), Material type (packaging inserts): 37 questions in 31 types, in
the database and in `sellerCategories.ts`. Listings that already answered the typed question get the choice it clearly
means ("50 × 90 mm" → 70–100 mm, "Linen cotton" → Linen, Cotton); nothing is guessed. Number questions (weight,
thread count, stretch %…) are range sliders in the filters.

A typed answer can't be a choice. Across the 59 types, 80 questions are free text and 12 are numbers. The ones a buyer
would want as a filter:

| Question | Asked in | Better as |
|---|---|---|
| Composition ("100% Cotton", "95/5 Cotton Spandex") | Knitted, Woven, Denim, Terry, Sustainable fabrics, Yarns, Men's Jeans | a choice of main fibre (Cotton, Polyester, Viscose, Blend…) plus the text |
| Size | Labels, Woven/Printed labels, Hang tags, Polybags, Tissue paper, Home textiles | a choice per type (S/M/L or standard sizes), or numbers with a range filter |
| Width | Lace & Tapes (text), Terry & Fleece (number) | the same select the other fabrics use (36", 44", 58", 60"…) |
| GSM / weight / thread count / stretch % | Knitted, Woven, Terry, Sustainable fabrics, Linings, Woven fabrics, Denim | a range slider (GSM already buckets; the others don't) |
| Yarn count, ticket size range, read range | Yarns, Size tags, RFID labels | a choice of standard counts / ranges |
| Pack size, volume | Chemicals, every cosmetics type | a choice of standard packs (e.g. 1 kg, 5 kg, 25 kg; 30 ml, 50 ml, 100 ml…) |
| Material | Packaging Inserts (text; a choice everywhere else) | a choice |
| Brand | Machinery | could be offered as typed (short, repeats across listings) |

### F4. MOQ and price are compared across units — **fixed on the branch 2026-12-05**

The MOQ filter's buckets say "pcs" ("Up to 50 pcs", "500+ pcs") but MOQ is in the listing's own unit: fabric in metres,
chemicals in kg, thread in cones. A search that mixes types (a "Fabrics" search with trims in it) also puts per-metre
and per-piece prices on one price slider. *Fix:* bucket MOQ within each unit and label it ("Up to 50 metres"), and show
the unit beside the price range when the results share one, or hide the slider when they don't.
*Done:* one MOQ filter per unit in focus (the two most common), ranges without a unit word and the unit under the name
("Up to 50" · metres); the price range says "₹ per metre" for one unit, or "Per each listing's own unit".

### F5. One question id, different meanings in different article types — **LIVE 2026-12-05**

*Built:* when the categories in view ask a question differently (other options or kind), each gets its own filter,
"Finish · Hang Tags" and "Finish · Woven Fabrics", over its own listings; a question asked the same way stays one filter,
and every category question is counted only over the categories that ask it (a typed answer under the same key in
another category is no longer an option).

`type`, `size`, `finish`, `material`, `width`, `length`, `form`, `features` and `weight` are asked in many types with
different option lists (a hang tag's finish is "Matte / Gloss / Foil", a fabric's is "Bio-washed / Peach / Brushed", a
chemical's is a finish effect). Inside one article type this is fine. When a buyer picks two types at once (e.g. Woven
Labels and Hang Tags) or a search spans several, their answers merge under one filter name. *Fix:* when the types in
focus ask the same id with different option lists, show one filter per type ("Finish — Hang Tags").

### F6. Bug: seven apparel types save gender where the Gender filter doesn't look — **fixed on the branch 2026-12-05**

Men's T-Shirts, Men's Shirts, Men's Pants, Men's Jeans, Women's Tops, Women's Dresses and Women's Ethnic Wear ask gender
as a multi-choice `apparelGender` (Men, Women, Unisex, Boys, Girls, Kids, Baby), stored in the listing's `attributes`
on purpose (`sellerCategories.ts`: `products.gender` is one value). The Gender filter, and the gender a search implies
("mens t-shirt" → Men), read only `products.gender`. So a T-shirt a real seller lists through the form has no gender for
the filter: **it disappears from "mens t-shirt"**, and the panel shows a second "Gender" filter from the attribute. The
samples don't show it because they were seeded with the column filled. *Fix:* the Gender filter reads both, mapping
Boys/Girls/Baby to Kids, and the attribute isn't offered as its own filter. A few lines in `searchFacets.ts`.
*Done:* the search filter reads both (a tee answered Men and Women is found by either), no second Gender filter, and
Upload saves the column from the answers (`src/lib/apparelGender.ts`), so the Following feed's server-side gender
filter sees new and edited listings too. The 3 live listings that answer it already had the column filled, so nothing
in the database needed changing.

### F7. Good B2B filters that already work

Cosmetics: Private label available, Custom formulation, Sample available, Shelf life, Packaging, Certification. Machinery:
Condition (new / used / refurbished), Machine type. Every product: Lead time, Certifications. These show as soon as two
listings answer differently.

## Recommendations, in order

1. **Gender read from both places** (F6). A bug with real listings; a few lines.
2. **Fill the sample listings' category answers and map the 8 buyer-side categories to form types** (F1, F2). Biggest
   visible gain; data and one migration, no new filter code.
3. **MOQ by unit, and the price slider only within one unit** (F4). Small code change in `searchFacets.ts`; wrong labels
   today.
4. **Turn the free-text questions in F3 into choices** (super admins can do most of it in the listing form's questions;
   existing answers need a one-off translation) and add range filters for GSM-like numbers.
5. **Split a shared question id per type when their options differ** (F5).

## Per article type

Filters are listed as the listing form names them. "(n/m answered)" means only n of the type's m live listings answer it.
Price, Supplier location and Category show on every panel and are left out. Lead time and Certifications are asked of
every product and show once two listings differ.

### Raw Materials – Fabrics & Inputs

| Article type | Live | Filters the listing form supports | Asked as free text / a number (can't be a filter today) | What a buyer sees today |
|---|---|---|---|---|
| Knitted Fabrics | 1 | Knit Type, GSM, Width (inches), Finish, Dye Type, Colour | Composition, Shrinkage % | nothing (one listing, so nothing to choose between) |
| Woven Fabrics | 2 | Weave Type, Width (inches), Finish | Composition, Thread Count (number), Weight (GSM) (number), Construction | Weave Type (2), Finish (2), Fabric (2), Colour (4) |
| Denim | 1 | Denim Type, Oz Weight, Width (inches), Wash Type | Composition, Stretch % (number) | Wash Type (2) |
| Terry & Fleece | 0 | Type, GSM | Composition, Width (inches) (number) | no listings |
| Sustainable Fabrics | 1 | Certification (0/1 answered), Material Type, GSM | Composition | nothing (one listing, so nothing to choose between) |
| Yarns | 1 | Yarn Type, Ply, Twist Direction | Yarn Count, Composition | nothing (one listing, so nothing to choose between) |
| Threads | 1 | Thread Type, Ticket Number, Cone Size (m) | — | nothing (one listing, so nothing to choose between) |
| Linings & Interlinings | 1 | Type, Colour | Weight (GSM) (number) | Colour (2) |

### Trims & Accessories

| Article type | Live | Filters the listing form supports | Asked as free text / a number (can't be a filter today) | What a buyer sees today |
|---|---|---|---|---|
| Elastic | 0 | Type, Width (mm), Colour | — | no listings |
| Labels | 0 | Label Type, Fold Type, Colour | Size (mm) | no listings |
| Lace & Tapes | 0 | Type, Colour | Width (mm) | no listings |
| Interlining | 0 | Type, Weight (GSM), Colour | Bonding Temperature | no listings |

### Labels & Tags

| Article type | Live | Filters the listing form supports | Asked as free text / a number (can't be a filter today) | What a buyer sees today |
|---|---|---|---|---|
| Woven Labels | 2 | Weave Type, Fold Type, Backing | Size (mm), Max Colors (number) | Backing (2), Size (#) (2) |
| Printed Labels | 2 | Material, Print Method, Fold Type | Size (mm) | Material (2), Print Method (2), Size (#) (2) |
| Hang Tags | 2 | Material, GSM, Finish, Hole Type | Size | Material (2), Finish (2) |
| Size Tags | 1 | Material, Shape | Size Range | nothing (one listing, so nothing to choose between) |
| Care Labels | 1 | Material, Content Includes, Fold Type | — | nothing (one listing, so nothing to choose between) |
| Content Labels | 1 | Material, Languages | — | nothing (one listing, so nothing to choose between) |
| RFID / QR Code Labels | 1 | Technology, Form Factor | Read Range | nothing (one listing, so nothing to choose between) |

### Packaging

| Article type | Live | Filters the listing form supports | Asked as free text / a number (can't be a filter today) | What a buyer sees today |
|---|---|---|---|---|
| Polybags | 1 | Material, Micron, Type, Customization Options | Size | Customization Options (2) |
| Hang Tag String & Seal | 1 | String Type, Seal Type, Customization Options | String Length | Customization Options (2) |
| Tissue Paper | 1 | GSM, Type, Customization Options | Size | Customization Options (2) |
| Stickers & Labels | 1 | Material, Adhesive, Finish, Customization Options | — | Customization Options (2) |
| Packaging Inserts & Accessories | 1 | Type, Customization Options | Material | Customization Options (2) |

### Apparel & Home Categories

| Article type | Live | Filters the listing form supports | Asked as free text / a number (can't be a filter today) | What a buyer sees today |
|---|---|---|---|---|
| Men's T-Shirts | 1 | Fabric, GSM, Neck type, Sleeve, Fit, Size, Occasion, Pattern, Wash Care, Colour, Gender, Collar, Closure / Additional Details | — | Size (5), Colour (3) |
| Unisex T-Shirts | 1 | Fabric, GSM, Neck type, Sleeve, Fit, Size, Occasion, Pattern, Wash Care, Colour | — | Wash Care (2), Size (5), Colour (3) |
| Men's Shirts | 0 | Fabric, Collar, Sleeve, Fit, Cuff Type, Size, Pattern, Occasion, Wash Care, Gender, Closure / Additional Details | — | no listings |
| Men's Pants/Trousers | 0 | Fabric, Style, Fit, Rise, Waist size, Length (inseam), Closure, Pocket Style, Wash Care, Pattern, Gender, Bottom Type | — | no listings |
| Men's Jeans | 0 | Denim Weight (Oz), Fit, Rise, Wash Type, Waist size, Length (inseam), Stretch, Features, Pattern, Gender, Bottom Type, Closure / Additional Details | Composition | no listings |
| Women's Tops | 1 | Fabric, Top Type, Neck type, Sleeve, Fit, Size, Occasion, Pattern, Gender, Collar, Closure / Additional Details | — | Size (5) |
| Women's Pants/Trousers | 0 | Fabric, Style, Fit, Rise, Size, Length (inseam), Closure, Occasion, Wash Care, Pattern | — | no listings |
| Women's Dresses | 1 | Fabric, Dress Type, Neck type, Sleeve, Length, Size, Occasion, Closure, Pattern, Fit, Gender, Collar | — | Occasion (2), Size (5), Colour (2) |
| Women's Ethnic Wear | 0 | Category, Fabric, Work/Embellishment, Occasion, Size, Length, Set Contains, Pattern, Fit, Gender, Neck type, Collar, Sleeve, Bottom Type, Closure / Additional Details | — | no listings |
| Kids Wear | 1 | Age Group, Gender, Garment Type, Fabric, Size, Occasion, Features, Pattern, Fit, Neck type, Collar, Sleeve, Length (0/1 answered), Bottom Type (0/1 answered), Closure / Additional Details | — | Size (5) |
| Footwear | 10 | Type (0/10 answered), Gender, Upper Material (0/10 answered), Sole Material (0/10 answered), Size, Occasion, Colour, Pattern, Closure / Additional Details (0/10 answered) | — | Gender / Age (3), Size (14), Colour (12), Minimum Order (MOQ) (2) |
| Home Textiles | 1 | Product Type, Fabric, Thread Count, Pattern, Wash Care | Size, Set Contains | Wash Care (2), Colour (3) |
| Activewear | 10 | Garment Type (0/10 answered), Fabric, Fit, Size, Performance Features (0/10 answered), Occasion, Pattern | — | Gender / Age (3), Fabric (7), Fit (6), GSM (fabric weight) (4), Pattern (3), Occasion (3), Neck Type (3), Sleeve (3), Size (5), Length (inseam) (2), Colour (13), Lead Time (2) |
| Winter Wear | 10 | Garment Type (0/10 answered), Fabric, Lining (0/10 answered), Size, Closure (0/10 answered), Occasion, Pattern | — | Gender / Age (2), Fabric (7), Fit (3), GSM (fabric weight) (2), Pattern (2), Neck Type (4), Sleeve (3), Size (5), Colour (9), Minimum Order (MOQ) (3) |
| Bras | 1 | Bra Type, Fabric, Wiring, Coverage, Closure, Size, Pattern | — | Size (4), Colour (3) |
| Briefs & Panties | 0 | Style, Fabric, Size, Pack Of, Pattern | — | no listings |
| Sarees | 1 | Fabric, Saree Length, Blouse, Work/Embellishment, Size, Occasion, Pattern | — | Occasion (2) |
| Lehengas | 0 | Fabric, Stitching, Set Contains, Waist size, Length (inseam), Occasion, Pattern | — | no listings |
| Petticoats | 0 | Fabric, Style, Size, Length (inseam), Pattern | — | no listings |
| Men's Innerwear | 1 | Garment Type, Fabric, Size, Pack Of, Pattern | — | Size (5) |
| Men's Ethnic Wear | 0 | Category, Fabric, Size, Occasion, Pattern | — | no listings |
| Other Ready-made Garments | 0 | Gender, Fabric, Size, Colour, Occasion, Pattern, Fit, Neck type, Collar, Sleeve, Length, Bottom Type, Closure / Additional Details | Garment Type | no listings |

### Machinery & Equipment

| Article type | Live | Filters the listing form supports | Asked as free text / a number (can't be a filter today) | What a buyer sees today |
|---|---|---|---|---|
| Pressing & Finishing Machines | 1 | Machine Type, Condition | Brand, Steam Capacity (kg/hr) (number), Table Dimensions, Power Requirements | nothing (one listing, so nothing to choose between) |
| Washing & Finishing Machines | 1 | Machine Type, Condition | Capacity (kg) (number), Brand | nothing (one listing, so nothing to choose between) |
| Gym Equipment | 0 | Equipment Type, Condition, Commercial Grade | Brand, Warranty | no listings |
| Other Clothing Machinery | 0 | Condition | Machine Type, Brand, Power Requirements, Warranty | no listings |

### Chemicals & Dyes

| Article type | Live | Filters the listing form supports | Asked as free text / a number (can't be a filter today) | What a buyer sees today |
|---|---|---|---|---|
| Textile Chemicals | 3 | Chemical Type, Application Process, Form, SDS Available | Pack Size, Shelf Life | Chemical Type (3), Application Process (2) |
| Washing & Finishing Chemicals | 4 | Type (3/4 answered), Finish Effect, Eco-friendly | Application, Pack Size | Washing & Finishing Chemicals type (3), Finish Effect (3), Application Process (4) |

### Cosmetics & Beauty

| Article type | Live | Filters the listing form supports | Asked as free text / a number (can't be a filter today) | What a buyer sees today |
|---|---|---|---|---|
| Face Makeup | 1 | Product Type, Finish, Coverage, Formulation, Best For Skin Type, Wear Time, Private Label / White Label Available?, Custom Formulation Available?, Certifications (0/1 answered), Testing Reports Available (0/1 answered), Shelf Life, Packaging Type, Sample Available? | Shade Range, INCI / Full Ingredient List, Volume / Weight, Brand Name, Manufacturing License No., Minimum Batch Size | nothing (one listing, so nothing to choose between) |
| Eye Makeup | 0 | Product Type, Finish, Waterproof, Features, Private Label / White Label Available?, Custom Formulation Available?, Certifications, Testing Reports Available, Shelf Life, Packaging Type, Sample Available? | No. of Shades (number), INCI / Full Ingredient List, Weight / Volume, Brand Name, Manufacturing License No., Minimum Batch Size | no listings |
| Haircare | 1 | Product Type, Target Hair Type, Hair Concerns, Key Ingredients, Private Label / White Label Available?, Custom Formulation Available?, Certifications (0/1 answered), Testing Reports Available (0/1 answered), Shelf Life, Packaging Type, Sample Available? | INCI / Full Ingredient List, Volume, Fragrance, Brand Name, Manufacturing License No., Minimum Batch Size | nothing (one listing, so nothing to choose between) |
| Oral Care | 0 | Product Type, Key Ingredients, Features, Private Label / White Label Available?, Custom Formulation Available?, Certifications, Testing Reports Available, Shelf Life, Packaging Type, Sample Available? | INCI / Full Ingredient List, Volume / Weight, Brand Name, Manufacturing License No., Minimum Batch Size | no listings |
| Baby & Kids Care | 0 | Product Type, Age Group, Key Ingredients, Features, Private Label / White Label Available?, Custom Formulation Available?, Certifications, Testing Reports Available, Shelf Life, Packaging Type, Sample Available? | INCI / Full Ingredient List, Volume / Weight, Brand Name, Manufacturing License No., Minimum Batch Size | no listings |
| Essential Oils & Aromatherapy | 0 | Product Type, Extraction Method, Purity, Usage, Private Label / White Label Available?, Custom Formulation Available?, Certifications, Testing Reports Available, Shelf Life, Packaging Type, Sample Available? | Source / Plant, Volume, Brand Name, Manufacturing License No., Minimum Batch Size | no listings |
| Sun Care | 0 | Product Type, SPF, Protection Type, Formulation, Finish, Target Skin Type, Water Resistant, Private Label / White Label Available?, Custom Formulation Available?, Certifications, Testing Reports Available, Shelf Life, Packaging Type, Sample Available? | INCI / Full Ingredient List, Volume, Brand Name, Manufacturing License No., Minimum Batch Size | no listings |
