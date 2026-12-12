# Seller side feature test, local stack (2026-12-12)

Mitra: "run a complete feature test of the vendor (seller) side, one feature at a time … give a lot of focus to
advertise, subscriptions, photoshoot, help connect and video closeup". Registration and Analytics were tested before
and are skipped. This pass follows the cloud session's (`test.md`, 2026-12-12, production SQL rolled back and a mocked
UI): here every feature runs against the **local stack** with real data, the real payment functions and a Razorpay mock.

## How

- Branch `fix/vendor-feature-test-2026-12-12` (worktree `.worktrees/vendor-test-1212`), app on :8095 pointed at the local
  stack, payment functions in `f3_edge_runtime` (:8099), Razorpay mock on :8787 (as `ad-gst-checkout.spec.ts`).
- Local functions were compared with production first (md5 of every function in public/admin/private): 5 differ and 2
  are production-only, all of them thumbnail and Journal revalidation plumbing, none in a tested feature.
- Feature switches set to production's values for each run (all on but `bulk_import` and `careers_page`) and put back.
- Fixtures: `tests/local/vendor-ft-fixtures.ts`; accounts `vft-*@cosora.test` with a signed Supplier Agreement, a plan,
  an approved PAN when needed, live listings with real fabric photos from the app's own tiles in the seller's folder.
  `scripts/vendor-feature-test/cleanup.sql` removes every row they own, before and after each run.
- UI: `tests/local/vendor-ui-probe.ts` measures each page on a 390 × 844 touch phone and a 1366 × 860 laptop (sideways
  overflow, a word split across lines, clipped text, controls under 40 px on a phone, overlapping controls, buyer coral on
  a seller page) and screenshots it for a look by eye (`.claude/tmp/vft-shots/`).

## 1. Advertisements — `tests/local/vendor-ft-ads.spec.ts` (15 tests)

Behaviour checked: Gold buys two listings × Open Listing + Search Listing × 14 days in two states, and the price on Pay
(list + 18% GST) is exactly what Razorpay is asked for and what `ad_orders` keeps (amount, taxable, GST); one campaign
per listing, in review, with the states, placements and 14 days; the builder clears after paying. A goal adds the types
that serve it. Basic reaches one state (starts on the seller's own) and a second is refused. Free sees "Advertising is
a paid feature" and can still buy the seal and certificate. Without an approved PAN no order is made. Your Campaigns
words every state; Pause and Resume move the row. Old Advertisements lists the history. Category Benchmarks names no
seller. Also run: `manual-ads`, `ad-gst`, `ad-gst-checkout`, `certificate-address` (vendor tests pass; the two Cosora-Admin
UI tests need the admin dev server).

Bugs found and fixed:
- **A1** Old Advertisements' "Edit and resubmit" opened /advertisements at the top, with no campaign open. It links to
  `/advertisements?edit=<id>`, which opens that campaign's editor when it is waiting for changes.
- **A2** The ad slideshow (`/advertisement-slideshow`, opened by Seller Home's Advertise tile and banner) showed five
  screenshots of another company's app (a Korean wholesale marketplace: its logo, won prices, "Sinsang Talk Ad"), in
  buyer coral. Removed with its images; the tile and banner open Advertise, and the old address redirects there.
- **A3** Every ad type carried an Unsplash office photo hotlinked from images.unsplash.com (laptops, meetings): nothing
  about where the ad shows, and not Cosora's. Replaced by `AdTypeArt`, a small wireframe of the page with the paid spot
  in seller blue.
- **A4** "Popular ad types" at the foot of the page repeated step 1's first four types with the same photos and black
  "Buy Now" buttons that scrolled back up. Removed.
- **A5** Stats strip: "Business Profile Views" summed listing views (now "Listing Views"); "Leads Generated" counted every
  requirement the seller could quote, ads or not (now "Open Leads", "requirements you could quote"); six icon colours
  (red, green, purple, orange) now the seller's blue.
- **A6** The link to `/competitor-ads` said "Competitor's Advertisements · See what your competitors are doing"; that page
  shows anonymous category benchmarks. Now "Category Benchmarks".
- **A7** Phone: product picker tiles were three to a row with names cut to "Rayon cr…" (two to a row, two-line names,
  prices through `priceText`); state and category chips 34 px (40); "Contact support", the side-page links, Old
  Advertisements' pause and back buttons, Competitor page buttons under 40 px; the open ad type's "Premium Placement" label
  (on every type) and black "Collapse" button (now an outlined "Close"); "Direct Broadcast"'s hand-set note squeezed into a
  two-line pill (now a line of text); "PAY PER AD" in orange; the final call to action wrapping onto two lines in a grey box.
- **A8** Competitor page: buttons inside links (two controls in one), now single links.
- **A9** Header: menu, search and bell were 36–38 px on a phone (now 40+), on every seller page.

Not changed (noted): "Revenue Booked / Lead" divides ad spend by all open leads (the definition Cosora-Admin uses); the
KYC refusal says "See KYC in My Business" while the menu calls it "Documents (KYC)" (edge function text, changes with a
function deploy).

## 2. Subscription and My Payments — `tests/local/vendor-ft-subscription.spec.ts` (10 tests)

Behaviour checked: Silver yearly bought through the real payment functions (Razorpay's test keys, mock on :8787) with a
20% code limited to Silver and autopay unticked: the dialog's total (₹14,990 − ₹2,998 + IGST ₹2,159 = ₹14,151) is what
Razorpay is asked for; the subscription is Silver, yearly, active for 365 days; the invoice keeps the discount and says
"test"; the invoice page and My Payments show it. The same code on Cosora VIP is refused in words. Also run, all
passing: the 17 SQL harnesses (`node scripts/subscriptions/run-harnesses.mjs`, 283 cases) and 21 UI specs (p0 checkout
switch, p1 invoice and PDF, p3 autopay, p4 grace and lapse, p13 plan copy, upgrade/downgrade/one-ahead, the 7-day
guarantee, subs-review high/medium/low). Those needed the stack's own edge runtime and realtime containers started
(`docker start supabase_edge_runtime_localstack supabase_realtime_localstack`); without realtime every page logs a
WebSocket error and the specs that watch errors fail.

Bugs found and fixed:
- **S1** The Monthly/Yearly switch had no name (a screen reader heard "switch"), and the words beside it did nothing.
  The switch is "Bill yearly"; "Monthly" and "Yearly" choose too.
- **S2** The plan chip on the dark sidebar used the light-page colours: Silver was slate on slate, unreadable. Each tier
  has an `onDark` chip.
- **S3** Invoice and ad receipt on a phone: the number, date and Paid pill sat right-aligned under the title in a ragged
  column, and the 11rem label column squeezed the billing period onto three lines. Left-aligned on a phone, 7.5rem labels.
- **S4** My Payments' tabs were 30 px tall (now 44).

## 3. Video Closeups — `tests/local/vendor-ft-video.spec.ts` (5 tests)

Behaviour checked: a seller uploads a real 2-second clip tagged to a live listing; it lands in review with its duration
read and its file in Storage; once approved the seller's list says Live; a rejection shows the moderator's note; Delete
removes the row and its Storage files. The buyer-side reel specs (`video-closeups`, `video-feed-pages`, `video-share`)
pass. Locally `bunny-upload-url` is served by f3_edge_runtime (the stack's runtime knows only the functions it started
with); with no Bunny keys it answers `not_configured` and the upload falls back to Storage, as designed.

Bugs found and fixed:
- **V1** "Preview in Buyer Feed" printed 312 likes and 48 comments on every seller's preview, a "Textile Mfr." store and
  "2h ago". The reel has no comments. It now shows the seller's own store name and the reel's real buttons (Like,
  Share, Save) without numbers.
- **V2** On a phone the preview sat against the left edge (the column was `items-start`); it is centred.
- **V3** The Caption label wasn't tied to its field.

## 4. Help & Support and Cosora Studio — `tests/local/vendor-ft-help.spec.ts` (18 tests)

Production has the support rollout **off** (checked read-only 2026-12-12): sellers see Call us and Email us, and chat
and callbacks say they aren't in the app yet. Checked both ways. Off: phone `tel:+917904840367` and email
`teamcosora@gmail.com`, no chat tile, the chat page says it isn't available. All: a seller's chat (category, message,
photo) opens a CS- request listed under My requests; the guides open; Cosora Studio shows no bookable studio and both
buttons e-mail Cosora with a subject. Also run, all passing: `support-channels` (callback, fraud report with a photo,
feedback), `support-chat` (live reply, internal note, roles, rollout), `support-followups`, `faqs-seller-help`.

Bugs found and fixed:
- **H1** My requests listed a request without its CS- number, which the thread, staff and a phone call use. Added.
- **H2** Phone tap targets: Support's Back (28 px), category chips and callback slots (30 px), Lead alerts' channel
  chips, the legal footer's links (16 px), the e-mail link and "Delete my account" (20 px), all 40 px or more now.
- **H3** Help's e-mail link was a fixed Tailwind blue; it takes the side's colour.

## 5. Everything else — `tests/local/vendor-ft-rest.spec.ts` (57 tests)

A Gold seller with listings in every state, an open lead, a direct request, a chat, a review and notices, and a Free
seller. Checked: the menu lists Lead alerts, Overseas leads, CRM, Visibility and Account manager for Gold and none of
them for Free, and Free opening /crm is sent to the plans; My Products' status filter (Draft, Rejected with its reason,
Pending Review); Leads shows the requirement with "Up to ₹180", never ₹0; Quote Requests shows the direct one; the seller
answers a store review and the reply is saved; Seller Home in Hindi (1,255 Devanagari characters; the English words
left are the seller's own listing names and units). Then 26 seller pages measured on a phone and a laptop: Seller Home,
My Store, Business Profile, social links, profile score, My Business, Business Tools, My Products, Upload, catalogue
upload, Leads, Quote Requests, Messages, Lead alerts, Overseas leads, CRM (board, follow-ups, analytics), Account
manager, Visibility, Reviews, Blogs, KYC, Settings, Notifications, /seller. Also run, all passing: 158 of 159 existing
seller specs (seller-home-*, listing-edits, product-moderation, catalogue-review, kyc-*, rfq-*, chat-*, block-everywhere,
subscriptions-p5…p10, social links, profile score, phone sheets, views); the one failure was `rfq-review`, still
expecting the old "3–5 minutes" review wording (the page says "a few hours on working days" since e68f765), updated.

Bugs found and fixed:
- **R1** My Business showed KYC "Verified" while KYC and Seller Home said two documents were missing: the tile only
  checked that every document *added* was verified. It now reads the missing count from `seller_home_summary` ("2
  missing"), and a rejected document says "Action needed" (it said "Missing").
- **R2** Notifications on a phone: Mark as read and Dismiss only appeared on hover, so a phone could never dismiss a notice;
  they show on touch screens, under the text, at 40 px+. "less than a minute ago" beside the title squeezed it to a
  one-word column; on a phone the time goes under the title.
- **R3** Seller Home: the slide controls (a dark pill) sat on the banner's text on a phone; the banner is taller there and
  the controls are in the seller blue. The lead-alerts card wrapped its title one word a line beside its button; it stacks.
  The twelve quick-action tiles were twelve colours (purple, rose, cyan, pink…), and My Business's nine menu icons too;
  all in the seller blue.
- **R4** CRM: "1 open leads worth ₹0" (now "1 open lead", and no "worth" when no value is entered); the Board/List and
  Analytics and Visibility range toggles were black when chosen (now seller blue); the lead note's Save button black.
- **R5** Reviews: "100 %" broke over two lines in the star breakdown.
- **R6** Back buttons on KYC, Settings, Upload Catalogue, My Business and Business Tools had no name for a screen reader,
  and were 32 px; Chat's and the profile score's 28–32 px. All named, 40 px.
- **R7** My Products' share and menu buttons 28 px on a phone (40); Chat's All/Starred/Archived and CRM's stage chips 26–30
  px (36); Upload's category names cut after two lines at 10 px on a phone (three lines, 11 px); "1 categories".
- **R8** Advertisements' four-cell "For Suppliers" block was near-black and four screens tall on a phone; light, two to a row.
