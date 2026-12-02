# Cosora — Deferred / Follow-Up Items

Durable record of everything explicitly **deferred rather than built**, so it
does not get lost the way the previous "still open" ledger nearly did.

Last reviewed: 2026-12-02 (checked against documentation/changelog.md, the code and, read-only, production; done
items removed).
Longer-form engineering notes live in `documentation/ToDo.md`; this file is the
short list of things someone has to *decide*.

---

## High priority

- **Remove all 280 sample listings before Cosora opens to customers (added 2026-11-24, Mitra).** 28 invented sellers
  and their 280 listings are live and, since 2026-11-24, unlabelled, so testers see the site as a customer will
  (`documentation/sample-listings-2026-11-24.md`, `securityflags.md` 2026-11-24). Nobody can contact them, but to a
  visitor they look like real businesses. Before launch: run `scripts/samples/remove-sample-listings.sql` (CLI
  `db query --linked --file`), then delete `product-images/<seller>/samples/` for the 28 sellers it lists, and check
  `select count(*) from admin.sample_vendors` is 0. Not a launch with them still there, labelled or not.

- **Seller registration go-live steps (added 2026-11-13).** Both switches went on for everyone on 2026-11-17, so
  sellers who haven't finished registering can't add listings, videos, catalogues, ads or quotes. Still open:
  - Review the 10 office photos from 5 existing sellers in Cosora-Admin › Premises photos. They won't show on those
    stores until approved.
  - Have "Abc" sign the agreement on `/kyc`. That seller is registered but has never signed the Supplier Agreement.
  - `overseas_seller_registration` is on although the CA hasn't confirmed GST on plans sold to sellers outside India.

- **Real Razorpay payments.** `RAZORPAY_KEY_SECRET` is unset. Every ad and
  subscription payment currently runs through the demo-mode fallback path in
  `razorpay-verify-payment`, including anything that looks like a real
  transaction. Confirmed 2026-09-14: `ad_orders` and
  `subscription_payment_orders` both hold **0 rows** in production, which means
  no purchase has ever been recorded through the real path. This is running in
  production today. Decide on payment go-live, then set the secret and verify
  with one real transaction before trusting any revenue number from this system.
  - Related, and only reachable once this is on: `RAZORPAY_WEBHOOK_SECRET` is
    also unset, so `razorpay-webhook` returns `not_configured` and never runs.
    That is the only reason the seal-grant hole removed on 2026-09-14 never
    fired in production.

- **GST / invoicing for ad purchases.** No invoicing exists. Subscriptions
  produce a real tax invoice (`subscription_invoices` carries `invoice_number`,
  `gst_amount`, `gst_number`); advertising produces none, so
  `/my-payments/receipt/:orderId` prints "PAYMENT RECEIPT" and says in its
  footer that it is not a tax invoice. Blocked on the Razorpay item above —
  build invoicing on a live payment path, not a simulated one.

- **Certificates are sellable to every vendor but deliverable to almost none.**
  Only **2 of 10** `vendor_profiles` rows carry both an address line and a
  postcode, and the one that does has zero live products.
  `certificate_dispatch()` correctly refuses to mark a parcel dispatched with no
  address, so nothing ships blind — but nothing stops the sale. Either require a
  delivery address before the certificate can be added to an order, or let the
  vendor supply one against an existing order. Demonstrable live: demo order
  `CERT-2609-003` is stuck at `printed` for exactly this reason.

## Seller Home audit (2026-11-15) — what is still open

Every High, Medium and Low item of the audit is fixed and live (Low on 2026-11-18). Left: a 10,000-user load test
(SH-112) needs Mitra's call on where to run it: production, or a paid staging copy (`documentation/leftovers-2026-11-18.md`).
Read-only and signed-in tests ran on 2026-11-29 (`documentation/load-test-2026-11-29.md`): 131 req/s read-only and
10→50 signed-in visitors with real writes, 0 failures, the database almost idle. Still open: a load generator in a data
centre to find the real ceiling (one machine can't push past ~135 req/s).

## Medium priority

- **Phone speed, after the release on 2026-12-02 (`documentation/phone-speed-plan-2026-12-01.md` §5.10).** The live
  checks passed. Still to do:
  - Mitra: one full sign-in and one sign-up on a real phone (not done on the live site, so no real account is made).
  - From about 2026-12-09: real visitors' first paint, LCP and INP in System Health, against the week before. TBT alone
    isn't a fair comparison: pages now appear 2–3 s sooner (§5.3). That is also the likely, unproven cause of the rise
    since 27 November. On 2026-12-02 there were only 6 reports since the release, against 226 in the week before.
  - Run the live key-page test again on another day: it was run once, 25 minutes after the release. Data finished later
    than on 30 November on New Arrivals, search and `/seller` (§5.10), and desktop New Arrivals and search were
    0.2 s slower. Find out whether that repeats.
- **A seller's typed social link can be lost (found 2026-12-02; on the live code too).** On `/add-social-links`, text
  typed before the saved links load can disappear. Nothing is saved, and no message appears. The "social links" spec in
  `seller-home-medium.spec.ts` hits this in 3 of 20 runs on the live code. Likely cause, not proven: the saved links
  load after typing starts and replace the text, and Save does nothing until then.
- **92 local tests fail on the live code (found 2026-12-02; list in `.claude/tmp/lab/suite-compare.json`, only on this
  computer).** Start with the 20 that can't find seller registration's "Edit details" button: nobody has checked
  whether the test is old or registration has a bug. Some of the rest need the service on port 8099
  (`f3_edge_runtime`), and some are out of date, such as tests that expect one checkbox on the Terms step.
- **Speed: follow up the 30 November test (added 2026-11-30; `documentation/speed-test-mumbai-2026-11-30.md` §6 and §9).**
  Always test on mains power.
  - Time Vercel's HTML and JavaScript again on another day. On an open connection they took 94 and 91 ms, against 32
    and 31 ms on 29 November. Space the requests out, and stop at the first 403.
  - Not measured yet: server timings for `/api/public-data` and `/blogs`, and signed-in pages before and after the
    move (signed-in pages also weren't measured for the phone speed work). Real visitors' web vitals: see the phone
    speed item above.
- **Razorpay: prove it works on Mumbai, then go live (added 2026-11-30, Mitra: "keep the razorpay work in todo.md").**
  Mitra changed both webhook addresses on 2026-11-30. No message from Razorpay had reached either project by about 09:30
  UTC that day, so delivery isn't proven. Nothing was lost in the move (region-move runbook §7).
  1. Mitra: in Razorpay's **Test Mode** (it keeps its own webhooks, apart from Live Mode), open Account & Settings →
     Webhooks and check both addresses, with the same secret as before (`RAZORPAY_WEBHOOK_SECRET`):
     - `https://fjvwzcvaycjbzazcfpkj.supabase.co/functions/v1/razorpay-webhook` (ads)
     - `https://fjvwzcvaycjbzazcfpkj.supabase.co/functions/v1/subscription-webhook` (plans, refunds, disputes, autopay;
       its events are listed at the top of `supabase/functions/subscription-webhook/index.ts`)
  2. Mitra: buy a plan on www.cosora.in as a test seller with a Razorpay test card. Then check for a 200 from
     `subscription-webhook` in Mumbai's function logs, a finished row in `admin.payment_events`, the plan and its
     invoice. Do the same with a test ad payment (`razorpay-webhook`) and a test refund.
  3. Mitra: confirm which Razorpay account Cosora uses. The Razorpay connector shows **live** data, and its only refunds
     are a Shopify store's (November 2024); Cosora uses **test** keys. If it is the same account, the store's payments
     can reach Cosora's live webhooks. They should be recorded as "not ours": check that before going live.
  4. Going live: set the live `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` on Mumbai, create both webhooks again in
     **Live Mode** with the same secret, and make one small real payment and refund. Billing details and GST come first.
- **After the Mumbai move (2026-11-30).**
  - Ask Bunny why a purge of one address answers 200 and does nothing on zone 7102892 (the fix doesn't need it).
  - `scripts/gst-check.mjs` #31 fails on main too: the webhook no longer works out GST itself, so update the check.
  - Around 2026-12-14, with Mitra's yes: pause Sydney, and remove its host from the CSP and the blog's image config.
  - Maintenance scripts and tests that still name `vxdhhgdfubqedfpwfyrb` need the new ref.

- **Home and search phone LCP: speed up the feed data (added 2026-11-29).** Still the slowest part after the phone
  speed release: in the live test of 2026-12-02, New Arrivals' main content came at 3.3 s and search's at 4.5 s, with
  their data ready at 4.8 s and 5.7 s (`documentation/phone-speed-plan-2026-12-01.md` §5.10). Signed-out visitors' first
  reads now start with the page's HTML, so what's left is the data itself and the app's own start-up. Check real
  visitors' numbers in System Health first.

- **Retire the old buyer interest ids, on or after 2026-11-12** (Interest Preference v2). `pref_category_map` still
  holds rows for `tshirts, shirts, coords, dresses, bottomwear, activewear`, for a browser tab still running the
  pre-2026-10-11 app (it filters its own feed with them). Saved rows can't tell you when that's over: since
  `20261012040000_interest_preferences_v2_followups` the database translates old ids on every write
  (`interest_ids_translate()`), so no row ever holds one. The app is replaced on the next page load, so wait a month
  from the release (2026-10-11), then delete those map rows in a migration. Keep `interest_ids_translate()` and
  `LEGACY_INTEREST_IDS` (the second covers signed-out picks saved in a browser); both cost nothing.

- **Confirm the rights to the interest photos.** 13 of the 17 in `src/assets/interests/` were resized from photos
  Mitra supplied with no source recorded (the originals, `src/assets/Buyer/Preference/`, were deleted on 2026-10-17); one shows a real brand's label (hobbytime.etsy.com) and one a child. claude.md says an image the
  project doesn't own is replaced, not kept. The 4 from Unsplash are recorded in `src/assets/interests/README.md`.

---

## Low priority / blocked

- **Review unused database indexes once launch traffic exists (added 2026-11-29, performance audit).** 127 indexes were
  never scanned in three months of test traffic (2.3 MB): foreign-key indexes, search indexes that only pay off at scale,
  small helpers. Nothing was dropped. Re-run the queries in `documentation/changelog.md` (2026-11-29, "Unused indexes")
  after a month of real use, and drop only what is still unused on a busy table.

- **Decide how the knowledge graph stays current** (added 2026-11-05). `graphify-out/` in the `cosora testing` folder
  goes stale with every merge: nothing reruns `graphify update .`, because that folder isn't a git repo and so can't
  carry a commit hook. Choose between running it by hand after each release (code is free; changed docs cost tokens),
  a commit hook in each of the three repos that runs it at the workspace root, or a scheduled run. Also decide whether
  the 295 screenshots go in: each needs its own subagent, roughly 300 runs, so they were left out.

- **Two skill folders are broken links** (found 2026-11-05). `cosora lovable/.claude/skills/design-taste-frontend` and
  this repo's `.claude/skills/emil-design-eng` still point at `Desktop/cosora lovable/...`, where the project lived
  before it moved into `cosora testing`; git prints "could not open directory" on every `git status` and graphify
  can't read them. Both skills are still there in the `.agents/skills/` folders the links meant. Repoint the links
  (one `mklink /D` each) or delete them.

- **WhatsApp Business Cloud API.** Requires a Meta Business account and a BSP
  relationship, neither of which exists. Current state: click-to-chat
  (`wa.me`) only, through the `MessagingProvider` seam in `src/lib/messaging.ts`
  — a real per-vendor link, honestly labelled, not an API integration. Mitra is
  building a separate messaging service; implement `MessagingProvider` against
  it and return it from `messaging()`, and no call site needs to change.

- **Design spec file missing.** The v4 brief referenced
  `claude/buyer-ad-placement-design-spec.md` for the "Bumped ↑" tag convention.
  That file does not exist in either repo, so the bump indicator was implemented
  as a small "Bumped" chip on the ad card. Trivial to restyle once the spec
  exists.

