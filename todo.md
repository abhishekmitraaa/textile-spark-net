# Cosora — Deferred / Follow-Up Items

Durable record of everything explicitly **deferred rather than built**, so it
does not get lost the way the previous "still open" ledger nearly did.

Last reviewed: 2026-12-02 (checked against documentation/changelog.md, the code and, read-only, production; done
items removed).
Longer-form engineering notes live in `documentation/ToDo.md`; this file is the
short list of things someone has to *decide*.

---

## High priority

- **Ads that take turns and match the buyer: what is left after the release (added 2026-12-18, live 2026-12-18).**
  (`documentation/ad-rotation-personalised-plan-2026-12-18.md`.)
  - Mitra confirms or changes the default: an ad goes to the back after 4 views by one buyer in a day.
  - Turn `ad_place_cap` on when Cosora-Admin › Ads › Places shows a place "filling up" (4 × its size in one group).
  - Counsel to review personalised ads on by default and its wording (securityflags.md, 2026-12-18), and whether existing
    buyers are told in the app (the policy promises it for a significant change).

- **169 of the 282 live listings are in sub-categories no buyer interest covers (found 2026-12-18).** 49 sub-categories have
  no row in `pref_category_map`, so a buyer's picks never bring those listings into For You. Ads work round it for clothing
  (`admin.ad_group_extras`). Decide which interest each belongs to, or add interests; then it is one migration.

- **Delete records after 2 years, as the Privacy Policy says since 2026-12-21 (nothing is due before December 2028).**
  - Message logs: a line in `admin.engagement_retention_run()` for `admin.notification_outbox` rows older than 2 years
    (oldest row: 2026-12-16). Needs Mitra's yes: it deletes user data by itself every day.
  - Accounts closed for 2 years (sellers closed by support): no clean-up exists. Invoices, credit notes, payment orders and the
    ledger are never part of it (GST: 72 months after the annual return is due; Companies Act: 8 financial years).
  - Counsel or the CA confirms the wording of section 13 with the rest of the policy.
- **Country of origin is optional on listings since 2026-12-20 (Mitra: only the photo and the name are compulsory).** It was
  required on every product. India's e-commerce and packaged-goods rules may ask a marketplace to show it: ask counsel whether
  it must be collected before a listing goes live. Until then buyers see it only where the seller filled it in.
- **Seller registration: two answers from Mitra (added 2026-12-09).**
  - A Google Maps Platform API key with the Geocoding API (restricted to cosora.in), for street-level addresses on "Use
    current location". Today it uses OpenStreetMap, then BigDataCloud (`src/lib/sellerLocation.ts`): Mitra, "i'll give
    you the key later". Wire it in as the first lookup, keep OpenStreetMap as the fallback, and add Google to the
    Privacy Policy and the CSP.
  - Whether the business photos step (step 6) can be skipped like the categories and the product: Mitra, "i'll also give
    later". Today at least one entrance photo is required, by the form and by `submit_vendor_registration()`
    (`missing_premises_photo`).

- **Edit the seller's Settings › Notifications page to Mitra's needs, once email sending works (added 2026-12-20,
  Mitra).** Email sending is live since 2026-12-21 (Resend, `no-reply@team.cosora.in`), so this is unblocked: ask Mitra what the page should say and show, and at the
  same time take down the "aren't live yet" note and "Saved for when Cosora starts sending email"
  (`NOTIFICATION_DELIVERY_LIVE` in `src/lib/notificationDelivery.ts`, `src/pages/VendorSettings.tsx`).

- **Bunny: pay for the account (free period ended 2026-12-06, balance still 0 on 2026-12-20).** Bunny's Stream API
  refuses Cosora's key (401) and the picture zone `cosora-img` is off (403). Sellers' video uploads failed because of it
  (Mitra, 2026-12-20); while Bunny refuses the account they now go to Supabase Storage, and pictures load from there too.
  That uses Supabase's free allowance (5 GB of downloads a month, 1 GB stored, shared by the whole app), so it is a
  stopgap. Mitra: fill in Bunny's billing profile and add credit, then run `node scripts/bunny-e2e-check.mjs` and open a
  product page to see pictures come from `cosora-img.b-cdn.net`. Uploads go back to Bunny by themselves.

- **Five buyer fixes, after the release on 2026-12-03 IST (`documentation/buyer-five-fixes-plan-2026-12-02.md`).**
  The signed-out live checks passed. Still to do:
  - Mitra, on a real phone, signed in: Save and Share on a product page, pinching, Chat on a listing, the bell, and
    writing a review (open to any buyer since 2026-12-03).
  - Buyers can now chat with the sample sellers and nobody answers, until the samples are removed (below).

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

- **Real Razorpay payments.** Razorpay runs on **test keys** (the key id, secret and webhook secret are all set;
  checked 2026-12-01), so no purchase takes real money, while plan checkout and autopay are open to every seller
  (securityflags.md, 2026-10-11). Decide on payment go-live: the SAC codes first (below), then the live keys, both
  webhooks again in Live Mode, and one real payment and refund (steps under "Razorpay: prove it works on Mumbai").

- **The SAC codes for plans and ads (added 2026-12-06).** GST on ads and their documents are built
  (`documentation/ad-gst-invoices-plan-2026-12-06.md`), and the billing details are filled with prefix CSR. Documents
  show no SAC until Mitra gives both codes, from the CA (Mitra, 2026-12-06: "i'll add the SAC codes later"): enter them in Cosora-Admin › Billing details ("SAC code
  (plans)" and "SAC code (advertising)").

- **Plan comparison: the fuller wording waits for delivery (added 2026-12-03).** The plans page and five FAQs say what
  works today (`20261203160000`): leads on the website, in-app alerts from Silver, the shared account team, no email,
  WhatsApp or SMS. When Resend, WhatsApp and named account managers exist, put P13's fuller wording in with a new
  migration (`20261009170000` can't be applied as written: it says Free allows 2 listings) and rerun
  `scripts/subscriptions/p13_truth_pass.sql`.
  Mitra, 2026-12-06: keep the wording as it is; the providers will come later.

- **The demo certificate order `CERT-2609-003` has no address (noticed 2026-12-03)**, so it can't be dispatched
  (certificates now need one before they are sold). Give it one or close it.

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
  - Around 2026-12-14, with Mitra's yes: pause Sydney, and remove its host from the CSP and the blog's image config.

- **Home and search phone LCP: speed up the feed data (added 2026-11-29).** Still the slowest part after the phone
  speed release: in the live test of 2026-12-02, New Arrivals' main content came at 3.3 s and search's at 4.5 s, with
  their data ready at 4.8 s and 5.7 s (`documentation/phone-speed-plan-2026-12-01.md` §5.10). Signed-out visitors' first
  reads now start with the page's HTML, so what's left is the data itself and the app's own start-up. Check real
  visitors' numbers in System Health first.

---

## Low priority / blocked

- **Ads, longer run: pay per click, ranked by bid (added 2026-12-18, Mitra: "make a note of implementing D in the longer
  run").** Option D of `documentation/ad-serving-research-2026-12-18.md`: sellers bid per click and set a daily budget,
  and each page view goes to the best mix of bid and relevance, as on Amazon and Instagram. Not now: it needs far more
  buyers and ads than Cosora has. Rotation, personalised ads and the cap come first
  (`documentation/ad-rotation-personalised-plan-2026-12-18.md`).
  - Look at it again when the cap has kept ad places full in several categories for a month or more, and campaigns get
    enough clicks to compare (as a starting point: about 1,000 signed-in buyers a month).
  - Mitra decides then: whether to drop the rule "never price or bid: Cosora ads are flat-rate" (`documentation/claude.md`),
    whether flat-rate ads stay on sale beside it, and the lowest bid.
  - Ask the accountant first: GST when a seller pays in advance and it is spent click by click.
  - What it takes: `documentation/technicalimplementation.md` → "Ad auction".

- **Decide how the knowledge graph stays current** (added 2026-11-05). `graphify-out/` in the `cosora testing` folder
  goes stale with every merge: nothing reruns `graphify update .`, because that folder isn't a git repo and so can't
  carry a commit hook. Choose between running it by hand after each release (code is free; changed docs cost tokens),
  a commit hook in each of the three repos that runs it at the workspace root, or a scheduled run. Also decide whether
  the 295 screenshots go in: each needs its own subagent, roughly 300 runs, so they were left out.

- **WhatsApp Business Cloud API.** Requires a Meta Business account and a BSP
  relationship, neither of which exists. Current state: click-to-chat
  (`wa.me`) only, through the `MessagingProvider` seam in `src/lib/messaging.ts`
  — a real per-vendor link, honestly labelled, not an API integration. Mitra is
  building a separate messaging service; implement `MessagingProvider` against
  it and return it from `messaging()`, and no call site needs to change.

