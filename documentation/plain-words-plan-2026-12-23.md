# Plain words on the seller side: plan (2026-12-23)

Seller suggestion 7 of `documentation/vendor-side-check-2026-12-23.md`. Mitra (2026-12-23): "just make the plan for the 7 and
tell me what the plan is", then "do option A for the plain words". Built and **live 2026-12-23** (main dfcb7b5, Mitra:
"release it"): see section 5.

The aim: a seller of about 40 who isn't used to apps reads every button and heading once and knows what it does. Words
that only Cosora's team or the software uses (RFQ, MOQ, checkpoint, unlocked) give way to the words a seller uses at the
shop.

## 1. One page for buyers' requirements, one for the quotes sent (decision needed)

Today two menu rows show the same list of buyers' requirements:

| Menu row | Page | What it shows |
|---|---|---|
| Leads | `/leads` | Buyers' requirements to quote on (and the overseas ones and direct requests) |
| Quote Requests | `/quotes`, headed "Quotation Requests" | The same requirements again, then "My Quotes": the quotes sent and the buyers' answers |

A seller can't tell why there are two, or which to use.

- **Option A (recommended):** "Leads" keeps the requirements, with direct requests at the top. "Quote Requests" becomes
  **"My quotes"** and shows only the quotes sent: their status, the buyer's answer, the chat. One job per page.
- **Option B:** one page, "Leads", with two tabs: "Buyer requirements" and "My quotes". One row less in the menu, one more tap
  to reach the quotes.

Either way the old address (`/quotes`) keeps working, the notices that open it go to the right place, and Seller Home's
"My Quotes" tile and "Send a quote" buttons follow.

## 2. Words to change

| Where | Now | Becomes |
|---|---|---|
| Registration, last step (`Onboarding.tsx`) | "Partner contract checkpoint" | "Sign the supplier agreement" |
| same | "Review the final contract details before signing the supplier agreement." | "Read the agreement, then sign it to send your registration." |
| same | "Edit the final contract details" / "The partner contract is now unlocked. Tap the button below to enter the e-signature screen." | "Your agreement" / "Read it and sign with your finger or mouse." |
| same | "Open the contract" | "Read and sign" |
| same, the step list | "Products details" / "Partner contract" | "Your first product" / "Supplier agreement" |
| Sell on Cosora (`VendorLanding.tsx`) | "View existing applications" | "Already registered? Sign in" |
| Seller menu (`DashboardSidebar.tsx`) | "Subscription" | "Plans & billing" |
| same | "Messages" (the bottom bar and the page say "Chats") | "Chats" |
| same | "Quote Requests" | "My quotes" (with option A) |
| Add a product, step 4 (`Upload.tsx`) | "Drag and drop images here" on a phone | "Add photos" (the drag words stay on a laptop) |
| Upload catalogue (`UploadCatalogue.tsx`) | "Drag & drop your catalogue" on a phone | "Choose a PDF" |
| Upload video (`UploadVideo.tsx`) | "Drag & drop your video" on a phone | "Choose a video" |
| Quotes page (`Quotes.tsx`) | "Browse RFQs", "RFQ: RFQ-D7D84F71" | "See buyer requirements", "Requirement no. D7D84F71" |
| Quote cards, seller and buyer | "MOQ", "Lead time" | "Delivery time"; "MOQ" was "Minimum order" for part of the day and is "MOQ" again (Mitra: "Just change MOQ back") |
| Business categories sheet (`AddBusinessCategoriesModal.tsx`) | "Proceed" | "Save" |
| My Store (`MyStore.tsx`) | "Lead Notification" | "Lead alerts" (the page it opens) |
| Reviews (`Reviews.tsx`) | "Get Ratings", "Respond To Reviews", "Rate My Business" | "Your rating", "Reply to reviews", "Ask for reviews" |

Headings in Title Case ("Respond To Reviews", "Choose Your Growth Plan") become sentence case on the pages above, as the
buyer side reads.

## 3. How it is done

1. The words in the table, in English, then the same lines in Hindi and Gujarati (`src/i18n/hi.json`, `gu.json`; the check
   `npm run i18n:check` lists any missed).
2. Option A or B for section 1.
3. Tests that look for the old words are updated with them (about 15 local tests name "Subscription", "Browse RFQs" or the
   quote page's heading). The FAQ tests in `tests/` name "Subscription" for the FAQ page's own section, which doesn't change.
4. The seller pages are looked at again on a phone and a laptop, in English and Gujarati, as in the check.

About half a day, most of it the translations and tests. No database change, unless option A or B moves the notices'
addresses (one migration line each, `notificationKindMeta` in the app).

## 4. Decisions for Mitra

- Option A or B for the two requirement pages.
- Whether "Leads" stays "Leads" or becomes "Buyer requirements" (sellers in the trade say "enquiries" or "leads"; "Leads" is
  kept in this plan).

## 5. What was built (2026-12-23)

Mitra chose **option A**; "Leads" stays "Leads".

- **Leads** keeps the requirements (direct requests first) and links to "Quotes you've sent". **My quotes** (`/quotes`, it
  was "Quotation Requests") shows only the quotes sent: no requirement list, one heading, "See buyer requirements" links to
  Leads. Seller Home's tile reads "My quotes"; the profile-score task "Send 2 quotes to buyers" opens Leads.
- The seller menu: Leads, My quotes, Chats (was Messages), Plans & billing (was Subscription).
- Every word in section 2's table, plus on My quotes: "Requirement no. …", "Price: ₹… per unit", "MOQ",
  "Delivery time", "Waiting for the buyer", "Not chosen", "How you're doing", "Average reply time", "Total order value",
  "N quotes on this requirement", "The buyer's answer", "Continue the chat", "Open the chat" (it said "View Order Details"
  and opened the chat), "Call the buyer", sorts "Newest first / Highest price / Lowest price / By status".
- The buyer's quote cards and comparison table say "Price per unit", "MOQ", "Delivery time". The quote form's
  boxes show "e.g. 100" and "e.g. 20 days" under their labels.
- Leads' headings in sentence case ("Buyer requirements", "Direct quote requests"); the plans page "Choose your plan".
- 58 new lines in Hindi and Gujarati.
- Tests: `tests/local/plain-words-2026-12-23.spec.ts` (6) and 14 test files brought up to the new words (131 tests pass).

Also on this branch, from the automated security review of the 2026-12-23 release: migration
`20261223110000_seller_suggestions_hardening.sql` (a price edit stays live only with a known unit and "₹"; a quote's file is
pinned once named, for every role; a new file is a revision the buyer is told about; accepting checks `updated_at`; a
change to an accepted quote tells the buyer it no longer stands; a saved quote gets the database's id and time).
`scripts/seller-suggestions/hardening.sql` checks it on the local copy.
