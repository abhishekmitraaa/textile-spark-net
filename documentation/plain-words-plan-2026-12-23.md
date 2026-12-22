# Plain words on the seller side: plan (2026-12-23)

Seller suggestion 7 of `documentation/vendor-side-check-2026-12-23.md`. Mitra (2026-12-23): "just make the plan for the 7 and
tell me what the plan is". Nothing here is built yet.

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
| Quote cards, seller and buyer | "MOQ", "Lead time" | "Minimum order", "Delivery time" (the quote form already says so since suggestion 8) |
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
