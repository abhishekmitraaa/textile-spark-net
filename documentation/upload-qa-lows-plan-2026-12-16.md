# Upload QA fixes: Low (plan, 2026-12-16)

Mitra: "start working on the lows now" (findings UQ-L1 to UQ-L7 in `documentation/upload-route-qa-2026-12-16.md`; the
High and Medium fixes went live the same day, main d5aaab2). Branch `fix/upload-qa-lows-2026-12-16`; migration
`20261216120000_upload_qa_lows.sql`. Release = migration on production, then a push to main, on Mitra's yes. **LIVE 2026-12-16**
(Mitra: "release"; main 1011d23, migration applied with the CLI + ledger row).

## Decisions taken (each can be changed)

- **L1 One fact asked twice.** Where a typed answer sits beside a range the filters use, the range stays required and the
  typed answer becomes optional: Yarns' counts ("Exact yarn counts"), Home Textiles' size, Woven Labels' size, the
  cosmetics' volume / weight. Women's Dresses: Dress Type no longer offers Maxi / Midi / Mini, which Length asks (existing
  listings keep it as their Length). CRM & Automation's own "Pricing Model" replaces the general one (key `priceModel`).
- **L2 Customisation asked up to three times.** The Pricing step's switch shows only when Details didn't ask "Customization
  Available?" (an edit, which skips the category questions); both are one answer. Packaging's "Customization Options"
  becomes "What can be customised" (what, not whether).
- **L3 Garment questions where they don't fit.** No collar type or garment closure for T-shirts (Neck Type has Polo
  Collar), no Bottom Type for Men's Jeans and Pants (Style and Fit ask it), no Mini / Midi / Maxi length for Kids Wear.
  Footwear gets its own closure (Lace-up, Slip-on, Velcro, Buckle, Zip, Elastic), on all four footwear types.
- **L4 Pricing step.** The colour row shows only when the category asks a colour. Freelancers' "Hourly Rate" goes (the
  price and "Per Hour" say it); services' Pricing Model keeps Fixed Price, Retainer and Custom Quote (the unit says per
  hour or per project). Services' colour row and switch went with H1.
- **L5 Gender twice.** Done with M7 / M8 (one Gender row, in the seller's words); checked again.
- **L6 Free-text colour in the colour column.** "Available Colors" typed as text ("50+ colors") becomes "Colour range"
  (`colorRange`, kept in attributes). T-shirts, Footwear and Other Ready-made Garments get the colour picker the other
  garments have. Existing listings: the colour words that are real colours become the listing's colours; the text is
  kept as its colour range.
- **L7 Words that fit garments only.** The product name's example follows the category ("e.g., Juki DDL-8700
  lockstitch machine", "e.g., Vitamin C face serum, 30 ml"…). "Location / Origin" becomes "Dispatch location" (it is
  shown as where the seller ships from; Country of Origin is where it was made).

## Checks

Typecheck, build, i18n, check:fields, search-facets, category slots; the migration's self-checks; database questions
equal the code; the upload QA run again over every combination.
