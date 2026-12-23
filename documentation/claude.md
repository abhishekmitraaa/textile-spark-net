# Cosora — Project Memory (read this first, every session)

Last updated: 2026-12-22

## What Cosora Is

Cosora is a **three-sided B2B sourcing marketplace for India's fashion and textile
industry**, connecting **Buyers** (brands, retailers, designers, wholesalers, sourcing
managers and buying houses), **Vendors** (manufacturers, mills, fabric suppliers, service
providers such as printers and logistics firms, and freelancers like pattern makers and
CLO 3D artists), and an **Admin** layer (Cosora's own ops team). It replaces a fragmented
offline sourcing process — WhatsApp threads, brokers, trade fairs and personal contacts —
with a single trust-and-discovery platform where deals are initiated, negotiated and
tracked: vendors list products and run ads, buyers post RFQs and receive comparable quotes
from multiple suppliers, and admin verifies, moderates and monetises the whole thing. Think
of it as the infrastructure layer between a fabric mill in Surat and a fashion brand in
Delhi. It runs as one unified web app in which the same person can toggle between the
Vendor and Buyer experience.

## Business Rules — Predefined

Rules decided before or outside of Claude Code sessions.

### Legal & compliance
- **Chat monitoring disclosure** — "We'll be monitoring the messages" (or similar) is
  **legally required** in all chat flows. Never remove or hide it.
- **Product moderation** — all product listings go through admin moderation before going
  live (24–48 hours).
- **Aadhaar** — only a **masked** copy (first 8 digits hidden), with the owner's consent, in
  private storage; never the number. Live 2026-10-02; counsel still to confirm (ToDo.md).

### Locale
- **Currency & timezone** — default to **INR** and **IST** for all Indian users.

### Product / UX rules
- **Role toggle placement** — the "Switch to Buyer/Seller" toggle appears **only** on the
  Vendor Dashboard Home and the Buyer Homepage. Nowhere else.
  > The seller header and sidebar still carry it on every seller page: Mitra chose to leave the switch as it is
  > (2026-11-15, Seller Home audit SH-023). Don't move it without asking.
- **Authentication is OTP-only** — phone number + one-time password, no passwords. Google
  OAuth is a secondary option. A vendor-first user lands on the vendor dashboard after
  login; a buyer-first user lands on the buyer homepage. Vendor → Buyer is a direct toggle
  for a vendor who completed onboarding (Mitra, 2026-09-25, MPF-22);
  **Buyer → Vendor requires completing full vendor onboarding first.**
  > **What ships today (2026-10-02):** mobile number + OTP, through a **dummy OTP** that
  > accepts any six digits (edge function `otp-dev-verify`, live since 2026-09-27, logged in
  > `securityflags.md`), because no SMS provider is configured yet. No real-user launch while
  > it is on (Help & Support D-14). The routing and toggle rules above hold. Replacing the
  > dummy means configuring an SMS provider, not rebuilding the form. Sign-in is not changed
  > by other work.
  > One exception, by Mitra's word (2026-11-20, review L-63 / L-64, "Fix both"): the code screen gives an account that
  > hadn't finished signing up the role picked on Register, and sign-up reads the profile less (`awaitProfile`,
  > `refreshProfile(parts)`). The same OTP flow; nothing else in sign-in changed.
- **"Video Closeups", never "Reels"** — product videos in the buyer feed are called Video
  Closeups. Deliberate brand/product naming decision.
- **Every Video Closeups control leads somewhere real** (Mitra, 2026-10-16). Save lands in My Saves; the card
  opens the tagged live listing, else the seller's store; the rating is the listing's real reviews
  (`product_review_stats()`) and absent without any, never `product_videos.rating` / `reviews`. Signed out, Like
  and Save ask to sign in; a refused write is undone on screen with a message. A new reel surface keeps these.
- **Audio-first matters** — many Indian manufacturers are more comfortable speaking than
  typing. Audio messages in chat and voice-to-text in the RFQ form are critical for the
  real user base, not nice-to-haves.
- **Five plans: Free, Basic, Silver, Gold and Cosora VIP** (VIP open to every vendor at its list
  price since 2026-10-08, Mitra; it was invite-only). They determine product listing caps, ad
  reach by state, the seal tier, featured places, how leads reach the seller, the CRM, an
  account manager, overseas requirements and bulk import: `subscription_plans.limits`, read
  through `vendor_entitlements()` (subscriptions P0-P12). The plans page's copy
  (`subscription_plans.display`) must say what the limits give; `scripts/subscriptions/p13_truth_pass.sql`
  checks it. **The Free plan allows 10 listings** (Mitra, 2026-11-16, "allow 10 lisitng for free plan", confirmed the same day
  knowing Basic also allows 10: "We'll give 10 free listing"; the other
  plans unchanged; `20261116100200`, which also resumed Free sellers' paused listings up to 10). **Silver allows 20 listings**
  (Mitra, 2026-12-18, "it should 20 listings"; it was 19; `20261218140000`). **Basic allows 15 listings** (Mitra, 2026-12-23, "raise the basic to 15"; it was 10, as Free; `20261223100000`). **Leads are the same on every plan** (Mitra, 2026-10-02): the same ranked feed and
  no cap on how many a vendor quotes on (RFQ/leads R2), except requirements from overseas buyers,
  which only Gold and VIP see, VIP 24 hours first (Mitra, 2026-10-08; subscriptions P7).
- **Seller registration documents** (Seller Registration FAQ, Andy 2026-10-02; skippable at registration since 2026-12-08,
  rule "The documents step can be skipped"): PAN card;
  GST certificate when registered for GST (registering without GST is allowed); a business
  registration (Udyam/MSME, incorporation certificate, shop licence, partnership deed or
  other); the owner's masked Aadhaar; a product catalogue, or a first product instead (both optional since 2026-12-09).
  **Outside India** (Mitra, 2026-11-13): the business's registration certificate and its number, its tax ID when it
  has one, the owner's passport or national ID, and a catalogue or a first product; Cosora approves the registration
  before the seller can publish. Rules: "Seller registration" below.
- **Plan changes** (Subscription FAQ): an upgrade starts now and the unused part of what's
  paid comes off; a downgrade (or yearly → monthly) is paid now and starts at the next period;
  one period paid ahead at most. One rule, in `admin.subscription_quote`. A renewal is held to it too since 2026-12-18
  (`20261218150000`, subscription review R-1: each Renew used to add a period): a renewal or downgrade while the period
  end is more than one period away is refused as `already_scheduled`.
- **7-day money-back guarantee** (Subscription FAQ): a first-time subscriber can ask for a
  full refund within 7 days of their first payment; finance refunds it through Razorpay and
  the plan ends. Once per seller. The Terms' wording is counsel's (ToDo.md).

### Brand colours
| Usage | Hex |
|---|---|
| Vendor primary CTA, links, blue states | `#256fef` |
| Buyer primary CTA, alerts, Switch-to-Buyer banner | `#EF4D62` |
| Success, verified, accepted states | `#14ae5c` |
| Borders, inactive, placeholder | `#d0d4dc` |
| Body text, headings | `#363636` |

### Engineering conventions treated as product rules
- **Image imports must use ES module syntax** — `import img from "@/assets/image.png"`,
  never a file-path string.
- **Layout wrappers are role-specific** — every **vendor** page wraps in `DashboardLayout`;
  every **buyer** page uses `BuyerShell`. Putting `DashboardLayout` on a buyer route
  double-stacks the top bar.
- **No credential in source, ever — not even a test one** (Master Prompt 8, 2026-09-11). A
  super_admin password sat in `AuthContext.tsx`, 16 scripts/specs and the production bundle
  of a public repo for two months. Test logins are read through
  `scripts/lib/test-credentials.mjs` from the gitignored `.env` (or CI secrets); the names
  are in `.env.example`. Scripts use `credential()`; specs use `optionalCredential()` plus
  `test.skip`. The dev account switcher gets demo passwords only through
  `vite.config.ts`'s `__DEMO_PASSWORDS__`, which is `null` in every build. A new fixture
  seed takes its password from `current_setting(...)`, never a literal. After any change
  near auth, build and `grep -rlF` each value over `dist/`: the answer must be 0.
- **Typecheck the buyer app with `npx tsc --noEmit --skipLibCheck -p tsconfig.app.json`.**
  At the repo root, a bare `npx tsc --noEmit` checks nothing and exits 0 whatever the code.
  Phase 26 injected a type error: the root command reported 0, and `-p tsconfig.app.json`
  reported 1. Cosora-Admin's plain `tsc` does check its code.
- **Show a caught error with `errorMessage(e)` (`src/lib/errorMessage.ts`), never with
  `e instanceof Error ? e.message : String(e)`** (Master Prompt 12, 2026-09-23). Supabase
  throws plain objects, not `Error`s, so that pattern rendered "[object Object]" in 41
  toasts: a vendor refused by the lead cap or by a closed request was never told why.
  Found by `tests/mp12-sourcing-loop.spec.ts` F4.
- **A reputation number has one writer, and no fallback** (Master Prompt 8, 2026-09-11;
  every role since Master Prompt 9, 2026-09-22). `vendor_profiles.rating_avg` /
  `reviews_count` are written only by `sync_vendor_rating()` on `reviews`. For EVERY role —
  signed-in users, admins, service_role, postgres, migrations —
  `enforce_vendor_profile_admin_fields()` computes them from `reviews` on INSERT and refuses
  an UPDATE with `42501` unless `cosora.review_aggregate_sync` is `'on'`, which only
  `sync_vendor_rating()` sets. A seed or load test that wants a vendor with reviews writes
  real `reviews` rows; one that claims a count gets 0. Signed-in-only guards are not
  enough: a 2026-09-16 load-test batch walked straight through the old one. A surface with no real reviews shows none: "–" and "No reviews yet", never
  4.5, never a seeded aggregate, never a demo breakdown. Product-level `rating_avg` /
  `reviews_count` are the listing's own reviews (`sync_product_rating()`; the seeded ones were replaced 2026-12-07,
  Mitra), and a card shows no rating without reviews. `sold_count` is still seed: never show or rank it.
- **A "my N" count filters on the owner column. It never leans on RLS alone** (2026-09-23).
  The SELECT policies on `calls`, `quotes` and `conversations` also admit the vendor side
  and admins, so a bare `count: "exact"` over-reports for anyone who is also a vendor or an
  admin. Measured on the admin account: calls 10 against 8 of its own, quotes 3 against 1,
  chats 4 against 3. `useCallCount()` filters `buyer_id`. `useProfileStats()` (Quotes and
  Chats on `/profile`) filters quotes on `rfqs.buyer_id` through an `rfqs!inner` embed, and
  chats on `user_a`/`user_b` (fixed 2026-09-24, MPF-1; it used to count unfiltered).
  Read the policy before trusting RLS to mean "mine".
  - More measured in Phase 3 (data export), signed in as demo-buyer:
    - `rfqs_select` shows every active open RFQ to any signed-in user: 3 against 2 of its own.
    - `reviews`, `product_reviews` and `profiles` are `SELECT true`: 9 against 2, 11 against 3,
      and 20 against 1.
  - Any "my data" read, count or export filters on the owner column: `buyer_id` or `id`, or
    the parent's (quotes by `rfq_id` in my RFQs, messages by `conversation_id` in my
    conversations).
- **A form save sends only the fields the user changed** (2026-09-24, MPF-9).
  - Diff against what loaded (`profileChanges()` in `lib/queries/profile.ts`).
  - An emptied field is a change, saved as NULL.
  - A default is a placeholder, never a value that gets saved.
  - Code that runs on every sign-in writes only what it exists to write, never an object
    built from blanks: `applyPendingSignupProfile()` once saved a whole blank profile on
    every sign-in.
  - A signup value that waits in auth metadata is applied once. It is written only where
    nothing is saved, then cleared from the metadata. Left there, it overwrote a later
    edit (MPF-20).

## Business Rules — Discovered/Decided During Development

Rules that emerged while building. Append here the moment one is settled — never leave one
undocumented. Deep technical rationale for each lives in
`documentation/technicalimplementation.md`.

- **"Trending" on /search is measured from Cosora's own searches, and says which window it covers** (2026-10-18;
  migration `20261018120000_search_trends.sql`; built, not live).
  - One computation, `admin.search_trends_refresh()`: nightly at 00:10 India time (`search-trends-refresh`, migration
    `20261018120100`) and after every hide or unhide. It lists yesterday's terms; with fewer than 5 it widens to the
    7 days, then the 30, and the page's heading names the window ("Trending yesterday / this week / this month").
  - **A typed term is published only once 3 different visitors searched it** (the Live Activity floor; a privacy
    rule, so changing it is a policy decision). Staff don't count; after NFKC, more than 4 digits of any script, a dot, an "@", "http" or "www" never appear.
    These filters only keep the obvious out (free text is always written round a filter): staff take-down is the control.
    Categories are Cosora's names and need no floor. Staff hide a term with a reason (`admin_search_trend_hide`).
  - **Only signed-in searches make a typed term trend** (Mitra, 2026-11-18, "Signed-in only"; migration
    `20261118100000`). A guest is a session id a script can invent, so 3 guests could publish any words. The 3 must be
    different signed-in accounts, never Cosora staff or a registered seller; guests' searches still work, they just
    don't count. Typed terms have been on for everyone since 2026-11-17 (Mitra). Accounts are cheap while the dummy
    sign-in code is on, so staff take-down (`admin_search_trend_hide`) stays the backstop. Categories count everyone.
  - The public gets words only (`trending_searches()`), never counts. They ride in `site-config/site.json` when the
    `search_trending` switch is on for everyone; listed accounts read the function. A list not for yesterday isn't
    shown (`isShowable`). Google Trends or another source can feed the same tables later.

- **Chat files, blocks and contact cards are real** (Mitra, 2026-10-18, "Build everything"; migration `20261018160000_chat_real_actions.sql`).
  - Photos, PDFs and voice notes live in the private `chat-attachments` bucket at `{conversation}/{sender}/{uuid}.{ext}`; only the two people in the chat and support / super admins read them. A message of kind image / file / audio must point at its file in that chat's folder (`guard_message_insert()`); type and size come from Storage. A new kind of chat file widens the bucket's allowlist, `chat_attachment_path_ok()` and the guard together.
  - A block either way stops every way of reaching the other person until the blocker lifts it (Mitra, 2026-10-18: "A block should not let the person contact in any ways possible"; `20261018160200`): messages, files, contact cards, phone / WhatsApp / e-mail reveals, call logs, direct requests, quotes (the buyer may still reject one), review replies, lead matching and alerts, and the seller's view of the buyer's requirements. Reviews are not blocked. A NEW way for one account to reach another must check `chat_blocked_between()` (in a SECURITY DEFINER function) or, in a policy, the caller's blocks read once: `not coalesce(<other id> = any (((select public.my_block_peers()))::uuid[]), false)` (2026-11-16, `20261116100000`; `blocked_with_me()` in a policy is a call per row, and `rfqs_select` paid it on every requirement). Blocks are kept (`unblocked_at`), never deleted. "Delete chat" is for the person deleting only: messages stay on Cosora (chats are monitored and a review needs the record).
  - A contact card never carries the number: the chat's flag patterns lock a conversation on any message holding a mobile number. `chat_contact_number()` reveals the sender's sign-in number to the other participant, never while the chat is reviewed or blocked. Contact cards are written only by `share_chat_contact()`.
  - The monitoring notice (`CHAT_MONITORING_NOTICE`) is on every chat surface: the thread, My Quotes' chat modal, Support.
  - Cosora-Admin reads the whole chat (support, super admins): every message, files inline, contact numbers through `admin_chat_contact_number()` (Admin Log), blocks and each person's delete-for-me (`admin_conversation_state()`). "Delete chat" hides messages from that person only, never from staff.
- **A requirement's numbers are the first number typed** (2026-10-18). `src/lib/requirementNumbers.ts` reads quantity and budget: decimals kept, separators dropped, never every digit run together. The price-range field stores `budgetMin` / `budgetMax`: read them by name.
- **A crash never leaves a white screen** (2026-10-18). Pages render inside `RouteErrorBoundary` (`src/components/AppErrorBoundary.tsx`); a page file gone after a deploy reloads once (`src/lib/newDeploy.ts`).
- **A chat thread is read a page at a time** (2026-10-19, Mitra). `useChatThread()` loads the newest `CHAT_PAGE_SIZE` (40) messages and `loadOlder()` the page before, by (created_at, id); never read a whole history in the buyer app. (Cosora-Admin's review page reads the whole chat on purpose.)
- **Onboarding is finished at the last step, and only the server says so** (2026-10-19; buyer sign-up audit, 2026-11-14). `chooseRole()` saves the role only; a buyer is onboarded by `accept_buyer_terms(version)` (`src/lib/buyerTerms.ts`), a seller by `submit_vendor_registration()`. A browser can't write `onboarded`, `terms_version` or `terms_accepted_at` (`trg_profiles_signup_owned`, migrations `20261114100000` and `100600`).
  - **The Terms a buyer accepts are recorded with their version.** `terms_acceptances` keeps every acceptance; `BUYER_TERMS_VERSION` must equal `buyer_terms_version()`, and the function refuses any other (`stale_terms`). The sign-up card and `/terms` render one text (`src/data/terms.ts`, `<TermsClauses>`): a change to it is a new version in both places.
  - **The sign-up steps** (`SignupStep`) need a session and decide once on arrival: finished (onboarded with a Terms record) goes Home, onboarded without one may open Terms only. Each step saves to the account (Sub-role `buyer_profiles.buyer_role`, `src/data/buyerRoles.ts`; Account Information only what changed, `accountInfoChanges()`), and a reload shows every answer again. On-screen Back is `useStepBack(fallback)`, never a push of the previous step.
  - **Finishing sign-up is a gate behind `buyer_signup_required`** (`BuyerSignupGate` in `BuyerShell`, on for everyone since 2026-11-17): not onboarded → role selection; onboarded with no Terms record → Terms, once. Sellers (seller side, or registered, exempt or pending) and Help, fraud reports and feedback are never caught.
  - **Sign-in leaves no trail in the back button** (`src/lib/authHistory.ts`): the first sign-in page's history entry is marked when the code is sent; a returning sign-in and Terms go back to it and replace it (`finishAuthFlow`). A new account's next step replaces the code screen; a Register buyer goes on to Sub-role.
  - **A profile read that fails is "unknown", never "no profile"** (`readProfileRow`, `profileError`): sign-in pages show Retry instead of routing. supabase-js already retries a GET on 503/520 (1, 2, 4 s); don't stack retries on those.
- **An open requirement has a deadline the database owns** (2026-10-19). `rfqs.expires_at` is set by `trg_rfqs_deadline` (7 days) and moved only by `extend_rfq_deadline()`. Anything that lists leads for sellers, or lets a seller quote, leaves out requirements past it.
- **Accepting a quote checks its terms** (2026-10-19). `setQuoteStatusDb(id, "accepted", seen)` updates only if the terms are still `seen`; pass the quote's `terms`.
- **Prices keep their paise** (2026-10-19). Show a stored price with `priceText()` (`src/lib/currency.ts`), never `Math.round`.
  It groups the Indian way since 2026-12-22 ("₹1,20,000"): read a shown price back with `priceNumber()`, never `parseInt`.
- **A budget range is `budgetRangeText(min, max)`** (2026-12-12): "Up to ₹X", "From ₹X" or "₹X–₹Y", through `priceText()`;
  null with neither, so the caller shows nothing. A missing bound never prints as ₹0.
- **A seller registration left part-way continues where it was left, and there is no dashboard before it is sent**
  (Mitra, 2026-12-13; `documentation/registration-resume-plan-2026-12-13.md`, migration `20261213100000`).
  - The typed answers are kept on the account (`public.seller_registration_drafts`, the owner's row only, saved a second
    after each change, and at once when the form is left or the phone switches app). Files never are: documents and photos upload at Submit, so a return opens no later than the
    business photos step (6) with every typed answer in place. The database deletes a draft when the seller becomes
    registered, when the account is deleted, and after 180 days untouched (`seller-registration-drafts-prune`).
  - Until the registration is sent (`my_seller_registration()` status `none`, while `seller_registration_required` is on
    for the account) Seller Home shows the registration (`RegistrationProgressCard`) and every other seller page sends the
    seller there (`DashboardLayout`); Settings and the shared pages stay open. A new field on the registration form goes
    in `draftAnswers` and its restore in `Onboarding.tsx`. A draft is restored, and saving starts, only after it was read
    on this visit: a failed read or this tab's old copy must never write blanks over it.
  - Signed in, "Join as a seller" and "Become a seller" on cosora.in open Seller Home; signed out they open `/seller`.
- **A seller page shows Cosora's own pictures, in the seller blue** (2026-12-13, seller feature test): no stock photos (the
  ad types carried Unsplash office photos; they are `AdTypeArt`, a wireframe of where the ad shows) and never another
  company's screens (the ad slideshow showed a Korean marketplace's app; removed, `/advertisement-slideshow` redirects to
  `/advertisements`). The ad builder shows each in-app ad type as a screenshot of Cosora's own buyer app with the
  paid spot outlined (`AdPlacementShot.tsx`, Mitra 2026-12-17; retake with `scripts/ad-placements/shoot.cjs` when a page
  changes); the types run outside the app keep the drawing. Tiles and menu icons are `brand-vendor` on `brand-vendor/10`, not one hue each. A listing with no photo shows `src/assets/placeholders/portrait-placeholder.svg`
  (`fetchMyProducts`), never a stock photo, and one with no price says "Price not set", never ₹0.
- **Each side loads behind its own loader** (2026-12-16, user: "add loading animation for the buyer side, it should
  include the logo plus a quote beneath it"). Buyer pages: `<BuyerLoader>` (`src/components/buyer/BuyerLoader.tsx`), the
  Cosora logo, a stitch row and one of `BUYER_LOADER_QUOTES` beneath: Cosora's own lines, never attributed to a person or
  a customer (a new line goes in that list and in `external-strings.json` → `computed` with hi and gu). It is
  `RouteFallback`'s answer for every non-seller page and a buyer page's full-area loading state, never a bare spinner;
  skeletons stay where a page has them, and sign-in screens keep theirs. Seller pages as below.
- **Seller pages load behind the seller loader** (2026-12-14, user's brief: "different for the vendor
  and the buyer … just make it for the vendor"). `<SellerLoader>` (`src/components/vendor/SellerLoader.tsx`): the woven
  mark, the Cosora For Sellers logo, "Taking care of your business" and what is opening (`sellerRouteContext()`). It is the
  route fallback on seller pages (`RouteFallback` in `App.tsx`) and the page-level loading state of seller pages; a new
  seller page's loading state uses it (`variant="page"`, or `"inline"` in a card), never a bare spinner. Button spinners
  stay spinners. Seller surfaces use the `seller-*` classes in `src/index.css` (canvas, card, hero, icon chip, stat,
  shimmer); anything in a component shared with buyers (`MobileBottomNav`, `DashboardHeader`) stays behind
  `role === "seller"`.
- **Every listing the form takes is kept, and each answer means one thing** (Mitra, 2026-12-16, "fix all the high and
  medium ones"; `documentation/upload-route-qa-2026-12-16.md`, plan `upload-qa-fixes-plan-2026-12-16.md`, migration
  `20261216100000`).
  - **Service and freelancer listings are listings**: `products` rows with the same review, photos, plan limit, embedding
    and lead matching. Upload told them "submitted, pending review" and wrote nothing until 2026-12-16. `/services` and
    `/freelancers` show them (`LiveServiceListings`) above the labelled sample profiles.
  - **One writer of a listing's columns**: `listingColumns()` (`src/lib/listingColumns.ts`), for Upload and
    registration's first product. Gender is in the filter's words (Men, Women, Kids, Unisex): asked, or given by the
    sub-category's name (`impliedGender()`, the same list in the migration); a seller's own "Boys" stays in
    `attributes.gender` for the page. A "product type" a Details question asks fills that answer (`subTypeAnswer()`).
  - **One key, one meaning**: `gsm` is fabric weight only (paper is `paperGsm`); `colors` is colour only (Printing
    Machines' stations are `colorStations`); certifications are `productCertifications` everywhere. A category-level
    question with a base question's key replaces it (`getFieldsForCategory`), which is how a category gets its own
    Certifications. (A required one was also checked in Details until 2026-12-20; nothing but the name is now, below.)
  - **Units belong to the category** (`unitOptionsFor()`); a new unit goes in `moqWithUnit()` and `public.moq_text()`
    together.
  - **`search_text` (the embedding's input) is labelled text**, `product_search_text()`: "Category: Packaging ›
    Polybags. Sizes: S, M. Gender: Women. Made in: India. MOQ: 500 piece. Bag type: Tote", never the SKU. A new
    listing column a buyer searches by goes in it and in the embedding trigger's column list. **A generated column is
    computed with the writer's rights**: every function it calls must be executable by `authenticated` (calling
    `moq_text()`, which sellers can't run, refused every listing save during the fix).
  - **A fact is asked once** (Low fixes, Mitra 2026-12-16, "start working on the lows now"; migration `20261216120000`):
    a typed colour answer is the colour range (`colorRange`), never the listing's colour, and garments pick colours from
    the palette; customisation is the Details question, the Pricing switch only on an edit; where a range feeds the
    filters, its typed twin is optional; a garment fallback question applies only where it fits (footwear has its own
    closure). "Dispatch location" is where the seller ships from, Country of Origin where it was made. The name's
    example follows the category (`nameExampleFor()`).
- **Seller-side fixes of 2026-12-17** (Mitra's phone screenshots; migration `20261217100000`).
  - **An edit with nothing changed writes nothing.** Upload compares what Save would write (`listingFields()`, the MOQ,
    the photos and new files) with the same taken once the listing loaded; unchanged, a live, in-review or paused
    listing keeps its place ("No changes to save"). Publishing a draft or resubmitting a rejected one still goes to review.
  - **Buyer view** (`/products/:id/preview`): the buyer's own product page (`ProductDetail preview`) inside the seller
    shell (`BuyerViewShell`), with what buyers can't yet see said in its banner. It counts no view, logs nothing, shows no
    ad, and its buyer buttons only say it's a preview; a control that only changes the screen carries `data-preview-ok`.
    Only the listing's own seller gets it (asked by id, `useOwnsListing`): signed out it says "You're signed out", on
    another seller's listing "This isn't one of your listings", and neither shows the page.
  - **A listing's location suggests places as it's typed** (`PlaceInput`, `src/lib/placeSuggestions.ts`: Komoot's Photon,
    South Asia first; in the CSP and the Privacy Policy). A pick sets Country of Origin when the form asks it. A spec
    that fills `#location` presses Escape after, or the list covers the next field.
  - **Seller registration: the business photos can be skipped**, by the form and by `submit_vendor_registration()`
    (none to 12); **the agreement is signed by hand** (the pad), never a signature made from the typed name, and Submit
    waits for it.
  - Seller pages' bottom padding follows the phone bar's measured height (`--bottom-nav-h`), so a page's last buttons
    clear it at any text size. "Browse RFQs" on Quotes opens Leads.
  - The Buyer view shows no "You might also like" strip and doesn't read it (Mitra, 2026-12-17): other sellers'
    listings are no part of a seller's own page. Brand Picks (the seller's own other listings) stays.
- **Social links and the Business Profile are one thing** (Mitra, 2026-12-18, "those two options should be connected").
  The Business Profile's Social Media row lists what `/add-social-links` saved, as buyers see it
  (`socialLinksForDisplay()`), with Edit; it only ever said "Add your social links" before. A link in the Website box
  there fills the profile's Website when it has none, never replacing one; `socialLinksForDisplay(social, website)`
  leaves out a Website link equal to the profile's website, so the store lists it once.
- **The Business Profile's picture is set for a laptop too** (Mitra, 2026-12-18). From `lg` the hero is taller
  (`lg:h-72`), its name, place, counts and buttons larger, and the photo strip has a "Business photos" heading; the
  phone layout is unchanged. **Its name, place and counts are centred at every width** (Mitra, 2026-12-20: "it should be
  centered"), and so is the faint wordmark (`centered`); the buyer's store page keeps them on the left. The drawn default banner (`StoreHeroBackground`, the store page's too) shows the whole name
  as a faint wordmark from `sm` up, not a single letter cut at the top.
- **Refunds reach people in "4–7 business days"** (Mitra, 2026-12-20). The Refund Policy, `RefundGuaranteeCard` and the
  notices in `ad_order_refund_record()` / `admin_refund_guarantee_close()` say the same; change them together.
- **Seller-side fixes of 2026-12-20** (Mitra's phone screenshots; migration `20261220100000`).
  - A language picked on My Store or Settings reloads the page by itself (`chooseLangAndReload()`), after the account save.
  - "Rate Us" opens Cosora's Google listing (`COSORA_GOOGLE_REVIEW`, `src/lib/supportContact.ts`), not the seller's reviews.
  - Share App is drawn into `<body>` above the phone's bar (`z-[60]`), with Cosora's logo. `navigator.share` gets the link in
    `url` only: in `text` as well, WhatsApp sent it twice.
  - Cosora Studio has no "Coming soon" badge; its text still says no studio can be booked yet.
  - **The link preview's picture is named on www.cosora.in** (`og:image`), never the bare domain, which redirects.
- **A product needs a photo and a name; everything else can wait** (Mitra, 2026-12-20: "sirf product picture important hai
  aur naam", for seller registration and Upload; migration `20261220150000`).
  - `missingRequired()` is the whole rule: the name to leave Details, and a product's photo to publish (a draft, a service or
    a freelancer may go without). `required` on a question (`sellerCategories.ts`, `attribute_definitions`) stops nobody and
    shows no star. Upload still asks the main category first (one tap); the sub-category is optional, and without one the
    listing is filed under the main category. Registration asks neither.
  - What can wait sits in `<OptionalSection>`, closed until tapped; a question with several answers is one dropdown line
    (`MultiChoice` in `DynamicFormFields`), never a wall of chips. A new question goes inside one of these sections.
  - **Edit asks everything Upload does**, filled by `formValuesFromListing()`, and asks the category of a listing that has
    none or only the main one. An unchanged save must write the same row: a new listing column goes in both
    `listingColumns()` and `formValuesFromListing()`; `node scripts/listing-edit-roundtrip-check.mjs` checks every sub-category.
  - **A listing without a price reads "Price on request"** to buyers (`PRICE_ON_REQUEST`), never "₹0" or "—"; it sorts last by
    price (`byPrice()`) and matches no price range. Sellers read "Price not set".
  - **A unit added to `unitOptionsFor()` goes in `submit_vendor_registration()` too.** Its list was left behind on 2026-12-16,
    and every registration with a first product was refused until `20261220150000`; `scripts/onboarding/registration-tweaks.sql`
    now tries each unit.
- **A registration step that can be skipped says so at its top** (Mitra, 2026-12-20: "make it more evident and not small at the
  bottom"): `SkipStepCard` with "Skip this step", and the full-width "Skip … for now" under Next. Every step of both forms opens
  scrolled to the top.
- **A long pick list keeps its Continue on screen** (Mitra, 2026-12-20): `<PinnedBar>` (`src/components/PinnedBar.tsx`) on
  Upload's category steps, as on Post Your Requirement; `sidebar` on a seller page.
- **Every page says what it is, and every public page leads on** (buyer check, Mitra 2026-12-22: "make sure every page is
  properly backlinked for seo"; `documentation/buyer-side-check-2026-12-22.md`).
  - **A page's title, description, address and "may be listed" are its row in `src/lib/seo.ts`.** The build writes them into
    the page's HTML and `<PageMeta>` keeps them true while moving about. A new page adds a row; without one it is `noindex`.
    A page named by its data (a product, a store, a guide) adds the rest with `usePageMeta()`. The text is English.
  - Structured data (`src/lib/structuredData.ts`) says only what the page shows: a rating only with real reviews, a price only
    when set, nothing for a sample seller. Samples stay `noindex`, and out of `api/sitemap.ts`, as `/services` and
    `/freelancers` do from the sitemap.
  - **Somewhere to go is a `<Link>`, never a button that navigates**: it opens in a new tab and a search engine follows it.
  - A public buyer page ends with `<BuyerFooter>` (`PUBLIC_PAGE` in it lists them); an account's own pages don't. A page that
    draws only its own "← Title" bar is wrapped `<BuyerFrame ownHeader>` or `<OwnHeaderPage>`, so a laptop gets the Cosora bar.
    A page has one `<main>` and one `<h1>`.
  - `node scripts/buyer-pages-check.mjs` (CI) compares the table with the routes and the sitemap.
- **An overlay closes with Back and with Escape** (2026-12-22): `useBackCloses(open, close)` answers both. A new sheet, picker
  or enlarged photo calls it. Radix's own dialogs answer Escape themselves, but **not the phone's Back** (2026-12-23: it left the
  page, with what was typed, from every sheet of the Business Profile): open one with `useOverlayState()`, or call
  `useBackCloses()` beside it. `EditSheet`, `ConfirmDialog` and `PhoneSheet` (`backCloses`) do it themselves; don't add a second.
  - Leaving from inside an overlay: a link or `navigate()` takes its history entry (`replace: isOverOverlay()`), and a confirm
    that moves to another page or step does it in `afterOverlay()`. A plain push leaves an entry that eats one press of Back.
- **A toast shows at the top on a phone** (2026-12-22): at the bottom it covered the menu, the chat box and a sheet's buttons.
- **Buyer pages after the 2026-12-22 check** (Mitra chose these from its suggestions).
  - **One Chat and one Call for a quote, at the top**, above its terms ("place the cta higher in the listing"): the quote card,
    its details sheet and a direct request. Accept, Shortlist and Reject stay at the bottom. Don't add a second pair.
  - **A requirement is named by its product, then its category**: `requirementTitle()` writes it, `requirementHeading()` reads
    old titles ("Category — Product") the same way. A new list of requirements, buyer or seller side, uses it.
  - **Saving is a bookmark everywhere; a heart is a like** (videos).
  - A chat's way to the quotes page shows only when there is a quote between the two people (`useChatHasQuotes()`).
  - The to-top button shows while scrolling up, never while resting or going down.
- **Seller pages after the 2026-12-23 check** (vendor check; `documentation/vendor-side-check-2026-12-23.md`).
  - **Every seller page has a row in `src/lib/seo.ts`** (its own tab title, `index: false`) and a `Disallow` in
    `public/robots.txt`. `node scripts/buyer-pages-check.mjs` fails a seller route (`routeSide()` = "seller") without both.
  - **The seller menu scrolls as one**, switch, menu and Support together. Never give the menu its own scroll between them:
    on a 900 px laptop it hid Analytics, Subscription and My Payments with nothing to say the list went on.
    Below 1024 px (Tailwind's lg, where DashboardLayout makes room for it) it opens over the page from the menu button and closes
    with Back and Escape; never drawn always-open below lg.
  - **A home-made sheet or menu closes with Back and Escape** (`useOverlayCloses()`), and a bottom sheet sits above the phone's
    bottom bar (`z-50`): `z-[60]` for its shade, `z-[61]` for the sheet.
  - **A badge bought alone is not advertising**: a Trusted Seal or Verified Certificate order is named as itself in My Payments,
    its bill and its toast (`isBadgeOrder()`), and isn't counted under Advertising.
  - **An ad goal only suggests** once an ad type is chosen: the seller adds what it suggests with the toast's Add. Nothing paid
    joins the bill by itself.
  - **A phone number is shown grouped** with `displayPhone()` (`src/lib/contactPhone.ts`): "+91 98241 00231".
  - **A disabled Next in registration says why**, in red under it (`docsProblem`, `productProblem`).
- **Seller suggestions Mitra chose on 2026-12-23** (migrations `20261223100000`, hardened by `20261223110000`).
  - **A live listing whose only change is its price stays live** ("the change in pricing doesnt have to go under the
    review"): price, the price it is marked down from, a unit the form offers (`public.listing_unit_known()`, the list of
    `unitOptionsFor()`) and the currency "₹" (`admin.listing_edit_rereview()`). Anything else, a made-up unit included,
    goes to review. A new unit goes in `listing_unit_known()` with `moqWithUnit()` and `moq_text()`.
  - **Out of stock is the seller's pause** (`products.paused_by_seller`, `product_set_out_of_stock()`): hidden from buyers,
    counted against no limit, back with "Show again" and no review; the plan never resumes it and "Choose which stay live"
    never offers it. Edited while out of stock beyond its price, it comes back through review (`products_pause_guard`).
  - **A quote's photo or PDF stays as the buyer saw it** (private `quote-files`, `src/lib/quoteFiles.ts`): uploaded
    before the quote is saved, which may name only a file that is there (`quote_file_must_exist`); once named, nobody
    deletes, moves or overwrites it, the storage service included (`quote_file_pinned` on `storage.objects`, both under
    one lock per path). A new file is a revision (`updated_at`, the buyer's `quote_revised` notice), and accepting a
    quote matches `updated_at` as well as the terms (`setQuoteStatusDb`), so a quote revised after the buyer looked can't
    be accepted unseen. A seller's change to an accepted quote, or taking it back to pending, tells the buyer ("A seller
    changed a quote you accepted"), and a quote a seller saves gets the database's id and time
    (`quotes_server_identity`), so a deleted quote saved again is never the one the buyer looked at.
- **Plain words on the seller side, option A** (Mitra, 2026-12-23: "do option A for the plain words";
  `documentation/plain-words-plan-2026-12-23.md`). **Leads** (`/leads`) is buyers' requirements to quote on, direct
  requests first; **My quotes** (`/quotes`) is only the quotes sent and the buyers' answers, never the requirements again.
  The menu reads Leads, My quotes, Chats, Plans & billing. A seller page says "Requirement no." and
  "Delivery time", never RFQ or Lead time. **"MOQ" stays "MOQ"**, on both sides (Mitra, 2026-12-23: "Just change MOQ back"; it was
  "Minimum order" for part of that day). It asks a phone to add or choose a file, never to drag one; and is written in
  sentence case. A new seller page or label follows the same words; "Leads" stays "Leads" (sellers in the trade say it).
- **The seller's signed-in pages after the second check of 2026-12-23** (`documentation/vendor-signed-in-check-2026-12-23.md`;
  `tests/local/vendor-signed-in-2026-12-23.spec.ts`).
  - **The chat's monitoring notice is pinned under the header**, never a line at the top of the messages, where a chat opened at
    its newest message hides it.
  - **Settings › Notifications says "emailed" only for a switch a sender reads** (`email_switch` in `admin.notification_templates`:
    `emailNewRfq`, `emailPlanExpiry`), and only while `my_contact_channels().email_live`; the rest carry "Not live yet"
    (`SAVED_ONLY` in `VendorSettings.tsx`). A new sender takes its key out of that set.
  - **The registration counts 8 steps** (`stepCount()` in `Onboarding.tsx`), the ones on Seller Home's list; the opening screen isn't one.
  - **A badge has no views, clicks or daily price** (`isBadgeCampaign()`): a new place that lists campaigns checks it.
  - **"Open Leads" is what can still be quoted on**, on Seller Home and Leads only; a count over a period is "Buyer requirements".
  - A listing's edit page is `/upload?id=<id>`. A link that carries a setting in its address must use the name its page reads.
  - Dragging is never the only way: a finger gets buttons too.
  - A seller page without `DashboardLayout` (registration, `/seller`, a bill) calls `useVendorTheme()`, or its pop-ups and the ring round a
    field are the buyer's coral. What both sides open, such as the Call box, is `brand-side`.
  - "Catalogue" is the seller's PDF. The things listed are "products", never "your catalog".
- **A registered seller's business name changes only when Cosora approves it** (Mitra, 2026-12-23: "it should go to a re review
  and till the brand name change is accepted, it goes with the old name on the platform"; migration `20261223160000`).
  - The seller asks on the Business Profile (`BusinessNameCard`, `request_brand_name_change()`); `vendor_profiles.brand_name` is
    untouched until staff approve, so every reader keeps the old name. `admin.brand_name_guard()` refuses a browser's own write
    for anyone `admin.is_real_seller()`, a registration waiting for approval included. Nothing in the app saves `brandName`.
  - Cosora-Admin › Registrations › Business names (super admin, vendor ops, support) decides one request by its id; asking for
    another name gives it a new id. The verified badge stays. `tests/local/brand-name-review.spec.ts`.
- **A listing's pictures, videos and catalogues are Cosora's own files** (2026-12-23; `20261223140000`, `20261223170000`,
  `listing_media_urls_check`): own Storage, or for a video Bunny, on a host in `admin.allowed_media_hosts` and with a Bunny id
  issued to that seller (`admin.bunny_upload_slots`). A new Bunny library needs its host added there, or every video upload is
  refused. Bringing the CSV import back means deciding where its photo links go.
- **Every list of listings filters the same way** (Mitra, 2026-12-23: "filters relevant to just shirts should come up";
  `documentation/filters-plan-2026-12-23.md`). `buildResultFacets()` (`src/lib/searchFacets.ts`) decides the filters from the
  listings themselves; `<FilterSheet>` (phone: the filter names on the left, the choices on the right), `<FilterSidebar>`
  (laptop), `<AppliedFilters>` (the picks above the results) and `<TypeChips>` draw them (`src/components/filters/`). A page
  that holds its list (a store, the Business Profile, Recently viewed, a saved collection) uses `useListingFilters()`; a new
  list of listings does too, never its own Gender select.
  - A search that names a kind ("shirts", "denim fabric") is narrowed to it as a pick the buyer can take off (`namedKinds()`).
  - The buyer-side clothing categories (Shirt, Jeans, Dress …) are asked their garment's questions (`src/lib/categoryForms.ts`):
    a new category buyers browse that no listing form names gets its line there.
  - `node scripts/search-facets-check.mjs` (CI) and `tests/local/filters-2026-12-23.spec.ts`.
- **A sent chat message shows from the row the database returns**, not from the live echo (2026-12-22): with live updates down, a
  sent photo was missing until a reload.
- **The first script has no room left** (222 KB, `scripts/perf/budget.json`; 2026-12-22 is 221.7). What a first screen doesn't
  need is loaded when it's needed: a page's optional part with `lazyExtra()`, a page or a rare screen with `lazyPage()`.
- **"Documents missing" is one count** (2026-12-13): `seller_home_summary().review.documents_missing`, which Seller Home,
  KYC and My Business all show; a tile never says Verified while a required document is missing.
- **The seller side's Blogs page is the Journal** (2026-12-12): `/seller/blogs` lists published `blog_posts`
  (`useJournalPosts()`, `src/lib/queries/journal.ts`) and opens each at `/blogs/<slug>`. No article is written into the app;
  it held five invented ones dated before Cosora existed.
- **Vendor analytics limits are Mitra's decision** (2026-10-20, "keep the per seller 10000 count and also add that per min only one view will be counted"). `log_engagement_event()`: one counted view per visitor per listing or store per minute; per caller 300 events per 10 minutes; signed-out events per seller per 10 minutes at most 10,000 with a Cloudflare address and 2,000 without, drops recorded in System Health. Don't change these without asking.
- **Phone numbers take their country's length** (2026-10-19). Use `cleanPhoneDigits(raw, country)` / `isCompletePhone()` from `src/lib/auth/phone.ts`; a new country needs its `digits`. Since 2026-11-14 it also drops a country code written before a full number ("+91 99113 11001") and leading zeros, so the phone fields carry no `maxLength` (it cut a pasted number before it was cleaned). Argentina (+54) takes 10 digits however it is written (Mitra, 2026-12-07, "fix"): the mobile 9 in front, the country code, the trunk 0 and a pasted local 15 are dropped, so "+54 9 11 1234 5678" and "11 1234 5678" are one number, +541112345678. `node scripts/phone-check.mjs` (offline, in CI). Seller registration shows every country's calling code beside its
  phone fields, as India's +91 (Mitra, 2026-12-08): `src/data/dialCodes.ts`, one entry per `countries.ts` code; the seller
  types the national number and a pasted code is dropped. The Business Profile's Contact Details sheet does the same for
  Phone and WhatsApp (India too); an untouched field keeps its saved value exactly. Every country has a code (uninhabited territories their
  administrator's: Antarctica +672); a code missing from the list falls back to asking for the whole number.
- **Category pictures are Cosora's to change, slot by slot** (Mitra, 2026-10-14; migration `20261014090000_category_images.sql`).
  - Super admins and managers set them in Cosora-Admin › Category pictures, through `admin_category_image_set()` only. A slot is a fixed id from `src/lib/categoryImageSlots.ts` (New Arrivals' tiles, the Categories page's banners and tiles); a slot with no picture shows the app's own.
  - A new tile or sub-category is a new slot: add its row in a migration and run `node scripts/category-image-slots-check.mjs`, or the admin can't set it. Renaming a sub-category changes its slot.
  - Visitors read the pictures from `site-config/site.json`, never the table per page view. Changing who may set them means `admin.require_category_image_admin()`, the four `site_content_category_*` storage policies and `SECTION_READ` / `SECTION_WRITE["category-images"]` in Cosora-Admin together.
  - **Every tile has its own default picture that shows what the tile says** (Mitra, 2026-10-16). Sub-category tiles: `src/assets/categories/tiles/<top>/<slug>.jpg`, found by slot in `src/lib/categoryTileImages.ts`; never a shared pool cycled by position (that is how "Saree" showed a blazer). A new or renamed sub-category adds its file in the same change: the slot check fails without it. Defaults are JPEG, sized to where they show (tiles 480 × 480, banners 1440 × 630); no hotlinked photos. Sources in `src/assets/categories/sources.json`.
- **Reports reach Cosora-Admin, never email** (Mitra, 2026-10-16; migration `20261016100000_reports_in_app_admin_jpeg.sql`). Fraud reports and app feedback are stored for every signed-in account whatever the support rollout, and land on Cosora-Admin's Fraud reports and Feedback boards; a signed-out visitor is asked to sign in, never handed a `mailto:` form. A new way to report something stores it through an RPC that Cosora-Admin reads. Chat and callbacks still follow the rollout. While the test sign-in code is on, staff are told when a requester's number was never verified (`admin_support_get().requester.phone_unverified`, migration `20261016120000`); a new staff view of a requester shows it too.
- **Cosora-Admin's pictures are JPEG only** (Mitra, 2026-10-16). Every picture input uses `JPEG_ACCEPT` and `assertJpeg()` from Cosora-Admin's `src/lib/jpeg.ts` (type and first bytes); a picture Cosora-Admin re-encodes is encoded as JPEG. The `site-content` bucket accepts `image/jpeg` only and its insert/update policies want .jpg/.jpeg; `admin_support_prepare_upload()` refuses other picture types. A new admin picture input or bucket follows the same rule. Buyers' and sellers' uploads aren't covered by it.
- **A list the browser filters is never "every row"** (2026-10-14). PostgREST returns at most 1,000 rows, silently: "Looking for New Brands?" loaded every seller and lost the ones past 1,000, followed sellers included. Ask the database for what the page shows (`new_brand_suggestions()`, the followed sellers by id in groups of 100), never the whole table to filter in the browser.
- **The buyer feeds are pages from `feed_products()`** (2026-10-14; migration `20261014120000_feed_products.sql`). New Arrivals, For You, Trends, Sale, Following and Search read `useFeed()` / `useFeedSlice()` (`src/lib/queries/feed.ts`); the database filters and orders, the browser only shows pages. A new feed or filter is a parameter of `feed_products`, never a filter over downloaded rows. Paid tiers first is the order of `newest` and `trending` (the browse feeds' boost); search keeps its own ranking in `match_products`. `feed_products` is SECURITY DEFINER and must keep `status = 'live'` and public columns only: its self-check refuses a listing that isn't live. Search Results with nothing typed reads candidates 96 at a time (`useBrowseCatalogue()`) and filters what has loaded; with a query it filters `search_products`' 200.
  **`/services` and `/freelancers` filter the real listings too** (Mitra, 2026-12-22; migration `20261222100000`): their
  search, category, place and order go to `feed_products` (`p_place`, `p_sort => 'name'`) and stay in the address. A listing's
  place is the first part of its own location, else its seller's city: written out in `feed_products()` and in
  `listing_places()`, which fills the Location list; change both together. Tests: `scripts/feeds/place.sql`.
- **No invented urgency** (Mitra, 2026-10-14). A countdown, "limited time" or "ends soon" appears only when a real end time is stored; Sale's two timers counted to a time set on each page load and were removed.
- **`/register` keeps its own layout** (Mitra, 2026-11-14: "Keep Register as it is"). Its two-step form and, on a laptop, the dark split panel stay, although Login and the sign-up steps are a single centred column; its colours are theme tokens like the rest. Don't restyle it to match, or fold it into Login, without asking.
- **Taps on a phone don't select text** (Mitra, 2026-10-14; `src/index.css`). Touch screens only. Fields stay selectable; text people may want to copy (messages) carries `data-selectable`. A new surface that shows such text adds it.
- **A product card opens the product from its text too** (Mitra, 2026-10-14). A new card puts `<CardLinkOverlay>` in its text block (`relative`), and gives anything in that block with its own job `relative z-10`. The picture's link stays the card's one accessible link.
- **A sheet with a text field on a phone stays above the keyboard** (2026-10-14). The keyboard covers the page without resizing it: pin the sheet with `useVisibleViewport()` (or the composer's `useKeyboardInset()`), and give the field 16 px text so iOS doesn't zoom.
- **Sharing goes through `<ShareSheet>`** (Mitra, 2026-10-14): the service's own share addresses and the device's menu. Nothing is sent by Cosora and nothing is logged. It shares a public page's address, never a query string the person arrived with. A video close-up's address is `/video-closeups?v=<id>`, which opens the reel on it; from inside a full-screen layer pass `aboveFullscreen`.
- **A catalogue's tap downloads the PDF** (Mitra, 2026-10-14): `catalogueDownload()`. A seller without a live catalogue shows no catalogue section (the demo catalogues are gone).
- **New Arrivals' top carousel shows real live listings, picked by Cosora** (Mitra, 2026-10-14; migration `20261014150000_hero_slides.sql`).
  - Super admins and managers pick up to 12 live listings, in order, each with an optional start and end, in Cosora-Admin › New Arrivals carousel (`admin_hero_slides_save()`, which replaces the whole list). With nothing picked, or none of the picks live, the carousel shows the live listings most in demand recently, then the best-rated, then the newest (`feed_products('trending')`); with no live listings it isn't shown. It never shows invented products.
  - Visitors read the picks (ids only) from `site-config/site.json` and the listings through `feed_products(p_ids)`, so a pick that stops being live drops out by itself. Changing who may pick means `admin.require_hero_slides_admin()` and `SECTION_READ` / `SECTION_WRITE["hero-slides"]` in Cosora-Admin together.
- **A requirement's pictures are photos, uploaded before it's written** (Mitra, 2026-10-14). The full form and Quick Quote take up to 5 photos (`RFQ_MAX_IMAGES`), shrunk in the browser (`shrinkImage()`) and uploaded with `uploadRfqImages()` to `product-images/<buyer>/rfq/<batch>/`; `rfqs.images` holds them all and `rfqs.image` the first (the cover every list shows). Before 2026-10-14 neither form uploaded anything, and Quick Quote saved nothing at all while saying it had. Videos and PDFs are not offered: they have no storage path yet.
  - A picture URL the buyer's browser wrote is shown only when it is this project's Storage (`src/lib/storageUrl.ts`, applied where rows are mapped); a requirement without one shows `<RfqThumb>`'s placeholder, and a request about a listing shows the listing's picture.
  - **A request sent to one seller keeps its reference images private** (2026-11-18, the 2026-10-13 review's item 3; migration `20261118130000`). They go to the private `rfq-attachments` bucket under the buyer's folder, `rfqs.customization_images` holds object paths, and the buyer, the seller it went to and staff open them through signed links (`<RfqReferenceImages>`, `rfqAttachmentUrls()`); `trg_rfq_attachment_paths` lets a browser list only its own buyer's paths. Requirement photos (`rfqs.images`) stay public: every seller is meant to see them.
- **A chat badge counts real unread messages** (Mitra, 2026-10-14; migration `20261014170000_chat_unread.sql`). Unread = messages from the other person after the person's line in `conversation_reads`; only `mark_conversation_read()` moves it, when the chat is open and on screen. Read counts through `useChatUnread()` (`src/lib/queries/chatUnread.ts`) only, so the bottom bar and the chat list can't disagree; a new surface showing a count uses it. A new chat screen that shows messages must mark them read (see `useChatThread`).
- **Cosora's Instagram is https://www.instagram.com/cosora.in/** (Mitra, 2026-10-14). One constant, `SUPPORT_INSTAGRAM` in `src/lib/supportContact.ts`; every link to it (Help, the seller landing page's footer) reads that. The blog repo has its own copy in `cosora-blogs/src/lib/site.ts`.
- **A page's own bar pinned above the phone's bottom bar uses the measured heights** (2026-10-14). `MobileBottomNav` publishes `--bottom-nav-h` and a pinned bar publishes `--pinned-bar-h` (`usePublishedHeight()`); the To-top button sits above both. A fixed bar inside an animated step is rendered into `<body>` (a transformed parent moves a fixed child). Post Your Requirement's category step is the first user.
- **Unknown interests are never "no interests"** (buyer sign-up audit, 2026-11-14). The sourcing locations are kept on the account
  too (`buyer_profiles.preferred_locations`, migration `20261114100150`; an answer saved only in a browser before is carried up once). `preferencesStore` has a sync state (`usePreferencesSync()`: local, loading, ready, error). Signed in, no write goes out until the saved interests are read; a failed read is an error with Retry (`retryPreferences()`), never For You's first-run screen (its Skip saved an empty list over the picks). `setCategories()` resolves once saved and rejects when refused: a screen that saves interests awaits it and stays on a refusal.
- **Buyer and profile fields are checked by the database too** (2026-11-14; `20261114100100`): names (trimmed, ≤ 120), an Indian pincode, an email that isn't a sign-in placeholder, GSTIN and PAN (the vendor rules), for a browser's new or changed value. Staff see whether an email is the account's confirmed one (`admin_email_verified()`).
- **"Is this account a seller?" for deletion and Support is `admin.is_real_seller()`** (2026-11-14; `20261114100200`): registered, exempt, or holding seller content or records. A bare `vendor_profiles` row (Register's Seller tick) isn't one, and goes with the identity when the account is deleted. Not `seller_registered()`: it answers true for everyone while its switch is off.
- **A buyer interest id means what `pref_category_map` says, and its words live in one file** (Interest Preference
  v2, 2026-10-11; migration `20261010232412_interest_preferences_v2.sql`).
  - The ids, labels and photos are `src/lib/buyerCategories.ts`; `CategoryPickerGrid` is the one picker
    (registration, profile Edit, For You). A new interest needs its map rows in a migration, or it narrows nothing.
  - Renaming or retiring an id means a translation in `LEGACY_INTEREST_IDS` (the app, for signed-out picks in a
    browser) and in `interest_ids_translate()` (the database, run on every write by `trg_buyer_profiles_interest_ids`),
    plus the same translation of saved rows in its migration. Keep the old id's map rows for a month after the
    release: a tab still running the old app filters with them, and saved rows never show old ids to tell you.
  - "Others" is kept only with words: `trg_buyer_profiles_interest_other` drops a bare 'others' and the words when
    'others' goes.
  - Match products on `categories.id` against every category the buyer's interests cover, never on one preference
    per product: interests overlap.
  - "Others" words (`buyer_profiles.preferred_interest_other`) exist only while "others" is picked (a trigger
    enforces it) and are never translated.
- **A sponsored card on search results is matched by meaning, through `search_ads()`** (2026-10-13; migration `20261013110000_search_ads_semantic.sql`).
  - An ad has no embedding of its own: it promotes a product, and the product's embedding is compared with the search's cached query embedding. Don't add an embedding column or a queue for ads.
  - Semantic matches (within 0.60, tighter than organic search's 0.80) come first, nearest first; then what `active_ads()` serves for the category context. Never price or bid: Cosora ads are flat-rate.
  - `is_ad_eligible()` still decides status, dates, standing and location. A new way to choose ads calls it, and never widens state, country or city targeting.
  - With no cached query embedding `search_ads()` must equal `active_ads()`, row for row. The migration's self-check and `scripts/todo-batch/search_ads.sql` hold that; re-run both after changing either function.
  - **The cutoff, the reason and the distance stay in the database.** `admin.search_ads_ranked()` holds the rule and is closed to browser roles; `public.search_ads()` takes no cutoff and returns `active_ads()`'s columns only. A caller who can set a relevance threshold can step round targeting and measure embeddings with it: a public ranking function never takes one.
- **The once-per-query policy rule is checked by `npm run rls:check` and in CI** (2026-10-13). After applying a migration with a policy, also run `scripts/rls-policy-check.sql` against the database: it sees policies the file scan can't (made by `execute`, or in the SQL editor). An exception goes in the script's `ALLOW` list with its reason.
- **A review is reported through `report_review()`, and decided only by Cosora** (2026-10-13; migration `20261013100200_review_reports.sql`).
  - Any signed-in, active account may report a store, product or service review (Mitra), never its own; one open report per account per review; 10 in 24 hours, counted under a lock per reporter. Reasons are one list, `admin.review_report_reasons`: add a reason there, never as a UI constant.
  - Super admins and support decide in Cosora-Admin › Reported reviews (`admin_review_report_decide()`): dismiss, or remove with a reason. The report keeps a copy of the review as it stood.
  - **Nobody is told who reported, or that a report was made.** The author's notice is Cosora's own words; the reporter gets no decision back. Same rule as the chat moderation notices.
  - A new place that shows reviews uses `<ReportReviewButton>`; a new review table needs a branch in `admin.review_lookup()` and in the decide function.
- **What an admin looks at is recorded, apart from the Admin Log** (2026-10-13; migration `20261013100100_admin_activity_views.sql`; Mitra, 2026-10-11).
  - `admin.activity_views` holds pages opened and records opened in Cosora-Admin, written only by `admin_activity_record()` (the actor comes from the session) and read only by super admins and managers.
  - `admin.audit_log` is still append-only for everyone, with no exception: views are a separate table so that page visits can be deleted after 180 days (`admin.activity_views_prune()`, the daily job `admin-activity-prune`). Record views are kept.
  - A new detail page in Cosora-Admin calls `useRecordView()`; anything that changes what is recorded changes `ACTIVITY_NOTICE` in the same release.
- **A seller's GSTIN and PAN are checked by the database, not only by the form** (2026-10-13; migration `20261013100000_vendor_tax_ids_guard.sql`). `trg_vendor_profiles_tax_ids` stores both upper-cased with spaces removed and, for a browser's write, refuses a new or changed value that fails `gstin_is_valid()` or `pan_is_valid()`, or a GSTIN that doesn't contain the PAN. A value saved before the guard stays until its owner changes it. `/onboarding` and `/subscription` run the same checks first (`src/lib/taxIds.ts`). Buyers' own GSTIN and PAN (`buyer_profiles`) are not checked.
- **The delivery team fulfils certificates and nothing else** (2026-10-13; migrations `20261013100300` and `20261013100400`). Three places name who fulfils and change together: `certificate_fulfiller()`, the `certificate_orders_read` policy, and Cosora-Admin's `SECTION_READ` / `SECTION_WRITE` for certificates. It is a team role, so a manager can give it.
- **The tech team gets the system alerts and reads System Health** (Mitra, 2026-12-17: "make a seperate alerts option and
  all the alerts should come there and the tech team should have access to that"; migrations `20261217120000` and
  `20261217120100`). Role `tech_team`, a team role (a manager may give it). `admin.system_alert_recipients()` is the
  people ticked on Admins › System alerts (every super admin while nobody is) and every active tech team member. The
  seven System Health functions admit super admins, vendor ops and the tech team; change them with `SECTION_READ` in
  Cosora-Admin's `roles.ts` together. Cosora-Admin shows every alert on its Alerts page (`/alerts`, every role, each
  person's own), never above every page; the sidebar entry and the phone's top bar carry the count.
- **A new feature ships behind a feature switch** (subscriptions P0, 2026-10-08; migration `20261009171435_subscriptions_p0_foundations.sql`).
  - `public.feature_flags`: on for everyone (`enabled`) or only for `allow_profile_ids`. The migration that ships
    the code reading a switch creates it, switched off. Super admins change it on Cosora-Admin's Feature switches
    page, with a reason that reaches the Admin Log; managers read.
  - The app reads `my_feature_flags()` (`useFeatureFlag()`), and the database and the edge functions read the same
    switch (`feature_on()`, `feature_on_for()`), so hiding a button is the courtesy and never the control.
- **The plan a vendor is on now has one rule, and a read model** (subscriptions P0).
  - `admin.vendor_effective_plan(vendor, at)`: an active subscription whose period hasn't ended; a paid downgrade
    takes over at `scheduled_from` at read time, without waiting for the daily sweep; anything else is Free.
  - `vendor_entitlements(vendor)` (the vendor, an admin or the service role) returns the plan, its limits and the
    derived features (seal tier, CRM, alerts, account manager, international…). A new tier feature reads it, and a
    page for a tier feature is shown only to vendors it entitles. `vendor_cap_plan()` and `get_vendor_plan()` use
    the same rule. A self-guarded definer function coalesces its guard (`get_vendor_plan` didn't, S-1).
- **Only an allowed, registered, active vendor starts a plan checkout** (subscriptions P0).
  `subscription_checkout_gate()` (service role) decides before anything is created: `not_vendor`, `suspended`,
  `deleted` or `payments_not_open` (the `subscription_checkout` switch). The payment functions confirm the caller
  with Supabase Auth (`_shared/auth.ts`), never by reading the token. A new payment path asks the same gate.
  Since 2026-11-18 every function that acts for a signed-in user does (`verifiedUserId`), not only the payment ones: a
  signed-out or banned account's token stops working at once. Reading `role` from a gateway-verified token for a
  service-role-only job is fine.
- **A GSTIN is checked with its checksum, the same way in the browser and the database** (subscriptions P0).
  `gstin_is_valid()` and `src/lib/taxIds.ts` (`scripts/tax-id-check.mjs` compares them); `india_states.gst_code`
  is the two-digit state code a GSTIN starts with. Cosora's own GSTIN, legal name, address and SAC code are
  `admin.billing_entity` (Cosora-Admin Billing details, super admin and finance admin). Onboarding still saves
  a GSTIN unchecked (ToDo); since 2026-11-13 `submit_vendor_registration()` checks it with the same rule.
- **A plan order is completed by one database transaction, and nothing else** (subscriptions P1, 2026-10-08;
  migration `20261009171650_subscriptions_p1_billing_core.sql`).
  - `public.subscription_fulfil(order, payment, source)` (service role) claims the order, confirms its code,
    activates the plan and issues the invoice together. verify-payment, the webhook and `billing-reconcile` call
    it through `_shared/fulfil.ts`; no function writes a plan or an invoice itself. A new way to pay calls it too.
  - **The backup payment check gives every seller a turn** (2026-12-23, security audit D4; `20261223180000`):
    `billing_reconcile_candidates()` takes each seller's first waiting order before anyone's second. A queue that works
    through a fixed number of rows a run, and that one account can fill, takes turns by account, never oldest first.
  - A refusal after money was taken opens a **billing incident** (Cosora-Admin Subscriptions; super and finance admins
    are told and resolve it with a note). A demo or ₹0 order that can't be activated keeps nothing and frees its code.
- **An issued invoice never changes** (P1). No browser role may update or delete one, admins included (a trigger);
  a refund is a credit note, issued automatically when the refund is processed. An invoice is shown and printed from
  what was frozen when it was issued (supplier, recipient, place of supply, tax split), never from today's profile.
- **Every plan order and invoice says what money it was** (P1): `payment_mode` live, test (Razorpay test keys),
  demo (no gateway) or free.
  - Test and demo documents are numbered in their own series and say they are not tax invoices.
  - A tax invoice needs a live (or ₹0) order and Cosora's billing details; a live payment before those are set gets
    a receipt and an `invoice_incomplete` incident.
  - Numbers run per document series and Indian financial year: `PFX/2627/000001`, at most 16 characters.
  - Once the first live payment is fulfilled (`admin.billing_settings.live_since`), only live invoices earn
    upgrade credit (S-7).
- **GST on a plan invoice: CGST + SGST when the place of supply is Cosora's own state, IGST otherwise** (P1). The
  place of supply is the vendor's GSTIN state, else its address state. The GST amount is what the order charged less
  its taxable value, so `_shared/gst.ts` stays the only GST formula.
- **Razorpay webhook events are recorded once, by Razorpay's event id** (P1, `admin.payment_events`). The
  subscription webhook answers 500 only when the database couldn't be reached, so Razorpay retries; an event with an
  outcome is never processed twice.
- **Invoice PDFs live in the private `invoices` bucket** (P1): `invoice-render` draws one once, at
  `<vendor>/<number>.v<version>.pdf`; the browser signs a 5-minute link with its own session.
- **Invoices are written in English only** (Mitra, 2026-10-08). The invoice document
  (`src/components/vendor/InvoiceSheet.tsx`) is marked `data-no-translate` and skipped by the i18n check; the PDF is
  English; the page around it (buttons, messages) is translated as usual.
- **Outbound messages go through the notification outbox** (subscriptions P2, 2026-10-08; migration
  `20261008130000_subscriptions_p2_notification_delivery.sql`).
  - A feature never calls Resend or Meta itself: it calls `notify_deliver(profile, template, payload, dedupe_key,
    channels)` (service role or a definer function), in the same transaction as its event, with a dedupe key per
    event. `notification-dispatch` sends; System Health shows the queue.
  - What a message says is a row in `admin.notification_templates` (key, channel, language, version). A WhatsApp
    message is a Meta-approved template; an SMS needs its DLT template id; a new message ships its template rows in
    its migration.
  - Nothing is queued for an account the `notification_delivery` switch doesn't allow.
  - An account's language for messages is `ui_language` in its auth metadata, else English.
- **WhatsApp and SMS need a recorded opt-in** (P2): `set_contact_consent()` writes `contact_consent` and keeps
  every change in `admin.contact_consent_log` (the Admin Log records only admins). Email needs none for account
  messages; a non-transactional email follows the vendor's email switch named by its template; invoices ignore them.
- **An email is verified by a code or by sign-in, and with `email_verification` on Cosora emails only verified
  addresses** (Mitra, 2026-12-21: a Verify button beside the field, the code box right below it, "option B": verifying
  never blocks anything; migration `20261221100000`, `documentation/email-verification-design-2026-12-21.md`). **On for
  everyone since 2026-12-21** (Mitra, "turn it on for everyone"; `20261221110000`).
  - One rule, `admin.email_verified_for(profile, email)`: a row in `public.verified_emails` (written only by
    `confirm_email_code()`), or the account's confirmed Google / email sign-in email. Compared trimmed and lower-case.
  - Codes: the database makes them (`issue_email_code()`, service role, hash only in `admin.email_codes`), the
    `email-verify` edge function emails them through Resend and never returns them. 6 digits, 10 minutes, 5 wrong tries,
    60 s apart, 5 a day per account and 3 a day per address (anti-flooding; an address can be blocked for a day, an
    accepted trade-off). Only a plain address is accepted (no display name, list, quotes or brackets).
  - `<EmailVerify email>` wraps a page's own email input (pass the input alone, not its label); with the switch off or
    email not live it renders the input alone. A new email field uses it. Seller Home's `EmailUnverifiedAlert` opens
    `/business-profile?focus=contact`.
  - Switch on for an account: `admin.contact_address` sends to a verified business email, else a verified profile email,
    else the confirmed sign-in email; `support_receipt_target` the same. The account-deletion code is unchanged.
  - Sign-in is untouched: nothing reads or writes `auth.users.email` but to read the confirmed sign-in email.
  - **The code email is `_shared/otpEmail.ts`** (Mitra, 2026-12-21, "a proper template … how other SaaS companies send
    their email OTP"): the subject and the preview line never hold the code; logo, a heading naming the action, the
    address, the code alone in a box as real text, its expiry, "didn't ask for this?" and "never share this code", then
    help, why they got it and the company line (English in every language). A plain-text part says the same. No tracking,
    no marketing. `node scripts/email-verify/otp-email-check.mjs` (CI) checks it.
  - Tests: `scripts/email-verify/email-verify.sql`, `race.mjs`, `edge-check.mjs`, `otp-email-check.mjs`,
    `tests/local/email-verify.spec.ts`.
- **Where Cosora reaches someone** (P2, `admin.contact_address`; with `email_verification` on, verified emails only, rule
  above): email is the vendor's owner email, else a confirmed
  sign-in email that isn't a phone sign-in placeholder; WhatsApp is the vendor's WhatsApp number, else its phone, else
  the confirmed sign-in phone; numbers are stored as country code and digits (10 digits means India).
- **A function reachable through PostgREST puts a WHERE on every UPDATE and DELETE** (found 2026-10-08). PostgREST
  sessions load safeupdate, which refuses them ("UPDATE requires a WHERE clause", 21000) even inside a definer
  function. psql doesn't load it, so a SQL harness passes regardless: call every new RPC once through PostgREST in its
  end-to-end check. A one-row settings table uses `where id`.
- **Autopay is a Razorpay subscription whose first period is ours** (subscriptions P3, 2026-10-08; migration
  `20261009174014_subscriptions_p3_autopay.sql`; optional and ticked by default, Mitra).
  - The first period is priced by the plan-change rule, a code and GST, and charged as the subscription's upfront
    amount; Razorpay charges the plan's list price with GST from the end of that period. A code applies to the first
    payment only. Every charge is fulfilled by `subscription_fulfil`, like any other payment.
  - **A vendor has one autopay** (`public.subscription_mandates`). A plan change or a new payment method is a new
    Razorpay subscription; the old one is cancelled once the new one is authenticated, and a failure to cancel is a
    billing incident. One-off checkout is refused while autopay is on (`autopay_active`).
  - **`vendor_subscriptions.auto_renew` means autopay is on**, kept by `admin.autopay_sync()`; nothing else writes it.
  - A plan's period never depends on Razorpay's status: turning autopay off, or Razorpay stopping it, leaves the plan
    running to the end of what was paid for.
  - Offered only to accounts the `subscription_autopay` switch allows.
- **A plan ends in three steps: reminders, grace days, lapse** (subscriptions P4, 2026-10-08; migrations
  `20261009174748` and `20261009175141`; Mitra: 7, 4, 2, 1 and 0 days, then 7 days' grace).
  - **The plan in force is `admin.vendor_effective_plan()`**, status `active`, `grace` or `free`. Anything that asks
    "what plan is this vendor on" asks it (or `vendor_cap_plan`, `get_vendor_plan`, `vendor_entitlements`); never read
    `vendor_subscriptions` and compare the period end yourself, or the grace days are missed.
  - **In the grace days the plan is the vendor's in full.** The same plan paid for then is a renewal from the old
    period end (`admin.subscription_quote`), never from the day of payment.
  - **`vendor_profiles.plan_expires_at` is "seal and search position until"**: the period end plus the grace days.
  - **One daily job:** `expire_subscriptions()`. Every notice it sends is logged once per period in
    `admin.subscription_reminder_log`, so it is safe to run more than once a day.
  - Off unless the `subscription_lifecycle` switch allows the account: then there are no grace days, no reminders,
    and nothing is paused.
- **A listing over the plan's limit is paused, never deleted or sent back to review** (subscriptions P4).
  - `products.status = 'paused'` with `paused_at` and `paused_from`. Buyers see only `live`, so nothing else changes.
  - **Only `admin.apply_product_cap()` and `vendor_set_live_products()` pause or resume.** A browser can't write the
    pause columns or set the status (`products_pause_guard`, `enforce_products_moderation`).
  - **Pausing happens only when a plan gets smaller**; a purchase only resumes. It runs from a trigger on
    `vendor_subscriptions` (`trg_vendor_subscriptions_cap`), so new code that changes a plan needs no call of its own.
  - Kept first: the vendor's picks (`vendor_keep_products`), then published before in-review, then the most viewed.
  - A listing saved while paused returns to review, not straight to live.
- **Vendors are told about a requirement by their plan's channels** (subscriptions P6, 2026-10-09; migration
  `20261009175832_subscriptions_p6_lead_alerts.sql`).
  - The channels are data: `subscription_plans.limits.lead_alert_channels` (`app`, `email`, `whatsapp`, `sms`,
    `digest`) and `lead_alert_priority`. Leads themselves are the same on every plan; only being told differs.
  - **`admin.lead_alert_fanout(rfq)` is the one place that matches and tells**, from the trigger on `rfqs` (posted,
    and again when the embedding arrives) and from the daily `lead_digest_run()`. `admin.lead_alerts` has one row
    per requirement and vendor; its `channels` are what actually went out.
  - **The trigger must never fail the buyer's write.** It catches everything and records the error in
    `admin.lead_alert_runs`; the daily run retries. Keep any new work in it inside that handler.
  - A vendor's own pacing is `public.lead_alert_settings`, written only through `set_lead_alert_settings()`.
  - Told only where the `lead_alerts` switch lists the vendor.
- **Nothing one user wrote leaves the app in a message to another.** (subscriptions P6, after three reviews.)
  - Email, WhatsApp and SMS carry Cosora's own words and data only: a category from Cosora's list, a number, the
    recipient's own name. They send the reader to the app to read the rest. A template or payload that carries a
    requirement's title fails the P6 migration's self-check.
  - **Don't rely on a filter for this.** Free text can always be written round one (a link with no "http",
    another script's digits, digits as emoji or words). `admin.alert_text()` only tidies in-app text (the bell,
    the alert history), where the reader can already see the original; it cuts its input to 400 characters first.
  - Anything that lets one user set off messages to others needs a limit on how often (`buyer_daily_cap`).
- **Overseas requirements are Gold's and VIP's** (subscriptions P7, 2026-10-09; migration
  `20261009180220_subscriptions_p7_overseas.sql`).
  - **One rule, four places.** Readable when it isn't overseas, or the vendor is VIP, or Gold once
    `overseas_vip_until` has passed, or the vendor already quoted. The `rfqs_select` policy and
    `match_vendor_rfqs` write it out inline (they test every row); `enforce_quote_rfq_open` and
    `admin.lead_alert_fanout` call `public.overseas_rfq_visible()` (and so does the CRM's
    `admin.crm_rfq_for`, P8). Change them together; the P7 harness reads through each.
  - **A new definer function that hands requirements to vendors must apply it too:** definer functions skip the policy.
  - `rfqs.overseas`, `buyer_country_code` and `overseas_vip_until` are stamped by `rfqs_overseas_stamp()`; a
    browser's write to them is undone (`admin.trusted_caller()`). The buyer's update policy covers every column, so
    the stamp also runs when `vendor_id` or `category_id` changes: anything posting decided must follow the
    buyer's later edits, or the edit is a way round it.
  - A buyer's country is `buyer_profiles.country_code` (references `public.countries`). `src/data/countries.ts`
    and the table come from one generated list: change both together. No country counts as India.
- **The CRM is written only through the `crm_*` functions** (subscriptions P8, 2026-10-09; migration
  `20261009193707_subscriptions_p8_crm.sql`).
  - A vendor reads their own `vendor_lead_pipeline`, `vendor_lead_notes` and `vendor_lead_followups` rows. There are
    no write policies or grants: each function checks `admin.crm_caller()` (the plan's `crm_level` where the `crm`
    switch lists the vendor), the owner, and the limits in `admin.crm_config` under `admin.crm_lock(vendor)`.
  - Which requirements a vendor may track is `admin.crm_rfq_for()`; stage moves go through `admin.crm_move()`, which
    writes the history. Automatic moves (`trg_quotes_crm`, `trg_conversations_crm`, `trg_rfqs_crm`) only go
    forward and catch every error: they must never fail the write that fires them.
  - Rows written together that must keep their order (a lead's history) default `created_at` to `clock_timestamp()`;
    `now()` is the same for the whole transaction.
- **Account managers serve the vendors named for them, and the shared team** (subscriptions P9, 2026-10-09; migration
  `20261009193949_subscriptions_p9_account_managers.sql`).
  - Who serves whom is `admin.am_serves(staff, vendor)`: super admins and managers everyone; an account manager their
    named vendors and every entitled vendor without a named manager. Every `admin_am_*` function starts with
    `admin.am_require_serves(vendor)` (or `admin.am_staff()`); only super admins and managers call `admin_am_assign`.
  - A vendor's level is `admin.vendor_am_level()` (plan `am_level`, where the `account_managers` switch lists them).
    Staff words are signed by `admin.am_staff_label()`: the named manager's first name, or "Cosora account team".
  - The account manager thread is not Help & Support. D-06 ("users see Cosora Support, never a person") still applies
    there; named managers are the deliberate exception, on Gold and VIP only.
  - `admin.is_team_role()` now includes `account_manager`; change it with `TEAM_ROLES` in Cosora-Admin's `roles.ts`,
    `admin-invite` and `admin-staff`.
- **Text built into a variable needs listing for the i18n check** (subscriptions complete test run, 2026-10-09).
  `scripts/i18n-coverage-check.mjs` reads text in display positions only; a label assigned to a variable first
  (``const action = cond ? `Upgrade to ${name}` : …``) or an exported constant is invisible to it and stays English. Put
  such text in `src/i18n/external-strings.json` → `computed` with its translations. `scripts/local-stack/surface-sweep.py`
  finds what slipped through: it reads every page in Hindi and lists English that is left.
- **A new page needs its rewrite in `vercel.json`** (found in the subscriptions P13 truth pass, 2026-10-09). After
  adding a route to `src/App.tsx`, run `npm run routes:sync`; `npm run build` refuses to run while they differ, and
  without the rewrite a direct load or refresh of the page 404s on Vercel. Run the full build, not only the
  typecheck, before calling a phase done. The build reads each route from `App.tsx` as
  `<Route path="…" element={…} />` on one line, and each page as `const X = lazyPage(() => import("./pages/X")…`
  (`scripts/lib/route-table.mjs`, 2026-12-01): keep that shape, or its HTML won't name its files.
- **The plans page says what the limits give** (subscriptions P13, 2026-10-09). `subscription_plans.display` is the
  copy; `subscription_plans.limits` (through `vendor_entitlements()`) is what a seller gets.
  `scripts/subscriptions/p13_truth_pass.sql` checks every row of every plan against the limits and fails on words
  that promise what isn't built ("dedicated", "100%", SMS). Change both together, and re-run it.
- **Plan prices change through `admin_plan_price_set`, never by editing `subscription_plans`** (subscriptions P12,
  2026-10-09; migration `20261009194403_subscriptions_p12_admin_tooling.sql`).
  - `subscription_plan_prices` keeps every price and the one change waiting per plan. `admin.apply_due_plan_prices()`
    copies a due change into `subscription_plans.monthly_price / yearly_price`: from the setter when it is "now", and
    from `expire_subscriptions()` every morning. Every reader keeps reading those two columns; don't price a
    checkout from the history table.
  - A price is frozen on each order (`list_rupees`) and each mandate; a new price never changes a payment in flight.
  - Anything that writes a vendor's subscription takes `subscription_activate`'s lock first
    (`hashtextextended('cosora.subscription:' || vendor, 0)`); `admin_subscription_grant` does. The cap trigger's lock
    comes after it.
  - A subscription is "complimentary" while `subscription_grants` has a row for it with the same plan and end. A
    later plan change or payment ends that by itself; the grant row is history.
- **Bulk import runs with the seller's own rights** (subscriptions P11, 2026-10-09; migration
  `20261009150000_subscriptions_p11_catalogue.sql`).
  - `import_products()` is SECURITY INVOKER on purpose: `enforce_product_cap` and `enforce_products_moderation` act only
    when `current_user = 'authenticated'`, so a definer import would skip the listing limit and review. The migration's
    self-check refuses a definer version; keep it that way.
  - Each row is its own sub-transaction: a bad row is reported and the rest go in. A new check raises inside the row
    block with a short message; add the message to `src/i18n/external-strings.json` (`catalogue_import_server`) and
    translate it.
  - The template's English headings are the keys (`TEMPLATE_COLUMNS` in `src/lib/queries/catalogueImport.ts`). A new
    column needs the template, the function's insert and the help text together. Categories resolve by name through
    `category_for_import` (case-insensitive; a sub-category wins; "Parent > Child" to be exact).
  - Row numbers shown to the seller are the spreadsheet's (headings are row 1), not positions in what was sent.
- **Featured places and the spotlight are chosen by the database** (subscriptions P10, 2026-10-09; migration
  `20261009194104_subscriptions_p10_visibility.sql`).
  - `featured_listings(category, session)` and `spotlight_listings` decide; the app only moves those products to the
    top, tags them and logs what was seen (`log_featured_impressions`, which checks the product really has that place).
  - The `featured_listings` switch lists VIEWERS, not vendors: the buyer must be on it to see any of it. Its client
    check is `featured_listings_on()`, callable by visitors too.
  - Plan placement is `subscription_plans.limits.featured` (none/top10/top5/spotlight); seal tiers come from the cached
    `vendor_profiles.plan_id` + `plan_expires_at` (`sealTierFromParts` in `plan.ts`).
  - Anything on every page view must be set-based: no function call per seller or per row (the first version took
    176 ms; set-based, 3 ms). Compare enum columns as `status = 'live'`, not `status::text`, so partial indexes apply.
  - Don't put long id lists in a GET URL (`.in()`): chunk them, or move the work into a function.
- **Keep functions with a `set` clause out of per-row policy tests.** Postgres never inlines them, so each row
  pays a call: 48 ms against 3 ms over 20,000 requirements for the overseas rule. Read a per-user value once with
  `(select fn())`, and write per-row logic inline.
- **A limit that counts rows must be checked under a lock.** Two transactions each count before either writes, and
  both pass. Lead alert fan-outs take an advisory lock per buyer (`cosora.lead_alert_fanout:<buyer>`), with a bounded wait.
  Key such a lock on the sender, not globally: a global one lets any account slow everyone else's writes. A test of such a limit must force the overlap (two sessions, one
  holding its transaction open): requests fired "at once" didn't overlap and passed with the lock removed.
- **"Is this a browser?" is `admin.trusted_caller()`**: everything through the API connects as `authenticator` and
  is trusted only when its token says `service_role`; jobs and migrations connect as someone else. Don't write
  `coalesce(auth.role(), 'service_role')`: it trusts a request that has no role claim.
  **In a trigger that a definer function's own write must pass, use `current_user = 'authenticated'` instead** (in the trigger's
  WHEN clause, or an invoker function): `trusted_caller()` reads `session_user`, which stays `authenticator` inside the
  function, so an admin's approval is taken for a browser's write (2026-12-23, the first draft of the name review). A test
  run as `postgres` or `supabase_admin` hides this: test such a flow signed in, through the API.
- **`rfqs.embedding` is the embedding worker's column.** A browser's write is ignored
  (`trg_rfqs_embedding_guard`). Don't compare vectors in a function with an empty search path: their operators
  live in `extensions`.
- **A page that belongs to a plan is wrapped in `<TierGate feature="…">`** (`src/components/TierGate.tsx`) and
  listed in the sidebar only when `useVendorEntitlements()` says the feature is the vendor's. The database's
  `vendor_entitlements()` decides (plan in force and the feature's switch). The gate is navigation; the page's data
  must be refused by the database on its own.
- **A page never promises a channel that isn't running.** `my_lead_alerts().live_channels` is what is being sent
  today (an active template; for the digest, its scheduled job; and since 2026-12-05 the provider's keys, as
  `notification-dispatch` last reported them: `admin.notification_channel_ready()`). Show the rest as "Starting soon".
  A page that says something "is emailed" reads `my_contact_channels().email_live` (VS-H3, `20261205150000`).
- **Bulk import is parked, not removed** (Mitra, 2026-12-05, "Keep it dormant"; VS-D1, `20261205170000`). Stopped
  2026-10-22; `product_import_batches`, `import_products()` and `category_for_import()` stay, closed to browsers, and the
  `bulk_import` switch is off. Bringing it back means re-granting both functions to authenticated, the switch, the page
  and the plans' copy together; `scripts/subscriptions/p11_catalogue.sql` still tests the code.
- **Old notices and lead alerts are deleted** (Mitra, 2026-12-05, "180 days / 1 year"; VS-S1, `20261205170000`): read
  notices after 180 days, any notice after a year, `admin.lead_alerts` and `admin.lead_alert_runs` after 180 days, by the
  daily `engagement-retention` job (`admin.engagement_retention_run()`), as featured impressions after 91 days. A new
  table that grows with every event gets its line there, not a new job.
- **Subscription tests: `node scripts/subscriptions/run-harnesses.mjs` on the local stack** (VS-T1, 2026-12-05) runs
  every SQL harness and fails on any FAIL; CI's Checks job runs the offline edge-function checks (discounts, autopay,
  notification sending). A change to plans, billing, alerts or the CRM runs both.
  Both turn every switch off for their run (2026-12-18): the runner inside each harness's own transaction, the
  per-phase specs per file through `switchesOff()` / `restoreSwitches()` (`tests/local/stack.ts`), because they test a
  switch on for listed accounts only. What a seller on each plan gets with production's switches is
  `tests/local/subscription-pass-2026-12-18.spec.ts`. A test seller is put on a plan with `subscription_activate()`
  (service role), never a bare `vendor_subscriptions` insert: that leaves the cached plan on the profile empty.
- **Lead alert places go VIP first, then sellers told as it happens, then digest-only** (Mitra, 2026-12-05, "Instant
  first"; VS-H2). `admin.lead_alert_fanout()` takes every paid seller listing in the category plus the vector-near
  ones, so a busy category can't push a VIP seller out.
- **A complimentary plan shows no price** (VS-M7, `20261205160000`). `get_vendor_plan().complimentary` (the
  `subscription_grants` rule) decides; a page that prints what a seller pays checks it.
- **Featured impressions are capped per address when signed out, and kept 91 days** (VS-M5, `20261205160000`):
  `log_featured_impressions()` uses `admin.engagement_rate_ok` (`feat:ip:` keys, 120 per 10 minutes; 2,000 shared
  without Cloudflare's address), and `engagement_retention_run()` deletes older rows. A new signed-out counter gets a cap
  like it.
- **A plan order keeps its price for a day** (VS-H1, `20261205150000`). `subscription_fulfil()` values an upgrade's credit
  as of the later of the order's creation and 24 hours ago; a later payment whose credit has run down is refused
  (`price_changed`) and a billing incident opens for the refund.
- **An ad reaches states, and the plan decides how many** (subscriptions P5, 2026-10-09; migration
  `20261009175317_subscriptions_p5_ad_reach.sql`).
  - `advertisements.target_states` (india_states codes) and `target_countries` (VIP). `target_cities` is the older
    targeting: it stays on ads made before, and is all an account gets while `ad_state_targeting` is off for it.
  - **`admin.ad_reach()` is the one rule.** A browser's write reaches it through the trigger
    (`enforce_ad_location_scope` → `ad_reach_check`); the payment functions through `ad_reach_resolve`
    (`_shared/adReach.ts`). Strict before money moves (refuse with a reason); a paid order is clamped, and goes to
    refund review only when nothing can be published. Never read a plan's reach anywhere else.
  - **Who sees an ad is `ad_targeting_matches()`** (five arguments): a buyer known to be in another state doesn't;
    a buyer whose state isn't known does; a buyer known to be outside India only if their country is listed.
  - A function that takes more arguments is added beside the old one, not in place of it: Postgres can't change a
    function's arguments without dropping it, and the migration tool refuses drops.
- **Database code that isn't the service role tests a switch with `admin.feature_on_for()`** (a scheduled job, a
  trigger inside an admin's request). `public.feature_on_for()` answers the service role only and raises otherwise.
- **A new enum value is its own migration.** Postgres won't let a value be used in the transaction that adds it
  (`20261009174748` adds `paused`; `20261009175141` uses it).

- **Help & Support: who answers, when, and what users see** (Andy's decisions D-04 to D-23 in
  `documentation/help-feature-plan.md`, confirmed 2026-10-01). Live since 2026-10-01 with
  rollout Off; fraud reports and feedback are open to every signed-in account since 2026-10-16
  (rule above). The technical side is "Support" in `technicalimplementation.md`.
  - The support phone and WhatsApp number is **+91 7904840367** and the email **teamcosora@gmail.com**: the company's
    (Mitra, 2026-11-24; `src/lib/company.ts`, and `support_settings` in the database). It was +91 88155 78226, which is
    now the Grievance Officer's number.
  - Hours are **Mon–Fri 10:00–19:00 IST**, closed weekends and holidays. They are data
    (`support_hours`, `support_holidays`, edited in Cosora-Admin's Support settings), so never
    hardcode them.
  - **Users only ever see "Cosora Support"**, never a staff member's name (D-06). No column a
    requester can select names who answered: `author_id` and `uploader_id` aren't granted to
    them, and the schema's self-check fails if they are.
  - Staff reply in **Hindi and English** (D-19).
  - **Super admin and Support act; Manager reads only** (D-08). Phone numbers are masked, and
    every reveal is written to the Admin Log.
  - Attachments are **photos, voice notes and PDFs**. No video until the Supabase plan is
    upgraded (D-09). A file is shown only once `support-attachment-verify` marks it clean.
  - **Suspended accounts can use support**, because that is how they appeal; deleted accounts
    can't. No support function checks `account_is_active()`.
  - **Email receipts go out for feedback and fraud reports only**, and only once Resend is set
    up (D-20, D-22). A screen says "We've emailed you" only when the send succeeded.
  - **When an account is deleted, its support requests are erased, files first** (the support
    sweep). **Fraud reports are kept for one year** (Andy, 2026-10-01), then deleted the same
    way. A report decided as fraud leaves a lasting record in `admin.fraud_findings` (who,
    what they did, the outcome, the account's status), which outlives the report (D-16).
  - **No launch to real users** (rollout "Everyone") while the dummy sign-in code is on (D-14).

- **A buyer account is anonymized, never deleted, and only after a confirmation code and 14
  days** (Phase 2 of the My Profile brief, 2026-09-23; design approved by Mitra).
  - The flow runs from `/profile/help`: a 6-digit code goes to the **auth** email, or, for an
    account with no usable email, to the confirmed **auth** phone on WhatsApp (Phase 18). The
    channel is decided by `account_deletion_channels()` and stored on the request. Then
    `cooling_off`, a `/profile` banner with Cancel, and finally the daily
    `account-deletion-sweep`, which runs `anonymize_account()`.
  - The rows stay, because other people's history hangs off them. RFQs, messages and
    conversations CASCADE from `profiles`, and reviews CASCADE from `auth.users`.
  - The identity is scrubbed everywhere it is copied: `profiles`, `buyer_profiles`, the
    three review tables' `reviewer_name`, and `auth.users`. Identities are removed and the
    auth user is banned, so the person cannot sign back in to the scrubbed row.
  - `'deleted'` is terminal. `set_account_status()` refuses it both ways.
  - The account's private activity (saved items and folders, saved videos, follows,
    recently viewed, video likes, notifications) is deleted, and its avatar folder is
    removed by the `account-deletion-sweep` edge function, after the anonymization
    (Phase 16, 2026-09-24).
  - **Every own-row write policy carries `account_not_deleted(auth.uid())`** (WITH
    CHECK for UPDATE/FOR ALL/INSERT, USING for DELETE), so a token issued before the
    sweep can't write. A new policy of that kind must include it. It refuses deleted
    accounts only: suspension is `account_is_active()` on content creation (Mitra's
    call).
  - Vendor, admin and suspended accounts are refused and sent to support.
  - Every state change is a definer function; clients hold SELECT only. **Neither channel is live:**
    email needs `RESEND_API_KEY`, and WhatsApp needs `WHATSAPP_ACCESS_TOKEN` and
    `WHATSAPP_PHONE_NUMBER_ID` plus a Meta-approved template. The function answers
    `not_configured` with the channel, and the database mints nothing.
  - **Things to know about the WhatsApp channel (Phase 18, 2026-09-24):**
    - **The database answers before `not_configured`.** The function passes the channels it
      has secrets for, and the database checks the blocker first. So a vendor, admin or
      suspended account sees its own reason, not "isn't available online yet". demo-buyer
      has a `vendor_profiles` row, so it sees "Seller accounts can't be deleted here".
    - **`no_email` is now `no_contact`.** An app build from before Phase 18 doesn't know it
      and shows "Something went wrong". Until the Phase 14–18 app is deployed, that reaches
      the 3 real accounts with an unconfirmed email and no phone.
    - **"Sent" on WhatsApp means Meta accepted it, not that it was delivered.** A number
      that isn't on WhatsApp is reported only through a webhook this project doesn't have.
      The user sees "We've sent a code", nothing arrives, "Send a new code" goes the same
      way, and support is the way out.
    - **Meta fixes the template text** as "<code> is your verification code.", so it can't
      say the code deletes the account. That is a small social-engineering risk, logged in
      `securityflags.md`. Create the template with Meta's security recommendation on and a
      10-minute expiry (`myprofileflags.md` MPF-24).
  - Detail: `technicalimplementation.md` → "Account deletion".
- **Notification preferences are stored and read by nothing, and there is no delivery
  pipeline** (checked 2026-09-23).
  - Nothing reads `buyer_profiles.notifications` or `vendor_profiles.notifications` to send
    anything. There is no push infrastructure. The only sender (`account-deletion`: email, or
    WhatsApp for an account with no email) is transactional.
  - The in-app bell also carries buyers' activity notices since 2026-12-02 (rule "Each side reads its own notices").
    They ignore the profile switches, and nothing is sent outside the app.
  - Changed for sellers since email went live (2026-12-21): two of their email switches are read (rule "The seller's signed-in
    pages after the second check"), and Settings says so.
  - Every surface that shows the switches, or a summary of them, says so:
    `/profile/notifications`, Vendor Settings and the `/profile` row ("Not live yet"). They all read
    `NOTIFICATION_DELIVERY_LIVE` in
    `src/lib/notificationDelivery.ts`: the one switch to flip once a sender honours the
    toggles (MPF-12, 2026-09-25). A new surface that mentions notifications reads it too.
  - Building delivery is its own master prompt, not a profile-page change.
- **The UI language (English, Hindi, Gujarati) covers all platform text and follows the account**
  (Mitra, 2026-09-26).
  - A count and its word written in one template (`${n} units`) are one key, "{0} units"; as JSX (`{n} units`) they are two pieces of
    text and the key is "units". The check catches the first in the page itself; through a function or an object it goes in
    `external-strings.json` → `computed` (2026-12-23).
  - Translations are two catalogues keyed by the English text, `src/i18n/hi.json` and `gu.json`,
    applied to the rendered page by `AutoTranslate`. **A new string the app renders needs an entry
    in both: run `npm run i18n:check`**, which fails otherwise. Text that comes from the database or
    a library (a `notify()` title, an FAQ, a plan feature, a category) goes in
    `src/i18n/external-strings.json` first. An admin-edited FAQ shows in English until its new text
    is added there and translated.
  - **The first screens paint with a core catalogue** (performance audit 2026-11-29, R-6): `src/i18n/hi.core.json` /
    `gu.core.json` (~30 KB gzip of ~230) hold the strings of what the first script can show, and
    `src/i18n/core-routes.json` the routes whose page is in it. They are generated (`npm run i18n:core`, also run by
    `npm run build`; `npm run i18n:check` fails when they are stale): never edit them by hand. A Hindi or Gujarati
    visit to one of those routes paints with the core and loads the whole catalogue straight after; any other route
    waits for the whole catalogue, so no page flashes English. Database text a first screen shows belongs in a
    `CORE_EXTERNAL` group of the script.
  - **What people type is never translated:** chat, reviews, quote comments, requirement titles
    carry `data-no-translate`. A new surface that shows user-written text must too. Vendors' own
    product and business names stay as entered.
  - **The Supplier Agreement stays English** in every language: it is signed and stored by
    `SUPPLIER_AGREEMENT_VERSION`, and a translation would be wording the record doesn't name.
  - The choice is `ui_language` in the user's auth metadata. Every picker calls `chooseLang()`
    (`lib/languagePreference.ts`); `LanguageSync` applies it at sign-in. Don't read or write the
    old `regional.language` JSON fields. This is a preference read after sign-in; it never changes
    how anyone signs in.
  - The translations are machine-quality and unreviewed (`ToDo.md`).
- **Currency converts displayed prices, for display only; timezone is still read by nothing**
  (currency: Phase 20 of the My Profile brief, 2026-09-24, MPF-11).
  - **Every buyer-facing price goes through `useDisplayCurrency()`:** `show(amountInInr,
    inrText)`, `showText(inrText)` or `showBoth(...)`.
    - Each returns the INR text untouched unless a conversion is running, so an INR buyer's
      page is byte-identical.
    - **A new buyer-facing price must go through one of them.** Otherwise it silently stays
      INR beside converted ones, and only its missing "≈" keeps the page honest.
  - **Never convert:** vendor pages and vendor billing (`formatINR`), amounts a buyer types,
    and anything stored or sent. Prices are set, quoted, paid, settled and invoiced in INR.
  - **Rates:** `public.fx_rates`, refreshed daily by `fx-rates-refresh` (ECB via Frankfurter).
    No key, no secret.
  - **Timezone:** there is no timezone picker (Mitra, 2026-11-20, review L-52, "Remove the field"); every time
    shows in India time. A saved `regional.timezone` stays, read by nothing. Don't bring the picker back without
    making dates follow it.
- **GST on ads is added on top of the price, and a paid ad order has a document** (Mitra, 2026-12-06; migration
  `20261206100000`, `documentation/ad-gst-invoices-plan-2026-12-06.md`). Cosora is a brand of Fearce Textiles Private
  Limited, GSTIN 06AAFCF7943P1ZZ.
  - An ad order is charged list − code + 18% (`adAmounts()` in `_shared/discounts.ts`, the plans' `gstOn()`); the
    browser shows the same with `src/lib/gst.ts`, and `scripts/ad-pricing-check.mjs` holds the two equal. `ad_orders`
    keeps `taxable_paise` and `gst_paise` beside `amount`.
  - `ad_order_fulfil()` issues `public.ad_invoices` in the claim's transaction by the plans' rules (supplier and
    recipient frozen, CGST + SGST in Haryana else IGST, tax invoice / receipt + incident / test document). Plans and
    ads share one number series (`admin.next_document_number('tax_invoice', …)`, prefix CSR). A processed refund issues
    `ad_credit_notes`. Documents are never edited from a browser. `AdInvoiceSheet` shows one, in English only.
  - The SAC on ad documents is `billing_entity.ad_sac_code`; `sac_code` is the plans'. Both wait for Mitra's codes.
  - A new way to sell to sellers adds GST through `gstOn()` and issues its document the same way.
- **Unused database indexes are kept** (Mitra, 2026-12-06: the database is expected to grow substantially). Don't drop
  an index because the 2026-11-29 audit found it never scanned; ask first.
- **GST is `supabase/functions/_shared/gst.ts` (`gstOn`).**
  - Don't write `* 0.18` anywhere. `node scripts/gst-check.mjs` fails if a subscription
    function keeps its own copy.
  - A tax figure the browser shows needs a client mirror and a check script, as with
    `adPricing`.
  - Nothing buyer-facing charges money today: don't build or simulate a charge to use it.
- **A discount is worked out by the server, never the browser** (admin completion Phase 10, 2026-09-29).
  Discounts are for vendor purchases only: a plan, an ad campaign's lines, or the Verified Certificate line.
  - The browser sends a code, never a discount or an amount. `discount-quote` gives the checkout its
    numbers; `subscription-create-order` / `razorpay-create-order` price the order again, and the database
    (`discount_check` / `discount_reserve`) decides what the code takes off.
  - A code's use is held for one order under the code's row lock, then confirmed when the order is claimed
    (verify or webhook) or released if the checkout failed. Every payment path that claims an order confirms
    its redemption; a new one must too.
  - Invoices come from the order's stored list price and discount (`subscription_payment_orders.list_rupees`
    / `discount_rupees`), GST on the discounted price through `subscriptionAmounts()` in
    `_shared/discounts.ts`, never from the plan's price at activation.
  - A ₹0 order has no Razorpay order (`free_<uuid>`) and is fulfilled only when it is the caller's, its
    stored amount is 0 and its redemption confirms.
  - A certificate code discounts only `verifiedCertificate`; the Trusted Seal is an ad line
    (`CERTIFICATE_TYPES` / `orderLineRupees()` in `_shared/adPricing.ts`).
  - Detail: `technicalimplementation.md` → "Discount codes".
- **A buyer's location nudges For You, and never filters it** (Phase 5 of the My Profile
  brief, 2026-09-23).
  - `for_you_products()` subtracts a small boost from the cosine distance, for ordering
    only: 0.05 same city, 0.02 same state. It applies on the taste and cold-start tiers, not
    popularity.
  - Hard requirement: a buyer with no city or state, or whose city matches nothing, gets
    **byte-identical** results to before. The no-location case is a verbatim branch of the
    old query.
  - The boost reorders the same rows and never adds or drops one. The reported `distance`
    stays raw.
  - Location resolves like the app shows it: `products.location`, falling back to the
    vendor's city.
  - Any change keeps the vector-DB ground rules: SECURITY DEFINER,
    `search_path = public, extensions`, the `auth.uid()` guard, minimal grants and no new
    OpenAI calls. Re-verify the no-location buyers against a baseline md5.
  - Detail: `technicalimplementation.md` → "For You ranking".
- **FAQ content lives in `public.faqs`, never in a component** (Phase 9 of the My Profile
  brief, 2026-09-23).
  - Buyer Help (`/profile/help`, `/help`), `/subscription` and the seller landing `/seller`
    read it with `useFaqs(surface)`. A new FAQ block anywhere uses `<FaqSection surface="…">`. Don't add
    another hardcoded array.
  - Clients read active rows (anon too), and every write is an `admin_faq_*` RPC from
    Cosora-Admin `/faqs`: support and super_admin write (support since Phase 22,
    2026-09-24), and every other role is refused. Changing who writes means changing the
    four RPC gates **and** `SECTION_WRITE.faqs` in Cosora-Admin's `roles.ts` together.
    Edits keep no history (MPF-26).
  - **Pages read a CDN snapshot first, the table second** (Phase 23, 2026-09-24).
    `useFaqs()` fetches `faq-snapshots/<surface>.json` and falls back to the table on any
    failure. The files are rebuilt after every committed FAQ write (`trg_faqs_snapshot` →
    `faqs-snapshot`) and hourly. An edit reaches visitors within ~47 s, not instantly.
    - A new column the pages render must be added to the function's select **and** to
      `parseFaqSnapshot()`. Otherwise the snapshot lacks it and the pages silently fall back
      to the table.
    - Never write to the bucket from a client or by hand; rebuild with the cron command.
    - A spec that checks an edit on a page at once must block the snapshot URL, as
      `faqs-admin-editable` does.
    - A spec that reorders FAQs waits for each `admin_faq_reorder` response, never
      "networkidle", and compares every row's **position** with a snapshot at the end.
      The pages hide inactive rows, so a row left out of place still shows the right
      order. Phase 26 found "How is GST handled?" left at 250 instead of 140 that way.
  - Clients have **column** SELECT on `faqs`, without `created_by`: a new reader names its
    columns, because `select *` fails.
  - The seeded text was moved verbatim and isn't vetted. Several buyer Help answers describe
    features that don't exist (MPF-14). Fix them in the admin, not in code.
  - Andy's Seller Registration and Subscription answers are published **verbatim**, by
    Mitra's decision (2026-09-23), even where the product differs (MPF-16, MPF-17). Don't
    quietly "fix" them in code or in the admin. Raise it instead: the wording is Andy's call.
  - "Lowest billing plan?" hardcodes plan prices, so a change to `subscription_plans` prices
    means editing that answer in the admin too.
  - Document verification is promised in **3–5 days** everywhere: the FAQ, `Kyc.tsx` and
    `Onboarding.tsx`. Listing, video and catalogue moderation is a separate review, still
    quoted as 24–48 hours.
  - Detail: `technicalimplementation.md` → "FAQs".
- **`profiles.email` and `profiles.phone` are not client-selectable** (MPF-3, Phase 11 of the
  My Profile brief, 2026-09-23).
  - Never select, filter, order on or return them from `profiles`, in either app. Use:
    - `fetchMyContactInfo()` (`my_contact_info()`) for the signed-in user's own;
    - `call_buyer_contact()` for a buyer's phone, which applies callGate's rules in the
      database;
    - `admin_profile_search()` / `admin_profile_emails()` in Cosora-Admin.
  - Anyone else's contact details need a new definer function with an explicit rule. Never
    re-grant the columns.
  - `profiles` has column grants, so `select("*")` fails, and a new column needs
    `grant select (col)` in its migration.
  - **Revoking a column that clients read is ordered:** ship the new readers and the code,
    deploy both front ends, check the live bundles, and only then revoke. Phase 11 revoked
    first and broke `cosora.in` and the admin panel (MPF-19).
  - **The database reads a column as the browser too.** Before revoking, list every function that isn't SECURITY
    DEFINER and names the column (`select proname from pg_proc where not prosecdef and prosrc ~ '<column>'`), and
    every policy that does: a trigger or policy that runs as the caller and SELECTs it fails once it's gone. Low
    batch 5's revoke of `account_status` (2026-11-20) broke every signed-in write to `profiles` and `buyer_profiles`
    through `guard_deleted_account()` for an evening (hotfix `20261120140200`). Reading `NEW`/`OLD` needs no grant.
  - MPF-19 closed 2026-09-24: the interim grant is revoked, so no client role can read the
    two columns.
  - Detail: `technicalimplementation.md` → "Profile contact details".
- **`calls` rows are written only by `log_call()`** (MPF-2, Phase 12 of the My Profile brief,
  2026-09-23).
  - Clients have no INSERT, UPDATE or DELETE on `calls`. Never add a write policy or grant back;
    change `log_call()` instead.
  - The server owns `buyer_id`, `direction` and `created_at`. A limit (`rate_limited`,
    `too_many_calls`) is a status, not an error, and a dial must never wait on the log.
  - Logging vendor-initiated calls needs its own definer function with its own rules.
  - A test that logs a call can't clean it up as a client. Tag its `product_context` and
    remove it with SQL.
  - Detail: `technicalimplementation.md` → "Calls — one write path".
- **The admin side exists and is built — in a separate repo.** `Cosora-Admin` runs against
  the same Supabase project and owns some of this project's migrations. Older notes
  claiming "admin is not designed or built" are stale.
- **Vendors must never be able to publish straight to the buyer feed.** Products *and*
  videos default to `under_review`; the transition to `live` is enforced by a BEFORE
  trigger, not by client convention and not by RLS alone.
- **Moderation must be reviewable.** A hard blocklist stop leaves no trail, so
  `keyword_blocklist` is deliberately **empty** and stays that way until a human names a
  term; pattern flags keep the message and lock the thread instead, so support can read it.
- **Moderation notices never identify the reporter, the matched pattern, the verdict or the
  reason.** A report notice is deliberately identical to a pattern-triggered lock — in a
  two-person thread, saying "a report happened" names the reporter by elimination.
- **A lock must be unlockable.** Locked conversations can be resumed only via the
  `resolve_conversation_review` RPC; a verdict defaults to leaving the thread locked and the
  reviewer opts in to reopening.
- **Suspension blocks content *creation*, not existing content.** A suspended account cannot
  create RFQs, quotes, products, videos, ads or reviews — but live content stays up, a
  running ad campaign keeps serving, and an in-progress session is not ended. A suspended
  vendor can still delete their own videos.
- **Suspension is account-level, not vendor-level** — the same human toggles between buyer
  and vendor, so a vendor-table flag could not stop them messaging as a buyer.
- **Media is rationed by the Supabase Free plan.** 5 GB/month egress is shared org-wide
  across database, auth and storage; exceeding it 402s the whole app. Video uploads are
  capped at 50 MB / 60 s, review photos at 4 photos / 2 MB.
- **iPhone `.mov` is deliberately not accepted** (HEVC plays on Safari, fails on
  Chrome/Android, and there is no transcoding step). A renamed `.mov` is now caught
  client-side by a magic-byte check on the ISO-BMFF major brand (`qt  ` = QuickTime) —
  a stopgap for the accidental case, not a security control; HEVC inside a genuine MP4
  container still passes and needs a real transcoder to reject.
- **Raising the video size cap has a dashboard-first ordering that cannot be skipped.**
  See "Raising MAX_VIDEO_BYTES" below. A bucket's `file_size_limit` can never exceed the
  project's global limit, so bumping the bucket or the client constant before raising the
  global limit in the dashboard silently does nothing.
- **No mock data in production.** Dev-only helpers return `[]` in a production build; an
  empty catalogue is meant to render empty. Do not seed demo rows to "fix" an empty state.
  **One exception, until launch: the sample sellers** (Mitra, 2026-11-24, "option 1"; `documentation/sample-listings-2026-11-24.md`).
  **Unlabelled since 2026-11-24 for pre-launch testing** (Mitra: "remove the sample listing from all the 280 posts ... the
  app is not open for customers"; `SAMPLES_LABELLED` / `LABELLED` false): the labels below are off, the contact guard is
  not. **Every sample is removed before Cosora opens to customers** (ToDo.md, securityflags.md 2026-11-24).
  28 sample stores (one per main category, 10 listings each) show how Cosora looks. They are labelled everywhere
  ("(Sample)" store names, "Sample ·" listing names, a notice on product and store pages, a tag on feed cards), and
  they take chats, calls and requests like any seller (Mitra, 2026-12-02, "Open Chat and Call"; `20261202130000`):
  what is sent is saved and nobody answers, because their accounts are banned. They have no phone, GSTIN or badge, so
  Call opens the chat; never give one a number. Buyers can review them and their listings (next rule;
  `20261203090000`). A new table that points at a seller is added to `remove-sample-listings.sql` (build.py), which
  deletes testers' chats and requests too (reviews cascade); a request must be deleted there, never turned into a public
  one. Never add an unlabelled sample, a review written or seeded by Cosora, or a photo whose licence doesn't allow
  commercial use and changes: a sample photo is Cosora's own, or public domain, CC0, CC BY or CC BY-SA from Wikimedia Commons, stored in Cosora's own
  Storage and credited on its listing (`scripts/samples/photo-sources.json`; Mitra, 2026-11-24, "get the images from
  internet"). They all go with
  `scripts/samples/remove-sample-listings.sql`.
  Every sample listing answers every question its category's form asks, except credentials (Mitra, 2026-11-24, "all
  the descriptions filled"): edit `scripts/samples/` (sample_data, attr_*) and rebuild, never the generated SQL. The
  product page shows any listing's `attributes` with the form's labels (`attributeSpecs()`).
- **Any buyer can review any seller and any listing** (Mitra, 2026-12-03). No purchase, chat or plan is needed, and
  sample sellers are no exception. The only refusals: your own business, a second review of the same seller or listing
  (the first is edited), a suspended or deleted account, and a buyer who hasn't accepted the Terms. Don't add another
  without asking.
  - **Signed in only** (Mitra, 2026-12-03). Signed out, Write a Review still shows and asks the visitor to sign in
    before any form opens (`useReviewSignIn()`, `src/hooks/useReviewSignIn.ts`); signing in brings them back to the
    page. A new Write a Review button goes through it.
- **A view is monotonic; a like is a toggle. They are modelled differently on purpose.**
  Views go through a SECURITY DEFINER `increment_video_view(uuid)` scoped to
  `status='live'` (mirroring `increment_product_view`) — a buyer owns no video row, so the
  +1 cannot be a client UPDATE. Likes get a per-buyer join table (`video_likes`) with
  `product_videos.likes_count` maintained by an AFTER trigger, because a counter-only RPC
  gives no way to undo a like and no source of truth for *who* liked. Same reasoning made
  `saved_videos` a table rather than a column.
- **Durably saved ≠ interested this session.** `saved_videos` is what the buyer chose to
  keep; the in-session `bookmarkedVideoIds` set is what caught their eye in the last few
  minutes, and only the second one feeds `rankVideoCloseUps`. Hydrating stored saves into
  the ranking signal would let a save from six weeks ago reshuffle today's reel.
- **A rejection reason must reach the vendor.** `reject_vendor_content` stores it and the
  BEFORE trigger protects it, but it is only meaningful read together with
  `status = 'rejected'` — a resubmitted row keeps the old note until an approve clears it
  (`approve_vendor_content` nulls it as of 20260905172020). Every surface that renders it,
  vendor- or admin-side, gates on the status as well as the column.
- **The Bunny API key is the only credential in this codebase that a server must
  hold on the client's behalf.** Bunny's TUS upload is authorised by
  `SHA256(library_id + api_key + expiration + video_id)`, which cannot be computed in
  a browser without shipping the key, so `bunny-upload-url` is the first signed-URL
  edge function here — every other upload goes browser→Supabase Storage under RLS.
  The **Library ID is not a secret and cannot be one**: Bunny requires it as a plain
  `LibraryId` header on the client's own request and it appears in every playback URL.
- **A provider that refuses Cosora's account falls back too** (2026-12-20: Bunny's free period ended on 2026-12-06 and
  sellers read its raw 401). When Bunny answers 401, 402 or 403 to creating the video, `bunny-upload-url` answers
  `not_configured`, so the clip goes to Supabase Storage, and records the slot as `not-created`: it counts towards the 10
  a day, not the 3 open (`20261220100000`). Any other Bunny failure is an error in Cosora's own words; Bunny's go to the log.
- **An unconfigured provider must fall back, not fail.** `bunny-upload-url` returns
  `not_configured` as a **200** (the razorpay-create-order convention) and
  `createProductVideo` then takes the original Supabase Storage path. That keeps
  uploads working before Bunny is wired up — but it is SILENT, so
  `node scripts/bunny-config-check.mjs` and the provider census in
  `documentation/orphan-reconciliation.sql` are how you tell whether the migration
  actually happened.
- **Video placeholders ship in the bundle, never hotlinked.** The reel's poster is on the
  critical path of every card and is what the `<video>` paints under before the first
  frame decodes; a third-party image host there is a DNS lookup and an availability
  dependency on a surface whose whole premise is staying fast.
- **A review's subject id must be the resolved entity id, never the route param** — buyer
  side vendor links carry slugs. And where no real row exists, the Write-a-Review CTA is
  hidden rather than shown and left to fail.
- **Nobody reviews their own business, and only the seller answers a review** (2026-09-29,
  migration `20260928190320`).
  - `guard_review_write()` refuses a review of your own store or your own product (42501),
    fixes a review's author and subject, and keeps `reply_body` / `replied_at` unless
    `reply_to_review` / `reply_to_product_review` set `cosora.review_reply`.
  - A surface that offers "Write a Review" hides it on the viewer's own store and listings.
  - Vendors see and reply to store and product reviews on `/reviews`. Buyers see the replies
    on `/profile/reviews` and on the product and vendor pages.
  - A new review table that takes replies gets the same guard and its own reply RPC.
  - **A review's name is its author's** (2026-11-29, `admin.review_author_fill`): the buyer's display name, else the
    account's name, else "Cosora Buyer", whatever the browser sends. A new review table gets the trigger.
  - Detail: `technicalimplementation.md` → "Reviews: who writes what".
- **Signed-out / loading / error / empty must stay four distinct states** on any surface
  that reads from Supabase. Collapsing them is how a broken page passes for an empty one.
- **Vendor contact details are gated by the same rule as calling** — one resolution, many
  consumers, and a skeleton (never real rows) while the gate resolves.
- **A vendor's PAN, owner email, phone, WhatsApp and street address (`address_line`, `area`,
  `landmark`, `postal_code`) are private** (Mitra, 2026-09-27; admin completion Phase 4).
  GSTIN, CIN, owner name, city, state, country and website stay public.
  - Never select, filter or order on them from `vendor_profiles`, in either app, and never
    `select("*")` it. Read them through:
    - `my_vendor_private()` for the signed-in vendor's own (`fetchMyVendorPrivate()`,
      `useMyVendorProfile`, `fetchBillTo()`, the profile score);
    - `call_vendor_contact()` for a buyer reaching a vendor (`useCallVendor`,
      `useVendorContact`): signed in only, callGate's three rules enforced in the database,
      and at most 30 different vendors an hour and 100 a day per account;
    - `admin_vendor_private()` in Cosora-Admin (super_admin, vendor_ops, support,
      finance_admin).
  - A number is revealed only when the buyer asks (Show phone number, Call Now, WhatsApp),
    never on page load, so browsing sellers never uses up the limit. `has_phone` /
    `has_whatsapp` say a number is on file without revealing it.
  - **The store page has no WhatsApp button** (Mitra, 2026-11-28: "there should not be any WhatsApp button"): Follow,
    Chat and Call Now only, at least 48 px tall (`STORE_ACTION` in `VendorProfile.tsx`). Don't add a fourth button
    back: four in a row ran past their boxes on a phone. Share (2026-12-22) is an icon beside the page's menu.
  - **A seller's plan is public** (Mitra, 2026-11-29): the store header shows a paid plan in force by name
    ("Plan: Gold", `planName` in `queries/vendor.ts`); Free and a lapsed plan show nothing.
  - An empty field on the public vendor page is left out (Mitra, 2026-12-22; it read "Not provided"), and the owner's row
    is "Owner", not "Company MD". Never fall
    back to a demo value: the page used to invent an owner, phone, email, address, GSTIN
    and PAN for every vendor that hadn't filled them in.
  - **Every client write to `vendor_profiles` goes through `writeOwnVendorRow()`**
    (`src/lib/queries/vendorStore.ts`): an UPDATE, or an insert-only upsert on a first save.
    Never `.upsert()` that updates: `ON CONFLICT DO UPDATE SET col = EXCLUDED.col` needs
    SELECT on `col`, which clients don't have for the private columns.
  - Specs and scripts read a vendor's own row with `readOwnVendorRow()`
    (`scripts/lib/vendor-row.mjs`).
  - **Column grants since 2026-09-28** (`20260928042152`, Phase 4b): anon and authenticated
    read every `vendor_profiles` column except the eight and the two `catalog_embedding`
    columns. So `select("*")` fails, and a new column is not client-readable until its
    migration grants it (the 4b self-check fails otherwise). anon can't write the table at
    all. Never re-grant the eight.
  - Detail: `technicalimplementation.md` → "Vendor private fields".
- **Microsoft Clarity may record the buyer site, and screens with personal data are masked
  from it** (Mitra, 2026-09-27: "install Clarity"; admin completion Phase 8).
  - **It is running on cosora.in** (found 2026-11-29, still loading 2026-12-01). No consent is asked and the wording
    has had no legal review (ToDo.md, securityflags.md).
  - `src/lib/analytics/clarity.ts` loads it only in a production build with
    `VITE_CLARITY_PROJECT_ID` set. Never identify anyone to it: no `clarity("identify")`, and
    no name, phone, email or account id in a custom tag.
  - Masking happens in the browser, so masked content never reaches Clarity. **A new route
    that shows or collects personal data** (contact details, chat, KYC, billing, requirements)
    **wraps its element in `<ClarityMask>` in `App.tsx`.** One element on an open page carries
    `data-clarity-mask="True"` itself.
  - Overlays are masked in the primitives (`components/ui/dialog`, `alert-dialog`, `drawer`,
    `sheet`), because they render in a portal outside the page's mask. Keep the attribute there.
  - The Terms page's Clarity paragraphs render only while `CLARITY_ENABLED`, so the page never
    describes recording that isn't happening. The Privacy Policy always carries its Session replay section and lists
    Microsoft, worded "may use" so it is true either way (Mitra, 2026-11-29). The wording awaits legal review. Set the Clarity
    project's masking mode to Strict.
  - Detail: `technicalimplementation.md` → "Microsoft Clarity on the buyer site".
- **The five brand colours and the two fonts are the site theme, set in Cosora-Admin** (admin
  completion Phase 9, 2026-09-29). The table at the top gives the defaults.
  - Write a brand colour as `text-brand-buyer`, `bg-brand-vendor/10`, `border-brand-border`
    (Tailwind) or `brand("buyer")` (`src/lib/brand.ts`, inline styles), never as the hex.
    `node scripts/theme-codemod.mjs --check` lists any hex class that slips back in.
  - A `<canvas>` can't read CSS variables; the signature pad's stroke stays a hex.
  - The buyer sign-up screens use `brand-buyer-deep` / `brand-buyer-deeper` (2026-11-14, `tailwind.config.ts`): the buyer colour
    mixed with black (68% / 58%) with `color-mix`, so they follow the theme and white text keeps about 7:1. No opacity modifier on
    them; tint with `brand-buyer/10`. They replaced a fixed maroon `#a4172c`.
  - **Each side keeps its own colour on every page** (Mitra, 2026-12-06: "the theme of different sides should be
    continued in that entire side"). A seller-only page uses `brand-vendor` (hover `brand-vendor-deep`), never the buyer
    coral; a surface both sides share (chat, support, review reporting) uses `brand-side`, the buyer colour that
    DashboardLayout's `body.vendor-theme` turns into the seller colour. shadcn's `primary`, `accent` and `ring` are
    `brand-side`. Darker shades are computed from the theme (`*-deep`), never written as a hex. A widget that needs a
    hex (Razorpay) takes `brandHex()`. `tests/local/side-colours.spec.ts` and `tests/vendor-my-store.spec.ts` check it.
  - The theme and the vendor-dashboard banners come from `site-config/site.json`
    (`src/lib/siteConfig.ts`, the snapshot first and the tables second). `SiteThemeApplier` applies it
    and caches it for the boot script in `index.html`. A new column the site shows goes in the edge
    function's select, in `parseTheme()` / `parseBanner()`, and in the table's grant.
  - A banner's copy is Cosora's text: an admin's new banner shows in English until its strings are
    added to `external-strings.json` ("site_banners") and translated, as with FAQs.
  - Detail: `technicalimplementation.md` → "Site content — banners and theme".
- **There is no `/orders` route.** "Track Orders" maps to `/requirement/my-quotes`; "View
  Order Details" maps to `/chat`.
- **Payment amounts are computed server-side, never accepted from the client.** Razorpay is in **test mode**
  and its test keys are set in Supabase (Mitra, 2026-10-08; no order has gone through since, so this is as stated,
  not yet observed). Test cards take no money, so plan checkouts are **closed unless the `subscription_checkout`
  switch is on for the account** (subscriptions P0). Refunds are manual.
- **Total Order Value is the retention metric.** The cumulative figure of orders won through
  Cosora is the single strongest reason a vendor stays. **It is computed in exactly one
  place** — `useVendorOrderValue` in `src/lib/queries/vendorAnalytics.ts` — and both the
  Analytics card and the Quotes metrics rail read it, because two screens printing different
  numbers for a vendor's book is worse than either number being absent. An accepted quote
  *is* the order (there is no orders table): `quotes.price_per_unit × rfqs.quantity`. An
  accepted quote whose RFQ has no quantity contributes **zero** and is counted separately as
  `unpriced`, never guessed at.
- **A metric is windowed or it is lifetime, and the UI must say which.** Windowed metrics sit
  on a real per-row timestamp (`quotes.created_at`, `messages.created_at`,
  `reviews.created_at`, `calls.created_at`) and a date filter genuinely re-scopes them.
  Lifetime metrics sit on monotonic counters with no event history — `products.views_count`,
  `products.enquiries_count`, `advertisements.impressions/clicks` — and a date filter cannot
  touch them: `increment_product_view`'s whole signature is `{ p: uuid }`, so no timestamp
  and no viewer identity is ever recorded. Every analytics card carries either a
  `Last <range>` pill or a `Lifetime` pill with the reason. **A filter control that silently
  does nothing is worse than one that is visibly unavailable.**
- **Views and enquiries are independent counters and their ratio is not always a rate.**
  `views_count` and `enquiries_count` were not necessarily incremented over the same period,
  so `inquiries ÷ views` can exceed 100% — the demo vendor sits at 15,425%. Above 100% the
  Conversion card shows the two underlying counts and says they are not comparable. A
  four-figure "conversion rate" would undermine every honest figure beside it.
- **Missed calls cannot be measured and must never be shown as a number.** `calls` is exactly
  `(id, buyer_id, vendor_id, direction, product_context, created_at)` — no status, no
  duration, no answered flag. A row records the **dialer opening** (`tel:` is all a web app
  can do), not a connected call. Every live row is also `direction = 'outgoing'`, because the
  insert policy is `buyer_id = auth.uid()` and `useCallBuyer` deliberately does not log — so
  vendor-facing surfaces map direction to the **vendor's** perspective (a buyer's outgoing
  call is the vendor's inbound one) rather than printing the raw column.
- **Ad money is "revenue booked", never cost, CPC, CPM or ROAS.** Cosora ads are flat-rate
  prepaid placements, not an auction: there is no bid, no per-impression price and no
  attributed order revenue, so those figures have nothing behind them. The Advertise strip's
  invented "Avg. Cost/Lead" was deleted rather than renamed; the real figure is **revenue
  booked ÷ leads**, matching Cosora-Admin's `AdsMonitoring.tsx`. Two schema facts go with it:
  **`ad_orders.amount` is in paise** (`computeAmountPaise` multiplies by 100), and
  **`ad_orders` has no `ad_id`** — one order publishes one `advertisements` row per spec
  item, so per-campaign attribution divides the amount across items and matches on product +
  nearest start date, reporting anything unmatched rather than hiding it. Campaigns published
  through the demo path create no `ad_orders` row at all and genuinely booked ₹0.
- **A campaign's line says "being shown to buyers" only when buyers can meet it in the app** (2026-12-18, ten campaigns
  of every type, `documentation/ads-all-types-test-2026-12-18.md`). `showsInApp()` (`src/lib/campaignRunState.ts`, read
  from `AD_SLOTS`): a campaign made only of by-hand types, the printed certificate or a deferred banner says "Running
  until …". A per-message campaign (Direct Broadcast) shows no per-day figure. One that has run a day with no view says so.
- **Ads are asked for by place, take turns, and match the buyer** (Mitra, 2026-12-18; LIVE 2026-12-18; migrations
  `20261218100000`, `20261218110000` and `20261218160000`, `documentation/ad-rotation-personalised-plan-2026-12-18.md`,
  `ranking.md` §4.6). `ad_rotation` is on for everyone; off, ads are the newest 8 or 12, as before. `ad_place_cap` is off
  until Cosora-Admin › Ads › Places says "filling up".
  `ad_personalised` ships ON (Mitra, 2026-12-18, an exception to "a new switch ships off"), with the Privacy Policy's
  wording (`PERSONALISED_ADS` in `src/data/privacyPolicy.ts`): change the switch and the wording together.
  - **A listing is in a row once** (Mitra, 2026-12-18), however many campaigns its seller bought for it; they take turns.
  - A page calls `useAdsForPlace(place, { context })` (`src/lib/queries/ads.ts`), never `active_ads()` or `search_ads()`. A new
    place is a row in `admin.ad_places` and a slot in `adSlots.ts` (`scripts/ad-slot-map-check.mjs` compares them).
  - `context` is what the page itself is about, or a category the buyer chose. **Never send a signed-in buyer's interests**:
    the database reads them, and only while their own switch (`buyer_profiles.personalised_ads`) is on.
  - A visitor's request carries only the place and the page's category, so the edge answers it. Adding anything about the
    person (a session id, a seen list) would put every visitor's ads on the database.
  - Count a view with `useAdImpressions(place)`. Views are counts (`admin.ad_view_queue`, folded each minute), never a row per
    person; sellers and staff see how many, never who. Don't log `ad_impression` events again.
  - Draw cards through `useVisibleAds()` with an `<AdMenu>` beside the card's button, never inside it. One set of ads per
    visit: nothing refetches them while the page is open.
  - "Matches" is decided by groups (the 17 interests, `admin.ad_category_groups`), not main categories. A new clothing
    sub-category with no interest needs its row in `admin.ad_group_extras`.
  - The order never uses price or amount paid, and a boosted Wholesaler Pick takes at most a third of a place, rounded
    down (Mitra, 2026-12-18, "make it one third for now").
  - A seller is told a likely start before paying (`ad_start_estimate()`), kept in `ad_orders.spec.startsTold` by the server.
    Approval decides the start, under one lock; a paid campaign is never refused a place, only started later.
  - A place is full at 5 × its size in one group of categories (Mitra, 2026-12-18: per group, and "from just 3 to 5"):
    `admin.ad_cap_multiple()`, and Cosora-Admin's `LIMIT` in `AdPlaces.tsx`. Change both together.
  - Tests: `scripts/ads/serving.sql`, `cap.sql`, `cap-race.sh`, `bench.sh`, `tests/local/ads-serving.spec.ts`.
- **`advertisements.placement` is a comma-joined CSV, not a single value** (`"openListing,
  trustedSeal"`). Anything branching on placement must test membership, not equality.
- **An ad click must honour the campaign goal the vendor paid for.** `SponsoredRail.tsx` and
  `NewArrivals.tsx` used to `navigate('/product/${a.productId}')` for every ad whatever its
  placement, so a vendor who bought the "Visit your profile" goal
  (`GOAL_PLACEMENTS.visitProfile: ["storePromotion", "brandAd"]`) got product traffic
  instead of storefront traffic, and a profile-goal ad with no `product_id` was a dead card
  that navigated nowhere at all. **Fixed 2026-09-08**: `adDestination()` in
  `src/lib/adDestination.ts` routes a storePromotion/brandAd placement to
  `/vendor/${vendorId}` and everything else to the product, falls back to the storefront
  when a product-goal ad has no product, and returns null when there is nowhere to go — the
  caller must then not navigate. It lives in its own dependency-free module so
  `node scripts/ad-destination-check.mjs` can exercise it without a browser or a session;
  that matters because `active_ads` currently returns zero rows, so no UI test could reach
  this branch. **This is buyer-facing navigation, not analytics** — treat a change to it as
  a product change.
- **Buyer location was collected and thrown away for the entire life of the product.**
  `AccountInfo.tsx` asks every new buyer for a pincode, and on the "use my location" path it
  reverse-geocodes a city and state out of BigDataCloud too — then used them for a toast and
  discarded all three, because `saveAccountInfo()` never accepted or wrote them. So
  `buyer_profiles.city/state/postal_code` stayed null for every account created through
  onboarding. **Fixed 2026-09-09.** Two consequences that are permanent: every pre-existing
  buyer has no location and it **cannot be recovered after the fact** — do not backfill a
  guess — and the geography feature therefore has to state its own coverage rather than imply
  completeness.
- **A bare pincode is not a city, and must not be turned into one by guessing.** The
  geolocation path stores city + state + postal_code together because all three were really
  resolved; the manual path stores postal_code and, since 2026-12-22, the state. Inventing a city from a pincode would put
  a fabricated place on a vendor's map — the exact failure the analytics work exists to remove. A pincode→city lookup is a
  separate project with a real data source, not a helper function.
  - **The state does come from the pincode** (Mitra, 2026-12-22): `stateForPincode()` (`src/lib/pincodeState.ts`) reads a
    list built from public pincode data (`scripts/pincodes/build.mjs` → `src/data/pincodeStates.ts`). Where the sources
    disagree the pincode isn't in it and the person picks. It fills the state at sign-up and in Business details, never the
    city; `node scripts/pincode-state-check.mjs` (CI). A new pincode field uses `usePincodeState()`.
- **A vendor sees where their buyers are only as counts, and only above a threshold.**
  `vendor_buyer_geography` is SECURITY DEFINER and does the `engagement_events → buyer_profiles`
  join server-side; **`buyer_profiles` RLS is unchanged and must stay that way.** Any place
  backed by fewer than **3 distinct viewer_ids** is folded into an unnamed `other` bucket —
  a vendor with two regular buyers in one small town could otherwise identify both from a map
  with a "2" on it. Only buyer-*initiated* events count (`product_view`, `profile_view`,
  `search_click`); `ad_impression` is excluded so ad spend cannot inflate a demand map. The
  threshold is a privacy guarantee, not a display preference — changing it is a policy decision.
- **The schema must stay compatible with a future working-capital lending product.** Order
  volume, capacity, reliability, pricing and transaction history are being collected with
  that in mind even though the product does not exist yet.
- **The side on load is `profiles.active_role`** (MPF-13, fixed 2026-09-24).
  - `UserRoleContext` seeds `role` from it once per account per page load. A switch after
    that stands until a reload.
  - `vendorRegistered` is `vendor_profiles.onboarding_complete` alone (Mitra's call).
    localStorage holds only a per-account hint until that read returns.
  - `useSwitchRole` is the one place that decides where a switch goes, and both directions
    need a completed registration.
    - Buyer → Seller goes through `/onboarding` unless registered.
    - Seller → Buyer is only for a registered seller (Mitra, 2026-09-25, MPF-22:
      onboarding collects everything the buyer side needs). Anyone else goes to
      `/onboarding` with "Finish your seller registration to use the buyer side".
- **Search ranking happens in ONE place: `match_products`.** Keyword rank and vector rank
  are fused with RRF (k = 60, the paper's constant, deliberately untuned), and the vendor's
  paid `search_boost_tier` is applied as a multiplication **after** fusion — bounded at
  1 + 4×0.05 = 1.20, so it can reorder near-neighbours but cannot lift an irrelevant listing
  over a relevant one. Never reintroduce a client-side sort over search results: the browser
  cannot see relevance, so any re-sort silently discards the ranking it was given. (The
  browse feeds order by boost in `feed_products()` — a different surface with nothing to
  rank against.)
  **A seller is found by its brand name** (Mitra, 2026-12-17; migration `20261217140000`): `match_products` fuses a
  third list, the live listings of sellers whose name matches the phrase (whole brand ×2, a brand word start ×1), so
  the results and the Brands tab show the seller. A listing's own text still never holds the brand.
  `documentation/search.md` §5.2; tests `scripts/search/brand-search.sql`.
  The names are looked up through an index (`brand_search_keys()`, migration `20261217150000`), never read one by one
  per search; a seller's save computes the keys, so both key functions stay executable by `authenticated`.
- **No fabricated data on the search surfaces, ever again.** Search.tsx and SearchResults.tsx
  previously shipped invented search volumes, **real trademarked brands (H&M, Zara, Levi's)
  that are not vendors here**, invented follower counts, a "Popular keywords" list stamped
  with today's date implying a trending job that did not exist, a "Sponsored" rail of fake
  listings priced in USD, and a 15-item picsum product pool rendered whenever the catalogue
  was empty. All removed. Every number on those pages is now counted from a real row, and an
  empty catalogue renders empty (see "No mock data in production").
- **A degraded search must admit it.** When a query has no cached embedding the results are
  keyword-only, and the footer says `· keyword match only`. Loading / empty / results stay
  three distinct states — a failed fetch used to render eight placeholder products and pass
  for a populated catalogue.
- **No fabricated data on a vendor's own storefront, either (2026-09-08).** The same rule as
  the search surfaces, applied to `/my-store`, `/business-profile` and their siblings. Removed:
  a `picsum.photos` avatar and the words "business name" in the store header, six **Korean
  fashion brand logos** (chuu, cherrykoko, brandi, stylenanda, styleonme, hotping) rendered as
  the vendor's own categories, six invented products under a "Caramel Fashion / 3,538"
  heading, five invented videos, four invented "recommendations" behind a grid that persisted
  nothing, two invented catalogue PDFs, a fake PAN (`ABCPR1234D`), a fake turnover
  (`Rs 2 - 5 Cr`), `"1 Year"` as member-since, `7,333` followers — and an **80/5/0/0/15 star
  breakdown shown to vendors with no reviews**, which is a fabricated reputation on a person's
  own profile. An empty vendor now renders empty states with a CTA. Loading renders skeletons,
  never a placeholder number.
- **A product page renders its own row and nothing else (2026-09-11).** `/product/:id` used to
  spread the real listing over a hardcoded demo product, so every field the row did not set was
  inherited fiction — GOTS/OEKO-TEX certification and a 4-hour response time on every live
  listing, four invented named reviewers on any product without reviews. There is no template
  now, and none may be reintroduced "for fields we don't store yet": a field with no column is
  not rendered, and an empty one says "not specified". **Never display `rating_avg` or
  `reviews_count` from `products` or `vendor_profiles` as a rating** — on seeded rows they are
  fiction (23 of 26 live listings; one vendor claims 4,800 reviews with zero rows). Derive
  ratings from `product_reviews` / `reviews`. `products.sold_count` has no writer at all.
- **No invented endorsements on marketing pages (2026-09-11).** The landing page carried a
  five-star testimonial attributed to a named founder of a named brand, with a stock headshot —
  none of it real. A testimonial, logo wall, customer count or quote goes on a public page only
  when a real, consenting customer supplied it; rewording an invented quote does not make it
  real. Same rule for imagery: nothing hotlinked from a placeholder service, and an image the
  project does not own is replaced with nothing, not with another placeholder.
  No exceptions remain: the "Success Stories" carousel on `/advertisements` (six invented advertisers,
  "5.9 Lakh+ Advertisers"), kept by Mitra's decision on 2026-10-18, was replaced with "How Advertising Works" on
  2026-11-14, when Mitra chose "Replace with honest copy" for every invented claim (2026-11-05). The seller landing
  page, Cosora Studio and `/dashboard` went the same day.
- **Curated is not trending (2026-09-11).** A surface that shows hand-picked content must say so
  ("curated", "suggested") and must not print numbers that imply measurement — search growth,
  "top sellers", trend deltas — unless a real data source produces them. `/home/trends` carried
  invented "↑ 800%" keyword growth and a "Top Brands" list of brands that do not exist; both are
  gone, and the page is labelled "Curated trend picks" until a real trends job exists.
- **A registration that was not saved must never look like one that was.** `/onboarding`'s
  submit used to show "Welcome to Cosora" unconditionally — a signed-out vendor completed
  eight steps and wrote nothing anywhere. A missing session or a failed write now blocks on
  the final step with the form intact. Corollary: never persist a `blob:` URL. Three of these
  steps stored `URL.createObjectURL()` results, which are alive only in the tab that made
  them, so `vendor_documents.file_url` was always null and `office_photos` always empty.
- **The app never claims to have verified something it cannot verify.** There is no PAN
  lookup wired to this project, so onboarding does a **format** check and reports "Format
  looks right" (it said "Submitted for review" until 2026-11-13, when nothing had been sent
  yet); `vendor_documents.verified` is flipped by an admin and by nothing in the
  client. A green "Verified" tick derived from a regex and a `setTimeout` is the app vouching
  for a document nobody has looked at. Same rule retired the OTP modal's `482931` auto-fill.
- **A vendor sees exactly the trust seal buyers see.** `/business-profile` gates TrustedSEAL
  on `trustSealFromParts()` — the same helper `/vendor/:id` and every product card use. It
  used to render unconditionally, so every vendor believed they were verified, including the
  ones buyers see no seal for. Unverified vendors get a "Get verified" chip pointing at
  `/advertisements`, where the seal is actually sold.
- **A "share this" link must point at the surface the recipient needs.** The vendor review
  link shared `${origin}/reviews` — the *vendor's own dashboard* — so a buyer who followed it
  landed on their own empty seller page. It is `${origin}/vendor/:id`, where a working review
  modal already exists. Relatedly: a `<QrCode>` lucide icon is a *picture* of a QR code and
  does not scan; if a QR is shown, generate a real one.
- **Identity documents go in a PRIVATE bucket, and the code enforces it (2026-09-08).** KYC
  scans live in `business-docs`, never `product-images`. `assertKycBucket()` runs at the top
  of every function that touches a `/kyc/` path and throws otherwise; a private bucket has no
  public URL, so reads are 5-minute signed URLs minted **on demand for the one document being
  opened**. The `${vendorId}/kyc/…` prefix is load-bearing —
  `business_docs_owner_select` keys on `foldername(name)[1]`. Never call `getPublicUrl()` on a
  private bucket: it returns a string that 400s, which reads as success.
- **A vendor must never be able to mark themselves verified.** `vendor_documents_all` was one
  `ALL` policy with `vendor_id = auth.uid() OR is_admin()` (split per command in admin completion
  Phase 12), which let a vendor `update … set
  verified = true` on their own KYC from the browser. The `vendor_documents_guard_review`
  trigger refuses the four review columns to non-admins; `set_vendor_document_verified()` is
  the only writer. Before adding a self-service column to any table with a permissive `ALL`
  policy, ask what a client could set it to.
- **A KYC resubmission is a new row, through one helper** (Master Prompt 8, 2026-09-11).
  The guard above makes editing a reviewed row impossible for a vendor, so a replacement is a
  fresh INSERT, which the guard forces to unreviewed. Every writer of `vendor_documents` goes
  through `replaceVendorDocuments()`: insert the new rows, then delete the superseded ones by
  id, then remove their storage objects. One active document per type, no stranded scan, and
  never a moment with no row. The rejection is kept in the `kyc_rejected` notification, not
  in a dead row.
- **An identity document is uploaded when it is submitted, not when it is picked**
  (Master Prompt 8, 2026-09-11). `/onboarding` is reachable by buyers on purpose, so a
  pick-time upload put a PAN scan under an account with no vendor profile the moment a
  buyer chose a file, and abandoning left it there. Onboarding holds `File` objects and
  uploads at submit; a refused submit removes what it uploaded (`cleanupRegistrationUploads()`), but a submit whose
  answer was lost keeps them, because the registration may have been saved (2026-11-13); the daily sweep below removes
  them after 30 days. Any new identity-document input follows the same rule.
  **A rejected Aadhaar's file is deleted the moment it's rejected** (Mitra, 2026-12-06; `20261206130000`): the decision
  queues it in `admin.kyc_file_deletions`, clears `file_url` (the row keeps the reason) and calls
  registration-uploads-sweep, which deletes queued files at once. Other rejected documents keep their files.
- **Authorization for a moderation verdict goes INSIDE a SECURITY DEFINER function.** A
  client UPDATE that RLS denies matches zero rows and returns success. This repo has been
  bitten by that; `set_vendor_document_verified()` follows `set_account_status()` — same
  support/super_admin gate, raises on every failure path, and the admin UI's button is gated
  on the matching section so a disabled control is never the only defence.
- **A rejection needs a reason, and the person rejected has to see it.** The database refuses
  `set_vendor_document_verified(..., false, null)`. `/kyc` renders the note the way
  /upload-video renders a moderator's note on a rejected clip. Approving clears it.
- **Approving KYC does not grant the trust seal.** The seal has exactly three sources (admin
  flag, active paid plan, ad purchase) and `sealSources()`/`trustSealFromParts()` enumerate
  them. KYC status is shown in the admin's verification card as CONTEXT for the human making
  the call — adding a fourth source silently would make that card stop describing what buyers
  see.
- **A signed contract is append-only.** `vendor_contracts` has select and insert policies and
  **no update or delete for anyone, admins included** — an editable contract is not evidence.
  It is written inside `submit_vendor_registration()` (2026-11-13; before that, `saveVendorOnboarding()` wrote it
  from the browser, and a failed write could leave a seller registered with no contract: one production seller is),
  in the same transaction that sets `onboarding_complete`, so for a new registration "registered but no contract on
  file" can't happen. A seller already in that state signs on `/kyc` (`sign_supplier_agreement()`).
  `agreement_version` comes from one constant that is rendered AND stored, so the record
  always names the wording the vendor actually read.
  **Version 2026-12-v2** (Mitra, 2026-12-17, "fix the wording of the agreement"; migration `20261217130000`): clause 1
  no longer says sellers accept "Cosora's commission and payment terms" (Cosora takes no commission, and registration's
  banner says "0% commission"); it names "the fees for the plans and services you buy from Cosora". Sellers who signed
  2026-09-v1 keep that record and aren't asked again. `submit_vendor_registration()` accepts both versions and stores
  the one the form showed; a new version changes `SUPPLIER_AGREEMENT_VERSION`, `REGISTRATION_AGREEMENT_VERSION` and
  both functions' `c_agreement` together.
- **RLS policies are not the whole story — check the foreign keys too.** `vendor_contracts`
  had no UPDATE or DELETE policy for anyone and was still destroyable: its `vendor_id` FK was
  `ON DELETE CASCADE` to `vendor_profiles`, whose `FOR ALL` policy let a vendor delete their
  own row, so a vendor could erase their own signed agreement from the browser. Now
  `ON DELETE RESTRICT` **and** an admin-only `vprofiles_delete`; both are load-bearing and
  neither may be relaxed alone. Before trusting "no delete policy" to protect a table, ask
  what cascades into it. Same lesson as the `vendor_documents` self-verify hole: an integrity
  guarantee is only as strong as the paths nobody checked.
- **One signature per (vendor, agreement version).** A retried onboarding submit used to sign a
  second permanent contract that nothing could remove. `trg_vendor_contracts_one_per_version`
  skips the duplicate. It is a trigger and not a UNIQUE constraint because one vendor
  deliberately retains two historical rows as the record of that bug — see
  `technicalimplementation.md` before "fixing" it into a constraint.
- **Deleting a row does not delete its storage object, and nothing cascades.** Every KYC
  re-submission used to strand the previous identity scan in the private bucket, referenced by
  nothing. Any code path — product OR test — that replaces a row holding a storage path must
  read the path first, delete the row, then remove the object, in that order.
- **Mobile + OTP is the primary sign-in and signup, and every code goes through ONE seam.**
  `src/lib/auth/otp.ts` (`sendOtp` / `verifyOtp`) is the only file allowed to call
  `supabase.auth.signInWithOtp` / `supabase.auth.verifyOtp`. Login.tsx and Register.tsx
  send, and `/auth/otp-verify` (OtpVerify.tsx) verifies. Email + password is no longer a
  user-facing sign-in; the dev demo switcher still uses it. **SMS delivery is not live**: the
  project has no SMS provider, so the send returns `phone_provider_disabled`. The seam maps that
  to `not_live`, and the code screen then says "No code was sent" and shows no expiry timer.
  That state is read from the server's answer, not from a flag. Never show "code sent", a timer
  or a "verified" tick unless the server accepted the send and the verify. Google and guest
  browsing are the working routes until then. The custom in-house OTP API plugs into
  `otp.ts` only: its TODO records the open choice between an Auth "Send SMS hook" (otp.ts
  unchanged) and API-side verification with an edge function minting the session.
  Onboarding's phone field is still a plain contact field.
- **Dummy OTP (Mitra, 2026-09-27): any 6 digits sign in while SMS isn't live.** When the send
  is refused, `sendOtp()` asks the `otp-dev-verify` edge function whether test mode is on and
  returns `test_mode`. The code screen then says no code was sent and any 6 digits work, and
  `verifyOtp()` takes the session from that function. It is a sign-in bypass by design
  (`securityflags.md`, 2026-09-27). It signs in only to accounts it created
  (`app_metadata.created_by`) and never to an admin. Don't widen it: it must never open a
  Google or email account by its number. Switch it off with the secret `OTP_DEV_BYPASS=off`,
  and delete it when real SMS works.
- **Email confirmation is ON, so a signup has no session.** `auth.signUp()` returns a user and
  `session: null`. Register.tsx therefore ends on a "check your email" screen rather than
  routing to a dashboard the account cannot load. `active_role` is carried in
  `raw_user_meta_data` and applied by `handle_new_user` **at signup**, because the client has
  no session to write it with — and a seller confirmed as a buyer is a bug you notice much
  later. That metadata is client-supplied, so the role is whitelisted to buyer/seller there.
  Admin status cannot be set from it at all: since admin-schema separation Phase 5c (2026-09-22)
  `profiles` has no admin column.

- **`admin.admin_users` is the ONLY source of truth for who is an admin and in what role
  (Phase 5c, 2026-09-22).** `profiles.is_admin` / `profiles.admin_role`, the profiles → admin_users
  mirror trigger (`admin.sync_from_profiles`) and the `profiles_admin_requires_role` CHECK are
  dropped. Do not reintroduce any of them.
  - Read: `is_admin()` / `admin_role()` for the caller (RLS, triggers, the main app's `isAdmin`);
    `admin_whoami()` for the panel's identity; `admin_status_of(uuid)` for service-role edge
    functions authorizing a decoded caller; `admin_list_admins()` for the roster.
  - Write: only `admin_grant` / `admin_set_role` / `admin_revoke` (super_admin or service_role;
    a manager for teammates in the team roles, below).
    They refuse (42501) to leave zero active super_admins; the escape hatch is SQL as postgres on
    `admin.admin_users`. Dev seed and cleanup scripts write that table directly.
  - `admin.shadow_admin_columns()` survives as a no-op: its profiles write is guarded by a
    column-exists check. `enforce_admin_grants()` now guards only `account_status`.
  - Embedding-health alerts go to the active `admin_users` rows.
  - **Manager** (`manager`, 2026-09-25) reads the Admin Log and, since 2026-09-26 (Mitra),
    manages the team: it adds, changes and removes teammates in the five **team roles**
    (`admin.is_team_role()`: product_moderator, vendor_ops, ads_moderator, finance_admin,
    support). It never grants Super admin or Manager, and never changes a super admin, another
    manager or itself. It grants only to an account that was never staff or held a team role: never back to a former
    super admin or manager (Mitra, 2026-11-29, `20261129140000`; `admin_search_candidates` hides them from a manager). Since 2026-10-07 (Mitra) it moderates **products** in full and edits the
    product moderation reasons; it sees no other moderation or commerce section. A super admin grants
    Manager on the Admins page.
    - The rule is in the database (migration `20260925210601`): `admin_set_role`,
      `admin_grant`, `admin_revoke` and `admin_search_candidates` admit a manager on those
      terms. `admin-invite` (v8) refuses anything else before creating an account or sending
      an email, then grants with the caller's token, so `admin_grant` decides.
    - **A new admin role is not a team role until it is added to `admin.is_team_role()` on
      purpose**, and to `TEAM_ROLES` in Cosora-Admin's `roles.ts` and in `admin-invite`.
- **Every admin change goes in the Admin Log, which is append-only** (MPF-26, 2026-09-25).
  - `admin.audit_log` is written by three things:
    - `trg_admin_audit`, on each table the admin panel writes;
    - `admin_audit_session()`, for panel sign-in and sign-out;
    - `admin_audit_record()`, service role only, for the invite and refund edge functions.
  - Only super_admin and manager read it (`admin_audit_log_list()`), and nobody updates or
    deletes a row.
  - **A new table the admin panel writes gets `trg_admin_audit`**
    (`admin.audit_row_change('<owner column>')`). A new edge function that writes with the
    service-role key for an admin calls `admin_audit_record()`. Otherwise its changes never
    reach the log.
  - **A seller's private fields are logged as `[hidden]`** (Mitra, 2026-11-29, `20261129140000`): the eight that
    `admin_vendor_private()` guards. The log says who changed which field and when, never the value. A new private
    column goes on that list in `admin.audit_row_change()`.
  - Counters and derived columns are left out (views, impressions, clicks, likes, ratings,
    embeddings, search text, `updated_at`). A new counter column goes on that list in
    `admin.audit_row_change()`, or an admin browsing the site shows up as changing rows.
  - **Staff are told what is recorded, and the wording must stay true** (2026-10-11). Cosora-Admin's sign-in page
    and "Choose your password" show `ACTIVITY_NOTICE` (`src/lib/activityNotice.ts` in that repo). It claims sign-ins,
    changes, invites, refunds and revealed phone numbers, and nothing else. Anything that changes what the Admin Log
    records (Mitra's per-admin tracking of pages visited and records opened, a retention prune) updates that text in
    the same release.

- **An admin's writes follow the admin's role in the database** (admin completion Phase 1,
  2026-09-27). `roles.ts` in Cosora-Admin only hides buttons; the policies and triggers decide.
  Mechanism: `technicalimplementation.md` → "Admin write model".
  - **A write policy's admin arm names its roles:** `is_admin() and admin_role() = any (...)`.
    A bare `is_admin()` is for admin READ policies only.
  - **Admins change a campaign only through the review RPCs.** `advertisements` has no admin
    write arm, so every admin decision lands in `admin.ad_review_log`. Nobody deletes a
    reviewed campaign through the API, admins included.
  - **Impressions and clicks** are moved only by `ad_impression()`/`ad_click()`. No client sets
    them, not even the campaign's owner.
  - **A moderator changes a listing's or video's `status` and `rejection_reason`, nothing
    else.** Its content is the vendor's.
  - **A rejection needs a reason** in the database, not just in the panel's textarea.
  - **`vendor_profiles` admin columns** belong to fixed roles:
    - `is_verified`: super_admin, vendor_ops;
    - `plan_id`/`plan_expires_at`: super_admin, finance_admin;
    - `ad_verified_until`: super_admin.
    - A plan change belongs to the subscription system and finance, not to vendor ops.
  - **Account status:** no admin changes their own account's status, and only a super admin
    changes another admin's.
  - **The admin roster** (`admin_list_admins()`) is for super admins and managers.
  - **A chat flag pattern that matches ordinary messages is refused** (Phase 1c,
    `admin.flag_pattern_breadth_problem`). One `.*` would lock every chat on the platform.
  - **New public tables:** anon and authenticated get no TRUNCATE, TRIGGER or REFERENCES
    (default privileges, for tables created by postgres).
  - **An admin action that has to say why records it in the Admin Log.** The RPC sets the
    transaction-local `cosora.audit_reason`, and `audit_row_change()` copies it onto every
    audited row (`admin.audit_log.reason`). Plan changes and cancels do this. A new
    reason-bearing admin RPC should too.
  - **Ad moderation reasons are one list, `admin.ad_reason_codes`.** Both ad screens read it,
    and the vendor reads the label. Add a reason there, never as a UI constant.
  - **An admin's plan change or cancel goes through `admin_subscription_change_plan()` /
    `admin_subscription_cancel()`.** Never write `vendor_subscriptions` directly: the cached
    `vendor_profiles.plan_id`/`plan_expires_at` must move with it.
  - **The payments ledger is `admin.payment_entries`** (admin completion Phase 5,
    `20260928043917`), read through `admin_payments_ledger()` / `admin_payments_summary()`.
    - Every amount is converted to paise there, once.
    - A new table that records money becomes one more branch of that view, with the same
      columns and status vocabulary. Don't add a second ledger in a page.
    - The summary's paid totals must keep matching `admin_report_summary()`; harness `09`
      checks it.
  - **Customers is `admin.customer_summary`** (admin completion Phase 6, `20260928070410`), a
    materialized view; `admin_customer_refresh()` says when it was built (it no longer rebuilds).
    - Rebuilt by the job `customer-summary-refresh` every 10 minutes since Medium batch 2 (Mitra, 2026-11-22).
    - Segments live in `admin.customer_rows` and are computed at read time. Change a rule
      there and in Cosora-Admin's `lib/customers.ts` together.
    - Active Cosora staff (`admin.admin_users`) aren't customers.
  - **Leads is `admin.lead_rows`** (admin completion Phase 7, `20260928071643`): the one
    definition of an RFQ's stage (removed, won, closed, quoted, new, unanswered, overdue at
    48 hours; `removed` is checked first, RFQ/leads R3). A page or report that needs a stage
    reads it, never its own copy of the rules.
  - **Live Activity is `admin_live_activity()`** (admin completion Phase 8, `20260928145827`),
    computed from `engagement_events` on each call. A search shows only once at least 3
    different visitors made it in the window, the same floor as `vendor_buyer_geography`: it
    is a privacy rule, so changing it is a policy decision.
  - **Site content is `public.site_banners` and `public.site_theme`** (admin completion Phase 9,
    `20260928195051`), written only through the super-admin `admin_site_*` RPCs. Banners are for the
    vendor dashboard only (Mitra: none on the buyer side). A banner's destination is a path on Cosora
    and its image is in `site-content/banners/`; the theme keeps its contrast floors. The rules live
    in the tables and the RPCs, and the buyer app checks them again.
  - **Discount codes are `admin.discount_codes`** (admin completion Phase 10, `20260929080502`),
    managed through the `admin_discount_*` RPCs by super_admin and finance_admin. Uses are counted from
    `admin.discount_redemptions`, never kept as a counter. Once a code has a confirmed use, its text, discount
    and target are fixed; make a new code instead.
  - **A policy checks the caller once per query** (admin completion Phase 12, `20261002072403`). Write
    `(select auth.uid())`, `(select public.is_admin())`, `(select public.admin_role())` and
    `(select public.account_is_active((select auth.uid())))`, never the bare call: the bare form runs per row,
    and the three definer helpers are a table lookup each time. Helpers that take the row (`owns_product(product_id)`,
    `owns_rfq(rfq_id)`, `is_conversation_member(conversation_id)`) stay per row. Give each command its own policy;
    a FOR ALL policy beside a SELECT policy makes every read evaluate both. The migration's self-check is the test
    to copy, and `scripts/admin-completion/16_rls_equivalence.sql` proves a rewrite changes nobody's access.
  - **Admin reads name their roles too** (admin completion Phase 11, `20261002064904`, applied
    2026-10-02). The read policies on `vendor_documents`, `vendor_contracts`, `subscription_invoices`,
    `vendor_subscriptions`, `ad_orders`, `certificate_orders` and `engagement_events` admit only the roles whose
    Cosora-Admin section reads them (`technicalimplementation.md` → "Admin write model" → Reads). Since 2026-11-29
    (Mitra, "Narrow them now"; `20261129140000`) so do `products`, `product_images`, `product_videos`, `catalogues`,
    `advertisements`, `rfqs`, `quotes` and `calls` (the roles are in `documentation/low-flags-plan-2026-11-29.md`). A new admin page
    that selects one of them directly needs those roles, or a definer RPC with its own check. A trigger that a
    moderator's write fires reads what it needs through a definer helper, as the plan-cap triggers read the plan
    through `vendor_cap_plan()`.

- **The email-confirmation link is the primary signup path, and it has to FINISH the signup.**
  `handle_new_user()` writes exactly email, full_name, phone and active_role — nothing else.
  The brand name (seller) or company (buyer) typed at signup lives only in
  `raw_user_meta_data` until `applyPendingSignupProfile()` moves it, and that write needs a
  session, which a confirmation-gated signup does not have until the link is clicked.
  `AuthCallback.tsx` is where that session first exists, so it must call it — and for the
  whole of the trust-and-auth pass it did not, so every user who confirmed by email
  silently lost the name. `applyPendingSignupProfile` now has three call sites
  (Register, Login, AuthCallback) and is awaited before the redirect. **A signup fix is
  proved by the column, not by where the page redirected to.**
- **One profile score: one formula, written only by the database (since 2026-10-22).**
  `vendor_profile_score_of()` computes `vendor_profiles.profile_score` and the trigger
  `trg_vendor_profiles_zz_profile_score` replaces any value a client sends; listings and quotes rescore
  through `admin.vendor_score_refresh()`. `calculateProfileScore()` (with `profileScoreInputFrom()` and
  `PROFILE_SCORE_COLUMNS`) is the dashboard's display of the same fifteen checks (`PROFILE_SCORE_WEIGHTS`), and must
  stay point-for-point equal to the SQL. Before 2026-10-22 the browser wrote it (`syncProfileScore`, removed), and
  before that onboarding carried a second formula: same column, two authors, whichever ran last won.
- **Every ranking is described in `documentation/ranking.md`; change it in the same commit as the ranking (2026-11-15).**
  Rules that hold across them: only live listings are ranked, and definer functions filter on that themselves; paid
  plan goes first in seller lists and lead alerts, never in a buyer's own quotes or a seller's lead feed; Standing is
  never handed to a client (a fraud finding halves it); Fit reads a seller's location as it was when the lead was
  posted (a buyer's state is private); seeded `rating_avg` and `sold_count` never rank a seller; a test that changes a
  ranking input calls `admin.refresh_vendor_standing()` (Standing is kept by an hourly job).
- **Cosora is a brand of Fearce Textiles Private Limited, and every page says so the same way** (Mitra, 2026-11-24;
  `documentation/company-disclosure-plan-2026-11-24.md`; migration `20261124100000`). Meta checks the brand against
  the company, so the name, registered address, CIN and phone are one copy: `src/lib/company.ts` (the Journal keeps the
  same values in `cosora-blogs/src/lib/site.ts`; `support_settings` holds the email and phone). Never retype one.
  - `<LegalFooter>` (the copyright line, About / Contact / Privacy / Terms / Refund, the registered office and CIN) is on
    every public page: Landing, the seller landing page, Contact, Privacy, Terms, Refund, Grievance and Help. A new
    public page adds it. `/contact`, `/refund-policy` and `/grievance` (Ishani Banerjee, named 2026-11-24) are public.
  - **The legal texts are English in every language**: the Privacy Policy (`src/data/privacyPolicy.ts`), the Refund
    Policy (`src/data/refundPolicy.ts`), the buyer Terms (`src/data/terms.ts`, accepted by version) and the company
    facts, as the Supplier Agreement is. They render with `data-no-translate` and the i18n check skips those files.
    `[PLACEHOLDER: …]` in them is highlighted on the page until Mitra gives the value.
  - **Account, order and message records are kept 2 years** (Mitra, 2026-12-21): account and order data for 2 years after the
    account closes, message logs for 2 years after each message. Invoices, payment records and accounts stay as long as
    tax and company law requires (72 months under GST, 8 financial years for a company): never delete them on the 2-year rule.
    Nothing deletes by this rule yet (todo.md).
  - **Marketing consent is its own record, apart from `contact_consent`** (consent to service messages). Offers by
    WhatsApp and email need a yes in `marketing_consent`, given through `set_marketing_consent()` (sources signup,
    checkout, settings; the server takes the address and the words shown); `admin.marketing_consent_log` keeps every
    change as proof. The boxes (`<MarketingOptIn>`) are never ticked for you
    (one exception, Mitra's decision of 2026-12-09: seller registration starts them and Cosora's WhatsApp updates ticked;
    accepted risk in `securityflags.md`), an unticked box never withdraws a yes,
    and withdrawing is a switch in settings (`<MarketingConsentSwitches>`), saved at once. A deleted account's consent
    goes and its log keeps no address. Anything that sends marketing reads `marketing_consent` first, and honours
    WhatsApp's "Stop promotions" / STOP and an unsubscribe link in email: none of that is built yet, and nothing sends
    marketing today.
  - The pages say what Cosora really sends (Mitra, 2026-11-24): codes, updates on requirements, quotes and leads,
    receipts and invoices, account and security alerts. Cosora sells and ships no goods, so never "order confirmations"
    or "delivery updates". The sign-in code goes by SMS today; Register says "by SMS or WhatsApp". Email is Resend.
- **Every notice kind the database writes has somewhere to go** (2026-11-17, SH-034). `notificationKindMeta()` in
  `src/lib/notificationsStore.ts` (the `ad_` and `certificate_` families by prefix); a kind with nowhere in this app
  (`billing_incident`, admin-only) has `href: null` and no action. A new `notify(…, '<kind>'` adds its entry, or
  `node scripts/notification-kinds-check.mjs` fails.
- **Each side reads its own notices** (Mitra, 2026-12-02; migrations `20261202120000`, `20261202120100`).
  - `notifications.audience` is buyer, seller, account (both) or staff (neither marketplace bell: embedding-pipeline
    and billing alerts, which staff read in Cosora-Admin). `admin.notification_audience()` is the server's one map; a
    new kind is added there and in `KIND_META` with the same audience, or `notification-kinds-check.mjs` fails.
  - Buyers are told about: a seller's quote or revision, a seller's chat message, a reply to their review, a
    requirement closing within a day, and new listings from followed sellers (daily). Written only through
    `admin.notify_activity()` behind the `buyer_activity_notices` switch (on for everyone since 2026-12-03, Mitra: "turn
    it on and release"): one open notice per subject, at most 20 new
    ones per sender and recipient a day, none across a block, never a message body or a price. A trigger that notifies
    must never fail the write that fires it (`admin.notify_failures`).
- **Pages don't zoom or slide sideways** (Mitra, 2026-12-02). The viewport has `maximum-scale=1` (iPhone's deliberate
  pinch can't be turned off) and `html, body` clip sideways overflow as a net only. A swipeable stage uses `onPan`,
  never `drag="x"`. Fields are 16 px on touch screens. Product photos are zoomed in `<PhotoViewer>`. Check a new page
  with `tests/local/overflow-sweep.spec.ts` (phone sizes need `isMobile`; the spec turns the clip net off).
- **A dialog on a phone is a bottom sheet** (Mitra, 2026-12-02): use `<PhoneSheet>`
  (`components/buyer/PhoneSheet.tsx`), which is a drawer on phones and touch tablets and a centred dialog on desktop.
  Don't restyle a shadcn `Dialog` with `max-md:` classes. A confirm may stay centred.
- **A seller card in search shows only counted facts** (2026-12-02; `search_brand_cards()`, `20261202140000`):
  followers from `follows`, rating only from `reviews` rows, live listings from `products`. Never
  `followers_count` or `rating_avg` from `vendor_profiles`.
- **A seller's contact fields are checked like registration's, in the sheet and the database** (2026-11-17, SH-041–043;
  `20261117100000`). The Contact Details sheet saves only changed fields (`contactChanges`), refuses to edit over a
  failed read, and outside India takes a typed region; `checkContactChanges` normalises a phone to E.164 and a website to
  https://; `trg_vendor_profiles_contact_checks` judges a browser's new or changed value only.
- **Social links: each box takes its own platform, and buyers see them** (Mitra, 2026-11-17, SH-044). `src/lib/socialLinks.ts`
  (at most 3 per platform); the store shows them as "Find us online" behind the same contact gate as the website.
- **Seller Analytics never names a visitor** (Mitra, 2026-11-17, "3-person floor"; SH-077). It reads
  `vendor_engagement_events()`: a visitor key salted per answer, and a search term only once 3 different **signed-in**
  visitors used it, never the seller or Cosora staff (`20261117110100`, after the push security review: a guest is a
  session id a script can invent). Browser roles can't read `engagement_events.viewer_id`, `session_id` or
  `query_text` (`20261117100300`).
- **Seller Analytics counts buyers, and its funnel counts what a seller could quote on** (2026-12-12; migration
  `20261212100000`, `documentation/analytics-test-plan-2026-12-12.md`). `log_engagement_event()` records nothing a seller
  does about their own business, and `vendor_engagement_summary`, `vendor_buyer_geography` and the daily rollup leave out
  what was recorded before; Button Performance shows buyers' buttons only (Message, View Reviews, Call Now). Lead to Order
  reads `vendor_lead_funnel()` (every requirement quotable when it was posted, closed and lapsed ones included), never
  `rfqs` through `rfqs_select`, which hides a requirement once it lapses. Day axes are India days. A repeat buyer got in
  touch on more than one India day. Sources: the store page records a store visit; ad surfaces mark 'ad', search results
  'organic_search' (no words typed: 'category_browse'), For You and "You might also like" 'recommendation', a visit's first
  page from another site 'external'. Tests: `tests/local/analytics-synthetic.spec.ts` (synthetic seller, removed after the
  run) and `node scripts/analytics-check.mjs`.
- **Raw visits and clicks are kept 90 days; older days are daily totals** (Mitra, 2026-12-05, "90 days + daily totals";
  review AR2-H2; migration `20261205110000`). `engagement_events` grows by every view, search impression and click, so
  the job `engagement-retention` (03:15 India time) rolls each finished India day into `admin.engagement_daily` /
  `engagement_daily_reach` and then deletes raw rows before the window (`admin.engagement_raw_days()`), only days
  already rolled up.
  - Seller Analytics reads `vendor_engagement_summary(p_days)`, counted in the database; never download event rows to
    count them in a browser (the API returns at most 1,000 rows). Past 90 days its visitors add up each day's visitors
    (`visitors_include_daily_totals`, and the card says so), and a search term is kept for a day only when 3 different
    signed-in visitors used it that day.
  - A new reader of `engagement_events` looks back at most 90 days, or reads the daily totals. A new figure that the
    totals can't give needs a new totals column before older days can show it.
- **Upload's steps are history entries, and a new listing's typed answers are kept in the tab** (2026-11-17, SH-054–061).
  Only the name is needed to go on, and a photo to publish (2026-12-20, "A product needs a photo and a name"); photos are JPEG,
  PNG or WebP, shrunk to 1600 px and uploaded before the listing row (removed again on failure); a blank MOQ stays blank
  ("Not specified", never "2"); at the plan's limit the form stays and offers the draft.
- **A listing's photos and PDFs follow its review** (2026-11-17, SH-056–057; `20261117100100`): a seller's PDF change sends a
  live listing back to review like a photo change; only super admins and product moderators may change them as staff,
  and that goes in the Admin Log.
- **The Trusted Seal and the Verified Certificate are bought on their own, on any plan** (Mitra, 2026-11-17, "Sell them to
  Free sellers"; SH-093). "Get verified" on /advertisements; a registered seller, Free included. The server fixes such an
  order (`verificationSpec()` in `_shared/adPricing.ts`, mirrored in `src/lib/adPricing.ts`): no listing, no targeting,
  `VERIFICATION_DAYS` (seal 30, certificate 365, the certificate carrying the badge), and `adReach()` doesn't apply the
  plan's ad reach to it. Approval still grants the badge; a plan that includes the seal shows "Included".
- **A paid ad campaign needs the seller's identity document approved** (Mitra, 2026-12-07; `20261207120000`): the PAN
  in India, the owner's passport or national ID outside India, while the `ad_campaign_kyc` switch lists the seller (on for everyone since 2026-12-07).
  `public.ad_campaign_kyc_ok()` is the rule and `checkAdOrder()` asks it before money moves; the seal and the
  certificate on their own aren't gated. The ad wizard stays as it is.
- **"% OFF" on an ad comes from the listing's own prices, never from the seller** (Mitra, 2026-12-07): Sale's rail
  badges a promoted listing that `feed_products(p_on_sale)` counts as discounted, as the Sale cards do.
- **System alerts go to the staff ticked on Cosora-Admin › Admins** (Mitra, 2026-12-07; `20261207100000`), every
  super admin while nobody is: a notice above every Cosora-Admin page and an email through the outbox
  (`admin.system_alert_send()`). A new alert for staff sends through it.
- **Only ad types a buyer can see, or the Cosora team does by hand, are sold** (2026-11-17, SH-094; manual types Mitra,
  2026-11-17): `sellableAdTypes()` (src/lib/adSlots.ts: a slot that isn't deferred, the badge, the certificate,
  `MANUAL_AD_TYPES`) and `SELLABLE_AD_TYPES` on the server, held equal by `scripts/seller-medium-fixes-check.mjs`. The
  website and mobile banners and their Web & Mobile Combo stay unsold. A new slot makes its types sellable in both. Every ad order passes
  `checkAdOrder()` (`_shared/adOrderChecks.ts`) before money moves: registered seller, sellable types, own live listings.
- **Facebook & Instagram, Google Product, Social Media Combo and Direct Broadcast are done by hand** (Mitra, 2026-11-17,
  "those ads will go to the admin dashboard as they will be done manually"; migration `20261117120000`). They have no
  slot in the app (`MANUAL_AD_TYPES`; they stay in `UNPLACED_AD_TYPES`). The builder tags them and says so when one is
  picked. Once approved, a campaign holding one is listed in Cosora-Admin › Ads › Manual work
  (`admin_ad_manual_list()`), and an ads writer marks it done with `admin_ad_manual_done()` (only after approval).
  Marking it done notifies the seller (`ad_manual_done`), and Your Campaigns shows the date (`my_ad_manual_work()`).
  A new type done by hand goes in `MANUAL_AD_TYPES`, `admin.manual_ad_types()` and the admin view's labels together.
  **Direct Broadcast is bought by the message** (Mitra, 2026-11-17): ₹15 × messages (10–10,000) × listings, never × days;
  `clampMessages()` / `withMessages()` in both pricing copies, and the count paid for is `ad_orders.spec.messages`
  (stored by `razorpay-create-order`, read by `admin.ad_broadcast_messages()`).
- **On-screen Back is `useStepBack(fallback)`, never `navigate(-1)`** (2026-11-17, SH-052, SH-070, SH-074): opened from
  a link or a new tab there is no in-app history, and `navigate(-1)` left the site.
  - It decides by React Router's history index (`history.state.idx > 0`), never the location key or
    `window.history.length` (2026-11-18 review, H-08/H-09): a `<Navigate replace>` on the first page gives the entry a
    real key while it is still the first, and `history.length` counts other sites' entries. A shared page's fallback is
    the side's home, `useHomePath()` (`/seller-home` or `/home/new-arrivals`); `/home` is only a Vercel redirect, and
    inside the app it is the 404 page.
- **Service Vendors and Freelancers are sample profiles** (Mitra, 2026-11-18, "Keep, remove fakes"; review H-13). They are
  data in the app (`serviceVendorsData.ts`, `freelancersData.ts`), not accounts: no rating, review count, review form,
  "online" dot, Save, Chat or Call (Call dialled a generated real-format number). `<SampleProfilesNotice>` and
  `<SampleTag>` say so on every list and profile, and the pages stay out of the search-engine sitemap. A real provider is
  an account with a store page, not a row in those files.
- **Search Results' filters are the questions its results answer** (2026-12-05; `src/lib/searchFacets.ts`). A facet
  shows only when a result carries a value for it, an option only when a result has it (with the count it leaves), and
  never a filter that can't narrow. A category's own questions come from `products.attributes`, labelled and ordered by
  the listing form (`useVocabulary()`), for the categories picked, else the category the search names, else the exact category the ranked results lean to
  (products before services). Never
  a facet without a value behind it (the old `hashPick` facets narrowed by a hash of the id). Gender is the column plus
  the apparel form's `apparelGender` answers (Upload fills the column from them, `src/lib/apparelGender.ts`); MOQ is
  filtered per unit (`unitKey()` in `src/lib/moq.ts`), never across pieces, metres and kg. A question buyers would filter on is a
  choice (a typed one gets a choice beside it, `20261205180000`: a key and kind never change); a question the categories in
  view ask differently is one filter per category. A new filterable column
  gets its line in `COLUMN_FACETS` and `facetValues()`; run `node scripts/search-facets-check.mjs`.
- **A page's filters live in its address** (2026-11-19, review M-30): `useUrlState()` / `useUrlFlag()`
  (`src/hooks/useUrlState.ts`) replace the entry, never push one, so Back to the page brings the filters back and Back
  still leaves it. Following, Sale, Search Results (tab, sort, facet picks as `?f=`, written 300 ms after the last
  change) and the seller page use it. A new page's filters do too. A new page opens at its top
  (`<ScrollToTopOnNavigate>`); Back and Forward keep the browser's restore.
- **Hide on Following is a saved mute; Save on a seller's page is a saved seller** (Mitra, 2026-11-19, review M-08,
  M-16; migration `20261119100000`). `follows.hidden_at` (browsers may update that column only): still followed, out
  of the Following feed, listed in View All with Unhide. `saved_vendors` (own rows) is My Saves › Sellers, apart from
  Follow; it is in the data export and `anonymize_account()` deletes it. Following reads `my_followed_brands()` (counts,
  seal parts, hidden flag in one call). Search Results has no Save search.
- **Back closes what is open over a page** (2026-11-19, review M-29): `useBackCloses()` / `useOverlayState()` /
  `<BackDropdownMenu>` (`src/hooks/useBackCloses.ts`). Each overlay's history entry names its owner, a close pops it once,
  and an overlay opened in the same moment waits for that pop. An address change made while an overlay is open is written
  on the page's entry once the overlay's is gone (`afterOverlay()`; `useUrlState` does this). A new sheet, dialog or menu
  over a buyer page uses one of them. A multi-step page keeps its step in the address, one entry per step
  (`useStepParam()`).
- **Every buyer page has the sign-up gate and the side switch** (2026-11-19, review M-01, M-12, M-13): BuyerShell, or
  `<BuyerFrame>` for a page with its own frame. Seller pages draw the seller frame whatever the account's side
  (`<DisplaySide>`, `useDisplayRole()`).
- **The database checks the buyer Terms too** (Mitra, 2026-11-19, review M-61; `20261119110000`): while
  `buyer_signup_required` is on, `admin.enforce_buyer_terms()` refuses `rfq_submissions`, `rfqs`, `conversations`,
  `messages` and the three review tables to an account that isn't onboarded with a Terms record; sellers (registered,
  exempt, pending) and staff aren't caught, and a seller who submitted a registration may still send messages. A new table a buyer
  writes to as a buyer gets the same trigger.
- **Sign-in returns a buyer to where it was asked** (Mitra, 2026-11-19, review M-59): `<ReturnToTracker>` remembers the
  page a link, prompt or the gate left for sign-in, and `landingFor()` (`src/lib/returnTo.ts`) is used where a buyer
  lands (`finishAuthFlow`, AuthCallback, Welcome). Sellers still land on Seller Home. Sign-in itself is unchanged.
- **A seller who picked Seller by mistake can be a buyer again** (Mitra, 2026-11-19, review M-60): until a registration
  is submitted, /onboarding offers "I'm a buyer, not a seller".
- **A buyer's profile phone is what a seller dials, so it is E.164** (2026-11-19, review M-47): `normalizeContactPhone()`
  (`src/lib/contactPhone.ts`: a 10-digit Indian mobile, or a +country number) before it is saved, and
  `admin.profiles_phone_check` for a browser's new or changed value. Only a changed number is checked.
- **A buyer's web links reach a seller only through the buyer card** (Mitra, 2026-11-19, review M-50):
  `chat_buyer_social()`, under `chat_buyer_card()`'s rule; only http(s) addresses. Social links are saved as addresses
  (an @handle becomes its platform's).
- **An open chat follows the hub** (2026-11-19, review M-44, M-45): with `live_updates_hub` on, a "chat" event refreshes
  the chat list and the open thread's newest page; the thread opens no postgres_changes channel then.
- **Seller Home's banners are text the app draws** (2026-11-19, review M-70, M-71): no picture with words baked in (they
  promised "0% commission", "only 10 minutes", "proven strategies", and one showed another marketplace's app).

  The registration's first banner says "Get started, it takes only 10 minutes" and "0% commission, get sales across the
  globe." by Mitra's word (2026-12-17, sent as a picture); it was "Register your business on Cosora" before.
- **A product view is queued, and counted every minute** (Mitra, 2026-11-19, review M-35, "Add the job";
  `20261120100000`). `increment_product_view()` keeps its daily dedupe and signed-out cap, then queues a row in
  `admin.product_view_queue`; the job `product-views-fold` adds the queue into `views_count`, recent demand and Standing's
  viewer ledger, and clears ledger days before yesterday. Counts lag by up to a minute; a test that reads them runs
  `admin.product_views_fold()` first. Nothing in a buyer's view writes `products`. A view of a listing deleted before the fold is taken off the queue uncounted
  (`20261121100000`): one such row used to fail the whole fold, every minute. A new queue folded by a job does the same.
- **An ad impression counts when the ad is on screen** (2026-11-20, review M-33): `ref={track(ad.adId)}` from
  `useAdImpressions()` (half the card visible, once per mount); `logAdImpression()` sends the ids together a second later
  through `ad_impressions()` (each campaign once per call, at most 48). A new ad surface uses the hook, never a mount effect.
- **Pages load as their own files** (2026-11-20, review M-34): a route in `App.tsx` is `lazyPage(() => import(…))`;
  `{ warm: "buyer" }` / `{ warm: "seller" }` fetches a common page of that side once the first page's files and data
  have arrived and the browser is idle, never on data saver, a slower-than-4G link or a low-memory phone. At most three
  pages per side, plus New Arrivals for buyers (buyer: ProductDetail, SearchResults, VendorProfile; seller: SellerHome,
  Products, Leads; speed plan 1.4, 2026-11-27): every warmed file costs every first visit. Sign-in pages and Not Found
  stay in the first script (D-7). Landing and New Arrivals are their own files since 2026-12-01: each route's HTML names
  its page's files (next rule). They carry `core: true`, so the core Hindi and Gujarati catalogues still cover them.
- **Each route has its own HTML file, written by the build** (phone speed, 2026-12-01; `scripts/route-pages.mjs`,
  `documentation/phone-speed-plan-2026-12-01.md`). It names the page's own files (`modulepreload`) and its first public
  reads. 18 public pages (`FIRST_SCREENS`) also carry their first screen, drawn from the app's own components.
  - `vercel.json` sends each route to `/app-pages/<route>.html` (`npm run routes:sync`). `dist/index.html` is Landing;
    `404.html` is the plain page. The build fails if a page can't be drawn, or a file or page is missing.
  - **The drawn first screen is for signed-out visitors in English, on the route it was drawn for.** The inline script
    in `index.html` hides it from everyone else. Its links work, but its fields and buttons can't be used or focused,
    because anything typed there would be lost. `<FirstScreenGone>` removes it in the same frame as the page appears,
    and an error message removes it too.
  - **Never draw a sign-in, sign-up or account page**, or anything from the database: a page that reads data shows its
    usual loading state. A page in `FIRST_SCREENS` must render in Node, so check `typeof window` before using the
    browser while a module loads or a page renders. `renderRoute()` and `startRouteReads()` in
    `src/entry-prerender.tsx` are for the build only.
  - The drawn page's own styles are inline (`scripts/lib/critical-css.mjs`). `main.tsx` applies the full stylesheet
    before the app renders.
  - The inline script's hash is in the CSP. After changing that script, build, run `npm run csp:sync`, and build again.
- **A route's first reads start in `prefetchRouteData()`, and the build copies them into its HTML** (phone speed,
  2026-12-01; `src/lib/routeData.ts`, `src/lib/earlyReads.ts`). Never write their addresses by hand. Each read must be
  the page's own query under its own key, so nothing is asked for twice. Except for the site settings, only reads on
  both edge-cache lists start from the HTML, and only for signed-out visitors. Search's follow-up reads are recorded
  through `CHAINS` in `route-pages.mjs`: if their order, group size or the field they use changes, change `CHAINS` too.
- **On the page Cosora was opened on, content doesn't start hidden** (phone speed, 2026-12-01). Give a page's entrance
  `initial={entrance()}`, or use `entrancesOn()` (`src/lib/entrance.ts`). An `initial` of `opacity: 0` on page content
  stays blank until the animation engine loads. Dialogs and menus opened by a tap may keep theirs. A CSS entrance on a
  drawn page also checks `entrancesPlayed()`, so it doesn't play twice.
- **A loading block and the content that replaces it, both animated, are keyed apart** (2026-12-14, seller phone
  sweep). `isLoading ? <motion.div variants={a}> : <motion.div variants={b}>` without keys is one element to React: when
  the data lands before the entrance has run, the content keeps the skeleton's hidden state (KYC's document list stayed
  at opacity 0 for good). Give each branch its own `key`. Seller pages are swept at 360 and 412 px for this, overflow,
  cut text and squashed icons (test.md 2026-12-14).
- **What's below the first screen of a long page waits for `useAfterFirstPaint(contentShown)`** (phone speed,
  2026-12-01; New Arrivals, search results, product and store pages). An effect that watches an element in that part
  needs its value as a dependency. **A "load more" marker waits for it too:** with only the first cards drawn, the
  marker is on screen, so desktop search showed 48 products instead of 24 and read a second page. Check exact counts,
  not "at least". It isn't a React transition on purpose: Chrome then downloads `loading="lazy"` images
  that aren't on the page yet (a product page's photos went from 167 to 290 KB). Splitting the first render with
  `startTransition` made New Arrivals paint later.
- **Code a tap opens loads on that tap** (phone speed, 2026-12-01). Dialogs and drawers on buyer pages come from
  `components/buyer/LazyModals.tsx`. Import `toast` from `@/lib/toast`, never from `sonner`: the toaster loads on the
  first message, tap or key press, or when the page is idle, and messages wait for it. On product pages, use
  `useCategoryVocabulary()` from `queries/categoryVocabulary.ts`; importing `attributeDefinitions` or `sellerCategories`
  directly adds 27 KB or more.
- **Use one number formatter for a list** (phone speed, 2026-12-01). `toLocaleString("en-IN")` can build a new one on
  every call: about 200 ms for 200 search results on a phone. Keep an `Intl.NumberFormat` outside the component.
- **Built files are cached for a year; the HTML never is** (speed plan 1.1, 2026-11-27). `vercel.json` gives
  `/assets/*` `max-age=31536000, immutable`: Vite names every file there by its content. Never put a file whose name
  doesn't change with its content under `public/assets/`. The libraries that never import app code (React, the
  router, Supabase, React Query) are one `vendor-core` file (`manualChunks` in `vite.config.ts`), so a deploy that
  changes only app code leaves it cached; don't add a package that imports app code, or anything else, to it.
- **Signed-out search goes through the edge cache too** (latency test 2026-11-29): `search_products` is on both lists (it
  writes nothing and answers everyone the same; the trending terms come from the page's `search_impression` events,
  which still go to the database). The cold-query retry after `embed-query` asks for one more row, so it isn't served
  the keyword-only answer the edge just cached. `search_ads` stays direct.
- **The build opens Supabase's and the picture CDN's connections early** (`supabasePreconnect()` in `vite.config.ts`,
  from `VITE_SUPABASE_URL` and `VITE_IMAGE_CDN`). Never put a `%VITE_…%` placeholder in `index.html`: a build without
  the variable fails ("URI malformed").
- **Signed-out reads of public data go through the site's edge cache** (speed plan 4.1, 2026-11-27): the Supabase
  client's fetch (`src/lib/publicData.ts`) sends an anon-key read of a listed function or table to
  `/api/public-data` (Vercel, `bom1`, `CDN-Cache-Control: s-maxage=60, stale-while-revalidate=120`); anything signed in,
  any write, count, search or analytics call goes to Supabase as before, and a refusal or edge error falls back to it.
  A signed-out visitor may see a change up to ~3 minutes late (a takedown included). The reference tables (`categories`, `attribute_definitions`, `pref_category_map`, `subscription_plans`) keep 10 minutes and may be served stale for up to a day while refreshing (performance audit 2026-11-29, R-4; `cdnCacheControl()`): an admin's edit to them reaches signed-out visitors within ~10 minutes. Never give a table that holds listings, ads or anything a takedown removes the longer life, and never price a payment from this cache (the payment functions read `subscription_plans` themselves). Add a read to the lists in BOTH
  files only if it is the same for every signed-out visitor and feeds nothing (no logging, no session argument); never
  a table with private rows. `node scripts/public-data-check.mjs` holds the rules.
- **Public page data is kept in the browser between visits** (speed plan 4.5, 2026-11-28; `src/lib/queryPersist.ts`):
  React Query's results for the keys in `PUBLIC_KEYS` (feeds, listings, stores, reviews, categories, search results)
  are saved to IndexedDB and shown at once on the next visit, then refreshed as usual. One record, for one account
  ("anon" signed out), same build, data under 24 hours old; deleted at sign-out. Add a key only if its data is the
  same for every visitor: never ads or paid placements, never For You or anything of an account's own. A listing
  taken down can show from the saved copy until the refresh lands (about a second).
- **A file in the first script animates with `m`, never `motion`** (speed plan 3.3, 2026-11-27): `import { m as motion }
  from "framer-motion"`. `<LazyMotion>` in `App.tsx` loads the engine (`lib/motionFeatures.ts`, `domMax`, ~30 KB). On
  pages in `FIRST_SCREENS`, it loads when the page is idle or first touched (`whenIdleOrTouched`, 2026-12-01). **Every
  other page loads it at once, and must:** the sign-in forms start see-through and appear only when it has loaded, so a
  later load hides them for longer. Playwright's "visible" doesn't check opacity, so check it directly. When testing
  against a dev server, save Playwright's `--output` outside the project: Vite reloads the page when files appear in
  the folder it watches. **The public buyer and seller landing pages
  changed that day, and the components they load, use `m` too** (Product, Search, Search Results, Store, Categories,
  Sale, Services, Freelancers, Studio, Help, `/seller`): one `motion` import there downloads the engine with the page.
  Other pages that load on their own may use `motion`. Set `initial={false}` on an element placed by `animate`, such as
  a carousel slide, so it's in the right place before the engine loads.
- **Real visitors' page speed is measured, and nobody is identified by it** (performance audit 2026-11-29, R-3; migration `20261129120000`). `src/lib/analytics/webVitals.ts` loads the measurement after the load event (never in the first script) and sends one row per page load to `/api/web-vitals` → `web_vitals_ingest()`. A row holds the route PATTERN from `routePattern()` (never an id, query or unknown path), language, signed in or not, form factor, device tier, connection, navigation type, build and the five numbers: never an account or session id, IP, user agent or full URL. Adding a field means the client, the endpoint's `FIELDS`, the function's checks and `scripts/web-vitals-check.mjs` together. A new route needs no change: `routePattern()` reads the SPA rewrites. Read the numbers in Cosora-Admin › System Health (p75 per page; super_admin, vendor_ops).
- **The site's six font families are self-hosted** (performance audit 2026-11-29, R-7): Barlow Condensed, Dancing Script, DM Sans, Open Sans, Playfair Display, Roboto, latin + latin-ext, in `src/assets/fonts/` with `src/styles/fonts.css`, both written by `node scripts/fonts/self-host-fonts.mjs` (never edit them by hand; it needs Python with `fonttools` and `brotli`). `₹` has its own ~1 KB file in the fonts that contain it, and isn't in any latin-ext range: every price used to download 63 KB for that one character (2026-12-01). Nothing on the first paint comes from fonts.googleapis.com / fonts.gstatic.com. A new family or weight goes in that script's URL and is re-run; a font picked in Cosora-Admin's site theme that isn't self-hosted still loads from Google after the paint (`siteConfig.ts`, `PRELOADED_FONTS` lists the self-hosted ones), so the CSP keeps the Google hosts.
- **Public listing photos, thumbnails and site pictures are shown through Bunny's CDN** (Mitra, 2026-11-29, "yes build
  that also turn on the optimizer"; `documentation/image-cdn-pilot-2026-11-29.md`). Pull zone `cosora-img`
  (`https://cosora-img.b-cdn.net`, origin = this project's public Storage path, Bunny Optimizer on: WebP and `?width=`).
  - **Rewrite when shown, never when stored:** `cdnUrl()` (`src/lib/imageCdn.ts`) at render time; the database keeps
    Supabase URLs, because code reads Storage paths back out of them to delete files. A new surface that shows a
    public listing or site picture uses `cdnUrl()`, `<CdnImg>` or CardPhotos' chain.
  - Only `product-thumbs`, `product-images`, `product-videos` (Video Closeups kept in Supabase: the clip and its poster;
    the viewer's `<video>` tries Supabase once if Bunny fails) and `site-content`, never `product-images/<id>/office|kyc|contract/`, never
    a private bucket, never another project's URL (the local stack): `ALLOWED` / `NEVER` there.
    The zone itself serves ANY public file to whoever types its address, so the purge covers every public bucket.
  - **Bunny failing never breaks a picture:** CardPhotos and `<CdnImg>` step down to Supabase on error, and
    `installCdnFallback()` (in `main.tsx`) retries any other CDN `<img>` once from Supabase. `VITE_IMAGE_CDN=off`
    turns it all off.
  - **A file deleted or replaced in a public bucket leaves Bunny 2-3 minutes later** (2026-11-30; why, and the
    measurements: `documentation/image-cdn-purge-fix-2026-11-30.md`). `trg_image_cdn_purge` only queues; the job
    `image-cdn-purge` sends ONE whole-zone purge a minute at most, and a queue row goes only on Bunny's 204.
    **Never go back to purging single addresses** (Bunny answers 200 and does nothing), and **never shorten the
    2-minute wait** (Supabase's own cache serves the old file for about a minute, and Bunny would fetch it back). Keep
    Bunny's one-hour limit as the backstop, and its two serve-stale options off. A purge change is proven only by
    isolated live rounds that compare the answer in every variant (PNG, WebP, `?width=`), not by Bunny's status code.
    A takedown that only changes a listing's status keeps its photo, as it stays at Supabase's public URL. **Upload a
    changed picture under a new name, never over the old path.** After any change to the zone through the API, re-read
    every setting: cache slicing was off after the origin change.
  - The CDN host is in the CSP's `img-src` (`vercel.json`).
- **The FAQ accordion has no Radix in it** (performance audit 2026-11-29, /seller profile): `src/components/ui/accordion.tsx` keeps Radix's API and markup (h3 > button[data-state], aria-expanded/-controls, Arrow/Home/End keys) but never measures: an answer is rendered the first time it opens and grows with a CSS grid-rows transition. Radix's collapsible measured every answer on mount, closed ones too (~700 ms on /seller at 4× CPU). Don't put the Radix accordion back for a list.
- **Landing and the seller page animate with CSS, and their lower sections use `content-visibility: auto`** (same profile): no framer-motion on `/` (`enter()` / `Reveal`, same timings), and the sections below the first screen carry `[content-visibility:auto] [contain-intrinsic-size:auto_…]`, so the first render lays out only what is on screen. Leave a section that tests read by text (the seller FAQ) without it: Chrome may give skipped content no `innerText`.
- **A third-party player loads on tap** (speed plan §9.1, 2026-11-28): `<YouTubeFacade>` shows the video's picture
  (shipped in `src/assets`, never hotlinked) and puts the player in its place on the first tap. The embedded YouTube
  player cost `/seller` ~2 s of main-thread work on a phone whether or not anyone pressed play (TBT 1316 → 539 ms).
- **A deleted account's live listings go to draft** (Mitra, 2026-11-19, review M-37, "Hide deleted only"):
  `trg_profiles_products_off_when_deleted`. Suspension leaves them live.
- **Registration uploads nothing uses are deleted after 30 days** (Mitra, 2026-11-29, "yes add a cleanup"; migration
  `20261129100000`). The daily job `registration-uploads-sweep` (03:53 UTC) posts to the edge function of that name, which
  deletes through the Storage API what `admin.registration_upload_orphans()` lists: files in registration's folders
  (`product-images/<account>/office|onboarding-product/`, `business-docs/<account>/kyc|contract/`,
  `catalogues/<account>/*.pdf`), uploaded over 30 days ago, not pinned by `storage_object_in_use()` and not named in any
  text, JSON or text-array column of `public`, `admin` or `auth`. More than 50 due at once deletes nothing ("braked") and
  the job fails until someone looks; every run is in `admin.registration_upload_sweeps`. A new place that keeps a
  registration file's path keeps it as text in one of those schemas (or in `storage_object_in_use()`), or the sweep
  will delete the file. A new upload folder is outside the sweep until it is added in both the function and the SQL.
- **A browser sets pictures only from this project's Storage** (2026-11-20, review M-75): `admin.image_urls_check` on
  `profiles.avatar_url` and `vendor_profiles.logo_url` / `banner_url` / `office_photos`, for a browser's new or changed
  value (`admin.own_storage_url`, which fails closed without `admin.storage_origin`). A new picture column gets the trigger.
- **The Video Closeups reel is ordered by the database** (2026-11-20, review M-22): `video_closeups_feed()` (ids only;
  the rows are read under `product_videos`' own rules), `ranking.md` 4.7. The browser only lifts the buyer's interests
  and spreads sellers out.
- **/leads is the best by Fit over the whole pool, and its count is Seller Home's** (2026-11-20, review M-69):
  `useOpenRfqs(vendor, limit)` returns `{ leads, total, more }`; "Show more" adds 200. Seller Home's chats refresh on
  their own after a chat event (`seller_home_chats()`, M-68); a new Seller Home card that changes with chat traffic
  goes there, not in the summary.
- **A buyer's links follow the seller's link rules** (2026-11-20, code review of batch 3): `normaliseSocialLink()` on
  save and on the buyer card, and `chat_buyer_social()` in the database; a "Website" is never a messaging service
  (`MESSAGING_HOSTS`, held equal to the function's list).
- **A store page reads the newest 200 live listings** (2026-11-20, review M-23; `STORE_LISTING_LIMIT`, Gold's cap) and
  says when there are more; a listing's review numbers come from `product_review_summary()` (M-24).
- **A function patched by anchored text normalises line endings first** (2026-11-20): production's stored bodies carry
  CRLF (30 functions, migrations applied from Windows), so `replace(pg_get_functiondef(…), E'\r\n', E'\n')` before
  matching anchors that span lines, and test the patch on a CRLF copy.
- **One Home tab strip** (2026-11-20, review L-02, L-15): `<HomeTabs>` on every Home page; the open tab is marked from
  the address (`homeTabOf()`, which the bottom bar's Home uses too) and a tab tap replaces the history entry. A new Home
  tab goes in `HOME_TABS` only. On a phone the strip is a swipeable row (Mitra, 2026-11-25): 14 px tabs that snap, edge
  to edge, the open tab scrolled into view, a fade on the side with more; centred wherever all the tabs fit. Don't
  shrink the text to make them fit again.
- **A product card's rating, specs and Save follow one pattern** (2026-11-20, review L-08, L-12, L-19): `<RatingChip>`
  (nothing without a rating), `<CardSpecs>` (only the specs the listing states), and the Save button beside the photo's
  link, never inside it. A new card uses them.
- **A long feed says where it stopped** (2026-11-20, review L-03, L-04): `useFeed().capped` is true at `feed_products`'
  depth (984); pages after the first overlap the one before by 4 (`PAGE_OVERLAP`).
- **Callers wait for the live-updates hub before subscribing themselves** (2026-11-20, review L-17): `useHubLive()` /
  `useHubEvent()` answer true while the switch loads or the channel joins, for at most 5 s (`HUB_WAIT_MS`).
- **An MOQ shows its unit when it is a bare number** (2026-11-20, review L-18): `moqWithUnit()` (`src/lib/moq.ts`) and
  `public.moq_text()`, which `feed_products()` calls (`20261120110000`); an MOQ that already names its unit is shown as
  listed, and a listing without a unit is never given one. Change both together.
- **A New Arrivals tile opens a browse of its categories** (2026-11-20, review L-25): `categoriesForBrowse()` (only the
  tiles in `NEW_ARRIVALS_TILE_CATEGORIES`; any other `?category=` is still a text search), read by the database
  (`useBrowseCatalogue(…, categoryIds)` → `feed_products(p_category_ids)`), never by filtering loaded pages.
- **A contact check that couldn't read says so** (2026-11-20, review L-31): `callGate()` returns `check_failed` when a
  read it needs fails, never "allowed".
- **Saves made signed out join the account at sign-in** (2026-11-20, review L-32): `mergeGuestSaves()` in `savedStore`,
  folders included (into the account's folder of the same name), also after Retry; the browser's copy is cleared once
  every folder is on the account.
- **A slow site-config snapshot is waited for, not dropped at 3 s** (2026-11-20, review L-33): one request, 6 s
  (`SNAPSHOT_TIMEOUT_MS`), then the five tables.
- **A read that failed says so, with Try again** (2026-11-20, review L-41): `<LoadFailed>` (`src/components/LoadFailed.tsx`)
  on the chat list, the profile forms and the support pages; a count that isn't known shows "–", never 0. Long lists
  read in pages or say where they stop (the chat list's newest `CHAT_LIST_LIMIT` 500; saves 1,000 at a time).
- **The buyer Terms are version 2026-11-v2, and an acceptance is recorded once per version** (Mitra, 2026-11-20, review
  L-55, L-59, "New text, don't re-ask"; `20261120120000`): no "India's premier", effective 20th November 2026. Buyers
  who accepted v1 aren't asked again (the gate checks a record exists, not its version). The "I agree" tick is kept in
  the tab for the account that ticked it, and cleared once accepted.
- **Buyer sign-up ends on a "what next" screen** (2026-11-20, review L-53, L-54): `/auth/welcome` waits for a choice
  (post a requirement, categories, interests, Home or the page sign-up started from); signed out, unfinished or seller
  accounts are sent on. The return page is only looked at there, and taken when the buyer chooses.
- **Every buyer sign-up step uses `<SignupHeader>`** (2026-11-20, review L-57): Back, the logo and "Step N of 5"
  (not on role selection, where sellers choose too), and every step's button says Continue.
- **For You's first-run screen keeps its step in the address and its "done" per account** (2026-11-20, review L-61,
  L-62): `?intro=`, one entry per step, popped when finished; `completedAccounts` in `cosora.buyerPrefs.v1` (an account
  with saved interests is done everywhere).
- **A profile photo is uploaded when the profile is saved, not when it is picked** (2026-11-20, review L-48):
  `shrinkAvatar()` (512 px JPEG) on pick, `uploadAvatar()` on Save, the upload removed if the save fails and the
  replaced photo removed once it succeeds (`removeOwnAvatar()`, the account's own folder only).
- **Requirement photos come down only when the write was refused** (2026-11-20, review L-38): `writeRefused()` (a
  PostgREST error with a code); after a network failure the requirement may be saved, so its photos stay.
- **The data export holds everything a buyer has** (2026-11-20, review L-46): requirements in review, saved videos,
  service reviews, the blocks the account made and its newest 100 support requests with their messages (files listed,
  not included). A new table a buyer writes to goes in `buildAllDataJson()`.
- **Signed out, account settings ask to sign in** (2026-11-20, review L-50): Notifications and Social links; currency
  still works on the device and says "on this device".
- **The careers page is behind the `careers_page` switch** (Mitra, 2026-11-20, review L-68: "keep it hidden for now").
  Off, `/careers` is the 404 page and the seller landing page has no "Work with us" link. A switch a signed-out visitor
  must see is read through its own definer function (`careers_page_on()`, like `featured_listings_on()`), because
  `my_feature_flags()` answers signed-in accounts only.
- **Seller Home says what is wrong with a listing** (2026-11-20, review L-77): `seller_home_summary().review` counts
  listings sent back (`products_rejected`, not removed), removed by moderation (`products_removed`, which also set
  'rejected': editing doesn't bring them back) and paused over the plan's limit (`products_paused`); Getting started
  links each to /products. A lead carries `quote_id`, and `/quotes?quote=<id>` opens that quote.
- **An old address redirects, at Vercel and in the app** (2026-11-20, review L-101): /for-you and /service-vendors
  (`AliasRedirect` keeps the query). `documentation/sitemap.md` is regenerated from App.tsx when routes change.
- **An account's state is read through functions, never the column** (Mitra, 2026-11-20, review L-89, "Close it
  now"; `20261120140000`, then `20261120140100` withdraws the columns once both apps are live).
  - `profiles.account_status` and a seller's `vendor_profiles.notifications` / `regional` aren't client-readable.
    Read `contact_check(other)` (may this account reach that one: it names the other's state only where the caller has
    a reason to reach them), `my_account_status()`, `my_vendor_settings()`, and in Cosora-Admin
    `admin_account_statuses(ids)`.
  - `account_is_active()` / `account_not_deleted()` answer a browser about its own account only (`own_account_only`
    otherwise); policies pass `(select auth.uid())`. Definer code that needs another account's state reads `profiles`
    itself, as `vendor_account_in_good_standing()` does: calling the helpers with another id fails inside a request.
- **A policy reads the caller's ids once, as an array** (2026-11-20, review L-91): `messages`, `quotes` and `rfqs`
  use `col = any (((select public.my_conversation_ids()))::uuid[])` (also `my_rfq_ids()`, `my_quoted_rfq_ids()`), not
  `owns_rfq(rfq_id)` per row; the cast is needed. A new policy over these tables does the same, and
  `scripts/admin-completion/16_rls_equivalence.sql`'s approach (every account's access before and after) proves it.
- **A requirement past its deadline is closed, and the buyer can reopen it** (Mitra, 2026-11-20, review L-92). The
  job `rfq-deadline-close` (00:05 India time, `admin.rfqs_close_lapsed()`) sets `status = 'closed'` and `lapsed_at`;
  `extend_rfq_deadline()` reopens one closed that way (7 days). Only those two write `lapsed_at` (a browser's change
  is undone). My Quotes shows "Deadline passed" with Extend.
- **The daily dedupe tables keep 2 days, and the scheduler's history 2 days of successes** (Mitra, 2026-11-20, L-97,
  L-98): `daily-dedupe-prune` (`admin.daily_dedupe_prune()`: product views, video views, enquiries, ad clicks) and
  `cron-history-prune` (failures 14 days). A new daily dedupe table goes in the prune.
- **A SECURITY DEFINER function's search path ends with `pg_temp`** (2026-11-20, review L-93): `set search_path to
  'public', 'pg_temp'`, or `''` with every name qualified. Without it the temporary schema is searched first.
- **A save waits for the database** (2026-11-19, review M-18–M-20): `savedStore` has a sync state (`useSavedSync()`:
  local, loading, ready, error with `retrySaved()`), reads ids 100 at a time, and every save, unsave and folder change is
  undone on screen with a message when refused (never after a sign-out meanwhile). Success messages come after the
  write. Recently Viewed removal and clear likewise. Recent searches stay on the device, per account
  (`src/lib/recentSearches.ts`).
- **A product card's photos go through `<CardPhotos>`** (2026-11-18 review, H-12): lazy, the second (hover) photo fetched
  only after the first hover, and each the 480 px thumbnail first (`thumbUrl()`, `src/lib/thumbs.ts`) with the full photo
  as the fallback. A new card uses it.
  - **Thumbnails are made by the server, never the browser** (Mitra, 2026-11-18, "Build server-made"): a seller-made
    thumbnail is a second file the seller controls, shown on cards while review sees only the full photo. The edge
    function `product-thumbs` (service role, one photo per request: ~2 s of CPU) writes `product-thumbs/<path>.jpg` (the
    source extension kept, so no two photos share one) from a live listing's photo at its exact address in this Storage; `trg_products_thumbs` queues a listing's photos when it goes live
    (`admin.queue_product_thumbs`). Only the service role writes the bucket. It reads JPEG and PNG, so listing and
    registration photos are stored as JPEG (`shrinkImage(…, "jpeg")`); a WebP or HEIC photo keeps the full photo.
- **A long form asks for sign-in before it starts** (2026-11-18 review, H-03, H-07): Post Requirement's detailed form
  and seller registration save to the account, so a signed-out visitor is asked first ("Sign in to post a
  requirement"; `/onboarding`'s "Sign in to register your business"), never at the end with nothing kept. Sign-in itself
  is unchanged. Every buyer sign-up step shows Help and Sign out (`SignupStep`, H-06).
- **Deleting something the seller made asks first** (`<ConfirmDialog>`, 2026-11-17, SH-070, SH-074).
- **Every edit sheet is a dialog** (`EditSheet`, a Radix dialog since 2026-11-17, SH-053): role, focus trap, Escape, a
  labelled Close. A new sheet uses it, not a fixed `div`.
- **A seller's stored profile score isn't browser-readable** (2026-11-17, SH-051; `20261117130100`). The seller's pages
  compute it from `seller_home_summary()`; `my_profile_score()` returns the caller's own; ranking reads it in definer
  functions. Never select `profile_score` from `vendor_profiles` in either app.
- **A quote's price is above 0, its MOQ a whole number above 0** (2026-11-17, SH-081): `quotePrice()` / `quoteMoq()`
  (`src/lib/quotePrice.ts`) in every quote form, and `quotes_price_positive` / `quotes_moq_positive` in the database.
- **Notice titles the database writes are translated by template** (2026-11-17, SH-039): every `notify()` title and
  body is in `external-strings.json` → `notifications`, with `{0}` where SQL joins text. Text a buyer wrote inside a
  title ("New requirement: …", "Follow-up due: …") renders in `data-no-translate` (`NoticeTitle`). A new `notify()`
  text adds its entry in the same change.
- **Every ad impression is recorded, with no daily cap, and counted in batches** (Mitra, 2026-11-18: "there should be no
  daily cap and all the impressions should be recorded", then "Build the job now"; SH-098/099, `20261117140000`,
  `20261118110000`). `ad_impression()` queues a row in `admin.ad_impression_queue` for a running campaign on every call,
  whoever calls; the job `ad-impressions-fold` adds the queue into `advertisements.impressions` every minute, so the
  count on screen lags by up to a minute and busy pages never wait on a campaign's row. Don't add a cap without asking.
  A test that reads impressions runs `admin.ad_impressions_fold()` first. The browser's `ad_impression` engagement event
  is analytics only.
- **Review averages and breakdowns come from `vendor_review_stats()`** (2026-11-17, SH-108); review lists load
  `REVIEW_PAGE` (100) at a time. A reply is at most 2,000 characters (the reply functions and a CHECK).
- **A seller sees a buyer through `chat_buyer_card()` only** (Mitra, 2026-11-17, "Small buyer card"; SH-107): name,
  company, city, member since, only to someone the buyer has written to in a chat (a conversation row alone isn't
  enough: anyone can start one), never while blocked. Buyers have no store page.
- **The lead alert history leaves out a buyer with a block either way** (2026-11-17, SH-084), like every other way a
  seller sees a buyer's requirements.
- **Opening a chat writes nothing** (2026-11-17, SH-105): `useChatThread()` reads the conversation; the first message
  creates it (insert if missing, never rewritten). An id that isn't an account is `invalid`.
- **Seller Home reads one function, `seller_home_summary()`** (2026-11-16, Seller Home fixes; `20261116100100`). Counts,
  the profile score's inputs, the review states (registration, agreement, documents, listings, premises photos), the
  top 3 live products, the newest 3 leads (direct requests first) and the newest 3 chats (none archived, cleared or
  empty) in one call. SECURITY INVOKER on purpose: every requirement it counts or lists passes `rfqs_select` as on
  /leads, so there is no second copy of who sees what; the private phone and email come from `my_vendor_private()`.
  `useVendorDashboard()` maps it. A new home card adds a key to the function, never a query of its own. Seller Home's
  four states stay distinct (`SellerHomeState`: signed out, not a seller, error with Retry, loading).
- **Live updates go through the hub when `live_updates_hub` is on** (2026-11-16; `20261116100400`; on for everyone since 2026-11-17).
  One private Broadcast channel per account, `user:<id>`, opened once above the router (`RealtimeHubProvider`,
  `src/lib/realtimeHub.tsx`). Statement-level triggers send `notifications` or `chat` with no content, once per person
  per statement ("Read all" is one event), and listeners re-read (`useHubEvent()`, 300 ms debounce). A new live badge
  listens with `useHubEvent()`, never a postgres_changes channel of its own; a new table whose changes a badge shows
  gets a statement trigger calling `admin.hub_send()` (which only queues, in a transaction-local setting) and a deferred
  constraint trigger running `admin.hub_flush()` (which sends everything queued, once, at commit). Never send per row or
  through `realtime.send` in a hot path: each is a subtransaction, and a lead alert fan-out (`notify()` per seller)
  overflowed Postgres's subxid cache past 32 sellers. Both are SECURITY DEFINER (the write is usually someone else's:
  a buyer's message reaches the seller's topic). `hub_user_topic` lets an account read only its own topic. Off (or while the channel is down) the bell and chat badge keep their old subscriptions.
- **The address decides the shell** (2026-11-16, SH-004). `routeSide()` (`src/lib/sellerRoutes.ts`) names a path seller,
  buyer or shared. `DashboardLayout` puts a registered seller on the seller side on a seller page, `BuyerShell` puts
  anyone on the buyer side on a buyer page, and shared pages (Help, feedback, fraud reports, Cosora Studio,
  notifications, chats, the legal pages) keep the side the person came from. So Back after Buyer/Seller shows a
  whole page. A new seller page adds its path to `SELLER_PATHS`; a page that picks its frame by side goes in
  `SHARED_PATHS`.
- **A campaign's paid days start when Cosora approves it, and are kept while it is paused** (Mitra, 2026-11-16, "Give
  paused days back"; Seller Home audit SH-088; migration `20261116110300`).
  - `approve_ad_campaign()` moves a window that has already begun to start now, with the length that was paid for; one
    booked to start later keeps its dates. Until approval a campaign has a length, not dates: no surface says "ends on"
    or "already ended" for a campaign in review (seller cards: "Your paid time (N days) starts when it is approved").
  - `advertisements.paused_at` is when the pause began (the first one, when Cosora pauses on top of the seller); only
    `ad_apply_decision()` writes it. `resume_ad_campaign()` adds the paused time back to `ends_at`: the time since the
    later of the pause and the start date. A seller's pause and Cosora's are treated alike.
  - **Trusted Seal and Verified Certificate get nothing back** (`ad_seal_sources(placement)` non-empty): the badge stays
    on the profile while paused, so the days keep running.
  - The sweep never ends a paused campaign that holds its days (`paused_at` before `ends_at`, not a seal). The app's
    mirror is `holdsDays()` in `src/lib/campaignRunState.ts`; change the two together.
  - A new status move goes through `ad_apply_decision()`, or the pause clock is wrong.
- **"Changes needed" is answered in the app: Edit and resubmit** (SH-089, 2026-11-16). The seller may change what
  `enforce_ads_moderation` allows after changes are requested: the title, the picture (one of the promoted listing's)
  and who the ad is shown to. The ad types, the days and the listing stay as paid for. `saveAndResubmitCampaign()`
  sends only what changed and then calls `resubmit_ad_campaign()`; the plan's reach is still `ad_reach_check`'s to
  refuse. A new reason code that asks for something the dialog can't change needs the dialog widened with it.
- **A paid ad order is completed by one database transaction** (SH-090, 2026-11-16; migration `20261116110200`; written
  2026-10-13 and never released until now). `public.ad_order_fulfil(order, rows)` (service role) marks the order paid
  and inserts every campaign together. `razorpay-verify-payment` and `razorpay-webhook` reach it only through
  `supabase/functions/_shared/adPublish.ts`; neither writes an order's status or a campaign itself. A failure writes
  nothing and answers `retry` (the webhook answers 503 so Razorpay delivers again); an order whose plan can't run ads,
  or whose campaigns the database refuses for good (PostgREST 400, 409 or 422: a listing deleted since checkout), goes
  to refund review in one write, so the payment is on record. A new way to pay for ads calls `publishOrder()`.
  - **Once Razorpay's checkout has handed back a payment, the page never says "You were not charged"**, whatever the
    server answers (a signature that doesn't verify can be the server's key not matching the checkout's). What it says
    for each answer is `paidAdOutcome()` / `freeAdOutcome()` in `src/lib/adPaymentOutcome.ts`, held by
    `node scripts/ad-payment-outcome-check.mjs`. It claims "waiting for review" and a number of campaigns only when
    this call set them up: when Razorpay's own notice handled the order first, it says "Payment received" and points
    at Your Campaigns with the payment ID.
  - **Nothing says "your ads are live" at payment**: every campaign lands in review.
- **Lead ranking is computed for the whole pool in one query** (SH-076, 2026-11-16; migration `20261116110100`).
  `match_vendor_rfqs` calls nothing per requirement; `admin.rfq_fit_set()` scores them all. The results did not
  change, and `scripts/seller-home/lead_ranking_equivalence.sql` holds that against `admin.rfq_fit()`, the one-pair
  reference. A Fit rule changes in both (`documentation/ranking.md`, section 6).
  - **A SQL function with a `SET` clause is never inlined, even when IMMUTABLE.** `admin.fit_values()` called once
    per answer was 0.7 s of a 0.8 s call; the same rule written inline took 0.09 s. In a hot query write such a rule
    inline and let a harness hold it to the function.
- **The chat header shows what the database knows, and nothing else** (SH-100, 2026-11-16): the other person's name
  and picture. No rating, no "Online / Offline" (Cosora has no presence), no place, no request (a conversation isn't
  tied to one). `getOrCreateConversation()` invents nothing; the thread never reads a name from the id in the address.
- **A catalogue has no "who can view" choice** (Mitra, 2026-11-16, "Remove the question"; SH-071): every approved
  catalogue is shown to all buyers. The form asked and saved nothing, so "Private" price lists were public. Don't add
  the control back without a column, a read policy and a private bucket behind it.
- **A video's cover is stored as the bucket takes it** (SH-068, 2026-11-16): a JPEG or WebP as it is, a PNG redrawn as
  a JPEG in the browser (`coverForUpload()`), checked before the clip is uploaded. Anything `createProductVideo()` put
  in Storage is removed again when a later step fails. A new upload flow that writes a file and then a row does the same.
- **In a SECURITY DEFINER function `current_user` is the function's owner.** To ask "is this the seller's own request?"
  there, read the caller from the token (`auth.uid()`); `current_user = 'authenticated'` is only true in an invoker
  function or trigger. (2026-11-16: `enforce_quote_rfq_open()` let a seller un-win an order until this was fixed.)
- **Seller pages are vendor blue** (Mitra, 2026-11-15, "all seller pages"). `.vendor-shell` and `body.vendor-theme`
  (set by `DashboardLayout`, so portalled dialogs follow) make `--primary`, `--accent` and `--ring` `218 86% 54%`
  (#256fef). It is a fixed value: it doesn't follow a theme colour changed in Cosora-Admin yet (ToDo, shadcn tokens).
- **Where a seller is told what's missing** (Mitra, 2026-11-15, "Home + publishing pages"). Seller Home's Getting
  started card (finish or update the registration, sign the Supplier Agreement, replace a document, and what is in
  review) and the registration banner on the six publishing pages only (`<DashboardLayout registrationBanner>`:
  Upload, UploadVideo, UploadCatalogue, Advertisements, Leads, Quotes). An unsigned agreement, a registration sent
  back and one waiting show whatever `seller_registration_required` says; only the "can't publish" wording follows it.
- **Superseded 2026-10-02: the owner's masked Aadhaar IS collected** (Seller Registration FAQ; see "Aadhaar" under
  Legal & compliance). The 2026-09-09 rule is kept for the record:
- **Aadhaar is deliberately NOT collected, and the app must not ask for it (2026-09-09).**
  Retaining Aadhaar numbers or images is constrained by the Aadhaar Act 2016 and UIDAI rules
  for any entity that is not an authorised KUA/AUA, and PAN already identifies the business
  for B2B verification. The payload key, the `vendor_profiles` column and the `aadhaar`
  `doc_type` all still exist so nothing that reads them breaks — but there is no input, no
  upload, and the step-1 "documents required" checklist no longer promises one. **Building
  the capture is a compliance decision, not a form-field decision.** CIN, by contrast, IS
  collected — optional, with its own upload, because only companies and LLPs registered with
  the MCA have one and **there is no entity-type field anywhere in the form** to tell a
  proprietorship apart. Every KYC document type now uploads through one
  `makeKycUploadHandler` factory, so a new type cannot acquire a different bucket or path.
- **A typed signature legitimately has no image, and surfaces must say so.** Onboarding lets
  a vendor draw a signature or accept the auto-generated cursive rendering of their typed
  name; only the drawn one produces a file, so `vendor_contracts.signature_url` is null for
  the typed case. That is complete evidence — `signed_name` + `agreement_version` +
  timestamp + the affirmative act — and the admin panel renders "typed — no image on file".
  **Do not "fix" this by rendering the typed name to a canvas and storing it:** that
  manufactures something that looks like a signature the vendor never made.
- **A test that uploads to storage must delete the OBJECTS, not just the rows.**
  `vendor-onboarding-write-path.spec.ts` deleted its `vendor_documents` rows and left the
  files, so every run leaked an identity scan into the private `business-docs` bucket —
  referenced by nothing and, after the fact, indistinguishable from a real vendor's KYC.
  Storage is not covered by a row delete and there is no cascade.
- **A spec that opens product or vendor pages writes production analytics.** A product page
  calls:
  - `increment_product_view`, an unthrottled `products.views_count + 1`;
  - `log_engagement_event`;
  - `ad_impression` for each sponsored card, which also adds to `advertisements.impressions`.

  Signed in, it also writes `recently_viewed`. Phase 19's link check did all of this twice
  before it was fixed. To check that a page opens, use a signed-out context and answer those
  RPCs in the browser (`TRACKING` in `tests/profile-data-export.spec.ts`). Snapshot the
  counters before and after to prove nothing moved.
- **Cleanup in a spec goes in `afterEach`, not a `finally`.** When a test times out,
  Playwright cuts its `finally` short; `afterEach` still runs. Phase 19's first run left
  saves behind that way.
- **A `<canvas>` inside a vaul `Drawer` needs `data-vaul-no-drag`.** vaul reads a pointer
  drag across drawer content as swipe-to-dismiss. `touch-action: none` defends the touch
  path only — browsers ignore touch-action for a mouse — and Onboarding's `onOpenChange`
  nulls the signature when the drawer closes unsaved, so a dismissed drawer discards the
  drawing with no error at all.
- **Supabase's built-in SMTP rate-limits signups, and that is a production blocker.**
  `auth.signUp()` starts returning "email rate limit exceeded" after a handful of attempts
  per hour on this project — reproduced twice, and it is why `tests/vendor-signup.spec.ts`
  fails intermittently with no code defect behind it. Register.tsx surfaces it honestly,
  but a burst of genuine signups will be rejected until custom SMTP is configured in
  Supabase Auth. Nothing in the codebase can fix this.
- **Never collect contact details you cannot act on.** The Business Tools "Get Reviews" form
  gathered real customer names and phone numbers and dropped them behind
  `toast.success("Review requests sent!")` — there is no SMS pipeline in this repo, so nothing
  was ever sent and the vendor had no way to know. A tile that says "coming soon" is honest; a
  tile that fakes a success is not.
- **Query embeddings never reach the browser.** `search_products` resolves the cached vector
  server-side; the client sends text and gets ids back. Shipping 1536 floats each way for a
  value the browser cannot use was the shape this replaced.
- **The embedding pipeline is a queue, and failure is the retry.** `generate-embedding`
  archives a pgmq message ONLY after the row is written; anything else leaves it queued for
  the next `pg_cron` tick. That is what lets the backfill be enqueued before OpenAI billing
  exists and drain by itself afterwards. Do not "fix" a stuck queue by archiving messages.
- **`generate-embedding` is service_role-only and `embed-query` is the public one, on
  purpose.** The queue drainer checks `role = 'service_role'` inside the handler on top of
  `verify_jwt` (the anon key gets 403 — verified), because the anon key ships in the bundle
  and would otherwise let anyone burn OpenAI credits. They are separate functions so an auth
  mistake on the buyer-facing path cannot expose the drainer.
- **Superseded 2026-10-02 (Mitra): there is no lead cap.** Every plan's `leads_per_month` is
  -1, and the do-nothing trigger `enforce_lead_cap()` and `lead_cap_used()` were dropped on 2026-12-05 (Mitra: "Drop
  them all"; VS-D2, `20261205170000`). A cap that comes back needs a new trigger, and the rule below applies again. Migration
  `20261002200900_leads_same_on_every_plan.sql` (RFQ/leads R2, applied 2026-10-03). Kept for the record:
- **The lead cap applies to the open marketplace only (Andy, 2026-09-22).** A lead is a
  distinct open-marketplace RFQ (`rfqs.vendor_id is null`) the vendor quoted in the window.
  A reply to a request addressed directly to the vendor is never counted and never refused
  by the cap, even at the cap. The dashboard (`get_vendor_plan()`, the source of truth) and
  `enforce_lead_cap()` must count the same thing. Mechanism: `technicalimplementation.md` →
  "Plan caps".
- **A quote needs an RFQ that is open to that vendor (Mitra, 2026-09-23: "closed RFQs should
  not receive any quotes").** The RFQ must be `active`, and a request addressed to a vendor
  can be quoted only by that vendor. This applies to every writer, and it covers re-submitting
  an existing quote after the buyer closed the request. Enforced by `trg_quotes_accepting_rfq`
  (migration `20260923081708`), which fires before the lead cap so a closed request reports
  "closed", not a cap hit. Accepting or rejecting a quote is unaffected.
  Since 2026-11-16 (SH-075, migration `20261116110000`) the trigger fires on **every** update: a seller can't change a
  quote's price or words, or move an accepted quote back to pending, once the request is closed, past its deadline or
  removed by Cosora. Only a change of status by someone other than the seller (the buyer deciding) passes untested.
- **The product and requirement forms keep every answer (Ranking Part 1, F1, Mitra 2026-10-07).** A
  field with a column of its own writes that column; every other answer goes into `products.attributes` or
  `rfqs.attributes` (jsonb object, at most 8 KB), keyed by the form's own field id. `productAttributes()` and
  `requirementAttributes()` (`src/lib/formAttributes.ts`) decide what goes in: trimmed strings, non-empty lists, a
  ticked box as `true`, nothing blank. Keep `PRODUCT_COLUMN_FIELDS` in step with Upload.tsx's insert and update, or a
  column field ends up in both places. Attribute values are part of `search_text` (`attributes_search_text()`), so
  search and the embeddings use them, and both embedding triggers fire when they change. Migration `20261007035941_attributes_capture.sql`
  (applied 2026-10-07); harness `scripts/ranking/f1_attributes.sql`; spec `documentation/ranking-foundations-design-2026-10-07.md`.
- **A state is picked, never typed, and carries a code (Ranking Part 1, F2, Mitra 2026-10-07).** Every state input
  is `StateSelect` (`src/components/StateSelect.tsx`); the list is `src/data/indiaStates.ts`, and
  `public.india_states` was seeded from it, so change both together. `state` stays the display name; `state_code`
  (on `vendor_profiles` and `buyer_profiles`) follows it through `sync_state_code()` unless the writer sets the code
  itself. `stateCodeFor()` mirrors `state_code_for()`; a name that matches nothing gets a null code, never a guess.
  A vendor's contact details can't be saved without a state.
- **What a vendor is, where it sells and how much it makes (Ranking Part 1, F2).** `primary_type` (one of six) and
  `capabilities` (five) are checked by constraints that `src/data/vendorTypes.ts` mirrors; keep them in step. Saving
  the type also writes its English label to `business_type`, which the header and review cards read. `served_states`
  holds codes beyond the vendor's own. `vendor_capacity` (monthly number and unit per top-level category) is private
  to the vendor and admins; ranking will read it through a definer function. It is not the buyer-facing capacity
  bands (`vendor_profiles.capacity`), which stay. Since 2026-11-15 Fit ranks each seller's leads on location, served
  states, capacity and category answers, and buyers without a state are nudged to add one (`documentation/ranking.md`). Migration
  `20261007052605_vendor_type_location_capacity.sql`
  (applied 2026-10-07); harness `scripts/ranking/f2_vendor_profile.sql`.
- **A requirement waits for an admin before sellers see it (Mitra, 2026-10-17; reverses 2026-10-02).** A posted
  open requirement (Post Your Requirement, Quick Quote) is an `rfq_submissions` row until a super admin, product
  moderator or manager approves it (`admin_rfq_review`, which copies it into `rfqs`) or rejects it with one of the
  reasons managers write (`admin.rfq_review_reasons`); the buyer is notified either way and is told review usually
  takes 3–5 minutes. Nothing goes live by itself. Only a request to one seller (product page) is written straight to
  `rfqs`. "Others (Custom)" is every seller's category. Migration `20261017140000_rfq_review_others.sql`.
- **One picture per category, everywhere (Mitra, 2026-10-17).** A category's picture is its /categories tile (the
  admin's, else the app's JPEG); New Arrivals, a store's categories and Trends read it through
  `useCategoryPicture`. Listings use the vendor upload list: `SELLER_SUB_TILE` maps each sub-category to a tile, and
  `scripts/category-image-slots-check.mjs` fails on a missing one.
- **Cards show real views, never "sold" (Mitra, 2026-10-17).** Sales happen off Cosora. `products.views_count`, one
  per listing, viewer and day (`increment_product_view`). Nothing ranks on `sold_count` or on all-time totals:
  **every** ranking (feed trending, spotlight, featured, search, autocomplete, "You might also like", For You, new
  brands, Brand Picks, the Popularity sort) reads **recent demand**, each counted enquiry (10), signed-in view (1) or
  signed-out view (0.25) fading with a 7-day half-life (Mitra, 2026-10-17; migrations `20261017180000`, `…190000`).
  `product_trend.log2_score` (log2 of the decayed sum; never overflows) is joined, never called per row; weights live
  only in `listing_demand_weight`, the epoch and half-life only in `demand_age_halflives`. Ties with no recent demand
  go to the best-rated, then the newest. A new ranking reads product_trend too, never the all-time counters.
- **Each garment type has its own sizes (Mitra, 2026-10-17).** `data/sizeCharts.ts` holds the sets the upload form
  offers and the chart buyers read; a new garment sub-category gets a set and a chart, not letter sizes.
- **An admin removes a lead; nobody deletes one (Mitra, 2026-10-02, RFQ/leads R3).** Since 2026-10-17 an RFQ is
  reviewed before it is live (above); after that, admins act after the fact. `admin_lead_remove(rfq, reason)`
  (super_admin, product_moderator; reason required) sets `closed` plus `removed_at`,
  `removed_by`, `removed_reason`, and the buyer sees "Removed by Cosora" and the reason in My
  Quotes. `trg_rfqs_removal_guard` freezes a removed RFQ for every browser client, the buyer
  and admins included, and only that function writes the removal columns. No browser role
  may DELETE an RFQ (the policy is gone and the grant revoked): a delete cascades to every
  quote, accepted ones included. Admins may flag a lead (`admin_flags` entity `'rfq'`, same
  two roles). Admin changes to `rfqs` reach the Admin Log. Migration `20261003090200_rfq_admin_oversight.sql` (applied
  2026-10-03 in the SQL editor, so not in the migration ledger); harness `scripts/rfq-leads/r3_oversight.sql`.
- **Cosora removes or flags a listing with a reason from managed templates; nobody hard-deletes it for moderation**
  (Mitra, 2026-10-07; `documentation/product-moderation-design-2026-10-07.md`; released 2026-11-18, Mitra: "merge this
  to main and push").
  - **Remove** (`admin_product_remove`: super_admin, product_moderator, manager) is a final takedown: `rejected` plus
    `removed_at` / `removed_reason`, frozen for every browser client by `trg_products_moderation_guard`. The vendor
    reads "Removed by Cosora" and the reason on My Products and may delete the listing, never edit or resubmit it.
    **Reinstate** (super_admin, manager, a note required) returns it to the vendor's **drafts**, so resubmitting runs the
    plan cap as the vendor; a definer function never puts a listing straight back into review.
  - **Flag** (`admin_product_flag`, same three roles, live listings only) hides it: `under_review` plus
    `flagged_at` / `flag_reason`. Approving or rejecting clears the flag; a vendor withdrawing to draft keeps it, and so
    does the plan's pausing (`products_flag_shape` allows `paused`; resuming returns it to review, still flagged).
  - **A plain rejection is not a moderation state on My Products**: it is the `rejected` status with its reason under
    the name (`rejectionReason`); the boxed notice is for a removal or a flag only (`moderation`).
  - **The reason is picked in the action's dialog** from `admin.product_moderation_reasons` (active, and marked for that
    action), which super_admin and manager edit on `/moderation-reasons`. Never a UI constant; never deleted, only
    switched off. The vendor reads its message plus the moderator's optional details.
  - Each action: a row in `admin.product_moderation_actions` (who and when stay off `products`, which vendors read),
    the Admin Log reason through `cosora.audit_reason`, and a `product_removed` / `product_flagged` /
    `product_reinstated` notification.
  - **Manager moderates products** (UPDATE only; insert and delete keep super_admin and product_moderator). A
    `'product'` flag note needs one of the three moderation roles. Migration `20261118190000_product_moderation.sql`;
    harness `scripts/product-moderation/pm1_remove_flag.sql`; spec `tests/local/product-moderation.spec.ts`.
- **The buyer decides a quote's status; the vendor sets its terms** (MPF-18, 2026-09-25,
  `trg_quotes_update_roles`).
  - The RFQ's owner may change only `status`.
  - The quote's vendor may change its terms, and may move `status` only to pending.
    Changing the terms of a quote that isn't pending puts it back to pending.
  - Only an admin changes `id`, `rfq_id`, `vendor_id` or `created_at`.
  - So `accepted` means the buyer accepted these terms, and Total Order Value can trust it.
- **A plan cap must hold under concurrent requests, not just sequential ones.**
  `enforce_product_cap()` and `enforce_lead_cap()` take
  `pg_advisory_xact_lock(hashtext(vendor_id::text))` before they count (`20260923082118`).
  Without it, 10 simultaneous HTTP inserts at one free slot got 2–5 through, in 9 of 10
  rounds. Any new count-then-decide trigger takes the same lock.
- **Any signed-in user may read any ACTIVE open-marketplace RFQ (Andy, 2026-09-22).**
  `rfqs_select` works like an open sourcing board on purpose. It does not check that the
  reader is a vendor. Settled; do not "fix" it. Signed-out visitors read none: the policy is
  `TO authenticated` (RFQ/leads R1, Mitra 2026-10-02, migration
  `20261002195808_rfqs_select_signed_in_only.sql`, applied 2026-10-03), and `/leads` and seller home ask
  them to sign in instead of saying there are no requirements. Harness
  `scripts/rfq-leads/r1_anon_lockdown.sql`.
- **Every migration is a committed file named by its LIVE version (Master Prompt 12,
  2026-09-23).** Applying through the MCP is not enough. Apply, read the version the
  database stamped, and name the file `<that version>_<name>.sql` with statements equal to
  what was applied (md5-compared). Reports cite the file's raw GitHub URL. Older files use
  authored timestamps (`MIGRATIONS.md`), and 45 live migrations, the whole base schema
  among them, are in neither repo.

### Seller registration (Mitra, 2026-11-13; onboarding audit fixes 1–20)
Migrations `20261113100000`–`100400` and `100900` (the last one ships after both apps); harness
`scripts/onboarding/registration.sql`, `reach.sql`, `race.mjs`; specs `tests/local/registration-fixes.spec.ts`.
- **A registration is one database transaction: `submit_vendor_registration(submission, payload)`.** The browser
  uploads the files, then sends everything once; the function checks it all (the same rules as
  `src/lib/registrationValidation.ts`, which `scripts/registration-validation-check.mjs` compares) and writes the
  profile, documents, premises photos, first product, catalogue, contract, consent and the registration together,
  under a lock per seller, and answers a repeated submission id with the first answer. Nothing else registers a
  seller. Never write `onboarding_complete` or `office_photos` from a browser: the database refuses both
  (`trg_vendor_profiles_registration_guard`, migration `100900`).
- **Where a registration stands is `my_seller_registration()`** (none, pending, rejected, registered, exempt) and
  `seller_registered(uuid)`; the app reads it through `useSellerRegistration()`. `vendor_registrations` keeps every
  submission and decision.
- **Publishing needs a registered seller** (Mitra D1): a new listing, video, catalogue, ad or quote is refused with
  "Finish your seller registration first" (`trg_0_registered_seller`, `admin.require_registered_seller()`) while the
  `seller_registration_required` switch is on for the account. Plan checkout and revealing a buyer's phone already
  needed `onboarding_complete` (`subscription_checkout_gate()`, `call_buyer_contact()`). Existing content stays. The six demo sellers are exempt (`admin.registration_exempt`, D2). A new way to publish
  gets the same trigger.
- **Sellers outside India** (D5, D9) register only where the `overseas_seller_registration` switch allows, with their
  own country's documents; Cosora approves them (`admin_vendor_registration_decide()`, Cosora-Admin › Registrations;
  approval needs a signed agreement). They buy plans and ads; the invoice has no Indian place of supply and is IGST.
  GST on those sales is for the CA to confirm (ToDo).
- **Premises photos are reviewed before buyers see them** (D3): `vendor_premises_photos` rows (at most 12 not
  rejected, in the seller's own folder), decided by `admin_premises_photo_review()` (super admin, product
  moderator; a rejection needs a reason the seller sees). The approved URLs are cached in
  `vendor_profiles.office_photos` by a trigger; the store reads only that. Never show a stock picture instead.
- **The Free plan keeps one PDF catalogue** (D6, `subscription_plans.limits.catalogues_max`, counted under a lock in
  `enforce_catalogue_plan()`; rejected ones don't count). The registration's first PDF goes through review like
  any catalogue.
- **"International supplier"** (D10) is shown, and the Supplier location filter (`feed_products(p_supplier)`) lists,
  a registered seller outside India only: `feed_products` returns `vendor_country_code` only once registered, and
  the app reads `registeredCountry()`. Trade buyers (Exporter, Importer, Wholesaler, Distributor, Corporate;
  `admin.viewer_trade_buyer()`) see those sellers a little higher: ×1.10 in search (`match_products`), +1.0 in the
  trending feed. Bounded on purpose; don't widen it without Mitra.
- **The buyer's Call reaches the business number; the mobile is WhatsApp only when the seller opted in** (D8).
  Cosora's own WhatsApp messages need the separate opt-in (`set_contact_consent()`); at registration it starts ticked
  since 2026-12-09 (Mitra), with the offers boxes, and the seller can untick it.
- **The documents step can be skipped** (Mitra, 2026-12-08: "skip the document upload for now"; "Everything allowed",
  "Overseas too"; migration `20261208171205`). `documents.skipped = true` sends no identity document, and none may ride
  with it (`invalid_registration`). An Indian seller who skips is registered with every right; an overseas one waits, and
  `admin_vendor_registration_decide()` refuses approval until the business registration and owner's ID are on file and
  not rejected (`documents_missing`). Seller Home's `<DocumentsMissingAlert>` reads
  `seller_home_summary().review.documents_missing` and links to /kyc, where every required document (overseas too, and
  GST once a PAN is on file) can be added. Paid ad campaigns still need the approved PAN / owner's ID. Accepted risk:
  sellers with no identity document can list and quote (`securityflags.md`, 2026-12-08).
- **Registration asks for the business type (and optional capabilities) only;** states served and capacity are
  asked for on Business Profile (D4).
- **A seller may be several business types; categories and the first product can wait** (Mitra, 2026-12-09; migration
  `20261209100000`, `documentation/vendor-onboarding-tweaks-plan-2026-12-09.md`).
  - `vendor_profiles.business_types` holds every type picked, in order; `primary_type` is the first and `business_type`
    the labels joined, kept in step by `trg_vendor_profiles_business_types` for every writer (an older writer of
    `primary_type` alone gets a one-item list). A new reader of "what kind of business" reads `business_types`.
  - `submit_vendor_registration()` takes no categories, and neither a first product nor a catalogue ("Skip categories for
    now", "Skip the product for now"). Neither changes what a registered seller may do.
  - The registration's first product asks its sub-category's own questions (`getFieldsForCategory` with the vocabulary,
    as Upload does; MOQ asked once) and is stored as Upload stores a listing: `listingColumns()` (`src/lib/listingColumns.ts`)
    for the columns, the rest in `attributes`, checked by `attributes_problem('product', …)`.
  - Colour questions offer `COLOUR_PALETTE` (30 colours; `attribute_definitions` the same, change both together); garments
    have a colour question on the apparel common layer.
- **A seller's pictures have no size limit** (Mitra, 2026-12-09, "remove the 5mb limit"): premises, product, banner and
  office photos are shrunk in the browser to 1600 px before upload, so `pictureProblem()` checks the type only. KYC
  documents keep their limits.
- **"Use current location" at registration finds the business address precisely** (2026-12-09; `src/lib/sellerLocation.ts`):
  the most precise of several readings over up to 8 s, OpenStreetMap's reverse geocoder (road, locality, town; BigDataCloud
  if it fails), and the map at the exact point. It fills blank fields and ones an earlier tap filled, never a typed value.
  The Privacy Policy names OpenStreetMap and the CSP allows `nominatim.openstreetmap.org`. Street-level addresses as good as
  Google Maps' would need a Google Geocoding API key. Buyers' location stays approximate (`reverseGeocode.ts`).
- **A file a seller's row points at must be in Cosora's own Storage** (2026-11-13 review). Check it with
  `public.own_storage_object(url, bucket, owner)`, which reads the project's address from `admin.storage_origin`
  (a local stack sets its own row). Matching only the path lets another host serve different content after review.
- **The registration's steps are browser history entries** (2026-11-14). Move between steps only with `goToStep()` and
  `goPrev()` in `Onboarding.tsx`, never `setCurrentStep()`: the step is read from the history entry (`StepEntry`), so the
  phone's back walks the steps. A visit is a guard entry, then step 1, then one entry per step (the contract screen is
  its own); back from step 1 lands on the guard, which asks before leaving. A new screen inside the form gets its own
  entry, and a new link out of it goes through `leaveTo()`. On submit the form returns to the guard and Seller Home
  replaces it.
- **A seller's registered country is not the browser's to change** (`admin.sync_vendor_country_code()`), and
  **nothing goes live while a registration waits or was sent back** (`trg_hold_until_registered`).

### An edit to approved content goes back to review (Mitra, 2026-10-10)
- A seller's change to anything buyers see on a live listing, video or catalogue (pictures included) sends it back
  to `under_review`, hidden from buyers until a moderator approves it. Staff see what changed (the **Edited** badge
  and its list in Cosora-Admin). Enforced in the database (`20261010124955_listing_edit_rereview`), not only by the
  vendor app's Save, because the API reaches the tables directly.
- Not an edit: status changes (unpublishing, the plan pausing or resuming a listing), counts other people move,
  moderation fields, anything a moderator, the service role or a scheduled job writes.
- A new column buyers see is an edit automatically (the trigger compares whole rows minus a list of non-content
  columns). A new column that is NOT content (a counter, a timestamp, a derived value) must be added to that list in
  `admin.listing_edit_rereview()`, or every update of it by the owner sends the item back to review.
- Follower counts are the database's (`follows_count_sync`); a seller can't follow their own business.
- Catalogues are reviewed in Cosora-Admin › Catalogues like listings and videos: a rejection needs a reason, the seller
  sees it, approving clears it (`20261010133347_catalogue_review.sql`).

### Decisions of 2026-10-10 (Mitra)
- **Reviews:** a buyer may review a seller or a listing without having dealt with them (no quote, chat or order
  needed). A seller still can't review their own business (`guard_review_write`).
- **Following page:** keeps "Looking for New Brands?" and "Most Popular" (other sellers, labelled); the followed sections
  show followed sellers only.
- **Account managers:** managers and super admins give staff the account-manager role and assign them to sellers
  (`admin_set_role`, `admin_am_assign`; built that way in subscriptions P9).
- **Feature switches (2026-10-11):** all 11 subscription switches are on for everyone (Mitra), plan checkout included,
  although Razorpay still runs on test keys and no GST details are entered: an accepted risk logged in
  `documentation/securityflags.md`. Switching Razorpay to live keys and entering the GST details closes it.

### A row policy is not a column policy (2026-10-10)
- RLS decides which ROWS an account writes. Every column of a table is granted to `authenticated`, so on its own
  row an account can write any column: a count, a rating, a date, a status, a search vector, an order id.
- **A value the server owns needs a BEFORE trigger** that acts when `current_user = 'authenticated'`. Either ignore
  the browser's value (a new row gets the default, an edit keeps what is stored: right for counts, dates and vectors,
  because a form that sends the whole row back still saves) or raise (right for a status or anything that was paid
  for or reviewed). The writers that are meant to move it must be definer functions or the service role.
- **A status that has RPCs moves only through them.** Do not also allow the owner to set it directly "for the app":
  `paused_by_vendor`, set by hand from a draft, was a free and unreviewed ad one `resume_ad_campaign()` later.
- **When a table gets a new column, ask who owns it.** When a new table is written by browsers, run
  `scripts/security/full-test/own-row-columns.mjs` against it and read the list.
- **Test a write with `Prefer: return=minimal`** and read the database afterwards. Asking for the row back fails on a
  table with private columns before the write is tried, which reads as "refused".
- Guards in force: `documentation/technicalimplementation.md`, "Server-owned values and the advertising path".

### Postgres facts that are not guessable (all cost a failed migration to learn)

- **A generated column cannot reference another generated column.** `fts` therefore inlines
  the whole `search_text` expression rather than reading the column. They cannot drift —
  both derive from the same own-row columns — but the duplication is deliberate, not an
  oversight to "clean up".
- **`array_to_string` is STABLE, not IMMUTABLE**, so it cannot appear in a generated column.
  `public.immutable_array_to_string(text[], text)` is the narrow wrapper that makes
  `pattern`/`occasion` indexable. Do not widen it to other element types.
- **A generated column cannot run a subquery**, which is the entire reason `category_name`
  is denormalised onto `products` (synced by a BEFORE `UPDATE OF category_id` trigger).
  Category is the best-populated field on the table and the single most valuable search
  signal — a query for `t-shirt` matches "Ribbed Tank Top" only through its category.
- **`UPDATE ... OF <col>` fires on the columns NAMED as a target, not on the ones whose
  values changed.** That is what makes the category-rename cascade
  (`UPDATE products SET category_id = category_id`) work; it looks like a no-op and is not.
  Verified against this database.
- **`pg_net` registers against the `public` schema but its FUNCTIONS live under `net`.** The
  cron poller calls `net.http_post`. The extension namespace and the callable namespace are
  not the same thing here. This is also why `get_advisors` reports
  `extension_in_public: pg_net` and why that warning is **left alone**: all 12 of its
  functions are in `net` and **zero** are in `public` (verified via `pg_depend`), so nothing
  is actually exposed. `ALTER EXTENSION pg_net SET SCHEMA` would try to relocate objects out
  of a schema the extension creates for itself, and the only thing it would buy is silencing
  a cosmetic lint on the surface that carries the embedding cron.
- **A SECURITY DEFINER function pinned to `search_path = public` cannot resolve pgvector's
  `<=>` operator at all.** Every function touching embeddings needs
  `set search_path = public, extensions`.
- **`if not (<nullable expr>) then ... end if;` DOES NOT FIRE when the expression is NULL,
  which turns a self/admin guard into no guard at all.** The `ad_category_benchmarks` pattern
  `if not (vid = auth.uid() or public.is_admin()) then return null; end if;` looks airtight and
  is not: with no JWT, `auth.uid()` is NULL, so `vid = auth.uid()` is NULL,
  `NULL or false` is NULL, `not NULL` is NULL, and `if NULL then` is skipped — the function
  falls through and returns real data to an unauthenticated caller. **Verified against this
  database**: `vendor_buyer_geography` returned a full result when called with an explicit `v`
  and no JWT, until the test became
  `if not (coalesce(vid = auth.uid(), false) or coalesce(public.is_admin(), false))`.
  **`ad_category_benchmarks` still has the original shape and still carries its default PUBLIC
  execute grant** — low impact (its output is anonymised peer aggregates) but it is the same
  hole, left alone here rather than changed underneath `CompetitorAds.tsx`. Any new
  self-guarded function must coalesce.
- **`INSERT ... ON CONFLICT DO UPDATE SET c = EXCLUDED.c` needs SELECT privilege on `c`**
  (found in the admin completion Phase 4b rehearsal, 2026-09-28). That is what supabase-js
  `.upsert()` sends. On a table with column grants, an upsert that writes a column the caller
  can't read fails with 42501, even on the caller's own row. A plain UPDATE or INSERT, a SET
  from a literal, and `ON CONFLICT DO NOTHING` need no SELECT on the columns they write.
  Before revoking a column, rehearse every write path that touches it as `authenticated`.
- **`create or replace function` with an ADDED parameter does not replace — it OVERLOADS.**
  Adding `max_distance` to `match_products` left the old 4-arg version in place; both
  accepted the 3-arg call `search_products` makes, Postgres raised
  `42725: function ... is not unique`, and **all search failed in production**. Any
  migration that changes a function's parameter list must `drop function` the old
  signature explicitly, and that drop must be in the migration file or a fresh deploy
  recreates the ambiguity. Dropping also discards grants, so re-assert them after.
- **Eight scheduled jobs run** (Mitra, 2026-09-27). All twelve pg_cron jobs were deleted on
  2026-09-26 (`20260926082046`). The essential ones came back on 2026-09-27
  (`20260927153142_restore_essential_cron_jobs.sql`), each from its latest definition:
  - `account-deletion-sweep` (03:41 UTC) and its alarm (03:43);
  - `subscription-expiry-sweep` (03:29);
  - `ads-schedule-sweep` (every 5 minutes);
  - `faq-snapshots-refresh` (hourly at :17);
  - `embedding-health-log` (every 10 minutes);
  - `fx-rates-refresh` (16:30);
  - a new `cron-history-prune` (03:11), which deletes `cron.job_run_details` rows older than
    14 days. That table was 145 MB of a 212 MB database.

  Restored 2026-10-06 (Mitra, `20261006165817_restore_embedding_jobs.sql`): `embedding-worker` and
  `vendor-catalog-recompute` (every minute), `embedding-health-alarm` (:05, :15, …), and the two
  cache/rate-limit prunes (03:17, 03:23), each from its last definition, verbatim. OpenAI answered
  again (a search was embedded on 2026-10-05). Admins see every job's last run on Cosora-Admin's System Health page
  (`admin_cron_status()`). Don't add or re-create a job without Mitra's say-so.
- **A SQL statement that does nothing still SUCCEEDS — that is how a cron job lies.**
  The embedding worker was `select net.http_post(...) where exists (<vault secret>)`.
  With the secret absent the WHERE was false, zero rows came back, and pg_cron recorded
  `status = 'succeeded'` **3,960 times over three days while nothing was embedded**. A
  scheduled job whose work is conditional must RAISE when it cannot do work it has
  (see `20260909130000`), or the outage is invisible. Never treat a green
  `cron.job_run_details` as evidence that a pipeline ran.
- **Vector search always has a nearest neighbour, so it never returns "no results".**
  Without a distance cutoff every query — including gibberish — returned the entire live
  catalogue presented as matches. `match_products.max_distance` (0.80) exists for this.
  It is calibrated against real measured distances (real queries' nearest 0.30-0.52,
  gibberish 0.83) on a **26-product** catalogue; re-measure as the catalogue grows. The
  FTS branch is deliberately not thresholded.
- **Facet option strings are compared to column values EXACTLY.** `searchFilters.ts`
  offered gender `Boys`/`Girls` and pre-scoped kids queries to `Boys`, but
  `products.gender` only ever holds Men / Women / Kids / Unisex — so **every kids, child
  and baby search returned zero results**, and the 4 Unisex listings were unreachable.
  Any facet vocabulary must be checked against `select distinct <col>` on live data, not
  against what the UI copy suggests.
- **Postgres grants EXECUTE to PUBLIC by default.** `grant ... to service_role` alone does
  not restrict anything; the matching `revoke all ... from public, anon, authenticated` is
  the part that does the work.
- **On Supabase there are TWO independent grants exposing a function, and revoking one
  proves nothing.** Three migrations in this project "hardened" functions with
  `revoke execute ... from public` and **all three were no-ops from the day they were
  written** — `reject_vendor_content` stayed `anon`-callable for over a month. The cause is
  NOT drop-and-recreate wiping grants (no migration ever dropped them; `20260801102505`
  used `ALTER FUNCTION ... RENAME` specifically to preserve the ACL). It is that Supabase
  registers `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon,
  authenticated, service_role` in `pg_default_acl` for **both** the `postgres` and
  `supabase_admin` grantors, so every function born in `public` carries explicit per-role
  grants that revoking the PUBLIC pseudo-role never touches. Read the ACL to tell them
  apart — a leading `=X/postgres` with an **empty grantee** is PUBLIC; `anon=X/postgres` is
  the named role. `set_account_status` had the exact inverse shape (PUBLIC only, no `anon`
  grant), so for that one `from anon` was the no-op. **Revoke both, then confirm with
  `has_function_privilege('anon', oid, 'EXECUTE')`.** A revoke that runs without error is
  not evidence of anything.
- **A single-row CTE can be re-executed once per outer row, turning O(1) into O(N x M).**
  `match_vendor_rfqs` held the vendor's category set in a `with v as (...)` CTE and scored
  each open RFQ against it. Postgres inlined the CTE and pulled its correlated subquery into
  the nested loop: `SubPlan 1 -> Aggregate (loops=2003)`, ~2.07M product row reads for one
  call, **98% of the query's buffers**, 1,991 ms. `with v as materialized (...)` fixed it —
  loops 2003 -> 1, **52x faster**. Where a CTE holds one constant row that every outer row
  reuses, MATERIALIZED is a correctness-of-plan requirement, not a style preference. Nothing
  in the source hints at this; only `EXPLAIN (ANALYZE, BUFFERS)` shows the `loops=` count.
- **pgvector's HNSW index is only used when the query vector is a constant or parameter at
  execution time.** Ordering by a vector that arrives from a JOINED table produces a
  `Seq Scan` + join filter (measured: 2,039 ms over 10k rows), while the identical query
  with the vector as a literal gets `Index Scan using products_embedding_idx` (2.5 ms warm).
  A function PARAMETER behaves like the literal, which is why the real RPCs are fine — but
  it makes any ad-hoc benchmark that joins to a vectors table measure the wrong thing.
  A scalar subquery (`(select embedding from cur)`) resolves as an InitPlan and **does**
  keep the index; extra `ORDER BY` tiebreakers after the `<=>` are fine too, handled by an
  Incremental Sort. Both verified on this database at 10k products / 2.5k videos.
- **A trigger that must see rows RLS hides needs a SECURITY DEFINER helper; the trigger
  itself must stay INVOKER.** The plan-cap triggers start with
  `if current_user <> 'authenticated' then return new`. Inside a definer function
  `current_user` is the owner, so making the trigger definer silently disables the cap for
  everyone. Left as invoker, whatever it reads is filtered by the caller's RLS: `rfqs_select`
  hides a CLOSED RFQ even from the vendor who quoted it. An in-trigger count then
  under-counts past quotes on RFQs closed since (a cap bypass), and an in-trigger lookup reads
  NULL. `rfq_targets_vendor()` (and `lead_cap_used()` until it was dropped, 2026-12-05) is the pattern: definer, pinned `search_path`, raise `42501` unless
  asked about the caller (with `is distinct from`), EXECUTE to authenticated only. Return the
  narrowest answer the trigger needs, never a column RLS would hide.
- **A count-then-decide trigger races under real concurrency, and a single SQL session cannot
  show it.** Each concurrent transaction counts before the others commit, so all of them see
  the same free slot. The 2026-09-16 probe reported "no race" because its "concurrent"
  inserts ran one after another in one session. Real parallel HTTP requests
  (`scripts/cap-race-check.mjs`) broke both caps in 9 of 10 rounds. The fix is a
  per-key `pg_advisory_xact_lock` before the count. It works because each plpgsql statement
  in a VOLATILE function takes a fresh snapshot under READ COMMITTED (PostgREST's default),
  so the waiter's count sees the row the lock holder just committed. It would not work
  under REPEATABLE READ. Test a race with separate connections, never with one session.
- **PostgREST pool exhaustion does not show up as an error. It shows up as a 10–15 s stall
  with HTTP 200.** When PostgREST cannot get a pool connection within 10 s it returns
  `504 PGRST003`, and Supabase's gateway retries it, so the client sees a slow success. In
  the 2026-09-23 load test the client error rate was 0% while `postgrest_logs` held the
  PGRST003s. Look for pool trouble there, and in latency tails, never in client error rates.
  PostgREST's pool here tops out at ~11 connections, whatever the load.
- **`cron.job_run_details` is never pruned, has no `jobid` index, and is 63% of the database**
  (120 MB of 190 MB on 2026-09-23, +~3,000 rows/day). It belongs to `supabase_admin`:
  `postgres` can DELETE from it but cannot index it. Read it only by walking `runid`
  backwards with a LIMIT. A `max()` or `where jobid =` over it is a full scan, which is what
  made `embedding_pipeline_health()` take 64 s under load. Pruning it is an open retention
  decision. Note that `embedding-health-alarm` surfaces failures as rows in this table.
- **Deleting a vendor account is not a one-statement cascade here.** `auth.users` →
  `profiles` → `vendor_profiles` / `products` does cascade. But deleting a product fires
  `trg_products_sync_vendor_catalog`, which INSERTs into `vendor_catalog_recompute_queue`
  (FK → `vendor_profiles`), so in one cascade the product deletes can hit a vendor row
  that is already gone, and the whole delete aborts. `messages.quote_id` / `rfq_id` and
  `rfqs.product_id` are NO ACTION, and `vendor_contracts` is RESTRICT. Delete children first:
  conversations, RFQs, ads, products, then the user. `scripts/loadtest-cleanup.sql` is the
  worked example.
- **Production holds no load-test population since 2026-09-23.** `scripts/loadtest-cleanup.sql`
  deleted all 370 `loadtest-*@cosora.test` accounts and their content, leaving 20 real
  accounts and 26 live listings. Row counts are now real usage. Any check that signs in as
  `loadtest-*` (the k6 harness, `mp12-sourcing-loop`, the cap and quote scripts) needs a new
  population first. Create it with the same email pattern and `[LOADTEST]` tags, so the same
  script can remove it.
- **GoTrue returns HTTP 500 "Database error querying schema" for any user row with NULL in
  `confirmation_token`, `recovery_token`, `email_change_token_new` or `email_change`.** It
  fails before the password is checked, so a user seeded by raw SQL looks perfect in
  `auth.users` and cannot log in. Seed those four as `''`. All 370 load-test users had this
  until 2026-09-23.
- **pg_cron runs each job in ONE transaction, so a job that RAISEs rolls back its own
  logging.** Recording health history and raising an alarm therefore cannot live in the same
  job — `embedding-health-log` (records, never raises) and `embedding-health-alarm` (raises,
  writes nothing) are split for exactly this reason, not for tidiness.
  `account-deletion-sweep` and `account-deletion-sweep-alarm` are split the same way (MPF-27,
  2026-09-25): a raise in the sweep would roll back its SQL fallback.
- **A guard's md5 comes from the migration FILE, not from a database.** A guard such as
  `if md5(prosrc) <> '…'` must pin the body the earlier file creates, with LF line endings. The local stack can
  hold the same body with CR LF (a file piped in from PowerShell, or pasted into the SQL editor), and a value read
  from it refuses on production (subscriptions P4, 2026-10-09). `scratchpad/release/guards.mjs` in that session
  checks every guard against the files.
- **The Supabase tool rewrites `\uXXXX` in the SQL it carries** into the character itself. Text that must reach
  the database as a backslash-u (a regex of invisible characters, an `E''` string) is sent with a placeholder and
  restored in SQL, `replace(q, '~~BS~~', chr(92))`. Send any long migration inside a statement that checks its md5
  before `execute`: that is what caught this.
- **A paste into the SQL editor puts CR LF inside function bodies.** Hand over the file wrapped as
  `do $a$ declare q text := replace($m$<file>$m$, chr(13), ''); begin if md5(q) <> '<md5>' then raise …; end if;
  execute q; end $a$;` and the bodies equal the file's.
- **Inside a PL/pgSQL exception handler, `SQLSTATE` and `SQLERRM` are variables.** A
  statement there that names a column `sqlstate` fails, and a nested
  `exception when others` then swallows that too: a failure log that records nothing. The
  MPF-23 rehearsal caught exactly that on 2026-09-25. Call such a column something else
  (`error_code`).
- **Storage's CDN runs as Smart CDN on this Free-plan project** (measured 2026-09-24, Phase
  23), although Supabase documents Smart CDN as Pro only. Responses carry `x-smart-cdn: true`;
  the edge keeps a copy until the object changes, and an overwrite invalidates it in ~47 s
  (three trials). It serves a cache hit whatever cache headers the client sends, and sends no
  `Age`. So Cache-Control max-age bounds browsers, not the edge. If Supabase ever turns it off
  for Free, the edge falls back to max-age. Re-measure with `scripts/faq-cdn-propagation.mjs`.
- **`pgmq.read()` sets the visibility timeout in the same statement that returns the rows**,
  so concurrent readers get disjoint sets and can safely be run in parallel. Demonstrated on
  this database: with 30 messages queued, two successive `embedding_jobs_read(20, 90)` calls
  returned 20 and 10 with **overlap 0**. This is what makes the adaptive dispatcher (several
  concurrent worker invocations per tick) safe. It holds across ticks only because
  `VT_SECONDS` (90) exceeds the tick interval (60).
- **Cosora-Admin review 2026-11-22: the rules the High batch settled** (LIVE 2026-11-22, buyer 4bf0ea3, admin c974fdb; plan `documentation/admin-review-high-fixes-plan-2026-11-22.md`):
  - **No admin action on a seller's plan leaves their autopay running** (Mitra, "Cancel autopay too"). Cancel, plan
    change and the 7-day close refuse while a mandate is live (`admin.vendor_has_live_mandate`, hint `autopay_active`);
    Cosora-Admin turns it off first through `subscription-autopay` `admin_cancel` and retries (`withAutopayOff`). A new
    admin action that changes a seller's plan does the same.
  - **A paid order is stale only when its credit is gone, never because a price changed** (`subscription_fulfil`). A price
    is frozen on every order and mandate, as the plan prices rule says; the F07 check stays for credit counted twice.
  - **An invoice credited into a later plan isn't refunded on its own** (Mitra: "the difference between the plan should
    only be taken at the transaction"): `superseded_at` refuses it in `admin-refund-payment` and in `canRefund`.
  - **Totals are live money** (Mitra, "Exclude, show separately"): Payments and Reports count `payment_mode` live (and a
    free ₹0 order); test-key and demo payments are shown on their own line. Every money row says its mode: ad orders
    since `20261122100100` (all earlier ones are test money; `razorpay-create-order` records it).
  - **A paid ad order is refunded from Cosora-Admin through Razorpay** (Mitra): `admin-refund-payment` `{ adOrderId }`,
    `ad_order_refund_claim` / `_record`, the refund webhook matched by the refund id in `subscription_refund_event`. A
    paid campaign Cosora rejects or suspends flags its order (`refund_review`); finance refunds it or says why no refund
    is needed (`admin_ad_order_resolve`, in the Admin Log).
  - **A credit note is shown and downloadable wherever its invoice is** (Mitra): Cosora-Admin Invoices and the seller's My
    Payments; `invoice-render` `{ creditNoteId }` draws it once into the invoices bucket (`pdf_path`).
  - **A moderation decision applies only to the content the moderator saw.** A listing's revision (`admin.listing_revs`)
    moves with its content, photos and PDFs, never its status or counters; decisions go through `admin_listing_decide`
    (SECURITY INVOKER, so every moderation guard still decides as the admin). Overturning a rejection is confirmed and
    tells the seller. A new moderated table gets the revision triggers.
  - **A submitted KYC document is never changed in place**: no update path for the seller, uploads never overwrite.
  - **A staff account on a temporary password may change it and nothing else**, in the edge functions too: they confirm
    the caller with Supabase Auth (`verifiedUser`) and refuse `must_change_password`.
  - **A blocked keyword is 3+ characters and absent from ordinary business messages** (`admin.keyword_breadth_problem`),
    as a flag pattern already had to be.
  - **A dialog never throws away typed work without asking**, and Back closes a dialog rather than leaving the page
    (Cosora-Admin `Modal`). Admin lists that can grow read pages from the database (Vendors: `admin_vendor_list`).

- **Cosora-Admin review 2026-11-22: the rules Medium batch 1 settled** (LIVE 2026-11-22; plan `documentation/admin-review-medium1-plan-2026-11-22.md`):
  - **An admin page's tabs, filters and searches live in its address** (`useUrlState` / `useUrlFilters` in Cosora-Admin's
    `src/hooks/useUrlState.ts`: replace, never push; a default is left out). A new list page does the same.
  - **Back on a detail page is `<BackLink fallback label>`** (Cosora-Admin): back in the app's history when there is some
    (React Router's `idx`), else the list. Sign-in returns to the page asked for (`safeReturnPath`).
  - **A moderation queue reads 50 at a time by (created_at, id)**, oldest first on its review tab by default, with the order
    in the address (Mitra, "Toggle on the page"; `lib/queuePaging.ts`, `QueueSortToggle`). A new queue uses them.
  - **A decision on something another moderator may decide carries what was seen**: listings their revision (AR-H10),
    premises photos their status, KYC documents their `reviewed_at`, reported reviews the report ids on screen. The
    database refuses a stale one with hint `changed_since_loaded`, and the page refreshes. A new decision RPC does too; the
    old signature stays until both apps have shipped.
  - **Suspension's own words list what it stops** (`set_account_status`'s notice, Cosora-Admin's account card): messages,
    calls, requirements, quotes, products, videos, catalogues, ads, reviews. Change the list with the policies.
  - **A list a staff page shows whole comes from the database grouped or paged, never as raw rows** (Geography's
    `admin_vendor_location_counts` returns one JSON value: an RPC returning rows is capped at 1,000 like a table read).
  - **Every failed plan refund is a `refund_failed` billing incident**, marked when its 7-day guarantee is already closed.
  - **System Health watches every scheduled job**: its overdue gap is twice the job's own schedule
    (`expectedGapMinutes`); a new job needs only a purpose line in `JOBS`.
  - Kept as decided: the chat review page reads the whole chat (Mitra, AR-M18), now without a reload on every focus.
- **Cosora-Admin review 2026-11-22: the rules Medium batch 2 settled** (LIVE 2026-11-22; plan `documentation/admin-review-medium2-plan-2026-11-22.md`):
  - **Customers is rebuilt by a job every 10 minutes** (Mitra, 2026-11-22, "Add a 10-minute job";
    `customer-summary-refresh` → `admin.customer_summary_rebuild()`, which records its last error). The page reads
    `admin_customer_refresh()` for the time and never rebuilds. This replaces "Don't schedule it" under Customers above.
  - **A page with an edit form asks before its edit is lost**: `useUnsavedChanges(dirty)` (Cosora-Admin) for a page,
    `Modal`'s own guard for a dialog.
  - **After any money action, every money list refreshes** (`refreshMoney()`, `lib/moneyRefresh.ts`); a new money list
    adds its query key there.
  - **The panel re-reads who the admin is** every minute, on focus and after any refused read, so a changed role reaches
    an open tab; the database already checks the role on every call.
  - **A link to another section shows only to roles that can open it** (`<RoleLink section to>`).
  - **A picture someone else wrote is shown in Cosora-Admin only from this project's Storage** (`ownStorageUrl()`).
  - **A page's explanation is an `<Explainer>`**: closed on phones, plain words, no table or function names.
  - **Ad money counted on Ads Monitoring is live money in India-time days**, as on Payments and Reports.
- **Cosora-Admin review 2026-11-22: the rules Medium batch 3 settled** (LIVE 2026-11-22; plan
  `documentation/admin-review-medium3-plan-2026-11-22.md`):
  - **A video goes live only with a file and within 60 seconds**, checked on the move to live
    (`admin.video_live_requirements`); a bulk approve leaves the others for a decision of their own.
  - **Cosora-Admin sends a Content-Security-Policy** (`vercel.json`): scripts from the site only; connections to Supabase,
    the password-breach check and OpenStreetMap tiles; images and media from any https host (stored addresses vary). A
    new external script, API or embed must be added there, or the browser blocks it. The site is noindex.
  - **A staff-wide live figure is computed once and shared** (Live Activity: 30 s per window, `admin.live_activity_cache`),
    never once per open tab.
  - **A feature switch saves only over the version loaded** (`p_expected_updated_at`).
- **Cosora-Admin review: the rules Low batch 1 settled** (LIVE 2026-11-23):
  - **An overseas registration is approved only after its documents are reviewed** (Mitra, 2026-11-23, "Overseas only";
    `documents_unreviewed`). Indian registrations can still be approved first.
  - **vendor_ops reviews KYC documents** (Mitra, 2026-11-23), with support and super admins (`admin.vendor_document_decide`).
  - **A blog button link is https://, a Cosora path, mailto: or tel:** (`blog_href_ok()`, checked in `blog_blocks_valid` and
    the hero settings save). A new blog link field uses it.
  - **Cosora-Admin shows times in India time** (`lib/ist.ts`); a new time on a page uses it, never `format(new Date…)`.
  - **A banner destination is checked against the app's routes** (`lib/cosoraRoutes.ts`, a copy of App.tsx's paths): refresh
    it when the app adds a page a banner may point at.
- **Cosora-Admin review: the rules Low batch 2 settled** (LIVE 2026-11-23):
  - **Cosora-Admin's tabs are a tab list** (`Tabs` in `ui.tsx`: role tab, aria-selected, arrow keys). A new tab strip uses
    `Tabs`, never a row of buttons with `aria-current`.
  - **A picture that fails to load shows "Picture unavailable"** (`lib/brokenImages.ts`, installed in `main.tsx`); an `<img>`
    with its own fallback sets `data-own-fallback`.
  - **An id from the address is checked before it is read** (`isUuid()`, `lib/uuid.ts`): a malformed one is "not found".
  - **Sign-out in Cosora-Admin is this browser only** (`scope: "local"`).
  - **System Health shows the embedding cost and the buyer site's CSP reports** through `admin_embedding_usage()` and
    `admin_csp_violations()`; a new System Health reader is a definer function gated on super_admin / vendor_ops with a
    capped page.
- **Cosora-Admin review: the rules Low batch 3 settled** (LIVE 2026-11-23):
  - **Every confirmation in Cosora-Admin is `useConfirm()`** (`components/Confirm.tsx`), never the browser's `confirm()`;
    `danger: true` for anything that removes, refunds or can't be undone (focus starts on Cancel).
  - **A link to one record opens it from the address and then cleans it** (`/leads?lead=`): read once, removed with
    `replace`, so the dialog's own history entry stays and Back closes it.
  - **A short table that must fit a phone uses `<Table fit>`**; a wide one keeps the 640 px floor and the "Scroll ›" cue.
  - **The demo restore tables stay** (`admin.demo_ads_offline`, `demo_catalogue_offline`; Mitra, 2026-11-23, "Keep for now").
  - **AR-H07 is Mitra's rule** (confirmed 2026-11-23): an upgrade charges only the difference, so a credited invoice is
    never refunded in full; refunds go on the newest invoice.
## Visit-level tracking — APPLIED 2026-09-08, and how it was verified

`engagement_events` + `log_engagement_event` are **live on the project** (migration
`20260907170000_engagement_events.sql`). Nothing is left to switch on. What was checked,
because none of it can be read off the schema:

- `node scripts/engagement-events-check.mjs` — **19/19**, and it writes real rows as real
  accounts, then deletes them. Covers: direct INSERT refused for anon / authenticated /
  the owning vendor (there is no INSERT policy at all); `viewer_id` taken from `auth.uid()`
  inside the function; `session_id` kept only when signed out and dropped when signed in;
  a **forged `p_vendor_id` ignored** in favour of the product's real owner; the status
  guard; a bad `event_type` and an unknown product id both returning cleanly; and RLS —
  the vendor reads their own rows, a buyer reads **nothing, not even events they generated
  themselves**, anon reads nothing.
- The **status guard** was proved in a self-rolling-back `DO` block (the demo vendor has no
  non-live product and a plan trigger refuses creating one — free plan allows 2 listings,
  they have 6): `product_notlive_dropped=t product_live_written=t cta_on_notlive_kept=t
  ad_notactive_dropped=t ad_active_written=t`, then `raise` rolled the whole thing back.
- **End-to-end through the real app**: a buyer searching `polo` and opening a result
  produced `search_impression ×2 (source=organic_search, query_text=polo)` →
  `search_click` → `product_view` **with `source=organic_search` preserved across the hard
  navigation**, which is the thing the 15-second `sessionStorage` marker exists to do.
  Two impressions for one search because impressions are counted **per vendor**, not per
  matching product.
- `src/lib/database.types.ts` was hand-written before access returned. It was diffed
  token-for-token against `generate_typescript_types` — **171/171 and 24/24 tokens
  identical**, so no regeneration was needed. Diff it again after any change here.

**A refused event is recorded, not lost** (MPF-23, 2026-09-25). `log_engagement_event()`
still returns normally, but any failure other than an unknown id is counted in
`admin.engagement_event_failures`, and Cosora-Admin's System Health page shows it. A new
event type or source must be added to `engagement_events`' CHECK constraints first, or
every such event lands there.

**The two `security_definer_function_executable` warnings on `log_engagement_event` are
expected and must not be "fixed".** `get_advisors` flags that `anon` and `authenticated`
can execute it. That is the entire design: a signed-out buyer's product view has to be
loggable, and the function is SECURITY DEFINER precisely so no client can INSERT into the
table directly. Revoking `EXECUTE` from `anon` would silently stop recording signed-out
traffic. The project already carries 67 of these same warnings for the same reason
(`increment_product_view`, `ad_impression`, `ad_click` among them). **0 ERROR-level lints.**

## Product semantic search — what is left to switch it on

Everything is built, applied and deployed. Search **works today** as keyword-only and says
so in the UI. Two steps turn on the semantic half, and neither can be done from a migration.

1. **Store the service-role key in Vault.** Run once in the dashboard SQL editor — never in
   a migration, so the key never enters git or a chat transcript:
   ```sql
   select vault.create_secret('<the project service_role key>', 'service_role_key',
     'Lets pg_cron authenticate to edge functions');
   ```
   The `embedding-worker` cron job is already scheduled and guarded on this secret existing,
   so it is inert until the row appears and starts working by itself afterwards. The anon key
   will **not** do: `generate-embedding` rejects anything that is not `role = 'service_role'`.
2. **Enable billing on the OpenAI account.** `OPENAI_API_KEY` is already set as an edge
   function secret. Verify with the probe branch, which spends no tokens and touches no
   queue: `POST /functions/v1/generate-embedding {"probe":true}` (service-role auth) →
   `has_openai_key`, `has_service_key`, `supabase_url_set`.
3. **Then enqueue the backfill** (26 live rows, drains in one cron tick):
   ```sql
   select pgmq.send('embedding_jobs', jsonb_build_object(
     'table','products','id',id,'text',search_text))
   from public.products
   where status = 'live' and embedding is null and length(trim(search_text)) > 0;
   ```
4. **Verify:** `select count(*) from products where status='live' and embedding is null`
   should reach 0, and the four queries that return nothing today — `summer beachwear`,
   `breathable office wear`, `wedding outfit`, `gym clothing` — should start returning
   sensible neighbours. Do that check by hand; at this catalogue size it is five minutes and
   it is the only thing that actually tells you the embeddings are good.

**Watch the spend — both buyer-facing OpenAI functions are rate limited (since 2026-09-10).**
- **`embed-query`**: callable by any holder of the public anon key; one OpenAI call per *novel*
  query (repeat queries come from `search_query_embeddings` and cost nothing), ~$0.00002 each,
  length-capped. Metered only on a cache miss by `embed_query_rate_check`: **30 per IP per 5 min,
  10,000 globally per hour**.
- **`image-search`**: one `gpt-4o-mini` vision call per photo and no cache, so it is metered on
  **every** call by `image_search_rate_check`: **10 per IP per 10 min, 10 per signed-in user per
  10 min, 300 globally per hour**. Its counters live in the same `embed_query_rate_limit` table
  under `img:`-prefixed keys.
- Both return `rate_limited` as a 200 and fail OPEN if the limiter itself errors. **Using up a
  global budget turns that feature off for everyone until the window rolls.** That is an accepted
  trade-off on both, because the alternative is an unbounded bill. Mechanism and history:
  `documentation/securityflags.md` and the 2026-09-10 changelog entries ("Master Prompt 6" for
  embed-query; "Photo search now refuses non-product images and is rate limited" for image-search).

**The per-IP key is the LEFTMOST `x-forwarded-for` entry. On this deployment that entry is the
caller's real address — tested, not assumed (2026-09-11).** A temporary probe build of
`image-search` echoed the headers it received, from a client whose public IPv4 was confirmed
independently. Six cases, 3 requests each, plus one via curl: no forged header, a forged single
IPv4, a forged `a, b` pair, a forged non-IP token, a forged IPv6 address, and a forged
`X-Real-IP`. What arrived was always exactly `<real>,<real>, <upstream proxy>`: **no forged value
in any position**, and `X-Real-IP` never arrived. **The LAST entry is a proxy address that changes
per request and must never be used as the key.** This is observed platform behaviour on one date
from one IPv4 client, not a Supabase guarantee, and community reports disagree. Re-run the probe if
the proxy chain may have changed. `embed-query` parses the header the same way but was not itself
probed; that is an open item in securityflags.md.

## Raising MAX_VIDEO_BYTES (the 90 MB / Pro-plan step)

Written down now so it is not a judgement call under pressure later. The order matters
and the first step is the one that cannot be automated.

1. **Upgrade the Supabase org to Pro.** Free caps the project's global file size limit at
   50 MB, which is where today's `MAX_VIDEO_BYTES` comes from.
2. **Raise Storage → Settings → Global file size limit in the dashboard. FIRST.**
   This cannot be done via a migration, via the Storage API, or via MCP — it is a project
   setting, not schema, and there is no SQL for it. Set it to the new ceiling (90 MB).
3. **Then** bump the two places that mirror it, together, in the same change:
   - `MAX_VIDEO_BYTES` in `src/lib/queries/videos.ts` (the client gate), and
   - the `product-videos` bucket's `file_size_limit` (the server-side gate, so bypassing
     the client gains nothing).

**Skipping step 2, or doing it after step 3, silently accomplishes nothing.** A bucket's
`file_size_limit` can never exceed the project's global limit — set the bucket to 90 MB
while the project is still at 50 MB and uploads keep failing at 50 MB with an error that
points at the bucket, which is the wrong place to look. The client constant would then be
advertising a ceiling the platform will not honour, so a vendor picks an 80 MB file, waits
through a long resumable upload on a phone connection, and gets rejected at the end.

Egress, not just size, is the real constraint — see "Media is rationed by the Supabase
Free plan" above. Raising the cap raises what a single view costs.

## Where the database is (since 2026-11-30)

Production is `cosora-mumbai`, ref `fjvwzcvaycjbzazcfpkj`, `ap-south-1` (pooler `aws-0-ap-south-1`). The old Sydney
project `vxdhhgdfubqedfpwfyrb` is frozen (170 `aa_region_move_freeze` triggers, jobs off) as the fallback: never apply a
migration to it, and never run `scripts/region-move/unfreeze.sql` on it while the apps use Mumbai. Before any
`db query --linked`, check `supabase/.temp/project-ref` says `fjvwz…`. An older note naming `vxdh…` means Mumbai now.

**A payment event the database couldn't save is answered 500 and left unfinished** (2026-11-30), so Razorpay sends it
again: check `ok`, never only the data. Refunds and disputes used to answer 200 and were lost.
`node scripts/webhook-retry-check.mjs` runs the real webhook; a new event type adds its refused case there.

**A job that "succeeded" may still have failed.** `customer_summary_rebuild()` keeps its error in
`admin.customer_summary_meta.last_error`. Check what a job was meant to change, not only its status.

## Bunny Stream — the deploy checklist (order matters, twice)

**The library since 2026-11-29 (Mitra: "make the new video library"):**
- Library `cosora-video-closeups`, id 825163, on the Bunny account whose key is `BUNNY_ACCOUNT_API_KEY` (buyer `.env`).
  The old library (2026-09) was on another account, and its key had been rejected since 2026-09-23.
- Storage replicated to Singapore (SG).
- Pull zone `vz-0977f502-156.b-cdn.net` (id 7103284): Volume network, Asia on, cache slicing and request coalescing on.
- Renditions 240p–720p, MP4 fallback on, originals kept, no content tagging or transcription.
- Hotlink protection allows `cosora.in`, `www.cosora.in`, `textile-spark-net.vercel.app`, `cosora-admin.vercel.app`
  and `localhost:8080`. Both sites send `strict-origin-when-cross-origin`, so the origin reaches Bunny.
- Tested against Bunny directly with production's 478×850 clip:
  - encoded in 17 s to 240/360/480p (480p MP4 3.5 MB);
  - with the site as referrer, the clip, poster and playlist answer 200, and 720p 404s;
  - with no referrer or another site, all answer 403;
  - a seek answered in 73 ms from SG1;
  - the test video was deleted.

Two settings here are **not retroactive**, which is the same shape of trap as the
storage-limit ordering above: doing them late looks like it worked and is not.

1. **Enable MP4 Fallback in the Bunny library's Encoding tab — BEFORE the first
   upload.** `bunny-upload-url` hands the client a `play_<res>p.mp4` playback URL
   because the reel viewer plays a plain `<video src>`, which cannot decode an HLS
   manifest outside Safari. Bunny only generates those MP4 renditions for videos
   uploaded *while the setting is on*. Turn it on afterwards and every already-uploaded
   video 404s forever — the fix is a re-encode or a re-upload, per video.
   **Verified done on 2026-09-06** (`hasMP4Fallback: true` on a real upload).
1b. **Hotlink protection is ON, and that is fine — do not "fix" it.** The library
   has "block direct URL file access", so every playback URL returns **403 to a
   request with a blank `Referer`** and **200 to one from `localhost:8080` or
   `textile-spark-net.vercel.app`**. A browser playing the reel always sends a
   Referer; `curl -I` and a script `HEAD` never do. Verified 2026-09-06 both ways.
   Anything that probes these URLs must send a Referer or it will report a
   catalogue-wide outage that does not exist — which is exactly what happened
   before `scripts/bunny-e2e-check.mjs` learned to probe both shapes. If new
   origins are added (a custom domain), they must be added to Bunny's referrer
   allowlist or playback stops there.
1c. **The rendition is derived, never hardcoded.** `pickRendition()` in
   `bunny-upload-url` chooses from the source dimensions the client already probed,
   because Bunny only builds renditions the source supports. Verified 2026-09-06
   with the platform's own vendor clip (478×850 portrait phone video): Bunny
   produced **240p, 360p and 480p and no 720p**, and the function correctly chose
   480p. A hardcoded `play_720p.mp4` would have 404'd for exactly the content this
   marketplace receives. A ≥720p source still gets 720p; 1080p is deliberately not
   on the ladder (9:16 phone reel, and Bunny egress is billed).
2. **Set all three edge-function secrets**, none of which may ever reach the client:
   ```
   npx supabase secrets set --project-ref vxdhhgdfubqedfpwfyrb "BUNNY_API_KEY=..."
   npx supabase secrets set --project-ref vxdhhgdfubqedfpwfyrb "BUNNY_LIBRARY_ID=..."
   npx supabase secrets set --project-ref vxdhhgdfubqedfpwfyrb "BUNNY_CDN_HOSTNAME=vz-....b-cdn.net"
   ```
   `BUNNY_CDN_HOSTNAME` is the library's CDN hostname from the Bunny dashboard. It is
   **not** a secret (it is in every playback URL) but it lives with the others so the
   edge function can compose complete URLs and the client needs no constant at all —
   which is what lets the delivery domain change later without a client release.
   **A new hostname also goes in `admin.allowed_media_hosts`** (2026-12-23), or the database refuses every video upload.
3. **Deploy the three functions**, all with `verify_jwt = true` (declared in
   `supabase/config.toml`; the manual JWT decode inside each is only sound because of it):
   `bunny-upload-url`, `bunny-delete-video`, `bunny-reconcile`.
4. **Verify:** `node scripts/bunny-config-check.mjs`. It signs in as a real vendor and
   calls the function's `{"probe":true}` branch, which reports the configuration verdict
   **without creating a Bunny video** — the only other way to check leaves a stray empty
   video in the library every time. It prints secret *names*, never values.
5. **Then** run `node scripts/bunny-e2e-check.mjs`. It uploads the real 478×850 vendor
   clip through the whole chain — slot, TUS, encode, row insert, delete — and asserts
   each step against **Bunny's API**, not the CDN. That distinction is load-bearing: a
   protected pull zone answers 403 for a file that exists and for one that does not, so
   a CDN probe cannot tell "encoded fine" from "never encoded", and an earlier version
   of this script passed its delete assertion for exactly that wrong reason (403 before,
   403 after). The script leaves nothing behind — it deletes its own Bunny video through
   the real delete path and removes its throwaway row in a `finally`.
6. **Finally, with both dev servers up, run
   `npx playwright test tests/video-closeups-bunny.spec.ts`.** Step 5 cannot answer the
   only question a buyer has — does the reel *play* — because from Node every playback
   URL is a 403 (see 1b). A browser sends a `Referer`, so this spec is the instrument
   that measures playback: it asserts `readyState >= 2` (a frame actually decoded) on the
   stored Bunny MP4 in **both** the moderator's player and the buyer reel, plus the
   renamed-`.mov` rejection with a request spy proving nothing was uploaded. It uses the
   `demo-*` accounts and cleans up asset-then-row in `afterAll`.

Nothing about moderation changes: the row still inserts as `under_review` and the same
BEFORE trigger still enforces it, whatever the provider — asserted at both layers
(`bunny-e2e-check.mjs` step 5 against an insert that explicitly asks for `live`, and
`video-closeups-bunny.spec.ts` T8.2/T8.4 through the real moderation UI).

## Mobile number + OTP login: the brief and where it stands (2026-09-22)

The standing brief for auth in the buyer/vendor app. Branch `auth/restore-mobile-otp`,
commit `532cd3e`. **Not pushed:** wait for Mitra's go.

> **Standing instruction (Mitra, 2026-09-23): sign-in stays mobile number + OTP only, and
> the OTP is a dummy for now. Don't change it.** No phase of other work may add, alter or
> re-route a sign-in method. That includes email sign-in, email-verification flows used as
> a login, and "just making the OTP real". Features that need to confirm who someone is
> (for example the deletion code, which goes to the account's email, or to its phone on
> WhatsApp) must not turn into a sign-in path. Accounts created through real sign-in have no
> usable email, so their deletion code goes over WhatsApp (Phase 18, `myprofileflags-fixed.md`
> MPF-6). That is a delivery channel only, and it never signs anyone in.
>
> **Update (Mitra, 2026-09-27):** the dummy OTP now signs in with any 6 digits ("just typing
> any otp for now should let me log in"). See the "Dummy OTP" rule above and
> `securityflags.md`. The rest of this instruction stands.

**Why.** The app was originally OTP-only. Email + password was later made the primary login,
and phone sign-in was demoted to a disabled "coming soon" row, because this Supabase project
has no SMS provider (`signInWithOtp({ phone })` returns `phone_provider_disabled`). That is
now reversed: **mobile number + OTP is the primary sign-in AND the account-creation path.**
Continue with Google, "Create an account" and "Explore as Guest" stay. Email + password is
removed as a *user-facing* sign-in.

**Delivery is not live, and the rule is honesty.** Codes will be delivered by a custom
in-house OTP/verification API: separate software, **not integrated yet**. Supabase phone OTP
is disabled. So delivery is stubbed behind one seam, and the no-fake-signals rule applies in
full:
- Never say "we texted you a code" when nothing was sent.
- Never show an expiry timer for a code that doesn't exist.
- Never show a "verified" tick for a code nothing checked.
- A visible dev note or a fixed dev code is acceptable. A fake "code sent" is not.

**Ground rules for any work on this flow.**
- App.tsx is edited only by surgical insertion, never rewritten.
- Do not touch the DevAccountSwitcher / demo-account logins. They use `signInWithPassword` for
  demo-buyer/vendor/admin, are dev-only, and must keep working.
- Frontend/auth-flow change only: no migration, nothing regenerated on the DB.
- Typecheck against `tsconfig.app.json`, and prove the harness catches an injected error before
  trusting a 0. The build must pass.
- Commit to the branch. Do not push until Mitra says so.

**The seam: `src/lib/auth/otp.ts`, the ONLY place a code is sent or checked.**
- It exposes `sendOtp(phone, { signupData? })` and `verifyOtp(phone, code)`, with phone in
  E.164 (`+91…`). No other file may call `supabase.auth.signInWithOtp` or
  `supabase.auth.verifyOtp`. Check with
  `grep -rnE "auth\s*\.\s*(signInWithOtp|verifyOtp)\s*\(" src`, which must find only otp.ts.
- **Interim behaviour:** it calls Supabase phone auth for real. `phone_provider_disabled` maps
  to `{ status: "not_live" }`. The code screen then says "No code was sent", drops the "You
  will receive an OTP" line and the timer, and raises no "sent" toast. `verifyOtp` returns
  `not_live` without calling `/verify` when the last send for that number was not live. The
  honesty comes from the server's answer, not a flag, so it flips by itself once delivery
  works.
- **Session mechanism:** a successful `verifyOtp` is an ordinary Supabase session. AuthContext,
  RLS, `handle_new_user()` and `applyPendingSignupProfile()` need no change. The signup
  metadata (`full_name`, E.164 `phone`, `active_role`, `brand_name`) rides on the OTP
  request. `handle_new_user()` reads `profiles.phone` from **metadata**, not from
  `auth.users.phone`, so the seam always sends `phone` in `data`.
- **Open decision for integration day** (recorded as `TODO(otp-integration)` in otp.ts;
  **neither is implemented**):
  - **(A) The custom API is only the SMS SENDER.** Supabase generates and verifies the code and
    issues the session. Point Auth → Hooks → "Send SMS hook" at the API and enable the Phone
    provider. otp.ts does not change.
  - **(B) The custom API generates AND verifies the code.** A Supabase edge function checks the
    code with the API server-to-server, finds or creates the `auth.users` row (with the signup
    metadata), and mints a session. The client applies it with `supabase.auth.setSession()`.
    Only the two Supabase calls in otp.ts get replaced, and the result types stay the same.
    Security requirements for (B) are in `securityflags.md`.
  - Do not add a third path.

**What the "previous OTP UI" actually was (Step 0).** It lives in git at `2279630^`; commit
`2279630` (2026-09-09) replaced it.
- **Layout (restored):** Login had a country-code picker (12 countries, +91 default), a 10-digit
  number field and **Send Code**. `/auth/otp-verify` (`OtpVerify.tsx`) had a masked number
  (`+91-9876XXXXX`), "Not You?", a 57-second expiry timer, and a Previous/Next bar lifted above
  the on-screen keyboard. The code boxes now use the existing `input-otp` component.
- **Behaviour (not restored, all of it fake):**
  - The old flow **never called Supabase**.
  - A `setTimeout(400)` checked the number against a hardcoded Set of two "registered" numbers,
    and a match "signed you in" with no session.
  - The code screen accepted any six digits, then went to role selection with no session.
  - It showed the timer for a code nothing had sent.
  - It fell back to a hardcoded phone number when opened directly.
  - Onboarding also had an OTP "Verify" modal that toasted "OTP sent" and ticked "Mobile
    verified" for any six digits; that stays removed. Onboarding's phone field remains a plain
    contact field.

**Flow now.**
- **Sign-in:** Login (number) → `sendOtp` → `/auth/otp-verify` → `verifyOtp` →
  `applyPendingSignupProfile` → route by `profiles`. Not onboarded goes to
  `/auth/role-selection`; seller goes to `/seller-home`; otherwise `/home/new-arrivals`.
- **Signup:** Register (role → name, brand, mobile) → `sendOtp(e164, { signupData })` → the same
  code screen. Not onboarded then goes seller → `/onboarding`, buyer → `/home/new-arrivals`, as
  Register did before.
- Open `/auth/otp-verify` with no navigation state → redirect to `/auth/login`.
- A plain send error (bad number, rate limit) stays on the entry screen.

**Consequences accepted with this change.**
- 376 accounts have an email identity and no Google identity: 370 `@cosora.test` fixtures, 5
  `@cosora.in`, 1 `@gmail.com`. They have no user-facing way in except Google with the same
  verified email.
- Three UI specs drive the removed email signup and fail as written: `mp4-phase1-register`,
  `mp5-phase4-confirmation-link` (P4.a) and `vendor-signup`. `mp4-phase2-callback-onboarding`
  signs in through the API and is unaffected.
- The dev-only switcher pill (fixed, bottom-left) overlaps the OTP screen's Previous button at
  phone width. It does not render in any build.
- **Until delivery is live, nobody can sign in or sign up by phone.** Google and guest browsing
  are the only working routes for real users.

**Verified 2026-09-22.** A browser run passed 43/43 checks against the dev server:
- V1: login surface.
- V2: Google hands off to accounts.google.com with `redirect_to=/auth/callback`; guest home
  renders; the demo switcher returns 200 and creates a session.
- V3: phone → code, honest on both the login and the signup path.
- V4: grep.
- V5: `tsc` 0 errors, the probe fires 1, and the build passes.

The verified-code → session step can only run once an SMS provider or the custom API exists.

## Domain Terms

| Term | Meaning |
|---|---|
| **RFQ** | Request for Quotation — a buyer's sourcing requirement post |
| **Quick RFQ** | Simplified RFQ (image + quantity), designed for <30 seconds |
| **Lead** | A buyer inquiry arriving in the vendor dashboard |
| **MOQ** | Minimum Order Quantity |
| **GSM** | Fabric weight (grams per square metre) |
| **TradeSEAL** | Cosora's paid vendor verification badge, purchased via the ad system |
| **Pan India** | Nationwide ad targeting across all of India |
| **UPI AutoPay** | Subscription payment method via India's UPI system |
| **Profile Score** | Vendor's profile completeness % (15 checks). Since 2026-11-15 one of Standing's five parts (15%) |
| **Standing** | A seller's 0–1 score for buyers (interest, reviews, activity, trust, profile score); orders every seller list after paid plan, and a buyer's own quotes. Never shown or handed to clients (`documentation/ranking.md` §5) |
| **Fit** | How well a requirement suits one seller (meaning, category, answers, location, scale); orders each seller's lead feed (`documentation/ranking.md` §6) |
| **Total Order Value** | Cumulative orders won through Cosora — strongest vendor retention metric |
| **Video Closeup** | A product video in the buyer feed. Never called a "Reel" |

## Architecture Snapshot

- **Repo**: `textile-spark-net` (`github.com/abhishekmitraaa/textile-spark-net`), ported
  from the Next.js source `cosorawork/client-cosora-vendor-frontend`.
- **Stack**: Vite + React 18 + TypeScript + shadcn-ui + Tailwind + React Router v6 +
  React Query + Framer Motion, on **Supabase** (Postgres/Auth/Storage/Edge Functions/
  Realtime), with **Razorpay** payments, deployed to **Vercel**.
- **Key folders**: `src/pages/` (route components), `src/components/` (`buyer/`,
  `dashboard/`, `layout/`, `ui/`, feature folders), `src/contexts/`, `src/hooks/`,
  `src/lib/` (`queries/` for Supabase access, `*Store.ts` for
  `useSyncExternalStore`-backed client state), `src/data/`, `supabase/migrations/`,
  `supabase/functions/`, `tests/` (Playwright), `scripts/` (verification scripts).
- **Routing**: every route is declared in `src/App.tsx`; `buyerShellRoutes` at the top of
  that file defines the buyer pages that use the `BuyerRouteShell` wrapper.
- **Dev server**: `localhost:8080` (non-standard). Path alias `@/*` → `src/*`.
- **Admin panel**: separate repo `Cosora-Admin`, same Supabase project.

Depth — schema, invariants, integrations, tech debt — lives in
`documentation/technicalimplementation.md`. Keep this snapshot current, not exhaustive.

## Pointers

- Full dated history: `documentation/changelog.md`
- Test data & results: `documentation/test.md`
- Technical depth: `documentation/technicalimplementation.md`
- Routes/pages: `documentation/sitemap.md`
- How search works end to end (indexing, ranking, suggestions, results page, sponsored cards, logging, trending):
  `documentation/search.md`. Update it with any change to search.
- Buyer/Vendor/Admin feature detail: `documentation/sides.md`
- Security flags & gaps: `documentation/securityflags.md`
- Flags found and not fixed during the phased My Profile brief (2026-09-23 onward), and
  the decisions still open: `documentation/myprofileflags.md`. Fixed ones, and each phase's
  decision record: `documentation/myprofileflags-fixed.md`
- ToDo list: `documentation/ToDo.md`
- Razorpay runbook: `supabase/RAZORPAY.md`
- Knowledge graph of all three repos, qc and the docs (built 2026-11-05): `graphify-out/` in the `cosora testing`
  folder, above this repo and in no git repo. Ask it before grepping: `graphify query "<question>"`, `graphify path
  "A" "B"`, `graphify explain "X"`, run from that folder; `GRAPH_REPORT.md` is the overview. After changing code or
  docs, run `graphify update .` there (it doesn't run by itself). SQL migrations only count with `graphifyy[sql]`
  installed. Docs are read by Claude subagents, not Gemini, though a Gemini key is set: they include securityflags.
  Screenshots are not in it. Some links are wrong (one call link joins two same-named functions in different repos),
  so check the file before acting on an answer.

## Documentation Protocol — follow every session, unprompted

1. At the start of a session, read ONLY this file for baseline context. Do not read the
   other `documentation/*.md` files unless the task at hand needs them.
2. The moment you decide, confirm, or discover a business rule or platform-level fact,
   add it to the sections above immediately — do not wait to be asked.
3. Before ending ANY turn in which you changed code, a decision, or a business rule —
   with no exceptions and without being asked:
     a. Append a dated entry to `documentation/changelog.md` (what changed, why, files touched).
     b. Update this file if the change affects business rules, architecture, or
        platform-level facts.
4. Whenever you write or run a test, update `documentation/test.md` with the test data
   used, what was checked, and the result.
5. Whenever you touch implementation details (schema, APIs, libraries, patterns,
   infra choices), update `documentation/technicalimplementation.md`.
6. Whenever a route/page/sub-page is added, renamed, or removed, update
   `documentation/sitemap.md`.
7. Whenever buyer-side, vendor-side, or admin-side features or flows change, update
   the matching section of `documentation/sides.md`.
8. Treat updating these files as PART OF finishing a task, not a separate step you
   might skip. A task is not done until its docs reflect it.
9. The moment you notice, suspect, or discover a security flag, vulnerability,
   misconfiguration, exposed secret, missing auth/permission check, unsafe input
   handling, insecure dependency, or any other security gap — whether in existing
   code you're reading, new code you're writing, a dependency, or infra/config —
   log it to `documentation/securityflags.md` immediately, in the same turn you find
   it. Do this even if:
     - the task you were asked to do is unrelated to security
     - you aren't asked to fix it, or don't fix it in this turn
     - you're not fully certain it's exploitable — log it as a suspected gap and
       note your uncertainty rather than staying silent
   Never paste the actual secret/credential/exploit value into the log — describe
   it and its location only, per the warning at the top of that file. If you do fix
   it in the same turn, also add the normal `changelog.md` entry and cross-reference
   it from the `securityflags.md` entry. Update the "Open Flags" table (add on
   discovery, move to Fixed/Accepted/Monitoring as status changes).
10. Whenever, during any session, you are asked to add something to the todo list —
    by any phrasing that clearly means "note this for later" (e.g. "add to todo",
    "todo:", "remind me to...", "let's do this later", "park this") — append a full
    entry to `documentation/ToDo.md` in that same turn, without asking the user to
    supply the context or reference themselves. Write:
      - Task: a clear, standalone description — someone reading only this line
        should understand what to do.
      - Context: capture what was being discussed or built when this came up, why
        it matters, and anything (a file, a decision, a dependency, a constraint)
        needed to act on it later without re-reading the original conversation.
      - Reference: the date and a short pointer to what this session was working
        on, so Andy can place it in time even without a clickable chat link.
    Keep it under "## Open". When a todo item is completed, remove it from the file
    (Mitra, 2026-10-13: the todo lists hold only what is left). The changelog entry for
    the work records what was done and when; nothing else keeps a Completed list.

### How the automation actually works (`.claude/settings.json`)

- **`PreCompact` hook (agent)** — the only thing that *writes* these docs. It runs a
  review-and-update agent **before every compaction**, automatic or manual `/compact`.
  Tied to the compaction boundary, **not** literally "after each chat".
- **`UserPromptSubmit` hook (command)** — read-only; injects `documentation/claude.md`
  into context on every prompt (baseline only, per step 1 above — the 348 KB changelog is
  deliberately NOT injected). Never writes. It runs `powershell -NoProfile`, **not** `pwsh`:
  PowerShell 7 is not installed on this machine, so the pre-existing `pwsh` invocation was
  failing silently and no context was ever injected. It also needs `-Encoding UTF8` on
  `Get-Content`, or PS 5.1 reads the file as ANSI and mangles every em dash.
- **`Stop` hook (command)** — posts a reminder only; it does not update anything.
- `.github/copilot-instructions.md` is prose for GitHub Copilot; Claude Code does **not**
  execute it. Do not treat it as the hook source.

**What this means for you (the assistant):** the `PreCompact` agent is a safety net, not a
guarantee. A short session that never compacts won't trigger it, and agent hooks can fail to
fire. So the protocol above is yours to execute — do not assume a hook already did it.
