# Seller side, signed in: second check, 2026-12-23

After the seller side went live, Mitra asked for its signed-in pages to be tried again as a customer of about 40 would use them:
every page, button and function, on a phone and a laptop; bugs, alignment, links and page titles fixed without asking, changes of
opinion only suggested, and the test data kept.

Everything was done on the local copy of Cosora (`.claude/tmp/localstack`), never on the live site. Branch
`fix/vendor-signed-in-qa-2026-12-23` (`.worktrees/vendor-ui-1223`), on top of main after the business name review (bdc15a1).
Nothing in the database changes: there is no migration.

## What was tried

- **Every signed-in seller page, 49 addresses, as five sellers**: Ramesh (Silver, with products, quotes, chats and bills),
  Kavita (Free, no products, documents half sent), a Gold and a VIP seller (overseas requirements, CRM analytics, account team),
  and Imran, who stopped half way through registration.
- **Four screen sizes**: an ordinary phone (390 px), a small phone (360 px), a tablet (820 px) and a laptop (1440 px). No page
  scrolls sideways at any of them, and nothing sits over a button.
- **Every button on every page was tapped**, 628 taps on the phone and 810 on the laptop, with saving switched off, so each tap showed
  what it would do and changed nothing. None is dead.
- **The things that save were then done for real, by hand, on the phone**: out of stock and back, a copy made and deleted, product
  filters and search; a CRM lead from start to "lost"; every sheet of the Business Profile saved and put back; every switch in
  Settings; Hindi and back; the buyer side and back; log out; and in a chat text, a photo, a PDF, a voice note, a contact card,
  star, archive, block and unblock.
- **Every form was filled half way and looked at**: all five upload steps, the ad builder with a choice made and a wrong code, a quote
  being written, a catalogue picked, yearly plans, fraud, feedback, callback, support chat and social links with wrong answers.
- **Every sheet, menu and question** was opened and closed with Escape and with the phone's Back, and every button inside it pressed:
  161 opened, 487 taps, on the phone and the laptop.
- Every page was read in Hindi for English left behind.

## What was fixed

### Things that didn't work
- **"Edit" on a listing in the Business Profile opened an empty upload form.** A seller who filled it in made a second listing instead
  of changing the first. It opens that listing.
- **The phone's Back left the page instead of closing what was on top of it**, and took whatever had been typed with it. This was true of
  every sheet of the Business Profile (12), Share App, Get Reviews, the video player, the product and sort menus, the delete
  questions, a quote's details, the refund and document forms, and the photo and PAN help in registration. Back closes only what is
  on top now, one at a time; Escape does the same on a laptop.
- **The order of featured products couldn't be changed on a phone**: it needed a mouse to drag. Each has two arrows.
- **An office photo was deleted with one tap**, without asking. It asks, like every other delete.
- **A rejected listing was labelled "Draft"** on the Business Profile. It says "Rejected".
- **A KYC document's "View" does nothing on an iPhone**, which blocks a tab opened after a wait. It is opened first now.
- **Chat's safety notice was out of sight** whenever a chat opened at its newest message. The law wants it shown, so it stays under
  the name at the top, as in Support.
- **Settings said "Nothing is sent today"** above plan reminders and invoices that are emailed. It says which emails go out, by plan,
  and marks the others "Not live yet".
- **The registration's step numbers didn't match Seller Home's list**: business photos were step 5 on one and "Step 6 of 9" on the
  other. Both count 1 to 8.
- **"Your registration needs changes" led nowhere useful**: the notice opened a page the seller is sent away from. It opens the form.
- A seller without a plan who picked a place for an ad was told "up to 0 location". It says that ads need a paid plan.
- A chat menu link needed two presses of Back; the calls line in Analytics opened the chats tab; the edit page's tab said "Add a
  Product"; Get Reviews' last buttons sat under the phone's bottom bar.

### Words that were wrong or confusing
- Seller Home told a new seller "Your documents are being checked" right under "3 business documents are missing". It counts the ones
  Cosora has: "1 document is being checked".
- KYC said "Verification in progress" when all five documents were verified.
- Notices read "Your BUSINESS_REGISTRATION document was verified". They name the document.
- When something failed, a seller could read "Edge Function returned a non-2xx status code". It is a sentence now, and a lost
  connection says to check it.
- The Verified Certificate was listed as a campaign with "₹1/day · 0 clicks · 0.0% CTR".
- The Free plan had a green tick beside "No ad targeting". It is a cross beside "Ads not included".
- The Advertisements page counted 205 "Open Leads" against 101 on Seller Home, because it included closed ones. It is called "Buyer
  requirements".
- RFQ and lead time are gone from more places on seller pages (two are left: a quote's details show "RFQ-…" as the reference, and the
  listing form and the filters ask "Lead Time"). "MOQ" had become "Minimum order" and is "MOQ" again (Mitra, the same day).
- The button that sends a quote had three names; it is "Send quote" everywhere.
- "1 inquiries", "1 views", "1m" for a minute, "₹420 / pieces", "Gsm", "Product 6", "Reviewed by 1 User".
- The chat list is called Chats everywhere; it was "Messages" on the page and "Chats" in the menu.
- The plan's catalogue limit was said twice on one screen.
- Social Links ticked a box green, and counted it as connected, while a red line under it said the link was wrong.
- With Yearly chosen, the plan comparison still showed monthly prices.
- On a page under a menu entry (CRM's follow-ups, Reviews, Business Profile, a help request) the menu showed no entry lit.
- Products said "your product catalog", while Catalogue is the seller's PDF everywhere else. It says "products".

### Alignment and look
- A product on a phone has its two buttons in one line, a thumb's height; they were 26 px tall, stacked at the edge.
- The CRM board shows all six stages on a laptop (Won and Lost were off the screen), with its columns visible.
- Seller Home's "View All" was stuck to the box under it on tablets and laptops.
- Registration's headings had three sizes; each step has one, the same.
- Tails of letters were cut off the seller's name on every phone page and off the dates in Your Campaigns.
- Autopay's buttons and the plan comparison's "View all" ran past their card on a phone; the invoice's number block wrapped badly;
  the amount and status columns touched in My Payments; My Store's heading was out of line; "Starting soon" was ragged in Lead alerts.
- **Pickers on a phone cut the tails off their letters** ("All Categories" on Products).
- The seller's Call box on a laptop was the buyer's coral and ran the number together; it is blue and reads "+91 98765 01234". The
  same coral ring showed around a field while a new seller typed in the registration's pop-ups.
- The review QR sheet stuck to the bottom of a laptop screen; it opens in the middle, as on Business Tools.
- The ad's cost list was half centred: "Open Listing Ad" stood to the right of its own price line.
- On a phone the ad's total was three squeezed columns ("Estimated / Cost:", the amount, "for 7 / days, incl. / GST"). It stacks.
- The upload form's summary cut the product's name to 15 letters with half the line empty.
- An upgrade's credit broke in two ("−" on one line, "₹1,472" on the next).
- The phone header had a gap between the logo and the seller's name, which pushed the name onto the line below.
- Listing cards on the Business Profile had 8 and 9 px text. "Closes 30 / Dec" no longer breaks over two lines on Leads. The photo
  strip's dots show only when there is more to swipe to.
- About 30 small links and buttons, the close cross of every sheet among them, are easier to hit with a thumb.
- Every page has one main heading and one main region; six had none or two.

### Hindi and Gujarati
- Short counts ("50 units", "5 inquiries", "6 products", "1 min") stayed in English. They are translated, and the check that should have
  caught them does now. 94 new lines in each language; 8,688 of 8,688 are translated.

## Suggestions (not done, for Mitra to choose)

1. **Add your first product.** Kavita has no products, and nothing in "Getting started" says so. Make it the first line until there is one.
2. **Count a store catalogue for KYC.** Kavita uploaded a PDF catalogue to her store, and KYC still says "Product catalogue: not
   provided" and counts it missing.
3. **Capacity is asked twice**, and the second time in the wrong words: "Small-batch manufacturers (10–200 pcs per design)" means nothing
   to a mill that sells metres, and Monthly Capacity is asked just above it. Drop it.
4. **Business Category and Brand's Categories** on the Business Profile are the same list twice. Keep one.
5. **The numbers on Advertisements and Analytics.** "Revenue Booked / Lead: ₹2" and "Missed Calls: not tracked" tell a seller nothing, and
   notes such as "a call row records the dialer opening" are written for engineers. Remove the first two, and say "Times shown" and
   "Taps" for Impressions and Clicks.
6. **36 states as buttons** in the ad builder: a list you can type in would be shorter. And Direct Broadcast, sold by the message, still
   says "for 7 days" beside its total.
7. **Plans page:** for a paying seller the Free card's button says "Default". "Free plan" would do.
8. **Inquiry or enquiry:** sellers read "inquiries", buyers "enquiries". One spelling ("enquiry" is the usual one in India).
9. **My quotes** shows the price twice on each card.
10. **Money ranges:** "Rs 1 - 5 Cr" → "₹1–5 crore".
11. **Seller Home, lead alerts:** "Sent today by: Bell" → "You're told in the app".
12. **Settings:** the WhatsApp offer says "at this number" and shows none; "Product moderation" → "Product review".
13. **Finding a business category:** typing "knit" or "denim" finds nothing, because the list is kinds of business. Say so under "No results".
14. **Needs your word because it is legal or shared:** the Refund Policy and the plan emails still say "Subscription" where the page is now
    "Plans & billing"; the registered address reads "SEC-53,Gurugram" with no space; the listing form asks "Lead Time" because buyers
    filter by that name.

## Test data (kept)

On the local copy, on top of the data listed in `vendor-side-check-2026-12-23.md`:

| Seller | Added by this check |
|---|---|
| Ramesh Agarwal, Agarwal Fabrics (98241 00231) | three featured products; five CRM leads tracked from Leads and one added by hand ("Hand check 500 polo shirts", with a note and a finished follow-up); in Meena's chat a text, a photo, a PDF, a voice note and a contact card; a catalogue "Signed-in check range" waiting for review |
| Adt Gold Weaves, Adt VIP Mills | the Gold and VIP sellers used, made by the ad tests of 18 December; nothing changed |

Pictures of every page at each size, the lists of taps and the scripts that made them are in `.claude/tmp/vqa/signedin/`.

## Checks

The final build is 00e8eb3. The taps and the size were measured one commit earlier, before two delete buttons were made bigger.

- **Taps again, after the fixes**: 638 on the phone and 814 on the laptop, 49 pages each. No page error and no sideways scroll. The
  only taps that change nothing are states over the plan's limit (they say so), a tab already open, and "New Product" on the upload page.
- **Seller pages at four widths** (360, 390, 768, 1440 px; `overflow-sweep.spec.ts`): 4 of 4.
- **Local tests**: about 500 in 82 files (home, products, upload, documents, registration, chat, leads, CRM, ads, plans and billing,
  support), most of them on builds a few fixes earlier; on the final build the 60 closest to these changes and 26 uploads through the
  form in categories across the list. All pass but the ones named below; 9 are
  skipped: seven admin ones and one autopay one need server functions this copy doesn't run, one needs empty billing details.
- `vendor-signed-in-2026-12-23.spec.ts` (8 tests) covers the fixes above; its first six fail on the build from before them.
- Typecheck and lint clean; every offline check CI runs passes; 8,688 lines translated in Hindi and Gujarati, none missing.
- First load with production's settings: 220.5 KB, limit 222.
- Tests that only pass with a switch off, or without payment keys, because they were written before the switch went on for everyone:
  the live-updates-off test in `seller-home-fixes`, `manual-ads` (ad KYC, states), `subs-review-low` (autopay), `subs-review-medium`
  (featured listings), and `subscriptions-p5` "chooses the state" (needs a payment server without keys; it fails on the old build too).
- `upload-qa` "Trims & Accessories › Interlining": that type left the form on 2026-12-16; the test's saved list is older.
- `buyer-minor-fixes` "the text under a product's picture" fails on the old build too: its new listing no longer reaches Most Popular
  among the local copy's 300 listings.
