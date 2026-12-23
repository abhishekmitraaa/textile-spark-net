# Seller side check, 2026-12-23

Mitra asked for the seller side to be tried the way the buyer side was the day before: every page, button and feature on a
phone and a laptop, as a real seller of about 40 would use it; bugs, alignment, links and page titles fixed, changes of opinion
only suggested, and the test data kept.

Everything was done on the local copy of Cosora (`.claude/tmp/localstack`), never on the live site. Branch
`fix/vendor-ui-qa-2026-12-23` (`.worktrees/vendor-ui-1223`), on top of main after the buyer check's release (67f6fff).

## What was tried

- **Three sellers were made and used like real ones** (see "Test data"):
  - Ramesh Agarwal of Agarwal Fabrics, Surat, on a phone: signed up from Sell on Cosora, filled in every registration step
    (business types, categories, three premises photos, PAN, GST, Udyam, masked Aadhaar, a catalogue, a first product, the
    signature), was approved by Cosora's team in Cosora-Admin, then added and edited products, quoted on a buyer's
    requirement, chatted with the buyer and sent her a photo, bought Silver with autopay, bought an ad and the Verified
    Certificate, opened every bill, uploaded a video close-up and a second catalogue, replied to a review, filled in his
    whole Business Profile, wrote to his account manager and booked a call, sent app feedback and a fraud report, changed
    notification settings, switched to the buyer side and back, and used the app in Gujarati.
  - Kavita Iyer of Iyer Handlooms, Coimbatore, on a laptop: registered skipping photos, documents and the first product, then
    added her PAN later from KYC; stays on the Free plan.
  - Imran Shaikh of Shaikh Laces & Trims, Mumbai, on a phone: stopped at step 8 of registration, to leave an unfinished one.
- **Every seller page was opened** at a phone's and a laptop's width: 44 pages, before and after Silver, and 27 again in
  Gujarati; eight again at a tablet's width. None scrolls sideways.
- **Every menu row, notice button, sheet and dialog** was tapped and closed again with its own button, Back and Escape.
- **Links and page titles** were read on the signed-out seller pages and every seller page.

## What was fixed

### Search engines and page titles
- Every seller page's browser tab read only "Cosora". Each has its own title now (38 pages, from Seller Home to Visibility),
  and none is open to search engines. `robots.txt` closed most seller pages but missed 10 (Lead alerts, Overseas leads, CRM,
  Account manager, Visibility, Reviews, My requests, Support chat and callback); it closes them all now. A check fails any new
  seller page that has neither (`node scripts/buyer-pages-check.mjs`, already in CI).
- **Sell on Cosora** (`/seller`) ended with the legal links only. Its footer now has the marketplace's main sections, like every
  buyer page (16 links to 25), and its six "Get Started" and "Login" buttons are one link each instead of a button inside a link.

### Things that didn't work
- **The seller menu hid half of itself.** On a laptop it scrolled on its own between the mode switch and Support: only half of
  "Advertisements" showed, and Visibility, Cosora Studio, Analytics, Subscription, My Payments and Blogs were out of sight with
  nothing to say the list went on. On a phone they didn't show at all. The whole menu scrolls as one now.
- **On a tablet (768–1023 px) the seller menu covered a third of every page**, always open, with no way to close it: the page
  only makes room for it from 1024 px. Below 1024 px it now opens over the page from the menu button, as on a phone.
- **The phone's Back with the seller menu open left the page** under it. Back and Escape close the menu now, and a page
  opened from the menu comes back to the page the menu was opened on.
- **An ad goal added ₹1,500 to the bill by itself.** Choosing "Message you" put Direct Broadcast (100 messages at ₹15) in the
  campaign with only a four-second message to say so; the total jumped from ₹182 to ₹1,952. A goal now suggests, and the seller
  taps Add if they want it.
- **Registration lost the business name.** The company name typed when the account was made was saved, but the first
  registration step started with it blank and a greyed Next. It is filled in now.
- **"Create an account" from the seller registration started on Buyer.** A seller who didn't notice signed up as a buyer. It
  starts on Seller now.
- **Reviews › Share QR Code:** Download QR and Share sat under the phone's bottom bar, and Back or Escape didn't close the sheet.
- **Products › More actions** stayed open on Back and Escape.
- **Notices:** "See your campaigns" and "See your certificate" opened the ad builder. They open Your Campaigns and My Payments ›
  Certificate orders.
- **The Verified Certificate was called advertising:** the message after paying said "Your ads are waiting for Cosora's review",
  My Payments listed it as "Advertising — 1 placement · no products · 365 days" and counted it under Advertising, and its bill
  said "Advertising on Cosora". It is "Cosora Verified Certificate · 1 year" everywhere now.
- **A sent quote's details** told the seller to "talk it through with the buyer in chat" and offered no way to. It has a "Chat with
  the buyer" button.
- **My Quotes** had a bell with a "0" badge that did nothing when tapped. Removed (the In Negotiation tile says the same).
- **My Store's "Shortlisted leads"** opened Leads, where there is no shortlist. It is called Leads.
- **The contract step** put a green tick on the contract before it was signed, and called skipped documents and a skipped first
  product "Completed". It says "Ready to sign" and "Skipped: add them later from KYC / Products" now.
- **The documents step** greyed out Next with nothing to say why, and the reason could be a screen higher up. A red line under
  Next now names the first thing missing ("Attach your GST certificate."), and an invalid GSTIN is shown in red, not link blue.
- **KYC** said "Verification in progress" to a seller who had skipped every document. It says "Documents needed".

### Alignment and look
- **The green WhatsApp help button** covered fields, photos and Skip buttons on every registration step on a phone. On a phone each
  step's bar has a "Help?" link instead; laptops keep the button, where it covers nothing.
- The address step's map box drew its pin and label on top of its own words before an address was typed.
- "For Sellers" was printed twice under a second Cosora logo on steps 5 and 6; the header already shows it.
- The first product's unit box read "Per..." on a phone; price and unit are half and half now.
- Sell on Cosora: the "150+ countries" card had an empty grey box that looked like a picture that hadn't loaded, and on a laptop
  the Pricing card stretched into a tall empty blue block beside the questions.
- Phone numbers read "+919824100231" on My Store, Business Profile and Settings. They read "+91 98241 00231".
- "Reviewed by 1 Users"; six icon buttons with no name for screen readers (Back on four pages, delete a catalogue, more share
  options); address labels not tied to their boxes; "Old Advertisements" was the page with the running campaigns (it is "Your
  Campaigns", as every message already called it).
- 27 new lines are translated into Hindi and Gujarati (8,566 of 8,566).

## Suggestions (not done, for Mitra to choose)

1. **Changing a price takes a live listing offline for 24–48 hours** while it is reviewed again. Keep the live version showing
   until the change is approved.
2. **The Advertise page is about 9,600 px long on a phone**, with "How advertising works", "Why advertise" and the questions after
   the form. Put the explanation on its own page and keep the total and Pay in a bar that stays on screen. "Pay & Publish" also
   reads as if it goes live at once; it goes to review.
3. **Autopay is ticked by default** when buying a plan. Let the seller tick it.
4. **Basic includes 10 products, the same as Free.** Either show what Basic adds above the product count, or raise it.
5. **Claims with nothing behind them on the seller pages:** "150+ countries", "0% commission, get sales across the globe",
   "it takes only 10 minutes". Prove or remove.
6. **Registration:** fill in the state from the pincode, as buyers now get; one way of showing progress (three dots for the first
   steps, then "Step 5 of 9").
7. **Plainer words:** "Partner contract checkpoint / Edit the final contract details" → "Sign the agreement"; "View existing
   applications" → "Already registered? Sign in"; "Subscription" in the menu → "Plans & billing"; "Drag and drop images" on a
   phone → "Add photos". "Quote Requests" and "Leads" both list the buyers' requirements: one name, or one page.
8. **The quote form on Leads** has placeholders only: put a label over each box (Price per unit in ₹, Minimum order, Delivery
   time), allow a photo or PDF with the quote, and drop the "Budget max / Budget min" lines that repeat the budget above them.
9. **Products:** a "Pause / out of stock" choice beside Duplicate and Delete.
10. **Categories:** mixed capitals ("Embroidery manufacturers" next to "Garment Manufacturer"); two Add buttons in the category
    sheet.
11. **Video close-ups:** a 2-second clip is accepted though the page asks for 15–60 seconds. Warn below 15.
12. **Small grey text** (10–11 px) on the seller cards too: product code, profile score, dates. The buyer side's suggestion 1
    applies here.
13. A "Gender" filter shows on a fabric seller's own listings.

## Where "not live yet" shows on the seller side

Unchanged by this work: Settings › Notifications ("Email and push notifications aren't live yet"), Lead alerts ("Starting soon"
beside the daily email), and Help › Chat with Cosora Support and Request a callback ("isn't available in the app yet") while
support is off. The dev server also shows sample notices (a cotton poplin requirement, "Meridian Apparel accepted your quote");
they are left out of every real build.

## Test data (kept)

All on the local copy. Export: `.claude/tmp/vqa/test-data-2026-12-23.json`; about 400 screenshots in `.claude/tmp/vqa/shots/`;
the emails and Razorpay calls the local stand-in received in `.claude/tmp/vqa/mails.jsonl` and `rzp.jsonl`. Any six digits work as
the sign-in code.

| Seller | Phone | What they have |
|---|---|---|
| Ramesh Agarwal, Agarwal Fabrics, Surat | 98241 00231 | Silver with autopay; Georgette Fabric 60 GSM (₹140/m) and Cotton Crochet Lace 2 inch (₹18/m), both live; an Open Listing ad (Gujarat, Maharashtra, 7 days, live); a Verified Certificate order; a live video close-up; two live catalogues; a ₹420 quote on Meena Sharma's kurta requirement; a chat with Meena with a photo; Meena's 4★ store review and his reply; a message to his account manager and a call booked for 24 Dec evening; feedback CS-001356; fraud report CS-001357; a full Business Profile (About, states served, capacity, staff, year, turnover, social links, logo) |
| Kavita Iyer, Iyer Handlooms, Coimbatore | 94433 07712 | Registered on a laptop with photos, documents and the first product skipped; PAN sent for review later from KYC; Free plan |
| Imran Shaikh, Shaikh Laces & Trims, Mumbai | 98204 55613 | Stopped at step 8 of 9 of registration (saved draft), documents skipped |

Buyer Meena Sharma (from the buyer check) has the chat with Agarwal Fabrics and the store review.

Changed on the local copy and not put back: Cosora's team (local-admin) approved Ramesh's documents, photos, products, video and
catalogues, and one other test seller's catalogue that was first in the queue.

## Checks

- Typecheck, lint of the changed files, translations (8,566 of 8,566), the offline page check with its new seller rows, and the full
  build within its size limit (first load 221.8 KB of 222).
- Each fix was looked at again on a phone, a tablet and a laptop with the sellers above.
- Browser tests on the local copy, 301 in 31 files: the seller feature tests (105), registration, onboarding and KYC (63), and Seller
  Home, the seller menu, quotes, reviews, catalogues, plans and the other seller suites (133). All pass but three Seller Home tests
  that fail the same way on main ("at most 8 API calls", "vendor blue", "switch off keeps today's behaviour"). Tests that make
  new, unregistered sellers need the seller-registration and email-verification switches off on the local copy; they were turned
  off for those runs and back on after.
- Five tests were brought up to date: the ad goal now suggests ("…; Add puts them in"); the registration help is a "Help?" link
  on a phone (the floating button stays on a laptop); "Your Campaigns" in a test name; the buyer-menu test now ignores the footer's
  Categories link (added by the buyer check); the help-guide test waits for the guide's text (it read the page too early).
- The upload-form suite (185 tests) and the sideways-scroll sweep were not run again: neither page changed.

## Suggestions Mitra chose (2026-12-23)

Mitra: "for the 1, make it so that the change in pricing doesnt have to go under the review, for 4, raise the basic to 15, do
the 6, 8, 9, 10, 11, 13 / just make the plan for the 7 … dont do the suggestion which are not mentioned". 2, 3, 5 and 12 were
not done.

| # | Built |
|---|---|
| 1 | A change of price (price, compare-at price, unit) keeps a live listing live; any other change still goes to review (`admin.listing_edit_rereview`). |
| 4 | Basic allows 15 listings (`subscription_plans.limits.product_cap` and its copy); paused Basic listings came back. |
| 6 | Registration fills the state from an Indian pincode; steps 2–4 show "Step N of 9" and the bar like the rest. |
| 7 | Plan first, then option A built (Mitra: "do option A for the plain words"), on `fix/plain-words-2026-12-23`: `documentation/plain-words-plan-2026-12-23.md` §5. |
| 8 | Labelled quote boxes, a photo or PDF with a quote (private `quote-files`), no repeated budget lines. |
| 9 | "Mark out of stock" / "Show again" on Products; out of stock is hidden from buyers and counts against no limit. |
| 10 | Seven category names in one style; one Add button in the category sheet. |
| 11 | A video under 15 seconds is warned about. |
| 13 | Gender filter only where listings have a gender (then rebuilt with the filters, below). |

Then the filters on both sides were redone: `documentation/filters-plan-2026-12-23.md`.

## Release

**Live 2026-12-23** (Mitra: "release it"). Migration `20261223100000_seller_suggestions.sql` went to production first by the
CLI (its nine functions then matched the tested local copy), then buyer main fc690fa and admin main a81d35b. Vercel refused
the first buyer build: with production's longer Supabase address and key the first load was 44 bytes over its 222 KB budget
(the local build passed). The seller-only half of `queries/products.ts` moved to `queries/myProducts.ts` (main 80bf6f6,
first load 220.3 KB) and the core catalogues followed (6f3ac35); that build went live.

Suggestion 7 (plain words, option A) and the security hardening of this release went **live the same day** (Mitra:
"release it"): migration `20261223110000_seller_suggestions_hardening.sql` by CLI first (its twelve functions then matched
the tested local copy; `scripts/rls-policy-check.sql` on production: 0 findings), then main dfcb7b5. Live signed-out check:
the seller menu's code reads My quotes and Plans & billing, `/seller` says "Already registered? Sign in", "shirts" still gives
10 results with its pick, on a phone and a laptop. `documentation/plain-words-plan-2026-12-23.md` §5.
