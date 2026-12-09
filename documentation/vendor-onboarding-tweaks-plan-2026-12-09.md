# Seller registration: tick boxes, location, business types, skips and the first product (plan, 2026-12-09)

Mitra, 2026-12-09, with phone screenshots of `/onboarding`:

> all the tick boxes should automatically be ticked and the user can opt to untick the boxes
> when I use the my location option, the location it shows is not accurate … make it accurate or tell me if you need
> some api … instead of save business address or add business address, just make it one option which will be save
> business address
> In the step 5 of 9, the business type should multi select
> In the add business category option, there should be an option to skip it for now and also remove the 5mb limit
> Adding a product is also skipable … I am clicking on machines the still I get the option of selecting fabric and gsm …
> make sure the category I am selecting I only get all the attributes of that product category
> Also add more colour options for categories for which colours is an attribute

## What changes

1. **Business Details (step 2).** "Business number is the same as my mobile" and "Buyers can WhatsApp me on my mobile"
   start ticked; the seller can untick them. The two consent boxes ("Send me Cosora updates on WhatsApp" and offers by
   WhatsApp and email) stay unticked: India's DPDP Act and WhatsApp's opt-in policy count only a tick the person gives,
   and claude.md records "the boxes are never ticked for you" (2026-11-24). Asked of Mitra in the report; Mitra's answer: "pre tick the promotions tick boxes" — both now start ticked (accepted
   risk, securityflags.md 2026-12-09).
2. **Business Address (step 3).**
   - One button, "Save business address": it checks the address and moves on (it was "Add business address", then
     "Save business address").
   - Use current location: the phone's position is taken at its best (several readings over up to 8 seconds, the most
     precise kept), the map shows that exact point (it searched the typed address before, so the pin sat on the
     pincode's centre), and the address comes from OpenStreetMap's reverse geocoder (road, neighbourhood or village,
     town or district, state, PIN), with BigDataCloud as the fallback. BigDataCloud only knows the town and the PIN:
     for Katpadi it said city "Katpadi"; OpenStreetMap says Brammapuram, King Road, Vellore. Street-level addresses as
     good as Google Maps' need a Google Maps Platform key (Geocoding API); asked of Mitra. It fills blank fields and
     ones an earlier tap filled, never a typed value (the 2026-11-13 audit's rule).
   - CSP connect-src gains `https://nominatim.openstreetmap.org`; the Privacy Policy names OpenStreetMap beside
     BigDataCloud. Buyers' location (AccountInfo) is unchanged: it stays approximate on purpose.
3. **Business type (step 5) takes several.** `vendor_profiles.business_types text[]` (the six known values), first pick
   = `primary_type`, the labels joined = `business_type` (what the store shows). A trigger keeps the three in step,
   so an old tab writing `primary_type` still works. Business Profile's type sheet picks several too.
4. **Business categories can be skipped for now** ("Skip for now"); `submit_vendor_registration()` accepts none. They
   are added later on Business Profile (Seller Home's checklist already asks).
5. **No 5 MB limit on photos.** Premises, product, banner and office photos are shrunk in the browser before upload
   (1600 px), so the size limit only refused photos that would have been made small anyway. The KYC documents keep theirs.
6. **The first product (step 8)**
   - can be skipped ("Skip for now"), with or without a catalogue: the registration no longer needs one or the other.
   - asks for the category, then its sub-category, then that sub-category's own questions, as the full listing form
     does (`getFieldsForCategory`, the same vocabulary). Machines ask machine questions; no Fabric or GSM unless the
     category asks them. Required questions must be answered once a product is started.
   - is saved with the sub-category's id and its answers: the columns the listing form writes (fabric, GSM, sizes,
     colour, fit, gender, pattern, occasion, neck, sleeve, collar, origin, waist sizes, lengths, location) and the rest
     in `attributes`, checked by `attributes_problem('product', …)`.
7. **More colours.** One palette of 30 colours (`COLOUR_PALETTE`) for every multi-select colour question (bags, caps,
   and, keeping their own words, belts and sunglasses), and a colour question for garments (apparel common layer, all
   sub-categories without their own). Code list and `attribute_definitions` together (migration). The free-text "how
   many colours" questions (trims, yarns, fabrics) stay text.

## Not changed

- Documents (step 7): already skippable (2026-12-08). The Aadhaar consent box stays unticked (consent).
- Business images (step 6) are still required: at least one entrance photo.

## Checks

- `scripts/onboarding/registration-tweaks.sql` on the local stack: several types; no categories; no product and no
  catalogue; a product with a sub-category and attributes; a bad attribute refused; an unknown type refused.
- `scripts/registration-validation-check.mjs` (the browser's mirror) extended.
- A local browser run through steps 2–8 as a new seller; tsc, i18n, build.
