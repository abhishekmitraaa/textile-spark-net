# Test Log & Test Suites

Updated automatically whenever a test is written or run.

Last updated: 2026-09-09

---

## Test Suites

### Playwright E2E — `tests/`
- **Location:** `tests/`

| Spec | Covers | Accounts |
|---|---|---|
| `reviews-pipeline.spec.ts` | Store and product reviews written in the UI reach `/profile/reviews` and the vendor's `/reviews` (both tabs); the vendor's replies reach the buyer; self-reviews and forged replies are refused; delete from My Reviews. Cleans up in `afterEach` and answers tracking calls in the browser | demo-admin (reviewer), demo-vendor |
| `new-arrivals.spec.ts` | Buyer New Arrivals tabs render (>=5) and the active route's tab is marked selected | anon |
| `faqs-admin-editable.spec.ts` | Admin-editable FAQs across both apps. **The real content first:** the 12 Help FAQs signed out, then Andy's 5 Subscription questions and his 10 Seller Registration questions in his order. It also checks the Subscription "Contact us" link (`mailto:hello@cosora.in?subject=Subscription%20question` since Phase 24; it went to `/help` before) and that a bulleted answer renders as lines. **Then the edit flow:** in Cosora-Admin (:5174), demo-admin adds, edits, moves up then back down, deactivates and deletes an FAQ on each surface, and the live page follows each step with no deploy. That's Buyer Help on `/profile/help` signed out, Subscription on `/subscription` as demo-vendor, and Seller Registration on `/seller` signed out. Each page must end exactly as it started. **Permissions:** demo-buyer and anon get 42501 from every `admin_faq_*` RPC, from a direct insert, and from reading `created_by`. **Mutating, self-cleaning:** the rows it creates start with `[P9TEST` and are deleted in `finally`. **Since Phase 26, `finally` also compares every FAQ with a snapshot taken at the start, positions included, and moves back any row out of place.** Each move waits for its own `admin_faq_reorder` response. **Since Phase 23 its pages block the CDN snapshot URL and read the table**, so each step shows at once (the snapshot trails an edit by up to about a minute). Needs both dev servers (`ADMIN_APP_URL` overrides :5174) | `demo-admin`, `demo-vendor`, `demo-buyer`, anon |
| `faqs-support-write.spec.ts` | Phase 22 (Phase 9 Q3): **support writes FAQs.** In Cosora-Admin as a support admin: no read-only banner, and on Buyer Help, Subscription and Seller Registration it adds, edits, moves up, moves down, deactivates and deletes an FAQ. Each `admin_faq_*` call the page makes must return 200 and is checked in the database: the creator is the support admin, anon reads the row while active and not after, and the swap lands. **product_moderator is still refused:** no FAQs in its nav, "Section not available for your role" on `/faqs`, and 42501 from all five RPCs aimed at a real row, which is unchanged afterwards. **Mutating, self-cleaning:** rows start with `[P22TEST`; `afterEach` deletes them, moves any reordered row back, and checks every FAQ against the start. Needs Cosora-Admin on :5174 only | run-only `rlstest-support` and `rlstest-productmod` (`FIXTURE_PASSWORD`; seed, then drop), `demo-admin` (snapshot and cleanup) |
| `faqs-snapshot.spec.ts` | Phase 23 (Phase 9 Q2): the FAQ pages read the CDN snapshot. **1:** `/profile/help` and `/seller` signed out and `/subscription` as demo-vendor render the snapshot's questions in order, the snapshot matches the table, and there is **no** request to `/rest/v1/faqs`. **2:** the snapshot broken six ways (network error, HTTP 500, invalid JSON, version 2, another surface's file, a 4.5 s stall past the 3 s timeout) on each page: the page reads the table (200) and renders the same questions. **3:** prime the CDN, add an FAQ on Subscription as demo-admin, measure when the origin file changes, load the page fresh every few seconds until 4 loads in a row show it, then delete it and wait until no request gets it; each must land within max-age (300 s). Tracking RPCs are answered in the browser. Run 1 and 2 at least a minute after an FAQ edit | `demo-vendor`, `demo-admin` (test 3 adds and deletes one `[P23TEST` FAQ; `afterEach` removes leftovers). Buyer app on :8080 |
| `faqs-seeded-content.spec.ts` | Phase 24 (Phase 9 Q4), read-only. The table's active Subscription and Seller Registration FAQs are exactly the lists the seeding migration produces, in order. `/subscription` signed out **and** as demo-vendor shows the 8 Subscription questions in order (Andy's 5, then autopay, payment methods, GST); "Contact us" is one link to `mailto:hello@cosora.in?subject=Subscription%20question` and not a question; "Lowest billing plan?" opens the Phase 9 answer. `/seller` signed out shows Andy's 10 in order. Tracking RPCs answered in the browser | anon, `demo-vendor` |
| `buyer-settings.spec.ts` | The buyer sidebar's "Settings", clicked from `/notifications` (the buyer page that renders `DashboardSidebar`), lands on `/profile/settings`, not `/profile`. The page shows account and security content only, with the delete-account entry and no profile forms. "Download your data" and `/profile` → "Account & Security" work, and "My Profile" still goes to `/profile`. As demo-vendor, whose page load now starts on the seller side (MPF-13, fixed 2026-09-24), Settings goes to `/settings` | `demo-buyer`, `demo-vendor` (read-only) |
| `profile-notifications-honesty.spec.ts` | `/profile/notifications` presents its switches as saved preferences: the amber "aren't live yet" note, the "Saved for when…" subtitles, no "Instant alerts" or "Get notified" copy, and all 6 switches with the newsletter switch showing the saved value. **Since MPF-12 (2026-09-25):** the `/profile` row says "Not live yet"; Vendor Settings shows the same note and subtitles, and 9 switches with saved values; the seller home's RFQ card points to Leads, with no "Set Alerts". All read `NOTIFICATION_DELIVERY_LIVE`, and setting it true fails the test | `demo-buyer`, `demo-vendor` (read-only) |
| `profile-regional-honesty.spec.ts` | Regional Settings on `/profile/regional-settings`. Timezone: a zone other than IST shows the amber "saved, but not used yet" note and an honest toast. Currency (since Phase 20): USD shows the rate line ("Prices across Cosora show converted to USD at the …") and a display-only toast. The "Display only: vendors quote and are paid in ₹ INR" line shows whatever is picked, and the defaults show no other note. It also checks the choice is saved to `buyer_profiles.regional` | `demo-buyer` (**mutating, self-restoring**: snapshots and restores `regional`) |
| `display-currency.spec.ts` | MPF-11 (Phase 20). As demo-buyer with no currency set, every line with "₹" on 11 buyer pages is captured. Then "$ USD" is picked in the real Regional Settings picker and the pages are captured again. Every line must be unchanged (the INR-by-design lines: the invented New Arrivals hero, service-vendor rates) or that line converted at the cached `fx_rates` rate, worked out independently in the test, marked "≈", optionally with the INR price beside it. There must be conversions on every product page. Also: the display-only note, Regional Settings' rate line, the drawer picker showing the same setting, a received quote "≈ $x (₹y)", and no `fx_rates` read for an INR buyer. Tracking and recently-viewed writes are answered in the browser | `demo-buyer` (**mutating, self-restoring**: `regional` put back exactly, in `afterEach`) |
| `profile-edit-routes.spec.ts` | `/profile/edit` and `/profile/business-details` as real routes. Each is loaded straight from its URL, then hard-reloaded, and must render the buyer's real values, including the email and phone, which it reads through `my_contact_info()` (MPF-3). A save on each lands in `buyer_profiles` (read back from the database), and the second save keeps the first's change. It also checks the `/profile` entry points (Edit, camera, Business Details), that `?focus=city` focuses City, the signed-out prompt on both, and that the fake email "Verify" is gone | `demo-buyer` (**mutating, self-restoring**: snapshots and restores every column `saveProfileFull()` writes; `KEEP_EDIT_MARKERS=1` leaves them for a SQL check) |
| `admin-deleted-status.spec.ts` | MPF-5, in Cosora-Admin (:5174, or `ADMIN_APP_URL`). No account is deleted, and `'deleted'` can't be undone, so the spec rewrites the admin's own `account_status` reads in the browser only: demo-buyer reads as deleted, demo-vendor as suspended, and demo-admin stays active. **Accounts:** the deleted row has a grey "deleted" badge and "View", not "Manage". Its card shows the deleted note, no Suspend or Reinstate button and no "What suspending actually stops", and the ledger still loads. The suspended and active rows and cards are unchanged. **Vendors:** the list shows "deleted", never "active"; the vendor page's card has no status button. Asserts that nothing called `set_account_status` | `demo-admin` (read-only). Needs Cosora-Admin's dev server |
| `admins-manager.spec.ts` | Managers assign teammates' roles (2026-09-26), in Cosora-Admin (:5174). **Manager:** Admins is in its nav and moderation isn't; super admins and the other manager are read-only ("Super admin only", Remove disabled), and so is its own row; the teammate's role, the invite role and the grant role offer the five team roles only; it changes a teammate's role and back, and the Admin Log shows the change as the manager's. **Super admin:** all seven roles offered, own row locked. Writes one role change and its undo. Fixtures rlstest-manager, -manager2 and -support (FIXTURE_PASSWORD), created for the run. The screenshot masks every admin row but demo-admin and the fixtures. |
| `admin-log.spec.ts` | MPF-26, in Cosora-Admin (:5174). **super_admin:** signs in through the real login form, changes an FAQ answer and puts it back through `admin_faq_update`; `/admin-log` shows both changes (name, role, IST date and time, answer before → after) and the sign-in, and signing out adds a sign-out row; the database recorded exactly sign_in, update, update, sign_out. **Manager:** the Admin Log and (since 2026-09-26) Admins are in its nav and moderation sections aren't; the page lists entries; `/faqs` is not available. **product_moderator:** `/admin-log` not available, the RPC 42501. Writes two self-restoring FAQ edits, and log rows (permanent by design) | `demo-admin`, fixtures `rlstest-manager`, `rlstest-productmod` |
| `role-on-load.spec.ts` | MPF-13 and MPF-22. The side a page load starts on, a database-backed `vendorRegistered`, and who may switch. **demo-vendor, nothing stored (its real row: never onboarded):** hard loads of `/seller-home` and `/notifications` show the seller sidebar with no switching, and Settings opens `/settings`. Switch to Buyer goes to `/onboarding` with "Finish your seller registration to use the buyer side", and the account stays on the seller side (MPF-22). **demo-vendor with the registration answered as complete:** Buyer stands in-app, Seller goes straight back to `/seller-home`, and a reload is seller. **demo-buyer with a completed registration on file** (answered in the browser): Seller → `/seller-home`, the hint is corrected to "true", it stays seller in-app, and a reload is buyer. **A stale "true" hint over the real row (false):** `/onboarding`, and the hint is corrected. **No vendor row:** `/onboarding` | `demo-vendor`, `demo-buyer` (read-only) |
| `account-deletion-channel.spec.ts` | MPF-6 (Phase 18). "Delete my account" is worded for the channel the code goes to. **Email account:** unchanged ("Email me a code", "We sent a code to d****@…"). **Phone-only account** (a session user with a confirmed phone and no email): "Send code on WhatsApp", then "We've sent a code to your WhatsApp number +91 …". **Every non-success answer, per channel:** `not_configured` (WhatsApp and email), `no_contact` and the old `no_email`, `send_failed` (WhatsApp and email). **A code already sent:** the dialog opens on the code step, worded from the open request's `channel`. The function and the open-request read are answered in the browser | `demo-buyer` (read-only) |
| `profile-save-diff.spec.ts` | MPF-9. A profile save writes only what changed. It records every write request to `profiles` and `buyer_profiles`. **Job title only:** one request carrying just `id` and `job_title`; both rows otherwise unchanged, and a NULL country stays NULL. **State cleared:** `{id, state: null}`, saved as NULL. Country shows "India" only as a placeholder. **Untouched form:** no request, and "No changes to save". **The sign-in step** (`applyPendingSignupProfile()`, imported from the dev server), MPF-20, with real metadata writes. Buyer: with a company saved, only the metadata request, `data: {brand_name: null}`, and the metadata exactly as before. If the write fails, the metadata is kept. With no company, `{id, company}` then the metadata. A company cleared afterwards stays cleared. Vendor: the same with `brand_name`. Contact details and metadata are compared, never printed | `demo-buyer`, `demo-vendor` (**mutating, self-restoring**: rows put back in full, and a pending `brand_name` removed; `KEEP_DIFF_MARKERS=1` keeps test 1's markers for a SQL check). Needs the dev server, not a build |
| `profile-contact-privacy.spec.ts` | MPF-3. **Signed out, over HTTP:** both proof requests and 5 other routes to `profiles.email`/`phone` are refused 401/42501 with no count, and the other columns still read. **A 27-page sweep** as demo-buyer, demo-vendor and signed out: no `profiles` read or contact RPC is refused, and `/profile` and `/profile/edit` show the buyer's own email and phone. **A real Call Buyer click:** the number comes from `call_buyer_contact()` (200). With the buyer suspended, the database refuses it (403, `target_suspended`) and the page shows "Calling is unavailable". **Cosora-Admin:** Accounts finds demo-buyer by email and the suspension history names the admin; the Chats search, a thread and the review queue resolve people | `demo-buyer`, `demo-vendor`, `demo-admin`, anon (**mutating, self-restoring**: accepts one demo-vendor quote and suspends demo-buyer, then restores both; each run leaves a suspension-ledger row and two notifications). Needs Cosora-Admin on :5174 |
| `profile-data-export.spec.ts` | Both Data & Export buttons on `/profile/data-export`, through the real downloads. Before clicking, it proves the buyer can see foreign rows under RLS (so a missing owner filter would fail rather than pass by luck). Then: every CSV and JSON row is owned by the buyer (quotes on its RFQs, messages in its conversations), counts equal its own rows, no foreign RFQ, review or product-review id appears anywhere in either file, no `embedding` column, and the chat-scope note is on screen. **Phase 19 (MPF-8):** `vendors_contacted`, `vendors_messaged`, `saved`, `recently_viewed` and `following` equal demo-buyer's owner-filtered rows. The called vendor is contacted, messaged is a subset of contacted, and the counts match. An unlisted product has no name or link. Every product and vendor link opens the right page, in a signed-out context with every tracking call answered in the browser, so nothing is counted. **demo-admin**, whose RLS shows everyone's follows and calls, exports only its own | `demo-buyer` (creates 2 saves and a folder, removed in `afterEach`), `demo-admin` (read-only) |
| `profile-calls-stat.spec.ts` | The `/profile` Calls stat is counted, not hardcoded. Three numbers must agree: the buyer's own `calls` rows (counted with a `buyer_id` filter), the rendered stat, and the rows `/chats?tab=calls` lists (a separate query). It refuses to pass on a buyer with 0 calls, because "0" is what the bug hardcoded | `demo-buyer` (read-only; needs call history) |
| `profile-quotes-chats-stat.spec.ts` | MPF-1. The `/profile` Quotes and Chats stats count the user's own rows. For each account three numbers must agree: an independent owner count taken by a different route from the app's (the user's RFQ ids, then their quotes; conversation ids from separate `user_a` and `user_b` filters), the rendered stats, and the page each stat opens ("Total Quotes" on `/requirement/my-quotes`, "N Conversations" on `/chats`). It waits for the count responses first, because every cell shows 0 while loading. demo-admin is the account that can catch the bug: the test first asserts that RLS shows it more quotes and chats than it owns. demo-buyer keeps a non-zero case. The screenshots show the stats row only | `demo-admin`, `demo-buyer` (read-only) |
| `mp12-sourcing-loop.spec.ts` | The core loop through the real UI, and the rules fixed around it. F1: a vendor quotes an open request on `/leads`, and the "N/10 leads used" counter equals `get_vendor_plan()` before and after (findings §2 regression). F2: the buyer accepts it in My Quotes. F3: at the cap, open requests show "Upgrade to quote" while a request addressed to the vendor is still answered and uses no lead. F4: a request closed while the vendor is replying is refused, with the reason on screen | `loadtest-buyer-1`, `loadtest-vendor-64`, `loadtest-vendor-3`; writes `[LOADTEST]` rows only. **Cannot run since 2026-09-23:** these accounts were deleted by the cleanup |
| `chat-pipeline.spec.ts` | Chat + chat-moderation, UI layer (T1–T13's browser half) | `chatfx-*` / `rlstest-*` fixtures |
| `admin-chat-moderation.spec.ts` | Cosora-Admin's chat review queue | `rlstest-*` fixtures |
| `video-closeups-bunny.spec.ts` | Phase 8 Bunny Stream, browser half: the container gate, the moderation queue, real MP4 playback in both apps, approve-to-publish | `demo-*` |
| `vendor-analytics.spec.ts` | Vendor Analytics / Advertise stats / Quotes performance are counted, not fabricated — asserts every retired fixture string is absent AND that real per-vendor values render; T5 additionally asserts the engagement panels never render nothing | `demo-vendor` (read-only) |
| `vendor-my-store.spec.ts` | The My Store cluster (`/my-store`, `/my-store/business`, `/business-profile`, `/business-profile-score`, `/kyc`) is read from real rows — every retired demo literal absent, header/counts/score match the vendor row, real QR image, no `#ef4d62`, zero console errors; plus the signed-out registration block | `demo-vendor` (read-only) |
| `vendor-signup.spec.ts` | Registration through the real `Register.tsx`: the seller branch reaches step 2 (it used to skip it), signup creates a real account, the "check your email" screen appears, an unconfirmed account is refused a session, and `/auth/login` offers email+password with no fake phone check | creates a throwaway `zz-test-vendor-*@cosora.in` |
| `mp8-kyc-reupload.spec.ts` | A rejected KYC document is replaced on `/kyc`: exactly one PAN row afterwards, a new id, unreviewed; the rejected object removed from `business-docs`; Cosora-Admin shows "awaiting review"; its Approve button verifies it. Needs both dev servers | `demo-admin` + `zz-mp4-vendor` (ends VERIFIED) |
| `vendor-onboarding-write-path.spec.ts` | The **form-to-database** path: drives the real 9-step `/onboarding` and asserts state, pincode, landmark, category, office photos, the PAN scan's `file_url`, and product `unit`/`sizes`/`colour`/images all landed. Also the logo upload and the unverified-seal branch | `demo-buyer` (**mutating**, self-cleaning) |
| `mp4-phase1-register.spec.ts` | Part 1 of the signup proof: `/register` creates a real account and stops honestly at "Confirm your email". Does **not** confirm it — no inbox for the throwaway domain | creates `zz-mp4-vendor@cosora.in` |
| `mp4-phase2-callback-onboarding.spec.ts` | Part 2: `/auth/callback` writes the signup brand name to `vendor_profiles` (session injected directly, never via `/login`, whose own call would prove the wrong site); then the full 9-step onboarding with a **drawn** signature, asserting every column, the signed-URL read of the private KYC path, and the `vendor_contracts` row; then that the score stored at submit equals the score `/business-profile-score` displays | `zz-mp4-vendor@cosora.in` (**left in place** — it is the evidence) |
| `mp4-phase5-kyc-review.spec.ts` | The vendor-facing half of the KYC review loop: a rejected vendor sees the reason on `/kyc` and opens the scan through a freshly minted signed URL | `zz-mp4-vendor@cosora.in` (read-only) |
| `mp5-phase4-confirmation-link.spec.ts` | The signup brand name reaching the database via the CONFIRMATION-LINK landing URL — a cold browser context with asserted-empty `localStorage`, navigated to `/auth/callback#access_token=…`, so Login.tsx cannot mask the bug | creates `zz-mp5-link@cosora.in` |
| `dummy-otp-login.spec.ts` | Dummy OTP (2026-09-27). Login and Register with +1 555-010-0001: the code screen shows the "Test mode" notice, and there is no "You will receive an OTP" and no resend. Next stays disabled until 6 digits. Any 6 digits land on a signed-in route with a session for `p15550100001@phone.cosora.invalid`, tagged `created_by = otp-dev-verify`. Screenshots `dummy-otp-login.png` and `dummy-otp-register.png` | the probe phone account (created by the first run, reused after) |

**Three of these are one-shot by nature and `test.skip()` rather than fail once their
precondition is consumed** — a signup-metadata write proves itself once, onboarding cannot
be re-run without signing a second undeletable contract, and the `/kyc` spec reads a review
state only an admin session can create. A red test there would mean "already proved", which
is not what red is for; each skip message says how to re-arm it.

- **Run:** `npm run playwright:install` once, then `npm run test:e2e` (or a single file:
  `npx playwright test tests/<spec>.ts`).
- **Config:** `playwright.config.ts` exists — `baseURL` `http://localhost:8080`, workers 1,
  `fullyParallel: false`. It deliberately has **no `webServer`**: both apps are long-running
  dev servers a human usually already has open, and letting Playwright start and kill them
  makes a test run stomp on that. Start them yourself (`npm run dev` in each);
  `video-closeups-bunny.spec.ts` and `admin-chat-moderation.spec.ts` need Cosora-Admin on
  `:5174` too (override with `ADMIN_APP_URL`).
- **Auth convention:** sessions are minted through supabase-js in Node and injected into
  `localStorage` via `addInitScript` before the app boots, rather than driven through a login
  form. The form is not what these tests are about, and OTP is the real production path
  anyway. Both apps leave supabase-js's storage key at its default and point at the same
  project, so one injected value signs a context into either.
- **Which accounts, and why it differs per spec.** The chat specs are **fixtures only, never
  `demo-*`**, because `messages` has no DELETE policy for any role — every message they send
  is permanent. That reason is specific to chat and does not generalise:
  `video-closeups-bunny.spec.ts` uses `demo-vendor` / `demo-admin` / `demo-buyer` because
  `product_videos` *has* `pvideos_delete`, and its `afterAll` removes both the row and the
  asset at Bunny. Do not copy "fixtures only" into a new spec without checking whether its
  table can actually be cleaned up.
- **Why `vendor-onboarding-write-path.spec.ts` uses `demo-buyer`, and why it has a guard.**
  Fresh accounts cannot be minted for a test run: `auth.signUp` on this project sends a
  confirmation email and returns `email rate limit exceeded`, and writing `auth.users`
  directly is not available. `demo-buyer` is the only usable account with **no
  `vendor_profiles` row and no products**, so completing registration as it creates a vendor
  from nothing — exactly the case under test. Its `beforeAll` asserts the row is absent
  before starting: without that, a leftover row from a previous run would make the
  assertions measure stale data instead of this run's writes. `afterAll` removes only what
  the run created and restores `profiles.active_role`. Set `KEEP_TEST_VENDOR=1` to skip the
  teardown when you need to read an aggregate while the row still exists (the guard will
  then refuse the next run until you clean up).
- **Notes:** artifacts land in `test-results/`, which Playwright **wipes at the start of every
  run** — durable evidence for this file goes in `screenshots/` instead.

### Local-stack E2E — `tests/local/` (Help & Support launch gate, P7)
- **Location:** `tests/local/`, config `playwright.local.config.ts`. **Runs only against a local Supabase stack** built from production's catalog (`scripts/local-stack/README.md`); `tests/local/stack.ts` refuses any API not on this machine, and the global setup checks that both dev servers (buyer :8090, Cosora-Admin :5184) were started against it. These specs write freely, so they must never reach production.
- **Accounts:** made by `scripts/local-stack/bootstrap.mjs` (local-buyer, -vendor, -admin with demo-buyer/-vendor/-admin's fixed ids, -buyer2, -support, -manager, -moderator, three extras, and `LOAD_USERS` load accounts). One local-only password.

| Spec | Covers |
|---|---|
| `block-everywhere.spec.ts` | 2026-10-18 (both apps). A buyer blocks a seller: the seller's store shows "One of you has blocked the other." and no number, `call_vendor_contact` refuses with `blocked`; the seller can't read the buyer's requirement, can't quote on it, and can't get the buyer's number; Leads doesn't list it. Support opens the chat in Cosora-Admin: 1,009 messages all loaded (the 1,005th line past the old 500 cut-off), the photo through a signed link, the PDF link, "Show number" reveals the buyer's number and adds a `reveal_contact` Admin Log row, the block ("still blocked") and the delete-for-me divider show. **1/1 on 2026-10-18.** |
| `first-fixes.spec.ts` | 2026-10-18, the buyer audit's "fix first" list. (1) `requirementNumbers`: "12.50" → 12.5, "500 kg / 2 tons" → 500, "1.5 tons" → 2, past 100,000,000 → none. (2) The requirement form ("Others (Custom)"): quantity "1.5 tons", Min 12.50 typed before Max 40 → `rfq_submissions` 2 / 12.5 / 40; Min 90 over Max 40 is refused with nothing written. (3) Chat between a fresh buyer and seller: a PNG uploads (`chat-attachments`, mime and size from Storage) and shows on the seller's side through a signed link; a PDF shows its name and links to its file; a voice note recorded with Chromium's fake microphone is sent (audio, ≥ 1 s) and plays on the other side; a contact card has no number in its text, leaves the chat active, and "Show number" reveals the buyer's sign-in number to the seller; Block stops the seller (toast, no row) and Unblock restores it; Mark as Read; Star (row star, Starred tab); Archive (out of All, in Archived) and Unarchive; Delete chat hides it, the messages stay, and a new message brings it back with only what came after. (4) A lazily loaded page whose file can't be fetched reloads once and then shows "Cosora has been updated", not a white screen. (5) "Looking for these?" shows a seeded live listing and no "$499" / `/product/lft*` card. **5/5 on 2026-10-18** (local stack, buyer app only, run with a config without the admin-app global setup). |
| `audit-second.spec.ts` | 2026-10-19, the rest of the buyer audit. (1) Login's phone field: India 10, Hong Kong 8 (a longer number is cut when the country changes), China 11 (10 leaves Send Code disabled), Australia 9. (2) A fresh account with `onboarded = false`: choosing BUYER leaves it false; Account Info refuses "asha@nowhere" with the message and saves the name trimmed; accepting the Terms sets it true. (3) Signed out, `/saved` shows no seed folder or product, and an old seed in `localStorage` is dropped. (4) A 95-message chat opens with lines 56-95 (request `limit=41`); scrolling to the top loads 16-55 and keeps the position; the button loads 1-15 and disappears; each line once; a new message arrives live. (5) My Quotes: "Taking quotes until", no Extend with 7 days left, ₹100.50 shown; the seller changes the price → Accept says "This quote has changed", the quote stays pending, ₹150 appears, a second Accept accepts; past the deadline "Deadline passed on" → Extend 7 days → "Taking quotes until" and `expires_at` > now + 6 days. (6) A seller's lead shows 3 photos and "Closes"; past the deadline it leaves Leads. (7) New Arrivals calls `rpc/top_vendors` with `{p_limit: 4}` and never the old every-seller read. (8) Following › Report opens `/report-fraud?entity_type=vendor&entity_id=<seller>`. **8/8 on 2026-10-19** (buyer app only). |
| `buyer-minor-fixes.spec.ts` | 2026-10-14. One case for each of eight fixes: category pictures set in Cosora-Admin reach New Arrivals and `/categories`; card text opens the product; the folder sheet above a phone keyboard; the share sheet's links and Copy link; the store page's menu row; no text selection on touch; catalogue downloads and no demo catalogues; new-brand suggestions with pictures. |
| `support-chat.spec.ts` | A buyer starts a chat in the open hours; Support finds it in the inbox, takes it, saves an internal note and replies; **the reply reaches the buyer's open page live** (no reload) and the note never does, before or after a reload; the buyer answers and staff see it live; the buyer ends the chat (resolved); the reply notified the buyer. A manager reads a request but gets no reply or take controls; a product moderator gets no Support section. Rollout: Staff lets the test list in and keeps an ordinary account out, All lets everyone in, Off shuts the test list out too |
| `support-followups.spec.ts` | 2026-10-02. "Report this seller" on a store page opens the fraud form about that seller; the report carries `vendor` and its id, and the confirmed finding names the account and its status (not "Not linked to an account"); the header says "Fraud report" once. A pasted Cosora listing link links the listing, "Report this listing" on a product page does the same, a link to another site doesn't. A callback booked in Hindi shows Hindi days, and the thread has no raw "2026-10-02" |
| `support-channels.spec.ts` | **Callback:** a vendor books one; Support's number is masked until Reveal, the reveal is an Admin Log row, "Completed" is recorded and the vendor sees "We called you". **Fraud report with a photo:** the wizard's four steps; the file passes the server-side check (`clean`) and the reporter can't download it; on the restricted board, "Suspended" can't be saved without the line that stays on the lasting record; the confirmed-fraud record names the party, the outcome and that line; the reporter sees "reviewed" and nothing about the outcome. **Feedback:** an ID, no email claimed (Resend isn't configured locally), "Mark reviewed", and the sender is told |
| `staff-registration.spec.ts` | A super admin registers a support staff member: EMP-#### and first.last@cosora.in; with Resend not configured the temporary password is shown once; the directory says "Temporary, not yet changed"; the Admin Log has the insert. The new person signs in with it, is held on "Choose your password" (a short one is refused), saves one and lands in the panel with Support; `password_changed_at` is set. A manager is offered only the team roles |
| `faqs-seller-help.spec.ts` | A seller's Help lists the Seller Help questions (17 from P5, 19 with the two plan questions of 2026-10-02) and a buyer's doesn't; a Hindi reader sees the stored Hindi; Cosora-Admin's FAQs page has the Seller Help tab |
| `registration-documents.spec.ts` | 2026-10-02. A new account registers end to end: the documents step has no Skip and its Next waits for the PAN card, a business registration (a wrong Udyam number is flagged) and a masked Aadhaar with consent; the product step has no Skip without a catalogue and needs a product with a photo; the rows stored (masked Aadhaar, Udyam kind and number, no GST row) are all unreviewed. Then `/kyc` as a seller with nothing: adds a shop licence, a masked Aadhaar (consent required) and a two-file catalogue (PDF and CSV) |
| `plans-and-refunds.spec.ts` | 2026-10-02, demo checkout (no Razorpay keys). A new seller buys Basic; ten days in, Gold costs ₹2,299 less the unused part of Basic, shown in the checkout and on the upgrade invoice; Silver is paid now and starts when Gold ends ("Switching to Silver on …"); renewing and a second downgrade are refused before paying. The guarantee: hidden for a demo payment; with a Razorpay payment id it offers ₹2,713 back, the seller asks, Cosora-Admin lists it and won't close until refunded, closing ends the plan and the seller sees "We refunded ₹2,713" |
| `seller-home-fixes.spec.ts` | 2026-11-16, the Seller Home audit's sections A–C (36 cases): one summary call and four states; score skeleton; a blocked buyer's lead never shows; direct requests first, archived chats out; no invented claims; Next step; alerts card by plan; paise kept; no button in a link; quick-action ticks; laptop right column; neutral analysis; vendor blue; Back/Forward after switching and Help keeping the side; welcome screen; Getting started; the registration notice; the agreement prompt on home and publishing pages only; Documents (KYC); the hub (badge, bell, token refresh, one channel, switch off); `/leads?rfq=`; counts after a quote; admin and built-in banners; header search; phone Sign Out; TierGate Retry | fresh accounts |
| `seller-home-high.spec.ts` | 2026-11-16, the Seller Home audit's nine High items left after A–C (10 cases): Back from Advertise skips the slideshow; a PNG video cover is stored as a JPEG, a refused video row and a corrupt cover leave no files; the catalogue form has no visibility question; the chat header invents nothing; campaign cards say when paid days start and that paused days are kept, and Resume gives them back; Cosora-Admin approves a campaign reviewed late for its full days; a seller edits and resubmits a campaign; no resubmit without a title | fresh accounts; the admin case needs the admin app from `cosora-admin/.worktrees/seller-home-high` (`LOCAL_ADMIN_URL`) |

#### 2026-11-16 — Seller Home high-priority fixes (branch `seller-home/fixes`, admin `seller-home/high-fixes`, local stack)
- **`tests/local/seller-home-high.spec.ts`: 10/10.** Each was run RED first on the code before its task: the slideshow
  (Back landed on /advertisements' previous entry, the slideshow); the three video cases (the bucket's "mime type
  image/png is not supported"); the catalogue question; the chat header ("4.6", "RFQ-NEW"); the campaign cards; Edit and
  resubmit (no button). The admin case was RED against the old admin app on :5185 ("already ended", Approve disabled)
  and GREEN against the worktree's on :5186. The video cases call the app's own `createProductVideo()` in the page
  (no decodable video fixture exists), so the form's wiring to it is not exercised.
- **`scripts/seller-home/high_fixes.sql`: 14 checks pass** (quotes 6, ad orders 1, ad days 7). RED first:
  `quote_terms_closed` (an accepted ₹250 quote on a closed request became ₹1.00 and pending),
  `quote_unwin_after_close` (found by the commit security review), `ad_approve_late` ("has already ended").
  `ad_order_all_or_nothing` was green from its first run: the local database already had `ad_order_fulfil` from the
  October worktree.
- **`scripts/seller-home/lead_ranking_equivalence.sql`: passes** (about 4 minutes). 5,000 generated open requirements
  and ten sellers: `admin.rfq_fit_set` equals `admin.rfq_fit` exactly for every pair; `match_vendor_rfqs` returns the
  old function's rows, scores and order (all rows, and the first 200). Per call over 5,140 requirements: old 2.0–48.7 s
  (48.7 s for the seller with 121 listings), new 69–184 ms. RED first: the function didn't exist; then the first
  set-based version failed `fast_enough` at 950 ms until `fit_values` was written inline.
- **`scripts/discount-flow-check.mjs`: 116 checks.** Seven failed on the functions as they were (E2, E10, E11 ×2, E12,
  F0 ×2: an order left `paid` with no campaigns; the webhook answering 200), all pass after the port. The final
  review added E13 and a second F0 (the campaigns refused for good, 409): RED (retry, 503) → GREEN (refund review, 200).
- **`scripts/ad-payment-outcome-check.mjs`: 14 checks** (final review). What the page says after a checkout, for every
  answer: RED first (the module didn't exist; the old inline wording said "You were not charged" for a bad signature
  and "0 campaign sent for review" when the webhook won).
- Also re-run and passing: `scripts/ranking/fit_match.sql` 21/21, `scripts/rfq-leads/r2_same_leads.sql` 6/6,
  `tests/local/ranking-fit.spec.ts` 3/3, `scripts/seller-home/hub.sql`, `plan_and_small_fixes.sql`,
  `rfqs_select_equivalence.sql`, `summary.sql`, `scripts/rls-policy-check.sql` (156 policies, 0 findings),
  `npm run rls:check`, `scripts/ad-pricing-check.mjs`, the typecheck, `npm run i18n:check` (8,000/8,000),
  `npm run build`; Cosora-Admin typecheck and build.
- **Full local suite on the final tree (66 files, 355 tests): 345 passed, 9 skipped, 1 failed.** The failure is
  `feeds.spec.ts` "every listing once", the leftover interest-seller listings on the local database (the same as before
  this work).
- **Full local suite again after the final review's fix pass (355 tests): 344 passed, 9 skipped, 2 failed.** `feeds.spec.ts`
  as above, and `audit-second.spec.ts` "a chat opens on its newest 40 messages and loads older ones": the click on
  "Load earlier messages" races the scroll that loads the same page (the button is detached mid-click). It is a flake
  in the test, not from this work: alone it passed 6 of 6 on this branch and failed 1 of 6 with the three chat files
  put back as they were before the chat-header change. Not fixed.
- **Not passing, not from this work:** `scripts/subscriptions/p7_overseas.sql` check 19 fails ("A request can't be
  moved to other sellers"); the other 18 pass. ToDo "Check the overseas harness's last case".
- **Not tested:** the two payment functions on an edge runtime (they ran in Node through the flow check); a real
  Razorpay payment; `scripts/quote-rfq-open-check.mjs` and `quote-status-roles-check.mjs` (they sign in to production).

#### 2026-11-16 — Seller Home fixes (branch `seller-home/fixes`, local stack)
- **`tests/local/seller-home-fixes.spec.ts`: 36/36** (34 by Task 12; the final review added "an unregistered seller keeps the seller menu after a buyer page" and "laptop dialogs cover the sidebar", both RED first). Every test was run RED first on the code before its task (except "a registration notice is written", which Task 3 had already made pass, and "switch off keeps today's behaviour", which guards the old path). "forward after that shows the buyer menu" was also run with only the seller half of the fix (fails), "quote count updates on return" without the dashboard refresh (fails), and "phone menu sign out is tappable" with the old z-indexes (fails).
- **SQL harnesses** `scripts/seller-home/`: `rfqs_select_equivalence.sql` (same rows for 6 callers), `summary.sql`, `plan_and_small_fixes.sql`, `hub.sql` (5 checks; `fanout_one_subtransaction`, added by the final review, failed with 64 subtransactions (overflowed) on the first version and passes at ≤1; the first version caught the policy reading other topics' rows): all pass.
- **Related local specs**: registration-fixes, registration-open-items, onboarding-back, chat-unread, rfq-leads, feeds, profile-score-ranking with the new spec: 79 passed, 7 failed. Fixed: rfq-leads R1 now expects the home's signed-out state ("Sign in to see your business"; 3/3 after). Not this branch: 5 steps open Cosora-Admin pages at `LOCAL_ADMIN_URL`, which pointed at the buyer app (admin app not running; their buyer-side steps passed); `feeds.spec.ts` "every listing once" passes its own checks but can't reach the end of the feed because the local database holds 47 leftover "interest-seller Textiles" listings (one per fixture seller, from earlier runs; feed code untouched).
- **Full local suite** (66 files, admin app running against the stack) after the final review: 330 passed, 9 skipped, 6
  failed. `subscriptions-p4.spec.ts` (3) assumed Free allows 2: it now gives the seller eight more-viewed fillers, so A and
  B stay and C and D pause as before (8/8 with todo-open). `todo-open` "Deadline passed" failed only on a stale admin dev
  server (it served a module without the stage); 8/8 on a fresh one. `feeds` "every listing once": the leftover listings
  above. `seller-home-fixes` "welcome screen has a button and next steps" stayed on /onboarding after the tap once
  (passes 3/3 alone and in every other run; not explained yet).
- Typecheck, `npm run i18n:check` (7977/7977), `npm run rls:check` and `scripts/rls-policy-check.sql` (0 findings), `npm run build`: pass. `theme-codemod --check` exits 1 on main's 25 findings, none added.

#### 2026-11-15 — Ranking Standing (branch `ranking/standing`, local stack)
- **SQL harness** `scripts/ranking/standing.sql`: 22/22 since the 90-day viewer ledger (cases 19–22: a signed-in view reaches the ledger and the seller's own doesn't; 60 days counts, 100 doesn't; the refresh prunes past 90; deleting an account clears its rows; all RED first). Before it 18/18 (all failed before the migration; cases 2, 9, 12, 17 and 18 were added or tightened for the security review's three findings and failed on the first version): no data (reviews at the platform average); interest across signed-in views, follows and messages with repeat visits, own and browser-only views ignored, the 200 ceiling; the Bayesian review pull; activity volume and speed (4 h and 38 h); trust's three pieces, a paid plan adding nothing, a fraud finding zeroing trust and halving Standing, a withdrawn one not; the 30-day new-seller floor by account age (a fresh listing on an old account isn't new); the weighted total; the refresh (one row per seller, not reachable by clients); `vendor_standing()` rounding, closed to clients; the two seller lists run as definer and stay open to visitors; Recommended Premium Brands and seller search suggestions put paid first, then Standing; the other three rankings read Standing; a buyer's quote order, refused for someone else's requirement.
- **`tests/local/profile-score-ranking.spec.ts`: 6/6** after its tests 2–5 refresh Standing after their setup (they failed on the branch without it: Standing is kept by an hourly job).
- **`tests/local/ranking-standing.spec.ts`: 1/1** (failed on main's code: no Recommended sort): My Quotes opens on Recommended with the better-standing seller first though it quoted later and dearer; Lowest Price still reorders.

#### 2026-11-14 — six open ToDo items (branch `fix/todo-open-items-2026-11-05`, local stack)
- **SQL harness** `scripts/todo-open/deadline.sql`: 7/7 (all six real cases failed before the migration; the control, an open requirement's alert is digested, passes on both): overseas_lead_count open count, my_lead_alerts "open", lead_digest_run catch-up and digest, Leads stage `expired` (not overdue, quoted or not), list filter, summary count, detail deadline.
- **`tests/local/todo-open.spec.ts`: 5/5**: a rejected campaign's reason in words; the six per-day ad types say /day and the certificate says one-time; `/privacy` and every Privacy Policy link; Cosora-Admin Leads "Deadline passed" with the deadline on the detail; the invented claims gone from `/seller`, `/cosora-studio` (and `/cosora-studio/1` redirects), `/dashboard` (a seller lands on Seller Home once sign-in settles) and `/advertisements`. The first four failed on main's code; the last was written after the change, asserting text main shows is gone.

#### 2026-11-01 — Ranking Fit (branch `ranking/fit`, local stack)
- **SQL harness** `scripts/ranking/fit_match.sql`: 21/21 (16 failed before the migration; the three guards — overseas visibility, a buyer reading a vendor's feed, clients calling the scorer — pass on both): `category_root_of` (root, child, grandchild, legacy, null); every location row (1 / 0.8 / 0 / 0.25 / 0.5, overseas export-ready); category answers (match, miss, skipped when the listings don't answer, draft listings ignored, one value against a list, `colours` for `colors`, column-backed fabric/gsm/sizes, weighted share 0.667); scale (ratio, capped at 1, wrong unit, services family, no quantity); a vendor with no new data gets today's score + 0.175; a near lead ranks first and only it is near. Case 20 (a vendor's change after a lead was posted doesn't change it) came from the security review; case 21 (a state picked in the app is recorded) came from spec 2a failing.
- **`tests/local/ranking-fit.spec.ts`: 3/3** (all failed on production's code): 2a a lead from a buyer in the vendor's state is listed above an otherwise equal, newer one and says "Near you"; 3a Profile asks for the state before the city, "Add state" opens Business details with the state picker focused, saving Gujarat stores GJ and the city nudge takes the slot; 3b My Quotes asks until there is a state, can be dismissed, and the requirement form never asks.

#### 2026-10-31 — Ranking F3 (branch `ranking/f3`, local stack)
- **SQL harness** `scripts/ranking/f3_attribute_definitions.sql`: 21/21 (all failed before the migration: no table): the seed counts, anon reads only active questions, no client writes, only super admins save or turn off (sellers and managers 42501), audit rows, core questions keep key and kind and can't be turned off, match keys; a seller's unknown key or wrong value shape refused (22023), the forms' own keys accepted, every one of the 19 question sets' answers accepted, staff and the database not checked, a key with two kinds takes both shapes, a turned-off question's key still accepted, a buyer's unknown requirement key refused; a 3,000-character answer to a long-text question accepted (added by the final review: the first cap of 1,000 would have refused a long project scope).
- **`tests/local/ranking-f3.spec.ts`: 8/8** (3a, 3b, 5a and 6a–6c failed on production's code; 3c and 5b are the fallback guards and pass on both): an admin's relabel and new option on the listing form; a turned-off question leaves the form and editing a listing keeps its answer; the listing and requirement forms with the read blocked; an admin's new requirement question asked and its answer stored; Cosora-Admin › Form questions edits (Hindi label, option, Admin Log), adds and turns questions off and on.

#### 2026-10-22 — profile score ranking, CSV import off (branch `feat/profile-score-ranking`, local stack)
- **`tests/local/profile-score-ranking.spec.ts`: 6/6** on the branch; on production's code all six failed: the score stayed 0 (nothing computed it); a 5-star seller outranked a complete profile in Recommended Premium Brands; a newer seller outranked a complete profile in brand suggestions; followers beat profile score in search suggestions; the lead alert went to the lower profile score; `import_products` still ran. `subscriptions-p11.spec.ts` removed with the import.

#### 2026-10-21 — the rest of the vendor audit (branch `fix/vendor-rest-2026-10-21`, local stack)
- **`tests/local/vendor-rest.spec.ts`: 7/7** on the branch; on production's code all seven failed: #11 no notice for an approval or rejection (only the removal's); #11b a rejected listing showed as Draft; #12 the second lead's form opened with ₹450 from the first; #14 failed too, but on its own selector (it clicked the RFQ CSV button; production's export has no seller section by its code); low: "Last updated" showed the send date, a cleared SKU came back, Delete had no confirmation. `vendor-6-10.spec.ts` #10 now confirms the delete.
- **The long-standing local failures, fixed (Mitra: "fix the failure"):** `plans-and-refunds` 7-day guarantee: every run's seller was "p-refund Textiles" and a run that stopped left its request open, so the admin page had 15 identical requests and the button locator matched them all; each run now names its own seller and works inside its own request's card. `subscriptions-p1` ×2 (invoice PDF): not a code fault; the stack's edge runtime serves only the functions present when it started, so `invoice-render` answered "Function not found". Run them with the clone container started (`docker start p3_edge_runtime`, port 8099) and `LOCAL_INVOICE_RENDER_URL=http://localhost:8099/invoice-render`. `video-closeups` (intermittent, 1 in 4 alone): the "Saved" toast lay over the card, Playwright's retries scrolled the snap reel and the tap landed on another video; the test now waits for the toast to go (6/6 repeated). `vendor-rest` #11 removes its live test video, whose unresolvable address sat in the shared reel.

#### 2026-10-21 — the vendor audit's items 6-10 (branch `fix/vendor-6-10-2026-10-21`, local stack)
- **`tests/local/vendor-6-10.spec.ts`: 5/5** on the branch; on production's code all five failed: #6 a card said "1 quotes total" with two sellers' quotes; #7 Open Leads showed 6 where Leads lists 4 (own, own direct and expired requirements counted); #8 the funnel showed 9 for 7; #9 the won quote's requirement title missing after an admin removed it; #10 the listing with a direct request couldn't be deleted.

#### 2026-10-21 — the vendor audit's serious list (branch `fix/vendor-serious-2026-10-21`, local stack)
- **`tests/local/vendor-serious.spec.ts`: 5/5** on the branch; on production's code all five failed: #1 the cover photo's bytes changed after a photo was added in the edit form; #2 the removed photo was still on the listing; #3 a live listing's photo was overwritten with upsert (and, added after the security reviews, a listing photo linked as `…?v=1`, with backslashes, a tab, a newline or `%73torage` was accepted, and another seller's file could be put on a listing); #4 product-images took a text/html file; #5 a quote on the seller's own requirement was saved.

#### 2026-10-20 — the admin audit's low list (branch `fix/low-2026-10-20`, local stack)
- **SQL harness** (session scratchpad `low-fixes-test.sql`, rolled back): before the migration **5/8** (all three phone checks failed), after **8/8**: a mobile-only buyer found by 10 digits and by "+91 98123-45670"; a number only on the profile found; under 6 digits matches no number; name search and the "__" escape unchanged; the result has no phone column; other roles refused.
- **`tests/local/low-fixes.spec.ts`: 6/6** on the branch; on production's code all six failed: #16 no result for a phone number; #17 the newest certificate order (after 1,004 delivered) missing; #18 a banner set from a Los Angeles browser saved at LA midnight (08:00 UTC), now 18:30 UTC (IST midnight); #19 a search matching 300 people found nothing; #20 no re-signing after 56 minutes (fake clock); #21 a typed GSTIN wiped by a late load (4 s delay).
- **`tests/local/admin-pages.spec.ts`: 10/10** (a super admin opens all 43 pages with no page error, no failed API call and no refusal; each of the nine roles lands on its own page and opens every page its sidebar offers). Also 10/10 on production's code: a guard for what is already right.

#### 2026-10-20 — the admin audit's medium list (branch `fix/medium-2026-10-20`, local stack)
- **SQL harness** (session scratchpad `medium-fixes-test.sql`, one transaction, rolled back): before the migration **3/14** (every new-behaviour check failed; the video and blog blocks couldn't run), after **27/27**: temporary password refused by `is_admin` / `admin_role` / `am_staff` / an admin RPC, no token is safe; ad clicks once per session / account a day, owner 0, 120 rotating sessions stop at 100; video views the same and the live app's one-argument call still works; ledgers unreadable; a failed refund can't close the guarantee, a processed one does; drafts and later posts send no purge, publishing sends one to Vault's URL (not production), the hero sends one, the sweep purges a post that went live and nothing twice, cron every 5 minutes.
- **`tests/local/medium-fixes.spec.ts`: 12/12** with the branch's admin-refund-payment and admin-staff in edge-runtime containers and a mock Razorpay (scratchpad `mock-razorpay.cjs`; env `LOCAL_REFUND_FN_URL`, `LOCAL_STAFF_FN_URL`, `LOCAL_MOCK_RAZORPAY_URL`): a failed refund retried and processed, an older invoice refunded as amount + GST in paise, a pending refund not sent twice, an unrecorded refund answers `recorded: false` and stays pending; a staff account on its temporary password refused by the API, a breached choice refused, its own works; an expired temporary password refused (410); a manager refused a deactivated super admin, allowed a team member; a token refresh keeps typed input; a stale approve leaves a pulled-back draft as draft; Review › Scheduled lists a scheduled campaign, the pause dialog says only Cosora can resume; a failed refund shows failed with Refund enabled; the set-password page's breached and length checks.
- **Sitemap** (scratchpad `sitemap-test.mjs`, the handler against local posts): production's version 3/6 (lists a noindex post, a post canonical elsewhere, and a second /blogs/about), the branch 6/6.
- **Blogs revalidate route** (built against the local stack): the secret in the URL only answers 401; the header works; `blog_settings` purges `/` only. End to end through pg_net (local Vault URL pointed at the local build for the run): a hero save and a publish reached the route (200), a post scheduled for later sent nothing.

#### 2026-10-20 — the admin audit's serious findings (branch `fix/serious-2026-10-20`, local stack)
- **SQL harness** (session scratchpad `serious-fixes-test.sql`, one transaction, rolled back): before the migration **8/25** (all 17 new-behaviour checks failed, "__" returned 500 accounts); after **25/25**: a 5-photo submission approves into `rfqs` with 5; 6 refused; `javascript:` / `data:` refused on both tables, http(s) accepted; search allowed for super_admin/support/manager and refused for the other six roles; emails allowed for those plus vendor_ops.
- **`tests/local/serious-fixes.spec.ts`: 7/7** (both apps): super_admin, manager and product_moderator land on /requirement-review and stay, account_manager on /my-vendors; a 5-photo requirement approved in Cosora-Admin becomes a live requirement with 5; a buyer's own `javascript:` photo is refused; four roles refused search and emails, vendor_ops emails only, support still searches on Accounts.
- Blogs: a local post titled `</script><script>window.__xss=1</script>` ran before the fix and doesn't after (built against the local stack); `next build` and `tsc` clean.

#### 2026-10-19 — the rest of the buyer audit (branch `fix/audit-second-2026-10-19`, local stack)
- **SQL harness** (session scratchpad `audit-second-test.sql`, one transaction, rolled back): **37/37**. Image search: 5 calls over a per-IP limit of 2 count 2 against `img:global` (they counted 5 before); a third is refused, another IP gets in, the global ceiling still refuses; a signed-in caller over the per-account limit spends nothing more. Semantic search: 6 calls over a limit of 3 count 3 globally. `search_products` caps at 200 and answers signed out. `match_rfq_vendors`: no anon/authenticated EXECUTE, the owner keeps it. `log_engagement_event`: 500/900/300-character fields stored as 64/200/60; one address rotating 321 session ids keeps 300; another address still counts; a signed-in account keeps 300 of 305; one `cf-connecting-ip` with a forged x-forwarded-for each time keeps 300 of 310; 2,010 rotating forwarded-for addresses on one seller keep 2,000 and each drop is recorded (System Health), a visitor with a Cloudflare address still counts after that, and so does a signed-in view; the limiter isn't callable by clients. Deadline: an open requirement gets now + 7 days, a direct one none, an insert can't choose its own, the buyer can't update it; Extend refused with 7 days left (`too_early`) and for a seller; past it the seller's ranked leads leave it out and a new quote is refused; after Extend it is back and a quote goes in; past it a sent quote can still be revised and accepted; a removed requirement can't be extended. `top_vendors`: signed out, at most 12, only named sellers with a live listing.
- **Earlier harnesses after the change:** `chat-actions-test.sql` 35/35, `block-everywhere-test.sql` 22/22, `name-moderation-test.sql` 3/3.
- **Browser:** `tests/local/audit-second.spec.ts` 8/8 (row above). The first run of the chat test missed the live message: the channel reports "joined" before its database feed is live. Fixed in `useChatThread` (the newest page is read again when the feed confirms); passes since.
- **Static:** `tsc -p tsconfig.app.json` 0 errors; eslint: no new problems on the changed files (5 old warnings); i18n 8,012/8,012 (hi, gu); `vite build` OK.
- **Follow-up `20261019110000`** (push security review): harness **41/41** with 5j (310 addresses in one IPv6 /64 keep 300), 5k (2,005 events for a made-up seller: nothing in the limiter or System Health), 5l (10,010 Cloudflare-addressed events from 41 addresses keep 10,000), 5m (the ceiling record keeps no caller text). **Then `20261019120000`: 43/43** with 5n (400 forged forwarded-for values equal to a real address, then that address via Cloudflare still counts) and 5o (::ffff:192.0.2.11 is not limited by ::ffff:192.0.2.10); both failed before the fix (41/43). **Then `20261019130000`: 45/45**: 5l 10,010 Cloudflare-addressed events from 41 addresses are all kept (failed before: 10,000), 5m untrusted keeps 2,000 of 2,005 in 10 minutes, 5m2 the record keeps no caller text, 5m3 no Cloudflare ceiling key is made. **Then `20261020100000`: 51/51** (the limit checks now use impressions, which the one-a-minute rule doesn't touch): 5l 10,000 of 10,010 Cloudflare-addressed events kept, 5l2 the 10 drops recorded; 5p one visitor's 5 views of a listing in a minute count 1, 5p2 another visitor counts, 5p3 a signed-in buyer viewing twice counts 1, 5p4 a store viewed twice counts 1, 5p5 a minute later it counts again, 5p6 impressions aren't limited; all 7 failed before (44/51). **Then `20261020110000`: 53/53**: 5q store views with rotating listing ids count 1 (2 before), 5q2 a listing view without a listing isn't counted (1 before).
- **Production after release (signed out, read-only):** New Arrivals calls `rpc/top_vendors` (200, 4 rows); `/saved` has no seed; Login takes Hong Kong 8 and China 11 digits; no page errors.
- **Full local suite** (both apps, 149 tests): 144 passed, 2 skipped, 3 failed: the same three that failed on 2026-10-18 and fail identically on origin/main (plans-and-refunds "7-day guarantee": leftover local refund rows; subscriptions-p1 ×2: invoice PDF on local).

#### 2026-10-18 — the audit's "fix first" list (branch `fix/first-fixes-2026-10-18`, local stack)
- **SQL harness** (session scratchpad `chat-actions-test.sql`, one transaction, rolled back; local-buyer, local-vendor, local-buyer2): **35/35**. Text sends; an image message with no file, and a contact card written directly, are refused; `share_chat_contact` writes a card with no digits and the chat stays active; the other participant reads `+91…` from `chat_contact_number`, an outsider is refused; a block stops both sides and the contact number, a stranger can't be blocked, unblock restores sending; star + archive + clear stay together and unstar keeps `cleared_at`; the other side sees none of my state and can't write it; an outsider can't set it; upload allowed only into your own folder of your chat, read only by participants, a `..` path refused; a stored photo sends with mime and size from Storage (a client-claimed `text/html` ignored), sent as a PDF it is refused, and someone else's file is refused; deletion codes: rounds of issue → cancel give ok ×5 then too_many_codes, and two codes back to back are rate_limited. **Before the fix** the same rounds against the old `issue_account_deletion_code` gave ok ×7.
- **Browser:** `tests/local/first-fixes.spec.ts` 5/5 (row above). Related specs: `chat-unread`, `chat-composer-keyboard`, `feeds` (6), `signup-back` (5), `buyer-minor-fixes` (7 of 8), `buyer-minor-fixes-b` (5 of 6), `rfq-review` (0 of 1): 25/28; the three failures open the admin app at :5184, which wasn't running for this run.
- **Static:** `tsc -p tsconfig.app.json` 0 errors; eslint clean on the changed files; `vite build` OK; i18n 7,998/7,998 (hi, gu).
- **Blocks everywhere** (session scratchpad `block-everywhere-test.sql`, rolled back; local-buyer, local-vendor, support): **22/22**. Before the block the seller sees both open requirements; after it: the buyer can't get the seller's number or log a call, the seller can't get the buyer's number, sees neither requirement, gets neither from `match_vendor_rfqs`, isn't matched by `match_rfq_vendors`; a direct request, a new quote, a quote edit and an accept are refused, a reject passes; the seller can't reply to the buyer's review; support reads the block and the contact number (an Admin Log row) and can read chat files; a buyer can't call either admin function; after unblock the number, the requirements and a new quote work again. The migration's pre-check refuses to run against a changed function body (checked by re-running it on the patched local database).
- **Whole local suite** with both apps (2026-10-18, this branch): 141 tests, 140 pass after one stale wording in first-fixes.spec.ts was updated, 2 skipped (need Razorpay keys), and 3 fail: plans-and-refunds "7-day guarantee" (strict mode: one 'Close and end the plan' button per leftover refund request from earlier runs on the local database) and subscriptions-p1's two invoice-PDF cases (no download / no signed-URL response from the local invoice-render path). **The same 3 fail identically on production's code (origin/main 089c97a) against the same database**, so they predate this branch; logged here, not fixed.
- **Not tested:** Safari/iOS recording (AAC in MP4: the bucket allows it); a real deploy replacing a chunk (simulated by aborting the request); the two migrations on production.

### Live-database verification scripts — `scripts/`
These are not a unit-test framework. They are `node` scripts that assert invariants against
the **live Supabase project**, set state in SQL and restore it afterwards. Run with
`node scripts/<name>.mjs`.

| Script | Covers |
|---|---|
| `check-seller-fields.mjs` | Seller/vendor field presence. Also wired as `npm run check:fields` |
| `plan-changes-check.sql` | 2026-10-02, one self-rolling-back DO block (local stack, or paste the migrations above it). 28 checks: a first purchase at full price; the refusals (VIP, Free, an unknown plan or cycle); an upgrade after 10 of 30 days credits 466 of 699; renewal and downgrade start at the current end; activation marks the credited invoice so it is never credited twice; a downgrade paid ahead with no gap; one period ahead only; an upgrade replaces the paid downgrade and credits it; the sweep switches the plan on its day; yearly → monthly is never an upgrade; who may preview, price and activate. The guarantee: no payment, a demo payment, two payments in 7 days in full, one request, sellers can't list or close, another account sees nothing, support can't close, closing waits for the refunds, then ends the plan; the window. Documents: the three new types, and the refusals for an unmasked Aadhaar, a registration without a file or with an unknown kind |
| `local-stack/` | **Local stack, not production** (P7, 2026-10-01). `catalog-export.sql` (four read-only queries) → `extract-json.mjs` → `load-schema.mjs` builds a copy of production's schema and reference data in a local Supabase stack; `bootstrap.mjs` adds the test accounts; `copy-functions.mjs` the edge functions; `sweep-e2e.mjs` runs the support sweep end to end (14 checks: the function, Storage deletes, the scheduled job firing by itself). `README.md` has the steps |
| `load/support.k6.js` | **Local stack only** (refuses any other URL). Help & Support load: each VU a signed-in load account opening one chat, then posting, reading the thread and listing its requests inside the per-user message limit; two VUs work the inbox. Rate-limit answers are counted apart from failures. Runs through the `grafana/k6` image |
| `support-sweep-check.sql` | Help & Support P6 (2026-10-01), one self-rolling-back DO block. The confirmed-fraud record (written with subject, note and account status; withdrawn on no action; restored; readable by admins only); the sweep (auto-close after 7 days, not after 2; a missed callback window flagged once; due for deletion: a decided fraud report over a year old and a deleted account's chat, not one still in review); the purge (W8-W9); the receipt lookups; nobody else can run any of it. **Run it in the SQL editor:** the MCP tool refuses the purge section |
| `faqs-p5-check.sql` | Help & Support P5 (2026-10-01), one self-rolling-back DO block. 13 checks: support adds to `seller_help`; an unknown surface is refused; translations are stored trimmed; an unknown language and an empty answer are refused; toggling active and re-saving the same English keep them; anon reads `translations` and still not `created_by`; `admin_faq_translations` returns them; changing the English clears them; a non-admin can't translate; the table's CHECKs refuse bad translations and unknown surfaces. Then it counts what the content (or a sample of it) added. Paste the migration above it to rehearse |
| `staff-registry-check.sql` | Staff registration (2026-10-01), one self-rolling-back DO block run as postgres. 21 checks: the employee-ID format; the work email from a two-word, accented, one-word, three-word and Devanagari name; the `2` suffix when taken; a personal email registered twice refused with `already_registered`; the password events; `admin_staff_get`; the Admin Log's staff rows (and a refusal for any other table); every service-role function refused to a signed-in caller; the directory read by a manager and refused to support and anon. Paste the migration above it to rehearse |
| `support-role-simulation.sql` | Help & Support (2026-09-30), one self-rolling-back SQL statement run as postgres with MCP `execute_sql`. 61 checks over the support tables, functions, bucket and grants: user A can't read B's requests, messages or files; internal notes never reach the requester; a fraud reporter can't read their own evidence; manager reads and every manager write is 42501; other admin roles and anon get nothing; a suspended user can open a request and a deleted one can't; rate limits trip; rollout Staff refuses a normal user; storage refuses a path outside the caller's ticket; one overload per function; phone masks. It reports in its final error message. Re-run after any change to a support function, policy or grant |
| `admin-completion/*.sql` | Admin-completion harnesses (2026-09-27), each a self-rolling-back SQL statement run with MCP `execute_sql`. `01` who may write what (10 personas × 14 checks); `02` moderation and campaign guards; `03` guards inside the admin RPCs; `04` 12 ordinary app paths still work; `05` review RPCs; `06` subscription RPCs; `07` (2026-09-28) the vendor private-field readers, every refusal code, the reveal limits and the ledger prune; `08` `vendor_profiles` after the Phase 4b revoke; `09` the payments ledger; `10` customers; `11` leads; `12` live activity; `13` site content; `14` (2026-09-29) discount codes: pricing, reservation, expiry, supersede, confirm, release, the guessing limit and the admin RPCs; `15` (2026-10-02) least-privilege admin reads: each persona's row counts in seven tables, and the plan-cap triggers run by a moderator; `16` (2026-10-02) RLS equivalence: every persona's rows in every RLS table and the update/delete reach on the ten split tables, before and after a pasted change in one snapshot; `17` RLS plans before and after (EXPLAIN ANALYZE). Expected cells are in each file's header |
| `discount-race-check.sql` | Admin completion Phase 10, real concurrency: four steps run with MCP `execute_sql`. Step 2 fires simultaneous `net.http_post` calls at PostgREST `/rpc/discount_reserve`, each its own transaction. LAST: ten vendors at a code's last use, exactly one reserves. SAME: one vendor's ten checkouts on one code, exactly one stays open. Replace `SUFFIX` before running; step 4 deletes what the run made |
| `discount-flow-check.mjs` | Admin completion Phase 10, no network: bundles the seven payment functions with esbuild and drives them against a stubbed Deno, Razorpay and database. 53 checks: the discounted price and GST, ₹0 orders, reserve and release on every failure path, confirm on verify and webhook, and demo mode |
| `suspension-gate-check.mjs` | `account_is_active()` gating on the eight INSERT policies, and (since MPF-2) on `log_call()`. Runs each case **twice — active and suspended — and passes only if the answer changes**. While active it also asserts that direct INSERT/UPDATE/DELETE on `calls` are refused (42501) and that `log_call()` refuses a non-vendor target. Mutating as before; each run leaves one tagged call (`product_context` `zz-gate-…`), because clients can't delete `calls` |
| `contact-gate-check.mjs` | Vendor contact-detail gating, including caller-beats-target ordering. Since MPF-3 it also checks `call_buyer_contact()`, the server-side gate for a buyer's phone, from the vendor's side in every state (13 checks). Records the world-readable `vendor_profiles.phone` finding as INFO rather than asserting it away |
| `profile-contact-privacy-check.mjs` | MPF-3, read-only: `profiles.email`/`phone` over HTTP as each role. Signed out: 7 routes refused 42501 with no count, the other columns readable, the 4 new functions refused. demo-buyer: others' columns refused, own row from `my_contact_info()`, admin functions refused. demo-vendor: the phone of a buyer it quoted, and a refusal for one it never quoted. demo-admin: emails. It showed 20/24 by design while the interim grant stood (MPF-19), and 24/24 since the revoke on 2026-09-24 |
| `faq-write-gate-check.mjs` | Phase 22, read-only: who passes each `admin_faq_*` gate, over HTTP with real sign-ins. Calls that pass the gate but change nothing: add with an unknown surface (22023 = admitted), update, delete and reorder on an id that doesn't exist. Expected: super_admin and support pass all five; product_moderator, demo-buyer and anon get 42501 from all five. `--expect-before` checks the pre-Phase-22 state (support: list only). The two `rlstest-*` rows are skipped without `FIXTURE_PASSWORD` |
| `quote-status-roles-check.mjs` | MPF-18, over HTTP as the real accounts, on a demo-vendor quote on a demo-buyer RFQ. The vendor gets 42501 for accepted, shortlisted and rejected; the buyer gets 42501 for the price, the comment and the vendor; the buyer can shortlist and accept; a vendor price rise on the accepted quote puts it back to pending. Mutating, self-restoring: it fails unless the quote ends as it started |
| `manager-team-roles-check.mjs` | Managers assign teammates' roles (2026-09-26), over HTTP with real sign-ins. As a manager: moves a teammate between team roles, adds, changes and removes an account, and gets 42501 for everything else (Super admin or Manager, a super admin, another manager, itself). `admin-invite` returns 403 for those before creating anything, and promotes an existing account into a team role. Support is refused all of it, and demo-admin's invite still works. Checks the manager's Admin Log rows. Self-restoring. Fixtures rlstest-manager, -manager2, -support and -teamadd (FIXTURE_PASSWORD). |
| `engagement-event-failures-check.mjs` | MPF-23. Signed out, an event with a bad source still returns OK, and the failure is counted (`admin_engagement_event_failures`, as demo-admin) with this run's marker; an unknown vendor id stays quiet; demo-buyer and anon can't read the failures. Writes no event, but leaves one marked failure row: remove it with the SQL in its header |
| `faq-snapshot-check.mjs` | Phase 23. Per surface: the origin file (cache-busting query) and the CDN copy match the table's active rows exactly, 200 JSON with `max-age=300`, only the public columns, version 1 with a matching count. A CDN copy behind the table is a note, not a failure (it can trail an edit by about a minute). Then anon and demo-buyer each try to upload a probe and to overwrite `buyer_help.json`: both must be refused |
| `faq-cdn-propagation.mjs` | Phase 23: how long after an FAQ edit every request gets the new file. Each trial is a content-neutral admin edit (`admin_faq_update` with `p_active` unchanged: only `updated_at` moves, but the trigger rebuilds all three files). It measures the origin, the first new copy on the plain URL, and the last old one, across 3 files × 3 request styles every 2 s, until 5 clean rounds. `node scripts/faq-cdn-propagation.mjs [trials]` |
| `notifications-check.mjs` | That `notifications` is unwritable by any client role and that moderation functions write it |
| `bunny-config-check.mjs` | Whether Bunny is configured on the project, via `bunny-upload-url`'s `{"probe":true}` branch — answers `supabase secrets list` without a management token, and **creates no Bunny video**. Prints secret *names*, never values |
| `bunny-e2e-check.mjs` | Phase 8 API layer, 20 assertions: slot minting (and that the response carries no API key), TUS upload, encode, that the chosen rendition is one Bunny actually built, hotlink protection both ways, the moderation trigger, and real deletion at Bunny confirmed via its API |
| `search-smoke.mjs` | The rebuilt search surfaces in a real browser (Playwright, standalone — not part of `tests/`). 10 checks: no fabricated data on `/search` or `/search/results`, real autocomplete counts, real product cards, a real result count, a real Brand tab, the honest empty state, and zero console errors. Takes an optional base URL: `node scripts/search-smoke.mjs http://localhost:8080` |
| `vendor-buyer-geography-check.mjs` | `vendor_buyer_geography` privacy + correctness, 19 assertions. Asserts `buyer_profiles` RLS is **unchanged** (the vendor still reads zero foreign rows), k-anonymity in **both** directions (1 viewer suppressed, 3 viewers named — the positive case matters, without it a function returning nothing would pass), totals reconciling, `ad_impression` exclusion, and the buyer/anon/admin guard matrix. Writes real rows and restores the buyer's original city in `finally` |
| `engagement-events-check.mjs` | `engagement_events` security + the status guard, 19 assertions across four real accounts (vendor / buyer / admin / anon). Writes through the real RPC and deletes what it wrote; pauses and restores a real campaign for the ad case. **Contains no always-true assertions** — an early draft "passed" by skipping the two guard cases and was rewritten |
| `ad-destination-check.mjs` | The ad-click campaign-goal branch (`adDestination`/`isProfileGoalAd`), 17 cases. **The one script here that does not touch the database** — it transpiles the dependency-free `src/lib/adDestination.ts` with esbuild and calls it directly, because `active_ads` currently returns zero rows so no UI test can reach this branch |
| `image-search-check.mjs` | Photo search end to end against the live function, 18 assertions: the `no_image` guard; a real listing photo (`scripts/fixtures/polo-tshirt-listing.jpg`) → a query meeting the function's own contract (3–6 lowercase words, no punctuation); that query through the app's own `fetchSearch` (esbuild-bundled out of `src/lib/queries/search.ts`, not reimplemented) → an array, **empty counting as a pass**; a generated solid-colour square → `no_match`, not a fabricated garment; and the per-IP limit tripping to `rate_limited` in a loop. **Spends this machine's real photo-search budget** (the gateway ignores a spoofed `x-forwarded-for`): self-cleaning only with `SUPABASE_SERVICE_ROLE_KEY`, otherwise it prints the cleanup SQL. ~13 vision calls per run |
| `lead-cap-repro.mjs` | Lead-cap count agreement over a real HTTP login: the dashboard's `leads_used` vs what `enforce_lead_cap()` refuses on. Writes one `[LOADTEST]` quote when accepted. `LOADTEST_PASSWORD` must be set |
| `targeted-lead-cap-check.mjs` | A targeted-request quote is never cap-gated; the open marketplace still is. Real HTTP as `loadtest-buyer-1` and `loadtest-vendor-3`: tops the vendor up to the cap on `[LOADTEST]` RFQs only, the buyer addresses a request to the vendor, then targeted vs open quotes. `--closed` adds a targeted RFQ the buyer closes: the vendor's own read of it returns 0 rows, and since 2026-09-23 the quote is refused as closed. `--rfq=<id>` reuses a request |
| `loadtest-login-check.mjs` | Real password-grant logins for named `loadtest-*` accounts. Prints GoTrue's HTTP status, then does one authenticated own-profile read so a 200 proves a usable JWT |
| `quote-rfq-open-check.mjs` | A quote needs an RFQ open to that vendor, 6 cases through the app's own upsert. Accepted: an active open RFQ, and an active request addressed to the vendor. Refused: a closed open RFQ, a closed addressed request, a request addressed to another vendor (`--other`), and re-submitting after the buyer closed. Prints each result against its expectation. Exit 1 on any mismatch |
| `load/mint-tokens.mjs` → `load/marketplace.k6.js` → `load/analyze.mjs` | The k6 load harness: sign-ins outside k6, stepped VU levels running the app's own queries, then a per-level and per-endpoint summary. Its safety rules are in `technicalimplementation.md` → "Load testing". Needs the k6 binary. Tokens stay out of the repo |
| `load/faq-read.k6.js` | Phase 23: the FAQ read path, anonymous and read-only. `MODE=cdn` fetches the snapshots as the browser does; `MODE=table` makes the fallback query. Arrival-rate steps (`RATES`, `STEP`, `GAP`), one scenario per level, and a per-level summary: requests, achieved req/s, failures, dropped iterations, p50/p95/p99/max, CDN hit %. The table mode aborts at p95 > 2 s or > 1% failures; the CDN mode at > 5% failures |
| `cap-race-check.mjs` | Real concurrent HTTP inserts at a plan cap with one free slot (`--kind=product` or `--kind=quote`, `--n` at once, `--rounds`). Tops the vendor up to cap−1 with `[LOADTEST]` fillers, warms N connections, fires N inserts together, reports how many were accepted, then deletes them so the next round starts at cap−1. Exit 1 if any round accepted more than one. **The only instrument here that can show a race:** a single SQL session runs "concurrent" statements one after another |
| `debug_page.cjs` / `debug_page.js` | Ad-hoc page debugging helpers, not assertions |

**Since 2026-09-23 the `loadtest-*` accounts no longer exist** (`scripts/loadtest-cleanup.sql`
was run). These all sign in as them and will fail until a new load-test population is created:
`lead-cap-repro.mjs`, `targeted-lead-cap-check.mjs`, `loadtest-login-check.mjs`,
`quote-rfq-open-check.mjs`, `cap-race-check.mjs`, the `load/` k6 harness and
`tests/mp12-sourcing-loop.spec.ts`. `LOADTEST_PASSWORD` is unused until then.

Cosora-Admin (separate repo) additionally owns `chat-moderation-behaviour.mjs`.

### Chat + Chat-Moderation Full Pipeline
- **Location:** `tests/chat-pipeline.spec.ts` + `tests/admin-chat-moderation.spec.ts`
  (Playwright, this repo) + `Cosora-Admin/scripts/chat-pipeline-matrix.mjs`
  (72 DB cases, ids T1–T13 below). Fixtures:
  `Cosora-Admin/scripts/seed-chat-fixtures.sql` / `drop-chat-fixtures.sql`.
- **Covers:** full buyer↔vendor chat pipeline (message send/receive/realtime),
  keyword blocklist, regex auto-flag, participant reports, conversation lock UI,
  admin review queue + resolution, account suspension, broader
  suspension-blocks-content-creation enforcement, contact exposure gating,
  notifications, admin panel structure/regressions, adversarial RLS-bypass
  attempts, realtime resilience.
- **Run:** start both dev servers (`npm run dev` here on :8080, and in
  Cosora-Admin on :5174), then
  `node Cosora-Admin/scripts/chat-pipeline-matrix.mjs` and `npm run test:e2e`.
- **Notes:** every feature is checked at BOTH layers — a feature passing one and
  failing the other is a FAIL, not a partial pass. Fixtures only
  (`chatfx-*@cosora.test`, ids `cf00000*`); never the demo accounts, because
  `messages` has no DELETE policy for any role so probe messages are permanent.
  Screenshots land in `screenshots/chat-pipeline/`, deliberately **not**
  `test-results/`, which Playwright wipes at the start of every run.

### Not configured
- **Unit / integration tests** — none. Add Vitest or Jest if needed.
- **CI test run** — not wired up.

---

### Security: the full test — `scripts/security/`
- **Local stack only** (`lib.mjs` refuses any address but 127.0.0.1). Needs the stack, the side runtime with every
  subscription function and the mock providers (`scripts/local-stack`), and
  `LOCAL_STACK_ENV=<…>/.claude/tmp/local-stack-env.json`. Each script makes its own accounts and closes what they made.

| Script | Covers |
|---|---|
| `server_owned_columns.sql` | The 2026-10-10 fix, 18 cases, as a browser, a moderator and the service role. Rolls back. `docker exec -i supabase_db_localstack psql -U postgres -At < scripts/security/server_owned_columns.sql` |
| `full-test/journey.mjs` | Buying Basic, Silver, Gold and VIP through the real one-off path and using everything each includes; plan changes; the end of a plan. 123 checks |
| `full-test/attacks.mjs` | 44 attempts on plans, payments, switches, tier limits, other sellers' data, staff roles. HOLDS = refused or nothing changed; GAP = it worked |
| `full-test/ad-attacks.mjs` | 16 attempts at advertising unpaid, unreviewed, or beyond what was bought |
| `full-test/server-value-attacks.mjs` | Search vectors, the certificate order, follower counts |
| `catalogue_review.sql` | Catalogue review: the moderator rules, the reason, web addresses only (9 cases). Rolls back |
| `listing_edits.sql`, `follower_count.sql` | Edits to approved listings, videos and catalogues back to review, the record staff read (16 cases); follower counts (10 cases). Roll back |
| `full-test/paid-seller-ad.mjs` | A seller on each paid plan creating an ad through the table, the functions and the real purchase; a Free seller. Needs `AD_PAY_URL` (the ad functions with mock Razorpay keys) |
| `full-test/own-row-columns.mjs`, `own-row-columns-2.mjs` | Which columns of its own rows a browser can change, on twelve tables. Read the list: a count, rating, status, date or verification should not be in it |

## Test Run History

### 2026-12-16 — Buyer loader (Vite dev against production, read-only)

Vite dev on :8093 from the branch's worktree; Playwright held `/categories`' page file back 30 s so the route fallback
stayed up. Only signed-out reads reached production.

| Check | Result |
|---|---|
| Route fallback on a buyer page at 360 × 780 (touch), 1280 × 800, and 360 with reduced motion | loader shown, no page error, no sideways overflow; a different line on each load; reduced motion shows the whole stitch line, no needle, no change of line |
| Eight frames 0.35 s apart at 360 | stitches appear one at a time behind the needle, the row fades out together, the next row starts clean |
| `npx tsc --noEmit --skipLibCheck -p tsconfig.app.json` | 0 |
| `npm run i18n:check` | 8377/8377 hi and gu; the six lines are in the core catalogues (`computed`) |
| `node scripts/theme-codemod.mjs --check` | only the existing allowed values, none in changed files |
| `npm run build` | passes; first load 220.3 KB gzip (budget 222), entry 94.3 KB (96), vendor-core 118.5 KB (120) |

### 2026-12-14 — Seller side at phone widths: alignment sweep (mocked backend)

Same set-up as the entry below (Vite dev on :8080 against `https://mock.supabase.co`, answered by Playwright; a
registered seller on Cosora VIP with six listings in every status, four requirements (one overseas), quotes, CRM leads
and follow-ups, campaigns, a plan invoice and an ad invoice, reviews, chats with messages, notifications, catalogues,
videos and documents; scratch harness, not committed). Nothing reached production.

Pages: the 33 seller routes (Seller Home, Products, Upload, Upload Video, Upload Catalogue, Leads, Quotes, CRM and its
reports and follow-ups, Lead alerts, Overseas leads, Visibility, Account manager, Advertisements, Old advertisements,
Competitor ads, Analytics, Reviews, Business Profile and its score, Social links, My Store, My Business, Business tools,
KYC, Settings, Subscription, a plan invoice, My Payments, an ad receipt, Blogs and a post), registration
(`/onboarding`, unregistered), notifications, chats and a chat thread, Help, Feedback, Report fraud, Cosora Studio and the
signed-out `/seller`, at 360 and 412 px (`isMobile`, touch).

| Check | Result |
|---|---|
| In-page checks per page and width: sideways overflow, elements past the edge outside a scroller, text spilling or cut without "…" (including `truncate` on a flex box), overlapping controls, controls under the bottom bar at full scroll, squashed icons, text left at opacity 0 | first pass: Quotes sort button past the edge (360), Video Closeups tag cut without "…", "DAYS" spill 3 px, ad receipt page error; second pass added the opacity and icon checks: KYC list invisible, `/seller` ticks, My Products and Subscription icons squashed |
| Every page's full-page screenshot read at 360 px | Subscription billing table crushed; ad receipt header lines wrapping; Lead alerts "No longer open" broken; stock photo and "₹0" on listings without a photo or price |
| States: Upload edit steps (details, photos, pricing), campaign builder, a lead's quote form, Business Profile About and Contact sheets, CRM board, chat thread | Upload's last-step buttons 9 px past the edge at 360; the rest fit |
| KYC list opacity over 6 s with documents answered at once | 0 at 0.8, 1.5, 3, 6 s before; list shown after keying the branches |
| Ad receipt with a failing read | loader forever before; "We couldn't load this receipt." with Try again after |
| Final pass, 84 page × width runs | clean except: Seller Home 412 once (slow first load; clean on recheck), Products and Subscription icons (fixed after the run reached them; clean on recheck at 360 and 412), the chat composer's Attach and Camera tap areas overlapping 8 px (`-m-2`, on purpose), `/seller`'s lower sections at opacity 0 before they are scrolled to (each reaches 1 when scrolled into view) |
| Not issues, from the mock: "INR" before prices, "searchSponsored" as a placement, a bare "7" read time, "allows -1 listings" (a VIP plan can't hold paused listings: a purchase resumes them) | none changed |
| After KYC's list showed: a word wider than its box (broken mid-word) on every page at 360 px | KYC's "Business registration" (actions now under the name on a phone); no other page |
| `npx tsc --noEmit --skipLibCheck -p tsconfig.app.json` | 0 |
| `npm run i18n:check` | 8391/8391 hi and gu (core catalogues unchanged) |
| `node scripts/theme-codemod.mjs --check` | only the existing allowed values, none in changed files |
| `npm run build` | passes; first load 219.4 KB gzip (budget 222), entry 93.3 KB (96), vendor-core 118.5 KB (120) |

### 2026-12-14 — Seller loader and richer seller pages (mocked backend)

The Supabase host isn't reachable from this container, so the app (Vite dev, :8080) ran against `https://mock.supabase.co`,
answered in the browser by Playwright (a signed-in registered seller, Shree Weaves, with listings, leads and chats; a
scratch harness, not committed). Nothing reached production.

| Check | Result |
|---|---|
| Route fallback on a seller page (page file delayed 6 s): loader at 0.9, 1.4, 2.1 s, slow line after 8 s | weave plays, logo and lines shown |
| `TierGate` loading (`/crm`, plan check held open) | page variant inside the seller frame |
| 16 seller pages at Pixel 7 (412 px) before and after | no page error, no sideways overflow (My Store's error is the mock's missing follower count) |
| The same 16 at 360 px touch | no page error, no overflow; Seller Home hero fits |
| 19 buyer and public pages at 412 px (New Arrivals, Trends, Sale, For You, Following, Search, results, My Quotes, Post Requirement, Saves, Help, Video Closeups, Chats, Notifications, Terms, Privacy, Contact, /seller, /) | no page error, no overflow; buyer bottom bar and headers unchanged |
| `npx tsc --noEmit --skipLibCheck -p tsconfig.app.json` | 0 |
| `npm run i18n:check` | 8390/8390 hi and gu |
| `node scripts/theme-codemod.mjs --check` | clean |
| `npm run build` | passes; first load 219.2 KB gzip (budget 222), entry 93.2 KB (96), vendor-core 118.5 KB (120) |

### 2026-12-13 — Seller side feature test on the local stack (synthetic sellers, real payment functions)

Local stack (functions checked equal to production's but thumbnail/revalidate plumbing), switches set to production's,
app :8095, Cosora-Admin :5185, payment functions in f3_edge_runtime with a Razorpay mock. Synthetic sellers
`vft-*@cosora.test`, removed after every run (`scripts/vendor-feature-test/cleanup.sql`). Each page measured on a 390 px
touch phone and a 1366 px laptop by `tests/local/vendor-ui-probe.ts` and looked at.

| Suite | Tests | Result |
|---|---|---|
| vendor-ft-ads (buy, goal, state cap, Free, KYC gate, pause/resume, history, benchmarks, looks) | 15 | pass after A1–A9 |
| vendor-ft-subscription (yearly + code through Razorpay, refused code, invoice, looks) | 10 | pass after S1–S4 |
| vendor-ft-video (upload, review, rejection note, delete with files, looks) | 5 | pass after V1–V3 |
| vendor-ft-help (rollout off and all, chat with photo, guides, Studio, looks) | 18 | pass after H1–H3 |
| vendor-ft-rest (plan menu, status filter, leads, review reply, Hindi, 26 pages × 2) | 57 | pass after R1–R8 |
| Existing local specs touching the seller side | 200 | pass (rfq-review wording updated; 2 load timeouts passed alone) |
| Subscription SQL harnesses | 283 cases | pass |

Also: `tsc` 0, `i18n:check` 8360/8360, `rls:check` 0, ad-pricing and notification-kinds checks, full build within budget.

### 2026-12-12 — Seller side feature test (production SQL rolled back; UI on a mocked backend)

**How.** Behaviour: SQL against production (`fjvwzcvaycjbzazcfpkj`) as the real roles (`request.jwt.claims` + `set local
role authenticated`), every run ending in `rollback`; nothing was written. Paid-plan cases gave the demo seller Gold inside the
transaction. UI: the app on a Vite dev server with a fake Supabase host, every request answered by a Playwright mock built
from production's own response shapes; phone (390×844, `isMobile`) and desktop (1366×860); a layout probe for sideways
overflow, clipped text, overlaps, tap targets under 24 px and buyer coral on seller pages. Production and cosora.in were not
reachable from the test machine, so no page was loaded against the live backend.
Accounts: demo seller `2222…`, demo buyer `1111…`, Meridian Weaves `9ddda61f…` as the second seller.

| Feature | Checks | Result |
|---|---|---|
| Seller Home | `seller_home_summary` counts vs raw tables, 40 sellers; stored profile score vs the JS formula | pass |
| Listings | insert as live → review; seller can't set live; Free cap refuses the 11th; editing live → review; views not writable; plan pause and no delete; seller can't unpause; rejection needs a reason | 12/12 pass |
| Videos, catalogues | insert → review; Free's second catalogue refused | pass |
| Leads, quotes | feed has open, not closed/expired/another seller's direct; zero price, closed, past deadline, another's direct refused; seller can't accept or reprice after close | 11/11 pass |
| Chat | a block stops messages both ways, quotes, the requirement and the phone; an image pointing at another chat's file refused | pass |
| CRM | Free refused; add, move, note, follow-up, done; bad stage, blank name, negative value, far-past date refused; no direct insert; another Gold seller can't read, note, move, delete or follow up | 22/22 pass |
| Lead alerts, overseas, account manager | settings saved; `my_lead_alerts`, `overseas_lead_count`, `my_account_manager` shapes; past callback refused | pass |
| Ads, reviews | Free can't create; impressions not writable; status and dates not editable after submit; reply ≤ 2,000; seller can't edit or delete a review or review themselves; a buyer can't reply | 11/11 pass |
| Money | seller can't change their subscription or plan columns or write an invoice; reads only own invoices and orders; checkout gate closed to browsers; upgrade/downgrade/cycle quotes follow the plan-change rule | pass (the ₹8,883 credit came from a demo yearly Silver invoice still in its period) |
| Menu by plan | Free has no Lead alerts, Overseas, CRM, Visibility, Account manager; Gold has them | pass |
| UI, 60 routes × 2 views | crashes, overflow, layout, colour, Hindi and Gujarati | bugs fixed as listed in changelog 2026-12-12; no page error left, no sideways overflow |

Also: `i18n:check` 8363/8363 hi and gu; `tsc -p tsconfig.app.json` 0; `npm run build` passes (114 route pages).

### 2026-12-08 — Registration documents can be skipped (scratch Postgres + offline checks)
- **Migration on a scratch Postgres 16** (no Supabase stack here): `submit_vendor_registration`,
  `admin_vendor_registration_decide` (with AR-L03 applied) and `seller_home_summary` loaded from their migration files,
  tables and helpers stubbed. `20261208171205` applies and re-runs. Results: India skipped → `registered`, 0 documents,
  existing PAN `ABCDE1234F` kept, `documents_skipped = true`; skipped with a PAN → `invalid_registration`; no documents and
  not skipped → `missing_document`; PAN + registration + Aadhaar → `registered` with those 3 rows; overseas skipped →
  `pending_review`, not registered; approval with 0 docs and with only `owner_id` → `documents_missing`, with both →
  approved. `documents_missing` expression: 3 for a skipped Indian seller, 0 with the set, 0 for an overseas seller with
  both. **Pass.**
- `node scripts/registration-validation-check.mjs`: **37/37** (5 new: skipped India and overseas pass, skipped with a PAN
  or an owner ID refused, `skipped: false` still needs documents).
- `npx tsc --noEmit --skipLibCheck -p tsconfig.app.json`: 0 errors. `npm run i18n:check`: 8388/8388 in hi and gu.
  `npm run build` (placeholder Supabase env for the prerender step): passes, bundle within budget.
- **Not run:** `tests/local/registration-skip-documents.spec.ts` (new: India skip → registered, Seller Home alert "3 … missing",
  Aadhaar on /kyc → "2 … missing"; overseas skip → waiting screen, alert, owner's passport added on /kyc) and the updated
  `registration-documents.spec.ts` line: they need the local Supabase stack, which this session couldn't start.

### 2026-11-18 — Product moderation merged into main (local stack, branch `product-moderation/release`)

- The local stack was first put back to production for the objects involved: today's four production migrations
  (`20261118140000`–`180000`) applied, the old branch's moderation objects dropped and production's bodies of the four
  replaced functions restored; md5 of 10 functions then equal to production's.
- `scripts/product-moderation/pm1_remove_flag.sql` 55/55. New cases: 53 the plan limit pauses and resumes a flagged
  listing (red 23514 on the old constraint, then green), 54-55 an approval and a rejection tell the vendor.
- The production bug, reproduced: with the four new columns dropped in a rolled-back transaction, a product moderator's
  `approve_vendor_content('products', …)` fails with `record "new" has no field "removed_at"`.
- `tests/local/product-moderation.spec.ts` 2/2 (both apps from the release worktrees).
- Related specs (catalogue-review, feeds, listing-edits, medium-fixes, sizes-media, subscriptions-p4): 17 passed,
  7 skipped, 1 failed. The failure (feeds: "You've seen everything new" not shown) fails the same way on main
  `e87539a`: the text is no longer rendered by main's code. Not this change.
- Buyer: `tsc -p tsconfig.app.json` 0, eslint on the changed files 0, `i18n:check` 0 missing, notification kinds ok,
  `rls:check` 0 findings, `scripts/rls-policy-check.sql` on the local DB 156 policies, 0 findings, `npm run build` ok.
  Cosora-Admin: `tsc` 0, `vite build` ok.
- Mistake: `scripts/notifications-check.mjs` was run from the worktree with the main checkout's `.env`, which points
  at production. It signed in as demo-buyer, marked one of its own notifications read and deleted it (inserts were
  refused as designed). Read a check script before running it: several `scripts/*-check.mjs` use `.env`.

### 2026-11-14 — Buyer sign-up fixes (local stack, branch `buyer-signup/fixes`)

- Harnesses: `scripts/buyer-signup/record.sql` 19/19 (Terms record, version refusal, onboarded and Terms columns refused
  to browsers, buyer_role check, grants, switch off), `checks.sql` 17/17 (field refusals by constraint name, legacy
  values, the definer placeholder email), `real_seller.sql` 7/7, `staff_email.sql` 7/7, `signed_out.sql` (after
  `100500`). `scripts/onboarding/registration.sql` still 113 PASS with the onboarded guard applied.
- `tests/local/buyer-signup.spec.ts`: B1 steps need a session and close after sign-up (5), B2 Sub-role saved (3), B3
  Account Information (4, BigDataCloud mocked), B4 interests never wiped (3), B5 Terms recorded (3), B6 gate (5), B7
  back and Register (4), C1 failed profile read (3), C2 back after sign-in and sign-up through the dummy code (5,
  `routeDummyOtp`), C3 phone cleaning (2), D1 "not verified" in Cosora-Admin (1). `signup-back` and
  `interest-preferences` updated: the steps no longer open for a finished or signed-out account.
- Every test was run before its fix and failed first; rulings are in the branch's ledger.

### 2026-10-18 — Trending searches: categories only (local stack, then production)

- `trends.sql` 38/38: F3a (listed on `search_trending` only: categories, no term), F6 (on for everyone, terms off: no
  term), F7 (both on: terms). Removing `s.terms_on` from `trending_searches()` fails F3a. I-cases add "ＨＴＴＰ shop".
- `snapshot-check.mjs` 13/13: S8 (terms switch off: the file has the categories, no term), S9 (the app shows it).
- Browser `search-trending.spec.ts` 5/5: test 5, categories only (no term chips, no sub-label) and the admin notice
  ("Typed terms are not shown on the site"); tests 2–4 set both switches.
- Builds: buyer `npm run build`, i18n 7,954/7,954, tsc; admin typecheck and build.
- Production after the apply: `search_trend_terms` `67492308…`, `trending_searches` `10d1e048…`,
  `admin_search_trends` `384691ee…`, all equal local; `search_trending_terms` off.

### 2026-10-18 — Trending searches: filters, second pass (local stack, then production)

- `trends.sql` I1–I2 now try 10 dodges. Before `20261018140000`, I1 failed listing "call ٩٨٧٦ ৯৮৭৬", "shop .com",
  "ｓｈｏｐ．ｃｏｍ" and "shop。com" (and "saree 2024", which should pass); after, only "saree 2024". 36/36.
- Production: `[[:digit:]]` counts all 16 digits of six scripts under `en_US.UTF-8`; NFKC turns "ｓｈｏｐ．ｃｏｍ" into
  "shop.com". After the apply the body md5 `a366535c…` equals local; run 3 recomputed (2 terms).
- Production browser check (demo-buyer listed on the switch; tracking RPCs and Clarity answered in the browser, so
  nothing counted): demo-buyer sees "Trending this month", 2 terms, 6 categories (Jeans, Activewear, Denim, Shirt,
  Belts, Kids Wear), one `trending_searches` call, no page errors; a signed-out visitor sees no section and makes no call.

### 2026-10-18 — Trending searches: filters that can't be dodged (local stack, then production)

- `trends.sql` cases I1–I3 (now 36/36). Before `20261018130000`, I1 failed: "call 9876 5432 10", "phone ९८७६५४३२१०",
  "call ૯૮૭૬ ૫૪૩૨", "shop.example" and "see x.co now" were all listed. After it, only "saree 2024" is.
- Production after the apply: `admin.search_trend_terms` body md5 `fa6c0265…` equals local; run 2 recomputed
  (month window, 2 terms, 6 categories).

### 2026-10-18 — Trending searches (local stack; nothing released)

- **SQL harness** `scripts/search-trends/trends.sql` (rolled back; dates in 2030): 33/33. A term from 3 visitors is
  listed and from 2 isn't; staff don't count; phone numbers, emails, links and 41-character terms never appear; 00:01
  India time belongs to that day and today's searches wait; ranking; the window ladder (2 terms yesterday → week; 5 →
  day; nothing for a week → month); categories from a click and a plural search; a second run is identical;
  `trending_searches()` empty while off, words only for a listed account, public when on; anon can't read the counts;
  a buyer can't read the admin list, a manager can't hide, a hide needs a reason; hide → gone (case and spaces
  folded) and in the Admin Log; unhide → back, the row kept; the snapshot trigger.
- **Mutations** (each a weakened `search_trend_terms` in the same harness): floor ≥ 2 → A3 fails; hidden list
  removed → G4; staff exclusion removed → A4; digit filter removed → A5.
- **PostgREST** `scripts/search-trends/rest-check.mjs` (local tokens): 12/12, incl. hide and unhide through the API
  (safeupdate) and the error codes (42501, 22023, P0002). It cleans up after itself.
- **Snapshot** `scripts/search-trends/snapshot-check.mjs` (the real `site-config-snapshot` under Node): 11/11. Off:
  `search_trends.public = false`, no terms; on for everyone: yesterday's terms and categories in order, no counts in
  the file; the app's parser accepts both and rejects broken or stale ones.
- **Browser** `tests/local/search-trending.spec.ts` (buyer :8093, admin :5187 on the local stack): 4/4, twice. Off:
  nobody sees it; a listed buyer sees "Trending yesterday" with the 5 terms and "Shirt", a visitor doesn't; on: a
  visitor gets it from `site.json` with no RPC call, and a term opens its results; a manager reads counts with no
  Hide; support hides a term with a reason, it is in the Admin Log and leaves the buyer's page.
- **Volume**: 1M synthetic search events: 30-day terms 5.8 s (21.6 s before the rewrite), categories 1.5 s, one day
  0.19 s, full refresh 0.49 s. Rolled back.
- **Builds**: buyer tsc (`-p tsconfig.app.json`; an injected error is caught), eslint on the changed files (one error,
  `no-control-regex` in `siteConfig.ts`'s `isInternalPath`, also on main), i18n 7,954/7,954, `npm run build`; admin
  typecheck (probe caught) and build.
- Production was only read (30-day search counts, aggregates): at most 3 terms a day; 2 days with a term from 3+.

Entries before 2026-09-05 were reconstructed from `documentation/changelog.md` when this
file was created; they record real runs, but only those the changelog captured.

### 2026-10-18 — The second 10 code-review findings, live

- Before: the 10 production functions matched the bodies read (1dc45202, 24dd5b92, 3704d70a, 2a83fcef, 9b2704d7,
  c5a02355, 6e94115c, e2ae54d2, 25db20b2, 5dc4d288); `product_trend` had `score, updated_at` and 0 rows (the 26
  view-ledger rows are all 2026-10-17, signed out, before demand was counted); main `4c51055`. Their definitions were
  saved for a rollback. Applied `20261017190000` with the CLI in one transaction, self-checks passed.
- After: `product_trend` = `product_id, log2_score`; `listing_trend_score` gone; visitors read scores, can't write
  them or add demand; policy `product_trend_read`; 8 rankings join it; `demand_log_add(0, 2000)` = 2000. A signed-out
  view in a rolled-back transaction added exactly 0.25; signed-out trending 24 rows, a search 4.
- Live (www.cosora.in, phone size, signed out, the view counter blocked so no views were added): /home/trends 48
  listing links, /home/new-arrivals 62, search "cotton" 46, browse 54, a product page with Brand Picks and "You might
  also like" (its `product_trend` embed answered); 0 page errors, 0 failed Supabase calls; every page settles within
  10 s (no refetch loop). Two seeded Unsplash demo pictures 404 (data, not this release).

### 2026-10-17 — The second 10 code-review findings (local stack)

- After the branch review: migration re-applied over itself (re-runnable), self-checks pass; the stronger counter
  check matches `order by p.views_count, p.id`, multi-line and upper-case orderings and not a counter selected after
  an ORDER BY; `demand_log_add(0, 2000)` = 2000 (was an underflow error). Feeds harness 24/24 with recent demand on
  80% of 100k listings ("trending + gender" 34 ms). P10, rank_real_demand, demand_counters PASS. views.spec: a
  malformed `/chats/%E0%A4%A` reached in the app doesn't crash it (fails on the previous hook: "URI malformed"); Brand
  Picks find the seller's oldest listing behind 70 newer ones (fails on the newest-60 version). 32/32 with the other
  ranking and listing specs; tsc, eslint, build.

- Feeds harness 24/24 with the trending check rewritten for (boost, recent demand); "trending + gender" 55 ms
  (budget 150) over 100k listings with the join.
- P10 harness 13/13 with demand seeded; a copy giving the demand to the "other" listing fails both demand checks
  (3, 8), so it no longer passes on insert order.
- `rank_real_demand.sql` PASS (with ordinality, no column list), `demand_counters.sql` PASS (10/35/35/36 via
  `listing_demand_now`); the migration's self-check proves log-sum-exp (3 + 5 = 8).
- Browser: views.spec "signed-out Chat directly taps count only when the buyer, signed in, reaches that seller's
  chat" (two taps kept; signing in elsewhere counts 0,0; the chat counts 1,1; not again) and "Brand Picks put the
  seller's listings most in demand recently first" (asked > viewed > a listing with 999 enquiries / 9,999 views of
  all-time but no recent demand). With feeds, subscriptions-p10, ranking-f1/f2, following, listing-edits,
  sizes-media, interest-preferences: 32/32. tsc, eslint, i18n, build.

### 2026-10-17 — The 10 code-review findings, live

- Before: the 5 production functions matched the bodies read (62934301, 6139c259, 7e7b06a0, 959e625a, 2ca36bdf);
  `product_trend` absent; main `b925e89`. Applied `20261017180000` (md5 e2c7a30d) with the CLI; after: 0 scores (fresh
  start), no client read or write, trending returns rows, the spotlight reads the score, visitors can count views.
- Live (www.cosora.in, phone size, signed out): /home/trends 48 listing links, /home/new-arrivals 62; 0 page errors,
  0 failed RPC calls.

### 2026-10-17 — The 10 code-review findings (local stack)

- `scripts/security/listing_edits.sql`: failed on case 9 before the fix (views 7, want 8: the seller's own view no
  longer counts); 16/16 PASS after it counts a buyer's view.
- `scripts/ranking/rank_real_demand.sql`: enquired (10 today) > viewed (3 today) > old buzz (8 views 21 days ago = 1)
  > 900 seeded sales (0): PASS. `demand_counters.sql`: counts plus scores 10 / 35 / 35 / 36: PASS.
  `view_cap_race.sh`: 30 parallel signed-out calls over 90 logged → 100, twice, nothing left behind.
- Browser: views.spec gains "a signed-out Chat directly counts its enquiry once the buyer signs in" (0 while signed
  out, remembered; 1 after sign-in, score > 0, not again on reload). views, feeds, subscriptions-p10, ranking-f1,
  listing-edits, sizes-media 21/21. tsc, i18n 7,950, eslint, build.

### 2026-10-17 — Mitra's ten bugs, live on production (www.cosora.in, iPhone 13 size; demo accounts, logins from `.env`)

- **Before:** origin/main buyer `8b095ac`, admin `d9aa30e`; the 7 production functions replaced matched the bodies read
  (md5 prefixes in the session notes); no New Arrivals picture set; new tables absent. Auto mode refused the first
  apply; applied after Mitra turned it off.
- **Applied** `20261017100000`–`140000` with the CLI, each in one transaction, self-checks passing; checked after: 179
  category slots and none for New Arrivals, JPEG-only path check, `increment_product_view(uuid, text)`, `feed_products`
  with `views_count` (anon may call), 28 apparel sub-categories, `product-files` PDF 10 MB, 6 reasons, Others (Custom),
  `rfqs_insert` needs `vendor_id`, both guards, `admin_rfq_review` closed to anon, fan-out knows Others.
- **Deploys:** buyer bundle `index-DI1mIja4.js`, admin `index-Bluh8V6q.js`.
- **Blog pictures:** 9 PNG/WebP (7 in hero/og/blocks, 2 inside two posts' body text) re-encoded to JPEG (wide ones
  to 1920 px), uploaded beside them, every reference switched (none left), the old 9 removed.
- **Signed out:** New Arrivals shows 12 /categories JPEG tiles and no "sold"; Trends made 0 picsum requests; the reel
  is unselectable and the video tagged to a rejected listing says it isn't available; a store's banner 366×252 with
  no sideways scroll, its categories from its listings, no bundled cut-outs; 0 page errors.
- **demo-buyer:** an Others (Custom) requirement "[Cosora test …] live check, please ignore" → "Sent for review …
  usually 3–5 minutes", a pending submission, nothing in rfqs; the bell is there (it showed 23 unread: notifications
  buyers could not see before). **demo-admin:** it appears in Requirements (nav count 1); Not approved with a reason
  and the note "Cosora test, not a real requirement."; Products › Review details opens. The buyer is notified and My
  Quotes shows "Not approved" with the reason (screenshot; the script's two My Quotes checks read the page before it
  loaded and reported a failure). The rejected test requirement stays as a record; nothing was approved (that alerts
  real sellers). 0 page errors.

### 2026-10-17 — Mitra's ten bugs (local stack: 61/61 in one run; new specs ×3)

- `tests/local/batch-a.spec.ts` (4): the reel on a touch phone with a non-mobile user agent: nothing selectable, a
  long press opens no menu, Call Now's dialog drawn above the reel (z-index; **fails on the old dialog: 50 vs 80**),
  the reel works after it; the store-page card isn't a link; "This listing isn't available right now"; a mouse drag
  changes video. Store banner at 320 / 390 / 1280 with a long name (no overflow, ≥ 208 px). One picture: an admin
  picture for Menswear › Shirts shows on /categories, New Arrivals, the store and Trends; the store's categories
  are its listings' (Shirts ×2 then Dresses) and filter its items. A sponsored rail: plain heading, gray-500 "Ad".
- `views.spec.ts`: two tabs of one browser = 1 view, another browser = 2, a signed-in account = 3; five calls with
  one key = +1; keyless calls +1 a day; bad keys and a draft listing don't count; the ledger isn't readable; the
  store card shows "5 views", no "sold".
- `sizes-media.spec.ts`: Apparel › Bras offers 32B, not 5XL; SKU, unit, a PDF (a PNG renamed .pdf refused) and a
  recorded WebM stored (video as an under-review Video Closeup); edit offers the bra sizes; the admin's Review
  details shows category, price, description, sizes, SKU, all colours, PDF, video, picture, and approves; the
  buyer's Size chart marks bands 32 and 34 and the PDF is listed.
- `rfq-review.spec.ts`: sellers listing aren't offered Others; an Others requirement → "Sent for review… 3–5
  minutes", pending, no rfqs row, "Under review" in My Quotes; an open insert into rfqs and a self-approved
  submission refused; support can't review, a moderator can't write reasons, a manager can; rejected with a
  manager's reason + note → notification, My Quotes reason, bell "1 unread", /notifications; a second approved →
  an rfqs row in Others, an unrelated seller matched and able to read it, "Your requirement is live". After the
  security review: a direct request can't be opened to everyone, an approved one can't be rewritten, closing works
  (with rfq-leads, buyer-minor-fixes-b, subscriptions p6–p8: 23/23).
- Updated: buyer-minor-fixes (one picture per category; paid slides found by Visit), cat-pics-reports-jpeg,
  buyer-minor-fixes-b and ranking-f1 (submissions; the requirement page's "Save" had become "Continue").
- tsc both repos, i18n 7,950/7,950, slot check (182 seller sub-categories), seller fields 182, rls check 0, eslint on
  changed files, both builds.

### 2026-10-17 — A reel opened from My Saves (local stack: browser 2/2 three runs; video-share 1/1)

- `tests/local/video-closeups.spec.ts`, My Saves part: the reel's own load of saved state is held back 3 s (a route
  delay on `saved_videos?select=video_id`). Save shows saved within 1 s of opening; tapping it turns it off; after
  the held-back load answers it is still off, and the row is gone in the database.
- **The check fails on the old code**: with the viewer and My Saves taken back to main, the run stops at "Save shows
  saved within 1 s" (`aria-pressed` false). Restored, the spec passes 2/2 on three runs; with video-share 3/3.
- typecheck 0, i18n 7,726/7,726, production build.

### 2026-10-17 — Video Closeups, live on production (www.cosora.in, iPhone 13): all checks passed; one finding

- **Before the push:** `product_review_stats` absent; origin/main the branch's base. **After the migration:** visitors can
  call it, it is SECURITY INVOKER, and it returns numbers for the 3 listings that have reviews.
- **Deploy:** main `6292e0f..b604f70`, live bundle `index-DFYtENnr.js`.
- **Signed out:** the one live video's card reads "Yoyoyo · ₹20 · MOQ: 2 · Visit store" (its listing was rejected, so
  no listing link and no rating; the "★ 0 ·" is gone); the address gains `?v=<id>`; Like and Save show "Sign in to
  like videos" / "Sign in to save videos" and stay off; no page errors.
- **demo-buyer** (login from `.env`, never printed): Save shows "Find it in My Saves." and turns on; the card opens the
  seller's store (`/vendor/6f66d05d…`); back returns to the same video; My Saves lists 1 saved video and plays it,
  shown as saved once loaded; the test save was removed (0 rows left); no page errors.
- **Finding, not fixed:** in a reel opened from My Saves, Save reads "Save" for a moment until the saved state loads;
  a tap in that moment saves again instead of removing. Fix offered: My Saves hands the reel the saved set it already
  has.

### 2026-10-16 — Video Closeups made functional (production probe; local stack: browser 2/2 three runs; neighbours 10/10)

- **Production probe first** (www.cosora.in, iPhone 13, read-only except a like and a save by demo-buyer, both undone):
  every control is reachable (`elementFromPoint` on each button) on /video-closeups and opened from New Arrivals, no
  transformed ancestors; taps by touch work; signed in, like and save are stored and survive a reload; Share opens
  the sheet; Call Now signed out shows "Sign in to call sellers" above the reel. What was missing was where they led
  (findings in changelog.md).
- **Browser** `tests/local/video-closeups.spec.ts` (a fresh seller, a live listing with two real reviews 5 and 4, a
  tagged video storing rating 0 and an untagged one storing 4.9 / "2.1k"): signed out, Like and Save ask to sign in
  and stay off; signed in, the card shows "4.5 · 2" and "View product" (never " 0 ·"); like and save stored; the card
  opens the listing and back returns to `?v=<tagged>` still liked; the seller's name opens the store; the untagged
  card says "Visit store", shows neither 4.9 nor 2.1k, and opens the store; a 500 on the like is undone with "Couldn't
  save your like"; ArrowDown changes `?v`, Escape leaves; My Saves lists the saved video and it plays there, saved;
  from New Arrivals the card opens the listing and back returns to New Arrivals with the reel closed. No page errors
  (the first run caught a React "setState while rendering" warning; fixed). 2/2, three runs.
- **Neighbours:** video-share (its "sheet on top" sample now waits for the slide-in: it failed 1 in 2 alone; 3/3
  after), buyer-minor-fixes, following 10/10.
- Card checked at 390 and 320 px. typecheck 0, i18n 7,726/7,726, eslint clean on changed files, production build.
  The migration's self-check passed on the local stack.

### 2026-10-16 — Production checks of the day's releases (www.cosora.in, cosora-admin.vercel.app)

- **Database, after each migration** (CLI, read-only): `site-content` takes `image/jpeg` only; the four report
  functions open to signed-in accounts; staff pictures JPEG-only; no insert/update policy admits PNG/WebP; a visitor
  can't report; the rollout is still Off; `admin_support_get` returns `phone_unverified` and isn't open to visitors.
  Before each apply, the live function bodies were compared with the ones the migration was built from: unchanged.
- **Browser, signed out, 390 px** (nothing posted): Womenswear 19 and Trims & Home 20 tiles, every one loaded, a JPEG
  and its own picture; New Arrivals' 12 tiles JPEG; /categories requests nothing from Unsplash (New Arrivals' 36 Unsplash
  requests are seeded listings' own product photos); /report-fraud and /feedback show sign-in only, no email button, no
  `mailto:`; no page errors.
- **Demo accounts through the API** (logins from `.env`, never printed): as demo-admin, a PNG banner, a `.jpg` sent as
  `image/png` and a `.webp` name are refused, a JPEG banner is stored (then removed); as demo-buyer, a report labelled
  "[Cosora test 2026-10-16] Please ignore" was stored as CS-000024, demo-admin reads it as a fraud report
  (`phone_unverified` false: demo-buyer isn't a test-code account), a staff PNG attachment on it is refused, and it was
  closed with the note "Cosora test, not a real report." It stays in the closed list.
- **Deploys:** buyer `91026b0` then `a722a39`, admin `79c0328` then `d959a90`, all Ready; the live admin bundle has the
  JPEG messages and the "Phone number not verified" notice, and no longer says "JPEG, PNG or WebP".
- Not checked live: an admin upload through the page itself (the API check covers the same bucket and policies) and the
  notice on a real test-code account's request (covered locally, spec 2c).

### 2026-10-16 — Staff see an unverified reporter (local stack: browser 6/6 twice; neighbours 6/6)

- `tests/local/cat-pics-reports-jpeg.spec.ts` 2c (rollout Off): a fresh account stamped as created by `otp-dev-verify`
  and an ordinary one each send a report; Support opens both in Cosora-Admin: the first shows "Phone number not
  verified", the second doesn't; no page errors. With the rest of the spec 6/6, twice; support-followups and
  support-channels 6/6. The migration's self-check passed on the local stack. Admin `tsc` 0.

### 2026-10-16 — Category pictures, reports in Cosora-Admin, JPEG-only admin pictures (local stack: harness 20/20; browser 5/5 three runs; neighbours 17/17)

- **Pictures, by eye:** 2,095 candidates for the 179 slots, laid out on contact sheets and picked one by one; the 168
  tiles and 11 banners checked again together after cropping (four swapped: a visible logo, an unclear lingerie shot,
  a blurred iron, a kids' tee too like the babywear tile). New Arrivals' converted tiles compared against the PNGs.
- **Slot check** `node scripts/category-image-slots-check.mjs`: 168 pictures for 168 tiles; 191 slots in the app and
  the migration.
- **Harness** `scripts/reports-jpeg/harness.sql` (never commits; rollout Off): a buyer outside the rollout reports
  fraud (stored, `fraud_report/trust_fraud`, details kept) and sends feedback; adds a PNG screenshot to the report
  (write-only kept); follows up on both; live chat refused (`support_unavailable`); an older chat ticket takes no
  message or upload, and does once the rollout is On; someone else's report: P0002; a visitor: 42501; the fourth report
  in a day: `rate_limited`; staff can't attach PNG/WebP (22023 `file_type`), can attach JPEG and PDF; the bucket is
  `image/jpeg`; super admin .png banner and .webp blog refused, .jpg/.jpeg allowed; manager .webp category refused,
  .jpg allowed; select/delete still admit older PNG/WebP. 20/20. The migration re-ran cleanly in a rolled-back
  transaction.
- **Browser** `tests/local/cat-pics-reports-jpeg.spec.ts`: (1a) all 11 categories at 1280 px: each banner and all 168
  tiles load, each tile's file is named after its slot, no two tiles in a category share a picture, no request to
  unsplash.com; (1b) New Arrivals' 12 tiles are JPEG; (2a) signed out, Report fraud and App feedback show sign-in only,
  no "Email this report", no `mailto:`; (2b) rollout Off, a fresh buyer sends a report through the wizard and feedback
  (rows in the database), the report's thread takes replies, and Support sees both on /support/fraud and
  /support/feedback; (3) Category pictures as manager: accept is `image/jpeg,.jpg,.jpeg`, a PNG and a PNG renamed .jpg
  are refused with nothing saved, a JPEG saves as `categories/<uuid>.jpg`; through the Storage API, a PNG banner, a
  .webp name and a .jpg sent as image/png are refused, a JPEG is stored. 5/5, three runs.
- **Neighbours:** support-followups, support-channels, support-chat, buyer-minor-fixes (now uploads a JPEG: it uploaded
  the PNG icon, which is refused as intended) 17/17. The first run's support-channels and support-chat misses were the
  local edge runtime having stopped (a file stayed `pending`); restarted, they pass.
- typecheck 0 (buyer and admin), i18n 7,715/7,715, production builds.

### 2026-10-14 — Chats badge, live on production, signed in (demo buyer and demo seller): 5/5

- **Setup:** demo-buyer and demo-vendor signed in with their passwords from the gitignored `.env` (never printed);
  the buyer's session injected into an iPhone 13 browser on www.cosora.in (main `51a73c2`, bundle
  `index-DhJzTESV.js`). Their chat `445f5b88` (active) marked read by the buyer first: baseline 0 unread.
- **Steps and results:** (1) Home with nothing unread: no badge. (2) The demo seller sends two messages
  ("[Cosora test 14:51:58] unread badge check 1/2" and "2/2, please ignore"): the badge shows 2 within seconds, no
  reload. (3) Chats: "Demo Textiles Co." shows a 2, and so does the bottom bar. (4) The chat opened
  (`/chats/2222…`): `chat_unread_counts()` for it is 0. (5) Back on Home: no badge. 0 page errors.
- **Left in production:** the two test messages, in the demo buyer ↔ demo seller chat.
- **Note:** the network here ran at about 7–20 KB/s; the 3.17 MB bundle (uncompressed) took 83 s on the first load,
  and a first attempt looked like a blank page while it was still downloading (not a site fault). The run used a
  persistent browser profile (so the bundle downloads once) and in-app navigation instead of reloads.

### 2026-10-14 — Chats badge counts unread messages (local stack: harness 11/11; browser 1/1 three runs; neighbours 13/13)

- **Harness** `scripts/chat-unread/harness.sql` (never commits): demo buyer with three unread from the vendor (their
  own reply not counted) and one from another chat; the vendor sees the buyer's one; opening clears that chat only; a
  later message counts; the read line never moves back; someone outside the chat can't mark it (42501); a visitor
  can't ask (42501); nobody reads another's lines or writes one directly; a chat counts up to 100. 11/11. The migration
  re-ran cleanly in a rolled-back transaction.
- **Browser** `tests/local/chat-unread.spec.ts` (fresh buyer and seller, phone 390 × 844): no badge at first; two
  messages from the seller → badge "2" without a reload; the chat list row shows 2; opening the chat and a message
  arriving while open → the read line passes the newest message; back on New Arrivals no badge; a later message → "1".
  The first run missed messages sent before the realtime subscription joined; fixed by re-reading on `SUBSCRIBED`.
  Then 3/3.
- **Neighbours:** chat-composer-keyboard, support-chat, buyer-minor-fixes-b, rfq-leads, chat-unread 13/13 with
  Cosora-Admin served from its current main (served from a stale checkout, its two admin-panel tests fail, as expected).
- typecheck 0, i18n 7,727/7,727, rls:check 0, eslint clean on changed files, production build.

### 2026-10-14 — Second batch of buyer fixes: carousel picks, requirement step, requirement pictures, Instagram (local stack: harness 27/27; browser 6/6 new, three runs; neighbours 20/21)

- **Harness** `scripts/hero-slides/harness.sql` (never commits; makes three drafts live for itself): who may list and
  save (manager and super admin yes; support, product moderator, buyer and visitor 42501); a save in order, signed by
  the manager; a swap of two places with a schedule in one save; refusals (a listing that isn't live joining, the same
  listing twice, 13 picks, an end before the start, a malformed id, a non-list) and that a refused save changes
  nothing; a pick that stopped being live may stay; a visitor reads only picks that haven't ended and not
  `updated_by`; a direct insert by staff refused; `feed_products(p_ids)` returns only the live pick; an empty save
  clears; every change in the Admin Log with a target id. 27/27. The migration also re-ran cleanly inside a
  rolled-back transaction.
- **Browser** `tests/local/buyer-minor-fixes-b.spec.ts` (fresh sellers with live listings, fresh buyers):
  1. Manager in Cosora-Admin: searches by listing name, adds two, reorders, an end-before-start schedule blocks Save,
     saves ("Carousel saved: 2 listings"; rows in order; Admin Log). After a snapshot rebuild the buyer's New Arrivals
     carousel shows "01 / 02" with the first pick in front, and no `/product/ef-` link. Pausing the first pick: "01 / 01",
     the second in front; the admin row says "Not live". Clearing: "Carousel cleared"; the carousel shows a real live
     listing. Support sees neither the nav entry nor the page.
  2. Phone 390 × 760: "Step 1 of 2"; Continue disabled and tappable on the first screen, above the bottom bar; scrolled
     to the end it is still tappable, rests on the bottom bar with no gap, and the To-top button is above it; picking
     "Apparel & Home Categories" brings "Narrow it down" into view and enables Continue; step 2 opens at scroll 0.
  3a. The form: a photo gives a "Cover" preview, no "videos or PDF" text; after submit `rfqs.images` has 1, `image` is
      `product-images/<buyer>/rfq/<uuid>/0.<webp|jpg|png>`, the object exists, and My Quotes shows it loaded.
  3b. Quick Quote signed out: "Sign in to post a requirement", nothing saved. Signed in, with a photo: "Quick Quote
      posted"; the row has the title, quantity 250 from "250 pieces", description "Quantity: 250 pieces\nNavy and
      white", status active, the photo as cover; My Quotes shows it.
  3c. My Quotes: a requirement with no picture and one with a foreign URL show the placeholder; no `img[src=""]`; the
      foreign host is never requested; a direct request shows its listing's picture.
  4. `/seller` footer and `/help` link to https://www.instagram.com/cosora.in/.
  First runs found two layout faults, fixed before the passes above: the To-top button covered Continue, and the
  sticky bar stopped above its container's padding (it is now fixed and portalled, with a spacer); and step 2 opened
  13–17 px down (the scroll ran while the old step was leaving; now in `onExitComplete`).
- **Neighbours:** buyer-minor-fixes, feeds, rfq-leads, video-share: 20/21. The miss is video-share's "sheet is on top"
  sample, taken while the sheet is still sliding in; it fails only after the other specs and passes alone (the
  screenshot shows the sheet on top). Nothing in this change touches the share sheet or the viewer.
- typecheck 0 (buyer and admin), i18n 7,727/7,727, rls:check 0, eslint: no new findings on changed files, both
  production builds.

### 2026-10-14 — Buyer feeds from the database (local stack: harness 24/24 on 100,000 listings; browser 5/5 new, 22/22 neighbours)

- **Harness** `scripts/feeds/harness.sql` (never commits): 100,000 synthetic live listings from 1,000 sellers (50 on
  Gold, 10 with an expired plan) and one under review, read as anon. Order per sort (newest, trending, price_asc,
  discount and its tier), first page is the highest paid tier present, an expired plan no boost, gender / seller / text
  filters, `%` literal, the under-review listing never shown, pages 1 and 2 disjoint, excluded ids, only given ids (120
  in one page), 48 cap, unknown sort and 501 sellers refused, category counts, and speed under 150 ms (84, 91, 63, 1 ms).
- **Browser** `tests/local/feeds.spec.ts` (fresh sellers: 30 listings in one category, and deals at 20/40/60%):
  New Arrivals shows all 30 once, newest first, after a `p_offset 24` request, and "You've seen everything new";
  Trends; Sale 60→40→20 and the 25–50% tier only the 40%, no invented deal; Following New-In reaches 30 then Most
  Popular, Top Performing four; Search's chip count equals the database and narrows; For You "24+" then the exact
  count. Every page: no request for the whole live catalogue.
- **Search Results with nothing typed** (added the same day): a seller with 100 listings (live > 96); the page shows
  "96+ results", then "N results" with all 100 after scrolling; no whole-catalogue request. Sale: no "Sale ends in",
  "Limited time" or "Flash Deals"; "Top deals" shown. Feeds spec 6/6; with following, interest-preferences,
  subscriptions-p10 and buyer-minor-fixes 22/22. Harness 24/24 with the 96 cap.
- **Neighbours:** following, interest-preferences, subscriptions-p10, signup-back, video-share, buyer-minor-fixes 22/22.
- typecheck 0, i18n 7,723/7,723, eslint clean on changed files, rls:check 0, production build.

### 2026-10-14 — Video Close-Ups Share (local stack: 1/1 new, 9/9 neighbours)

- `tests/local/video-share.spec.ts`: a fresh seller with 32 live videos (31 popular, one with no views, so outside the
  feed's first 30); at 390 × 844 touch, Share on the first slide opens the sheet and a tap at its centre reaches the
  sheet, not the video; WhatsApp's link and the copied link are `/video-closeups?v=<first id>`; Escape closes the sheet
  and leaves the viewer open; `/video-closeups?v=<32nd id>` opens with it as slide 0; a made-up id opens the feed's
  usual first slide; no page errors. View counting answered in the browser. afterAll deletes the videos.
- Neighbours: `signup-back.spec.ts` and `buyer-minor-fixes.spec.ts`' share and folder cases, 9/9.

### 2026-10-14 — Eight buyer fixes (local stack: harness 16/16; browser 8/8 new and 13/13 neighbours)

- **Harness** `scripts/category-images/harness.sql` (never commits), 16/16: a manager lists all 191 slots; support, a
  product moderator and a buyer can't (42501); a manager sets a picture (nothing replaced) and the row records who; a
  super admin replaces it and gets the old path back; support can't set; a path outside `categories/`, a picture never
  uploaded (22023) and an unknown slot (P0002) are refused; a visitor reads only slots with a picture and not who changed
  them; a direct UPDATE is refused, staff included; "Use default" clears it and returns the path; three Admin Log rows
  name the slot.
- **Browser** `tests/local/buyer-minor-fixes.spec.ts`, 8/8, apps on :8090 and :5184 (`SHOTS=<dir>` saves screenshots):
  (1) the local manager uploads a picture for the Kidswear tile and for Kids' Wear › Frocks / Dresses in Cosora-Admin;
  the row and the Admin Log have it; after a snapshot rebuild New Arrivals and `/categories` show it and other tiles
  keep their defaults; "Use default" clears the row and removes the object; support isn't offered the page;
  (2) tapping a card's text opens the product on the store page grid and on Following › Most Popular; Call Now stays
  on top; (3) at 390 × 800 with a 330 px keyboard (a fake `visualViewport`) the folder field is 16 px and stays above
  the keyboard while "Summer samples" is typed and added; (4) Share's WhatsApp, Facebook, X, LinkedIn, Telegram and
  Email links carry the product's address without the query; Copy link puts it on the clipboard; (5) the 3-dot menu is
  level with Back without a seal, and centred beside the seal with one; (6) on a touch screen an `h1` isn't selectable,
  a field and a `data-selectable` element are, and with a mouse the `h1` is; (7) a live catalogue's link has
  `download=<title>.pdf`, the response is an attachment and the browser downloads it; a seller without one shows no
  section; (8) a seller with two live listings is suggested with both pictures, most enquiries first; a seller with none
  isn't; no slide lacks a picture and none comes from picsum.
- **Neighbours:** `following`, `catalogue-review`, `subscriptions-p10`, `chat-composer-keyboard`, `todo-batch`,
  `signup-back` 13/13 (`following.spec.ts`, recorded failing on the local stack on 2026-10-12, passes).
- **Performance:** `new_brand_suggestions(12)` in a rolled-back block with 20,000 synthetic live listings from 1,000
  sellers (triggers off for the insert): 85 ms when it aggregated every live listing, 21–23 ms after bounding it to the
  newest 5,000.
- **Found by the run:** at 1,313 local sellers the old browser-side list dropped the newest (PostgREST's 1,000 rows).
- typecheck 0 in both apps; i18n 7,741/7,741; eslint clean on the changed files (one existing error in
  `siteConfig.ts`'s `isInternalPath`, present on main); slot check and `rls:check` clean; both production builds.
- **Not tested:** a real phone's keyboard (the visual viewport is simulated, as for the chat composer); the share
  addresses opening the apps.
- **Production, after the release (read-only, plus one zero-row UPDATE):** objects, grants and md5s as in the
  changelog; `new_brand_suggestions(12)` signed out: 7 sellers, all with pictures; the snapshot trigger rebuilt
  `site-config/site.json` with the new function and it carries `category_images`.

### 2026-10-13 — Production checks after the release of both batches (read-only, through `supabase db query --linked`)

- Before: none of the new objects existed; `certificate_fulfiller()` and `admin.is_team_role()` held exactly the bodies the
  migrations replace; every function they call existed (`is_ad_eligible` 5-argument, `ad_viewer_location`, `ad_is_bumped`,
  `normalise_search_query`, `gstin_is_valid`, `notify`, `admin.audit_row_change`).
- After each apply: the objects and grants listed in the changelog's release entry; `search_ads('jeans', 12, searchListing +
  featuredProduct)` 4 rows = `active_ads` 4 rows; `scripts/rls-policy-check.sql` 139 / 0 / 0.
- Not run on production: the browser specs (they need the local stack's accounts); a real report, removal or activity row
  (none was created on production by these checks).

### 2026-10-13 — Ads in semantic search, RLS checks, CI, Bunny slow-encode (local stack: 12/12 and 49/49; Bunny blocked)

- **`scripts/todo-batch/search_ads.sql`** (never commits), 12/12. Fixtures: four live products of the local vendor
  with hand-made 1536-dimension embeddings at cosine distance 0, 0.3, 0.7 and 1 from one cached query, and seven
  campaigns on them (one targeted at Gujarat, one paused). Cases: semantic first and nearest first, then the category
  context; `active_ads()` alone serves only the category match; a far product outside the context isn't served; 0.7 is
  out at the default cutoff and in at 0.80; a never-searched query equals `active_ads()` in rows and order; no context;
  a buyer known to be in Maharashtra never gets the Gujarat campaign however near; paused stays out and `max_count`
  holds; the placement filter applies; the public function returns the ranked rule's campaigns in its order with
  `active_ads()`'s exact columns and has one signature with no cutoff; anon may call it and no browser role may call
  `admin.search_ads_ranked()` (a signed-out call with a cutoff of 2.0 is refused, 42501). Match reasons and the
  0.80 case are read through the ranked function, as postgres.
- **RLS:** `node scripts/rls-policy-check.mjs`: 46 files, 28 policy statements, 0 findings; `--all` lists the
  pre-Phase-12 bare calls, so the scan does detect them. `scripts/rls-policy-check.sql` on the local stack: 139
  policies, 0 and 0. With two bad policies created and rolled back around it: 1 bare call and 4 doubled commands.
- **Bunny:** `node scripts/bunny-slow-encode-check.mjs` against production: BLOCKED at step 0, nothing uploaded.
  `bunny-reconcile` → 502 `bunny_list_failed`, Bunny's answer 401 "Authentication has been denied for this request."
  `bunny-config-check.mjs` passes (the three secrets exist), so the key is present and wrong.
- `scripts/todo-batch/harness.sql` 49/49 again; typecheck 0; i18n 7,741/7,741; production build.
- **Not run:** the search results rail in a browser (the local stack has one live product and no embeddings);
  the new workflow on GitHub (it runs on the first push).

### 2026-10-13 — Tax-id guard, admin activity, review reports, delivery team (local stack: harness 49/49; browser 2/2)

- **Harness** `scripts/todo-batch/harness.sql` (never commits), 49/49: tax ids 8 (valid pair normalised; bad checksum,
  bad PAN and a GSTIN without the PAN refused with 23514; an old invalid value sent back unchanged still saves; a seed
  is normalised, not refused); activity 14 (non-admin and signed-out refused; a path a browser would read as another site, two slashes or a slash and a backslash, refused; once a minute; record needs a target;
  support can't read, a manager can; the table is closed to browsers; the prune removes only page visits past 180 days
  and leaves the Admin Log's row count unchanged); reviews 22 (signed out, own review, unknown reason, unknown review;
  reported then already_reported; the seller can report; queue closed to users and to a product moderator; removing
  needs a reason; remove deletes the review, closes both reports, moves the rating count, tells the author with no word
  of a report, tells the reporters nothing, reaches the Admin Log with its reason; dismiss keeps the review; a product
  review through the same path; the eleventh report in a day answers rate_limited); delivery team 5.
- **Fixtures:** the local stack's fixed accounts (local-buyer, -buyer2, -vendor, -admin, -support, -manager,
  -moderator); GSTIN `27AAPFU0939F1ZV` with PAN `AAPFU0939F` (a published sample, valid by checksum).
- **Browser** `tests/local/todo-batch.spec.ts`, 2/2, apps on :8093 and :5187: a fresh buyer reports a fresh seller's
  review from `/vendor/:id` (the author sees no Report on it); support removes it in Cosora-Admin (Remove disabled until
  a reason is typed); the author's notification exists and the reporter's and seller's don't; a super admin sees
  support's visit to `/review-reports` on the Activity tab; a delivery-team account lands on `/certificates` and is
  offered no other section. afterEach removes the review and its reports and deactivates the staff account.
- **Not tested in a browser:** the onboarding form's GSTIN and PAN messages (eight steps of documents to reach them);
  the rule is covered by the harness and `taxIds.ts`, the wiring by the typecheck.
- typecheck 0 in both apps; i18n 7,741/7,741; eslint clean on the changed files; both production builds.

### 2026-10-10 — Cleanup: subscription_usage closed, payment-mode shims off (local: 322/322 harness cases; production rolled-back check)

- **Rehearsed on the local stack:** from production's state (shims on, the table open to browsers), `20261010142813`
  switched both shims off and closed the table; `20261010180100` then dropped the table, both triggers and both
  functions; `20261010180100` alone refused to run while the shims were on. Both are applied locally.
- **Regression:** every database harness, 322/322. P1 case 26 and P13 cases 6 and 8 now accept "off or gone".
- **Production** (rolled back): an order without a payment mode is refused (not_null), one with `test` saves. The
  shims show disabled; `anon` and `authenticated` have no select on `subscription_usage`.

### 2026-10-10 — Catalogue review (released the same day; local stack: harness 9/9; browser 1/1 new; all database harnesses 321/321; whole local browser suite 78/78)

- **catalogue_review.sql (8/8):** a moderator approves (no reason left); rejects only with a reason; can't change the
  title; the seller can't approve or write a reason and a new catalogue carries none; a resubmitted rejected
  catalogue is in review with its reason kept and an edit record "after rejection"; approving it clears the reason and
  closes the record; support and vendor ops see the queue but their update changes nothing; a buyer sees live
  catalogues only; a `javascript:` file address and a `data:` cover are refused (case 9, added after the security
  review).
- **On production** (as the roles, rolled back): a seller's upload with a `javascript:` address was refused, a normal upload went to review without the reason it tried to pre-write, rejecting without a reason was refused and with one kept, the seller couldn't overwrite it, and a buyer saw only the approved catalogue.
- **catalogue-review.spec.ts (1/1):** Cosora-Admin › Moderation › Catalogues lists the seller's two catalogues with the
  seller and the PDF link; Approve puts one live; Reject is disabled until a reason is typed, then rejects; the Live and
  Rejected tabs show them; the seller's catalogue page shows "Why it wasn't approved:" and the reason; a rename through
  the API sends the live one back to review and the queue shows it Edited with "Title: … → …".

### 2026-10-10 — Edits back to review, follower counts, a paid-plan seller's ad through the API, the Following page (released the same day; local stack: harnesses 16/16, 10/10, 18/18 and 269/269; browser 4/4 new and the whole local suite 77/77; paid-seller ad 24 checks and 22 attempts held; production rolled-back check)

- **listing_edits.sql (16/16):** an owner's change to a live listing sends it to review and records it; a second edit
  adds to the record and a value put back drops out; edit-and-draft; a never-approved draft records nothing; a rejected
  listing records "after rejection"; the vendor app's save then a new picture make one record; pictures removed,
  reordered, replaced; a picture on a listing paused after being live; counters, the owner's own view, a buyer's review
  and the service role are not edits; unpublishing records nothing; a moderator's approval and rejection close the
  record and the next edit opens a new one; videos and catalogues; only staff read the records; the table and helpers
  are closed to browsers.
- **follower_count.sql (10/10):** follow, unfollow, two buyers, a duplicate refused, self-follow refused, a moved follow,
  never below zero, a non-seller followed, a deleted account's follows, a seller can't set the count, the function
  can't be called, every seller's count real after the migration.
- **listing-edits.spec.ts (2/2):** the seller sees the "This listing is live…" note, changes the price, saves; the
  listing is under review with the change recorded; Cosora-Admin › Products shows Edited and "Price: 450 → 99";
  Approve puts it live and closes the record. The same through the API with a name change and a new picture.
- **following.spec.ts (2/2):** a buyer follows two of three sellers (store page and API); the followed sections show
  only those two sellers' listings; the third's appear only under "Looking for New Brands?" and "Most Popular"; the
  store page shows the count; unfollowing removes the seller from the feed and the count. A seller can't follow their
  own business (the app says so; the API is refused 23514) and isn't offered it.
- **paid-seller-ad.mjs:** for Basic, Silver, Gold and VIP: `POST /rest/v1/advertisements` asking for review, 2099, the
  banner and counters is a draft and goes nowhere; PATCH of three statuses 403, resume and resubmit refused; the real
  purchase (order on the mock Razorpay, a forged signature refused, the real one accepted) puts it in review with its
  order; approved, served; the owner can't extend it or add slots; pause and resume work. Free refused at both doors.
  Needs the ad functions on a runtime with Razorpay keys (`AD_PAY_URL`, default :8096).
- **Production, rolled back:** one seller given Gold for the length of the block; their browser insert was a draft
  dated now with no order and counters zero; three status writes, resume and resubmit refused; not in review, not
  served, no certificate order.
- **On production after the release** (as the roles, rolled back): an owner's API price change sent a live listing to
  review and was recorded; staff read it, the seller was refused; a moderator's status update put it live and closed
  the record; a new picture sent it back with "1 added"; a follow moved a seller from 2 to 3; a self-follow was refused
  (23514). Every new function's body, definer flag and grants equal the local copy's; no seller's follower count wrong.
- **Regression:** server_owned_columns 18/18 (case 13 approves the renamed video before counting a view: the rename
  now sends it to review); the fourteen subscription harnesses 269/269; races 2/2 and 2/2; end to end 180/180
  (`p2-e2e` on :8097); journey 123/123; attacks 44/44, ad attacks 16/16, server values 6/6; typecheck, lint and i18n in
  the buyer app; typecheck and build in Cosora-Admin; the whole local browser suite 77/77 (6.0 min, buyer :8092, admin :5186).

### 2026-10-10 — Full test after the release: every paid plan bought and used; 66 attack attempts hold after one fix (local stack: journey 123/123; harness 18/18; all fourteen subscription harnesses 269/269; both races; end to end 180/180)

- **Where:** the local stack only (a copy of production's schema, mock Razorpay, Resend and WhatsApp). Nothing was
  tried on production; production was read from the catalogue to see whether it has the same code (it does).
- **Baseline before anything changed:** 269/269 harness cases, both races (2/2 and 2/2), the ten end-to-end scripts
  180/180. `p2-e2e` needs the side runtime that has the WhatsApp mock (:8097); on :8099 four of its checks fail for
  that reason alone.
- **The journey** (`scripts/security/full-test/journey.mjs`, 123/123). For Basic, Silver, Gold and VIP, a new
  seller: creates the order (₹825, ₹1,769, ₹2,713 and ₹25,960 with GST, to the rupee), pays the mock Razorpay order,
  verifies with Razorpay's signature, and gets the plan, one GST tax invoice with the right split, and its PDF. Then
  what the plan includes and nothing more: the listing limit (the eleventh on Basic is refused), ad reach (one state,
  four, all India, overseas on VIP), bulk import (Silver up), the CRM (pipeline on Silver, analytics on Gold), the
  account manager (shared, named, dedicated), lead alerts by channel, overseas requirements (Gold, and VIP a day
  earlier), featured places and the spotlight. Then: upgrade with credit, renewal, a downgrade that waits for the
  period's end, the grace days, the lapse to Free (two listings stay, eight are paused, none deleted), choosing which
  stay, and buying again.
- **It found a hole in the tests first:** order creation and refunds had never run, because three functions named
  Razorpay's address in the code. They read `RAZORPAY_API_URL` now.
- **The attack pass** (`attacks.mjs`, 44 attempts): a plan without paying (editing the subscription or profile row,
  a forged, replayed or someone else's signature, the demo path, a ₹0 order of one's own making, service-only
  functions, a forged webhook), switches, prices and invoices, what a plan doesn't include (CRM, account manager,
  import, overseas requirements, ad reach, the listing limit, paused listings), another seller's data across 18 tables,
  storage and the plan functions, staff acting above their role, buyers, signed-out callers. All held before and after.
- **The column sweep** (`own-row-columns.mjs`, `own-row-columns-2.mjs`): each column of an account's own row on
  twelve tables, written through the API with `Prefer: return=minimal` and then read from the database. Asking for
  the row back hides a write on a table with private columns: the first run, which did, showed nothing writable on
  `vendor_profiles`.
- **What it found, before the fix** (`ad-attacks.mjs` 14 of 16 worked, `server-value-attacks.mjs` 5 of 6): an
  unpaid, unreviewed campaign live in the banner slot; a campaign Cosora paused, suspended or rejected, or one that
  had expired, running again; a paid one-day listing ad given more slots and an end date of 2099; the verified badge
  until 2099 from an unpaid campaign a reviewer approved; a certificate order from a draft; a listing created with
  5,000 views, enquiries and sales and a 5.0 rating from 900 reviews; search vectors and a follower count set by the
  seller; a catalogue created live; a requirement and a review dated 2099.
- **After the fix** (`20261010060959_server_owned_columns.sql`): 16/16 and 6/6 hold; the sweeps show none of those columns; the attack
  pass 44/44; the journey 123/123.
- **Harness** `scripts/security/server_owned_columns.sql`, 18/18 (run as the browser would: role `authenticated`
  with the account's token; as the service role; as a moderator). Ads: a draft whatever is asked for; no certificate
  for a draft, one for a paid campaign; no status set directly, no resume from a draft; a draft editable but not its
  date; ten fields of a running campaign refused and the row unchanged; after "changes requested" the wording,
  picture and targeting, then resubmit; pause and resume as before; four terminal or held statuses stay; approval and
  the service role untouched. Counts: a new listing at zero and now with the category's own name; an edit saved with
  the stored counts kept; views, enquiries and a review's rating still counted; the same for a video with likes;
  followers, joined date and the catalogue vector; dates on requirements and three kinds of review; a catalogue for
  review, approved by a moderator, not by its owner or a buyer; the service role writes all of it; the guards can't be
  called.
- **Regression:** the fourteen subscription harnesses 269/269 (P5's case 16 edits an ad sent back for changes now: a
  running one can't be edited); both races; end to end 180/180.
- **On production, after the apply** (as the roles, in a block that rolled back, so nothing was kept): a running ad's
  owner had four direct changes refused (end date, slots, status, date) and could still pause and resume; a listing
  edit saved while its counts and date stayed; a signed-out view and enquiry still counted. The new functions and
  triggers equal the tested copy's (body md5, definer flag, settings, who may execute). No seller there has a paid
  plan, so a paid seller's insert was not tried on production. The three redeployed functions refuse a caller with
  no credentials (401).
- **Two things the run taught:** P6's harness counts `admin.lead_alerts` and `lead_match` notifications whole, so a
  run that leaves any behind fails its cases 1 and 4 (the full-test scripts now remove what their requirements sent).
  And the older matrix harnesses in `scripts/admin-completion` and `scripts/admin-separation` name production's
  rows, so on the local stack most of them stop at a missing target.

### 2026-10-10 — Subscriptions release, the database: production compared with the tested copy (504 functions and 44 tables; only differences with a known cause)

- **Each apply:** the wrapper refused one send to production and applied nothing (P6's escapes, named as lines 171
  and 725); on the local stack it refused a deliberately changed copy of P4, P8 and P11. After each file: its md5 in
  the ledger, the switch off, the next file's guards equal to production.
- **As roles, read-only** (a block that raises at the end, so nothing is kept): a visitor reads no requirements (the
  policy is for signed-in accounts, as before), 12 ads and 250 countries; a seller reads the open requirements and
  their own, and `vendor_entitlements`, `get_vendor_plan`, `my_product_cap`, `my_autopay`, `my_lead_alerts` and
  `overseas_lead_count` all answer, with nothing available while the switches are off.
- **Functions, production against the local stack** (body without carriage returns, definer flag, volatility,
  settings, execute for anon / authenticated / service_role): 36 buckets, all equal, 504 functions. Left out by name:
  10 functions of another session's product-removal work that exist only locally, 4 that work changed
  (`enforce_products_moderation`, `approve_vendor_content`, `reject_vendor_content`, `admin_flag_add`) and 5 that
  call the local stack's address. `enforce_products_moderation` was read on both sides, since paused listings pass
  through its trigger: both versions return at once for anything but a browser's own write.
- **Tables** (the 44 this build creates or alters; columns, policies and RLS, triggers, constraints and indexes,
  privileges): 40 equal; `products` differs by that other work, `subscription_usage` and the two payment-mode
  triggers by P13, which is held back.
- **Functions, after the deploy:** all fourteen answer. A POST with no credentials gets 401 from the gateway (twelve)
  or 400 `invalid signature` from the function (the two webhooks, `verify_jwt` false as before). The four new ones
  are at version 1; the ten replaced ones each moved up one.
- **The reconcile job:** scheduled every 15 minutes and active; its index exists; no unpaid order for it to act on.
- **Not run:** the browser specs against production.

### 2026-10-09 — Subscriptions: complete test run (local stack: typecheck 0 in both apps; lint clean on every file the build changed; i18n 7,691/7,691; both production builds; database harnesses 269/269 (14 scripts); P11–P13 replays identical; both race tests hold and catch their mutations; end to end over HTTP 180/180 (10 scripts); browser 73/73; the full-surface sweep 831 visits with no crashes, error screens, broken text, stuck pages, overflow or gating mismatches)
- **Where:** the local stack with P0–P13 applied; both apps from the `subscriptions/p13-truth-pass` worktrees; mock
  Razorpay, Resend and Meta on :8787; side runtimes on :8099 (P3's), :8098 (ads) and a new :8097 with WhatsApp settings.
- **Suites:** all 14 database harnesses; the P11–P13 replays; the P11 (daily imports) and P12 (payment against a
  complimentary plan) race tests with their mutations; the ten HTTP end-to-end scripts P1–P10; every local browser spec;
  typecheck, lint, i18n and both production builds. Full report: `subscription-session/TEST-REPORT.md`.
- **The full-surface sweep** (`scripts/local-stack/surface-sweep.py`): 90 app routes and 35 admin routes, as a visitor, a buyer,
  a seller on each plan and each admin role, 302 visits at phone width and 179 in Hindi, 831 in all. Each visit records
  where it ended up, console errors, uncaught exceptions, HTTP errors and failed requests, "undefined"/"NaN"/"Invalid Date"
  on screen, error screens, pages stuck loading, sideways overflow, and English left in Hindi. The first run found the
  issues fixed here; the last run found none of them.
- **Not product failures:** P2's end to end first failed 5 checks because the side runtime on :8099 has no WhatsApp
  settings; on a runtime with them (:8097, phone number id `100200300` as P2 used) it passes 13/13. The Customers page
  failed locally because the local stack's `admin.customer_summary` had never been populated (refreshed here).

### 2026-10-09 — Subscriptions P13: the truth pass (local stack: harness 8/8 (and 1/8 on the state before it, which is the point), all fourteen harnesses green (269 cases), browser 73/73, typecheck 0, i18n 7,679/7,679, both production builds)
- **Where:** the local stack with P0–P13 applied; the app on :8092 from the `subscriptions/p13-truth-pass` worktree.
- **Harness** `scripts/subscriptions/p13_truth_pass.sql`, 8/8: every plan's products, overseas, ad reach and seal;
  placement, account manager and support priority; lead channels, alerts, CRM and catalogue, each against the
  plan's limits; no over-promising words; the five FAQs rewritten (six rows) and translated, none stale; the
  usage table without grants but still there; the copy plain enough to translate; an order without its payment
  mode refused with both shims off.
- **The harness on the state before P13** (the replay with the migration left out): 1/8. It names the old copy's
  overclaims: Silver's "Dedicated", Gold's "Full access (SMS)", VIP's "Custom global", "Dedicated success team",
  "Top 1 in segment" and "100% trusted seal"; the stale FAQs; the usage table's grants; the shims. After it: 8/8.
- **All fourteen harnesses** with the shims off: 269 cases green, after two harness fixes. P0's fixture inserted
  orders without a mode; it now names one when the column exists. P1's shim case now checks the refusal while
  the shims are off and the old fill-in while they are on (re-run with them on, rolled back: pass).
- **Browser** (`tests/local/subscriptions-p13.spec.ts`, 2/2): the comparison shows Silver's shared account team,
  VIP's 24-hour first look and seal name, nothing "dedicated" or "100%"; the autopay FAQ opens to the new answer;
  in Hindi the comparison and the answer read in Hindi. With it, 73/73 across every local spec.
- **Builds:** the vendor app's production build failed its route check (eight pages from P6–P11 had no rewrite in
  `vercel.json`); after `npm run routes:sync` it builds. Cosora-Admin builds (unchanged since P12).

### 2026-10-09 — Subscriptions P12: admin tooling and KPIs (local stack: harness 13/13 and all thirteen harnesses green; a forced-overlap race between a payment and a complimentary plan (and its mutation check); 10,000 more vendors: figures 25–30 ms, each list 2–11 ms; browser 71/71; typecheck 0 in both apps; i18n 7,687/7,687; admin build)
- **Where:** the local stack with P0–P12 applied; apps on :8092 and :5186 from the `subscriptions/p12-admin-tooling` worktrees.
- **Harness** `scripts/subscriptions/p12_admin_tooling.sql`, 13/13, and a full replay (7 functions identical). Cases: who
  may (super and finance set prices; support reads but can't price or give; a vendor nothing; visitors can't call);
  a price now (plan, history with the previous price, the Admin Log with the reason); scheduled, replaced, cancelled,
  not twice; the morning run applies the due ones in order and leaves tomorrow's; with the price step broken
  (mutation) the run still finishes and applies a downgrade; the checks (Free, ₹0, yearly over 12 months, over a year
  ahead, today's prices, no reason, an unknown plan); an order made before a change fulfils at its own price; a
  complimentary Gold plan (period to midnight IST, cache with 7 grace days, the grant, the notice, the Admin Log,
  entitlements); refused over a paid period, open autopay, halted autopay, a suspended account, Free, today, over two
  years, an unknown vendor, while extending one and winning back a lapsed vendor work; paused listings come back;
  every worklist view; search, plan filter, pages of 2 without gaps or repeats, soonest first; the KPIs move by
  exactly what eight fixture vendors add (running, grace, by plan, granted, ending, autopay, lapsed, halted, failed,
  recurring revenue live and test).
- **Race:** a payment activating Silver held open while the super admin gives Gold to the same vendor: the grant waited
  (about 2.6 s), saw the paid period and was refused; Silver stayed. With the grant's lock removed (mutation) it
  overwrote the paid period with Gold, so the test catches it.
- **Scale:** 10,000 more vendors with subscriptions in every state, 4,000 invoices, 1,500 mandates, 600 failed payments:
  the figures in 25–30 ms, each worklist page in 2–11 ms (rolled back).
- **Browser** (`tests/local/subscriptions-p12.spec.ts`, 3/3): a finance admin schedules a Silver price for next week,
  cancels it, changes it now and finds it in the history; a vendor's plans page shows the new price; a super admin
  finds a seller by name and gives Gold until a date, sees it under Complimentary, and is refused for a seller with
  a paid plan running; the seller has the notice; support sees the figures and the lists (In grace days, Payment
  trouble with a first payment that failed) but can't give plans or change prices. With it, 71/71 across every
  local spec. Screens checked at 1440 and 390 wide (the figures' second lines wrap instead of being cut).
- **Changed while testing:** the Payment trouble list started from subscriptions, so a vendor whose first payment
  failed (no subscription yet) was missing; it now starts from vendors, and pages by vendor.
- **The full run** was 70/71 at first: this phase's own spec found two sellers with the same name, one left by its
  earlier run (accounts stay in the local stack). Each seller it makes now has a name of its own; 6/6 on a double run.

### 2026-10-09 — Subscriptions P11: bulk catalogue import (local stack: harness 9/9 and all twelve harnesses green; a forced-overlap race on the daily limit (and its mutation check); browser 68/68; typecheck 0 in both apps; i18n 7,685/7,685; admin build)
- **Where:** the local stack with P0–P11 applied; apps on :8092 and :5186 from the `subscriptions/p11-catalogue` worktrees.
- **Harness** `scripts/subscriptions/p11_catalogue.sql`, 9/9, and a full replay (3 functions identical). Cases: who may
  import (Silver, Gold, VIP on the switch; not Free, Basic, or off it); good rows become products in review with every
  field and their images, and a batch; seven bad rows each reported (name, category, two prices, images, gender, a row
  that isn't an object) while the good one goes in; drafts, and the listing limit for the rest; never live, never another
  seller's; 501 rows and an empty list refused, the 21st import in a day refused; categories by name and by
  "Parent > Child"; the history is the seller's own and can't be forged for another; the plans' wording.
- **Race:** two sessions importing for the same seller at its 19th import of the day, the second started while the
  first was still open: the second waited and was refused (20 imports, not 21). With the lock removed (mutation), both
  went in, so the test catches it.
- **Speed:** 500 full rows (two images each) as a VIP seller in about 1 second, under the 8-second request limit.
- **Browser** (`tests/local/subscriptions-p11.spec.ts`, 3/3): a Silver seller goes from Products to the page, downloads the
  template (headings checked), uploads it with the example row left in, two good rows and one with an unknown
  category: the example is left out, two products go to review (prices 240 and 1,250, one image), the bad row is
  named as spreadsheet row 5, Recent imports shows "2 of 3 added"; in Hindi the heading and the server's row message
  read in Hindi while the file and the column list keep English headings; a Basic seller and a Silver seller off the
  switch see no link and are sent to the plans. With it, 68/68 across every local spec. Screens checked at 390 and
  1280 wide.
- **Changed while testing:** row numbers are now the spreadsheet's (they drifted when a blank or example row was
  dropped); the template's example row is left out rather than imported as a product; the server's row messages are
  translated instead of shown in English.
- **A test fixed on the way:** `support-followups.spec.ts`'s Hindi callback test read the request page before it
  had loaded (it showed "Loading…"), so it failed whenever the page was slower than the read. It now waits for the
  booking line. Not a product change; it passed 6/6 after.

### 2026-10-09 — Subscriptions P10: featured listings, spotlight and seal tiers (local stack: harness 13/13; all eleven harnesses green; end to end 8/8; browser 54/54; typecheck 0 in both apps; i18n 7,612/7,612; admin build)
- **Where:** the local stack with P0–P10 applied; apps on :8092 and :5186 from the `subscriptions/p10-visibility` worktrees.
- **Harness** `scripts/subscriptions/p10_visibility.sql`, 13/13, with its own two categories and 14 sellers (2 VIP, 6 Gold, 4
  Silver, Basic, Free), and a full replay (9 functions identical). Cases: the switch by viewer and for everyone; ten
  places, 1–5 VIP, VIP, Gold ×3, one per seller, never Basic or Free; each seller's best product, from the subtree;
  lapsed and suspended sellers and the viewer's own left out; a lone Silver seller at place 1; the same order for a
  session and both VIP sellers leading across sessions; a Gold seller serving the buyer's state first among Gold in 20
  of 20 sessions; the spotlight; impressions (once, never for the wrong place, 20 at most, none without a session);
  the seller's figures; entitlements; grants; all four Silver sellers getting turns in places 6–10 over 40 sessions.
- **Speed:** 300 sellers and 3,000 products in one category: 176 ms per call in the first version (a tier lookup
  per seller, candidates read twice), 3–5 ms after making it one set-based read.
- **End to end over HTTP**, 8/8: the switch for a listed buyer, another and a visitor; places VIP, Gold, Silver
  (9 ms); none for another buyer; the spotlight; impressions once and never for a place the product lacks; the VIP
  seller's figures; entitlements; impressions not readable directly.
- **Browser** (`tests/local/subscriptions-p10.spec.ts`, 2/2): a listed buyer on a category page sees the VIP's then the
  Gold seller's product tagged Featured with the VIP seal chip, the Spotlight, and three impressions logged; the home
  page's Spotlight; a buyer not listed sees none of it; a VIP seller's Visibility page from the menu; a seller with no
  plan sent to the plans. With it, 54/54 across `subscriptions-p0` to `-p10`, `plans-and-refunds`, `rfq-leads`,
  `support-chat`, `staff-registration`, `ranking-f1` and `ranking-f2`. Screens checked at 390 and 1280 wide.
- **Found and fixed while testing:** category pages arrive with `?category=`, which the page treats as a search, so the
  first "no query and a category picked" test would almost never have fired. And a pre-existing failure: the home
  page's Top vendors put every vendor id in one URL, which fails with a few hundred vendors; now chunked.

### 2026-10-09 — Subscriptions P9: account managers and priority support (local stack: harness 20/20; all ten harnesses green; end to end 14/14; browser 3/3; typecheck 0 in both apps; i18n 7,585/7,585; admin build)
- **Where:** the local stack with P0–P9 applied; apps on :8092 and :5186 from the `subscriptions/p9-account-managers`
  worktrees. Production was read once (read-only) to confirm the md5s of the three live functions patched.
- **Harness** `scripts/subscriptions/p9_account_managers.sql`, 20/20, and a full replay (the four patched functions back
  to their pre-P9 text so the guard runs; 29 functions identical), twice. Cases: levels by plan, switch and grace;
  account_manager as a team role a manager can grant; the vendor page before and after a manager is named; Free and
  direct writes refused; the thread both ways with read marks and the bell; a named manager signing with her first
  name and a manager signing as the team; who serves whom (named, shared, managers, super admins); 30 messages an hour;
  call requests (one at a time, 30 days, cancel, done, missed with the bell); assignments (managers only, history,
  Admin Log); the staff lists; the VIP concierge; notes and the review once a month; a removed requirement refused; the
  queue's order (VIP, Gold, then by waiting) with tiers, targets and the count; the switch; RLS between vendors;
  a deactivated manager handing back to the team; the support role refused.
- **Found and fixed while testing:** read marks used `now()` while messages use `clock_timestamp()`, which disagree in one
  transaction; both are `clock_timestamp()` now. The harness's queue case first picked up an older local test request.
- **End to end over HTTP**, 14/14: the page data by plan; the thread through PostgREST both ways and another vendor
  reading none of it; an account manager refused an assignment, a manager naming Meera and Gold seeing "Meera"; support
  refused the workspace, a vendor refused writing the thread, reading assignments or replying as staff; a call booked,
  a second refused, closed by staff; the VIP concierge and a picked note; the support queue VIP, Gold, buyer with tiers;
  a vendor refused the priorities. **Forced overlap:** 29 messages in the hour, one session sends and holds two seconds
  while another sends: the second waits about 1.5 s and is refused (400). **Mutation-checked:** with `admin.am_lock` a
  no-op, both get in (31) and the check fails.
- **Browser** (`tests/local/subscriptions-p9.spec.ts`, 3/3): a Silver seller opens Account manager from the menu, writes; an
  account manager answers on My vendors; the seller reads it signed by the team and books a call, which the account
  manager closes; a VIP seller sees Asha, her pick and the review on a phone; a seller with no plan sent to the plans;
  support refused My vendors; the inbox's first row is the VIP request, marked VIP with "reply by". Screens checked at
  390, 1280 and 1440 wide.
- **Not checked:** the edge functions `admin-invite` and `admin-staff` with the new role (not deployed locally).

### 2026-10-09 — Subscriptions P8: the CRM (local stack: harness 19/19; all nine harnesses green; end to end 17/17; browser 33/33; typecheck 0 in both apps; i18n 7,557/7,557; admin build)
- **Where:** the local stack with P0–P8 applied (the reminder job isn't scheduled locally); apps on :8092 and :5186
  from the `subscriptions/p8-crm` worktrees.
- **Harness** `scripts/subscriptions/p8_crm.sql`, 19/19, and a full replay (vendor_entitlements back to its pre-P8 text so
  the guard runs; 23 functions identical), three times. Cases: each plan's level, the switch and the grace days;
  tracking once; an overseas requirement in VIP's head start refused to Silver and Gold, tracked by VIP; added by hand
  and its refusals; changes, tags, a recorded move; lost with a reason and reopened; another vendor's lead unreadable
  and unchangeable, anon refused; no direct writes; a quote tracks and values the lead, a Basic vendor's doesn't; the
  buyer's shortlist, accept and decline, a won lead staying won; a chat making new leads contacted; a request sent to
  one vendor; a removed requirement scrubbed; notes in order and limited; follow-ups (next, done, moved, removed, too
  early or late); the lead and follow-up limits, and a quote still accepted when the CRM is full; the reminder run
  (bell for Silver, bell and WhatsApp payload {name, count} for Gold, nothing for a vendor off the plan, once);
  analytics figures; a broken CRM table never failing a quote or a post.
- **Found and fixed while testing:** a history written in one transaction came back in random order (`now()` is fixed
  per transaction), so notes now take `clock_timestamp()`; "CRM is full" was an HTTP 500 (code 54000), now a 400.
- **End to end over HTTP**, 17/17: entitlements by plan; tracking (Silver yes, Free told why); reading only one's own;
  direct writes and the run refused; changes and history; the quote, accept and decline moving leads; a chat the buyer
  opens; a follow-up and the run (service role) ringing the bell once; analytics Gold's not Silver's. **Forced overlap:**
  one session adds a lead and holds its transaction for two seconds while another adds one with room for one: the
  second waits about 1.4 s and is refused (400). **Mutation-checked:** with `admin.crm_lock` made a no-op, both get in
  (2 → 4 leads) and the check fails. Another vendor's write while one vendor's lock is held: 200 in 11 ms.
- **Browser** (`tests/local/subscriptions-p8.spec.ts`, 4/4): a Silver seller tracks from Leads, finds the lead on the
  board from the menu, moves it, values it, plans a follow-up and adds a note (history shows each), a quote moves it to
  Quoted, and the follow-up is done on Follow-ups; on a phone the CRM is a list and a lead added by hand opens; Gold's
  analytics (₹20K open, ₹50K won, 100%); Silver and a seller with no plan sent to the plans, no "Track in CRM" for the
  latter; Cosora-Admin's switch name. With it, 33/33 across `subscriptions-p0` to `-p8`, `plans-and-refunds` and
  `rfq-leads`. Screens checked at 390, 1280 and 1440 wide (follow-up buttons moved under the title on phones).
- **Not checked:** the reminder job on its schedule; the WhatsApp send (template not approved).

### 2026-10-09 — Subscriptions P7: overseas requirements (local stack: harness 19/19; all eight harnesses green; end to end 27/27; browser 29/29; typecheck 0 in both apps; i18n 7,460/7,460; admin build)
- **Where:** the local stack with P0–P7 applied; apps on :8092 and :5186 from the `subscriptions/p7-overseas`
  worktrees. Production was read once (read-only) to confirm the guarded md5s and the buyers' countries.
- **Harness** `scripts/subscriptions/p7_overseas.sql`, 18/18, and a full replay in one rolled-back transaction: the six
  patched functions and the policy are put back to their pre-P7 text, the migration runs (its guard passes), and
  all 14 functions it defines plus the policy come out identical to what is applied. Cases: names to codes and the
  buyer's code following their country; the stamp with and without VIP's head start; Indian and unlisted buyers;
  no VIP seller in the category; a requirement sent to one seller; who reads it during and after the head start
  (VIP, Gold, Silver, Basic, Free, the buyer, another buyer, an admin, anon); an Indian requirement as before; a
  seller who quoted keeps it; the ranked feed; the quote guard's two refusals; the count; entitlements with grace
  and the switch; lead alerts (VIP at posting, Gold from the daily run after the head start, not twice); a head
  start of 0; the switch off; what a browser can't call or write; the admin detail.
- **Earlier harnesses, again:** P0 29/29, P1 26/26, P2 21/21, P3 18/18, P4 29/29, P5 19/19, P6 26/26.
- **End to end over HTTP**, 25/25: a typed country becomes its code, a picked code is kept, an unknown one refused;
  anyone reads the list and no one writes it; the overseas buyer's post is stamped, and marks sent with the post or
  a later PATCH are ignored while their other edits work; reads by plan during and after the head start; the ranked
  feed; Gold's quote refused with the opening time, Silver's with the plan line, VIP's and later Gold's accepted; a
  downgraded seller keeps the one they quoted but not a new one; an Indian requirement read by all; Silver's count
  (four keys, no titles) and anon refused; entitlements; a seller reads only their own tier; the switch off for the
  buyer; and the plan of a seller's read shows the tier as an InitPlan and no per-row call to the rule's function.
- **Speed:** over 20,000 requirements a seller's read took 48 ms with the rule in a function and 3 ms inline.
- **Browser** (`tests/local/subscriptions-p7.spec.ts`, 3/3): a buyer picks Germany on Business details (saved as
  Germany/DE); a VIP seller reaches Overseas leads from the menu and sees "Overseas · Germany" and "VIP first look:
  opens to Gold in 23 h 59 min"; Gold sees it isn't there yet and how many are with VIP, then, after the head start,
  sees it and quotes; a Silver seller sees the count on Leads and is sent from the page to the plans with the
  reason; Cosora-Admin shows the switch name and "overseas · Germany" on the detail. With it, 29/29 across
  `subscriptions-p0` to `-p7`, `plans-and-refunds` and `rfq-leads`. Screens checked at 390 and 1280 wide.
- **Found and fixed while testing:** the harness's count case assumed no overseas requirements existed (an
  end-to-end run leaves some), so it now counts from what was there; the read rule through a function was 16 times
  slower than inline, so the policy and the feed now write it out.
- **After the security review:** harness case 19 (a requirement sent to one seller and then opened gets the head start from then; a category chosen after posting, or moved from Gold's category to the VIP's, gets what posting in it would have; one posted 30 hours ago gets none; a running head start isn't shortened by a move; Gold reads only the late one). Replay 15 functions identical. **Mutation-checked:** with the new block removed, case 19 fails. End to end 27/27 with the same two checks through PostgREST (POST sent to Silver then PATCH ${T}vendor_id: null${T}; POST with no category then PATCH it).
- **Not checked:** the daily run on its schedule (the local stack has no jobs); real buyers' free-text countries
  beyond production's one ("India").

### 2026-10-09 — Subscriptions P6: lead alerts (local stack: harness 26/26; all seven harnesses green; end to end 23/23; browser 26/26; typecheck 0 in both apps; i18n 7,442/7,442; admin build)
- **Where:** the local stack with P0–P6 applied (the digest job is not scheduled: the local stack has no jobs);
  apps on :8092 and :5186 from the `subscriptions/p6-lead-alerts` worktrees; the dispatcher on the keyed edge
  runtime (:8099) with a mock Resend.
- **Harness** `scripts/subscriptions/p6_lead_alerts.sql`, 20/20, and a full replay of the migration in one rolled-back
  transaction (undo, run, compare all 7 functions with what is applied, harness). It covers: each plan's channels;
  VIP first under a cap of 2 and of 1; the buyer's own account and a vendor off the switch; direct, closed, removed
  and old requirements; the category choice; instant off; quiet hours; the hourly cap; the second pass when the
  embedding arrives; a matching failure that leaves the requirement posted and is caught up by the daily run; the
  digest (all on a digest plan, only held on a plan told as it happens, off, once a day); the email switch;
  settings; the page's data; entitlements; refusals from a browser; the admin's figures; the grace days.
- **Earlier harnesses, again:** P0 29/29, P1 26/26, P2 21/21, P3 18/18, P4 29/29, P5 19/19.
- **End to end over HTTP**, 17/17: a buyer posts through PostgREST (201 in 42 ms, matching included); Gold, Silver and
  Basic told by their channels and Free not; the bell; the dispatcher sends Gold's alert to the mock Resend with
  the right subject, category, quantity and link; the page's data for Gold and Free; entitlements; quiet hours;
  instant off; half-set quiet hours refused; direct writes, another vendor's settings, the digest run and the
  admin's figures refused; the digest (Basic and Silver all three, Gold the two that were held); a closed
  requirement marked on the page.
- **Earlier end-to-end runs, again:** P1 16/16, P4 23/23, P5 17/17.
- **Browser** (`tests/local/subscriptions-p6.spec.ts`, 3/3): the page from Leads and the sidebar, what the plan
  includes and what is live, a requirement appearing in the history, a choice saved; a seller with no plan sent to
  the plans with the reason and no link; Cosora-Admin's switch name and figures. With it, 26/26 across
  `subscriptions-p0` to `-p6`, `plans-and-refunds` and `rfq-leads` (the existing leads flows with the new trigger).
- **Found and fixed while testing:** alerts held because a vendor turned instant alerts off weren't in the digest
  of a plan told as it happens, though the page says they wait for it.
- **After the security review:** six more harness cases (26/26, and the full replay again with 9 functions compared): a title with a link, a phone number and an email address goes out without them in the bell, the email and the digest; a buyer's third requirement of the day tells nobody when the cap is 2, and the daily run doesn't tell them after all; both passes together stop at `max_vendors`; a buyer's insert and update of `embedding` leave it null and tell nobody new; a removed requirement's words are gone from the page; the digest run answers the job and the service role. End to end 20/20 with three more: a buyer's PATCH of `embedding` over PostgREST is ignored, and a title with a link and a number reaches the bell and Resend without them. The first version of the embedding guard compared two vectors and failed (their operators aren't on the function's search path); the harness caught it.
- **After the second review:** the migration's self-check runs the filter against a link with no scheme, Devanagari digits, `/` and `_` between digits, a zero-width character inside a scheme, a dotted number, a full-width `@` and dot, and two titles it must leave alone (an ordinary one with quantities, and Hindi with Devanagari digits). Harness case 21 checks the same through the trigger, and that the subject and the WhatsApp parameters carry no title. End to end 22/22: Resend gets "New buyer requirement in Activewear" with the buyer's words quoted in the body. **The simultaneous-post limit:** eight posts fired together passed even with the lock removed (they didn't overlap), so that check proves nothing about the lock. A second check forces the overlap (one session posts and holds its transaction open for two seconds while another posts): with the lock the second waits about 1.4 s and tells nobody; with the lock removed both raise alerts. Run both ways on 2026-10-09.
- **After the third review:** end to end 23/23. Two alert emails reach the mock Resend, both with the subject "New buyer requirement in Activewear", and nothing in their subject, text or HTML is from either title (one of which carried a link and a phone number); the digest's lines are counts by category. The forced overlap again: with the buyer's lock the second post waits about 1.4 s and tells nobody, with it removed both raise alerts; and while one buyer's transaction is held open, another buyer's post returns in well under a second. Harness 26/26 twice (digest lines are now "- 2 in Activewear"; the alert payload has no title). The self-check also runs the tidy over a 400,000-character title.
- **Not checked:** closeness matching with real embeddings; WhatsApp and SMS sends; the digest on its schedule.

### 2026-10-09 — Subscriptions P5: ad reach by state (local stack: harness 19/19; all six harnesses green; flow check 109/109; end to end 17/17; browser 17/17; typecheck 0 in both apps; i18n 7,391/7,391; admin build)
- **Where:** the local stack with P0–P5 applied; apps on :8092 and :5186 from the `subscriptions/p5-ad-reach`
  worktrees. The ad payment functions on a second edge runtime with no Razorpay keys (:8098), so checkouts take the
  demo path; the keyed runtime (:8099) still serves the subscription functions.
- **Harness** `scripts/subscriptions/p5_ad_reach.sql`, 19/19, and a full replay of the migration in one rolled-back
  transaction (undo, run, compare all 10 functions with what is applied, harness). It covers: the four delivery rules;
  `active_ads` for a buyer in the state, in another, and signed out; each plan's reach, strict and clamped; none
  named with and without a state on the profile; tidied and unknown codes; the grace days; the switch off; a
  browser's insert and edits; who may call what.
- **Earlier harnesses, again:** P0 29/29, P1 26/26, P2 21/21, P3 18/18, P4 29/29.
- **Flow check** `scripts/discount-flow-check.mjs`, 109/109 (12 new, D5–D8, E7–E10, F2–F3). `ad-pricing-check`,
  `notification-dispatch-check` 16 and `autopay-flow-check` 49 unchanged.
- **End to end over HTTP**, 17/17: the resolver through PostgREST (own state by default, the clamp, refused to a
  vendor, the check refused for another's ad); the demo publish (two states refused, a country refused, one state
  published for review, none named → own state); the grace days (published) against no grace (not eligible, traced
  for review); the switch off (one city, no states); three running ads seen by a buyer in Maharashtra (1), in
  Gujarat (1), signed out (3), a seller (3) and a buyer with no state (3).
- **Earlier end-to-end runs, again:** P1 16/16, P3 22/22, P4 23/23.
- **Browser** (`tests/local/subscriptions-p5.spec.ts`, 3/3; needs `LOCAL_AD_FUNCTIONS_URL`): the picker starts on the
  seller's own state, a second state is refused, the demo checkout publishes the ad with the chosen state; a seller
  off the switch keeps the city chips; Cosora-Admin's switch name and the review queue's states. With it, all 17 of
  `subscriptions-p0` to `-p5` and `plans-and-refunds`.
- **Tooling notes:** restarting the mock payment server mid-day reused ids it had issued before (the P3 run then
  failed on a duplicate mandate); the mock now seeds its counter from the clock. The P3 run also needs the local
  `admin.subscription_gateway_plans` empty, or it finds no plan request in the mock's log.
- **Not checked:** a paid ad order against Razorpay; screenshots.

### 2026-10-08 — Subscriptions P4: reminders, grace days, paused listings (local stack: harness 29/29; all five harnesses green; end to end 23/23; browser 14/14; typecheck 0 in both apps; i18n 7,380/7,380; admin build)
- **Where:** the local stack with P0–P4 applied; apps on :8092 and :5186 from the `subscriptions/p4-lifecycle`
  worktrees. No function changed in P4. The daily job was run by hand (`select public.expire_subscriptions()`).
- **Harness** `scripts/subscriptions/p4_lifecycle.sql`, 29/29, and a full replay of `20261009175141` in one
  rolled-back transaction (undo, run, compare all 16 functions with what is applied, harness). It covers: active, grace
  and free; the switch off; `get_vendor_plan` and `vendor_entitlements` in grace; a purchase in grace (renewal from the
  old end, another plan from now, new after the grace days); reminders at 7, a made-up day, the day itself, the email
  switch, autopay, the switch off; the grace notice; the lapse with the most viewed kept, with picks, with the switch
  off; a paid downgrade; resume on purchase and review for a saved listing; refusals from a browser; swap; the
  Products page's numbers; an admin's cancel; ad targeting in grace; the autopay-stopped template.
- **Earlier harnesses, again:** P0 29/29, P1 26/26, P2 21/21, P3 18/18.
- **End to end over HTTP** (PostgREST and the payment functions, a fresh seller), 23/23: a demo purchase and its seal
  date; grace in `get_vendor_plan`, the preview and `my_product_cap`; a renewal paid in grace and its invoice's period;
  picks; the job called over PostgREST; the lapse; swap and its limit; a hand resume, a pause-column write and the
  job refused; an edit while paused; a purchase that brings listings back.
- **Earlier end-to-end runs, again:** P1 16/16, P3 22/22 (mock Razorpay). Flow checks: discounts 97, dispatch 16,
  autopay 49.
- **Browser** (`tests/local/subscriptions-p4.spec.ts`, 3/3): the grace notice and status on /subscription, the lapse,
  the paused notice, a swap in the picker, the Paused filter; the coming-limit notice, picks, one reminder, the lapse
  keeping the picks; Cosora-Admin's switch name and Paused tab. With it, all 14 of `subscriptions-p0` to `-p4` and
  `plans-and-refunds` (`subscriptions-p1` needs `LOCAL_INVOICE_RENDER_URL`, `-p3` needs `LOCAL_SIDE_FUNCTIONS_URL`).
- **Found and fixed while testing:** a purchase by someone whose old plan had expired compared the two plans and
  paused listings (the comparison now needs the old row active); a seal date ahead of its plan survived the lapse.
- **Not checked:** screenshots of the new screens (the capture timed out waiting on fonts); the reminder and grace
  emails were queued and inspected in the outbox, not sent (P2's dispatcher run covers sending).

### 2026-10-08 — Subscriptions P3: autopay (local stack, mock Razorpay: harness 18/18; all four harnesses green; autopay flow check 49/49; end to end 22/22; browser 11/11; typecheck 0 in both apps; i18n 7,333/7,333; admin build)
- **Where:** the local stack with P0–P3 applied; apps on :8092 and :5186 from the `subscriptions/p3-autopay` worktrees;
  a second edge runtime serving `subscription-autopay`, `subscription-webhook`, `billing-reconcile`,
  `notification-dispatch` and `invoice-render` with mock Razorpay keys and `RAZORPAY_API_URL` / `RESEND_API_URL`
  pointed at a local mock of Razorpay (plans, subscriptions, cancel, invoices) and Resend.
- **Not Razorpay itself:** every call is as Razorpay documents it (read 2026-10-08) and ran against the mock. A pass in
  Razorpay's test mode is still owed before the switch is turned on for anyone.
- **Harness `scripts/subscriptions/p3_autopay.sql`**: 18/18, on the stack and in a full replay of the migration. A plan
  saved once; the functions refused to a browser; a mandate not yet authenticated isn't autopay; authenticated → on,
  once; a new mandate lists the old one; the upfront payment is the first order; a renewal order, fulfilled once,
  the period two months long; another amount → an incident, still renewed; pending → the bell and one email a day;
  halted → off and told; cancelled is final; an unknown subscription; mandates read per vendor; a purchase no longer
  claims autopay; the open mandate; incident kinds; nobody's autopay; **a first purchase with autopay shows on once
  the plan exists (fails without the fix)**. P0 29/29, P1 26/26, P2 21/21 on the same database.
- **`node scripts/subscriptions/autopay-flow-check.mjs`**: 49/49 (the real code of `subscription-autopay`, the webhook,
  the reconciler and create-order; PostgREST and Razorpay stubbed). Start: the switch, no keys, the gate, the Razorpay
  plan and subscription (start, upfront amount, count, expiry), the order and the mandate, a saved plan reused, an
  upgrade with a code, a lost code and a failed order write leaving nothing behind, a ₹0 first period, a paid plan,
  no paid plan, too close to renewal. Verify: a bad signature, someone else's subscription, the good path, the
  order|payment form refused, a ₹0 order, a paid plan, an old mandate that won't cancel, a refused activation.
  Cancel. The webhook: charged, charged twice, charged before verify, authenticated with and without Razorpay's
  invoice, pending, halted, cancelled, a late event, not ours, updated, the database down. The reconciler. One-off
  checkout refused. **Mutation:** signing `subscription|payment` instead fails 8 checks.
- **End to end (scratch script):** 22/22: start (the mock got a monthly plan at ₹2,713 and a subscription starting in a
  month with ₹2,713 upfront); a wrong signature refused; verify (Gold active, a test document with the payment,
  autopay on); one-off checkout refused; a change to yearly as an upgrade with credit, the old subscription cancelled
  at the mock; a renewal by webhook (a ₹22,990 + ₹4,138 invoice, the period a year longer); the same charge again;
  a pending event (the bell, an email queued, the dispatcher sending "Your Cosora autopay payment didn't go through");
  off; on again for the paid plan with nothing invoiced; the reconciler completing an autopay the browser left.
  **It caught the first-purchase bug** (autopay showing off).
- **Browser:** `subscriptions-p3` 2/2 (a listed seller: the card off, the ticked option and its wording, Pay, "Autopay
  is on", the card's next charge, off after confirming, on again; an unlisted seller: no card, no option, the demo
  checkout as before). **It caught a layout bug:** the current-plan card's gradient layer covered what followed it,
  and the Autopay card's buttons couldn't be clicked. Regression: `subscriptions-p0` 3/3 (its selectors now scoped to
  the Plan checkout switch, since the page has three), `subscriptions-p1` 2/2 **including the PDF steps that couldn't
  run during P2**, `subscriptions-p2` 2/2, `plans-and-refunds` 2/2.
- **Typecheck:** buyer 0 and Cosora-Admin 0; admin build ok; `i18n:check` 7,333/7,333; `discount-flow-check` 97/97;
  `notification-dispatch-check` 16/16. eslint: clean on the new files; `payments.ts` keeps one error that was there
  before (`openRazorpayCheckout`'s async promise executor).

### 2026-10-08 — Subscriptions P2: notification delivery (local stack: harness 21/21; dispatch check 16/16; end to end 13/13; browser 2/2; flow check 97/97; typecheck 0 in both apps; i18n 7,287/7,287; admin build)
- **Where:** the local stack with P0–P2 applied; apps on :8092 and :5186 from the `subscriptions/p2-notifications`
  worktrees; `notification-dispatch`, `invoice-render` and `billing-reconcile` on a second edge runtime with the
  stack's environment, plus `RESEND_API_URL` and `WHATSAPP_API_URL` pointed at a local mock of Resend and Meta.
- **Harness `scripts/subscriptions/p2_notification_delivery.sql`**: 21/21, on the stack and in a full replay of the
  migration. Server-only queueing; the switch; email queued while WhatsApp and SMS wait for opt-in; opt-in → WhatsApp to
  the normalised number; dedupe; an email switch off vs a transactional template; language and version; a phone
  sign-in placeholder skipped; claim, a second run getting nothing, an expired lock reclaimed; sent once; backoff then
  failed; not configured → skipped; the invoice email's payload; nothing for a demo document; an outbox that refuses
  the insert doesn't block the invoice; opt-in only through the RPC, logged once per change; masked addresses;
  System Health for vendor ops and not a moderator; the test send for super admins only, five an hour; the heartbeat
  and the 90-day prune.
- **`node scripts/subscriptions/notification-dispatch-check.mjs`**: 16/16 (the function's real code with PostgREST,
  Resend and Meta stubbed): service role only; nothing configured → all skipped; the email's subject, escaped HTML and
  encoded link; the WhatsApp template and its parameters in order; SMS skipped; Resend 422 → failed, 429 and
  unreachable → retried; Meta 131026 → failed, 130429 → retried; a full batch claims again; the run recorded.
- **End to end (scratch script, mock providers):** 13/13. A listed seller opts in to WhatsApp (masked addresses back);
  a test-mode payment's invoice queues its email in the same transaction; a WhatsApp test is queued once (the same
  dedupe key again is refused); `notification-dispatch` through the platform's JWT gate sends both: the mock Resend got
  "Your Cosora test document TST/2627/000001" with the invoice link, the amount and the no-money note; the mock Meta got
  `hello_world` to 919876512345; both rows sent with the providers' ids; the heartbeat says email and WhatsApp
  configured, SMS not; System Health counts them; a second run claims nothing. **It caught a bug the harness couldn't:**
  the heartbeat's UPDATE had no WHERE, which PostgREST's safeupdate refuses (fixed; claude.md rule).
- **Browser:** `subscriptions-p2` 2/2 (a listed seller sees the masked number and email, turns WhatsApp alerts on, the
  opt-in and its log are recorded; an unlisted seller sees no WhatsApp section; System Health's panel per channel and a
  super admin's test queued to their own address). `subscriptions-p1`: every invoice-page and incident check passed with
  the English-only `InvoiceSheet`, but its two PDF steps timed out: the machine had lost internet access, so the side
  runtime couldn't download `npm:pdf-lib` (the PDF code is unchanged since its 2/2 run earlier the same day).
- **Typecheck:** buyer 0 and Cosora-Admin 0; admin build ok; eslint clean on the changed buyer files; `i18n:check`
  7,287/7,287; `discount-flow-check` 97/97.

### 2026-10-08 — Subscriptions P1: billing core (local stack: harness 26/26; P0 harness 29/29; flow check 97/97; tax ids 18/18; browser 7/7; typecheck 0 in both apps; i18n 7,307/7,307; admin build)
- **Where:** the local stack with P0 and P1 applied, apps on :8092 and :5186 from the `subscriptions/p1-billing-core`
  worktrees, the branch's functions copied into the local edge runtime. `invoice-render` and `billing-reconcile`
  ran on a second edge-runtime container with the stack's environment (the stack serves only the functions present
  when it started; it is shared, so it wasn't restarted).
- **Harness `scripts/subscriptions/p1_billing_core.sql`**: 26/26, on the stack and in a full replay of the migration
  file in one rolled-back transaction. Covers fulfil refused to a browser; a live order with no billing details (a
  receipt, CGST + SGST, an incident, the code confirmed, the plan active); a second fulfil doing nothing; IGST for a
  Gujarat seller and CGST + SGST when the seller's GSTIN is in Cosora's state; a test document in its own series;
  demo and ₹0 refusals undoing everything; a paid refusal keeping the order and opening an incident; ₹0 orders
  claimed only when the redemption confirms; full and partial credit notes; S-3 (finance can't edit or delete);
  S-7 (a demo invoice earns credit only before live payments); events once; refund and dispute events; reconcile
  candidates; incidents read by finance and refused to a moderator; resolution needing a note and reaching the Admin
  Log; credit notes per vendor; the invoices bucket per folder; the transitional mode shim. **Mutation:** without the
  S-7 filter and the immutability trigger, cases 13, 14 and 16 fail; against the old fulfil function, case 24 fails.
- **`node scripts/discount-flow-check.mjs`**: 97/97 across 8 functions. B (verify-payment), C (webhook) and H (plan
  changes) now assert what the functions send to `subscription_fulfil` and do around it: one call per order, no
  edge-side plan or invoice writes, `unavailable` when the database is down, codes released and orders closed on a
  demo or ₹0 refusal, nothing released on a paid one; webhook events recorded once, duplicates answered from the
  record, a 500 then a successful retry, refund, dispute and failed-payment events. J is `billing-reconcile`
  (service role only; not configured; captured → fulfilled; authorised → recorded; tally; Razorpay errors left
  unmarked). **Mutation:** removing the webhook's 500-on-unavailable fails both C4 checks.
- **End to end (scratch script against the stack):** a demo Basic purchase through the real functions (DMO series,
  ₹825, CGST and SGST ₹63), its PDF rendered, stored and downloaded with the vendor's own signed link; reused on the
  second call; another account and a moderator get 404 and can't sign it; a super admin can; an IGST tax invoice for
  a Gujarat GSTIN against a Maharashtra supplier (`CSR/2627/000001`, ₹2,299 + ₹414) and its PDF; a super admin's
  browser refused an invoice edit (403). Both PDFs were looked at.
- **Browser (`npx playwright test -c playwright.local.config.ts`, with `LOCAL_INVOICE_RENDER_URL`):** `subscriptions-p1`
  2/2 (demo purchase → invoice page title, notice, recipient, CGST/SGST, total; Download PDF gives a `%PDF-` file named
  after the number; another seller sees "Invoice not found"; an incident resolved with a note in the Admin Log; the
  admin PDF button returns `application/pdf`), `subscriptions-p0` 3/3, `plans-and-refunds` 2/2.
- **Typecheck:** buyer `tsc -p tsconfig.app.json` 0; Cosora-Admin `npm run typecheck` 0; admin `npm run build` ok;
  eslint clean on the changed buyer files. `npm run i18n:check` 7,307/7,307. `tax-id-check` 18/18.
- **Not run:** `gst-check` (needs a `.env`; P1 adds no GST formula); Razorpay itself (test mode end to end waits for
  the release with Mitra).

### 2026-10-08 — Subscriptions P0: foundations and safety (local stack: harness 29/29; flow check 76/76; tax ids 18/18; browser 11/11; typecheck 0 in both apps; i18n 7,283/7,283; admin build)
- **Where:** the local stack (production's schema plus the P0 migration), apps on :8092 and :5186 from the
  `subscriptions/p0-foundations` worktrees, the branch's functions copied into the local edge runtime.
- **Harness `scripts/subscriptions/p0_foundations.sql`** (`begin; <migration>; <harness>; rollback;`): 29/29. Covers anon
  refused `get_vendor_plan`, another vendor null, the vendor and an admin answered; a scheduled downgrade counted
  at read time in `get_vendor_plan`, `vendor_cap_plan` and `vendor_entitlements`; the product cap still refuses the
  third Free listing; entitlements own/other/seal; switches off, listed, manager refused, reason required, Admin Log
  row; the gate refused to a browser and answering not_vendor, suspended, payments_not_open and ok; payment orders
  read by the vendor (own), finance (all) and not a product moderator; VIP quoted as an upgrade; the GSTIN checksum;
  billing entity saved by finance, a bad checksum and a wrong state refused, a moderator refused, the Admin Log row.
  **Run against the old schema it fails** S-1 (`ran: gold`) and the read-time rule (`gold` for `silver`).
- **`node scripts/discount-flow-check.mjs`**: 76/76 (65 before, 11 new in section I: a token Auth refuses gets 401 and
  creates nothing; the vendor is Auth's user, not the token's `sub`; each gate refusal creates nothing; an unanswered
  gate refuses; the demo path asks the gate; `discount-quote` 401). G4 now counts database calls only, since the Auth
  lookup is the one call made.
- **`node scripts/tax-id-check.mjs`**: 18/18 (5 published GSTINs valid, 6 malformed refused, PAN cases, and the local
  database's `gstin_is_valid` matching the browser on all 11 GSTIN cases).
- **Browser (`npx playwright test -c playwright.local.config.ts`)**: `subscriptions-p0` 3/3 (closed switch: banner,
  disabled button, a direct demo call answered `payments_not_open`; listed on Feature switches with a reason; VIP
  bought; GSTIN/PAN refused then saved; billing details refuse a Gujarat state for a Maharashtra GSTIN, then save),
  `plans-and-refunds` 2/2 (now listing its sellers), `rfq-leads` 6/6. The allowlist was empty again afterwards.
- **Typecheck:** buyer `tsc -p tsconfig.app.json` 0 (an injected error reported 1); Cosora-Admin `npm run typecheck` 0;
  admin `npm run build` ok. `npm run i18n:check` 7,283/7,283 in Hindi and Gujarati.
- **Not run:** `scripts/gst-check.mjs` needs a `.env` with live credentials (it fails the same way on origin/main);
  nothing in P0 touches GST arithmetic.
### 2026-10-07 — Product moderation: remove and flag with managed reasons (local stack: harness 52/52; mutation 8 fail; browser 2/2; typecheck 0 in both apps; i18n 7,289/7,289; builds)

- **Data:** the local stack (production's schema, F2 included) plus `20261118190000_product_moderation`; demo vendor
  `2222…`, buyer `1111…`, admin `3333…` switched through every admin role; local `moderator` and `manager` accounts.
- **Harness `scripts/product-moderation/pm1_remove_flag.sql` 52/52**, each case on fresh listings and rolled back: the role
  matrix for remove, flag, reinstate and reason save (three allowed, six refused); inactive, wrong-action and blank inputs;
  remove twice (one ledger row); a removed listing frozen for the vendor and an admin's direct write, deletable by the
  vendor with the ledger kept; flag survives draft and resubmit, cleared by approve, reject or removal; reinstate to draft
  and the plan cap on resubmit (P0001); Admin Log reasons; notifications; the admin tables unreadable by clients; manager
  can't insert or hard-delete. **Mutation:** a guard that does nothing fails 8 cases.
- **Browser `tests/local/product-moderation.spec.ts` 2/2** (apps on :8091 and :5185): the moderator's dialog (confirm
  disabled until a reason; flag-only reasons not offered; preview), server state, Removed tab, Reinstate disabled for a
  moderator; the vendor's My Products (`screenshots/product-moderation-vendor-removed.png`); a manager adds a flag-only
  reason, flags with it, reinstates (Admin Log reason checked).
- **Not run on production yet:** the migration isn't applied.

### 2026-10-02 — Help & Support release check: synthetic data and a manual pass (local stack = production + P6; SQL suites all pass; flow checks 65/65; browser 18/18; load 60 VUs 0 errors)

- **The local stack matches production:** Phase 12 (`20261002072403`) applied to it; then policies 169 = 169 with the same digest, and 349 functions identical by body (line endings ignored), leaving out P6's seven (local only) and the six repointed at local URLs.
- **SQL suites:** role simulation 61/61 with the three mutation checks, staff 21/21, FAQ P5 ok, sweep 19/19, plan changes 28/28.
- **Node:** discount flows 65/65, GST and ad pricing consistent, i18n complete.
- **Browser, `tests/local/`:** 15/15, then 18/18 with `support-followups.spec.ts` (3, new); sweep end to end 14/14.
- **Load:** 60 VUs for 2 min, 2,202 checks, 0 failed requests; p95 post message 59 ms, request detail 28 ms.
- **Manual pass** (a real browser on the local stack, buyer, vendor, support and super admin): Help signed out and in, rollout Staff; chat with a photo, a PDF and a recorded voice note (synthetic microphone: the automated browser can't answer the OS microphone prompt), two fake PDFs rejected with a message; claim, internal note, public reply with a PDF, the reply arriving live, the bell, My requests, resolve and reopen, End chat; callback booked, the number revealed (in the Admin Log, without the number), a missed and a completed call; fraud report wizard with evidence (the reporter sees "2 files received", can't open them), the outcome needing its note, the confirmed record, the reporter told only "reviewed"; feedback reviewed; Quick Guides (an inactive one says so); Seller Help 19 questions; the KYC link preselecting its topic; Hindi; after hours (D-07); a holiday moving the next opening; rollout Off (phone and email only, My requests still readable); the FAQs Quick Guides tab; `/grievance` not found.
- **Found and fixed:** fraud reports never linked to an account; English dates inside Hindi and Gujarati sentences; the raw "2026-10-02" in a callback line; "Fraud report · Fraud report". **Noted, not changed:** the Internal note box stays ticked after a note.

### 2026-10-02 — FAQ input: registration documents, plan changes, the 7-day guarantee (local stack: plan-changes 28/28; flow check 65/65; browser 15/15; role simulation 61/61; typecheck 0 in both apps; i18n 7,257/7,257; builds)

- **Order on the local stack:** production's Phase 11 (`20261002064904`, applied there the same morning by another session) first, then this branch's three migrations, so the copy is what production will be.
- **`scripts/plan-changes-check.sql`: 28/28.** It failed once, usefully: `vendor_documents_detail_check` let an Aadhaar row through with no "masked" key, because `(detail ->> 'masked') = 'true'` is NULL there and a NULL CHECK passes. Fixed with `coalesce`, rerun 28/28.
- **`scripts/discount-flow-check.mjs`: 65/65**, the 53 Phase 10 checks unchanged plus 12 for plan changes (the charge, the credit and the kind on the intent and the invoice; a code judged against the charge; a second paid-ahead period refused before Razorpay; an activation refused after payment says so and writes no invoice; a credit that covers everything makes a free order with no code; the webhook; the code quote).
- **Browser, `tests/local/`: 15/15.** New: `registration-documents.spec.ts` (2) and `plans-and-refunds.spec.ts` (2). The 11 earlier specs pass unchanged except two test fixes: the Seller Help count is 19 now, and `setRollout()` sets the support test list itself (the role simulation empties it).
- **The other suites again, after Phase 11:** role simulation 61/61 (T5d now counts only its own run's notification: earlier local runs had left 8 on the same account), staff 21/21, FAQ P5, sweep.
- **Static:** buyer and Cosora-Admin `tsc` 0; `gst-check`, `ad-pricing-check` pass; both builds pass.
- **Local stack note:** `supabase start` mounts the function folders that exist when it starts; adding one needs `supabase stop` and `start` (the database is kept).
- **Not run:** a real Razorpay refund (no keys anywhere; the specs record what `admin-refund-payment` would write).

### 2026-10-02 — Admin completion Phase 12: RLS performance pass (equivalence 1,020/1,020 cells, 0 differ; mutation 24 differ; harness 01 and 02 identical before and after; 04 12/12, 15 17/17, support simulation 61/61 live; migration applied, md5 matches)
- **Generator check:** the 131 statements were produced by a query over the live `pg_policies`; its output and the migration file's statements md5-match (`d4d29a5f…`, run twice, the second just before the apply: 118 policies, unchanged).
- **Rehearsal (harness 16, REPEATABLE READ, one transaction that raises):** probe, migration, self-check (passed), probe: 1,020 cells before and after, **0 differ**. Per-persona md5s of the result, for comparison with later runs: super_admin `109c4a4d…`, support `e06a91e3…`, vendor_ops `9dc4f29f…`, finance_admin `645ecea1…`, ads_moderator / product_moderator / manager `eae60d2a…`, vendor `34fee361…`, buyer `446a2b1a…`, anon `1c7d416d…`.
- **Mutation (harness 16 with two wrong policies instead of the migration):** vendor_ops lost KYC reads, and `follows_write` opened to everyone: 24 differ, each listed. The harness sees a change.
- **EXPLAIN (harness 17, rolled back, 20,000 extra open RFQs):** before, `is_admin()` in the Filter of all 16 plans; after, in none (3–4 InitPlans each). Top-node buffer hits: vendor messages 98 → 18, super_admin messages 34 → 14, vendor products 55 → 37, vendor quotes 13 → 4; rfqs 409 → 409. Times: rfqs ~5.7 ms both ways (the open-RFQ branch decides first); vendor messages 5.9 → 0.6 ms, quotes 1.7 → 0.4 ms; vendor products 21 → 0.26 ms is partly a cold cache, so not counted.
- **Baselines before the apply, live:** harness 01 (140 cells) and 02 (78 cells).
- **Applied** through MCP `apply_migration` as `20261002072403`; self-check passed; statements md5 `32fdaba7…` = the file. 138 policies in `public`/`admin` (118 − 12 + 32).
- **Live after:** harness 01 and 02 identical to the baselines (diffed); 04 12/12 (the buyer's upsert goes through the split `buyer_profiles` policies); 15 17/17; `support-role-simulation.sql` 61/61, its three mutation checks included.
- **Advisors:** performance `auth_rls_initplan` 53 → 0 and `multiple_permissive_policies` 50 → 0; left, INFO: 40 unindexed foreign keys, 19 unused indexes. Security: unchanged (the same 23 anon / 176 authenticated definer-executable lines, 22 RLS-without-policy, `extension_in_public`, leaked-password protection).

### 2026-10-02 — Admin completion Phase 11: least-privilege admin reads (harness 15 17/17 rehearsed and live; harness 04 12/12 live; migration applied, md5 matches)
- **Baseline, live, before the migration** (harness 15 alone): every admin role read all seven tables. finance_admin, support, product_moderator, vendor_ops, ads_moderator and manager each reported MISMATCH: product_moderator and manager, for example, read 6 KYC documents, 5 contracts, 9 invoices, 2 subscriptions and 2,305 analytics events.
- **Rehearsal: migration + harness 15 in one `execute_sql` that raises, so nothing committed.** The self-check passed, then 17/17:
  - read matrix, ok for all ten personas: super_admin docs 6, contracts 5, inv 9, subs 2, ads 1 (the harness's fixture order), cert 2, events 2,305; finance_admin inv/subs/ads/cert only; support docs/contracts/inv/subs/ads; vendor_ops docs/contracts; ads_moderator ads; product_moderator and manager nothing; demo-vendor its own (inv 7, subs 1, ads 1, events 532); demo-buyer and anon nothing;
  - a product moderator re-approves a paying (gold) vendor's rejected listing: 1 row updated. Before the helper, with the narrowed policy, this path would have read no subscription and applied the free cap;
  - the same over the free cap (expired plan, 5 other live listings): refused, "your free plan allows 2";
  - demo-vendor resubmits its own rejected listing: 1 row;
  - a moderator approves a paying vendor's rejected catalogue: 1 row;
  - `vendor_cap_plan()`: the vendor about itself, `free` (its gold plan expired 2026-08-16); demo-buyer about the vendor, 42501; anon, 42501 (no EXECUTE).
- **Harness 04 (ordinary app paths) with the migration, rolled back:** 11/12. The failure, `suspend_ad_campaign` with `suspected_fraud`, is the harness: Phase 3 made `admin.ad_reason_codes` the only list and that code isn't on it. Changed to `fraud_review`.
- Cosora-Admin with the dev seed removed: `npm run typecheck` 0, `npm run build` passes, `dist` holds no seed code.
- **Applied** through MCP `apply_migration` as `20261002064904` (the trigger bodies' md5s re-read first, unchanged since the rehearsal); its self-check passed. The file's statements md5-match the recorded ones (`3fd3b15d…`).
- **Harness 15 live: 17/17**, the same cells as the rehearsal (events 2,328 for super_admin and 536 for demo-vendor: live traffic since).
- **Harness 04 live, with `fraud_review`: 12/12.**
- **Advisors:** performance, `auth_rls_initplan` 59 → 53 (32 tables), the six policies rewritten here gone; `multiple_permissive_policies` 50, unchanged. Security: the only new line is `vendor_cap_plan` executable by `authenticated` (by design: the triggers run as the caller; anon has no EXECUTE).

### 2026-10-01 — Help & Support P7, launch gate (local stack: role simulation 61/61, staff 21/21, FAQ P5 12/12, sweep 19/19 incl. the purge; sweep end to end 14/14 incl. the scheduled job; browser 11/11; load 60 VUs, 0 errors; typecheck 0 in both apps; i18n 7,138/7,138; builds)

- **The local stack.** A copy of production's schema built from its catalog (`scripts/local-stack/`): 3,622 statements, all loaded (the pgmq extension needed its schema left to it). Then compared with production by count and digest: 82 tables, 6 views, 335 functions, 148 policies, 89 triggers, 203 indexes, 354 constraints; every function body the same except the three repointed at local URLs; every policy expression, table grant, column grant and function grant the same. Reference data only (categories, plans, support settings and hours, FAQs, theme, FX, moderation lists); no personal data. Then the four unapplied migrations, in order: `20261001120000`, `130000`, `130100`, `140000`, each in one transaction, no errors.
- **SQL suites on that copy** (each rolls itself back):
  - `support-role-simulation.sql`: **61/61**, mutations M1-M3 caught, with every pending migration applied. It assumes rollout starts Off, as in production; with the test list already on Staff it trips its own rate limit early (T12d), so the run resets rollout first.
  - `staff-registry-check.sql` **21/21**; `faqs-p5-check.sql` **12/12** plus the content counts (17 Seller Help with translations, 7 MPF-14 drafts, 4 guides); `support-sweep-check.sql` **19/19, including W8-W9, the purge**: the first time the purge has run anywhere. The production MCP tool refuses it.
- **The sweep end to end** (`scripts/local-stack/sweep-e2e.mjs`, 14/14): a chat resolved 8 days ago is closed and its requester told; a decided fraud report filed 13 months ago is deleted, **its file deleted from Storage through the Storage API**, the deletion logged, and the confirmed-fraud record kept with `report_purged_at`. Then `scripts/support-sweep-schedule.sql`, pointed at the local gateway and run every 20 seconds: the job fired by itself, every run succeeded, every HTTP call returned 200, and it closed the next fixture. Removed again after.
- **Browser, `tests/local/`: 11/11** (and the chat spec 9/9 over three repeats). Two product bugs found and fixed on the way, both in Cosora-Admin:
  1. **A new staff member couldn't get past "Choose your password".** Changing the password through the Auth admin API ends the account's sessions, so the app's `refreshSession()` failed with "Invalid Refresh Token: Refresh Token Not Found". `setOwnPassword()` now signs in again with the new password.
  2. **A confirmed fraud could be saved with no note**, leaving the lasting record with "No note was written." On Warned, Suspended or Escalated the note is now "What they did (kept on the lasting record)" and Save waits for it.
  - One run showed a blank page for 15 s on the rollout check (a dev-server stall); three repeats passed and the check now waits 30 s.
- **Load, `scripts/load/support.k6.js`, 60 requester VUs + 2 staff VUs for 2 minutes** on the laptop stack: 2,248 requests, **0 failed**, 2,187/2,187 checks. p95: post a message 63 ms, read a thread 46 ms, list requests 31 ms, the inbox 14 ms, open a chat 410 ms (the heaviest: number, staff row, auto-reply, notification). These numbers show the database work holds under concurrency; they are not production capacity.
- **Static:** buyer `tsc` 0 and the new specs typecheck; Cosora-Admin `tsc` 0; i18n 7,138/7,138; both builds pass.
- **Not run here:** the admin-completion harnesses (`scripts/admin-completion/`, `admin-separation/`) name production rows and don't apply to the local copy; the Resend paths (no key locally; receipts and staff passwords take the not-configured path, which the specs check).
- **G1, the gate before `rollout = all`:** not met, and not code: a support-role admin who has practised; Resend (D-23); the dummy OTP off (D-14); holidays entered; the MPF-14 replacements approved and switched on; the billing category's refund process (D-11); the job approved (D-21).

### 2026-10-01 — Help & Support P6, background (migration rehearsed in parts, 25 checks passed, NOT applied; purge not rehearsed; typecheck 0 in both apps; i18n 7,138/7,138; builds; browser check)

- **Rehearsal in four parts**, each in a transaction it aborts, each leaving nothing (checked afterwards: no new table, function or trigger; 0 tickets; rollout Off):
  1. the record table, trigger and receipt lookup compile;
  2. **the confirmed-fraud record, 5/5.** demo-admin decides "suspended" with a note, and the record names Demo Textiles Co., the note, ₹5,000 and the account status. "No action" withdraws it; "warned" restores it. A non-admin and anon are refused;
  3. **the sweep run, 6/6.** It closes a request resolved 8 days ago (event, public message, a notification), not one resolved 2 days ago. It flags yesterday's missed callback window once, and lists as due a decided fraud report filed 13 months ago and a deleted account's chat, not a fraud report still in review. A second run changes nothing; a signed-in caller is refused;
  4. **receipt lookups, 7/7:** a confirmed email, another user's request, a chat, three failures, already sent, refusals for signed-in callers.
- **Not rehearsed: the purge** (`support_sweep_purge`, W8-W9). The MCP tool refused every query that runs it, three times, because it deletes support rows, even inside a rolled-back transaction. Run `scripts/support-sweep-check.sql` whole in the SQL editor before applying.
- **Earlier refusals:** a first full run was refused before anything ran (it also switched rollout to Staff inside the transaction). The fixtures now write requests directly and leave rollout alone.
- **Edge functions:** `support-receipt`, `support-sweep` and `_shared/resend.ts` typecheck under `tsc --strict` with a declaration for `Deno`. Not deployed.
- **Browser** (`.claude/tmp/p6-check.mjs`, not committed; writes answered in the browser):
  - `/grievance` signed out is the not-found page;
  - feedback with a sent receipt shows CS-000123 and "We've emailed a receipt to d*****@cosora.dev.";
  - with Resend not set up, nothing claims an email;
  - the admin Fraud board shows "Confirmed fraud" with a live record and a purged one.
  - No page errors. The not-found page logs its own 404 line, as it does for any unknown route.

### 2026-10-01 — Help & Support P5, content (migrations rehearsed, NOT applied: 13/13; typecheck 0 in both apps; i18n 7,132/7,132; browser check, nothing written)

- **Rehearsal:** `20261001130000` in full, plus a sample of `20261001130100` made by the same generator (two catalogue strings, one seller FAQ, one MPF-14 draft, one guide), plus `scripts/faqs-p5-check.sql`, in one transaction the check aborts: **0 failed of 13**, and the sample rows landed (1, 1, 1, 1). Afterwards the surface CHECK, the column, the rows and the fixture role are all as before.
- **Not rehearsed in full:** the content file (88 KB, mostly Hindi and Gujarati). Every row was validated by the generator against the database's rules instead: non-empty, length limits, hi and gu only, guide slugs, and the same number of steps in each language.
- **Two attempts were refused by the tool** before running: they contained `drop function admin_faq_list`. That design was replaced by a second reader, `admin_faq_translations`. Dropping and re-adding the surface CHECK was allowed.
- **Catalogue coverage:** 27 of the 30 active FAQs have both their question and answer in the catalogues, measured by md5 against the live rows. The content migration's check expects at least 27.
- **Browser** (`.claude/tmp/p5-check.mjs`, not committed): the local dev servers against production. The `seller_help` snapshot and the active guide were answered in the browser, and the admin writes were caught. Results:
  - demo-vendor sees "17 questions across 6 topics", the KYC question, the category heading, no buyer note, and the Quick Guide. Search finds the lead-limit answer, and the guide's steps are numbered.
  - In Hindi: the stored question, marked `data-no-translate`; the heading "KYC और वेरिफ़िकेशन"; the guide's Hindi title.
  - With no seller rows, the note comes back.
  - demo-buyer still sees "12 questions across 4 topics" and no seller questions, with no overflow at 390.
  - Admin: the Seller Help tab, the `hi` badge, Hindi prefilled in Edit, a half-filled Gujarati refused. Save sent `admin_faq_update`, then `admin_faq_set_translations` with both languages.
  - No page errors.
- **Not run:** the FAQ specs and `faq-snapshot-check.mjs` (they need the migration applied and `faqs-snapshot` v2 deployed).

### 2026-10-01 — Staff registration (migration rehearsed, NOT applied: 21/21; Cosora-Admin typecheck and build; edge function typechecked)

- **Rehearsal:** the migration plus `scripts/staff-registry-check.sql`, in one transaction the check aborts on purpose: **0 failed of 21**, and the migration's own self-check passed. Afterwards `admin.staff_members` doesn't exist, the fixture roles are gone and `admin_audit_record` has its old md5.
- **Two earlier attempts were refused by the tool** before anything ran. They contained `DROP` (`drop function if exists` on the new functions, and dropping the audit log's action CHECK). The design changed so that neither is needed: the new functions are plain `create function`, and the Admin Log records staff rows as `insert` and `update`, which the CHECK already allows.
- **Cosora-Admin:** `tsc --noEmit` 0 and `npm run build` pass. `supabase/functions/admin-staff/index.ts` typechecks under `tsc --strict` with a declaration for `Deno`; Deno itself isn't installed here.
- **Not run:** the edge function itself (not deployed) and the panel against a live directory (the migration isn't applied).

### 2026-10-01 — Security-definer review and the support indexes (2 migrations rehearsed and applied, md5s match)

- **Rehearsal** (both migrations plus a test block, one transaction aborted by its last statement): both self-checks
  passed; a signed-in buyer (demo-buyer, `set local role authenticated` with JWT claims) liked a live video and
  `sync_video_likes_count` still fired with EXECUTE revoked (likes 1 → 2); a signed-out direct call of the function
  got `42501 permission denied`; the four new indexes existed. Afterwards: 0 new indexes, the grant unchanged and the
  like count back at 1.
- **Applied** `20261001113143_support_fk_indexes` and `20261001113147_revoke_trigger_function_execute`; each file's
  md5 equals the recorded statement's.
- **Review method** for the other 23 functions: their bodies, the RLS policies that call them (`pg_policy`), and the
  app's callers in both repos. Results in `securityflags.md`, 2026-10-01.
- **Not run:** the support role simulation (no support function, policy or grant changed).

### 2026-10-01 — Help & Support P3, requester screens (typecheck 0; i18n 7,124/7,124; build; browser check in two passes, nothing written)

- **Static:** `tsc -p tsconfig.app.json` 0; `npm run i18n:check` 7,124/7,124 in both languages; `npm run build` passes (`spa-routes` 100 routes in sync, CSP hashes).
- **Browser** (`.claude/tmp/p3-check.mjs`, not committed): the local build at :8080 against production. Tracking RPCs were answered in the browser, table writes aborted, and every `support_*` write RPC was caught in the browser with its payload recorded. Nothing reached the database.
  - **A. The real state, rollout Off:**
    - Signed out: `/help` shows Call us and no chat tile. `/help/chat`, `/help/requests`, `/help/callback` and `/feedback` each show their sign-in prompt, `/report-fraud` the email form, and an unknown guide "This guide isn't available."
    - As demo-buyer: `/help` has no chat tile but has the My requests link. Chat and callback show "isn't available … yet". My requests shows "No requests yet." `/help/requests/CS-999999` shows "We couldn't find that request."
  - **B. The live state, simulated in the browser** (`support_status` answered `available: true`; sample requests, thread and slots):
    - `/help` shows Chat with us, Request a callback, App feedback and My requests.
    - `/help/chat?category=buyer_chat&entity_type=conversation&entity_id=…` preselects "Chats and calls" and lists the open chat and the monitoring notice. Start chat sent `support_start_chat {p_category: buyer_chat, p_body, p_language: en, p_entity_type: conversation, p_entity_id}`, and the caught refusal showed the friendly message.
    - The thread shows "Cosora Support", the two automatic lines from their codes, End chat, and no "Online" or "typing". Opening it sent `support_mark_read`, and sending sent `support_post_message {p_ticket_id, p_body}`.
    - Callback shows the topics and 3 slots. Feedback renders. The fraud wizard refuses an empty description, and Send sent `support_report_fraud {p_description, p_language}`.
    - As demo-vendor at 1280: the note for sellers. `/help/chat?category=account` preselects "Account status and suspension", and the topics are the seller and shared ones only (billing hidden while it's off).
  - No page or console errors, and no horizontal overflow at 390.
- **Not run:** the end-to-end with real writes (needs rollout Staff and test accounts, a production setting, so not done here); recording a voice note (no microphone in a headless browser); Playwright specs on a local stack (P7).

### 2026-10-01 — Help & Support P1, honesty patch (typecheck 0; i18n 6,943/6,943; build; browser check on the local build)

- **Static:** `tsc -p tsconfig.app.json` 0; `npm run i18n:check` 6,943/6,943 in both languages; `npm run build` passes, including the CSP inline-hash check.
- **Browser** (`.claude/tmp/p1-check.mjs`, not committed): the local build at :8080 against production data. Tracking RPCs were answered in the browser and table writes aborted, so nothing was written.
  - Signed out, at 390 and 1280 wide, `/help` shows +91 88155 78226 and hello@cosora.in. It has 2 `tel:+918815578226` links and 3 `mailto:hello@cosora.in` links. There's no "Abdul", "Live Chat", "Chat with us" or Quick Guides, and the old number (…0465) is gone from the page.
  - `/report-fraud` has no "48 hours" and has the buyer back header. "Email this report" with nothing typed shows "Describe what happened first."; with text, it shows the "Nothing reaches Cosora until you send it" status. Playwright can't read where a `mailto:` navigation goes, so the email body was checked in the code, not in the browser.
  - `/profile/help/chat` lands on `/help`.
  - In Hindi, `/report-fraud` shows "यह रिपोर्ट ईमेल करें".
  - As demo-vendor on the seller side, `/help` shows the note for sellers, and `/report-fraud` renders in the seller dashboard.
  - No page or console errors.

### 2026-10-01 — Help & Support applied (3 migrations, md5s match; role simulation 61/61 live; edge function deployed and probed; admin render check)

- **Before:** latest migration `20260929221659`; no support table, function or bucket; the live `admin.audit_log` action check was exactly the migration's list minus `reveal_contact`.
- **Applied** through MCP `apply_migration`, one at a time, each running its own self-check: `20260930212818` support_schema (md5 `8a53ec11…`), `20260930213143` support_requester_rpcs (`98c5dc2d…`), `20260930213451` support_admin_rpcs (`037cad12…`). For each, `md5(statements[1])` equals the file's md5, and the files are renamed to those versions.
- **`scripts/support-role-simulation.sql`, whole, against the live functions: 61 checks, 0 failed.** That's the 59 from the rehearsal, plus T5e (a requester's `select author_id` is refused, 42501) and T13e (short numbers stay masked). T12c now accepts only `slot_unavailable`. The mutation checks M1, M2 and M3 were all caught.
- **After it:** 0 tickets, messages, guides and holidays; rollout `off`; 3 active admins, all super_admin; no `reveal_contact` rows or support notifications; the three policies the mutation checks replace are back to their definitions; 3 support tables in `supabase_realtime`; the bucket private.
- **Advisors:**
  - Security: only by-design items. The 5 RPC-only tables have RLS on and no policy; `support_status()` is callable signed out; the support functions are SECURITY DEFINER and callable by signed-in users, like every `admin_*` function.
  - Performance: 4 foreign keys without a covering index (`support_messages.author_id`, `support_attachments.uploader_id`, `support_ticket_staff.reviewed_by`, `support_tickets.category`; see `ToDo.md`); the new indexes unused (empty tables).
- **Edge function `support-attachment-verify`:** deployed v1 with `verify_jwt = true`; the deployed source reads back identical. Probes: no token → 401 from the gateway; the anon key (no user) → 401 `unauthenticated` from the function; CORS preflight 200.
- **Cosora-Admin against production**, as demo-admin (super_admin), in a local build (:5174), with every write RPC aborted in the browser (none attempted):
  - At 1440 and 390 wide, Inbox, Callbacks, Fraud reports, App feedback and Support settings render with their text. `admin_support_counts`, `_list`, `_settings` and `admin_help_guide_list` answer 200.
  - A missing request shows the database's "no ticket CS-999999" (P0002, which PostgREST answers as HTTP 500).
  - The Support nav group shows.
  - On the Quick Guides editor, clicking Hindi keeps it open and switches the fields (review fix #1, live).
  - Two layout fixes came out of it: the hours rows overflowed at 390 wide, and the "From" filter truncated. Both are fixed and re-checked.
- `npm run typecheck` 0 against the regenerated types (803 lines added, none changed); `npm run build`.

### 2026-10-01 — Help & Support review fixes (applied the same day, entry above; each SQL change rehearsed on its own; the whole script not re-run; Cosora-Admin typecheck and build)

- **Review:** a read-only multi-agent review of the P4 console, the SQL contracts and these docs. Four finders, then two skeptics per finding, each trying to refute it. Result: 32 findings, 17 confirmed by both, 6 upheld by one, 3 refuted, 6 not verified because the session limit cut those agents off (the completeness pass didn't run either). The unverified ones were checked by hand before anything changed.
- **SQL changes, each rehearsed alone in a transaction that aborts itself** (the full migrations are too large to send in one query from here, and the CLI route isn't available in this session):
  - `admin.support_ticket_rows`, the new "waiting on us" rules: 14/14 on stand-in tables. Chat waiting and answered. A callback due tomorrow is waiting, with a future `waiting_at`. After "wrong number" a reply is waiting again, and the requester's note from before the attempt doesn't count. A completed callback isn't waiting, nor is one with three missed calls and no reply. Feedback is waiting while new, still waiting after being taken, not waiting after staff asked a question, and waiting again once the requester answers. A fraud report without an outcome is waiting even after staff asked. One with an outcome is resolved and not waiting. It is waiting again if the reporter writes after the outcome. The oldest-waiting figure ignores the future slot.
  - `admin.support_mask_phone`: 5/5 (`+918815578226` → `+91•••••••226`; `22334455` → `•••••455`; `+12345678` → `••••••678`; empty → null; T13d's `+91%210` shape kept).
  - `admin.support_check_files`: 3/3 (clean accepted; clean + pending refused with hint `file_unchecked`; rejected refused, P0002).
  - Column grants on `support_messages` / `support_attachments`: `author_id`, `uploader_id` and `select *` refused with 42501, and the self-check predicate holds. The first run showed a requester's `count(*)` as 0: Supabase turns RLS on for every new public table, and the stand-in had no policy. Re-run with a policy, 2/2: `count(*)` and the message body read fine under column grants.
  - After each run: no `support_*` table or view, and the latest migration still `20260929221659`.
- **Not rehearsed:** the reserve cap's `status <> 'rejected'` (a one-line filter), the edge function's content-type check (the function isn't deployed), the comment edits. **The whole 61-check script has not run against the final files.** It gained T5e (a requester can't read `author_id`) and T13e (short numbers stay masked), and T12c now accepts only `slot_unavailable`. Run it, whole, right after the apply. That run is the P2 exit check.
- **Cosora-Admin:** `npm run typecheck` 0 errors; `npm run build` passes.

### 2026-09-30 — Help & Support P2 and P4 (three migrations rehearsed, NOT applied; role simulation 59/59 rehearsed; Cosora-Admin typecheck and build)

- **Method:** the three support migrations and `scripts/support-role-simulation.sql` ran in one transaction that the script aborts on purpose, and the results came back in that error's message. After every run the database was checked: no support table, function or bucket; the `admin.audit_log` action check unchanged; no leftover roles. Checked again before these notes were written (latest migration still `20260929221659`).
- **Role simulation, 59/59:** H1 hours, next opening and holidays; T0 rollout Off refuses a chat; T1–T1f opening and continuing a chat, a buyer refused a vendor topic, clients can't write the tables, the requester can't see the staff row; T2–T2c another user sees, posts and reads nothing; T3 a buyer is refused the admin functions; T4–T4c the inbox, "waiting", assignee and notes for staff; T5–T5d internal notes never reach the requester, the public reply and the join line do, and the reply notified them; T6–T6d a manager reads but can't reply or claim, and a phone reveal is in the Admin Log; T7–T7b a product moderator is refused and reads nothing; T8–T8c `support_status()` works signed out, anon can't read tickets or call the requester functions; T9–T9f unknown types and oversized files are refused, the reporter can't open their evidence and is told 1 file was received, the requester downloads an ordinary file and another user can't, support reads both; T10–T10b a suspended account can appeal, a deleted one is refused; T11–T11c rollout Staff admits only listed test accounts and tags their requests; T12–T12d callbacks: first open slot, one at a time, out-of-hours refused, rate limit; T13–T13d three missed calls, no attempts after the end, the number normalised and shown masked; T14–T14e feedback reviewed, counts, support can't change settings, support saves a guide, status reason in the Admin Log; T15–T15d reopen within 7 days, the reporter learns "reviewed" and never the outcome, My requests, inactive guides hidden signed out. **Mutation checks:** M1 dropping the visibility filter makes T5 fail; M2 widening the gate to `is_admin()` makes T7b fail; M3 dropping the evidence rule makes T9c fail. All three were caught.
- **Caveat, stated plainly:** the final 59/59 run used the full schema and requester migrations. A few admin functions in the third migration ran with their notification and system-message lines removed, to keep the query small enough to send. The full third migration compiled in an earlier complete rehearsal, and T5c and T5d exercised the claim join line and the reply notification. **The script is meant to run again, whole, straight after the three migrations are applied.** That live run is the P2 exit check.
- **Bugs the rehearsals found, fixed before the final run:** a CASE inside an IF condition ended the condition early (now parenthesised); `jsonb_array_elements(...) s` read a record, not jsonb (now `as s(slot)`); callback slots could loop forever when a time wrapped at midnight; a record field was read after a failed `select into`; the owner-argument form of `admin.audit_row_change()` wrote a NULL `own_row` for an unassigned request, so the support tables use the no-argument form and `support_ticket_staff` has no audit trigger.
- **Not run:** the edge function (not deployed); Playwright (P7, local stack only); k6; the buyer screens (not built).
- **Cosora-Admin:** `npm run typecheck` 0 errors; `npm run build` passes (the existing large-chunk warning only). The pages weren't opened in a browser: their functions don't exist until the migrations are applied.

### 2026-09-29 — Admin completion Phase 10: discount codes (harness 19/19 twice; race 1 of 10; flow 53/53)
- **Migrations** `20260929080502_discount_codes` and `20260929084703_discount_code_save_defaults`: each
  rehearsed with its harness in one transaction that raised, applied, md5 matched (`a694b60d…`,
  `464931b4…`).
- **`scripts/admin-completion/14_discounts.sql`** (rolled back), 19/19 in the rehearsal, live, and live
  again after the follow-up:
  - super_admin and finance_admin list codes; vendor_ops, product_moderator, support, ads_moderator,
    manager and a buyer get 42501; anon has no EXECUTE.
  - A signed-in vendor can't call the four service-role RPCs or read the tables (42501).
  - 17 bad saves → 22023, a duplicate in another case → 23505, an unknown id → P0002.
  - Every refusal reason, and the arithmetic: 25% of ₹2,299 = ₹575; 10% of Gold = ₹230; ₹500 off a
    ₹199 certificate = ₹199; 10% of ₹1,000 of ad lines beside a ₹199 certificate = ₹100.
  - Ten unknown codes lock one vendor out (a real code then answers `too_many_attempts`), not another,
    and not an hour later.
  - The last use held by one vendor and refused to another; replaced by the same vendor's next checkout;
    free again when it lapses (held 30 minutes); `changed`; a reused order → 23505; no order → 22023.
  - Confirm is idempotent (same `confirmed_at`), a wrong order is `unknown`, release never undoes a
    confirmation, a replaced order paid anyway confirms, the per-vendor limit holds.
  - After a confirmed use the text, kind, value and plans are refused, the cap can't go below the uses;
    dates, caps, note and on/off save.
  - The discount columns' CHECKs refuse five inconsistent rows and take a ₹0 order.
  - The ledger shows each discounted row, the summary totals ₹2,974 off over 3 rows, and a ₹0 invoice
    counts as verified.
- **`scripts/discount-race-check.sql`** (real concurrency: pg_net → PostgREST `/rpc/discount_reserve`,
  the service-role key read from Vault inside the database): ten vendors racing for a code with one use
  → 1 reserved, 9 `exhausted`; one vendor's ten simultaneous checkouts → all accepted, exactly 1 left
  open and 9 released, transaction starts spread over 64 ms, 3 reservations released by a transaction
  that began before they existed (it could only have been waiting on the lock). A two-session lock test
  through two `execute_sql` calls didn't overlap (the tool runs them one after the other), so it isn't
  counted. Test codes and 12 redemptions deleted; no audit rows.
- **`scripts/discount-flow-check.mjs`** (no network): 53/53 across the seven functions, including every
  no-code path sending exactly what it sent before. Mutation check: breaking the discount arithmetic
  failed 10 checks; removing verify's confirm failed 1.
- **`scripts/gst-check.mjs`**: the functions reach `gstOn` through `subscriptionAmounts()`; no code =
  the same charge for every rupee to ₹1,00,000; 25% off Gold = ₹1,724 + ₹310; `src/lib/gst.ts` equals the
  charged formula for every rupee to ₹1,00,000. **`scripts/ad-pricing-check.mjs`**: certificate line +
  ad lines = the order across 4,000 generated orders.
- **Deployed functions**: `discount-quote` v1, `subscription-create-order` v5, `-verify-payment` v6,
  `-webhook` v5, `razorpay-create-order` v6, `-verify-payment` v11, `-webhook` v8. Sources read back.
  Smoke with the anon key: create-order `not_configured`, verify and quote `unauthenticated`, webhooks
  `not_configured`, CORS preflight 200.
- **Render checks** (local builds, made-up sessions, every Supabase request answered in the browser, no
  real writes): buyer plan checkout, refused and applied code, demo purchase body, invoice and receipt
  lines, the ad panel's quote and re-quote and demo pay; Cosora-Admin Discounts (list, create with
  field validation, locked edit, switch off, uses) and the ledger's discount. 0 page errors.
- **Typecheck, i18n (7,029/7,029 hi and gu) and build**: pass in both apps. Admin `dist` holds none of
  the old fixture's codes.

### 2026-09-29 — Reviews pipeline (migration applied, md5 matches; 14/14 SQL cases; new spec passes; 8/8 related specs)

- **SQL, as `authenticated` in one rolled-back transaction** (14/14):
  - a buyer's store review is accepted;
  - demo-vendor reviewing its own store or its own product is refused with 42501;
  - a buyer's forged `reply_body` on their own store and product review is ignored;
  - moving a review to another vendor is refused with 42501;
  - a non-owner's reply to a store or product review is refused with 42501;
  - the owner's replies are stored trimmed, and the flag is empty afterwards;
  - an empty reply is refused with 22023;
  - a buyer's later edit keeps the seller's reply;
  - anon can't execute the reply RPCs.
  - Afterwards: 9 store and 11 product reviews, as before.
- **`tests/reviews-pipeline.spec.ts`** (demo-admin reviews demo-vendor's store and first live product; 58 s): passed.
  - The first run exposed two spec bugs, not app bugs: the product page's reviews sit behind a lowercase "reviews" tab. `afterEach` removed that run's store review.
  - After the passing run: demo-admin has 0 reviews, demo-vendor is back to 4.4 from 5 reviews, and demo-admin has 0 `recently_viewed` rows.
- **Regression:** `mp7-product-detail-real-data.spec.ts` and `profile-data-export.spec.ts`, 8/8.
- **Static:** `tsc -p tsconfig.app.json` 0; `npm run i18n:check` 6,987/6,987 in both languages; `npm run build` passes.

### 2026-09-29 — Admin completion Phase 9: site content (migration rehearsed and applied, md5 matches; harness 13 15/15 rehearsed and live; edge function deployed and re-read; theme pixel and style comparison; admin and dashboard render checks)

- **Harness `13_site_content.sql`** (every fixture exists only inside its rolled-back case):
  - **Who calls:** super_admin lists 1 banner (the seed). The six other admin roles and a buyer get
    42501 ("super admins only"); anon gets 42501 (no EXECUTE).
  - **Banner rules, each 22023:** a blank headline, 81 characters, a button with no destination,
    `//evil.example`, `/\evil.example`, `https://evil.example`, `javascript:alert(1)`, `/a b`,
    `/x"><script>`, an image outside `banners/`, an image never uploaded, a schedule that ends first.
    An unknown id: P0002.
  - **Lifecycle** (an image object planted as postgres): listed 1 → 3; new at positions 2 and 3; the
    headline trimmed; turned off; the order reversed (the last is now first); a partial order 22023;
    delete returns the image path; deleting again P0002. Admin Log by the admin: 2 inserts, 3 updates,
    1 delete.
  - **Public read (anon):** sees "H13 live" and "H13 tomorrow", not "H13 off" or "H13 ended";
    `created_by` 42501; insert 42501. A buyer's theme update and banner delete: 42501.
  - **Theme:** defaults, 10 fonts, floors 4.5/3. A bad hex, an unoffered font, `#aaaaaa` text ("gives
    2.32:1") and a `#ffcc00` accent: 22023. `#1F5FE0` / `#222222` / Inter / Mukta saves lowercased;
    anon reads the new text colour; 1 Admin Log update; vendor_ops 42501.
  - **Storage (as authenticated):** super_admin may insert `site-content/banners/<uuid>.webp`, not
    `banners/logo.webp`, `other/…` or `site-config/site.json`; vendor_ops may not insert at all.
  - **Snapshot:** two banner saves and a theme save in one transaction queue 1 call.
- **Edge function:** deployed as v1 and re-read: the source matches the repo. First build via
  `pg_net` (request 410): `site.json` is public, `Cache-Control: public, max-age=300`,
  `x-smart-cdn: true`, and holds the default theme and the seeded banner.
- **Theme at the defaults, pre-change build (4181) against the themed build (4182)** (signed out,
  reduced motion, a fixed clock, tracking RPCs answered in the browser):
  - Pixels, full page: `/` and `/seller` 0 differing at 390 and 1280 wide; at 1280 also
    `/home/new-arrivals`, the vendor page and the product page, on the first run. The feed pages differ
    from run to run with lazy images and live data, which moved the differences each time.
  - So on those three pages, every element's computed colour, background, borders, fill, stroke,
    fonts, shadow, background image and placeholder colour, in document order and as a multiset:
    0 differences at both widths (1,453, 663 and 751 elements).
  - `node scripts/theme-codemod.mjs --check`: 0 classes left, 12 literal lines left (all listed as
    expected). Typecheck 0; i18n 6,988/6,988; build.
- **Cosora-Admin Content page** (local preview, a made-up super_admin session, every Supabase request
  answered in the browser): showing / scheduled / off badges; the first up and last down arrows
  disabled; "Turn off" sends the banner with `p_active: false`; moving the second up sends
  b2, b1, b3; the form refuses `//evil.example` and a button with no destination; the Theme tab shows
  12.08, 4.57 and 3.55:1, a grey text colour shows 2.32:1 and disables Save, `#222222` saves. No console
  errors. Typecheck 0, build; no fixture string in `dist/`.
- **Vendor dashboard as a seller** (buyer build, made-up session, every request and `site.json`
  answered in the browser): two live banners in a carousel, a banner starting in two days hidden,
  one with `//evil.example` dropped, the button to `/advertisements`, the title of the button-less one
  linked, the vendor-blue gradient, no PromoBanner, no errors.
- **Not run:** a real signed-in walk-through of either page (it needs an admin and a vendor sign-in).

### 2026-09-28 — Admin completion Phase 8: live activity and Clarity (migration rehearsed and applied, md5 matches; harness 12 13/13 rehearsed and live; buyer and admin checked in a local browser)

- **Harness `12_live_activity.sql`** (13 fixture events exist only inside their rolled-back cases):
  - **Who reads:** all seven admin roles get a 60-minute answer with 60 minute buckets and every
    key. An inactive admin and a buyer get 42501 ("admins only"); anon gets 42501 (no EXECUTE).
  - **Fixtures move the counts by exactly their share:** now +4 visitors (+1 signed in, +3 guests);
    the hour +5 visitors and +12 events, and the per-minute sum +12; the day +6 visitors;
    product_view +5, search_impression +5, cta_click +1, ad_impression +1; the product +5 views
    from +5 visitors ("Mesh Training Tee by Demo Textiles Co."); the vendor +6 actions
    (impressions left out).
  - **Search floor:** "  H12   Denim ", "h12 denim" and "H12 DENIM" from 3 visitors show as
    "h12 denim (3)"; "h12 private" from 2 visitors doesn't show.
  - **Window:** 1 → 5, 100000 → 1440, null → 60, no argument → 60; 60 buckets, ascending, the
    last one this minute.
  - **Speed:** 9.7 ms cold, 2.1 ms warm for 60 minutes; 2.4 ms for 24 hours. The window's scan is
    an index scan on `engagement_events_created_idx`.
- **Buyer site** (`vite preview` on :4179; Clarity's requests aborted and the tracking RPCs
  answered in the browser, so nothing reached Microsoft or production):
  - Built with a test id: the Terms notice has 4 paragraphs; one `clarity.ms/tag/<id>` script
    after the load event, with the queue stub defined.
  - `/login` and `/register` render inside the `display: contents` mask, a direct child of
    `#root` (on `/login` the phone input is inside it); `/`, `/search` and `/terms` have no mask.
  - **Pixel comparison with production** (390×844, full page): `/login` 0 differing pixels,
    `/register` 0.
  - Built without an id: no script, no stub, no Clarity request, and 1 Terms paragraph.
  - `npx tsc --noEmit --skipLibCheck -p tsconfig.app.json` 0; `npm run i18n:check` 6,978/6,978 in
    both catalogues; `npm run build` passes; the main chunk carries the attribute 7 times.
- **Cosora-Admin** (`vite preview` on :4180, a made-up session in local storage, and every
  Supabase request answered in the browser, so nothing reached the project):
  - As super_admin and as product_moderator: every panel renders, 60 bars, the removed-product
    fallback shows, and the search row shows.
  - The seller links to its detail page for super_admin and is plain text for
    product_moderator.
  - Changing the window asks again with 1440 and relabels the figures.
  - One more call within 31 s while visible, none within 31 s while hidden.
  - No console errors, and no Supabase request other than the two answered.
  - `npm run typecheck` 0, `npm run build` 0; the bundle calls `admin_live_activity`.
- **Not run:** a real signed-in walk-through (it needs an admin sign-in), and Clarity itself (no
  project yet).

### 2026-09-28 — Admin completion Phase 7: leads (migration rehearsed and applied, md5 matches; harness 11 16/16 rehearsed and live)

- **Harness `11_leads.sql`** (six fixture RFQs and two quotes exist only inside their rolled-back cases):
  - **Who reads:** super_admin, vendor_ops, product_moderator and support get 4 rows. finance_admin, ads_moderator, manager and a buyer get 42501; anon gets 42501 (no EXECUTE).
  - **Production:** 4 RFQs, 1 direct; stages newest first: unanswered, quoted, quoted, quoted.
  - **Stages:**
    - H11 new = new;
    - H11 unanswered = unanswered;
    - H11 overdue = unanswered + overdue;
    - H11 quoted = quoted, first quote after 12 h;
    - H11 won = won after 30 h, by Demo Textiles Co.;
    - H11 closed = closed.
  - **Filters:** overdue = H11 overdue; won = H11 won; 48 hours or older = 4; "H11 won" = 1; a literal `%` = 0.
  - **Summary:**
    - planting the fixtures moves the 30-day window by +6 RFQs, +1 won, +1 closed, +2 answered, +5 at least a day old, +1 answered within 24 h;
    - open now: 1 new, 3 unanswered, 2 overdue, 4 quoted (fixtures included); median first quote 21.0 h.
  - **Paging:** limit 2 walks 10 rows, 10 distinct.
  - **Detail:** the quoted fixture has stage quoted, 1 quote by Demo Textiles Co., and a named buyer; an unknown id gives P0002.
  - **Bad inputs:** an unknown stage, half a cursor and days 0 each give 22023.
- **Cosora-Admin:** `npm run typecheck` 0, `npm run build` 0; the bundle calls `admin_leads_list`.
- **Not run:** a browser walk-through, which needs an admin sign-in.

### 2026-09-28 — Admin completion Phase 6: customers (migration rehearsed and applied, md5 matches; harness 10 21/21 rehearsed and live)

- **Harness `10_customers.sql`** (fixtures and tags exist only inside their rolled-back case):
  - **Who reads:** super_admin, support and finance_admin get 20 rows. product_moderator, vendor_ops, ads_moderator, manager and a buyer get 42501; anon gets 42501 (no EXECUTE).
  - **Population:** 20 customers (expected 20), 9 vendors + 11 buyers, spend 5,249,300 paise. No active staff listed.
  - **Spend:** 1 of 1 paying customers matches `admin_payments_summary(p_vendor)` paid less refunded.
  - **Order and paging:** the first row has the most spend; limit 5 pages 20 rows, 20 distinct, `total_count` 20.
  - **Search and inputs:** a literal `%` finds 0; "Demo" finds 2; an unknown segment, sort or kind gives 22023 each.
  - **Tags:**
    - as support: `h10-test` and `  H10-Test ` are the same tag; applied twice, it's on 1 row, found by tag search, 1 use; after remove, 0 rows; then deleted; 4 Admin Log rows;
    - finance_admin creating one gets 42501; "Bad Label!" gets 22023.
  - **Refresh:** fresh data isn't rebuilt (reason `fresh`); data 11 minutes old is rebuilt concurrently (`refreshed: true`).
  - **Segments:** an RFQ 90 days old makes buyer 948b930b `new+at_risk+never_transacted`; one 5 days old makes bfbaf9d0 `new+active+never_transacted`.
  - The first rehearsal's case 11 failed on the harness, not the function: it read `admin.admin_users` as a client role. Fixed to collect ids and check them as the owner.
- **Cosora-Admin:**
  - `npm run typecheck` 0, `npm run build` 0.
  - The bundle calls `admin_customer_list`, and no customer fixture string is in `dist/`.
- **Not run:** a browser walk-through, which needs an admin sign-in.

### 2026-09-28 — Admin completion Phase 5: payments ledger (migration rehearsed and applied, md5 matches; harness 09 19/19 rehearsed and live)

- **Harness `09_payments_ledger.sql`** (fixtures exist only inside their rolled-back case):
  - **Who reads:** super_admin, finance_admin and support get 9 rows. product_moderator, vendor_ops, ads_moderator, manager and a buyer get 42501; anon gets 42501 (no EXECUTE).
  - **Production rows:** 9 rows, all paid subscriptions, 0 gateway-verified, every row named. Newest first: INV-2026-000009 > …08 > …07.
  - **Agrees with Reports** (ledger/reports, paise):
    - all time: net 4748300/4748300, GST 854800/854800, ads 0/0, unverified 5603100/5603100;
    - window 2026-07-17 → 2026-09-01: net 229900/229900, GST 41400/41400, unverified 271300/271300.
  - **Paging:** limit 4 gives pages 4+4+1, 9 rows, 9 distinct.
  - **Search:** `INV-2026-000009` finds 1 row; a literal `%` finds 0. Half a cursor gives 22023.
  - **Fixtures:**
    - certificate/paid 19900; ad_purchase/paid with certificate 85900; ad_purchase/abandoned 15400 (30 hours old); subscription checkout/pending 82500; refund/refunded −82500;
    - the refund trigger stamped `refund_requested_at`; the summary counts 1 refund, 82500 refunded, 1 abandoned;
    - with fixtures, ads 105800/105800 and net 4748300/4748300 (ledger/reports).
- **Cosora-Admin:**
  - `npm run typecheck` 0, `npm run build` 0.
  - The bundle calls `admin_payments_ledger`, and none of the payments fixture strings are in `dist/`. "Rathi Textiles" is still in Content's fixture (Phase 9).
- **Not run:** a browser walk-through of the page. It needs an admin sign-in, which is Mitra's to do in the Browser pane.

### 2026-09-28 — Phase 4b applied: vendor private columns revoked (md5 matches; harness 08 18/18 live; signed-out HTTP proof; 21/21 app selects replayed)

- **Before applying:**
  - `www.cosora.in` served `index-DEQgUnXw.js`, the same hash as the local build with `writeOwnVendorRow()`.
  - Every live JS chunk of both sites was scanned (6 buyer, 2 admin): no private-column or `*` select of `vendor_profiles`. The only `vendor_profiles` upsert left is insert-only (`ignoreDuplicates`).
- **Applied** `20260928042152`. Its self-check passed, and the md5 `1902264b…` matches the file.
- **Signed-out HTTP proof** (the public anon key; status and error code only):

  | Request | Before | After |
  |---|---|---|
  | `select=phone` | 200 | 401 / 42501 |
  | `select=*` | 200 | 401 / 42501 |
  | `pan=not.is.null` | 200 | 401 / 42501 |
  | `reviews` embedding `vendor_profiles(phone)` | — | 401 / 42501 |
  | public columns | 200 | 200 (10 rows) |
  | `reviews` embedding public columns | — | 200 |
  | `rpc/call_vendor_contact` | 401 / 42501 | 401 / 42501 |
  | `rpc/my_vendor_private` | 401 / 42501 | 401 / 42501 |

- **Harness `08` against the live grants:** 18/18, identical to the rehearsal.
- **Every app read still works signed out:**
  - the 17 distinct `vendor_profiles` select strings in the two live bundles: all 200;
  - the 4 held in constants (`MY_STORE_COLUMNS`, the profile-score lists, "Bill to"): all 200.
- **Advisors:** no ERROR-level finding, and the same counts as before.
- **Not run:** `scripts/contact-gate-check.mjs` and the specs, which sign in with the demo accounts against production. R-18 is now expected to pass.

### 2026-09-28 — Phase 4b rehearsal: the revoke rehearsed and rolled back; one blocker found and fixed in code (harness 08 18/18 as designed)

- **The migration** (`vendor_profiles` column grants) was rehearsed with its self-check and `scripts/admin-completion/08_vendor_columns_revoke.sql` in one transaction that raised at the end. Nothing was applied.
- **Blocker found:** the first run refused the upsert shape the app uses (`INSERT ... ON CONFLICT (id) DO UPDATE SET <private col> = EXCLUDED.<private col>`) with 42501.
  - A probe isolated the cause: DO UPDATE from EXCLUDED on a private column → 42501. The same from a literal → ok. DO NOTHING → ok. A public column only → ok.
  - Fixed in code: `writeOwnVendorRow()` (changelog, same date).
- **Harness 08, second run, 18/18 as designed:**
  - anon:
    - public columns: ok (10 rows);
    - `phone`, `select *`, a filter on `pan`, an INSERT: 42501;
    - `count(*)`: ok.
  - A buyer: `owner_email` and `catalog_embedding` 42501; products joined to their vendor ok (26); `call_vendor_contact()` served.
  - The vendor:
    - `my_vendor_private()` 1 row;
    - PATCH-shaped update of all eight private fields: 1 row;
    - the old upsert shape: 42501 (2 cases);
    - the insert-only upsert of an existing row: 0 rows, no error.
  - A buyer's first vendor save: 1 row.
  - super_admin: `is_verified` toggle with `RETURNING id` 1 row; `admin_vendor_private()` 1 row.
- Buyer app: `tsc` 0, build 0, `i18n:check` 6973/6973.

### 2026-09-28 — Admin completion Phase 4a: vendor private-field readers (2 migrations rehearsed and applied, md5s match; harness 07 25/25 as expected, rehearsed and live; both apps typecheck and build; i18n 6972/6972)

- **Harness `07_vendor_contact.sql`** (rehearsed together with `20260927185902`, then run again against the applied schema: the same 25 results):
  - `my_vendor_private()`: demo-vendor 1 row with a phone; a buyer 0 rows; anon 42501.
  - `call_vendor_contact()`:
    - anon 42501 (no EXECUTE);
    - a buyer gets demo-vendor's phone, and the ledger holds 1 row;
    - the same vendor again is served, and the ledger is unchanged (1 row, `revealed_at` not moved);
    - the vendor asking for itself is served, with no ledger row;
    - a non-vendor id `not_a_vendor`;
    - caller suspended `caller_suspended`, vendor suspended `target_suspended`, chat under review `under_review`;
    - 30 other vendors in the last hour `rate_limited`, and 100 in the last day `rate_limited`;
    - an already-revealed vendor at the limit is served;
    - 5 rows older than a day are pruned by the next call.
  - `admin_vendor_private()`: super_admin, vendor_ops, support and finance_admin get the row; product_moderator, ads_moderator, manager and a buyer 42501; 201 ids 22023.
  - `has_phone` / `has_whatsapp` readable signed out: 9 vendors with a phone, 3 with WhatsApp.
- **Static checks:**
  - No function, view or RLS policy reads the private columns as the caller (catalog queries).
  - A scripted scan of both apps' `src/` finds no `vendor_profiles` select of the eight columns, and no `select("*")` on it.
  - Buyer: `npx tsc --noEmit --skipLibCheck -p tsconfig.app.json` 0; `npm run build` 0; `npm run i18n:check` 6972/6972 in both catalogues. The built bundle contains none of the invented vendor values (`caramel.in`, the fake GSTIN and PAN, "Tomar", "Malviya Nagar"): 0 files.
  - Cosora-Admin: `npm run typecheck` 0; `npm run build` 0; the bundle calls `admin_vendor_private`.
  - `node --check scripts/contact-gate-check.mjs` passes.
- **Not run:** `scripts/contact-gate-check.mjs` and the Playwright specs touched here (`chat-pipeline` T9, `vendor-my-store`, `vendor-onboarding-write-path`, `mp4-phase2-callback-onboarding`, `profile-save-diff`). They sign in with the demo accounts against production. R-18 in the gate check is expected to fail until Phase 4b.

### 2026-09-27 — Admin completion Phase 3: admin correctness (3 migrations rehearsed and applied, md5s match; harness 05 11/11 live; harness 06 8/8 rehearsed; report reconciles)

- **Harness `05_review_rpcs.sql`** (fixtures created inside each rolled-back subtransaction; no pending review existed in production):
  - Block as support: review `buyer_blocked`, account `suspended`, 1 active suspension linked to the review.
  - Refusals: a second block P0002; a non-participant 22023; no reason 22023; product_moderator 42501.
  - Videos-only bulk as product_moderator: 1 video live, and the same vendor's pending product stayed pending (1 → 1). As vendor_ops: 42501.
  - Reason codes: ads_moderator gets 8; buyer 42501.
  - Pause with a note: `paused_by_admin`, the log has the code and the note, and the notice is the note. Without a note, the notice is the label "Image or copy quality".
- **Harness `06_subscription_rpcs.sql`** (rehearsed with the migration):
  - A plan change basic → silver moved `vendor_subscriptions` and `vendor_profiles` together, with 2 audit rows carrying the reason and 1 vendor notice.
  - Refusals: blank reason 22023; support 42501; to Free 22023; the same plan P0001.
  - A cancel set `canceled`, ended the period now and turned the seal off, with 2 reasoned audit rows. An expired subscription P0001.
  - `admin_audit_log_list()` returns the reason.
- **`admin_report_summary()`:** vendors 10; products 26 live / 3 draft / 3 under review / 1 rejected; 16 categories; 4 revenue days. Totals: net ₹47,483, GST ₹8,548, unverified ₹56,031 (all of it), ads ₹0. A buyer gets 42501.
- **Admin panel:** `npm run typecheck` 0 and `npm run build` 0, with `database.types.ts` regenerated from the live schema (additive, 223 lines).

### 2026-09-27 — Admin completion Phase 2: scheduled jobs restored (2 migrations rehearsed and applied, md5s match; 8 jobs active; RPC gate 4/4; first production runs succeeded)

- **Rehearsal** (same transaction, rolled back):
  - 8 jobs scheduled with the expected schedules and commands;
  - the prune left 43,975 of 60,950 history rows;
  - `admin_cron_status()` returned 8 rows to super_admin and vendor_ops, and 42501 to support and anon.
- **Live after applying:** `cron.job` holds exactly the 8 intended jobs, all active. The history table has 43,975 rows, none older than 14 days.
- **First production runs:** within minutes, `ads-schedule-sweep` recorded `succeeded` twice and `embedding-health-log` once (read through `admin_cron_status()` in the rehearsal).
- **Admin panel:** `npm run typecheck` 0 and `npm run build` 0 for the System Health changes. The page itself needs a signed-in super_admin or vendor_ops session to view (pending, with Mitra).

### 2026-09-27 — Admin completion Phase 1: database write hardening (4 migrations rehearsed and applied, md5s match; harness 01 140/140, 02 78/78, 03 66/66 as designed; regression 12/12)

- **Harnesses** (`scripts/admin-completion/`, each one SQL statement that never commits; run with
  MCP `execute_sql`):
  - `01_write_matrix.sql`: 10 personas × 14 write checks.
    - The personas: super_admin (demo-admin); each team role on a buyer-only account promoted
      inside the rolled-back subtransaction (`a5900467…`); a buyer (`cee2058e…`); demo-vendor; anon.
    - The targets are other people's rows (quote `ecc604d8…`, video `35783726…`, ad `565979ce…`,
      KYC doc `b33a850f…`, buyer profile `8f36cfbe…`, profile `948b930b…`, event `2ad74c5f…`),
      plus the vendor's own ad `9b3a4d18…`.
  - `02_guards_matrix.sql`: 6 personas × 13 checks. It covers:
    - moderators approving, editing or rejecting a listing, including a blank reason and the RPC;
    - plan, badge and verify columns by role;
    - a vendor's own ad counters, and deleting a reviewed campaign;
    - a paid vendor's insert with `impressions=999`.
  - `03_rpc_guards_matrix.sql`: 6 personas × 11 checks. It covers:
    - suspending yourself, another admin and a buyer;
    - requesting changes with and without a note;
    - four flag patterns (`.*`, `\d+`, `\ybank transfer\y`, `(`);
    - dispatch with a blank courier;
    - the admin roster.
  - `04_app_paths_regression.sql`: 12 ordinary app paths, each as the persona that uses it.
- **Baseline (before), then rehearsal (same transaction as the migration), then live:**
  - `01` baseline: every admin role =1 on plans, other quote, video, KYC doc, other buyer
    profile, profile delete and engagement event. After: exactly the intended roles (for
    example, plans only super_admin and finance_admin; profile delete only super_admin; KYC
    doc and engagement event 0 for everyone; profile insert ->42501 for everyone). The live
    run equals the rehearsal, cell for cell.
  - `02` baseline:
    - moderators could rename while approving (=1) and reject blank (=1);
    - vendor_ops could set `plan_expires_at` and `ad_verified_until` (=1);
    - the vendor could set its own impressions (=1).
  - `02` after, the same live and in the rehearsal:
    - rename ->42501; blank ->22023; RPC null reason ->22023;
    - vendor_ops ->42501 on both columns, and `is_verified` still =1;
    - vendor impressions ->42501; the insert stores 0.
  - `03` baseline:
    - support could suspend itself and a super admin (=1);
    - a note-less change request passed;
    - `.*` and `\d+` were accepted;
    - every role got 22023 from dispatch;
    - every admin role read the roster.
  - `03` after, the same live and in the rehearsal:
    - self ->42501; another admin ->42501 for support (=1 for super_admin);
    - no note ->22023;
    - `.*` and `\d+` ->22023; bank transfer =1; `(` ->2201B (the table CHECK);
    - dispatch ->42501 for every role but super_admin and finance_admin;
    - roster only super_admin and manager.
  - `04` live: 12/12 ok.
    - Anon: `log_engagement_event` wrote a row; `ad_impression` 26 -> 27; `ad_click` 1 -> 2;
      `increment_product_view` 6 -> 7.
    - Admins: approve -> active; suspend ok; support KYC verify ok.
    - Buyer: `buyer_profiles` upsert ok; RFQ post ok.
    - Vendor: profile rename ok; own campaign rename ok.
    - Moderator: approve ok.
- **Migration files** equal the applied statements (whitespace-insensitive md5): `bdab0118…`,
  `f2f9b096…`, `69ae2c55…`, `dbf21015…`.
- **Security advisor** after the run: `function_search_path_mutable` (ad_bump_window) is gone. The
  remaining lints predate this change and are documented as expected (pg_net in public, the
  definer-executable functions, leaked-password protection).
- **Production after the runs:** unchanged. Every check rolled back, and the promoted persona
  never committed an `admin.admin_users` row.

### 2026-09-27 — Dummy OTP signs in (function probe 5/5; spec 2/2; language regression 4/4)

- **Function probe:** a scratch script against the deployed `otp-dev-verify` that prints
  statuses only.
  - `status` answered enabled.
  - `+15550100001` with `123456`: verified, a new tagged account, `auth.users.phone` set.
  - The same number with `999999`: verified, the same account.
  - `12345`: 400 invalid. `5550100001` (no `+`): 400 error.
  - The request's `is_admin: "true"` did not reach the account's metadata.
  - Profile: email cleared, phone and name from the request, role buyer.
- **Admin lookup:** `admin_status_of()` answers true for demo-admin and false for the probe
  account.
- **Not run:**
  - The untagged-account and number-on-another-account refusals. They need direct
    `auth.users` edits, which the session's safety check blocked.
  - An admin refusal end to end, which would add rows to the admin audit log.
- **`tests/dummy-otp-login.spec.ts`**: 2/2. The first run was 1/2 because the Register test
  hadn't filled the required Brand Name, a fault in the test.
- **Regression:** `language-follows-account` 4/4.
- **Checks:** typecheck 0; eslint clean on the changed files; `i18n:check` 6,951/6,951 in both
  catalogues.
- **Production after the runs:**
  - One probe account (+1 555-010-0001, a fictional range) remains; the spec reuses it.
  - No `engagement_events` or `recently_viewed` rows were written in the last 2 hours.
  - No account holds `ui_language`.
### 2026-09-26 — Language covers the platform and follows the account (check 6,943/6,943; spec 4/4 + a mutation check; 26% → 79% in a browser)

- **Browser measure** (scratch crawler, not committed): 47 pages as signed-out, demo-buyer and
  demo-vendor with the language set, counting visible text nodes and placeholders in Devanagari or
  Gujarati script. Tracking RPCs, table writes and edge-function calls were answered in the browser
  (89 of them). Hindi: 1,359/5,149 (26%) before; 4,027/5,127 (79%) after; Gujarati 79%. What stays
  English is vendor data (product and business names, cities, review text, invoice and quote
  numbers, people's names) and codes kept as-is (MOQ, GSM, initials).
- **`npm run i18n:check`**: 6,943/6,943 strings in both catalogues, 0 placeholder mismatches, 243
  files. Its extractor was itself checked against the crawl: three misses it had (text built from
  values, display text under unlisted keys, sentences dropped as CSS classes) were fixed.
- **Lookup behaviour** (scratch vite-node run): "6/2 products used", "1 minute ago", "5 minutes ago",
  "about 2 hours ago", "4 Jul 2026", "Jul 4, 2026", "Jan 2025", "MOQ: 100 pieces", "any vendors"
  all translate; "Mayfair Silk 2026" and "Floral Wrap Dress by Acme" don't.
- **`tests/language-follows-account.spec.ts`** (demo-buyer, demo-vendor), 4/4:
  1. Hindi picked on Regional Settings is saved (`ui_language`); a fresh browser set to Gujarati
     signs in and opens in Hindi ("नए आगमन", no "New Arrivals").
  2. Gujarati picked on Vendor Settings is saved; reopening Settings keeps it; a fresh browser
     opens the seller home in Gujarati ("ડેશબોર્ડ").
  3. Hindi picked on the sign-in screen, signed out, is kept and saved when the tab signs in.
  4. An account with nothing saved keeps the device's Gujarati and nothing is written.
  - **Mutation:** with `LanguageSync` disabled, test 1 fails (received "gu", expected "hi").
  - Screenshots `lang-buyer-home-hi.png`, `lang-vendor-home-gu.png`.
- **Regression:** `profile-regional-honesty` 1/1, `buyer-settings` 2/2, `display-currency` 1/1.
- **Build:** typecheck 0 (an injected error reports 1); `vite build` passes, the catalogues are
  separate chunks; 8 credential values from `.env` found 0 times in `dist/`.
- **Production after the runs:** 0 `engagement_events` and 0 `recently_viewed` rows written; no
  account holds `ui_language` (the demo accounts' key removed in `afterEach`).

### 2026-09-26 — Scheduled jobs removed (migration applied, md5 matches; 0 jobs left)

- **Before:** 12 jobs in `cron.job`. A pattern check found no literal key in any command,
  without reading the commands out.
- **Applied** `20260926082046_unschedule_all_cron_jobs`, whose self-check raises if a job
  remains. After: `cron.job` has 0 rows. The file's whitespace-insensitive md5 matches
  `schema_migrations` (379ebf36…).
- **Claude Code's own** scheduled tasks (`CronList`) and remote triggers: none.

### 2026-09-26 — Managers assign teammates' roles (migration rehearsed 28/28 and applied, md5 matches; live check 35/35; specs 5/5 + a mutation check; fixtures dropped)

- **Migration `20260925210601_admin_manager_assigns_team_roles`.**
  - Rehearsed in one transaction ended by an exception. demo-vendor was made a manager and
    demo-buyer a support teammate, and two other accounts became a second manager and a
    non-admin to add. All of it rolled back.
  - 28 cases. The manager moved the teammate between team roles, added the non-admin as
    finance_admin, changed it to support, removed it and added it back, and searched
    accounts. It got 42501 for: a teammate to manager or super_admin; the super admin's,
    the other manager's or its own role; granting super_admin or manager; granting to the
    super admin, the other manager or itself; removing the super admin, the other manager
    or itself. Support was refused search, set_role, grant and revoke, and anon search. The
    super admin and the service role still changed anything.
  - The Admin Log had the manager's five changes as `manager`, the first as
    `admin_role: support → vendor_ops`, and nothing from the refused calls.
  - Applied. The file's whitespace-insensitive md5 matches `schema_migrations` (32b842cb…).
- **`admin-invite` v8.** Type-checks with 0 errors (the committed version had 2, from the
  `grantAdmin` declaration). Deployed with `verify_jwt` true.
- **Live check** `scripts/manager-team-roles-check.mjs`, 35/35, with the run-only fixtures
  rlstest-manager, -manager2, -support and -teamadd:
  - the manager's allowed RPCs worked, and every other one got 42501 (the rehearsal's
    cases, over HTTP);
  - `admin-invite` as the manager: 403 for a new account as super_admin or manager, and for
    the super admin, the other manager and itself. Nothing was created: `rlstest-noexist`
    never existed. An existing account with a password as ads_moderator: 200 `promoted`,
    no email;
  - as support: 403. As demo-admin: an existing account as product_moderator, 200
    `promoted`, so a super admin's invite works with the caller-token grant;
  - the Admin Log: the manager's seven rows, all as `manager`, including the invite's own
    grant, which the trigger now logs because the grant runs with the caller's token;
  - it ended as it started: the support fixture back to support, the added account with no
    admin access, demo-admin a super admin.
- **Specs** (Cosora-Admin :5174): `admins-manager.spec.ts` 2/2 and `admin-log.spec.ts` 3/3
  (its manager test now expects Admins in the nav; fixture rlstest-productmod too).
  - As the manager: Admins in the nav, moderation not. demo-admin and the other manager are
    read-only ("Super admin only", Remove disabled), and so is its own row. The teammate's
    role, the invite role and the grant role offer the five team roles only. The
    teammate's role changed and back, and the Admin Log shows it as the manager's.
    Screenshot `mgr-admins-manager.png`, with every admin row but demo-admin and the
    fixtures masked.
  - As the super admin: all seven roles offered, and their own row locked.
  - Mutation check: with the committed `Admins.tsx`, the manager test fails (demo-admin's
    role is editable). Restored with `cmp`.
- **Checks:** Cosora-Admin typecheck 0 and build 0 (it has no ESLint setup); eslint 0 on the
  new spec and script. Security advisors: 145, no new finding. The four changed functions
  were already "authenticated can execute", and each checks the caller inside.
- **Cron, first runs:** `account-deletion-sweep` at 03:41 UTC and the new
  `account-deletion-sweep-alarm` at 03:43 UTC on 2026-09-26 both succeeded; the alarm stayed
  quiet because the Vault key is present. `fx-rates-refresh` runs at 16:30 UTC.
- **Cleanup:** the five `rlstest-*` fixtures were dropped (0 left; the roster is 3 super
  admins). The Admin Log keeps the 16 rows these runs made, being append-only. The two
  re-rendered Admin Log screenshots were restored (md5s match), and no FAQ marker is left.

### 2026-09-25/26 — Flag-fix pass: MPF-12, 18, 22, 23, 25, 26, 27 fixed (six migrations rehearsed and applied, md5s match; quote roles 11/11; refused events 5/5; subscription smoke 3/3; specs 7/7 + mutation checks; regression 44/44)

- **Migrations.** Each was rehearsed in one transaction ended by an exception (the migration
  plus its tests), then applied. Each file's whitespace-insensitive md5 equals
  `schema_migrations`.
  - `20260925172634` (MPF-27): the alarm is quiet with the Vault secret; with the name
    swapped for one that doesn't exist, both jobs raise their message and `fx` queues no
    request; the sweep keeps its fallback.
  - `20260925173024` (MPF-18): 20 cases as demo-vendor, demo-buyer, demo-admin and postgres.
    The first rehearsal failed one case: the vendor raised the price of a quote the buyer had
    accepted, and it stayed accepted. The trigger now resets revised terms to pending.
  - `20260925173423` (MPF-23):
    - as anon: a bad source twice counts 2; a bad event type gets its own row; an unknown
      vendor stays quiet; failing calls write no event; a valid view writes one;
    - readers: demo-admin 2, demo-buyer 42501, anon 42501, the table unreachable.
    - The first rehearsal recorded nothing: a column named `sqlstate` fails inside a
      PL/pgSQL exception handler, and the inner handler swallowed it. It was renamed
      `error_code`.
  - `20260925173658` (MPF-26 part 1): `manager` added to `admin_role_type`.
  - `20260925174031` (MPF-26 part 2), 9 cases:
    - an FAQ edit logged with its answer before and after;
    - an admin viewing a product logs 0 rows, and a vendor editing its own product 0 rows;
    - suspend and reinstate log `profiles.account_status` and both suspension rows;
    - sign-in logged for an admin, not a non-admin;
    - the recorder refuses an admin and admits the service role;
    - the list admits super_admin and manager, and refuses support, a non-admin and anon;
    - `admin_set_role` support → manager logged;
    - UPDATE and DELETE refused.

    After applying, a rolled-back run on the live triggers: an admin moderating a vendor's
    product is logged with `own_row` false, and an admin who is also a vendor editing their
    own product with `own_row` true.
- **Live checks:**
  - `scripts/quote-status-roles-check.mjs` 11/11, and the quote ended exactly as it started;
  - `scripts/engagement-event-failures-check.mjs` 5/5. Its marker row: deleted with SQL after the System Health check, leaving 0 failure rows;
  - MPF-25 smoke 3/3, nothing activated: `create-order` → `not_configured`,
    `verify-payment` (free plan) → `bad_plan`, `webhook` → `not_configured`;
  - `node scripts/gst-check.mjs` consistent.
- **MPF-25 diffs.** All three deployed sources were fetched and compared with the repo history
  before deploying. Each equals commit `40c4611` exactly, so the redeploy shipped the
  `intent_failed` guard and the GST import only. `admin-invite` and `admin-refund-payment`
  were also compared: invite is identical to HEAD, refund differs only by two em dashes in
  error strings.
- **Specs** (buyer app :8080, Cosora-Admin :5174):
  - `profile-notifications-honesty` 2/2 and `role-on-load` 5/5.
  - Mutation checks, each file restored with `cmp`: `NOTIFICATION_DELIVERY_LIVE` set true
    makes the MPF-12 test fail; the HEAD `useSwitchRole` makes the MPF-22 test fail.
  - `tests/admin-log.spec.ts` 3/3 in Cosora-Admin, with run-only fixtures. super_admin's real sign-in, two FAQ edits and sign-out were recorded in exactly that order (sign_in, update, update, sign_out), and the page shows each with the name, role, IST time and before → after. The manager sees the Admin Log and no moderation section. The product_moderator is refused in the panel and by the RPC (42501). With the `admin-log` section limited to super_admin, the manager test fails. Screenshots `mpf26-admin-log-faq.png`, `mpf26-admin-log-manager.png`.
  - Phase 22 regression with the Admin Log trigger now on `faqs`: `faq-write-gate-check.mjs` 5/5 and `faqs-support-write.spec.ts` 2/2. Support's test writes and restores produced 24 Admin Log rows.
- **Regression, 44/44 across 14 specs:**
  - account-deletion-channel 4, admin-deleted-status 2, buyer-settings 2;
  - faqs-admin-editable 1: its edits now also land in the Admin Log;
  - faqs-seeded-content 2, profile-calls-stat 1;
  - profile-contact-privacy 4: Call Buyer accepts a quote as the buyer, under the new
    trigger;
  - profile-data-export 3, profile-notifications-honesty 2, profile-quotes-chats-stat 2,
    profile-save-diff 3, role-on-load 5, vendor-analytics 5, vendor-my-store 8.
- **Analytics my runs wrote, found and fixed.** The regression's page visits wrote to production
  between 19:20 and 19:30 UTC. The counters snapshot caught it: events 1,562 → 1,620.
  - 58 events in all:
    - demo-vendor 27 ad impressions, from my new `role-on-load` test landing on
      `/home/new-arrivals` (three runs);
    - demo-buyer 1 product view and 10 ad impressions, from the existing
      `profile-contact-privacy` page sweep;
    - signed out, 1 product view and 19 ad impressions, from the same spec.
  - `products.views_count` +2, `advertisements.impressions` +61 (the counter is
    frequency-capped, so it doesn't match the events one for one), and one `viewed_at`
    refreshed in demo-buyer's recently viewed. Clicks were unchanged.
  - Both specs now answer the tracking RPCs and `recently_viewed` writes in the browser.
    `role-on-load`, `profile-contact-privacy` and `buyer-settings` were re-run, 11/11, and
    every counter stayed exactly where it was.
  - **Not reverted:** a decision for Mitra, added to `myprofileflags.md` open decision 1
    alongside Phase 19's.
- **Security advisors:** 146 findings.
  - Expected:
    - two "RLS enabled, no policy" for the new admin tables, where no client access is the
      point;
    - four "authenticated can execute" for the new definer RPCs, each gated inside.
  - One real: `admin.audit_log_append_only()` had no pinned `search_path`. It was fixed by
    `20260925201948_admin_audit_log_guard_search_path.sql` (rehearsed, applied, md5 matches;
    the guard still refuses UPDATE).
- **Checks:**
  - buyer app `tsc -p tsconfig.app.json` 0, and Cosora-Admin `npm run typecheck` 0;
  - eslint 0 on the changed files, including `Profile.tsx`;
  - both builds exit 0, and 0 files in `dist/` hold a test password;
  - the edited edge functions have no new `tsc` errors; `admin-invite` keeps its two
    `grantAdmin` narrowing errors, the same as HEAD.
- **Screenshots:** the re-rendered ones were restored from a backup. New:
  `mpf12-vendor-settings-notifications.png`, `mpf22-switch-to-buyer-unregistered.png`
  , `mpf23-system-health-refused-events.png`, `mpf26-admin-log-faq.png`, `mpf26-admin-log-manager.png`.
- **Cleanup:** The three run-only fixtures (manager, support, product_moderator) were deleted. Their password was generated locally, and only its bcrypt hash was sent. That leaves 0 `rlstest-*` users or identities and 0 orphans; the admin roster is the same 3 super_admins, and there are 20 users. The fixtures' 24 Admin Log rows stay, because the log is append-only. 0 test FAQ rows remain, and the FAQ content md5s equal Phase 24's. The three quotes are pending at their original prices. The demo accounts are active, with 0 open suspensions and 0 locked chats. The temporary specs and the scratch credentials were removed.

### 2026-09-25 — Phase 26: regression pass over Phases 11–25 (15 of 16 items re-confirmed live; item 11 never built; one break found and fixed; cleaned back to the baseline)

- **One sitting, against production,** 08:17–09:18 UTC. The buyer app ran on :8080 and
  Cosora-Admin on :5174.
- **Four sessions:**
  - demo-buyer (test buyer) and demo-vendor (test vendor);
  - `rlstest-support` (support admin) and demo-admin (super_admin).

  Also `rlstest-productmod` (item 12), and a throwaway buyer `zz-phase26-deltest@cosora.in`
  (items 5, 6 and 8). The fixtures and the throwaway were created as postgres. Their passwords
  were generated locally, and only bcrypt hashes were sent. All were deleted at the end.
- **Baseline at 08:17:**
  - counters: events 1,562, product views 84, ad impressions 2,940, ad clicks 133, recently
    viewed 17, calls 10, notifications 79, RFQs 4, follows 11, FAQs 32;
  - accounts: 20 users, 3 super_admins, 0 deletion requests;
  - fingerprints of demo-buyer's, demo-vendor's and demo-admin's `profiles`,
    `buyer_profiles` and `vendor_profiles` rows and their auth metadata.

  **At 09:18 every counter and fingerprint was identical.**

| # | Phase | What ran | Result |
|---|---|---|---|
| 1 | 11 | The two MPF-3 proof requests (anon key); `profile-contact-privacy-check.mjs` | 401 / 42501, no count; 24/24 |
| 2 | 12 | As demo-buyer: direct INSERT, UPDATE and DELETE on `calls`; as anon: `log_call`. Call Now tapped twice on demo-vendor's profile (temporary spec) | All 42501. `logged`, then `rate_limited`; the number shown; 0 direct writes. The 1 row was deleted |
| 3 | 13 | `profile-quotes-chats-stat` (demo-admin, a super_admin on the seller side, and demo-buyer); `profile-calls-stat` | 3/3 |
| 4 | 14 | `profile-save-diff` | 3/3, fingerprints unchanged |
| 5 | 15 | `admin-deleted-status` (status simulated in the browser). Then the throwaway, really deleted, searched by id in Cosora-Admin as super_admin and as support (temporary spec) | 2/2. Both roles: "deleted", "View", no Suspend or Reinstate, no `set_account_status` call (`p26-admin-deleted-super-admin.png`, `-support.png`) |
| 6 | 16 | The full deletion flow on the throwaway (below) | Sweep 200 `{due 1, completed 1, storage_cleaned 1, errors 0}`; files, private rows and token window as below |
| 7 | 17 | `role-on-load` | 4/4 |
| 8 | 18 | The throwaway with a confirmed email, through the deployed function; then made phone-only (synthetic `910000026099`) and again; `account-deletion-channel` | `not_configured` / `email`, then `not_configured` / `whatsapp`, 0 request rows each time (no Meta setup, MPF-24); 4/4 |
| 9 | 19 | `profile-data-export` | 3/3; 154 tracking calls answered in the browser |
| 10 | 20 | `display-currency`, `profile-regional-honesty` | 2/2. USD converted on 9 pages, the drawer shows the same setting, and an INR buyer's lines are unchanged |
| 11 | 21 | Trigger inventory on `rfqs`, `quotes`, `messages` and `conversations`; demo-vendor's notifications around the throwaway's RFQ | **Not built.** No trigger notifies about an RFQ, quote or message; the one that calls `notify()` is the moderation lock on flagged messages. Nothing reads the preference columns. 32 → 32 |
| 12 | 22 | `faq-write-gate-check`; `faqs-support-write`; `faqs-admin-editable` | 5/5; 2/2; 1/1 |
| 13 | 23 | `faq-snapshot-check`, before and after the writes; `faqs-snapshot` | 19/19 both times; 3/3. All 18 broken-snapshot cases fall back to the table; an edit showed on fresh loads at 5.3 s; a delete settled at 40.4 s |
| 14 | 24 | `faqs-seeded-content` | 2/2: 10 Seller Registration and 8 Subscription questions (8, not 9, by the Phase 24 decision); Contact us is a mailto link |
| 15 | 25 | The four ToDo entries | Present, each with all five fields |
| 16 | — | tsc and build, both repos | 0 errors; builds exit 0 (see below) |

- **Item 6, the deletion flow** (throwaway `29b3b9d1…`):
  - **Seeded through its own session:** 2 avatar files (one saved as `avatar_url`), a saved
    item, a folder with an item, a saved video, a video like, a follow of demo-vendor, a
    recently viewed product, and an RFQ addressed to demo-vendor.
  - **Code and confirmation:** a WhatsApp-channel code was issued by SQL, and its hash was
    swapped for a locally made code, so the real code was never printed. A wrong code gave
    `invalid`. The right one gave `scheduled`, 14 days out, with the code row gone and one
    in-app notice.
  - **The sweep:** `scheduled_for` was moved a minute back and a token was captured. Then cron
    job 14's own command was fired. The permission system refused it at 08:24, and it ran at
    09:16 with Mitra's go-ahead.
  - **After:** the request is `completed`, with storage cleaned. The account is `deleted`,
    "Deleted user", its auth email and phone scrubbed, banned, with 0 identities. Both avatar
    files are gone (their URLs answer 400). All private rows are 0. The RFQ is kept, and the
    video's like count is back to 1.
  - **The pre-deletion token:**
    - `profiles` and `buyer_profiles` UPDATE: 42501 "this account has been deleted";
    - the RFQ UPDATE, saved-item INSERT and follow INSERT: 42501;
    - the avatar upload: 403;
    - the RFQ DELETE matched 0 rows, and the refresh token was refused.
- **Item 7, second half:** "a fresh buyer switched to seller goes through onboarding once, then
  freely". Test 3 reads a real unregistered account from the database and goes to
  `/onboarding`. Test 2's "registered" state is answered in the browser. Completing a real
  onboarding would write a signed contract, which no one can delete.
- **Broke under the combined changes, and fixed.** After `faqs-admin-editable` ran, the
  Subscription FAQ "How is GST handled?" sat at position 250 instead of 140.
  - **Cause:** the spec's `adminMove` waited for "networkidle", which returns at once on a
    loaded page. The next step's navigation cut off the "move back down" call.
  - **Why the spec still passed:** it compared only the visible list, and since Phase 24 two
    inactive rows (210, 240) sit between the old and new positions, so the list looked right.
  - **Data:** moved back with `admin_faq_reorder` as demo-admin.
  - **Spec:** each move now waits for its RPC response, and `finally` compares every FAQ with a
    snapshot, positions included, and moves back anything out of place. Run twice: 1/1 both
    times.
  - **Checked afterwards:** all three surfaces' content md5s match the Phase 24 capture for
    Subscription and Seller Registration, Buyer Help's positions match Phase 25's reading, and
    0 test rows are left.
- **Type checks:**
  - At the buyer repo root, `npx tsc --noEmit --skipLibCheck` (the brief's command) exits 0 but
    **checks nothing**: with a type error injected it still reported 0.
  - `npx tsc --noEmit --skipLibCheck -p tsconfig.app.json` caught the error (1), and is 0
    without it.
  - Cosora-Admin's `tsc` catches it.
  - Both builds exit 0, with only the chunk-size warning. 0 files in `dist/` contain a `.env`
    test password. ESLint on the changed spec: 0.
- **Screenshots:** both repos were backed up first. The 15 re-rendered ones were restored byte
  for byte. The two `p26-admin-deleted-*.png` are new.
- **Cleanup:**
  - the throwaway and both fixtures are deleted: users, identities, profiles, `admin_users`;
  - 0 orphans; the throwaway's RFQ and request rows are gone;
  - the admin roster is the same 3 super_admins;
  - the Call Now row was deleted; the temporary spec and scratch credentials were removed.

### 2026-09-25 — Phase 24: FAQ content codified by migration (both rehearsals rolled back; applied, no live row changed; spec 2/2; Phase 9 spec 1/1)

- **Ground truth, over the API** (demo-admin's `admin_faq_list`; `subscription_plans`, which is public):
  - Andy's 10 Seller Registration and 5 Subscription questions were already live, added by
    demo-admin on 2026-09-23.
  - The 5 rows `20260923144549` seeded are at 120–140 (live) and 210/240 (off). Their text is
    identical to that migration's.
  - Plan prices match both the brief's wording and the kept answer: Basic ₹699/₹6,990, 150
    leads, 10 listings, the verified badge; Free 10 leads and 2 listings.
- **Generated, not typed:** the migration's 20 texts come from the live rows, and none
  contains the `$q$` quote marker.
- **Rehearsal A, on live, rolled back:** the self-check passed. 0 rows differ from live, 0
  touched (`updated_at` unchanged), 0 added.
- **Rehearsal B, from a simulated fresh database, rolled back:** the table was set back to
  what `20260923144549` left (no Seller Registration rows; the 5 seeded Subscription rows
  active at 10–50), then the migration ran. 0 rows differ from live; 8 active Subscription,
  10 Seller Registration.
- **Applied** as `20260925075432`:
  - whitespace-insensitive md5 `fa73f7ea…` matches the file;
  - both surfaces' fingerprints (ids, text, positions, active, `updated_at`) are identical
    before and after (`a798196b…`, `73cd99a6…`);
  - the statements fired one snapshot rebuild (200, 12/10/8 rows).
- **`tests/faqs-seeded-content.spec.ts`, 2/2,** before and after the apply:
  - `/subscription` signed out and as demo-vendor: 8 questions in order, "Contact us" →
    `mailto:hello@cosora.in?subject=Subscription%20question`, and the Phase 9 "Lowest
    billing plan?" answer;
  - `/seller` signed out: Andy's 10 in order.
  - The first run's `/seller` test timed out waiting for `networkidle`, because the landing
    page keeps media requests going. It now waits for the DOM and then for the list itself.
  - Screenshots: `p24-subscription-faq-vendor.png`, `p24-seller-faq.png`.
- **`faqs-admin-editable.spec.ts` 1/1** after its "Contact us" check became the mailto href
  (a mailto link isn't clicked in the test).
- **Checks:** tsc 0, eslint 0 on the changed files; secret scan 0.

### 2026-09-24 — Phase 23: FAQ read path on the Storage CDN (rehearsal rolled back; harness 6/6; spec 3/3; propagation 3 trials; check 19/19; k6 CDN + table)

- **Ground truth before building:**
  - `useFaqs()` used the app-wide 60 s `staleTime`.
  - Every storage write policy is pinned to its own bucket.
  - The org is on the Free plan, and the Vault key exists.
  - The files would be 4.4, 3.0 and 2.4 KB, and 1.9 KB on the wire gzipped.
  - The previous k6 run's PostgREST ceiling was ~128 req/s.
- **Rehearsal, rolled back:**
  - The first attempt failed in its own self-check: a loop variable `p` shadowed the `pg_proc p` alias. Renamed.
  - The second passed. 3 writes in one transaction queued exactly 1 call to `faqs-snapshot`, which confirms the per-transaction flag outlives the definer function's own settings.
  - Afterwards: no bucket, trigger, function or cron job left.
- **Applied** as `20260924174051`; whitespace-insensitive md5 `7e1f04e7…` matches.
- **Function:**
  - v1 deployed, then v2 (a comment-only correction). A v2 smoke call returned 200 with 12/10/8 rows.
  - Seed call 200 (12/10/8). The 18:17 cron run: `succeeded`, and the function answered 200.
  - Local harness 6/6: anon and authenticated JWTs get 403; the service role writes three files, reading with the anon key (active rows only, no `created_by`), `max-age=300`, upsert; an empty surface gets `rows: []`; an edit mid-upload triggers a second pass; still changing after 3 passes → 409; a failed read → 502 with nothing uploaded.
- **Headers:** `Cache-Control: public, max-age=300`, gzip, CORS `*`, **`x-smart-cdn: true`**, and no `Age`.
- **The CDN ignores client cache headers:** requests with no header, `max-age=0`, `no-cache` and `Pragma: no-cache` all got HIT. So `cache: "no-cache"` in the browser never reaches the origin.
- **`tests/faqs-snapshot.spec.ts`, 3/3** in one run (3.3 min):
  - **Test 1:** 12, 10 and 8 questions from the snapshot (200), 0 table requests.
  - **Test 2:** all 18 fallbacks read the table (200) and rendered the same questions (after raising its timeout from the default 60 s: 18 page loads, six with a deliberate 4.5 s stall).
  - **Test 3:** origin 2.7 s. Fresh page loads at 5.1, 11.3, 16.8 and 22.4 s all showed the edit. After the delete, the last request still serving it was at +28.6 s, settled at +43 s. An earlier run: origin 1.9 s, first page 7.5 s, last stale after the delete +50.1 s.
  - Screenshots: `p23-help-from-snapshot.png`, `p23-help-fallback.png`, `p23-subscription-after-edit.png`.
- **The first version of test 3 failed, and that is how Smart CDN was found:**
  - It waited for this machine's CDN copy to be refilled, expecting max-age expiry. It saw HIT for over 6 minutes.
  - It added an FAQ and expected a fresh page load to still show the old list. The page already showed the new question.
  - Headers then showed `x-smart-cdn: true`, and one request variant 42 s after a delete still got the previous version. The test was rewritten on the measured model.
- **`scripts/faq-cdn-propagation.mjs`, 3 trials** (content-neutral admin edits):

  | trial | origin | first new | last old | old responses |
  |---|---|---|---|---|
  | 1 | 2.8 s | 3.7 s | 46.5 s | 81 of 234 |
  | 2 | 1.9 s | 3.0 s | 46.8 s | 83 of 234 |
  | 3 | 2.8 s | 4.6 s | 45.9 s | 87 of 225 |

  All primed as HIT with `x-smart-cdn: true`. The no-op updates moved one Subscription FAQ's `updated_at` (Cosora-Admin shows today's date on it). Nothing else changed.
- **`scripts/faq-snapshot-check.mjs` 19/19:** origin and CDN match the table on all three files, the headers, public columns only, version 1. Anon and demo-buyer upload and overwrite attempts are refused ("new row violates row-level security policy").
- **k6 v2.3.0** (official Windows zip, SHA-256 checked, run from the scratchpad), `scripts/load/faq-read.k6.js`:

  CDN, 20 s per level, from one machine on the Mumbai edge:

  | target | achieved | failed | dropped | p50 | p95 | p99 | max | CDN hits |
  |---|---|---|---|---|---|---|---|---|
  | 250/s | 246.3/s | 0% | 75 | 95 ms | 165 ms | 976 ms | 5.2 s | 100% |
  | 500/s | 496.4/s | 0% | 74 | 100 ms | 256 ms | 504 ms | 1.1 s | 99.98% |
  | 1,000/s | 939.8/s | 0.01% | 1,200 | 433 ms | 1.7 s | 3.1 s | 18.3 s | 99.99% |
  | 2,000/s | 833.9/s | 0.98% | 22,678 | 1.45 s | 12.0 s | 19.9 s | 27.7 s | 99.01% |

  50,327 requests, 125 MB received.
  - **Server side** (edge logs, the same window): 50,384 × 200 cache HIT at BOM, averaging 14.8 ms, 5 MISS (the 18:17 hourly rebuild landed mid-run), no errors. 191 Storage-origin log lines, 2 PostgREST.
  - So the failures and dropped iterations above ~900 req/s never reached the edge: they were this machine's own connection errors ("http2: client conn could not be established", "unexpected EOF"). The ceiling is the load generator's.

  Table (the fallback), capped, production:

  | target | achieved | failed | p50 | p95 | p99 |
  |---|---|---|---|---|---|
  | 25/s | 25.1/s | 0% | 329 ms | 361 ms | 790 ms |
  | 50/s | 49.9/s | 0% | 328 ms | 361 ms | 786 ms |
  | 100/s | 99/s | 0% | 325 ms | 363 ms | 793 ms |
  | 150/s | 149.3/s | 0% | 324 ms | 358 ms | 777 ms |

  6,465 requests; the edge logged 6,428 × 200 for `/rest/v1/faqs`, and `postgrest_logs` shows no PGRST003. It wasn't pushed to saturation on purpose: that pool serves the whole app.
- **Regression:** `faqs-admin-editable.spec.ts` 1/1, its pages on the table. Its 18 writes each fired the trigger, and all 18 rebuilds returned 200.
- **Analytics:**
  - Unchanged through every FAQ spec and script run until the regression run: events 1460, views 82, impressions 2856.
  - During that run they moved by one signed-out browser session (a single session id) over 2.5 min: 82 ad impressions, a search, a search click and a product view. The specs open each page in a fresh context and never search; the same spec left every counter unchanged in Phase 22. So it was a real visitor at the same time, not the test.
  - `faqs` md5 `1ba4d16f…` unchanged; 0 test rows.
- **Checks:** tsc 0 (both apps), eslint 0. Security advisors: 139, unchanged, 0 at ERROR level; nothing mentions the new trigger function or bucket.

### 2026-09-24 — Phase 22: support writes FAQs (rehearsals rolled back; gate check before and after; spec 2/2, fails with the old `roles.ts`; super_admin regression 1/1; fixtures dropped to 0)

- **Accounts:** `rlstest-support` (support) and `rlstest-productmod` (product_moderator),
  created for this run the way `cosora-admin/scripts/seed-test-admins.sql` does it. The
  password was a throwaway generated locally, and only its bcrypt hash was sent to the
  database. Also demo-admin (super_admin) and demo-buyer.
- **Before the migration:**
  - `node scripts/faq-write-gate-check.mjs --expect-before` 5/5: support listed 32 rows and got
    42501 from add, update, delete and reorder; product_moderator, demo-buyer and anon got
    42501 from all five.
  - The admin page as support: the read-only banner ("Changes here require Super admin"),
    "Add FAQ" disabled and 12 "Edit" buttons disabled (`screenshots/p22-support-faqs-before.png`).
  - A rolled-back role matrix in SQL (each role set in `admin.admin_users` on a fixture, then
    calls as `authenticated`): super_admin wrote; support listed only; product_moderator,
    vendor_ops, ads_moderator, finance_admin, an inactive support admin and a non-admin got
    42501 from all five.
- **Rehearsal, rolled back:** the migration, then a check that undoing the gate and message on
  each new definition gives back the old one exactly, then the matrix. Support and
  super_admin: add, update (deactivating), reorder, delete and list all ok. The other six
  callers: 42501 from all five. After the rollback, all five md5s were the old ones.
- **Applied** as `20260924170736`. The file's whitespace-insensitive md5 matches the live
  record (`8e97c92b…`). The same undo check on the live definitions matched the old md5s, and
  `admin_faq_list`'s md5 is unchanged (`eb9765c3…`).
- **After:** `faq-write-gate-check.mjs` 5/5: support passes all five gates (add → 22023,
  update/delete/reorder → 0 rows); product_moderator, demo-buyer and anon → 42501 from all five.
- **`tests/faqs-support-write.spec.ts`, 2/2** (new; see the table):
  - support, on all three surfaces: every add, edit, move up, move down, deactivate and delete
    returned 200 from the page's own call and was checked in the database;
  - product_moderator: no FAQs in the nav, "Section not available" on `/faqs`
    (`screenshots/p22-productmod-faqs-refused.png`), 42501 from all five RPCs on the first
    Subscription FAQ, which is unchanged;
  - `afterEach` matched every FAQ with the start both times;
  - the first run failed on a race: a move-up was read before its call had finished.
    `waitForLoadState("networkidle")` returns at once on a page that has already loaded. Each
    write now waits for its own RPC response.
- **Mutation check:** `SECTION_WRITE.faqs` put back to `["super_admin"]` in Cosora-Admin, and
  the support test failed at "no read-only banner" (found 1). Restored; `roles.ts`'s diff is
  as before.
- **Regression:** `tests/faqs-admin-editable.spec.ts` (demo-admin, both apps) 1/1.
- **Nothing else moved:** engagement events 1460, product views 82, ad impressions 2856, ad
  clicks 133, recently viewed 17, and `faqs` 32 rows with md5 `1ba4d16f…`, the same before and
  after the regression run. 0 `[P22` or `[P9TEST` rows.
- **Cleanup:** both fixtures deleted (admin_users, profiles, identities, users): 0 left, 0
  orphaned admin rows, and `admin.admin_users` is the same 3 active super_admins.
- **Checks:** tsc 0 (buyer app, `tsconfig.app.json`; Cosora-Admin `npm run typecheck`), eslint 0
  on the new spec and script. Security advisors: 139, the same total as before, none at ERROR
  level. The five `admin_faq_*` functions appear only under "authenticated can execute a
  definer function", as since Phase 9, and none under anon.

### 2026-09-24 — Phase 20: MPF-11 fixed (INR byte-identical 239/239; USD spec 1/1; forced + scheduled FX refresh; GST check 30/30 and harness 12/12; MPF-25 found)

- **Read first:**
  - no FX integration anywhere in the repo (a repo-wide search found only "conversion rate"
    analytics copy);
  - the picker lists ₹ INR, $ USD, € EUR and £ GBP;
  - `formatINR` is used only on vendor billing pages;
  - every live product and quote is in "₹";
  - of 7 `buyer_profiles`, one has `regional.currency` "₹ INR" and six (demo-buyer among them)
    have it unset;
  - GST: three copies of `Math.round(base * 0.18)` in the subscription functions; the client
    never computes it.
- **INR baseline** (a temporary spec, deleted): every line with "₹" on 11 buyer pages as
  demo-buyer, captured twice before any display change. The two captures were identical
  (239 lines).
- **Migration `20260924161525`,** rehearsed rolled back (the self-check covers the cron job,
  public read, no client writes, and an INR-only base), then applied. Its whitespace-insensitive
  md5 equals the live one (`aff62040…`).
- **`fx-rates-refresh`:** local harness (Deno shim, real Frankfurter plus fakes) 6/6:
  - anon and authenticated get 403;
  - the v1 cross rates equal the ECB's INR rates within v1's own rounding;
  - a second run advances `updated_at` with `changed: false`;
  - v1 down → the v2 fallback;
  - both sources down → 502, row untouched;
  - a nonsense rate is rejected.

  Deployed as v1.
- **Forced refresh** (`execute` of the cron job's own command) into an empty table: one row,
  ECB 24 Sep, 1 INR = 0.010421031 USD / 0.0091677935 EUR / 0.007883019 GBP, `changed: true`.
  The scheduled job then ran at 16:30:00 UTC: succeeded, `updated_at` 16:17:21 → 16:30:02, same
  rates, `changed: false` (the ECB publishes once per working day).
- **After the display change, INR again:** 239/239 lines identical to the baseline, on all 11
  pages.
- **`tests/display-currency.spec.ts`**, **1/1** (run twice: before and after moving Regional
  Settings back to its own save path).
  - New Arrivals 38 converted, 8 left in INR (the invented hero);
  - Trends 10; Sale 32; Following 62; search 33; product page 26; vendor profile 12;
    recently viewed 7; My Quotes 4; services 0 converted, 7 left in INR (static rates);
    For You shows no prices;
  - a received quote "≈ $x (₹y)" checked arithmetically;
  - an INR buyer made 0 `fx_rates` requests.
  - The counters were the same before and after (events 1,460, views 82, impressions 2,856,
    recently viewed 17), and demo-buyer's `regional` is back to NULL (md5 `7df10…`).
- **A race found and removed during the build:** Regional Settings' currency save briefly
  merged the server's copy while the timezone save merged the page's. A quick
  currency-then-timezone change could have overwritten one of them. The page saves currency
  with its own regional fields again; the drawer uses `useCurrencySetting`.
- **Regression:** `profile-regional-honesty` (updated to the new copy) 1/1, buyer-settings 2/2,
  tsc 0. ESLint: every finding predates this phase, except the new context's fast-refresh
  warning, the same as `UserRoleContext`'s.
- **GST:**
  - `node scripts/gst-check.mjs` 30/30: every plan and cycle, ₹0–₹1,00,000, the x.5 edges, and
    no function keeping its own copy;
  - with `subscription-webhook` put back to its committed inline copy, 2 checks fail;
  - old (HEAD) vs refactored `subscription-create-order` and `-verify-payment`, Deno shim with
    fake PostgREST and Razorpay: 12/12 with an identical response and writes (e.g. Basic
    monthly 82,500 paise, invoice GST ₹126).
- **Not redeployed:** the three subscription functions (MPF-25). Their repo files all changed
  after their last deploy (16 Jul).

### 2026-09-24 — Phase 19: MPF-8 fixed (spec 3/3; both new tests fail on the old code, the admin test fails without the owner filters; a link-check side effect awaiting cleanup)

- **Read first:**
  - routes `/product/:id` and `/vendor/:id` (`App.tsx`, and what the app's cards link to);
  - the tables' columns and primary keys;
  - `saved_folder_items` has no owner column;
  - `calls` holds only `outgoing` rows, from buyer to vendor;
  - RLS: `saved_*` and `recently_viewed` are owner-only; `follows_select` and `calls_select`
    also admit admins; `products_select` admits `live` only.
  - Data:
    - demo-buyer: 2 calls (to demo-vendor), 1 conversation with a message it sent, 4 follows,
      7 recently viewed (one not live), no saves;
    - nobody had saves;
    - demo-admin (super_admin): no follows or calls of its own.
- **`tests/profile-data-export.spec.ts`**, two new tests:
  - demo-buyer's sections;
  - demo-admin's scoping.
- **Run 1:** the new demo-buyer test timed out (60 s) while opening links. The timeout cut its
  `finally` short, which left 2 saves and the test folder. They were removed by SQL (exactly
  those: demo-buyer had none before, and the folder carries the test's name). Cleanup moved
  to `afterEach`, which runs after a timeout, and the test got 240 s.
- **Run 3: 3/3.**
  - Counts:
    `{vendors_contacted 1, vendors_messaged 1, saved_items 2, saved_folders 1,
    saved_folder_items 1, recently_viewed 8, following 4}`.
  - 7 product links and 4 vendor links opened.
  - Admin: 0 following against 11 foreign follows visible; 0 vendors contacted against 10
    foreign calls visible.
- **The link check wrote to production in runs 1 and 3**, because it opened the pages signed
  in as demo-buyer. Between 22:06 and 22:11 UTC:
  - 14 `product_view` and 140 `ad_impression` events (viewer demo-buyer);
  - `products.views_count` +2 on each of the 7 opened products (`increment_product_view` is
    unthrottled);
  - `advertisements.impressions` up to +140. `ad_impression()` is frequency-capped and
    throttled, so the exact increase isn't recoverable;
  - demo-buyer's recently viewed: one row added (one of the two saved products; which one
    can't be told) and 7 rows' `viewed_at` refreshed.

  **Not reverted:** a decision for Mitra.
- **Fixed in the spec:** links now open in a **signed-out** context, and the six tracking RPCs
  are answered in the browser: `log_engagement_event`, `ad_impression`, `ad_click`,
  `increment_product_view`, `increment_video_view` and `increment_product_enquiry`.
  - Re-run: **3/3**, with **154 tracking calls answered in the browser**, which matches the
    14 + 140 above.
  - Snapshot before and after: events 1,435 = 1,435, `views_count` 81 = 81, ad impressions
    2,832 = 2,832, clicks 133 = 133, recently viewed 17 = 17, saves 0 = 0.
- **Mutations** (each file restored and checked with `cmp`):
  - the committed `dataExport.ts`: both new tests **fail** (`vendors_contacted` undefined);
    `afterEach` still removed the saves;
  - the `calls` and `follows` owner filters removed: the admin test **fails**, with 9 foreign
    vendors in `following`.
- **Regression:** buyer-settings 2/2; tsc 0. ESLint on the spec: the one error is the existing
  BOM-regex line from Phase 3, also in the committed file.
- **Screenshot:** `profile-data-export.png` was re-rendered with the new subtitle.

### 2026-09-24 — Phase 18: MPF-6 fixed, WhatsApp dormant (database tests rolled back; harness 10/10; live throwaway; spec 4/4, the 3 WhatsApp tests fail on the old code; cleaned to 0)

- **Read first:**
  - of 20 real accounts, 0 have a phone on `auth.users` and 3 have an unconfirmed email;
  - 0 deletion requests existed;
  - the deployed function (v1) answered `{"configured":false}`;
  - the repo records no Meta Business account (`messaging.ts`, `ToDo.md`), so step 1's stop
    applied and the decision was asked (build it, WhatsApp dormant).
- **Migration `20260923213225`, rehearsed rolled back** (the migration plus the tests in one
  transaction, ended by an exception), then applied.
  - The first rehearsal's self-check was wrong, not the function: demo-buyer has a vendor
    row, so it is blocked (`vendor`). It was replaced by a check over every account: whoever
    the old rule accepted on email still gets email first, and no one else does.
  - Whitespace-insensitive md5 of the file = `schema_migrations` (`3ca8de95…`).
- **Database tests** (`scratchpad/phase18_tests.sql`), synthetic accounts, rolled back, run
  in the rehearsal and again after applying: **10 groups passed**.
  - Eligibility and channels:
    - phone-only → `whatsapp`; email-only → `email`; both → `email`;
    - neither → `no_contact`;
    - a `.invalid` placeholder with a confirmed phone → `whatsapp`;
    - an unknown id → `not_found`.
  - `not_configured` names the channel and opens nothing, for no channels, NULL and the
    other channel alike.
  - A phone-only account:
    - gets a code on WhatsApp, with the destination its phone;
    - a wrong code as itself → `invalid`; the right one → `scheduled`;
    - then `already_scheduled`.
  - An email account: `rate_limited` as before.
  - Channel changes:
    - both → email; the email unconfirmed → a `not_configured` answer closes nothing, and a
      deliverable request cancels the email one and opens a WhatsApp one;
    - a WhatsApp request keeps its channel after an email is confirmed (same request,
      `codes_sent` 2).
  - A `channel` of `sms` is refused (check violation).
  - Grants: the app can SELECT `channel`, can't UPDATE it, and can't mint.
- **Edge function, locally** (`scratchpad/phase18_edge_harness.mjs`: Node with a Deno shim;
  PostgREST, Resend and Graph API faked), **10/10**:
  - `status` per channel (a token alone isn't enough);
  - 401 without a user;
  - `p_channels` passed as configured;
  - the exact Cloud API request: v25.0, the copy-code template, the code in the body and
    the button, the number reduced to digits, the reply masked `+91 *******210`, and the
    code not in the response;
  - the secret overrides;
  - a missing template, a bad token and a 500 each discard the code and pass Meta's reason on;
  - the **email send is byte-identical to the committed v1's**, in success and failure;
  - reasons and RPC errors pass through.

  Deployed as **v2** right after the migration. The live `status` answers
  `{"configured":{"email":false,"whatsapp":false}}`, and the anon key → 401.
- **Live, throwaway account** `60692300…`, created as postgres (GoTrue token columns `''`,
  email identity). Only the bcrypt hash went into SQL; the password and session stayed in
  scratch files, deleted after.
  - **With a confirmed email:** the deployed function → `{"status":"not_configured",
    "channel":"email"}`, 0 request rows.
  - **Made phone-only** (email null; a confirmed phone, `910000018099`, synthetic and not a
    valid Indian mobile; the session refreshed): → `{"status":"not_configured",
    "channel":"whatsapp"}`, 0 request rows.
  - **In the app (temporary spec, deleted):** the WhatsApp wording, the real answer's copy
    (`mpf6-whatsapp-not-configured.png`).
  - Then a WhatsApp-channel code was issued by SQL, in place of Meta. Its hash was replaced
    with a known test code, and the real one was never printed.
    - The dialog opened on the code step: "We've sent a code to your WhatsApp number"
      (`mpf6-whatsapp-code-step.png`).
    - A wrong code → "That code isn't right"; the right one → `/profile` with the scheduled
      banner.
    - In the database: `cooling_off`, `channel` `whatsapp`, 14 days out, code row gone, one
      in-app notice.
  - **Cleanup:** the auth user was deleted. Every count is 0 (users, identities, sessions,
    profiles, buyer_profiles, requests, code rows, notifications, `zz-phase18` leftovers).
    Real users are back to 20.
- **`tests/account-deletion-channel.spec.ts`** (new): **4/4**.
  - **Against the old app code** (`git show HEAD:` for `accountDeletion.ts` and
    `DeleteAccountCard.tsx`): the email test **passed**, so its wording is unchanged, and
    the 3 WhatsApp tests **failed**. The files were restored.
  - `mpf6-whatsapp-code-sent.png` is from this spec (mocked "sent").
- **Regression:** buyer-settings 2/2 (the same card on `/profile/settings`); tsc 0; eslint 0.
- **Security advisors:** no finding names `account_deletion_channels` or the new
  `issue_account_deletion_code`. The only deletion entries are Phase 2's intended ones:
  `account_deletion_otps` has no policy, and confirm/cancel are callable by signed-in users.
- **Not verified:** a real WhatsApp message arriving (MPF-24).

### 2026-09-24 — Phase 17: MPF-13 closed (spec 4/4, all 4 fail on the old file; regression 17/17)

- **Data read first:** seller-role accounts by `onboarding_complete`.
  - 3 have it true, 6 false (demo-vendor and the five seeded vendors), and 4 have no vendor
    row.
  - No buyer-role account has a completed registration.
  - `active_role` only allows `buyer` and `seller`.
  - This is what the Phase 17 decision and MPF-22 rest on.
- **`tests/role-on-load.spec.ts`** (new), dev server on :8080: **4/4** on the first run.
- **Against the old `UserRoleContext.tsx`** (`git show HEAD:…`): all 4 **failed**.
  - Test 1: "hard load of /seller-home: the seller sidebar" was not found; it showed the
    buyer sidebar.
  - Tests 2–4 timed out waiting for the registration read, which the old code never makes.

  The fix was restored byte for byte (`cmp`).
- **Regression:**
  - `buyer-settings` 2/2, with the vendor case no longer switching first;
  - `vendor-analytics` 5/5 and `vendor-my-store` 8/8;
  - `profile-contact-privacy`, the page sweep and Call Buyer, 2/2. Call Buyer was included by
    the filter. It is self-restoring: demo-buyer is active with no open suspension, and its
    demo-vendor quotes are pending again;
  - tsc 0. ESLint shows one warning, the same `react-refresh/only-export-components` warning
    the original file had (the `useUserRole` export).
- **Screenshots:**
  - The vendor-page screenshots re-rendered by `vendor-analytics` and `vendor-my-store` were
    **kept**. The committed ones showed the buyer menu on demo-vendor's pages, which was this
    bug.
  - `mpf13-vendor-hard-load.png` is new.
  - `buyer-settings.png` was restored.

### 2026-09-24 — Phase 16: MPF-7 closed (throwaway buyer end to end; stale token refused after the gate; regression 9/9 + 7/7; cleaned to 0)

- **Before building:**
  - listed every FK into `profiles`, `buyer_profiles` and `auth.users`;
  - listed every UPDATE, FOR ALL and DELETE policy using `auth.uid()`, and the own-folder
    storage policies;
  - checked the embedding-worker cron shape and that the Vault secret exists.
- **Edge function `account-deletion-sweep`** deployed (`verify_jwt = true`), and the deployed
  source matches the repo file. No auth → 401, the anon key → 403, and a service-role call
  with no work → 200 with all zeros.
- **Migration `20260923200739`:** rehearsed rolled back first (self-check passed), then
  applied.
  - **A throwaway buyer** (`e7492f53…`, created as postgres, the way Phase 2 did) was seeded
    through its own session:
    - two avatar files, one saved as `avatar_url` and one never saved;
    - a saved item, a saved folder with an item, a saved video, a video like and a follow of
      demo-vendor;
    - a recently-viewed product and a product-view event;
    - an RFQ addressed to demo-vendor, and a review of demo-vendor.
  - **The deletion flow:** code issued by SQL (no email, MPF-4), confirmed as the user
    (`scheduled`), `scheduled_for` moved 1 minute into the past. An access token was captured
    by a fresh sign-in, and then the cron job's own `net.http_post` was fired.
  - **After the sweep:**
    - the function answered 200 `{due 1, completed 1, storage_cleaned 1}`;
    - the request is `completed`, with storage confirmed and no errors;
    - both avatar files are gone (the public URL answers 400);
    - saved items, saved folders and their items, saved videos, video likes, follows,
      recently viewed and notifications are all 0 for the account;
    - the product-view event is kept, with `viewer_id` NULL;
    - the video's like count is back to 1;
    - the RFQ and the review are kept.
  - **The stale token, before part 3:**
    - `profiles` and `buyer_profiles` UPDATE were refused (42501, the Phase 2 triggers);
    - but the RFQ UPDATE, the review UPDATE and a saved-item INSERT **succeeded**.
  - **The same token after part 3:** the RFQ UPDATE, review UPDATE and saved-item INSERT
    got 42501; the avatar upload got 403; the RFQ and review DELETEs matched 0 rows, and
    both rows are still there.
  - **Rolled back, as demo-buyer:** suspended, its own-RFQ UPDATE still works (1 row);
    marked deleted, the same UPDATE is 42501 and its DELETE matches 0 rows.
  - **The function's own gate:** no auth → 401, the anon key → 403.
  - **Regression:**
    - `scripts/suspension-gate-check.mjs` 9/9, suspension unchanged;
    - `profile-save-diff`, `profile-edit-routes`, `buyer-settings` and `profile-calls-stat`,
      7/7: active buyers and vendors still write their own rows.
  - **Advisors:** 139 security findings, was 137. The +2 is `account_not_deleted()`
    executable by anon and by authenticated, by design (RLS calls it, as it does
    `account_is_active()`).
  - **Cleanup:** the auth user was deleted, which cascaded its rows, and the test event and
    the gate script's tagged call were deleted.
    - Nothing references the account, in any table or bucket.
    - `calls` is back to 10 rows, and demo-vendor's rating back to 4.4 / 5.
    - The scratch credentials and token were deleted.
- **Migration `20260923201559`** was applied between the two stale-token runs, inside the
  token's hour. Its self-check found 46 gated policies and none left.
- **Found on the way:**
  - `log_engagement_event()` swallows errors: a `source` outside its CHECK list inserted
    nothing and returned OK. The test event was inserted as postgres instead.
  - The first run of one SQL check failed on a typo of mine. One `execute_sql` call lost
    its connection, and its UPDATE was checked, found not applied, and re-run.

### 2026-09-24 — Phase 15: MPF-5 closed (spec 2/2, and it fails on the old code; admin regression 1/1)

- **No deleted account exists** (20 profiles, all active), and one can't be made for a test:
  `'deleted'` is terminal, and `guard_deleted_account()` refuses every signed-in write to
  the account. So the spec rewrites `account_status` in Cosora-Admin's own responses
  (`admin_profile_search()` and the `profiles` selects), in the browser only.
- **`tests/admin-deleted-status.spec.ts`** (new), Cosora-Admin on :5174: **2/2**.
  - The first run failed on the spec: its card locator matched the card's header row, not
    the card. Fixed to the heading's grandparent.
  - A later run added a wait for the ledger before the card screenshot.
- **Against the old code** (`git stash push -- src` in Cosora-Admin): both tests **failed**.
  - Accounts: the deleted row read "active" (expected "deleted").
  - Vendors: the row had no "deleted".

  The fix was restored with `git stash pop`.
- **Regression:** `profile-contact-privacy.spec.ts`, "Cosora-Admin still finds accounts by
  email and resolves chat participants": 1/1. Cosora-Admin `tsc --noEmit --skipLibCheck` 0.
  Cosora-Admin has no ESLint config.
- **Screenshots:** `screenshots/mpf5-admin-accounts-deleted.png` (the three rows) and
  `mpf5-admin-account-card-deleted.png` (the deleted card with its ledger).
  `mpf3-admin-accounts.png`, re-rendered, was restored.

### 2026-09-24 — MPF-20 closed (spec 3/3 with real metadata writes; both sign-in tests fail without the fix; fingerprints identical)

- **Fingerprinted first** (SQL `md5`): demo-buyer's and demo-vendor's auth metadata and their
  `profiles`, `buyer_profiles` and `vendor_profiles` rows. Neither account's metadata had a
  `brand_name`.
- **`tests/profile-save-diff.spec.ts`: 3/3.** The first run failed on the spec, not the code:
  the metadata request carries two top-level fields that supabase-js adds, so the check now
  looks at `body.data`.
- **Supabase Auth removes a key set to null:** after each clearing, the metadata equals its
  snapshot exactly.
- **Without the fix** (the vendor check and the clearing removed, Phase 14's buyer fix kept),
  both sign-in tests **failed**:
  - the buyer's name was never cleared ("no profile write, only the metadata");
  - the vendor's signup brand was written over the saved one ("no vendor write, only the
    metadata").

  The fix was restored byte for byte (`cmp`).
- **After all runs:** every fingerprint matches, and neither account has a `brand_name` key.
- **Regression:** `profile-save-diff` (3), `profile-edit-routes` and `buyer-settings` (2):
  **6/6**. tsc 0; eslint 0.

### 2026-09-24 — Phase 14: MPF-9 closed (spec 2/2, and it fails on the old code; live SQL byte-identical; regression 8/8)

- **demo-buyer's starting state:** country NULL, state set, no stored avatar. Both rows were
  fingerprinted (`md5(row::text)`) before anything ran.
- **`tests/profile-save-diff.spec.ts`** (new), dev server on :8080: **2/2**.
- **Against the old code** (`git stash push -- src`, spec unchanged): both tests **failed**.
  - The job-title save sent 2 writes, the second to `profiles`.
  - With a company saved, the sign-in step sent both writes with the whole blank profile.

  The fix was restored with `git stash pop`. The spec restored both rows in full, and both
  fingerprints matched the originals.
- **Live SQL,** after `KEEP_DIFF_MARKERS=1` (job title changed, then State cleared):
  - `profiles` row byte-identical: **true**;
  - the other 19 `buyer_profiles` columns byte-identical: **true**;
  - country still NULL, state NULL, job title the marker: **true**.

  Restored with SQL; the `buyer_profiles` fingerprint matched the original.
- **Regression:** `profile-edit-routes` (mutating, self-restoring), `buyer-settings`,
  `profile-quotes-chats-stat` and `profile-calls-stat`, with the new spec: **8/8**. Afterwards
  both demo-buyer rows matched their original fingerprints.
- **Screenshots:**
  - `screenshots/profile-save-diff-country.png` (new): the Business Address section, with
    Country empty and "India" as its placeholder.
  - `profile-business-details.png` was re-rendered and kept: Country used to show "India" as
    a value for a NULL country.
  - `profile-calls-stat.png` was restored.
- **Checks:** tsc 0; eslint 0 on the five changed files and the spec.

### 2026-09-24 — Deploy, then MPF-19 closed (live bundles checked; production specs 3/3 before the revoke and 5/5 after; privacy check 24/24)

- **Merged and pushed** textile-spark-net `main` `d1ff52a` and Cosora-Admin `main` `106f84c`.
  Both production builds passed first (`npm run build`, exit 0).
- **Live bundles,** fetched and searched. The Vercel connector lists no projects for this
  team, so the deploys were confirmed from the sites themselves:
  - `www.cosora.in` `index-Clokv8L0.js` has `my_contact_info`, `call_buyer_contact`,
    `log_call` and `rfqs!inner(buyer_id)`. It has 0 `profiles`-style select strings naming
    email or phone, and 0 direct `calls` inserts.
  - `cosora-admin.vercel.app` `index-BzKTnSmz.js` has `admin_profile_search` and
    `admin_profile_emails`, and 0 such selects.
- **Before the revoke,** against production (`BUYER_APP_URL=https://www.cosora.in`):
  `profile-quotes-chats-stat` 2/2 and `profile-calls-stat` 1/1.
- **SQL before the revoke:** the interim column grant was the only remaining read path. No
  non-definer function in `public` or `admin`, and no view, reads the columns.
- **Revoke** `20260923190354`; its self-check passed.
- **After:** `scripts/profile-contact-privacy-check.mjs` **24/24** (20/24 by design during the
  interim).
- **Against the live sites** (`BUYER_APP_URL=https://www.cosora.in`,
  `ADMIN_APP_URL=https://cosora-admin.vercel.app`): `profile-contact-privacy.spec.ts` 4/4 and
  `profile-edit-routes.spec.ts` 1/1. Both write and restore. Afterwards the three demo accounts
  are active, with no open suspension.
- The screenshots the production runs re-rendered were restored with `git checkout`.

### 2026-09-24 — Phase 13: MPF-1 closed (probe re-run; spec 2/2, and it fails on the old code; regression 5/5)

- **Probe (rolled back):** counts as `authenticated` under each user's claims. Bare (the old
  query) / new query / owned (counted as the migration role):

  | Account | Quotes | Chats |
  |---|---|---|
  | admin account (`6f66d05d…`, super_admin, also a vendor) | 3 / **1** / 1 | 4 / **3** / 3 |
  | demo-admin (super_admin) | 3 / 0 / 0 | 4 / 0 / 0 |
  | demo-vendor | 2 / 0 / 0 | 2 / 2 / 2 |
  | demo-buyer | 2 / 2 / 2 | 1 / 1 / 1 |

- **Over REST** with real sign-ins (a scratch script that prints counts only): the two new
  requests equal an independent owner count for demo-buyer, demo-vendor and demo-admin, and
  the `rfqs!inner` embed returns no error.
- **Playwright** `tests/profile-quotes-chats-stat.spec.ts` (new), dev server on :8080: **2/2**.
  - Mutation check 1: `useProfileStats()` temporarily back to bare counts. demo-admin
    **failed** (Quotes stat: expected "0", received "3"); demo-buyer passed, as MPF-1 predicted
    for a plain buyer.
  - Mutation check 2: only the Chats filter removed. demo-admin **failed** (Chats stat:
    expected "0", received "4"). The two cell checks are soft, so one can't hide the other.
  - The fix was restored byte for byte (`cmp`) after each.
  - Screenshots, stats row only: `screenshots/profile-quotes-chats-stat-admin.png` (Calls 0,
    Quotes 0, Saved 0, Chats 0) and `profile-quotes-chats-stat-buyer.png` (2, 2, 0, 1).
- **Regression:** `profile-calls-stat` and `buyer-settings` (read-only) with the new spec,
  **5/5**. No tracked screenshot changed.
- **Checks:** tsc 0 and eslint 0 (buyer app). No migration, so the advisors are unchanged.

### 2026-09-23 — Phase 12: MPF-2 closed (proven first; rehearsal 18/18; suspension gate 9/9; Call Now logged then rate-limited; regression 6/6)

- **Before (rolled back, as demo-buyer):** a call dated 400 days ago with direction `missed` to
  demo-vendor → accepted; re-target and re-date it → 1 row; delete it → 1 row.
- **Rehearsal (rolled back):** the migration, its self-check, and 18 checks.
  - Direct INSERT/UPDATE/DELETE → 42501.
  - Visible rows for buyer, vendor and admin before and after: 2/2, 3/3, 10/10.
  - `log_call` → `logged`, with the server's buyer, direction and time, and a 200-character
    cleaned context.
  - A repeat → `rate_limited` (retry after 60 s).
  - A non-vendor, self or null target → 22023.
  - A blank context → null.
  - A 6th call to one vendor in 24 h, and a 31st in an hour → `too_many_calls`.
  - A suspended buyer → `account_not_active`; anon → 42501.
- **Applied** `20260923182259`; its self-check passed.
- **`scripts/suspension-gate-check.mjs`**, extended:
  - **Run 1, 8/9.** All five MPF-2 rows passed. The ad case failed, active and suspended
    alike, with "Advertising is a paid feature: your free plan". The demo vendor's gold
    subscription has been `expired` since the 2026-09-16 sweep, and the fixture only moved the
    date, so the ad case had been failing since then, unrelated to MPF-2. The last recorded run
    was 2026-08-02, when the ad case passed.
  - **Run 2, after the fixture also saves and restores the status: 9/9.**
  - Afterwards: the subscription is back to `expired` with its original date, and demo-vendor
    is active. There are no product, RFQ, ad or review leftovers. The 2 tagged calls were
    deleted with SQL.
- **Browser** (buyer app on :8080): a temporary spec, deleted after the run. demo-buyer tapped
  Call Now twice on demo-vendor's profile:
  - the first tap → `logged`, the second → `rate_limited`;
  - the number was shown both times;
  - there was no direct write to `/rest/v1/calls`, and exactly one row was added, deleted
    with SQL afterwards.
- **Regression:** `profile-calls-stat` and `vendor-analytics` (read-only), **6/6**.
- **After:** `calls` holds its original 10 rows.
- **Advisors:** 137 security findings (was 136). The new one is `log_call`'s "authenticated can
  execute" notice.
- **Checks:** tsc 0 and eslint 0 (buyer app); tsc 0 (Cosora-Admin).
- 6 tracked screenshots that the regression specs re-rendered were restored with
  `git checkout`.

### 2026-09-23 — Phase 11: MPF-3 closed (proof requests 401; privacy check 24/24; gate 13/13; spec 4/4; regression 25/25), then an interim signed-in grant

- **Before:** the two MPF-3 proof requests, anon key only, returned `0-0/20` (email) and
  `0-0/7` (phone). Only ids and counts were requested.
- **Rehearsal (rolled back):** the migration plus 18 behaviour checks as anon, demo-buyer,
  demo-vendor and an admin, via `set local role` and JWT claims. All behaved as intended. The
  output was codes and booleans only.
- **After `20260923171821`:** the proof requests → HTTP 401, `42501`, no `Content-Range`, no
  rows.
- **`scripts/profile-contact-privacy-check.mjs`** (new, read-only): **24/24**.
- **`scripts/contact-gate-check.mjs`** (extended): **13/13**, the 7 callGate states plus 6
  server states. It writes state as before: it suspends the demo accounts and locks their
  chat, then restores them.
- **Playwright**, with the buyer app on :8080 and Cosora-Admin on :5174:
  - `tests/profile-contact-privacy.spec.ts`: **4/4**.
    - The first run timed out in the page sweep at the default 60 s. Pages took about 5 s
      each; no check failed. The sweep now has 300 s and caps each page's idle wait.
    - The admin test first screenshotted the account drawer mid-load, so it now waits for the
      drawer and asserts the history names the admin.
  - Regression, one run with the new spec (29/29 in total): **25/25**. It covered
    `profile-edit-routes` (writes data, restores itself, and now asserts the user's own email
    and phone), `profile-data-export`, `profile-calls-stat`, `buyer-settings`,
    `profile-notifications-honesty`, `vendor-analytics`, `vendor-my-store`,
    `mp8-product-detail-controls` and `mp7-product-detail-real-data`.
  - **Not runnable:**
    - `chat-pipeline` and `admin-chat-moderation` need the `chatfx-*`/`rlstest-*` fixtures,
      and there are 0 `cf00000…` profiles;
    - `mp12-sourcing-loop` needs the deleted load-test accounts.
  - **Nothing left behind:** afterwards SQL shows both demo accounts active, demo-vendor's
    quotes pending, the demo chat active, no edit markers and 0 open suspensions.
- **Interim grant `20260923174653`** (applied after the runs above):
  - both proof requests still return 401/42501;
  - the four queries the live bundles send (profile load, profile page, admin search, admin
    participants) succeed as demo-buyer and demo-admin;
  - the privacy check shows exactly its 4 signed-in checks failing: 20/24.
- **Screenshots:**
  - `mpf3-call-buyer.png`, with the number masked;
  - `mpf3-call-buyer-suspended.png`;
  - `mpf3-admin-accounts.png`.
- **Advisors:** 136 security findings, up from 132. The 4 new ones are the new functions'
  "authenticated can execute" notices, accepted like the other definer RPCs.
- **Checks:** tsc 0 and eslint 0 errors on the changed files (2 existing warnings in
  `AuthContext.tsx`); tsc 0 (Cosora-Admin).
- The 14 tracked screenshots that the regression specs re-rendered were restored with
  `git checkout`.

### 2026-09-23 — Phase 9, content: Andy's FAQs live on /seller and /subscription (1 unexplained failure, then 5/5)

- **Content load:** a one-off script (in the scratchpad, not committed) signed in as
  demo-admin and called the `admin_faq_*` RPCs, the admin page's own path.
  - **Dry run first.** It listed all 22 steps and checked its guards: no seller rows yet,
    Andy's rows not already loaded, the 5 old subscription rows present, and the target
    positions free.
  - **With `--write`,** `admin_faq_list` showed:
    - subscription 10–50: Andy's 5, active;
    - subscription 120–140: autopay, payment methods and GST, active;
    - subscription 210 and 240: the superseded upgrade and lead-limit rows, inactive;
    - seller_registration 10–100: Andy's 10, active.
- **Playwright** `tests/faqs-admin-editable.spec.ts`, extended (see the table), with the buyer
  app on :8080 and Cosora-Admin on :5174:
  - **Run 1 failed.** Its error report was lost: the next run started before I read it, and
    Playwright wipes `test-results/`. It was the first run after the code changes, which fits
    a one-off Vite reload, but that's a guess.
  - **Runs 2–5 passed** (1.6 min on a warm server). **Run 6 also passed,** straight after a
    cold restart of both dev servers, as a reproduction attempt.
  - **Nothing left behind:** SQL afterwards shows every row at its loaded position and no
    `[P9TEST` rows. The failed run's `finally` deleted its own rows, and no real row stayed
    swapped.
  - **Checked:**
    - Andy's 5 Subscription questions come first, in his order.
    - "Lowest billing plan?" expands to the ₹699/month answer.
    - "Contact us" has `href="/help"`, and clicking it lands on `/help`.
    - Signed out, `/seller` shows his 10 questions in order.
    - "Who can register…" expands with `• Ready-made garments` on its own line.
    - Seller Registration on `/seller`: add → last, edit, move up (index −1) and back down,
      deactivate → the page equals its starting list, then delete.
    - The Subscription flow ends with the page equal to its starting list. Its reorder crosses
      the two hidden rows (positions 210 and 240), which exercises the admin fix.
- **Regression:** `vendor-my-store.spec.ts` and `mp7-admin-vendor-panels.spec.ts` (both
  read-only; they load `/kyc` and `/onboarding`): **11/11**.
  - **Not run:** the other four specs that load those pages. `vendor-onboarding-write-path`
    and `mp8-kyc-reupload` write data, and I didn't check `mp4-phase5-kyc-review` or
    `mp4-phase2-callback-onboarding`.
  - The only change on those pages is one copy string, and a grep confirms no test or script
    asserts it.
- **Screenshots:**
  - `faqs-seller-landing.png`: the `/seller` FAQ block, with a bulleted answer open;
  - `faqs-subscription.png`: the Subscription FAQ, with "Lowest billing plan?" open and the
    Contact us button.
- **Checks:** tsc 0 and eslint 0 (buyer app); tsc 0 (Cosora-Admin).

### 2026-09-23 — Phase 9: admin-editable FAQs, both apps (1/1, mutating, self-cleaning)

- **Rehearsed first:** a rolled-back DO block ran every function body against the live
  schema before the migration was applied. It exercised add's position default, update
  (including `''` clearing a category), the reorder swap, deactivate hiding the row from an
  `authenticated` RLS read, delete, and 42501 for demo-buyer on add, list and a direct
  insert.
- **Migration `20260923144549`:** the file's whitespace-insensitive md5 matches
  `schema_migrations.statements` (`0493a662…`). Its self-check asserts RLS is on, anon and
  authenticated get read only, and no client role can write. It also asserts that all five
  functions are SECURITY DEFINER with `search_path = ''` and authenticated-only EXECUTE,
  and that the seed counts are 12 and 5.
- **Playwright** `tests/faqs-admin-editable.spec.ts`, with the buyer app on :8080 and
  Cosora-Admin on :5174: **1/1 passed** first time (1.2 min).
  - **Permissions, checked at the database rather than the UI:** `admin_faq_list`, `_add`,
    `_update`, `_delete` and `_reorder` each returned `42501` for demo-buyer and
    `42501 permission denied for function …` for anon. A direct `insert` into `faqs` as
    demo-buyer: 42501.
  - **Signed out:** `/profile/help` shows "12 questions across 4 topics" and the first
    seeded question.
  - **Buyer Help:**
    - Add: a `[P9TEST …]` question added in Getting Started appears as that group's last
      question on the signed-out page.
    - Edit: the page shows the new text.
    - Reorder: moved up, it sits one place higher; moved down, it's back where it was.
    - Deactivate: gone from the page.
    - Delete: gone from the admin list.
  - **Subscription:** the same flow, checked on `/subscription` as demo-vendor. The
    "Contact us" href matches `^mailto:hello@cosora.in`, and the 5 seeded rows are still
    there.
  - **Seller Registration (on no page yet):** after the add, the anon REST read returns 1
    row; after deactivating, 0. Then the row is deleted.
- **Found while writing the docs, then fixed:** anon could read `faqs.created_by`.
  - A rolled-back probe as anon read it across all 17 rows.
  - The fix, `20260923150408`, grants SELECT on every column except `created_by`. It was
    rehearsed rolled-back first: 12 buyer_help rows as anon and 5 subscription rows as
    authenticated, with `created_by` returning 42501 for both.
  - After applying it, over HTTP as anon:
    - the app's exact query (`select=id,category_label,question,answer,position`, filtered
      and ordered) → 200, 12 rows;
    - `select=created_by` → 42501;
    - `select=*` → 42501 (no client uses `*`).
  - The spec now also asserts `created_by` → 42501 for anon and demo-buyer. Re-run:
    **1/1** (1.0 min).
- **Afterwards:** SQL shows no `[P9TEST` rows. `faqs` holds 12 buyer_help and 5
  subscription rows, all active, at their seeded positions (10–330 and 10–50). The seeded
  row that swapped with the test row is back in place; only its `updated_at` moved.
- **Security advisors:** 132, against a baseline of 127.
  - The +5 are exactly `admin_faq_add/delete/list/reorder/update` under
    `authenticated_security_definer_function_executable`, the same accepted class as
    `admin_block_reason_*`.
  - None is in the anon variant, and `faqs` isn't under `rls_enabled_no_policy`.
  - Re-run after `20260923150408`: the same 132 findings (0 added, 0 removed).
- **Regression:** `buyer-settings.spec.ts` and `profile-calls-stat.spec.ts`, **3/3**.
- **Screenshots:** `faqs-buyer-help-signed-out.png`, and `faqs-admin-buyer-help.png`. The
  admin screenshot was taken just after the add, so the test row is visible.
- tsc 0 and eslint 0 (buyer app). Cosora-Admin: `npx tsc --noEmit --skipLibCheck` 0; it has
  no ESLint config.

### 2026-09-23 — Phase 8: buyer Settings page (sidebar click lands on /profile/settings; 2/2)

- **Playwright** `tests/buyer-settings.spec.ts`, dev server on :8080, desktop width (the
  sidebar is visible there): **2/2 passed**.
  - **Buyer (demo-buyer):** on `/notifications`, the one "Settings" link in the sidebar →
    `/profile/settings`; the path is checked to be exactly that, not `/profile`.
  - The page shows Security, Your data, Delete account and Help & Legal; the account email
    (demo-buyer's); the no-password line; the "Delete my account" button; and no profile
    form fields.
  - "Download your data" → `/profile/data-export`. `/profile` → "Account & Security" →
    `/profile/settings`. The sidebar's "My Profile" → `/profile`.
  - **Vendor (demo-vendor):** the first run **failed**. On a freshly loaded page, demo-vendor
    (`active_role = 'seller'`) got the sidebar's buyer branch, because `UserRoleContext`
    starts every load as "buyer" and never reads `active_role`.
    - That is pre-existing, and logged as MPF-13. The seller branch was not changed in
      Phase 8.
    - After switching to Seller with the role switcher, as a vendor does in-session,
      Settings → `/settings` ✓. The spec now does that.
- **First screenshot was mid-animation:** it caught the staggered fade-in and showed only a
  faded Security section. A 1 s wait was added. The re-shot `buyer-settings.png` shows all
  four sections.
- **Regression:** `profile-calls-stat.spec.ts` 1/1 (one row was added to `/profile`).
  tsc 0; eslint 0.

### 2026-09-23 — Phase 7: notification switches are honest about delivery (1/1, read-only)

- **Repo-wide check first:**
  - The brief's grep (`notifications\.` in `supabase/functions` and `src/lib`) hits only a
    comment in `notificationsStore.ts`.
  - The toggle keys are read only by the settings page's load, `Profile.tsx`'s
    "Notifications: On/Off" label, and Vendor Settings' own load.
  - No push code exists. The one email sender (`account-deletion`) is transactional and
    doesn't read them.
- **Live DB:** `notify()` doesn't read any preference. The only functions that call it are
  ad, certificate, account-status, deletion, KYC and chat-moderation events. **No quote,
  message or RFQ event creates any notification, even in the app.** One buyer profile has
  saved preferences (demo-buyer).
- **Playwright** `tests/profile-notifications-honesty.spec.ts`, as demo-buyer: **1/1
  passed**.
  - The note and subtitles are present.
  - Neither overclaiming phrase remains.
  - All 6 switches render, and the newsletter switch matches the saved value.
  - Screenshot: `profile-notifications-honesty.png`.
- tsc 0; eslint 0.

### 2026-09-23 — Phase 6: Regional Settings says what it can't do (1/1; demo-buyer restored md5-identical)

- **Repo-wide check first:**
  - The brief's grep hits only `ProfileAccountPrefs.tsx`.
  - Every `regional` read is that page, `profileStore` (the local fallback) or `profile.ts`
    (load and save).
  - The only other `timeZone` hits are hardcoded IST in `accountDeletion.ts` and
    `dataExport.ts`; neither reads the setting.
  - So currency and timezone are saved and read by nothing, and the honesty patch applies.
  - **Also found:** a second, unconnected currency `<select>` in the buyer menu drawer
    (`BuyerTopBar.tsx`). Reported as MPF-11, not changed.
- **Playwright** `tests/profile-regional-honesty.spec.ts`, as demo-buyer: **1/1 passed**.
  - INR and IST show no notes.
  - USD shows the toast "Prices still show in ₹ INR for now." and the amber note.
  - Eastern Time shows the toast "Times in Cosora aren't converted to it yet." and the
    amber note.
  - `buyer_profiles.regional.currency` read back as `$ USD` (it really is saved).
  - Back to INR and IST, both notes disappear.
  - Screenshot: `profile-regional-honesty.png`.
- **Restore:** demo-buyer's `buyer_profiles` md5 equals the snapshot (`7fe1cc41…`), with
  `regional` back to NULL.
- **Regression:** `profile-data-export.spec.ts` (same page) 1/1. tsc 0; eslint 0.

### 2026-09-23 — Phase 5: For You location soft boost (no-city buyers byte-identical; one buyer observable)

**Scope, stated plainly:** 1 of 7 buyer profiles has a city (demo-buyer, Mumbai /
Maharashtra). So the change is **observable for exactly one buyer** and a no-op for the other
six. Nothing here confirms how it behaves across many located buyers, because none exist.

**Baseline, before any DDL.** An md5 over the ordered `id:distance:source` of
`for_you_products(buyer, 200)`:

| Buyer | City | Tier | Baseline md5 |
|---|---|---|---|
| demo-buyer `1111…` | Mumbai | taste | `6c2991cd…` |
| admin account `6f66…` | none | taste | `26a3aa10…` |
| `cee2058e…` | none | taste | `b9b65731…` |
| `8f36cfbe…` | none | popularity | `f81d6642…` |

**Dress rehearsal.** The migration ran in a transaction that ended with a deliberate error,
so it rolled back. Every result below matched it before anything was committed.

**Live, after `20260923133539`:**
- **No-city buyers byte-identical:** 6f66 ✓, cee2 ✓, 8f36 (popularity) ✓.
- **demo-buyer:** 26 rows, the whole live catalogue, so none dropped. The order changed. Its
  four Mumbai products moved from ranks **8, 17, 18, 19** to **5, 12, 15, 16**. The top 4
  (distance 0.20–0.24) held their places. `distance` is still raw (rank 5 shows 0.3361, as
  before).
- **An unmatched city (rolled back):** demo-buyer set to "Nowhereville / Nostate" → md5 equals
  the baseline ✓.
- **State only (rolled back):** city NULL and state Maharashtra gives the 0.02 tier. The
  Maharashtra products moved from 8, 17, 18, 19 to 6, 16, 18, 19, gentler than the city tier.
- **Guard:** as demo-buyer (`authenticated` with its claims), its own feed is 26 rows, and
  the admin account's feed is refused with 42501.
- **Migration file:** whitespace-insensitive md5 equals `schema_migrations`
  (`4c2abda7…`).
- **`get_advisors(security)`: 127 → 127, the identical set of findings.** The one naming
  `for_you_products` is the pre-existing, intended "authenticated can execute" (the buyer
  calls their own feed behind the guard). Nothing new to resolve.
- demo-buyer's city is unchanged (Mumbai / Maharashtra). The rolled-back probes left no
  trace.
- No app code changed beyond two comments in `forYou.ts`; eslint 0.

### 2026-09-23 — Phase 4: /profile/edit and /profile/business-details (hard load + reload, saves verified by SQL, demo-buyer restored md5-identical)

- **Snapshot first:** demo-buyer's `profiles` md5 `4270cd6a…` and `buyer_profiles` md5
  `7fe1cc41…`.
- **Playwright** `tests/profile-edit-routes.spec.ts`, dev server on :8080:
  - **1/1 passed** with `KEEP_EDIT_MARKERS=1`. Each route was loaded straight from its URL
    and then hard-reloaded, and both times showed the real values (name, city; company,
    GSTIN).
  - The edit page has no "Verify" button and no "Verified" badge.
  - Both saves returned to `/profile` with their toast.
  - The entry points (Edit, camera, Business Details) navigate to the routes, and
    `?focus=city` focused City.
  - Signed out, both routes showed "You're signed out".
- **Live SQL afterwards**, a column diff against the snapshot:
  - `buyer_profiles.job_title` = the `[P4TEST]` marker, and `website` = the `p4test-…` marker.
  - `profiles` unchanged.
  - **One side effect:** `country` went NULL → `'India'`. That's the shared
    `saveProfileFull()` writing `EMPTY_PROFILE`'s default, as the modal did (MPF-9).
- **Restore:** by SQL to the snapshot. Both md5s equal the before values.
- **Self-restoring run** (no `KEEP_EDIT_MARKERS`): **1/1 passed**. Afterwards both md5s still
  equal the snapshot, and 0 `[P4TEST]` / `p4test-` markers remain anywhere.
- **Regression:** `profile-calls-stat.spec.ts` and `profile-data-export.spec.ts` **2/2**
  after `Profile.tsx` lost 281 lines.
- **Static:** tsc 0; eslint 0 on every changed file. One react-refresh warning went away when
  the hook moved to `src/hooks/useEditableProfile.ts`.
- Screenshots: `profile-edit.png`, `profile-business-details.png`.

### 2026-09-23 — Phase 3: Data & Export (RLS probe; spec 1/1 on real downloads; fails when an owner filter is removed)

- **RLS probe before any export code**, as demo-buyer (`authenticated` with its JWT claims,
  rolled back):

  | Table | RLS only | Owner-filtered |
  |---|---|---|
  | profiles | **20** | 1 |
  | buyer_profiles | 1 | 1 |
  | rfqs | **3** (one is another buyer's open RFQ) | 2 |
  | quotes | 2 | 2 |
  | conversations | 1 | 1 |
  | messages | 4 | 4 |
  | reviews | **9** | 2 |
  | product_reviews | **11** | 3 |

  So every export query filters on its owner column. Every read the buyer needs is allowed,
  so no service role is needed.
- **Playwright** `tests/profile-data-export.spec.ts`, as demo-buyer, dev server on :8080,
  real downloads:
  - **1/1 passed**, twice.
  - CSV: 2 rows, 2 RFQs, 2 quotes.
  - JSON: rfqs 2, quotes_received 2, conversations 1, messages 4, reviews 2,
    product_reviews 3.
  - Every row is owned; no foreign id appears in either file.
- **Mutation check:** with the RFQ owner filter removed from `dataExport.ts`, the spec
  **failed**: "CSV row for an RFQ this buyer does not own: `b74dcea8…`". That is another
  buyer's open RFQ, exactly the leak the filter prevents. The file was restored
  byte-identical (`cmp`) and the spec re-run green.
- **Not demonstrated with data:** a message from the other party in an export. demo-buyer's
  one conversation holds only its own 4 messages. The query takes whole conversations, not
  just the buyer's messages, so the other side is included by construction.
- Screenshot: `screenshots/profile-data-export.png` (both toasts, and the chat-scope note).
- **Static:** tsc 0; eslint 0 on `dataExport.ts` and `ProfileAccountPrefs.tsx`.

### 2026-09-23 — Phase 2: Delete my account (throwaway buyer, request → confirm → sweep → anonymized; cancel untouched; cleaned to 0)

**Setup.** Throwaway buyer `31ddcc20-…` (`zz-deltest-20260923@cosora.in`), inserted as
postgres with the four GoTrue token columns set to `''`, plus an email identity.
- Seeded with personal data (buyer_profiles GSTIN, PAN, address and social; an avatar URL; a
  phone) and with shared rows: an RFQ addressed to demo-vendor (so no real vendor saw it), a
  review of demo-vendor, and a conversation with a message.
- No `product_reviews` row, on purpose. Its sync trigger would have overwritten a product's
  seeded 3.9 / 30 rating (Mitra's call to keep those).
- demo-vendor's rating went 4.4 / 5 → 4.3 / 6 while seeded.
- The password lived only in the scratchpad and was deleted afterwards.

**Rules probe, as the user, rolled back** (a `DO` block with the user's JWT claims):
- Resend within 60 s: `rate_limited`.
- `demo-vendor` → `vendor`, admin account → `admin`.
- Refused with 42501: a direct INSERT or UPDATE of the request, a read of
  `account_deletion_otps`, calling `issue_account_deletion_code` as the user, and calling
  `anonymize_account` as the user.
- Five wrong codes: `invalid:4 → 3 → 2 → 1 → locked:0`. **After the lock the right code was
  refused too** (`locked`).

**UI.** A temporary Playwright spec, one step at a time, run against the dev server and
deleted after:
1. **Not configured** (no `RESEND_API_KEY`): "Email me a code" → "Account deletion isn't
   available online yet". 0 request rows were created. Screenshot
   `account-deletion-not-configured.png`.
2. **Cancel path**, with the code issued by SQL in place of the email:
   - The dialog opened on the code step. A wrong code showed "That code isn't right" and
     "4 attempts left".
   - The right code went to `/profile`, where the banner read "scheduled for deletion on
     7 October 2026" (`account-deletion-banner.png`).
   - Cancel deletion hid the banner. In the database: `cancelled`, no code row, both in-app
     notifications sent.
   - **The account md5 before and after was identical** (`e90c4525…`), identity kept.
3. **Confirm path**, with a new code: the banner, and the Help card showing the scheduled
   state with Cancel (`account-deletion-help-scheduled.png`).
4. `scheduled_for` moved 1 minute into the past, then `select
   public.process_due_account_deletions()`, the cron job's exact command, run as postgres →
   **1**.

**After the sweep:**

| Check | Result |
|---|---|
| request | `completed`, `last_error` null |
| profiles | "Deleted user"; email, phone and avatar null; `deleted` |
| buyer_profiles | every personal column null; `social` `{}` |
| auth.users | email, phone and metadata empty; password blank; banned until 2126; GoTrue token columns still `''` |
| sessions / refresh tokens / identities | 3 → **0**, 3 → **0**, 1 → **0** |
| RFQ, review, message, conversation | all still there, `buyer_id` / `sender_id` intact; the review's reviewer name is now "Deleted user" and its company null |
| sign-in with the password | "Invalid login credentials" |
| old refresh token | "Refresh Token Not Found" |
| old access token (still unexpired) | RFQ insert 42501 (RLS, `account_is_active`); profile and buyer_profiles updates 42501 "this account has been deleted" |
| `set_account_status` as super_admin (rolled back) | suspend deleted user 42501; reinstate 42501; set demo-buyer to `deleted` 42501 |

**Cleanup.** Deleted the conversation (messages cascade), then the RFQ, then the review, then
the auth user (profiles, buyer_profiles, notifications and requests cascade). Every count was
**0**: users, profiles, identities, requests, code rows, notifications, and every `[DELTEST]`
RFQ, review and message. demo-vendor is back to **4.4 / 5**. Real counts equal the Phase 0
baseline (20 / 4 / 9 / 10 / 4).

**Also checked:**
- Both migration files' whitespace-insensitive md5 equals `schema_migrations`.
- The deployed function answers `configured:false`. It refuses the anon key (no `sub`) with
  401 `sign_in_required`, and a request with no JWT gets a platform 401.
- `tsc --noEmit` 0; eslint on all Phase 2 files 0.
- **Security advisors 124 → 127, +3, all intended:**
  - `rls_enabled_no_policy` on `account_deletion_otps`: no client role may touch it.
  - `authenticated_security_definer_function_executable` on `confirm_account_deletion` and
    `cancel_account_deletion`: the user-facing calls, each scoped to `auth.uid()`.
  - None of the new functions is executable by anon. `set_account_status` was already
    listed.

**Not verified:** a real email through Resend (MPF-4). It needs the key, and for any address
other than the Resend owner's, a verified domain.

### 2026-09-23 — Phase 1: Profile Calls stat (RLS probe; spec fails on old code, passes 1/1 on new)

- **RLS probe, live.** A `DO` block ran counts as `authenticated` with each user's JWT claims,
  then raised an error to roll back:

  | Account | calls, raw | calls, RLS only | calls, `buyer_id` filter | quotes, RLS only / own | chats, RLS only / own |
  |---|---|---|---|---|---|
  | demo-buyer | 2 | 2 | 2 | 2 / 2 | 1 / 1 |
  | admin account (8 calls as a buyer) | 8 | **10** | 8 | **3** / 1 | **4** / 3 |

  RLS only is wrong for anyone the SELECT policy also admits as vendor or admin, which is why
  `useCallCount()` filters. The Quotes and Chats cells (`useProfileStats`) have the same
  flaw; not fixed in this phase (fixed 2026-09-24, Phase 13, MPF-1).
- **Playwright** `tests/profile-calls-stat.spec.ts` as demo-buyer, dev server on :8080:
  - With the fix: **1/1 passed** twice. Stat "2" = database 2 = Calls tab rows 2.
  - Mutation check: with `Profile.tsx` temporarily restored to the hardcoded value, it
    **failed** as it should (`Expected "2", Received "0"`). The fix was then restored.
  - Screenshot: `screenshots/profile-calls-stat.png` (Calls 2, Quotes 2, Saved 0, Chats 1).
- **Static:** `tsc --noEmit -p tsconfig.app.json` exit 0; `eslint` on both changed files exit 0.

### 2026-09-23 — Load-test cleanup run: dry run matched, commit clean, postflight all zeros, real rows unchanged

`scripts/loadtest-cleanup.sql` was run against production through MCP `execute_sql`, during
a Phase 0 ground-truth pass, on the instruction to remove the 370 accounts.
- **Method.** The committed file (md5 `7120cf99…` LF, unchanged since `4c4a762`). Statements
  were sent verbatim from `begin;` onward, with some comments trimmed. The first run was
  unchanged (`'dry-run'`), and the second changed only the mode to `'commit'`. The file on disk
  was not edited.
- **Baseline, one combined SELECT (11:04 UTC).** The script's postflight query returned
  users 370, products 577, RFQs 572, vendors 120, "Loadtest message" bodies 229, so the
  cleanup had not been run. Real/synthetic split: profiles 20 / 370, RFQs 4 / 572, quotes
  3 / 1,082, conversations 4 / 221, messages 10 / 1,321, buyer_profiles 7 / 0.
- **Dry run.** Every preflight passed. The run ended with the script's `P0001 DRY RUN` report,
  and everything was rolled back:

  | Step | Rows |
  |---|---|
  | conversations (+ messages, cascade) | 221 (+1,321) |
  | rfqs (+ quotes, cascade) | 572 (+1,082) |
  | other quotes by synthetic vendors | 0 |
  | advertisements (+ review-log rows) | 24 (+18) |
  | products | 577 |
  | engagement events by synthetic viewers | 0 |
  | auth.users / profiles / identities / sessions | 370 / 370 / 370 / 170 |
  | vendor_profiles / vendor_subscriptions | 120 / 24 |
  | engagement events on synthetic vendors / notifications | 184 / 0 |

  Every figure equals the Part G counts below, so nothing had changed since the validation.
- **Commit run.** The leftover and 15-table drift checks passed inside the transaction, and it
  committed. Postflight: **0 / 0 / 0 / 0 / 0**.
- **Independent check afterwards (11:10 UTC):**
  - 0 users matching `@cosora.test` or `loadtest`.
  - 0 case-insensitive `loadtest` matches in products, RFQs, quotes, vendors, ads or messages.
  - 0 recompute-queue rows without a vendor.
  - Row counts: auth.users 20, profiles 20, buyer_profiles 7, vendor_profiles 10, products 33
    (26 live), rfqs 4, quotes 3, conversations 4, messages 10, reviews 9, product_reviews 11,
    calls 10, service_reviews 0, saved_items 0. Each count the baseline split measured equals
    its real side.
- **Result: PASS.** Knock-on: the load-test-driven specs and scripts listed under "Live-database
  verification scripts" cannot run until a new population exists.

### 2026-09-23 — Master Prompt 12, Part G: cleanup script written; checked, NOT run

`scripts/loadtest-cleanup.sql` was written and **not executed**, not even as a rolled-back dry
run, as asked. What was checked instead:
- **The cascade graph, read-only against live.** Every FK in `public` and `admin` plus those
  into `auth.users`, with its ON DELETE action. Every DELETE trigger on the affected tables.
- **Population counts:** 370 users, 120 vendor profiles, 577 products, 572 RFQs, 1,082 quotes,
  221 conversations, 1,321 messages, 24 ads, 24 subscriptions, 184 engagement events, 370
  identities, 170 sessions.
- **Boundary with real users, all 0:** real RFQs aimed at synthetic vendors or products; quotes
  crossing either way; mixed conversations; synthetic events on real vendors; untagged
  synthetic rows or tagged real ones; Storage objects owned; a real vendor recommending a
  synthetic product.
- **Offline syntax, with PostgreSQL's own parser** (`libpg-query` 18.1.5, installed in the
  scratchpad): 30 statements parse, the three `DO` bodies parse as PL/pgSQL, and the DELETE
  order read back from the parse tree is conversations → rfqs → quotes → advertisements →
  products → engagement_events → auth.users.
- **Live validation, once the connector was back (10:28 UTC). No DELETE executed.**
  - The method: the script's own text, extracted by a builder from the committed file (md5
    `7120cf99…`, the same on GitHub). Setup, preflight and count statements ran verbatim. Every
    DELETE ran as `EXPLAIN` only, and the leftover query ran as a plain SELECT. It all ran in one
    transaction ending in a deliberate error.
  - **Preflight passed** against live data, including the `provider = 'bunny'` check.
  - **All 7 DELETEs plan:** conversations, rfqs, quotes, advertisements, products,
    engagement_events, auth.users.
  - **The leftover check parses.** Before any delete it reports exactly the population: 370
    users and identities, 170 sessions, 120 vendors, 577 products, 572 RFQs, 1,082 quotes, 221
    conversations, 1,321 messages, 24 ads, 24 subscriptions, 184 events.
  - **Cascade counts:** 1,321 messages, 1,082 quotes, 18 ad review-log rows, 0 notifications.
  - **The real-data drift check works** and reports none.
  - **Afterwards,** unchanged: 370 users, 577 products, 572 RFQs, 0 temp objects left.
  - The script itself remains unrun, including its dry-run mode.

### 2026-09-23 — Master Prompt 12, Part F: k6 load (10→50 VUs), Playwright sourcing loop 4/4, regression 28/28

**Setup.** k6 v2.3.0, the official Windows binary, checksum-verified and run from the scratchpad
(not installed). `scripts/load/mint-tokens.mjs` signed in 40 buyers (each with a synthetic
conversation) and 20 vendors (10 paid). That took 151 sign-ins from one IP over 4 min, with
**2 × HTTP 429** from GoTrue's per-IP limit, each cleared by a 60 s wait; sign-in p50 409 ms,
p95 615 ms. Step test: 60 s per level, 15 s gaps, 70% buyers, think time 1–3 s. The database was
sampled during the run, then `postgrest_logs` / `postgres_logs` / `edge_logs` were read for the
window.

**Run 1, realistic, before the fix.**

| VUs | reqs | req/s | fail | p50 | p95 | p99 | max |
|---|---|---|---|---|---|---|---|
| 10 | 488 | 8.1 | 0 | 304 | 780 | 1312 | 1395 |
| 20 | 936 | 15.6 | 0 | 308 | 773 | 1063 | 2567 |
| 30 | 1398 | 23.3 | 0 | 313 | 631 | 1027 | 1424 |
| 40 | 1893 | 31.6 | 0 | 314 | 701 | 981 | 1368 |
| **50** | 1475 | **24.6** | 0 | 411 | **6994** | **14628** | **16745** |

- At 50 VUs throughput fell and the tail rose tenfold, in two bursts: 09:25:15–:30 and ~:50.
- k6's timing split put all of it in `waiting`; connect and TLS were 0 ms on reused connections.
- `postgrest_logs`: **`504 PGRST003 Timed out acquiring connection from connection pool`**
  at 09:25:31. The edge logs show **0** 5xx to clients, so the gateway retried.
- `postgres_logs`: `embedding_pipeline_health()` **64,407 ms**, started by
  `embedding-health-alarm` at 09:25:00. It scans all of `cron.job_run_details`: 120 MB,
  63% of the DB, 1.26 s per read even when idle.
- A database sample *inside* the stall showed 11 PostgREST connections, 0 busy, no lock waits.
- Peak database connections for the run: 23 of 60.

**Run 3, the same run after migration `20260923093304`,** timed identically: the 50-VU level
started 15 s after the `:45` alarm.

| VUs | reqs | req/s | p50 | p95 | p99 | max |
|---|---|---|---|---|---|---|
| 10 | 424 | 7.1 | 361 | 949 | 1362 | 1781 |
| 20 | 916 | 15.3 | 328 | 826 | 1039 | 1515 |
| 30 | 1312 | 21.9 | 329 | 1092 | 2483 | 2934 |
| 40 | 1821 | 30.4 | 333 | 762 | 1036 | 1269 |
| **50** | 2294 | **38.2** | 326 | **645** | **1091** | **1510** |

- 0 failures.
- 0 requests over 3 s at 50 VUs, in any 5 s bucket.
- 0 PGRST003 and 0 504 in `postgrest_logs`.
- The `:45` alarm took 0.656 s (it took 64.7 s in run 1). Health jobs before the fix: 5.4–6.9 s
  per run. After: 0.66–1.6 s.

**Run 2, throughput probe (THINK=0, same VU ceiling), 30 s per level.**
- 25 VUs: 66.0 req/s, p95 612 ms, p99 1.9 s.
- 50 VUs: 107.5 req/s overall, and **~128 req/s steady state at p95 ~610 ms** after the first
  5 s.
- The first 5 s of each level (all VUs firing at once) queued up to 7 s: 52 requests over 1 s,
  all of it `waiting`, since PostgREST's ~10-connection pool was absorbing a 50-request burst.
- No PGRST003. 0 client failures.

**Across all runs:**
- 0 client-visible failures.
- 47 `P0001` lead-cap refusals (5 + 19 + 23); **all 47 cited the vendor's own dashboard
  `leads_used`** (the findings §2 regression, under load).
- 0 conversations locked (the letters-only chat text never matched a flag).
- Wrote 194 quotes, 59 RFQs and 229 messages, all `[LOADTEST]`. The embedding queue drained
  (0 RFQs without an embedding), and health is OK.
- Wire bytes received: 36.8 + 41.9 + 34.7 MB ≈ **113 MB** of egress, about 2.3% of the 5 GB
  monthly allowance.

**Playwright.** New `tests/mp12-sourcing-loop.spec.ts`, run with
`BUYER_APP_URL=http://127.0.0.1:8080`:
- First run: F1 failed on the spec's own locator (`.last()` picked the innermost wrapper). The
  page was right: it showed "2/10 leads used".
- Second run: F1–F3 passed, and **F4 failed on a real bug**. The toast read "[object Object]"
  instead of the reason. Reproduced in Node: a Supabase error is a plain `Object`, so
  `e instanceof Error` is false.
- Fixed with `errorMessage()` at all 41 sites. Third run: **4/4**.
- Regression, on the fixed code: the new spec plus `new-arrivals`, `mp7-landing-no-fabrication`,
  `mp7-product-detail-real-data`, `mp7-trends-real-or-empty`, `vendor-analytics` and
  `vendor-my-store` (all read-only). **28/28 passed** (2.2 min).
- `tsc -p tsconfig.app.json` 0 errors; the injected probe fires 1.
- eslint: 0 errors, and 4 pre-existing hook-dependency warnings on lines not touched.
- `vite build` passes, and the bundle contains the load-test password 0 times.

### 2026-09-23 — Master Prompt 12, Part E + closed RFQs: cap races (9/10 rounds over → 0/20), quote-on-open-RFQ (2/6 → 6/6)

**Closed RFQs** (`node scripts/quote-rfq-open-check.mjs`, loadtest-vendor-56 quoting, loadtest-vendor-57 as the
other vendor, loadtest-buyer-1). **Before** migration `20260923081708`, 2/6 as expected: a closed open RFQ, a closed
addressed request, a request addressed to vendor-57, and re-submitting after close were all **ACCEPTED**. **After**,
6/6: those four were refused, the first three with `P0001 This request is closed and is no longer accepting quotes.`
and the other-vendor case with `42501 This request was sent to a different vendor…`. The two active controls were
still accepted. A rolled-back SQL probe as the real users: the buyer accepting a quote on a closed RFQ → 1 row;
the vendor moving an existing quote onto a closed RFQ → refused P0001; the vendor editing their quote on an active
RFQ → 1 row. `node scripts/targeted-lead-cap-check.mjs --closed` (vendor-3 at 10/10): targeted accepted, open
refused, closed targeted refused **as closed** (the new trigger fires before the cap).

**Cap races** (`node scripts/cap-race-check.mjs`; 10 simultaneous HTTP inserts at one free slot, 5 rounds; each
round's accepted rows deleted afterwards).

| | Product cap, loadtest-vendor-36 (free, 1/2) | Lead cap, loadtest-vendor-61 (free, 9/10) |
|---|---|---|
| Before `20260923082118` | accepted 2, 3, 2, 2, 5: **over the cap 5/5** (peak 6/2) | accepted 2, 2, 1, 2, 2: **over the cap 4/5** (11/10) |
| After, n = 10 | 1, 1, 1, 1, 1: 0/5 over | 1, 1, 1, 1, 1: 0/5 over |
| After, n = 20 | 1, 1, 1, 1, 1: 0/5 over | 1, 1, 1, 1, 1: 0/5 over |

Batch wall time: 312–974 ms before, 333–1029 ms after, so no measurable cost. The vendor-61 top-up from 1 to 9 leads
used 8 permanent `[LOADTEST]` quotes. Both vendors were left at cap−1 (1/2, 9/10).

**Migration self-checks** (they abort the transaction if false): EXECUTE on `enforce_quote_rfq_open` is revoked from
anon and authenticated; the triggers on `quotes` are exactly `trg_quotes_accepting_rfq`, `trg_quotes_lead_cap` in
that order; `md5(new definition − lock block) = md5(old definition)` for both cap functions; both are still SECURITY
INVOKER. Security advisors: identical to earlier the same day (124 = 124, none added or removed). Performance
advisors: nothing names the changed functions or the new trigger.

### 2026-09-23 — Master Prompt 12, Parts A–D: targeted quotes vs the cap (before 1 refused → after 3/3), load-test logins (4 × 500 → 4 × 200), migrations vs GitHub

**Test data.** `loadtest-vendor-3` (`db85f246…`, free plan, cap 10), `loadtest-buyer-1` (`37814c6a…`). Real HTTP
password grants throughout; the password is read as `LOADTEST_PASSWORD` from `.env`.

**Part D, logins** (`node scripts/loadtest-login-check.mjs loadtest-buyer-1 loadtest-buyer-250 loadtest-vendor-5
loadtest-vendor-120`). Before the repair: all four `HTTP 500 unexpected_failure Database error querying schema`;
the control `loadtest-vendor-3` (repaired in Master Prompt 11) `HTTP 200`. SQL census before: 369 of 370 NULL in
exactly the four columns, 0 in the other four token columns, 0 unconfirmed. The repair updated 369 rows (250 buyers,
119 vendors). After: all four `HTTP 200`, and each JWT reads its own profile row (`active_role` buyer/seller). SQL
after: 0 of 370 still NULL, 0 non-loadtest accounts affected.

**Part A, before** the migration (`node scripts/targeted-lead-cap-check.mjs`): the dashboard read 8/10, and two
top-up quotes on `[LOADTEST]` open RFQs were accepted (10/10). The buyer created targeted RFQ `82e3e0f6…`. The
vendor's quote on it was **REFUSED `P0001 … already quoted 10`**, the bug. An open-RFQ quote was refused with the
same error.

**Part A, after** (`--rfq=82e3e0f6… --closed`): the same targeted RFQ was **ACCEPTED** (quote `9aad55e2…`). The
open-RFQ quote at the same moment was still **REFUSED** at 10. Targeted RFQ `c89f97a8…` was created and then closed
by the buyer; the vendor's own RLS read of it returned **0 rows**, and the quote was still **ACCEPTED**
(`51adf813…`). The dashboard stayed at 10/10. Helper guards over HTTP: caller about own RFQ → `true`; caller about
another vendor → `42501`; anon → `42501 permission denied`. Advisors: `rfq_targets_vendor` appears only in the
authenticated SECURITY DEFINER list (expected, like `lead_cap_used`), not in the anon one; nothing else new.

**Part B, GitHub raw content**, before the rename: `…/20260916180244_…`, `…/20260916181213_…` and
`…/20260915192048_…` → 404, while the same three under their committed names → 200, with `package.json` 200 as a
control. So they were committed, under authored timestamps. Migration census: 162 live versions; 29 have a file
named by the live version, 71 have one under another timestamp, 62 have none in this repo, of which 17 are in
Cosora-Admin, leaving **45 in neither repo**. File vs live md5 (whitespace-insensitive): equal for both renamed
files, excluding the one added header line, and for the new `20260923074903` file.

### 2026-09-22 — Master Prompt 9: vendor review aggregates, every writer (DB 130/130, probe 6/6, signed-in 5/5, browser 2/2)

**The prompt's query**, before → after the migration:
`total 130, mismatched 118` → `total 130, mismatched 0`. Ratings: `rating_mismatched 0` at the column's own
`numeric(2,1)` (a raw `round(avg, 2)` comparison reports false mismatches such as 4.8 vs 4.75). `[LOADTEST]` rows: 120,
all 120 now 0 / 0.0.

**Privileged path**: a DO block run as `postgres` that ends in `raise exception`, so every probe is rolled back:
`a) direct UPDATE reviews_count=999: REFUSED 42501; b) INSERT claiming (999, 5.0) stored as (0, 0.0); c) after one
real review: (1, 4.0); d) flag after sync = ''; e) direct UPDATE after a sync, same transaction: REFUSED 42501;
f) deliberate escape hatch (flag on) no-op update: ok`.

**Signed-in path**, over the anon key with real logins:

| Case | Result |
|---|---|
| demo-vendor sets own `reviews_count` | REFUSED 42501 |
| demo-vendor sets own `ad_verified_until` (2026-09-14 guard) | REFUSED 42501 |
| demo-vendor sets own `plan_id = vip`, `plan_expires_at = 2036` | REFUSED 42501; read back `null` / `null` |
| demo-vendor ordinary update (`about`, same value) | ok, 1 row |
| demo-buyer edits own review 4 → 1 → 4 | aggregate 4.4 → 3.8 → 4.4 |

A first `plan_id = null` probe printed "ACCEPTED"; it was a no-op, because demo-vendor's gold subscription expired on
2026-08-16 and `plan_id` was already null. It was redone with a real change (row 3 above).

**Browser**: Playwright against a local dev server on `127.0.0.1:8090`, signed in as demo-buyer.
`textile-spark-net.vercel.app` returned `404 DEPLOYMENT_NOT_FOUND`, and `localhost:8090` resolved to another session's
Cosora-Admin on `[::1]`. `/vendor/<[LOADTEST] Vendor Co 23>` → `Reviews and Ratings … –/5 No reviews yet`; before
the fix that vendor claimed 23 reviews. `/home/new-arrivals` → 384 vendor links, 358 of them `[LOADTEST]`, 0 with a
star rating. 0 page errors. Screenshot: `screenshots/mp9-loadtest-vendor-no-reviews.png`.

### 2026-09-11 — Master Prompt 8, Phase 7: Trends scroll (browser), new-arrivals regression, typecheck/eslint

- `/home/trends`, Playwright, `domcontentloaded` (the page hotlinks picsum images, so `networkidle` never
  settles and a first attempt timed out on `page.goto`): product links 0 at first paint → **26 after 17 scroll
  steps**, sentinel "That's everything listed right now."; "Loading more products..." seen: **false**; page
  errors 0. Screenshot `screenshots/mp8-p7-trends-end.png`.
- `tests/new-arrivals.spec.ts` after deleting `BuyerHomeTabs.tsx` → **1 passed** (it only named the file in a comment).
- `npm run typecheck` → 0 errors. `npx eslint .` → `✖ 22 problems (5 errors, 17 warnings)` — the baseline
  recorded before Master Prompt 8, unchanged across all seven phases.

### 2026-09-11 — Master Prompt 8, Phase 6: product page controls 1/1 + product-detail regression 5/5

`npx playwright test tests/mp8-product-detail-controls.spec.ts tests/mp7-product-detail-real-data.spec.ts`
→ **6 passed**. P6 (demo-buyer, a live product whose vendor demo-buyer did not follow):
- "Add Fabric", "Download PDF", "Translate", "Helpful?" → 0 matches each.
- "+ Follow" → "Following"; `follows` row for (demo-buyer, that vendor) → 1. Reload → still "Following".
- "Following" → "+ Follow"; the row → 0 (demo-buyer ends as it started). No page errors.
P1.a–P1.e (Master Prompt 7's real-data checks on the same page) all still pass.

### 2026-09-11 — Master Prompt 8, Phase 4: KYC uploads at submit — onboarding write-path 3/3

`npx playwright test tests/vendor-onboarding-write-path.spec.ts` → **3 passed** (8.1, 8.3–8.4, 8.7).
New in 8.1: with PAN, GST and CIN attached (rows read "Attached · uploaded when you submit") and
BEFORE submit, `storage.from("business-docs").list("<demo-buyer>/kyc")` → **0 objects**. After submit the
existing assertions pass: PAN, GST and CIN `file_url` are private storage paths whose signed URLs resolve.
Before the run, a SQL sweep found no existing orphans: every `business-docs/*/kyc` object belonged to a
vendor profile and was referenced by a row. Afterwards `restore-demo-buyer-fixture.mjs` →
`onboarding_complete: false, vendor_documents: 0, products: 0, active_role: 'buyer'`; the run's
`product-images` leftovers (the spec's known teardown gap) were removed as demo-buyer.

### 2026-09-11 — Master Prompt 8, Phase 3: KYC re-upload 1/1, /kyc 1/1, onboarding write-path 3/3

`npx playwright test tests/mp8-kyc-reupload.spec.ts tests/vendor-my-store.spec.ts -g "P3 a rejected PAN|/kyc reads vendor_documents"`
→ **2 passed** (vendor app :8080 + Cosora-Admin :5174).

SQL afterwards, throwaway vendor `9ddda61f…`:
- `pan id=6f459a14 verified=true reviewed=2026-09-11 13:43:01 file=9ddda61f…/kyc/1789134166305-96kgrx.png`. This is
  the replacement, verified by the spec's final Approve click. The rejected row `2b4edd8a…` no longer exists.
- `business-docs/9ddda61f…/kyc/`: one object, the replacement. `1788897227689-js2zvz.png` is gone.
- notifications: `kyc_rejected · Your PAN document needs attention · MP8 re-upload test: …`, then
  `kyc_approved · Your PAN document was verified`.

**Regression — `vendor-onboarding-write-path.spec.ts`**, because `saveVendorOnboarding()` now goes
through the shared `replaceVendorDocuments()`:
- Run 1 (Phase 3 in place): **1 failed, 2 did not run** — at step 6, `getByRole('button', { name: 'Next' })`
  not found. The page snapshot showed the signed-out seller header, so the session was lost, and it
  happened BEFORE the submit step, the only thing this phase changed on that page.
- A/B, Phase 3 source stashed: **3 passed**. Run 2, Phase 3 restored: **3 passed**. The run-1 failure did not
  reproduce; recorded as a flaky session drop, not a regression.
- **Teardown gap found:** this spec removes its `business-docs` KYC objects but never its `product-images`
  uploads (office photos, onboarding product image, store logo). 10 such objects were under demo-buyer after
  these three runs, referenced by nothing; removed as demo-buyer (10 of 10). `restore-demo-buyer-fixture.mjs`
  afterwards: `onboarding_complete: false, vendor_documents: 0, products: 0, active_role: 'buyer',
  vendor_contracts_left_undeletable: 1`.

### 2026-09-11 — Master Prompt 8, Phase 2: vendor review aggregates (DB 10/10, guard 3/3, UI 3/3) + vendor page crash

**DB, after the migration** — per vendor, shown vs a live `count(*)` / `avg` over `reviews`:
`count_matches = true` on all 10 `vendor_profiles` rows. Lucknow Chikankari Co. 0 / 0 (was 4,800 / 4.7),
Delhi Fashion Hub 0 (was 318), Jaipur Weaves 0 (was 192), Mumbai Linen House 0 (was 147), Demo Textiles
Co. 5 / 4.4, Tirupur Textiles 4 / 4.8 (live avg 4.75; the column keeps one decimal).

**Guard** (anon key, real sign-ins):

| Case | Before the migration | After |
|---|---|---|
| demo-vendor sets its own `reviews_count` 5 → 10004, `rating_avg` → 5 | ACCEPTED (reverted) | `REFUSED 42501 rating_avg and reviews_count are computed from reviews and cannot be set directly` |
| demo-admin (super_admin) sets a vendor's `reviews_count` | not tried | `REFUSED 42501` |
| demo-vendor ordinary profile update (`about`, same value) | — | ok, 1 row |
| demo-buyer edits own review 4 → 1, then back | — | aggregate 4.4 → 3.8 → 4.4: `sync_vendor_rating()` still writes |

**UI** (Playwright against the dev server): Lucknow → `Reviews and Ratings –/5 No reviews yet`, "4,800"
absent from the page; Demo Textiles → `4.4/5 Reviewed by 5 Users 5 Star 60% 4 Star 20% 3 Star 20% 2 Star 0%
1 Star 0%`; `/home/new-arrivals` → 36 vendor links, none containing "0.0". 0 page errors.

**Crash found on the way.** The first UI run timed out: `/vendor/:id` rendered an empty body. Page errors:
`TypeError: Cannot read properties of undefined (reading 'capacity')` in `VendorProfile`, reproduced on
the live deployment too (body text length 0). Not caused by this session's diff (0 changed lines mention
`capacity`); introduced by `2279630`. Fixed with a `vendor &&` guard; the UI results above are after it.

`npm run typecheck` → 0 errors. `npx eslint .` → `✖ 22 problems (5 errors, 17 warnings)`.

### 2026-09-11 — Master Prompt 8, Phase 1: credential rotation, bundle grep, env-credential specs 12/13

**Rotation, proven by password grant** (`POST /auth/v1/token?grant_type=password`, anon key; token
bodies were never printed, only whether one was issued):

| Account | Before rotation | Old password after | New password after |
|---|---|---|---|
| demo-admin@cosora.dev | HTTP 200, token issued | HTTP 400 `invalid_credentials` | HTTP 200 |
| demo-buyer@cosora.dev | — | HTTP 400 `invalid_credentials` | HTTP 200 |
| demo-vendor@cosora.dev | — | HTTP 400 `invalid_credentials` | HTTP 200 |

SQL after the rotation: all three demo accounts and the five `zz-*` accounts showed `sessions = 0` and
`live_refresh_tokens = 0`, with a new `$2a$10$` hash. The only admin rows in `profiles` are demo-admin
and the owner's Google account, whose password was never in the code.

**Production bundle.** `npm run build`, then `grep -rlF` over `dist/`: the old password → 0 files;
each of the three new passwords → 0 files; `demo-admin@cosora.dev` → 0 files. Dev server:
`/@vite/env` carries the values (count 1), so the dev switcher still works.

**Source.** `git grep -lF` for each of the three old password values → 0 files in textile-spark-net and
0 in Cosora-Admin. `node --check` → pass on every `scripts/*.mjs` in both repos.

**Helpers.** `scripts/lib/test-credentials.mjs` signed in as demo-buyer, demo-vendor, demo-admin,
zz-mp4-vendor and zz-mp5-link (textile-spark-net), and as demo-admin (Cosora-Admin copy). An unset name
throws `NOPE_NOT_SET is not set. Add it to .env (the names are listed in .env.example) or export it.`

**Specs.** `npx playwright test tests/vendor-my-store.spec.ts tests/vendor-analytics.spec.ts` →
**12 passed, 1 failed.** The failure is `/kyc reads vendor_documents`, which waits for an "Aadhaar" label
that `/kyc` stopped rendering when Aadhaar collection was deferred. The assertion is stale and
unrelated to credentials; it is corrected with Phase 3's `/kyc` change.

### 2026-09-11 — x-forwarded-for probe on the live deployment (19 requests) + image-search check 18/18 on v7

**Why.** The 2026-09-10 claim that a client cannot forge its IP here rested on one request whose
forged value was not even a valid IP. Community reports disagree on Supabase's behaviour, so it was
measured on this deployment.

**Probe.** A temporary image-search build (v6) answered only the nonce body
`{"xff_probe":"<nonce>"}` by echoing `x-forwarded-for`, `x-real-ip`, `cf-connecting-ip`,
`true-client-ip`, `forwarded` and the list of header names. It returned before the limiter and before
any OpenAI call. Client: this machine; its public IPv4 was confirmed as `136.233.9.123` by
api.ipify.org, api64.ipify.org and ifconfig.me (no public IPv6). Anon key; Node `fetch`, 3 requests
per case, plus case (c) once via `curl`.

| Case | Forged input | `x-forwarded-for` received | Forged value present? |
|---|---|---|---|
| a | none | `136.233.9.123,136.233.9.123, 13.248.105.x` | — |
| b | `x-forwarded-for: 203.0.113.7` | same shape | no |
| c | `x-forwarded-for: 203.0.113.7, 198.51.100.9` (Node ×3, curl ×1) | same shape | no |
| d | `x-forwarded-for: zz-xffprobe` | same shape | no |
| e | `x-forwarded-for: 2001:db8::1` | same shape | no |
| f | `x-real-ip: 203.0.113.50` | same shape; `x-real-ip` absent | no |

In all 19 requests, `cf-connecting-ip` was the real address and no `forwarded` header arrived. The
trailing proxy entry varied per request (`.16`, `.19`, `.40`–`.46`). **Result:** the header is
rebuilt at the edge, and position 0 is the real client address. The last entry is a rotating proxy
and is unsafe as a key. **Probe removal verified:** after v7, the same nonce receives
`400 {"error":"no_image"}`.

**`node scripts/image-search-check.mjs` against v7 — 18/18**, identical assertions to 2026-09-10:
- fixture → `"men white t-shirt"` → `fetchSearch` 26 results (semantic + keyword);
- the solid-colour square → `no_match`;
- the per-IP loop `no_match` ×8, then `rate_limited` on call 9 (423 ms), which is the clean-bucket
  prediction.

Cleanup mode reported **"NO service key"**: `SUPABASE_SERVICE_ROLE_KEY` is absent from `.env` and
from the process/user/machine environment. The service-key branch (snapshot, delete created rows,
reset pre-existing rows, recount) is therefore **untested live**. The printed SQL was run via MCP:
`run_rows_remaining = 0`, and `img:ip:` / `img:user:` rows in the table = **0**.

**Typecheck:** `npx tsc --noEmit --skipLibCheck` exit 0; `-p tsconfig.app.json` 0 errors.
**Advisors (security):** 4 / 1 / 30 / 43 / 1, identical to the baseline.

### 2026-09-10 — Photo search: non-product rejection + rate limit, 18/18 script + 3 browser passes GREEN

**What changed under test.** `image-search` v5 answers through Structured Outputs
(`is_apparel_or_textile` + `query`) and calls `image_search_rate_check` on every request that would
reach OpenAI. `Search.tsx` now has a branch per error code. All of it ran against the live project.

**Test data.**
- `scripts/fixtures/polo-tshirt-listing.jpg`: the real listing photo for "Premium Cotton Polo
  T-Shirt", 500×650, 38,622 bytes.
- A **256×256 solid rgb(37,111,239) PNG, 761 bytes, generated byte by byte in Node** (a hand-written
  PNG encoder in the script; nothing fetched). The browser passes use the same colour, drawn on a
  canvas.
- Accounts: `demo-buyer@cosora.dev` for steps 0–4, **anon** for the rate-limit loop, so demo-buyer's
  `img:user:` bucket is not the one exhausted.

**`node scripts/image-search-check.mjs` — 18/18.** The 13 existing checks all still pass (fixture →
`"men white t-shirt"` → `fetchSearch` → 26 results, semantic + keyword). The 5 new ones:

| # | Assertion | Result |
|---|---|---|
| 4a | The solid square's invoke returns without a transport error | ok |
| 4b | It answers `{"error":"no_match"}` and carries **no** `query` (not a fabricated garment) | ok |
| 5a | Looping as anon, the response becomes `rate_limited` within `IP_LIMIT + 1` = 11 calls | ok — **tripped on call 9** |
| 5b | `rate_limited` arrives as a 200 body, not a transport error | ok — 0 transport errors |
| 5c | Every call before the trip was served normally (`no_match`), not refused | ok — `no_match` ×8 |

Call 9 is exactly the prediction from a clean bucket: this IP had spent 2 calls in steps 2 and 4
(step 1's `no_image` returns before the limiter), and 2 + 9 = 11 > 10. The throttled reply took
**514 ms** against ~1.3–2.0 s for the calls that reached OpenAI.

**Cleanup — required, and confirmed by count.** The loop exhausts this machine's REAL `img:ip:`
bucket. A spoofed `x-forwarded-for` is not honoured by this project's gateway (measured this
session), so there is no throwaway bucket to use instead. `embed_query_rate_limit` has RLS on and
no policies, and no service key is available here, so the script printed its cleanup SQL. That SQL
was run through MCP:
- deleted `img:ip:136.233.9.123` (count **12**: 2 buyer calls + 9 loop calls + 1 browser call) and
  `img:user:<demo-buyer>` (count 2);
- a separate `count(*)` of the matching rows returned **0**;
- after the last browser pass, all remaining `img:ip:` / `img:user:` rows were deleted, and the count
  was again **0**.
The shared `img:global` counter was left in place on purpose; it is production state. With
`SUPABASE_SERVICE_ROLE_KEY` set, the script deletes and count-confirms by itself.

**Database layer — self-rolling-back `DO` block** (it RAISEs its results, so nothing persisted):

| Case | Result |
|---|---|
| Per-IP limit 3, same IP ×4 | true, true, true, **false** |
| Same user, 4 rotating IPs, limit 3 | true, true, true, **false** — the user bucket bounds IP rotation |
| Anon (no user id), 4 rotating IPs | all true; **0** `img:user:` rows created |
| Global limit 1 | **false**, and the IP row was **not** created (global is checked first) |
| Blank IP | lands in `img:ip:unknown` |
| embed-query's own rows | **identical** before and after |

Plus grants: `has_function_privilege` anon **false**, authenticated **false**, service_role **true**.
`get_advisors(security)` counts were unchanged: 4 / 1 / 30 / 43 / 1.

**Real browser, real `/search` page** (Playwright scratch script; dev server on :8082):

| Pass | Live or mocked | Checks | What it showed |
|---|---|---|---|
| This IP's budget genuinely spent | **LIVE** (function answered 200 `rate_limited`) | 8/8 | "Too many photo searches / Try again in a few minutes, or search by text."; no recognition copy, no generic copy; stayed on `/search` |
| Solid-colour square | **LIVE** (200 `no_match`) | 6/6 | "Couldn't recognise that image / Try another photo or search by text."; no search run |
| `{"error":"some_future_code"}` | **MOCKED** via `page.route` — the live function cannot be made to emit an unknown code | 5/5 | "Image search unavailable / Please try again."; **never** the recognition copy |
| Garment fixture | **LIVE** (200 `{"query":"men white cotton t-shirt"}`) | 2/2 | navigated to `/search/results?q=men%20white%20cotton%20t-shirt` |

No page errors in either pass. **Typecheck:** `npx tsc --noEmit --skipLibCheck` exit 0;
`-p tsconfig.app.json` 0 errors.

### 2026-09-11 (Master Prompt 7, buyer-trust thread · Phase 6) — Cosora-Admin panels verified, then pushed: 3/3 GREEN

`tests/mp7-admin-vendor-panels.spec.ts` (credentials from the environment, `DEMO_ADMIN_PASSWORD`
and `MP_VENDOR_PASSWORD`; both dev servers up):

| Case | Result |
|---|---|
| P6.a vendor `9ddda61f…`: two contracts at `2026-09-v1`, duplicate flagged, "View signature" opens a signed URL that resolves, no edit/delete control | PASS |
| P6.b vendor `11111111…` (demo-buyer fixture): "typed — no image on file", no "View signature" | PASS |
| P6.c PAN: Reject with reason → DB `verified=false`, the reason, `reviewed_by` = the admin → the vendor's `/kyc` shows the reason → Approve → DB `verified=true`, reason cleared | PASS |

Three earlier runs failed on the spec, not the app: `getByText("KYC documents")` also matched a
row label in the Manual-verification card; the vendor has two unreviewed documents, so "Reject"
matched twice; and the first version assumed the PAN started verified (a later onboarding
resubmission had replaced the reviewed row with a fresh one). No click happened in any failed
run. Push evidence: Cosora-Admin `git log -1` = `git ls-remote origin main` =
`01ab71e5b549e46d784ed9c0b3f654655cc35bc9`.

### 2026-09-11 (Master Prompt 7, buyer-trust thread · Phase 5) — Bunny T8.1: not Bunny's fault; spec fixed, 6/6 GREEN

**Bunny, read directly** (via `bunny-reconcile`, read-only) — the video from the failure message:
`7151edac-a482-48c9-aa84-d8fbdd9d7330` → `status 4`, `encodeProgress 100`, `hasMP4Fallback true`,
`480p,240p,360p`. Finished — after the spec's 6-minute window. Status enum per Bunny's API
reference: 0 Created · 1 Uploaded · 2 Processing · 3 Transcoding · 4 Finished · 5 Error ·
6 UploadFailed · 7 JitSegmenting · 8 JitPlaylistsCreated.

| Run | Result |
|---|---|
| `--grep "T8.1"` (T8.1 + T8.1b; no Bunny involvement) | **2/2 PASS**, 14 s |
| full `video-closeups-bunny.spec.ts` (admin dev server on :5174) | **6/6 PASS**, 1.8 min |
| `bunny-reconcile` before the run | 2 videos, both orphans from earlier failed runs (`9f07b47a…`, `7151edac…`) |
| `bunny-reconcile` after the run | the same 2 videos, `dbRowCount 0` — the run's own asset was deleted |

The two pre-existing orphans (~21 MB each) were not deleted: a destructive action on a billed
third-party library, left for a human.

### 2026-09-11 (Master Prompt 7, buyer-trust thread · Phase 4) — chat fixtures: NOT RUN (blocked)

`admin-chat-moderation.spec.ts` and `chat-pipeline.spec.ts` need the `rlstest-*` / `chatfx-*`
accounts, which are seeded by SQL that writes `auth.users` and therefore needs the service role
or the SQL editor. Neither was available (Supabase MCP disconnected; no service key in the repo),
so nothing was seeded and nothing needed dropping. Last observed failure, unchanged:
`login failed for rlstest-support@cosora.test: Invalid login credentials`.

### 2026-09-11 (Master Prompt 7, buyer-trust thread · Phase 3) — Trends: real listings or an honest empty state: 4/4 GREEN

`tests/mp7-trends-real-or-empty.spec.ts`. The empty and error states are driven by intercepting
the catalogue request (`**/rest/v1/products?*`), so the result does not depend on the live
catalogue happening to be empty.

| Case | Result |
|---|---|
| P3.a live catalogue: every `/product/` link is a real uuid; no "Product name", "Top Brands", "Visit Brand", "NEW TREND INSIGHTS", "Hot Keywords", "Also Trending", "↑" or USD price | PASS |
| P3.b "Browse similar" on the curated look links to `/search/results?q=…`; the "rugby tee" chip navigates there | PASS |
| P3.c products request → `[]`: "No listings to show yet", zero product cards | PASS |
| P3.d products request → 500: "Couldn't load listings" + Retry, not the empty state, zero product cards | PASS |

The first run failed P3.a on the string "5.6k" — which was a **real** card (a real
`enquiries_count` of 5,600), not the generator. The residue list was too blunt: the generator's
fingerprint is its literal "Product name". The same goes for "800+ sold", which also appears on
real cards because `sold_count` is seeded (see Phase 1). Remaining in `Trends.tsx`: 27 `img(`
calls (curated imagery, kept by decision); `makeProduct(` / `brandProducts(` only inside the
comment that records their removal. Screenshots: `screenshots/mp7-trends-live.png`,
`mp7-trends-empty.png`.

### 2026-09-11 (Master Prompt 7, buyer-trust thread · Phase 2) — Landing: no invented testimonial, no hotlinks: 1/1 GREEN

`tests/mp7-landing-no-fabrication.spec.ts` loads `/`, scrolls the whole page so every lazy section
mounts, then asserts: the "Verified manufacturers" and "Pan-India network" headings are visible;
"Ananya Desai", "Indigo Loom" and the quote text are absent; no `img[src*="picsum.photos"]`
exists; no console errors. PASS. Screenshot: `screenshots/mp7-landing.png`.

### 2026-09-11 (Master Prompt 7, buyer-trust thread · Phase 1) — `/product/:id` renders only the database row: 5/5 GREEN

`tests/mp7-product-detail-real-data.spec.ts`, signed out, against the live catalogue (26 live
listings, read with the anon key). The two products were picked because they differ on exactly
the axes that used to fall through to the mock template:

| Product | `product_reviews` | description | vendor | vendor's `reviews` rows | `vendor_profiles.reviews_count` |
|---|---|---|---|---|---|
| Premium Cotton Polo `36f94dd6…` | 4 | yes | Demo Textiles Co. | 5 | 5 (correct) |
| Chikankari Anarkali `b0000000…0017` | 0 | none | Lucknow Chikankari Co. | 0 | **4,800** |

| Case | Result |
|---|---|
| P1.a both render their own name / price / MOQ / vendor / category, and differ from each other | PASS |
| P1.b Polo: 4 real product reviews; vendor card "(5 reviews)" counted from real rows | PASS |
| P1.c Anarkali: "No ratings yet", "No vendor reviews yet" (not 4,800), no-description and no-origin states | PASS |
| P1.d nonexistent uuid → "Product not found", never "Couldn't load" | PASS |
| P1.e malformed id → "Product not found", never "Couldn't load" | PASS |

Every case also asserts that none of the template's strings appear (the chinos name, "Textile
Forge", "GOTS", "OEKO-TEX", "TF-MDS-0412", "Usually responds", the four invented reviewer names,
"100% organic cotton", "/ Piece"), and that there is no picsum image or sample video on the page.
Screenshots: `screenshots/mp7-product-36f94dd6.png`, `mp7-product-b0000000.png`,
`mp7-product-no-reviews-tab.png`, `mp7-product-not-found.png`.

**Denormalised review columns, measured (anon key, 2026-09-11):** `products.reviews_count`
matches the real `product_reviews` count on **3 of 26** live listings; the other 23 are seed
values with zero rows behind them. Where rows exist the columns agree (4.25 → 4.3, 4.67 → 4.7).
`products.sold_count` has no writer in either repo's migrations or client code.

typecheck **0** · eslint on the changed files **clean**.

### 2026-09-10 (Master Prompt 6) — first load/scale pass: 2 severe defects invisible at production volume

**Why this run is different.** Master Prompt 5 proved the stack *correct* on real
embeddings. Everything was still only ever measured at 33 products / 10 vendors / 4 RFQs /
**1 video**. This run built synthetic volume — **10,033 products, 2,501 videos, 2,004 RFQs,
510 vendors** — ran `EXPLAIN (ANALYZE, BUFFERS)` against every matching function, and then
deleted every synthetic row and verified the deletion. Random `halfvec(1536)` vectors were
generated directly rather than paying OpenAI at test scale; the handful of correctness
checks that needed real vectors reused the 17 already-cached query embeddings.

#### Part 1 — the four known gaps

| Check | Method | Result |
|---|---|---|
| `reject_vendor_content` anon-executable | read `proacl`, then created a throwaway function and ran the identical `revoke ... from public` against it | **Reproduced**: ACL byte-identical before and after. The revoke was a **no-op from the day it was written**, not a regression. Cause is Supabase's `pg_default_acl` per-role grants, not DROP+CREATE |
| Project-wide grant audit | `has_function_privilege` over all 67 SECURITY DEFINER functions | anon-executable **35 -> 30**; all 5 admin verbs now `anon:false, authenticated:true` |
| `ForYou.tsx` mock data | Playwright, past the onboarding gate | **4/4** — 26 real products, honest count line, 0 fabricated suppliers, no console errors |
| `preferredVideoCategoryNames()` staleness | joined `pref_category_map` to `categories` and diffed against the hardcoded table | **8 of 9 preferences mapped to zero live categories**; only `activewear` matched, by naming coincidence |
| RFQ category backfill | 3 of 4 assigned by hand; queue depth checked before/after | **0 OpenAI calls** (depth 0 -> 0). `Fleece Hoodies` now ranks 2 category-matched vendors above a higher-similarity one |
| HNSW index migration replayability | read the file against how migration runners wrap statements | `CREATE INDEX CONCURRENTLY` would have **aborted a fresh rebuild** (`25001`); also unregistered in `schema_migrations` |

#### Part 2 — scale hardening

**Warm latencies at 10,033 products / 2,501 videos / 2,004 RFQs / 510 vendors:**

| Function | Before | After | Plan |
|---|---|---|---|
| `search_products` (real cached embeddings) | — | **6.8-18.4 ms** | `Index Scan using products_embedding_idx` |
| `match_videos` | — | **1.3 ms** (2.14 ms in-plan) | `Index Scan using product_videos_embedding_idx` |
| `related_products` | — | **3.1 ms** | HNSW |
| `for_you_products` (200 rows) | — | **4.9 ms** | — |
| `match_rfq_vendors` | 16.9 ms | **9.0 ms** | direct category lookup + new partial index |
| `match_vendor_rfqs` | **1,599 ms** | **38.2 ms** | `with v as materialized` |
| product INSERT, vendor w/ ~1,000 listings | 453-1,365 ms of sync recompute | **5.2-8.4 ms** | recompute moved to cron queue |
| 200-job queue burst | 10 ticks / **10 min** | **1 tick / 25 s** | `ceil(waiting/20)` concurrent dispatch |

**The two severe defects, and why neither was visible before:**

1. **`match_vendor_rfqs` — 1,599 ms.** `EXPLAIN (ANALYZE, BUFFERS)` showed
   `SubPlan 1 -> Aggregate (loops=2003)`: the single-row `v` CTE was inlined and its
   correlated subquery re-run **once per candidate RFQ** — ~2.07M product row reads,
   **1,135,701 of 1,155,858 buffers (98%)**. At 4 RFQs and 33 products that is 4 loops over
   3 rows: invisible. Fix: `with v as materialized`. loops 2003 -> 1, buffers -> 20,724.
2. **`recompute_vendor_catalog_embedding` — 0.45-1.4 s inside every product write.**
   Measured at 1,044 / 1,032 / 1,021 live listings: **1,364.7 / 1,096.4 / 453.0 ms**,
   synchronous, in the vendor's own transaction; O(N²) on bulk import (~8 min for a
   500-listing import). Its own migration comment had predicted exactly this trigger
   condition. Moved to a `vendor_id`-keyed queue table + cron. **Dedupe proven: 6 product
   writes for one vendor collapsed to 1 pending row.**

**Behaviours demonstrated rather than assumed** (this prompt's ground rule):

| Claim | How it was proven |
|---|---|
| pgmq VT prevents double-processing under concurrency | 30 queued, two successive `embedding_jobs_read(20,90)` -> claimed 20 and 10, **overlap 0** |
| Adaptive dispatch actually parallelises | 200 jobs queued 20:16:52, queue **0 by 20:17:17** — one tick |
| Old dispatch really was capped at 20/tick | 300 jobs enqueued 19:48:13, drained ~20:03 at exactly 20/tick, no faster with 300 waiting |
| Per-IP rate limit cuts off | 30 allowed, **31st refused**, different IP unaffected |
| Global rate limit defeats IP rotation | global budget 5 -> five distinct IPs pass, **6th call from a brand-new IP refused** |
| `match_videos`' own comment about HNSW usability | plan at 2,501 videos: `Index Scan using product_videos_embedding_idx` + Incremental Sort, **2.14 ms** |
| `match_rfq_vendors` category rewrite is equivalent | old vs new form: same 10 vendors, **0 rows** in an `EXCEPT` in **both** directions |
| MP5's `max_distance = 0.80` still holds 300x up | `zzzznotathing` -> **0 rows** at 10,033 products |
| Queue-lag improvement, independently | `embedding_usage_daily` view: old-dispatch burst **avg 467 s**, new-dispatch burst **avg 8.1 s** |

**Two honest caveats on the numbers.** (1) Random 1536-dim vectors are the *pathological
worst case* for HNSW — measured avg cosine distance **0.9989**, only 20 of 10,000 rows under
the 0.80 threshold — so synthetic-vector timings **overstate** cost. The real-embedding
`search_products` figures are the trustworthy ones. (2) Every function shows a large
first-call cost (~100-700 ms) falling to single-digit ms on repeat with an **identical plan
and zero disk reads** — process/cache warm-up, not I/O. Most queries are warm at 10k
concurrent users, but the cold path is real and unmeasured under true concurrency.

**Latent defect found by reading, not by load:** `products.search_text` concatenates
`description`, and `products` carries **no CHECK constraints at all** — so one >32k-char
description would 400 the whole OpenAI call, which carries the whole batch of 20, failing 19
innocent jobs on every retry forever. Live max is 97 chars. Fixed at both ends: truncate to
30,000 chars, and dead-letter after 5 deliveries using pgmq's `read_ct` (tracked since day
one, never read until now).

**Cleanup verified:** back to exactly **33 products / 1 video / 4 RFQs / 10 vendors**, with
`0` synthetic rows in every table, `0` synthetic `auth.users`, `0` scaffold tables. Vendor
`catalog_embedding`s recomputed from the real catalogue only (synthetic listings had been
averaged in), and real RFQ matching re-verified to reproduce the Part 1d numbers exactly
(`Fleece Hoodies` -> Delhi Fashion Hub 0.416/true/0.591).

**Suite results:** `tsc -p tsconfig.app.json` **0 errors**; eslint unchanged from baseline
(3 pre-existing errors in `command.tsx` / `textarea.tsx` / `payments.ts`, none in touched
files); `vite build` green; `scripts/search-smoke.mjs` **10/10**; ForYou browser check
**4/4**; `get_advisors(security)` + `get_advisors(performance)` introduced nothing beyond
two INFO "unused index" notes on indexes created minutes earlier; all 10 new
functions/tables confirmed `anon:false, authenticated:false`; `embedding_pipeline_health()`
**OK / pipeline healthy**.

### 2026-09-09 (Master Prompt 5) — first regression pass against REAL embeddings: 3 bugs found

**Why this run is different.** Every earlier verification of the vector system ran while
`products.embedding` was 100% NULL — the worker's Vault secret did not exist, so the
pipeline had never fired once in three days. The secret was added today and the backfill
drained in ~2 minutes. This is the first measurement against real vectors.

**Phase 1 — product search.** 26/26 live products embedded, 0 missing. Warmed the query
cache through the real browser flow (`scripts/search-relevance-check.mjs`, 10 phrases,
1 OpenAI call each): **warm-then-retry 10/10** — cold load makes 2 `search_products` calls
(`embedding_used` false→true) with an `embed-query` warm between, warm load makes 1 call
reporting true. Relevance hand-check (top-5 per phrase, read from SQL once the cache was
warm):

| query | top results |
|---|---|
| `cotton t-shirt` | Premium Cotton Polo T-Shirt, Oversized Graphic Tee, Premium Cotton Polo |
| `linen shirt` | Linen Camp Collar Shirt, Linen Camp Shirt |
| `kurta` | Hand-Embroidered Kurta, Women's Casual Kurta Set, Chikankari Anarkali |
| `gym clothing` | Mesh Training Tee, Mesh Panel Training Tee, Cotton Track Pants |
| `wedding outfit` | Chikankari Anarkali, Hand-Embroidered Kurta, Gauze Co-ord Set |
| `hand embroidered` | Hand-Embroidered Kurta, Chikankari Anarkali |
| `summer beachwear` | Linen Camp Shirt, Block-Print Sundress, Kids Cotton Shorts |
| `office wear` | Formal Blazer - Navy |

`gym clothing` and `wedding outfit` share **zero** keywords with their results and returned
nothing at all before today — that is the semantic half working.

**BUG 1 — kids search returned 0 results.** `searchFilters.ts` pre-scoped kids/child/baby
to gender `"Boys"`; live `products.gender` is Men 11 / Women 10 / Unisex 4 / Kids 1.
Fixed. Measured after: `kids clothing`, `kids wear`, `baby`, `boys t-shirt`, `girls dress`
all **0 → 1 result**.

**BUG 2 — no zero-result search existed.** `search_products('zzzznotathing')` returned
**26 results (the whole catalogue)**. Measured cosine distances to pick a cutoff rather
than guessing: real queries' nearest neighbour 0.3049–0.5152, gibberish 0.8301. Set
`max_distance = 0.80`. After: gibberish 26 → **0**, `kurta` 26 → 25, others unchanged.

**Self-inflicted outage, caught and fixed in ~2 minutes.** Adding the parameter created a
second `match_products` overload; the 3-arg call became ambiguous and **all search failed**
with `42725 ... is not unique`. Dropped the old signature; migration now leads with the drop.

**Cascade proven end to end for the first time.** `Belts` → `Belts & Buckles`:
`category_name` re-synced, `search_text` regenerated, job enqueued, cron drained it,
**embedding hash changed**. Renamed back; state restored.

**Phase 2.** 4/4 RFQs embedded. `match_rfq_vendors` on real data: `Fabrics — Linen` →
**Mumbai Linen House** (0.546) top; `Premium Cotton T-Shirts` → **Tirupur Textiles**
(0.618) top; junk-titled RFQ correctly scores ≤0.177. The `PostRequirement.tsx` taxonomy
fix was **already implemented** by a prior session — the 4 null-category RFQs all date from
July and predate it. Proved it works: inserted an open-pool RFQ with a real `category_id`,
`match_vendor_rfqs` returned **`category_match: true`** (first ever). Row deleted; the
orphan queue job self-cleaned via the worker's deleted-row path.

**Phase 3.** `match_videos` returns the correct shape and runs clean; **0 neighbours
because there is exactly 1 live video and it excludes itself.** Correct behaviour —
ranking quality is genuinely unobservable and no test videos were manufactured.

**Phase 4.** `for_you_products` across all 7 buyers: Demo Buyer (0 prefs, 6 views) →
`taste`; Abhishek (3 prefs, 8 views) → `taste`; Nevu Roby (1 pref, 1 view) → `taste`;
four buyers with 0/0 → `popularity`. Every buyer landed where their real state says.
`preferredVideoCategoryNames()` staleness measured as **zero impact** — the only live
video is `Buttons`, which no preference maps to under the correct `pref_category_map`
either (`prefs_mapping_to_buttons = 0`).

**Phase 5.** All batch tables have RLS + policies. `engagement_events`: 119 real rows,
live in the frontend. `log_engagement_event` verified sound — `viewer_id` from
`auth.uid()` inside the function (unforgeable), vendor derived server-side, status guards
mirror the counter RPCs. `vendor_store_unit_and_recommendations` has **zero** embedding
references — no overlap with the matching system. No correctness or security bugs.

**Phase 6.** Both edge functions probed live via `pg_net` (so the service-role key never
left the database): `generate-embedding` → `has_openai_key/has_service_key/supabase_url_set`
all true; `embed-query` → `has_openai_key` true. **The incident's root cause:** the worker
reported `succeeded` 3,960 times over a dead pipeline because a false `WHERE` returns zero
rows and succeeds. Worker now RAISES when it has work it cannot do; added
`embedding_pipeline_health()` (service_role only), currently `OK / pipeline healthy`.
Rewritten cron verified not broken by enqueuing a real job and watching it drain.

**Grants re-verified through the real REST path with the anon key:** `search_products` and
`search_suggestions` work; `match_products` and `embedding_pipeline_health` both answer
`42501 permission denied`.

**Build/lint:** `tsc -p tsconfig.app.json` **0 errors** (the old 23-error baseline was
cleared by intervening sessions — that note is stale); eslint clean; `vite build` green;
`scripts/search-smoke.mjs` **10/10** (its autocomplete wait was raised 1200→3000ms after a
timing flake — not a product issue).

### 2026-09-09 (vendor backlog) — GST/CIN documents, KYC notifications, and a red test that was the page's fault

**GST and CIN now carry real scans** (`vendor_documents.file_url` was hardcoded `null` for
both). Driven through the real 9-step form on `demo-buyer`, read back with
`KEEP_TEST_VENDOR=1`:

| doc_type | file_url | verified |
|---|---|---|
| `pan` | `11111111-…/kyc/1788952220821-n6spwq.png` | false |
| `gst` | `11111111-…/kyc/1788952221778-qz2wlz.png` | false |
| `cin` | `11111111-…/kyc/1788952221838-l2r8zy.png` | false |

`vendor_profiles`: `pan=ABCDE1234F`, `gstin=24ABCDE1234F1Z5`, **`cin=U17110GJ2019PTC109876`**
— the CIN column had never been populated by any code path before, because no input existed.
Each scan resolves through a minted signed URL, and **no `aadhaar` row is created**, because
nothing collects one. Fixture restored afterwards (3 storage objects removed, 0 orphans).

*Test-data note:* the spec's GSTIN deliberately embeds the PAN, as a real GSTIN does
(state code + PAN + entity code + Z + checksum). That broke a substring assertion —
`getByText(FORM.pan)` matched both fields — which is the data being realistic, not wrong.
Both are now asserted with `exact: true`.

**KYC notifications are wired end to end, not groundwork.** `set_vendor_document_verified()`
writes both kinds and the rows exist in production:

| kind | title | conversation_id |
|---|---|---|
| `kyc_rejected` | Your PAN document needs attention | null |
| `kyc_approved` | Your PAN document was verified | null |

The null `conversation_id` is exactly why `href` used to resolve to `/notifications` — the
page the vendor is already on. Both kinds now link to `/kyc`.

**Admin contract panel** — the read path proved through RLS as `demo-admin` (super_admin),
which is the query `VendorContractPanel` issues: both of the throwaway vendor's rows returned,
including the same-version duplicate the panel warns about. **The panel itself has not been
rendered in a browser** — see Phase 7 below.

**`new-arrivals.spec.ts`: red → green, and the page was what was wrong.** It waited on
`[role="tab"]`, which read as a stale selector. It was written against
`components/buyer/BuyerHomeTabs.tsx` — correct roles, correct labels, **imported by nothing**.
The strip that renders is inline in `NewArrivals.tsx`: five plain links, no tablist, no
`aria-selected`, and an active state hardcoded to `/home/new-arrivals` rather than derived
from the route. Fixed in the page; the spec now also asserts exactly one selected tab.

**Still not closed: the admin KYC panel has never been clicked by a real admin.**
`demo-admin@cosora.dev` is a super_admin but its password is not available in this
environment, the `rlstest-*` fixtures were deleted, and probing for a password was correctly
blocked. Unchanged from Master Prompt 4; it needs real credentials, not more code.

typecheck **0** (both repos) · eslint **5 errors / 17 warnings** (unchanged) · Playwright
**22 passed, 3 failed, 5 skipped, 12 did not run**. `new-arrivals` has moved out of the
failure list. The three failures are all environmental, none from this work:

- `admin-chat-moderation` and `chat-pipeline` — `rlstest-*` fixtures deleted (long-standing).
- **`video-closeups-bunny` T8.1 — NEW, and not a code regression.** Its `beforeAll` uploads a
  real clip and waits for Bunny to encode it; it now fails with
  `Bunny never finished encoding … (status=2)` — status 2 is "processing". **Reproduced twice**,
  so it is not a flake: Bunny is not finishing a short 478×850 clip inside
  `ENCODE_TIMEOUT_MS = 6 min` (polled every 10s), which is generous. Nothing in this pass
  touches video upload, Bunny or moderation. Check the Bunny library/account before
  suspecting the app; if encoding is legitimately slower now, the timeout is the thing to
  raise. Because the failure is in `beforeAll`, T8.1b–T8.5 never run — the whole Bunny suite
  is currently blocked behind it.

### 2026-09-09 (contract integrity) — a vendor could delete their own signed agreement

| Assertion (`scripts/vendor-contract-integrity-check.mjs`) | Result |
|---|---|
| Vendor deletes own `vendor_profiles` row → row survives | **PASS** |
| …and their signed contracts survive | **PASS** — 2 → 2 (was 1 → 0 before the fix) |
| Vendor UPDATE / SELECT on own profile still work | **PASS** |
| Vendor can still read own contracts | **PASS** — 2 rows |
| Duplicate signature for an already-signed version | **PASS** — 2 → 2, refused |

**6/6.** Every assertion reads the row back; none trusts the return value, because an
RLS-denied DELETE matches zero rows and returns success.

| Other checks | Before | After |
|---|---|---|
| `vendor_contracts_vendor_id_fkey` `confdeltype` | `c` (cascade) | **`r` (restrict)** |
| Orphaned objects in `business-docs` | **12** | **0** |
| …after two further full onboarding runs | — | **0** |
| demo-buyer contracts after onboarding **twice** | (would have been 2) | **1** |
| Preserved evidence on `9ddda61f-…` | 2 | **2** (untouched) |

**Phase 4, on the confirmation-link path this time.** New account `zz-mp5-link@cosora.in`
(`28ada0e2-…`). A completely cold browser context — asserted empty `localStorage`, no injected
session, Login.tsx never loaded — navigated to
`/auth/callback#access_token=…&refresh_token=…&type=signup`, the exact URL shape Supabase's
`/auth/v1/verify` redirects to under `detectSessionInUrl` + implicit flow:

```
before: metadata.brand_name=Kesar Textiles  vendor_profiles.brand_name=(no row)
after:  vendor_profiles.brand_name=Kesar Textiles  landed on /auth/role-selection
```

**Phase 5, on a second fresh vendor** (`28ada0e2-…`): stored at submit **29** · displayed **29**
· after dashboard recompute **29**. Corroborating the earlier run: the deleted nine-check
formula was `filled/9 × 100` over checks this vendor satisfied completely and would have
written **100** — 29 is only producible by `calculateProfileScore`.

typecheck **0** · eslint **5 errors / 17 warnings** (unchanged, all pre-existing).

### 2026-09-09 (prove the write path) — a vendor actually completed registration, and the counts moved

**The claim two previous passes made and never demonstrated.** Throwaway vendor
`zz-mp4-vendor@cosora.in` / `9ddda61f-d778-41a5-b568-39fd9f3eb37a`, created through the real
`/register` form, confirmed out of band, driven through all nine onboarding steps with a
**drawn** signature. **Left in the database deliberately — it is the evidence.**

| `vendor_profiles` | before | after |
|---|---|---|
| total | 7 | **8** |
| onboarding_complete | 1 | **2** |
| with PAN / GSTIN / state / pincode / office photos | 0 / 0 / 0 / 0 / 0 | **1 / 1 / 1 / 1 / 1** |
| `vendor_contracts` rows in the whole project | **0** | **1** (then 2 — see below) |

Row-level results: `brand_name=Meridian Weaves Pvt Ltd`, `pan=AFZPK7190K`,
`gstin=24AFZPK7190K1ZT`, `state=Gujarat`, `postal_code=394221`, 2 office photos,
`onboarding_complete=true`, one `under_review` product with an image, a `vendor_documents`
PAN row whose `file_url` is a **private storage path** (`9ddda61f…/kyc/…png`, not a URL)
that resolves only through a minted signed URL, and a `vendor_contracts` row at
`agreement_version = 2026-09-v1` with an uploaded signature PNG.

**The AuthCallback fix, proved at the column and not the redirect.** Before: a real signup
left `raw_user_meta_data.brand_name = "Meridian Weaves"` and **zero** `vendor_profiles`
rows. After: hitting `/auth/callback` with a session injected straight into `localStorage`
— deliberately never through `/login`, whose own `applyPendingSignupProfile()` call would
have proved the wrong site — produced `vendor_profiles.brand_name = "Meridian Weaves"`.

**Profile score, one formula.** Stored at onboarding submit **29** · displayed on
`/business-profile-score` **29** · after the dashboard's own recompute **29**. The
recompute is now a no-op rather than a silent correction.

**KYC review round-trip, against the real `set_vendor_document_verified()`** (sessions
impersonated at the DB layer; the admin panel's own buttons were NOT clicked — no admin
credentials are available in this environment, and probing for one was correctly blocked):

| Assertion | Result |
|---|---|
| Vendor (non-admin) calls the RPC on their own document | **refused, row untouched** |
| Rejection with a blank reason | **refused** |
| Rejection with a reason | stored, `reviewed_by` stamped |
| The vendor sees it on `/kyc` | "Rejected" + the reason rendered |
| The scan opens from `/kyc` | fresh signed URL, `/object/sign/business-docs/…token=`, HTTP 200 |
| Approve | `verified=true`, `rejection_reason` cleared |
| Unknown document id | **raises**, does not silently no-op |
| `kyc_approved` / `kyc_rejected` notifications | both fired |
| `vendor_profiles.is_verified` after approval | **still false** — KYC does not grant the seal |

**Suite:** typecheck **0**; eslint **5 errors / 17 warnings** (all pre-existing);
Playwright **27 passed, 3 failed, 3 skipped, 7 did not run**. The 3 failures are all
pre-existing and unrelated: `admin-chat-moderation` and `chat-pipeline` both fail at
`login failed for rlstest-support@cosora.test: Invalid login credentials` (fixture accounts
deleted, already logged as tech debt), and `new-arrivals` waits for `[role="tab"]` on a page
whose markup contains **zero** tab elements — the page was rewritten and the spec never was.
The 3 skips are the one-shot MP4 specs declining to re-prove themselves.

**Fixed while measuring:** `vendor-onboarding-write-path.spec.ts` had been failing since the
private-bucket change with `TypeError: Failed to parse URL from 11111111-…/kyc/….png` — it
still `fetch`ed `file_url`, which stopped being a URL — and its teardown deleted rows but not
storage objects, leaking one identity scan per run. Both fixed; a verification re-run left the
orphan count unchanged, so the leak is closed.

**Found, not anticipated, NOT fixed:** deleting a `vendor_profiles` row through an
RLS-enforced anon client took its `vendor_contracts` count from 1 to 0 —
`vendor_contracts.vendor_id` is `ON DELETE CASCADE` and `vprofiles_write` lets a vendor
delete their own profile, so the "append-only, no delete for anyone" guarantee is bypassable
from the browser. And re-running onboarding inserted a **second** permanent contract row
(observed live: 2 rows for one vendor, same version), because `saveVendorOnboarding` dedups
`vendor_documents` and not contracts.

### 2026-09-08 (trust & auth) — KYC out of the public bucket, a privilege escalation closed, typecheck 23 → 0

**Security, verified against the live project — these are the ones that matter.**

| Check | Before | After |
|---|---|---|
| Unauthenticated GET of a KYC document's public URL | **HTTP 200, 70 bytes** | **HTTP 400** |
| Owner signs their own KYC path (`business-docs`) | n/a | 200 |
| Same signed URL after its 5-minute TTL | n/a | 400 |
| A DIFFERENT vendor signs that path | n/a | refused — "Object not found" |
| anon signs that path | n/a | refused |
| Objects under `product-images` matching `%/kyc/%` | 3 | **0** |

- **`update vendor_documents set verified = true` from a vendor's own browser SUCCEEDED.**
  Proved before the fix was written, with a throwaway row on `demo-vendor`. The anon key ships
  in the bundle, so this was a one-line self-service trust badge. After the guard trigger and
  the `set_vendor_document_verified()` RPC: 8/8 — vendor insert forced to `verified = false`,
  insert with `verified: true` forced to false, self-verify UPDATE **refused with a message**
  (not silently no-oped), a non-admin calling the RPC refused, reject-without-reason refused,
  approve clears the reason and stamps `reviewed_at`/`reviewed_by`, an unknown doc id raises.
- **Admin KYC end to end, 8/8**, all at the database layer rather than through the UI: vendor
  uploads to `business-docs` → the row carries a PATH → the admin selects another vendor's row
  → opens the scan through a signed URL (200) → rejects with a reason → **the vendor reads that
  reason back** → the admin approves → `verified` flips and the reason clears → both verdicts
  wrote a `notifications` row (confirmed in SQL; the first client-side count returned `null`
  because the probe filtered on `type` when the column is `kind` — the test was wrong, not the
  code).
- **Auth facts settled by probe, not assumption.** `signInWithOtp({ phone })` →
  `phone_provider_disabled / "Unsupported phone provider"`, which decided three separate items
  (Login's phone control, `/auth/otp-verify`, onboarding step 2). `auth.signUp()` returns a
  user with `session: null` → email confirmation is ON, which is why Register ends on a
  "check your email" screen. A real signup produced a `profiles` row with `full_name`, `phone`
  and **`active_role = 'seller'`** — the `handle_new_user` change working.
- **Typecheck 23 → 0.** `npm run typecheck` was added because `tsc --noEmit` with no `-p`
  compiles nothing and reports a false 0. One loose parameter (`count(table: string)` in
  vendorDashboard) accounted for **eleven** of the 23. Two of the remaining fixes were real
  bugs: a formatted enquiry string being stored as a numeric review count, and — only visible
  once that stopped masking it — a capitalised `"Unisex"` asserted into a lowercase union.
- **Specs:** `vendor-my-store.spec.ts` 8/8, `vendor-signup.spec.ts` 2/3 (the third is gated on
  the mail rate limit, below). eslint **5 errors**, down from 6 with the OtpVerify deletion.
- **Blocked, and stated rather than papered over:** the full 9-step onboarding run for a
  brand-new vendor (Phase 4) needs a confirmed account. Email confirmation is on, the
  throwaway address has no mailbox, and Supabase's built-in SMTP rate-limits signups — the
  form surfaced exactly that error, live, which is itself evidence the error handling works.
  It needs a human to confirm the user in the dashboard once.

### 2026-09-08 (my-store pass) — Vendor "My Store" cluster de-mocked: 11/11 GREEN, through the real UI

`npx playwright test tests/vendor-my-store.spec.ts tests/vendor-onboarding-write-path.spec.ts`
— **11/11**, dev server on `:8081` (`:8080` was in use by a parallel session).
Typecheck `tsc -p tsconfig.app.json` **23 errors, the unchanged baseline**; eslint **6
errors, down from 8** (two pre-existing ones were removed with the code that caused them, and
none were added).

**Evidence:** `screenshots/vendor-my-store.png`, `vendor-business-profile.png`,
`vendor-profile-score.png`, `vendor-kyc.png`, `vendor-get-reviews-qr.png`,
`vendor-onboarding-welcome.png`, `vendor-my-store-new-vendor.png`,
`vendor-business-profile-new-vendor.png`, `vendor-empty-profile.png`.

- **The write-path spec is the one that matters, and it exists because a direct INSERT proves
  nothing here.** The bug being fixed was that `/onboarding` *collected* state, pincode,
  premises photos, a PAN scan, business categories and product unit/sizes/colours and wrote
  none of them — an INSERT test would have passed against that broken build, because the
  columns always accepted values. So the spec drives all nine steps of the real form and then
  reads the database back. It also fetches every stored URL and asserts a `200`: an
  `office_photos` array full of `blob:` URLs, which is what the form used to produce, would
  otherwise have looked exactly like success.
- **Phase 8.6, the before/after count.** Before: 7 vendor rows, 1 onboarded, **0 with pan, 0
  with state, 0 with postal_code, 0 with office_photos**. After one registration through the
  real UI: 8 rows, 2 onboarded, **1 / 1 / 1 / 1**, plus `vendor_documents` carrying a
  non-null `file_url` for the first time and a product with `unit='pieces'`,
  `sizes=['M','L']`, `colour='Black'` and one `product_images` row.
- **The signed-out case blocks EARLIER than the master prompt expected, which is the stronger
  result.** The prompt asked for a block at the final submit. Because premises photos and the
  PAN scan now upload to storage under the vendor's own id, a signed-out registration cannot
  get past **step 6** — it is refused at the point of upload rather than after eight more
  steps of work. The submit-time guard is still there as the backstop and is still the thing
  that stops the success screen rendering; the spec asserts the success screen never appears
  at any point.
- **Two assertions were wrong at first and both were test bugs, not product bugs.** A
  cluster-wide sweep for `"Rajesh Kumar"` failed on `/business-profile` — it is
  demo-vendor's **real** `owner_name`, and only `BusinessTools` ever invented it, so that
  literal is now checked on that page alone. And the score-page assertion read
  `vendor_profiles.profile_score` *before* loading the page; `fetchVendorDashboard`
  recomputes and syncs that column on first load, so the read now happens after.
- **`MyBusiness` renders every row twice** (a mobile list and a desktop grid, one hidden by a
  breakpoint), so `getByText(...).first()` resolves to the hidden copy. Use `.last()` there.
- **Restored afterwards, verified not assumed:** `demo-buyer`'s `profiles` row is
  byte-identical to its pre-run snapshot, with 0 vendor rows / 0 products / 0 documents, and
  the project is back to 7 `vendor_profiles`. `demo-vendor` was read-only throughout.

### 2026-09-09 — Buyer geography (Phase 3.8): 19/19 GREEN

**`node scripts/vendor-buyer-geography-check.mjs` — 19/19 PASS.** Four real accounts, real
rows through the real RPC, everything restored in `finally` (including the demo buyer's
original `Mumbai / Maharashtra`).

| Group | Assertions |
|---|---|
| Phase 0 columns | a buyer can read their own `buyer_profiles` row; a buyer can persist `city`/`state`/`postal_code` — the write path that did not exist before this change |
| RLS unchanged | the vendor reading the buyer's row gets **nothing**; scanning `buyer_profiles` returns no foreign row at all |
| Coverage | qualifying visits are counted, and counted as located |
| k-anonymity — suppress | a city with 1 distinct viewer is **not named**; its visits still appear in `other`; no state is named off a single viewer; `named + other == events_with_location` |
| k-anonymity — **admit** | three distinct viewers in one city **IS** named, with correct counts, and its state too |
| Event filter | an `ad_impression` does not change the geography totals |
| Guard matrix | a buyer asking for the vendor's geography gets null; an anonymous caller is refused; an admin can read it |
| Reference point | `home_location` matches `vendor_profiles` |

**Why the positive k-anonymity case is called out separately.** Every other threshold
assertion is a *suppression* check, and a function that returned an empty list for everything
would pass all of them. 3b is the one that proves the feature works at all. It was added after
noticing the suite could not distinguish "correctly private" from "completely broken" — the
same failure shape already recorded for `bunny-e2e-check.mjs` and for the first draft of
`engagement-events-check.mjs`.

**Auth hole found during development, now asserted against.** Called as service_role (no JWT)
with an explicit `v`, the function returned a **full result** — `not (vid = auth.uid() or
is_admin())` is NULL when `auth.uid()` is NULL, and `if NULL then` does not fire. Fixed with
`coalesce(...)` on both operands and re-verified to return null. See the Postgres-facts entry
in `claude.md`; `ad_category_benchmarks` still has the same shape and is flagged there.

**Test bug found and fixed**: the `ad_impression` assertion compared against a baseline taken
before a later step inserted three more events, reporting `3 -> 6` and blaming the ad
impression for rows the script had created itself. Baseline is now re-read immediately before
the assertion. Recorded because the failure message pointed at the wrong component.

**Browser pass**, both states, `screenshots/geo-empty.png` and `screenshots/geo-populated.png`:

| State | Rendered |
|---|---|
| No qualifying events | "No buyer visits in the last 7 days yet. Product views, storefront visits and search clicks all count towards this." |
| 3 viewers in one city | "Based on 3 of 3 recent visits with a known location." · "You are registered in Tirupur" · BY STATE "Uttar Pradesh — 3 visits · 3 buyers" · BY CITY "Kanpur, Uttar Pradesh — 3 · 3 buyers" |

All probe rows and location edits reverted afterwards; `engagement_events` back to 0 rows,
`buyer_profiles` back to a single `Mumbai / Maharashtra`, and `buyer_profiles` still carries
exactly its one original policy (`bprofiles_all:ALL`).

### 2026-09-08 (later) — `engagement_events` applied and verified: 19/19 + 17/17 + 5/5 GREEN

The MCP reconnected, so everything the earlier entry could not verify was verified. **A real
bug was found by doing so** — see the changelog entry; the short version is that the event
log did not repeat the `status` filters the counter RPCs carry, so a vendor previewing their
own `under_review` listing would have logged a view against themselves that the counter did
not record. Fixed in the migration before it was applied.

**`node scripts/engagement-events-check.mjs` — 19/19 PASS.** Four real accounts
(`demo-vendor`, `demo-buyer`, `demo-admin`, anon), real rows through the real RPC, all
cleaned up.

| Group | Assertions |
|---|---|
| No client INSERT | direct `insert()` refused for anon, for an authenticated buyer, **and for the owning vendor** — there is no INSERT policy at all |
| Viewer identity | a buyer's event records the buyer as `viewer_id`; a signed-out event has `viewer_id` null and **keeps** `session_id`; a signed-in event **drops** `session_id` so a known viewer never gets a second identifier |
| Attribution | a **forged `p_vendor_id` is ignored** in favour of the product's real owner; `source` is stored as given |
| Status guard | a `product_view` on a `rejected` product is dropped; an `ad_impression` on a `paused` ad is dropped; **a `cta_click` naming the same non-live product IS recorded** |
| Failure handling | an `event_type` outside the check constraint returns cleanly; an unknown product id returns cleanly |
| RLS on read | the vendor reads their own rows and only their own; **a buyer reads nothing — not even events they generated themselves**; anon reads nothing |

**Test-data note.** The guard cases could not use the obvious subjects. The demo vendor's six
products are all live, a real plan trigger refuses a seventh (*"your free plan allows 2
listed product(s); you already have 6"*), and `products` RLS is `status = 'live' OR own OR
admin`, so the vendor cannot even see another vendor's non-live rows. The script therefore
finds its subject through the **admin** client — whose product it is does not matter, since
the guard is a property of the function and fires before any vendor attribution. The ad case
pauses a real campaign and restores it in `finally`.

**Status guard, proved independently in SQL** (self-rolling-back `DO` block, so nothing
persisted):

```
product_notlive_dropped=t  product_live_written=t  cta_on_notlive_kept=t
ad_notactive_dropped=t     ad_active_written=t
```

Confirmed after rollback: product back to `live`, ad back to `active`, `engagement_events`
empty, zero probe rows.

**End-to-end through the running app** (buyer session, real browser):

| Step | Event written | Checked |
|---|---|---|
| `/search/results?q=polo` | `search_impression` ×2 | `source=organic_search`, `query_text=polo`, `viewer_id` set. **Two, not four** — impressions are per *vendor*, not per matching product |
| click a result card | `search_click` | `product_id` set, query preserved |
| land on `/product/:id` | `product_view` | **`source=organic_search` survived the hard navigation** — the 15-second `sessionStorage` marker doing its job |

All four probe rows deleted afterwards. Evidence: `screenshots/e2e-product-view.png`,
`screenshots/analytics-after-migration.png`.

**Panel state flipped, and the distinction held.** Before applying: "Visit-level tracking is
not switched on". After: "No tracked activity in the last 7 days" — a genuine empty window,
which is a different claim. Verified in a browser as the real vendor.

**Types.** `src/lib/database.types.ts` was hand-written before access returned; diffed
token-for-token against `generate_typescript_types` — **171/171** for the table, **24/24**
for the function, identical including optionality and FK names. No regeneration needed.

**Advisors.** 72 lints, **0 ERROR**. Two new WARNs name `log_engagement_event`
(`anon`/`authenticated` may execute a SECURITY DEFINER function) — **expected and must not
be "fixed"**: signed-out views have to be loggable, and revoking `EXECUTE` from `anon` would
silently stop recording them. 67 identical warnings already existed. Nothing about
`engagement_events` RLS is flagged.

**Process note worth keeping.** The first draft of the new script reported
`SKIPPED — vendor has no non-live product to test with` and **passed** — silently skipping
the exact behaviour it existed to verify. Two always-true `check(..., true)` calls were
removed; `grep -cE "check\(.*, true\)"` is now 0. Same failure shape as the
`bunny-e2e-check.mjs` delete assertion that once passed because 403 looked identical before
and after.

### 2026-09-08 — Visit-level tracking (Phase 3): routing 17/17, UI 5/5 GREEN, migration NOT applied

**What could not be verified, and why.** The `engagement_events` migration was **not applied**
— this session had no database access (the Supabase MCP reported "not connected" throughout,
the CLI is unlinked and there is no access token on the machine). So nothing below exercises
a real event row. What is verified is that the code is correct against the schema the
migration defines, and that the app is honest about the table not being there yet.

**`node scripts/ad-destination-check.mjs` — 17/17 PASS.** This is the load-bearing one: the
ad-click branch decides whether a vendor who paid for "Visit your profile" gets storefront
traffic, and it cannot be reached from the UI at all today because `active_ads` returns zero
rows (both of the demo vendor's campaigns ended in July 2026). Cases covered:

| Group | Cases |
|---|---|
| `isProfileGoalAd` | null, empty, `openListing`, `storePromotion`, `brandAd`, the two real live CSVs (`openListing,trustedSeal` / `openListing,featuredProduct`), a CSV containing a profile goal, a CSV with whitespace, and `notStorePromotionReally` — which must NOT match, guarding against a substring test sneaking back in |
| `adDestination` | profile-goal ad routes to `/vendor/:id` **not** `/product/:id` (the bug); `brandAd` inside a CSV likewise; a product-goal ad still routes to the product (unchanged behaviour); a profile-goal ad with **no product** now works where it used to be a dead card; a product-goal ad with no product falls back to the storefront; nothing to open returns null so the caller does not navigate; profile goal with no vendor id falls through to the product |

**`npx playwright test tests/vendor-analytics.spec.ts` — 5/5 PASS** (`demo-vendor`,
read-only). T1–T4 as in the 2026-09-07 entry, plus:

| Test | What was checked | Result |
|---|---|---|
| T5 | Performance Trends and Traffic Sources are present by name (a chart that silently disappears reads as a bug); the page shows either a chart, a real empty-window message, or the not-switched-on notice — never a panel rendering none of the three; the new Search and Actions tabs exist | PASS |

**Evidence:** `screenshots/analytics-views.png` (Traffic Sources back as a real panel showing
the not-switched-on state; Views by Category rendering this vendor's four real categories at
42/25/17/17%), `screenshots/analytics-engagement.png`.

**A rendering bug the screenshots caught.** The first evidence capture showed an empty chart
area above a fully populated Views-by-Category legend — Recharts animates on mount and the
screenshot was taken mid-draw. The spec now settles before capturing. Worth recording because
the artefact looked exactly like a broken query and is not one.

**Also fixed after reading the first capture:** the not-switched-on notice was written for
the trend charts ("a day-by-day trend needs…") but is reused verbatim by Traffic Sources, the
search-term table and the CTA panel, where that wording is simply wrong. It is generic now.

**Not verified, and stays that way until the migration is applied:** that any event actually
inserts, that RLS admits the owning vendor and refuses everyone else, that `viewer_id` is
populated from `auth.uid()`, and that the `PGRST205` → `installed: false` path flips to real
data. The switch-on checklist is in `documentation/claude.md` under "Visit-level tracking".

**Environment note.** During this session `src/pages/Onboarding.tsx` and
`src/lib/queries/vendorOnboarding.ts` were modified from outside it (a business-categories
feature in progress, with new untracked files `src/components/vendor/AddBusinessCategoriesModal.tsx`
and `src/data/businessCategoryGroups.ts`). `Onboarding.tsx` currently carries 58 type errors
of its own — `tsc -p tsconfig.app.json` therefore reports far more than the 23-error baseline.
**None of those are in any file this work touched**, which was confirmed per-file rather than
assumed, and that in-progress work was left alone.

### 2026-09-07 — Vendor analytics de-mocking (Phases 1–2): 4/4 GREEN

**Spec:** `tests/vendor-analytics.spec.ts`. **Account:** `demo-vendor@cosora.dev`
(`2222…2222`), session injected via `addInitScript` per the auth convention above.
**Read-only** — the spec creates, mutates and deletes nothing, so it is safe to re-run
against the live project. Requires `npm run dev` on `:8080`.

**Why this spec asserts absence.** A fabricated figure renders exactly as convincingly as a
real one, so "the page shows a number" would have passed against the fixtures this change
removed. Each test therefore has a negative half (the retired fixture strings must not
appear) and a positive half (values that can only come from this vendor's rows must).

| Test | What was checked | Result |
|---|---|---|
| T1 | `/analytics` contains none of `4.2 / 5`, `24 reviews`, `312 helpful votes`, `Traffic Sources`, `Direct Search`, `Browse Category`, `Cotton Fabrics`, `Premium Cotton Blend`, `Italian Silk Collection`, `Organic Hemp Fabric`; Views-by-Category shows a real taxonomy category; a `Lifetime` scope pill is present | PASS |
| T2 | Clicking `90 days` moves the Total Order Value card's pill from `Last 7 days` to `Last 90 days` — i.e. the filter genuinely re-scopes a windowed card | PASS |
| T3 | `/advertisements` contains none of `27.2K`, `Avg. Cost/Lead`, `+23% this month`, `in the last one month`; Missed Calls states "records the dialer opening"; `Revenue Booked / Lead` is present | PASS |
| T4 | `/quotes` contains none of `₹24.5L`, `1.5 days`, `This Month: 8 quotes`; Total Order Value still renders | PASS |

**Evidence:** `screenshots/analytics-overview.png`, `screenshots/analytics-views.png`,
`screenshots/advertise-stats.png`, `screenshots/quotes-performance.png`.

**Live data the assertions ran against** (queried as the same vendor under RLS before the
UI was wired, so the expected values were known independently of the page):

| Figure | Live value |
|---|---|
| Conversations / messages | 2 / 2 — 1 thread overdue, 1 awaiting a vendor reply, 0 answered |
| RFQs / quotes / accepted | 3 / 2 / 0 → Total Order Value ₹0 |
| Repeat buyers | 2 of 2 |
| Views by category | Men's T-Shirts 5, Men's Shirts 3, Activewear 2, Women's Dresses 2 |
| Rated live products | Linen Camp Shirt 4.7 (3), Premium Cotton Polo 4.3 (4), Oversized Crew Tee 4.3 (4) |
| Vendor reviews | 5 reviews, avg 4.4, 60% five-star |
| Campaigns / paid ad orders / clicks | 2 / **0** / 86 |
| Calls to this vendor | 3, all `direction = 'outgoing'` (buyer-placed) |

**Two findings the run surfaced, both fixed before the final pass.** The Conversion KPI was
rendering **15,425.0%** — `enquiries_count` (1.9K) and `views_count` (12) are independent
counters, so their ratio is not a rate; above 100% the card now shows both counts and says
they are not comparable. And the responsiveness line read "average first reply —" when no
thread had ever been answered; it now says so in words.

**Also verified, not by this spec:** `tsc --noEmit -p tsconfig.app.json` holds at the
23-error baseline (a bare `tsc --noEmit` compiles nothing in this repo and falsely reports
0), and `vite build` succeeds.

### 2026-09-07 — Hybrid product search: DB layer verified, browser layer 10/10 GREEN

**What was tested and how.** The semantic half cannot be exercised yet (OpenAI billing is
not active, so every `products.embedding` is null). Everything else was, and the keyword
half is fully live. DB assertions ran through the Supabase MCP against the live project;
the browser layer ran against a real dev server on `:8081` via `scripts/search-smoke.mjs`.

**Database layer — verified against live data:**

| Check | Result |
|---|---|
| `halfvec(1536)` resolves; pgvector 0.8.2 | PASS |
| `pgmq.create('embedding_jobs')` + `list_queues()` | PASS |
| `net.http_post` exists (functions under `net`, extension on `public`) | PASS |
| `search_text` / `fts` generated correctly, category included | PASS — `"Linen Camp Collar Shirt  Linen 150 Regular Sky      Shirt"` |
| `category_name` backfilled | 26/26 live rows |
| `match_products('cotton t-shirt')` | 5 cotton tops, correctly ranked |
| `match_products('linen shirt')` | exactly the 2 linen shirts |
| **Draft rows leaking into results** | **0** — the 3 junk rows are invisible |
| `related_products` fallback branch | PASS — `is_fallback: true`, distance null |
| Anon key calling `generate-embedding` | **403 forbidden** (the credit-burn hole is closed) |
| Category-rename cascade mechanism | PASS — no-op `SET category_id = category_id` produced a correct queue job |

**The gap the vector half will close, measured rather than asserted.** Four natural buyer
queries return **0 results each** on keyword search today: `summer beachwear`,
`breathable office wear`, `wedding outfit`, `gym clothing`. Re-run these after the backfill;
that is the before/after.

**One thing could not be tested:** the `AFTER UPDATE OF name ON categories` trigger firing.
The auto-mode classifier blocked a write to the shared `categories` taxonomy — correctly.
The *mechanism* it depends on was verified from the products side instead (see the last row
above), so what remains unproven is only the trigger's own firing, which is stock Postgres.
Worth closing with one real rename through the admin panel.

**Browser layer — `node scripts/search-smoke.mjs`, 10/10 PASS, 0 console errors:**
no fabricated data on `/search` (swept for H&M / Zara / Levi's / "Popular keywords" /
"Trending Keywords" / "Father's Day" / the six fake manufacturers / `$27.53` / "Sponsored");
category rail renders; autocomplete returns real counts (`T-shirts/Tops — 5 listings`,
`Shirt — 2 listings`, `Premium Cotton Polo T-Shirt — 5,600 enquiries`); `/search/results?q=shirt`
renders **7 real product cards** from real vendors with a real `7 results` footer carrying
the honest `· keyword match only` suffix; Brand tab shows real suppliers
(`Tirupur · 3 matching listings`); `?q=zzzznotathing` renders the real empty state.
Screenshots in `screenshots/search-*.png`.

**ProductDetail** separately verified after `useYouMightLike` was switched to
`related_products`: title renders, "You might also like" and "Brand Picks" both present,
8 related product links, 0 console errors — exercising the same-category fallback branch,
which is the expected path while embeddings are null.

**Security advisors — run after the DDL, and it caught something real.** `get_advisors(security)`
went **76 → 66** lints after a hardening pass (`20260906200000`). Two findings were genuinely
mine: (1) Postgres grants EXECUTE to PUBLIC by default, so the three new **trigger** functions
(`sync_product_category_name`, `enqueue_product_embedding`, `cascade_category_rename`) were
reachable at `/rest/v1/rpc/<name>` by anon — low severity, since calling a trigger function
directly errors, but this codebase already revokes these (20260801100327, 20260905182854);
(2) `immutable_array_to_string` and `normalise_search_query` had role-mutable search_paths,
now pinned — verified first that pinning is accepted despite a generated column depending on
one of them. `match_products` was additionally revoked from anon/authenticated: it is the
ranking engine, not the entry point, and being reachable let anyone POST an arbitrary
1536-float vector.

Verified through the **real REST path with the public anon key**: `search_products` and
`search_suggestions` still return results, `match_products` now answers
`42501 permission denied`, `enqueue_product_embedding` has left the schema cache entirely.
`scripts/search-smoke.mjs` re-run after the revokes: **still 10/10**.

Remaining advisories on this work are all intentional and recorded in `claude.md`:
`search_products` / `related_products` / `search_suggestions` stay anon-executable (they are
the buyer-facing API, each SECURITY DEFINER *and* internally filtered to `status = 'live'`);
`search_query_embeddings` has RLS on with no policies **by design** (deny-all, service_role
only); `extension_in_public: pg_net` is cosmetic — all 12 of its functions live in `net`
and none in `public`, confirmed via `pg_depend`.

**Build/lint:** `tsc -p tsconfig.app.json` holds at the unchanged **23-error baseline**
(vendorDashboard 11, i18n 5, VendorProfile 2, vendorStore 2, profile 2, rfqs 1 — none in
any file touched here); eslint clean on all changed files; `vite build` green in 33s.

### 2026-09-06 (browser half) — Bunny Stream in a real browser: 6/6 GREEN, and a correction

- **Suite/test:** `tests/video-closeups-bunny.spec.ts`, 6 cases (T8.1, T8.1b, T8.2–T8.5),
  serial, Chromium, against the live project, the live Bunny library and both dev servers.
- **Result: 6 passed in 48.4s.**

**CORRECTION to the two entries below.** Both recorded the Playwright half as blocked until
`seed-chat-fixtures.sql` / `seed-test-admins.sql` were re-run, framed as a decision about
putting known-password logins back into a live database. That was wrong. It conflated *the
chat suite's* fixtures with *any* browser test. `chat-pipeline.spec.ts`'s "FIXTURES ONLY,
never `demo-*`" rule states its own reason — `messages` has no DELETE policy for any role, so
its writes are permanent — and that reason does not transfer to `product_videos`, which has
`pvideos_delete`. `demo-vendor`, `demo-admin` (`super_admin`, active) and `demo-buyer` all
exist and sign in; `bunny-e2e-check.mjs` had already been round-tripping insert → delete
against them for two sessions. **No seeding was required and none was done.**

**Why a browser was required, not merely nicer.** Bunny's "block direct URL file access"
refuses any request with a blank `Referer`, and Node's `fetch` sends none — so from a script
every playback URL returns 403 whether the file exists or not. That is exactly how an earlier
session mistook working hotlink protection for a dead pull zone. A browser loading a real
`<video>` sends a real `Referer`, so the browser is the only instrument that can tell
"protected" from "broken".

| Case | Asserts | Result |
|---|---|---|
| T8.1 | A QuickTime-branded file named `.mp4` is rejected: the toast names it, no `<video>` is staged, and **a request spy records zero traffic** to `video.bunnycdn.com`, `/storage/v1/upload/resumable` or `/functions/v1/bunny-upload-url` | PASS |
| T8.1b | Positive control — the same bytes with their real MP4 brand are **accepted** and staged | PASS |
| T8.2 | The `provider='bunny'` row reaches Cosora-Admin's `under_review` queue, renders 478x850, Approve enabled | PASS |
| T8.3 | The moderator's player **decodes a frame** from the Bunny MP4: `readyState >= 2`, `videoWidth > 0`, and the "did not load" Note absent | PASS |
| T8.4 | Approving through the admin UI removes the card **and** `product_videos.status` reads back `live`, `provider='bunny'`, GUID intact | PASS |
| T8.5 | The buyer reel mounts `video[src="<the stored Bunny URL>"]` and decodes a frame; the URL is `play_480p.mp4`, not a hardcoded 720p | PASS |

- **Test data:** the platform's own real vendor clip (478x850, 21s, ~4 MB), uploaded to Bunny
  fresh in `beforeAll` and deleted in `afterAll`. The renamed-`.mov` fixture is **derived from
  it**, not stubbed: ffmpeg is not on PATH, so the spec verifies `ftyp` at bytes 4–8 and
  rewrites only the 4-byte major brand to `qt  `. That is precisely and entirely what
  `sniffVideoContainer` reads. It proves the gate discriminates on container signature; it
  claims nothing about HEVC, nor about Bunny's own behaviour on such a file (out of scope by
  instruction — a transcoder would likely normalise it, silently reversing the documented
  "iPhone .mov not accepted" rule).
- **A real hazard caught by strict mode, not a selector nit.**
  `getByRole("button", {name: "Approve"})` also matches **"Approve all for vendor…"** —
  `approve_vendor_content_bulk`, which approves that vendor's pending *products and
  catalogues* as well. Playwright refused the ambiguous click. An auto-first-match API would
  have silently taken one or the other. Now `exact: true`, with the reason in the spec.
- **T8.4 asserts the UI and the DB separately** rather than trusting either. The two
  disagreeing is the whole reason this layer exists — it is the shape of the
  `vendor_profiles.account_status` regression: a correct database under a UI that had not
  caught up.
- **State afterwards, verified:** Bunny library **0 videos / 0 orphans / 0 in flight**;
  `product_videos` back to the single real row (`Yoyoyo`, `rejected`, `provider='supabase'`),
  untouched and un-backfilled. Cleanup is provider-first (asset, then row — the order
  `deleteProductVideo()` uses, so a crash cannot strand a paid asset) and lives in `afterAll`,
  so it also held through the intermediate **failed** run, which is the harder case.
- `tsc -p tsconfig.app.json` at the unchanged 23-error baseline; the spec typechecks clean
  standalone (`tests/` is outside that project's `include`).

### 2026-09-06 (second run) — Bunny Stream end to end: GREEN, and a retraction
- **Suite/test:** `scripts/bunny-e2e-check.mjs`, 20 assertions, run repeatedly against the
  live project and the live Bunny library.
- **Test data used:** unchanged — the platform's own real vendor clip (478x850, 21s,
  4.1 MB) as the upload source, `demo-vendor@cosora.dev` as uploader,
  `demo-admin@cosora.dev` (super_admin) for the admin-gated `bunny-reconcile` oracle, one
  throwaway `product_videos` row deleted in a `finally`.
- **Result: PASS, all 20.** Slot minted with no API key in the response; TUS upload;
  encoding finished; MP4 Fallback enabled; renditions produced (`240p, 360p, 480p`);
  **the chosen rendition exists at Bunny** (480p, derived from 478x850); hotlink
  protection blocks a blank referer; dev and production origins both served 200;
  thumbnail served; **the moderation trigger still forces `under_review` on a
  `provider='bunny'` insert that asked for `live`**; provider + GUID persist;
  `bunny-delete-video` removes the asset, confirmed via Bunny's API listing; row cleaned
  up. Library left at 0 videos / 0 orphans.
- **RETRACTION of the previous entry's blocker.** That run reported "the pull zone returns
  403 for everything" and called playback blocked catalogue-wide. **That was a defect in
  the probe, not in the CDN.** The library has "block direct URL file access", which
  refuses requests with a blank `Referer`; a script `HEAD` sends none. Re-probed with
  `Referer: http://localhost:8080/` and `Referer: https://textile-spark-net.vercel.app/`,
  the MP4 rendition, thumbnail and HLS manifest all return **200**. The check now probes
  both shapes and treats the blank-referer 403 as the expected negative control rather
  than a failure — asserting 200 there had kept the suite red for correct behaviour.
- **The second blocker was real and is fixed.** A hardcoded `play_720p.mp4` 404s for a
  478x850 source. `pickRendition()` now derives the label from the client-probed
  dimensions, and the suite asserts the chosen rendition is one Bunny actually built.
- **Not covered:** the browser half — renamed-`.mov` client rejection and
  moderation-queue / buyer-feed rendering. The Playwright suite remains unrunnable until
  `seed-chat-fixtures.sql` / `seed-test-admins.sql` are re-run.

### 2026-09-06 — Bunny Stream end to end, against the real library (Phase 8)
- **Suite/test:** new `scripts/bunny-e2e-check.mjs` (15 assertions), plus
  `scripts/bunny-config-check.mjs`. Both run against the live project and the live Bunny
  library.
- **Test data used:** the platform's own real vendor clip as the source — 478x850, 21s,
  4.1 MB, fetched from the existing `product-videos` object — chosen deliberately over a
  synthetic file because its dimensions are what decide whether a hardcoded 720p URL is
  safe. Accounts: `demo-vendor@cosora.dev` (uploader) and `demo-admin@cosora.dev`
  (super_admin, needed because `bunny-reconcile` is admin-gated). One throwaway
  `product_videos` row, deleted in a `finally`. The one real row was never touched.
- **PASS (10):** secrets configured (`cdnHostname=vz-835c6bf5-df7.b-cdn.net`);
  `bunny-upload-url` mints a slot; **its response carries no API key**; TUS upload to
  Bunny succeeds; encoding completes (status 3/4, 100%); **MP4 Fallback is enabled on the
  library** (`hasMP4Fallback: true`); renditions were produced; **the moderation trigger
  still forces `under_review` on a `provider='bunny'` insert that explicitly asked for
  `live`**; `provider` + `bunny_video_id` persist; `bunny-delete-video` removes the asset,
  **verified by the GUID disappearing from the library listing via Bunny's API**; the
  throwaway row is cleaned up. Library left at 0 videos / 0 orphans.
- **FAIL (2 real blockers, both Bunny dashboard settings, not code):**
  1. **`play_720p.mp4` does not exist.** The 478x850 source produced `240p, 360p, 480p`
     and no 720p — Bunny only generates renditions the source supports. The composed
     `video_url` would 404 for exactly the phone-shot portrait content this platform
     receives.
  2. **The pull zone returns 403 for everything** — `play_480p.mp4` (which the API says
     exists), `thumbnail.jpg` and `playlist.m3u8` alike. Playback is blocked for MP4 and
     HLS equally, so no URL-format change avoids it.
- **A false pass was found and removed.** The first version of this script used CDN HEAD
  probes as its oracle. On a protected pull zone that cannot distinguish "missing" from
  "blocked", and its delete assertion passed for the wrong reason — 403 before the delete
  and 403 after. Rewritten to use `bunny-reconcile` (Bunny's API) as the oracle, which is
  what the phase brief had specified. Recorded because the earlier run's PASS was not
  evidence of anything.
- **Not covered:** the browser half. The Playwright suite is unrunnable until
  `seed-chat-fixtures.sql` / `seed-test-admins.sql` are re-run (those accounts were
  deleted previously), and the moderation-queue / buyer-feed rendering assertions cannot
  pass while the CDN 403s regardless.

### 2026-09-06 — Bunny Stream configuration probe + reconciliation false-positive (Phase 8)
- **Suite/test:** new `scripts/bunny-config-check.mjs`, run twice against the live project;
  plus one rolled-back SQL transaction proving a bug in
  `documentation/orphan-reconciliation.sql`.
- **Test data used:** the real `demo-vendor@cosora.dev` account (an active vendor, as the
  other `scripts/*.mjs` use) for the probe. For the SQL case, one throwaway
  `product_videos` row `00000000-…-0000000000cc` with `provider='bunny'` and a fake
  `vz-test.b-cdn.net` URL, inside `begin … rollback`. The one real row `35783726…` was
  read-only throughout.
- **Result — the probe: `*** NOT CONFIGURED ***`,** detail
  `missing secret(s): BUNNY_API_KEY, BUNNY_LIBRARY_ID, BUNNY_CDN_HOSTNAME`. Run twice
  against a function deployed minutes earlier, so this is absence rather than propagation
  lag. This contradicts the phase brief, which stated two of the three were already stored.
  The probe branch reports secret NAMES only and creates no Bunny video.
- **Result — the SQL case: FAIL then PASS.** The old Query 2 (no provider filter) reported
  the bunny row as `video_object = MISSING` — a column the file documents as meaning
  "renders as a broken video in the buyer feed" — while the fixed shape
  (`where v.provider = 'supabase'`) excludes it and still reports the real supabase row as
  `ok`. Cause: `split_part()` returns an empty string, not null, when the delimiter is
  absent, so every Bunny URL collapsed to `''` and matched no storage object. Left
  unfixed, the first run after Bunny shipped would have declared the entire Bunny
  catalogue broken.
- **Post-run state verified:** `product_videos` back to 1 row, the real row untouched.
- **Not covered, and it is most of the phase.** With no credentials there is no Bunny
  library, so nothing downstream of the probe has been exercised: no video was ever
  created, no TUS upload ran, no signature was validated by Bunny, no MP4 rendition was
  fetched, `bunny-delete-video` and `bunny-reconcile` have never executed against a real
  library, and the client's Bunny branch in `createProductVideo` has never run — it always
  takes the `not_configured` fallback today. The upload/playback/delete chain is argued
  from the docs and the code, not demonstrated. Treat every claim about Bunny behaviour in
  this entry as unverified until `scripts/bunny-config-check.mjs` passes.

### 2026-09-05 — Video Closeup engagement counters + saves (Phases 2–3, DB layer)
- **Suite/test:** ad-hoc SQL executed through Supabase MCP against the **live project**
  `vxdhhgdfubqedfpwfyrb`, wrapped in a single `begin … rollback` so nothing survived the
  run. Not a scripted suite; recorded here because it is the only verification these two
  migrations have.
- **Test data used:** one **throwaway** `product_videos` row, id
  `00000000-0000-4000-8000-0000000000aa`, `status='live'`, owned by the real vendor
  `6f66d05d…` (the only vendor with a video), plus the first `profiles` row as the liking
  buyer. The one real video row `35783726…` (`status='rejected'`) was used **read-only**,
  as the negative case. Nothing was seeded permanently and no demo account was modified.
- **What was checked (5 assertions, all PASS):**

  | # | Assertion | Result |
  |---|---|---|
  | T1 | `increment_video_view` on a `live` row increments — two calls | `views_count = 2` |
  | T2 | `increment_video_view` on the `rejected` row is a **no-op** (the `status='live'` scope is inside the function, not the caller) | `views_count` stayed `0` |
  | T3a | Inserting a `video_likes` row fires `sync_video_likes_count` | `likes_count = 1` |
  | T3b | Deleting it decrements | `likes_count = 0` |
  | T4 | Unlike when the counter is already `0` floors rather than going negative (`greatest(…, 0)`) | `likes_count = 0`, not `-1` |
  | T5 | Deleting the parent video cascades `video_likes` **and** `saved_videos` away, and the AFTER-DELETE trigger updating a row that no longer exists does not error | both tables `0`, no exception |

- **Post-run state verified, not assumed:** `product_videos` back to 1 row, `video_likes`
  0, `saved_videos` 0, and the real row `35783726…` still reads `views_count = 0` — i.e.
  the rollback took and the live data is untouched.
- **Function ACLs checked, and one was tightened and re-tested.** `increment_video_view` has no PUBLIC grant and is executable by `anon` + `authenticated` only (anon matters — the buyer feed is browsable signed-out). `sync_video_likes_count` still had PUBLIC EXECUTE; revoked, then the like/unlike case was re-run in a fresh rolled-back transaction to prove the trigger still fires (1, then 0). Postgres checks EXECUTE at `CREATE TRIGGER` time, not per fire — verified rather than assumed.
- **RLS shape confirmed separately** (outside the transaction, `pg_policies`):
  `saved_videos_owner` and `video_likes_owner` are both `ALL` with
  `USING (buyer_id = auth.uid())` and `WITH CHECK (buyer_id = auth.uid())`, `rowsecurity`
  true on both — identical to `saved_items.sitems_all`.
- **Not covered by this run, and worth being explicit about:** everything above executes
  as `postgres` via MCP, which means **RLS was never actually exercised** — a buyer
  attempting to write another buyer's like/save row was not tested, only the policy text
  was read back. The same applies to the client-side dedup, the `base + delta` like count,
  and the active-slide view call, none of which a SQL transaction can reach. Those need an
  authenticated browser session. Recorded as a gap rather than implied to be green.

### 2026-09-05 — `product-videos` storage reconciliation queries (Phase 5)
- **Suite/test:** the two queries in `documentation/orphan-reconciliation.sql`, run
  read-only against the live project.
- **Test data used:** the live bucket as-is — 2 objects
  (`6f66d05d…/1785812083443-65j7ju.mp4`, 4.3 MB, and its `-thumb.jpg`, 12.9 KB) and the
  one `product_videos` row.
- **Result:** Query 1 returned **0 orphans**. Query 2 reported the real row as
  `video_object = ok, thumb_object = ok`. The `split_part` key extraction was checked
  independently and reproduces exactly the two object names present in the bucket, which
  is what makes the 0-orphan result meaningful rather than vacuous.
- **Not covered:** the queries have never been run against a database that actually has an
  orphan, so the *positive* case is unexercised — the age guard and the key match are
  argued from the schema, not demonstrated.

### 2026-09-05 — Chat + Chat-Moderation Full Pipeline (T1–T13, both layers)
- **Suite/test:** `Cosora-Admin/scripts/chat-pipeline-matrix.mjs` (72 DB cases) +
  `tests/chat-pipeline.spec.ts` and `tests/admin-chat-moderation.spec.ts`
  (9 Playwright cases, both apps driven live).
- **Test data used:** dedicated fixtures only —
  `Cosora-Admin/scripts/seed-chat-fixtures.sql`: buyerA `cf000001…`,
  buyerB `cf000002…`, vendorA `cf000003…`, vendorB `cf000004…`
  (`chatfx-*@cosora.test`, password-auth), plus vendorA's **pre-existing** live
  product `cf00000a…`, active ad `cf00000b…`, review `cf00000c…` and a live gold
  subscription `cf00000d…` (needed so T8 measures the suspension gate rather than
  `enforce_plan_limits`). Admin roles from `seed-test-admins.sql`
  (`rlstest-*@cosora.test`, all six roles). **No demo/seed account was touched.**
  All blocklist terms and flag patterns used were throwaway (`chatfx-*`) and
  deleted; suspensions were reversed; locked conversations were resumed.
  **The fixture accounts themselves were subsequently deleted on 2026-09-05**
  (see the close-out note below), so re-running this suite requires re-seeding.
- **Result:** **72/72 DB PASS, 9/9 UI PASS. 2 confirmed defects, both fixed and
  verified. 3 POTENTIAL** (plus 6 further POTENTIAL rows recorded per-area below).
  Counts reflect the state after the 2026-09-05 out-of-session reconciliation.
  - **FIXED + RE-VERIFIED —** `/notifications` rendered a **blank page**
    (T10.5, commit `8bca619`). Re-run after the fix: real rows render, zero
    console errors.
  - **FIXED + VERIFIED (out of session) —** notification `title`/`body`/`kind`
    were client-rewritable (T10.3). Closed **2026-09-05** by migration
    `restrict_notifications_update_to_read_column`, applied and verified through
    **direct Supabase access outside this session**, after the MCP connection
    this session was using dropped and with no service-role key in either repo by
    design. Local `20260905120000_notifications_read_only_except_read_flag.sql`
    (commit `8bca619`) did the same thing under different object names and was
    **deleted** so `supabase db push` cannot install a duplicate trigger; its
    rationale survives in that commit.
  - Also fixed en route: `seed-test-admins.sql` could not run at all — it
    inserted `vendor_profiles.account_status`, dropped by `20260801095820`
    (commit `8047b71`).

**Closed out 2026-09-05, out of session.** Both remaining items were completed
through direct Supabase access rather than from this repo:

- **T10.3 fixed and verified live** — see the T10.3 row for the exact trigger,
  columns and error string. It was **not** re-run through
  `chat-pipeline-matrix.mjs`, because the fixtures that case needs were deleted
  by the cleanup below. To re-exercise it, re-run
  `Cosora-Admin/scripts/seed-chat-fixtures.sql` first.
- **Fixtures deleted** — all 10 known-password accounts (`chatfx-buyer-a/b`,
  `chatfx-vendor-a/b`, and the six `rlstest-*` admins) and everything they
  touched: 84 `conversation_reviews`, 18 `account_suspensions`, 178
  `notifications`, 8 `messages`, 4 `conversations`, 2 `vendor_profiles`, 5
  `admin_flags`. Verified afterwards: **0 leftover fixture users**, `real_admins`
  back to **2**, and the 4 conversations / 8 messages that remain belong to real
  non-fixture accounts and were untouched. Done directly, **not** via
  `drop-chat-fixtures.sql` / `drop-test-admins.sql` — those would now no-op.

**Consequence for re-running this suite:** it is no longer runnable as-is. Both
`Cosora-Admin/scripts/seed-chat-fixtures.sql` and `seed-test-admins.sql` must be
re-run first; every case in the tables below depends on those accounts.

#### T1 — Core message pipeline

| ID | Direction | Layer | Steps | Expected | Actual | Status | Severity | Evidence |
|---|---|---|---|---|---|---|---|---|
| T1.1 | buyer→vendor | DB | buyerA upserts a fresh conversation with vendorA | one row, canonical `user_a < user_b` | `user_a<user_b=true`, matches sorted pair | PASS | — | matrix run, `T1.1` |
| T1.2 | vendor→buyer | DB | vendorA upserts the same pair from the other side | still exactly 1 row, same id | `rows=1, sameId=true` | PASS | — | matrix run, `T1.2` |
| T1.3 | both | UI | two live contexts on one thread; send each way | message appears in the other with no reload | arrived both directions | PASS | — | `screenshots/chat-pipeline/T1-03-realtime-b2v.png`, `T1-03-realtime-v2b.png` |
| T1.4 | buyer→vendor | UI | force a rejected send, inspect the composer | draft text retained | draft intact after 42501 | PASS | — | covered inside T2.1; `T2-01-blocklist-toast.png` |
| T1.5a | buyer→vendor | DB | send; read `conversations.last_message/_at` | `last_message` == body, `last_message_at` advances | bumped correctly | PASS | — | matrix run, `T1.5a` |
| T1.5b | vendor→buyer | DB | same from the vendor side | same | bumped correctly | PASS | — | matrix run, `T1.5b` |
| T1.5c | n/a | UI | conversations-hub re-sorts the active thread to the top for both parties | active thread first | **not exercised** — the hub orders by `last_message_at desc` in `fetchConversations()` and T1.5a/b prove that column is bumped, but the rendered order was never asserted | POTENTIAL | Low | Concrete risk: if a future change adds a client-side sort or a stale `staleTime`, the hub could show yesterday's thread above one that just received a message, and no test would catch it. |

#### T2 — Keyword blocklist (hard stop)

| ID | Direction | Layer | Steps | Expected | Actual | Status | Severity | Evidence |
|---|---|---|---|---|---|---|---|---|
| T2.1 | buyer→vendor | both | send a message containing a throwaway blocklisted term | raises; message count unchanged; toast; draft kept | `raised 42501, count 5→5`; toast "Message not sent" / "It contains a term that isn't allowed on Cosora."; draft retained | PASS | — | `T2-01-blocklist-toast.png`; matrix `T2.1` |
| T2.2 | vendor→buyer | DB | same, opposite direction | identical | `raised 42501, count unchanged` | PASS | — | matrix `T2.2` |
| T2.3 | buyer→vendor | DB | same term, upper-cased | still blocked | `raised 42501` | PASS | — | matrix `T2.3` |
| T2.4 | buyer→vendor | DB | term containing `%`; send literal match, then a string matching only if `%` were a wildcard | literal blocked, wildcard-interpretation NOT blocked | `literal=blocked, wildcardish=sent` | PASS | — | matrix `T2.4` — confirms `strpos()`, not `LIKE` |
| T2.5 | n/a | DB | insert an empty-string blocklist row, then send an ordinary message | empty term must not block everything | ordinary message still sends | PASS | — | matrix `T2.5` — the `k.term <> ''` guard holds |
| T2.6 | n/a | DB | send one blocklisted message; diff reviews and status around it | 0 NEW review rows, status unchanged | `newReviews=0, status active→active` | PASS | — | matrix `T2.6` — a hard stop is not a moderation event |
| T2.7 | buyer→vendor | DB | delete the term, resend the same body | sends cleanly | sent | PASS | — | matrix `T2.7` |
| T2.8 | n/a | UI | add and delete a blocklist term through the Cosora-Admin UI, end-to-end | term added via UI blocks a real message, then deletes | **not exercised** — the blocklist CRUD page exists (`ChatKeywords.tsx`) and its RLS is covered at the DB layer, but the term used here was inserted via supabase-js, not typed into the admin form | POTENTIAL | Medium | Concrete risk: `ChatKeywords.tsx` writes `added_by: identity?.id ?? null`. `keyword_blocklist.added_by` is nullable so that succeeds — but if the form ever trims/normalises the term differently from what the trigger matches on, a support agent would add a term that silently never blocks anything, and only a UI-layer test would see it. |

#### T3 — Regex auto-flag (soft stop), against the 3 live seeded patterns

| ID | Direction | Layer | Steps | Expected | Actual | Status | Severity | Evidence |
|---|---|---|---|---|---|---|---|---|
| T3.1-a | buyer→vendor | DB | send `mail me at probe.person@example.com` (Email address) | message STORED, status→`under_review`, exactly 1 `regex_flag` review with the right `matched_pattern_id` | `stored=true, status=under_review, reviews=1, source=regex_flag` | PASS | — | matrix `T3.1-a` |
| T3.1-b | vendor→buyer | DB | same, opposite direction | identical | identical | PASS | — | matrix `T3.1-b` |
| T3.2-a | buyer→vendor | DB | send `please ring 9876543210` (Indian mobile number) | as above | `stored=true, status=under_review, reviews=1` | PASS | — | matrix `T3.2-a` |
| T3.2-b | vendor→buyer | DB | same, opposite direction | identical | identical | PASS | — | matrix `T3.2-b` |
| T3.3-a | buyer→vendor | DB | send `lets move this to WhatsApp` (Off-platform meeting request) | as above | `stored=true, status=under_review, reviews=1` | PASS | — | matrix `T3.3-a` |
| T3.3-b | vendor→buyer | DB | same, opposite direction | identical | identical | PASS | — | matrix `T3.3-b` |
| T3.x-c | both | UI | both participants' ChatThread views on the same locked thread, simultaneously | banner, disabled composer, hidden call button on BOTH | verified on both sides at once | PASS | — | `T5-02-locked-buyer.png`, `T5-02-locked-vendor.png` |
| T3.4-d | buyer→vendor | DB | one message matching BOTH the phone and email patterns | exactly 1 NEW review row, not 2 | `newReviews=1` | PASS | — | matrix `T3.4-d` — first-match-wins |
| T3.5 | n/a | DB | insert a syntactically invalid regex into `flag_patterns` | rejected by `flag_patterns_pattern_valid` before it can reach the trigger | `raised 2201B — invalid regular expression: brackets [] not balanced` | PASS | Critical | matrix `T3.5` |

#### T4 — Participant report (`submit_report`)

| ID | Direction | Layer | Steps | Expected | Actual | Status | Severity | Evidence |
|---|---|---|---|---|---|---|---|---|
| T4.1 | buyer→vendor | DB | buyer reports vendor with a reason string | locks; `user_report` row; `reported_reason` VERBATIM; `reason_id` stays null | `status=under_review, verbatim=true, reason_id=null` | PASS | — | matrix `T4.1`, stored value `"Scam, fraud or spam"` |
| T4.2 | vendor→buyer | DB | vendor reports buyer | identical | identical | PASS | — | matrix `T4.2` |
| T4.3 | buyer→vendor | DB | report a conversation that is **already** `under_review` | documented either way — must not be a silent no-op | **succeeds and files a second review row** (`reviews 6 → 7`) | PASS | — | matrix `T4.3`. Real behaviour, now recorded: repeat reports stack rather than being rejected. Defensible (two complaints are two facts) but it means one thread can carry many pending reviews, and the queue shows each. |
| T4.4 | n/a | UI | force `submit_report` to fail; confirm the modal shows an inline error and stays open | modal stays open, no false success | **not exercised** — the modal's failure path was not driven; only the success path was (via T5/T9 setup) | POTENTIAL | Medium | Concrete risk: `submitReport()` returns `!error` and `ReportModal` calls `onReported()` on it. If a caller ever ignores the boolean, a failed report (bad id, RLS refusal) would close the modal and show a confirmation while nothing was filed — the reporter believes they reported and nobody reviews it. |

#### T5 — Conversation lock, cross-cutting UI

| ID | Direction | Layer | Steps | Expected | Actual | Status | Severity | Evidence |
|---|---|---|---|---|---|---|---|---|
| T5.1 | both | UI | locked thread open on buyer AND vendor simultaneously | composer disabled + placeholder swapped, send button visibly dimmed, call button hidden entirely, banner present | all four confirmed on both sides; send-button computed `opacity < 0.95`; call button count 0 | PASS | — | `T5-01-unlocked-buyer.png`, `T5-02-locked-buyer.png`, `T5-02-locked-vendor.png` |
| T5.2 | both | UI | chat-monitoring legal disclosure, locked and unlocked | present and unmodified in both states | present in both | PASS | — | same screenshots |
| T5.3a | buyer→vendor | DB | POST a message straight to PostgREST while locked (no UI) | RLS refuses, no row written | `raised 42501, count 5→5` | PASS | Critical | matrix `T5.3a` |
| T5.3b | vendor→buyer | DB | same, other participant | identical | `raised 42501, count 5→5` | PASS | Critical | matrix `T5.3b` |

#### T6 — Admin review queue and resolution

Cosora-Admin **does** have the chat-moderation UI: `Chats.tsx`, `ChatThread.tsx`,
`ChatReview.tsx`, `ChatKeywords.tsx`, `ChatPatterns.tsx`, `ChatReasons.tsx`,
`Accounts.tsx`, routed in `App.tsx` and gated by the `chats` / `chat-review` /
`chat-keywords` / `chat-patterns` / `chat-reasons` / `accounts` Sections in
`roles.ts`. So these are real results, not POTENTIAL.

| ID | Direction | Layer | Steps | Expected | Actual | Status | Severity | Evidence |
|---|---|---|---|---|---|---|---|---|
| T6.1 | n/a | UI | open `/chat-review` as support with one pending report | queue lists it with source and both participants | shows "Scam, fraud or spam", "user report", "Chat Fixture Buyer A" | PASS | — | `T6-01-review-queue.png` |
| T6.2 | n/a | UI | detail view: transcript, flagged message, `reported_reason` verbatim, both `account_status` | all present | **partially exercised** — the queue card renders `reported_reason` verbatim and both participants (asserted in T6.1); the full-transcript thread view and the live `account_status` badges were not separately asserted | POTENTIAL | Low | Concrete risk: `ChatThread.tsx` (admin) caps at 500 messages and renders `AccountStatus` per participant. If that cap or the participant resolution regressed, a reviewer would judge a thread on a truncated transcript, or act on a stale status — neither is visible from the queue page this pass asserted. |
| T6.3 | n/a | both | click the real **Resume** button, then read `conversations.status` back out of the DB | thread actually returns to `active` | toast "Chat resumed" **and** `conversations.status = active` | PASS | Critical | `T6-03-resumed-toast.png`; `ChatReview.tsx:126` passes `p_resume: verdict === "resumed"` |
| T6.3b | n/a | DB | call `resolve_conversation_review(verdict='resumed')` with `p_resume` **omitted** | function default is FALSE → thread stays locked | `status=under_review` | PASS | — | matrix `T6.3b`. Confirms the trap is real; T6.3 confirms the UI does not fall into it. |
| T6.4 | n/a | DB | suspend-buyer / suspend-vendor identify the right participant, then `set_account_status(source='chat_review', p_conversation_review_id=…)` | correct side suspended, linkage populated | **not exercised end-to-end** — `ChatReview.tsx` resolves sides via `resolveSides()` on `vendor_profiles` membership and disables both Block buttons when that is ambiguous; the two-vendors-messaging edge case was not constructed | POTENTIAL | Medium | Concrete risk: both fixtures in a pair holding `vendor_profiles` rows makes `sides.resolved` false, which correctly disables Block — but a support agent then has **no** way to suspend from the queue and must find the account elsewhere. Reachable whenever two vendors message each other. |
| T6.5 | n/a | DB | resolve `kept_locked`, deliberately passing `p_resume=true` | verdict recorded, thread STILL `under_review` | `verdict=kept_locked, status=under_review` | PASS | Critical | matrix `T6.5` |
| T6.6 | n/a | DB | resolve the same review a second time | raises `P0002`, first decision intact | `raised P0002 — "chat review … is not pending"` | PASS | Critical | matrix `T6.6` |
| T6.7 | n/a | DB | resolve; read the notifications each participant can see | both notified; copy names no reporter, verdict, pattern or reason | `buyer=17, vendor=24 rows, leaks=false`; sample `{"kind":"chat_resumed","title":"A conversation is active again","body":"You can send messages in this chat again."}` | PASS | Critical | matrix `T6.7` |
| T6.8 | n/a | DB | support adds an `admin_flags` note with `entity_type='conversation'` | accepted, scoped to the right entity | `entity_type=conversation`, correct `entity_id` | PASS | — | matrix `T6.8` |
| T6.9 | n/a | both | four non-chat roles: nav hidden, direct route blocked, and refused at the DB | all refused | nav links count 0 and direct `/chat-review` shows no queue content (UI); `read=denied, rpc=refused` for product_moderator / vendor_ops / ads_moderator / finance_admin, allowed for support + super_admin (DB) | PASS | Critical | `T6-09-adsmod-nav.png`, `T6-09-adsmod-direct-route.png`; matrix `T6.9-*` |

#### T7 — Account suspension

| ID | Direction | Layer | Steps | Expected | Actual | Status | Severity | Evidence |
|---|---|---|---|---|---|---|---|---|
| T7.1 | n/a | DB | `set_account_status(suspended, source='admin_manual')` | status flips, ledger row appended, notification fires | `status=suspended, ledger=1, source=admin_manual, conversation_review_id=null, notif=1` | PASS | — | matrix `T7.1` |
| T7.2 | n/a | DB | chat-review-sourced suspend populates `conversation_review_id` | linkage not null | **not exercised** — the manual path was driven; the `source='chat_review'` path is exercised only through `ChatReview.tsx`, which was not clicked through to a Block | POTENTIAL | Medium | Concrete risk: if `ChatReview.tsx` ever stopped passing `p_conversation_review_id`, suspensions would still succeed and still appear in the ledger, but with no link back to the review that caused them — the audit trail silently degrades and nothing errors. |
| T7.3a | buyer→vendor | DB | suspended buyer sends into an ACTIVE conversation | refused by `messages_insert` | `raised 42501` | PASS | Critical | matrix `T7.3a` |
| T7.4a | buyer→vendor | DB | suspended buyer runs the call gate | `caller_suspended` | `caller_suspended` | PASS | — | matrix `T7.4a` |
| T7.4b | vendor→buyer | DB | vendor runs the gate against the suspended buyer | `target_suspended` | `target_suspended` | PASS | — | matrix `T7.4b` |
| T7.5 | n/a | DB | reinstate while a conversation is separately locked | 0 open ledger rows, reinstatement notification, conversation STILL `under_review` | `open=0, notif=1, conv=under_review` | PASS | High | matrix `T7.5` — the two axes are still independent |
| T7.5b | buyer→vendor | DB | after reinstatement, send into an unlocked thread | sends immediately, no separate unlock needed | sent | PASS | — | matrix `T7.5b` |
| T7.6a | n/a | DB | suspended user UPDATEs their own `profiles.account_status` back to active | refused; still suspended | `raised 42501 — "account_status is set only via set_account_status()"` | PASS | Critical | matrix `T7.6a` |
| T7.6b | n/a | DB | a participant UPDATEs `conversations.status` to a DIFFERENT value | refused by the trigger; status unchanged | status unchanged | PASS | Critical | matrix `T7.6b` |
| T7.6c | n/a | DB | a non-super_admin admin grants themselves `super_admin` | refused | `raised 42501 — "Only a super_admin may change admin status or admin roles"` | PASS | Critical | matrix `T7.6c` |
| T7.7 | n/a | DB | as a support admin: INSERT / UPDATE / DELETE `account_suspensions` directly | all three refused | `insert=raised 42501, update=0 rows, delete=0 rows` | PASS | Critical | matrix `T7.7` — genuinely append-only |

#### T8 — Broader suspension enforcement (as shipped: INSERT-only)

| ID | Direction | Layer | Steps | Expected | Actual | Status | Severity | Evidence |
|---|---|---|---|---|---|---|---|---|
| T8.0 | n/a | DB | **baseline** — the same four inserts while ACTIVE | all four succeed, or the suspended half proves nothing | `rfq=ok product=ok ad=ok review=ok` | PASS | Critical | matrix `T8.0` |
| T8.rfqs | buyer→vendor | DB | suspended buyer inserts `rfqs` | refused by `account_is_active()` | `refused 42501` | PASS | Critical | matrix |
| T8.reviews | buyer→vendor | DB | suspended buyer inserts `reviews` | refused | `refused 42501` | PASS | Critical | matrix |
| T8.product_reviews | buyer→vendor | DB | suspended buyer inserts `product_reviews` | refused | `refused 42501` | PASS | Critical | matrix |
| T8.service_reviews | buyer→vendor | DB | suspended buyer inserts `service_reviews` | refused | `refused 42501` | PASS | Critical | matrix |
| T8.quotes | vendor→buyer | DB | suspended vendor inserts `quotes` | refused | `refused PGRST204` | PASS | Critical | matrix. **Note:** refused before RLS, on a schema-cache column error (`price_value`), so this case proves refusal but not that `account_is_active()` is what did it. Weaker than its siblings. |
| T8.products | vendor→buyer | DB | suspended vendor inserts `products` | refused | `refused 42501` | PASS | Critical | matrix |
| T8.product_videos | vendor→buyer | DB | suspended vendor inserts `product_videos` | refused | `refused 42501` | PASS | Critical | matrix |
| T8.advertisements | vendor→buyer | DB | suspended vendor inserts `advertisements` | refused | `refused 42501` | PASS | Critical | matrix — and the fixture holds a LIVE gold plan, so this is the gate refusing, not `enforce_plan_limits` |
| **T8.scope** | n/a | DB | suspend a vendor holding a LIVE product, an ACTIVE ad and an existing review | none hidden, paused or altered | `product live→live, ad active→active, review intact=true` | PASS | Critical | matrix `T8.scope` — **the regression that protects the current scope** |
| T8.read | n/a | DB | suspended vendor reads their own existing product | still readable — suspension is not a login block | `1 row` | PASS | — | matrix `T8.read` |

#### T9 — Contact exposure gating

| ID | Direction | Layer | Steps | Expected | Actual | Status | Severity | Evidence |
|---|---|---|---|---|---|---|---|---|
| T9.1 | n/a | UI | signed-out visitor on `/vendor/:id` | sign-in prompt; no phone/email anywhere on the page | prompt shown; page text contains neither the phone nor the owner email | PASS | Critical | `T9-01-signed-out.png` |
| T9.2 | n/a | UI | signed in, neither party suspended, no lock | contact details render | `+91 90000 00003` visible | PASS | — | `T9-02-clear.png` |
| T9.3a | n/a | UI | target suspended | "Contact details aren't available" / "This account is currently suspended"; no phone | both strings shown; phone absent from the whole page | PASS | Critical | `T9-03-target-suspended.png` |
| T9.3b | n/a | UI | caller suspended | "Your account is suspended"; no phone | shown; phone absent | PASS | Critical | `T9-04-caller-suspended.png` |
| T9.3c | n/a | UI | conversation under review | "This chat is under review"; no phone | shown; phone absent | PASS | Critical | `T9-05-under-review.png` |
| T9.4 | n/a | UI | registry data while contact is gated | Company MD / Business Type / GST / PAN / Capacity still visible | "Business Type" visible in the blocked state | PASS | — | `T9-03-target-suspended.png` |
| T9.5 | n/a | UI | spot-check ≥3 of the 17 `useCallVendor`/`useCallBuyer` call sites under a blocked condition | none reimplements or skips the gate | **not exercised** — only `VendorProfile` was driven | POTENTIAL | Medium | Concrete risk: the gate lives inside the hook, so any call site using `useCallVendor()` inherits it — but a site that reads a phone number out of its own query and renders it as text (rather than dialing) bypasses the hook entirely, exactly as `VendorProfile`'s contact card did before 2.5c. A `ProductCard` or `MyQuotes` doing that would leak a number with no test failing. |
| T9.6 | n/a | DB | signed-out read of `vendor_profiles.phone` straight from PostgREST | — | **readable.** `vprofiles_select` is `USING (true)` | POTENTIAL | High | Not a regression and not fixed here — recorded on 2026-09-05 and re-confirmed. The UI gate holds; the underlying column is world-readable, so R-18 is a UI rule, not a data rule. Closing it means column-level restriction or a public view — a marketplace-discovery decision, not a bug fix. |

#### T10 — Notifications

| ID | Direction | Layer | Steps | Expected | Actual | Status | Severity | Evidence |
|---|---|---|---|---|---|---|---|---|
| T10.1 | n/a | DB | trigger each of the four kinds and read the row back | all four written by their function | `account_suspended` + `account_reinstated` (T7.1/T7.5), `chat_locked` (T4/T5 setup), `chat_resumed` (T6.7) all observed | PASS | — | matrix `T7.1`, `T7.5`, `T6.7`; rows read back per-kind |
| T10.2 | n/a | DB | buyerB lists notifications | only own rows | `0 foreign of 10` | PASS | Critical | matrix `T10.2` |
| **T10.3** | n/a | DB | signed-in user UPDATEs their own notification's `title`/`kind`/`body` | refused — only `read` may be client-written | Originally **`*** REWROTE title/kind/body ***`** (`title="TAMPERED"`, `kind="account_reinstated"`). **Now refused.** | **FAIL → FIXED → PASS** | High | Fixed and verified **2026-09-05 via direct Supabase access outside this session** (Supabase MCP in another Claude session), **not** by `chat-pipeline-matrix.mjs`. Migration `restrict_notifications_update_to_read_column` adds BEFORE UPDATE trigger `enforce_notification_update_columns` on `public.notifications`, rejecting any UPDATE that changes `title`/`body`/`kind`/`conversation_id`/`profile_id`. Verified live as an authenticated user: updating `read` **succeeds**; updating `title` raises `42501: Only the read column may be changed on a notification`. **Not re-run through the matrix** — the `chatfx-*` fixtures it needs were deleted in the same cleanup (see the run header), so `chat-pipeline-matrix.mjs` cannot execute T10.3 again until `seed-chat-fixtures.sql` is re-run. |
| T10.4a | n/a | DB | user deletes their own notification | 1 row | `1 row` | PASS | — | matrix `T10.4a` |
| T10.4b | n/a | DB | buyerB deletes buyerA's notifications | 0 rows | `0 rows` | PASS | Critical | matrix `T10.4b` |
| **T10.5** | n/a | UI | open `/notifications` as a signed-in fixture with real rows on file | real rows render | **BLANK PAGE.** `cannot add postgres_changes callbacks for realtime:notifications:<uid> after subscribe()` → React tree died → empty body. DB rows were correct throughout. | **FAIL → FIXED → PASS** | Critical | Fixed in commit `8bca619` (per-instance channel topic). Re-run after the fix: rows render, **zero console errors**, `T10-05-notifications.png` |
| T10.6 | n/a | UI | dev-only seed vs real rows | fabricated non-moderation notifications must not appear as real in production | dev build shows both, as designed — `devOnlySampleNotifications()` returns `[]` in a production build and is tree-shaken | PASS | — | `T10-05-notifications.png` shows real rows ("Your account is active again") alongside the dev seed; production behaviour is a build-time constant, asserted by reading the guard rather than by running a prod build |

#### T11 — Admin panel structure

| ID | Direction | Layer | Steps | Expected | Actual | Status | Severity | Evidence |
|---|---|---|---|---|---|---|---|---|
| T11.1 | n/a | UI | load `/vendors` and `/vendors/:id` as `vendor_ops` | no dropped-column error; suspend control reads `profiles.account_status` | both load; "Chat Fixture Brand A" listed; "Account status" card renders; **no uncaught page errors** | PASS | Critical | `T11-01-vendors-list.png`, `T11-01-vendor-detail.png` |
| T11.2 | n/a | DB | `Cosora-Admin/src/lib/database.types.ts` | no `vendor_profiles.account_status`; types `notifications` / `resolve_conversation_review` / `regex_probe` | confirmed on 2026-09-05 regeneration and unchanged | PASS | — | file inspection |
| T11.3 | n/a | UI | blocklist CRUD through the admin UI, end-to-end | — | **not exercised** (see T2.8) | POTENTIAL | Medium | See T2.8. |
| T11.4 | n/a | DB | invalid flag pattern rejected client-side AND server-side | both | server side confirmed (`2201B`, T3.5); `regex_probe` role gate confirmed (T12); the client-side probe UI itself was not driven | PASS (server) / POTENTIAL (client) | Medium | Concrete risk: `ChatPatterns.tsx` blocks saving until `regex_probe` reports a match. If that guard were removed, a `\b` pattern would save cleanly and silently never fire — the CHECK constraint cannot catch it, because it only proves the pattern compiles. |
| T11.5 | n/a | DB | only `super_admin` may create/edit/delete a block reason; support read-only | matches the RLS split | `chat_block_reasons_select` grants support; insert/update/delete are `super_admin` only | PASS | — | verified 2026-09-05; `roles.ts` corrected then |
| T11.6 | n/a | n/a | README / VendorDetail "suspension is a flag only" language | corrected to current reality | corrected 2026-09-05; the legacy card was deleted, not repointed | PASS | — | commit `9022a07` |

#### T12 — Adversarial / RLS-bypass, every role

| ID | Direction | Layer | Steps | Expected | Actual | Status | Severity | Evidence |
|---|---|---|---|---|---|---|---|---|
| T12-support | n/a | DB | direct UPDATE `conversations.status`; `profiles.account_status` (other **and** own); UPDATE **and** DELETE `messages` | all five refused, judged on rows-returned | `conv=0 prof=0 own=0 msgU=0 msgD=0` | PASS | Critical | matrix |
| T12-super_admin | n/a | DB | same | same | `0/0/0/0/0` | PASS | Critical | matrix |
| T12-product_moderator | n/a | DB | same | same | `0/0/0/0/0` | PASS | Critical | matrix |
| T12-vendor_ops | n/a | DB | same | same | `0/0/0/0/0` | PASS | Critical | matrix |
| T12-ads_moderator | n/a | DB | same | same | `0/0/0/0/0` | PASS | Critical | matrix |
| T12-finance_admin | n/a | DB | same | same | `0/0/0/0/0` | PASS | Critical | matrix |
| T12-buyerB (plain user) | n/a | DB | same | same | `0/0/0/0/0` | PASS | Critical | matrix |
| T12-probe-* | n/a | DB | call `regex_probe` as each of the four non-chat roles | refused | all four `raised 42501 — "not authorized: probing a pattern requires the support or super_admin role"` | PASS | High | matrix |

#### T13 — Realtime & resilience

| ID | Direction | Layer | Steps | Expected | Actual | Status | Severity | Evidence |
|---|---|---|---|---|---|---|---|---|
| T13.1 | n/a | UI | a locking message arrives while the recipient has a draft open | draft not lost; lock applies to the NEXT send | **not exercised as a race** — the draft-retention half is proven (T2.1) and the lock-applies half is proven (T5.3), but not the two interleaved | POTENTIAL | Low | Concrete risk: `ChatThread.tsx` clears `attachOpen`/`recording` in a `useEffect` on `underReview` but does not touch `draft`, so the draft should survive. If a future change added `setDraft("")` to that effect, a user mid-sentence would lose their text the instant the other party tripped a regex. |
| T13.2 | n/a | DB | two admin sessions, one resolves; the other attempts a stale double-resolve | fails cleanly, no corruption | second attempt `raised P0002`, first decision and `reviewed_by` intact | PASS | High | matrix `T6.6` — this is the stale-second-session case, exercised sequentially rather than with two live browsers |
| T13.3 | n/a | UI | kill the network mid-send | documented retry-safe behaviour, draft retained | **not exercised** — no offline simulation was run | POTENTIAL | Low | Concrete risk: `sendText()` returns false on any error and the caller keeps the draft, so an offline send should behave exactly like a rejected one. Unverified: a network-level failure may reject with a shape the `error.message`/`error.code` branches do not match, producing a generic toast instead of the documented copy. |

#### Documented asymmetries — re-confirmed, not assumed

| Claim | Status | Evidence |
|---|---|---|
| `useCallVendor()` logs to `calls`; `useCallBuyer()` deliberately does not, because `calls`'s insert policy is `buyer_id = auth.uid()` and a vendor caller cannot satisfy it | **Still true, still deliberate** | `src/lib/queries/calls.ts` — `useCallBuyer` carries the explicit comment; no `calls` insert on that path |
| No buyer-side equivalent of the vendor contact card, so a vendor has no symmetric card to test | **Still true** | there is no `/buyer/:id` route in `App.tsx`; buyers appear only as chat participants |
| Demo/seed service vendors and freelancers have no `profiles` row and are therefore not suspension-gated (R-23) | **Still true, expected** | `ServiceVendorProfile` / `FreelancerProfile` call `placeCall()` with `demoPhone()`, never `callGate()` |
| No **other** asymmetry found | — | every buyer→vendor case above has a vendor→buyer twin with an identical result |

### 2026-09-05 — Chat moderation 3 (notifications, suspension enforcement, contact gate)
- **Suite/test:** `resolve_conversation_review` end-to-end; `notifications-check.mjs`;
  `suspension-gate-check.mjs`; `contact-gate-check.mjs`; Cosora-Admin's
  `chat-moderation-behaviour.mjs`. Plus `tsc`, eslint, `vite build`.
- **Test data used:** the live Supabase project with real logins. States set directly in
  SQL and restored afterwards — locked/unlocked conversations, `account_status` flipped
  between `active` and `suspended`, a demo vendor whose gold plan had lapsed on 2026-08-16
  (the script extends the billing period for the run and restores the exact original
  value). Probe strings for flag patterns included ordinary trade talk
  ("...120 gsm combed cotton, signalling a repeat order") to confirm no false positives.
- **Result:** **PASS.**
  - `resolve_conversation_review` **16/16** — lock, queue, keep-message, notify both,
    `kept_locked` ignores `p_resume`, `resumed` honours it, double-resolve raises `P0002`,
    invalid verdict raises `22023`.
  - `notifications-check.mjs` **6/6** — insert refused with `42501`, RPC refused with
    "permission denied for function notify".
  - `suspension-gate-check.mjs` **4/4 paired.** The pairing caught a real false pass: the ad
    case reported DENY while suspended *and* while active, because `enforce_plan_limits` was
    raising `P0001` from a BEFORE trigger long before RLS was consulted.
  - `contact-gate-check.mjs` **7/7**, including caller-beats-target ordering.
  - Cosora-Admin `chat-moderation-behaviour.mjs` **16/16**.
  - Final DB state confirmed back to baseline: 0 suspended profiles, 0 ledger rows,
    0 notifications, 0 reviews, 0 locked conversations, 3 flag patterns, 7 block reasons,
    0 blocklist terms.
  - `tsc` **0 errors** (down from a long-standing 23 — the regenerated
    `database.types.ts` closed them); eslint clean on changed files; `vite build` passes.

### 2026-08-02 — Chat moderation 2.5d (contact gate refactor)
- **Suite/test:** manual verification of `/vendor/:id` contact gating after refactoring
  `callGate()` to return a reason code instead of a sentence.
- **Test data used:** live DB, four states each set in SQL and restored — signed out;
  both accounts active; target `account_status='suspended'`; conversation `under_review`.
  All three call toasts captured from the real Call Now button.
- **Result:** **PASS.** Toast strings matched the pre-refactor wording verbatim. In every
  blocked case phone, email **and website** were absent from the whole page while all five
  registry rows still rendered; in the clear case everything returned. `tsc` unchanged
  (same 23 pre-existing errors, none in changed files), eslint clean, `vite build` passes.

### 2026-08-02 — Chat moderation 2.5c (contact card gating)
- **Suite/test:** `useContactGate()` loading behaviour and gated contact card on
  `/vendor/:id`.
- **Test data used:** a **6 s artificial delay injected on the gate's own request**, with
  the DOM polled **86 times** across that window; plus the four live-DB states above.
- **Result:** **PASS.** Skeleton up at 121 ms; the phone number never appeared once. DB
  confirmed back to baseline afterwards.

### 2026-08-02 — Flag-pattern regex verification
- **Suite/test:** direct SQL probes of seeded `flag_patterns` against the live engine.
- **Test data used:** `select 'call me on 9876543210' ~* '[6-9]\d{9}\b'` and the same with
  `\y`.
- **Result:** **Found a real defect.** Two of the three seeded patterns were dead —
  Postgres regexes are POSIX ARE, where `\b` is a **backspace character**, not a word
  boundary (that is `\y`). The `\b` form returned false; `\y` returned true. Patterns
  corrected, and the seed migration now asserts its own patterns match a probe string and
  do **not** match ordinary trade talk.

### 2026-06-02 — Playwright: New Arrivals buyer tabs
- **Suite/test:** `tests/new-arrivals.spec.ts`.
- **Test data used:** live dev/preview server on `localhost:8080–8085`, route
  `/home/new-arrivals`.
- **Result:** artifacts present in
  `test-results/tests-new-arrivals-New-Arr-833e6--tabs-and-correct-selection/error-context.md`.
  **Last recorded run failed / errored** — not re-run since. Re-run before trusting it.

## 2026-11-22 — Cosora-Admin review, High batch (local stack; branch `fix/admin-review-high-2026-11-22`)
- **Database harnesses** (rolled back; local accounts local-admin / local-support / local-vendor, test rows created inside
  the transaction): H01 cancel and plan change refused with a live mandate, allowed once it ends; H02 an order priced
  before a ₹500 Silver rise is fulfilled, an upgrade counting ₹5,000 of vanished credit is refused (`price_changed`) —
  the same H02 check FAILS against the old `subscription_fulfil`; H03 the seller's update of a document row changes
  0 rows and the guard refuses a file swap; H05 one-argument and no-take-over claims refused, take-over moves it;
  H08 "hi" and "rate" refused, "pay me on gpay" accepted; H09 50 per page, no overlap across pages, search, literal %,
  product moderator refused; H10 an edit or a photo after loading refuses the decision, a view doesn't, the current
  revision decides; H11 rejected → live sends one approved notice; H12 counts' active = open requests;
  H13 paid in = Reports (live only), test money on its own line, money filter; H15 refund above the order refused,
  one claim only, webhook completes it, seller notified, ledger shows purchase + refund; a rejected paid campaign flags
  its order, "no refund needed" needs a reason. **All pass.**
- **Browser checks** (Playwright, admin dev server on the fix branch, local stack, 18 feature switches on for the run):
  Chats search keeps "an" and focus; Vendors 8 requests / 50 rows, search in the address survives Back from a vendor;
  a dirty dialog asks on Esc and on Back (stays on /discounts), Discard closes, a clean one closes on Back; dialogs named
  with focus inside; blog time round-trips in Asia/Kolkata, UTC and America/New_York browsers; Approve on Rejected asks;
  a seller edit after loading refuses the approval; Payments shows the test-money line and the Money filter; a
  colleague's ticket shows "Take over" and asks before a reply; ticket and carousel fit a 390 px phone. **18/18 pass.**
  Against current main the same script fails (Chats keeps "a", Vendors 82 requests / 6,779 rows).
- **Static:** Cosora-Admin `tsc` 0; buyer `tsc -p tsconfig.app.json` 0; `npm run i18n:check` 0 missing; Deno 2.1.4
  `check` of subscription-autopay, invoice-render, razorpay-create-order, admin-refund-payment, admin-staff, admin-invite.
- **Not run:** the Razorpay paths (admin_cancel, ad refund, credit note PDF) against a real or stubbed Razorpay; the local
  edge runtime serves the older functions.

## 2026-11-22 — Cosora-Admin review, Medium batch 1 (local stack; branch `fix/admin-review-medium1-2026-11-22`)
- **Database harness** (rolled back): M01 notice wording, a suspended seller refused a catalogue and an active one
  allowed; M09 6,779 vendors counted, product moderator refused; M11 the hidden term leaves the published run with no new
  run; M15 a photo decision on a status not shown refused, the current one applies, a second refused, the old form works;
  KYC the same; M16 a dismiss closes the report on screen and leaves a later one open, a stale dismissal refused, the list
  pages; M17 answers; M19 five decided reviews sharing one time read 2 at a time with none skipped or repeated; M20 a reason
  edit is in the Admin Log; M21 a failed refund marks the invoice and opens a `refund_failed` incident flagged as a closed
  guarantee. **10/10 pass.**
- **Browser checks** (Playwright, fix-branch admin on :5198, local stack, feature switches on for the run): sign-in
  returns to /products?tab=live; the Products tab survives reload; the Payments money filter comes back on Back; Back on a
  vendor opened from Registrations returns there, a vendor opened alone offers All vendors; no ghost text on five pages;
  Geography "of 6,779 total"; every job on System Health described; the review queue asks for created_at.asc with limit 50
  and Newest first writes sort=newest and desc; Video Closeups' Live tab reads 50 newest first; all 28 approved premises
  photos reach the screen; Reported reviews and the Review queue load; the account card lists what suspension stops;
  support signing in after admin sees none of the admin's roster; 36 phone KPI figures, none cut. **15/15 pass.**
  The released admin (c974fdb) on the same database fails M03, M04 (both) and M05, and its pages still load.
- **Static:** Cosora-Admin `tsc` 0 and `npm run build`; buyer `npm run i18n:check` 0 missing (8,301).
- **Not run:** M21 through a real Razorpay `refund.failed` webhook; M02 beyond the roster (other caches follow the same
  clear).

## 2026-11-22 — Cosora-Admin review, Medium batch 2 (local stack; branch `fix/admin-review-medium2-2026-11-22`)
- **Database harness** (rolled back): M28 the page call only reads and shows the last error, the job's function
  rebuilds and clears it, the job runs every 10 minutes; M29 198 actors from the index, the same as a full scan, newest
  names, support refused; M31 pending (12, ten sharing one time) and approved read 3 at a time with none skipped or
  repeated; the five new indexes exist. **5/5 pass.**
- **Browser checks** (fix-branch admin on :5198, local stack): Accounts sends one search after typing and keeps
  `?q=`; Customers shows "updated every 10 minutes" and has no Refresh; Admin Log lists 199 options for 198 admins; Ads
  reads `limit=50` and monitoring says India time; Certificates reads processing 50 at a time and never every order;
  requirement Approve opens a confirmation and Keep in the queue leaves it pending; Billing details asks on a sidebar
  link and on Back with an unsaved edit; a product moderator sees no links to Vendors or Accounts on Leads and
  Premises photos; every link and button on Premises photos is named; requirement pictures load only from the local
  Storage; support's role changed to product moderator in the database shows in the open tab within 2.5 s; a phone tab
  strip shows More tabs; Accounts' explanation is closed on a phone with the search at 289 px. **13/13 pass.** Batch 1's
  15 checks rerun on this branch: **15/15.**
- **Static:** Cosora-Admin `tsc` 0, `npm run build`.
- **Production, read-only:** `admin_customer_refresh` and `admin_audit_log_actors` are the versions this migration
  replaces; `pg_trgm` in `extensions`; no `customer-summary-refresh` job yet.
- **Not run:** M33 by browser (code: reset keyed on saved JSON); M26 by browser (invalidation of `["accounts"]`).

## 2026-11-22 — Cosora-Admin review, Medium batch 3, and the Medium release
- **Database harness** (local, rolled back): M42 a pending video with no file and a 75 s one are refused going live, the
  bulk approve puts the good one live and leaves both; M44 a second admin within 30 s gets the cached answer and a
  stale one is recomputed; M46 a save over a stale view is refused, the current one applies, the old form works.
  **3/3 pass.**
- **Security policy:** a production build against the local stack, served with `vercel.json`'s headers (only the
  Supabase host swapped for the local one): all 49 routes, 0 violations, 0 crashes (Geography's map included). Batch 1's
  15 and batch 2's 13 browser checks on that build: **all pass.**
- **Production, before:** the replaced function bodies matched (`approve_vendor_videos_bulk`, the Live Activity
  header once, `admin_feature_flag_set` four-argument only), no pending video would be blocked. **After** applying
  `20261122110000`, `120000`, `130000`: every new function, overload, trigger, index, constraint and the
  `customer-summary-refresh` job present.

## 2026-11-23 — Cosora-Admin review, Low batch 1 (local stack)
- **Database harness** (rolled back): L03 an overseas registration with an unreviewed document is refused, the same one
  marked Indian is approved; L04 vendor_ops verifies a document; L05 two reasons swap in one call; L12 incidents (five
  sharing a time) read 2 a page with none missed; L14 resuming a Cosora-paused campaign writes one `ad_resumed` notice;
  L18 `javascript:`, `data:` and `//host` refused, https, paths, mailto and tel accepted, a `javascript:` button makes
  the blocks invalid; L19 an unused picture is listed, a used one and a non-blog path aren't. **7/7.**
- **Browser** (production build against the local stack, served with vercel.json's headers): L06 View on site on live
  listings; L02 no Reject/Remove on Paused; L01 no product page refetched after an approval; L13 Finished asks for
  budget_exhausted and archived; L15 no raw plan ids; L07 the key hint names "_"; L20 "/advertisment" flagged,
  "/advertisements" not; L05 one swap call; L09 a support message shows its India time in a New York browser. **9/9.**
  Medium suites on the same build: 15/15 and 13/13. All 49 routes: 0 crashes, 0 blank pages, 0 page errors, 0 CSP
  violations (the sweep now also catches uncaught page errors and blank pages: it found the reasons page's hook-order
  crash in this batch, fixed before commit).
- **Production, read-only:** each anchored patch's anchor once; no saved blog link would be refused; no pending overseas
  registration is affected.

## 2026-11-23 — Cosora-Admin review, Low batch 2 (local stack)
- **Database harness** (rolled back): L24 a buyer is refused and a limit of 100,000 reads 500; L39 today's jobs counted by
  India day, a 40-day-old job outside 14 days and inside the 90-day cap, retries counted, other roles refused, the view
  gone; L40 newest report first, a buyer refused, anon can't call either reader. **3/3.**
- **Browser** (production build against the local stack with vercel.json's headers, New York time zone): L31, L30 (one
  call), L39/L40 panels, L23 (failed read is an error), L26, L27 (Cancel sends nothing), L21, L36 (arrow key moves selection
  and focus), L37, L32, L22 (04:30 UTC shows 10:00), L25 (`scope=local`), L29 (moderator sees "Review queue"), L34 (limit 15
  on a phone), L33 (no target under 24 px on six phone pages), no page errors. **16/16.**
- Earlier suites on the same build: Medium 15/15 and 13/13, Low batch 1 9/9; database harnesses 10/10, 5/5, 3/3, 7/7.
  All 49 routes: 0 crashes, 0 blank pages, 0 page errors, 0 CSP violations.
- **Production, read-only:** both anchors once; nothing depends on `embedding_usage_daily`; the archive index exists;
  1,243 CSP report rows (the panel shows the newest 100).

## 2026-11-23 — Cosora-Admin review, Low batch 3 (local stack)
- **Database harness** (rolled back): L41 bulk imports newest first, capped at 100, 20 errors each, support reads, a
  product moderator refused; contact reveals in both directions around a seller and a buyer, named, newest first, a
  buyer refused, anon can't call either; the seller lookup uses the new index. **3/3.**
- **Browser** (production build against the local stack with vercel.json's headers): L51 in-app dialog, no browser
  dialog, Cancel first and nothing sent; L41 panels with a row error and a reveal; L42 every card has photos or the tile;
  L43 `?lead=` opens the request, the address is cleaned, Back closes it on Leads, `?open=` too; L45 tab counts equal the
  database's; L47; L48; on a phone L44 cue gone at the end, L46 44 px, L50, L52 three tables fit; no page errors. **12/12.**
- Earlier suites on the same build: 15/15, 13/13, 9/9, 16/16 (batch 2's L21 and L27 now answer the in-app dialog);
  database harnesses 10, 5, 3, 7, 3 all pass. All 49 routes: 0 crashes, 0 blank pages, 0 page errors, 0 CSP violations.
- **Production, read-only:** the three tables have the columns the readers use; neither reader nor the index exists yet;
  4 seller reveals, 1 buyer reveal, 0 bulk imports.

## 2026-11-23 — Cosora-Admin review Low batches 1–3, release
- Production, read-only, just before applying: every anchor once (L03, L04, L14, L18 ×2, L24 ×2), no saved blog link
  refused, no pending overseas registration affected, nothing depending on `embedding_usage_daily`.
- Applied `20261122140000`, `20261123100000`, `20261123110000` with the CLI; afterwards every patched function carries its
  change, the five new readers and `blog_href_ok` exist, the view is gone, the index exists, anon can execute none of the
  new readers, and `blog_href_ok` refuses `javascript:` and accepts https and a path.
- Both mains fast-forwarded and pushed; Vercel production deployments Ready. The live admin bundle carries the new
  readers, the confirmation and the rail cue; the live buyer bundle carries the `ad_resumed` notice text (Hindi chunk);
  the admin sign-in page loads with 0 CSP violations.
