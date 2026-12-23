# Security Flags & Gaps

Log of every security flag, vulnerability, gap, or risk discovered anywhere in this
codebase — infra, dependencies, auth, data handling, or business logic. Maintained
automatically the moment something is found, during any session or while working any
prompt, without being asked.

IMPORTANT: never paste actual secret values, API keys, tokens, passwords, or working
exploit payloads into this file. Describe the finding, its location, and its risk —
not the sensitive value itself. This file may end up in version control history.

## Open Flags (unresolved, needs attention)
| Date found | Title | Severity | Location | Status |
|---|---|---|---|---|
| 2026-12-23 | **A seller could delete another seller's Bunny video** (audit D5) and **an author could move a reported review out of staff's reach** (D6) | Medium once Bunny is in use (0 Bunny videos on production, so nothing reachable) / Low | `product_videos.bunny_video_id` with `bunny-delete-video`; the primary keys of the review and listing tables | Fixed by `20261223170000_video_and_row_ids`: the id must be one issued to that seller, and a browser can't change a row's id |
| 2026-12-23 | **D1 embedding cap is partial** (automated commit-review follow-up, confirmed): the shipped caps cover `products`/`rfqs` `description` + generated `search_text` only. Gaps: (a) the `product_videos` embedding path (`build_video_search_text` from uncapped user-writable `brand_line`/`category`) feeds the SAME shared queue and is uncapped — but it only enqueues at `status='live'`, so it's moderation-gated (weaker than the products/rfqs path, which enqueues on any status); (b) the caps count characters, not tokens — a dense multi-byte (CJK/emoji) value under 8,000 chars can still exceed OpenAI's 8,192-token limit. | Low (video path is moderation-gated; the realistic digit-dense products/rfqs vector IS closed) | `enqueue_video_embedding`, `product_videos.brand_line`/`category`; `generate-embedding` MAX_CHARS | **RESOLVED + LIVE 2026-12-23**: `generate-embedding` deployed with a worker-side fix at the shared sink — each job's text is truncated to an 8,000-BYTE bound (bytes ≥ tokens, so it's a true token guarantee for ANY script incl. CJK/Hindi, with no over-rejection), and on a non-429/5xx 400 the batch is retried item-by-item so one bad row can never fail its 19 mates. One change neutralises every producer (products, rfqs, videos), closing both gaps (a) and (b). Proven by harness: 30k-digit, 30k-CJK and poison rows no longer starve the batch (all 60 siblings embed). The DB char-caps (20261223130000) remain as defence-in-depth. |
| 2026-12-23 | **Off-site listing media residual** (D2 follow-up): a seller with their OWN Bunny Stream account could still set `product_videos.video_url`/`thumbnail_url` to a `/<guid>/play_<n>p.mp4` or `/thumbnail.jpg` path on their own `*.b-cdn.net` zone (the shape the allowlist trigger permits for Bunny). Images and catalogues are fully locked to own-Supabase. | Low (video only; requires a Bunny account mimicking the exact path; content must be a real MP4 there; bait-and-switch/tracking still possible but high-effort) | `public.cosora_media_url_ok()` Bunny branch, `listing_media_urls_check` on `product_videos` | **RESOLVED + LIVE 2026-12-23** (`20261223150000_bunny_media_host_allowlist`): `cosora_media_url_ok()` now checks the Bunny host against `admin.allowed_media_hosts` (fail-closed). `20261223170000` adds Cosora's own host; a new Bunny library needs its host added too. |
| 2026-12-08 | **A seller can register, list and quote without any identity document** (Mitra, 2026-12-08: the documents step is skippable, "Everything allowed") | Medium (trust: buyers can receive quotes from an unverified business; accounts are cheap while the dummy sign-in is on) | `submit_vendor_registration()` (`documents.skipped`), migration `20261208171205` | Accepted by Mitra 2026-12-08 (told before choosing). In place: listings still go through moderation; paid ad campaigns need an approved PAN / owner's ID (`ad_campaign_kyc_ok`); an overseas registration isn't approved without its documents (`documents_missing`); Seller Home and /kyc ask for them. Not in place: no buyer-facing "documents not verified" marker and no deadline after which an undocumented seller is paused |
| 2026-12-04 | **Unused registration uploads (PAN, Aadhaar, business documents) are never deleted**: the daily `registration-uploads-sweep` job has failed every run since 2026-12-01 (a column named `found` is ambiguous in its check, and the error cancels the request to the sweep function), and its alarm never fired | Medium (the 30-day deletion of identity documents isn't happening; nothing was due on 2026-12-05) | `cron.job` `registration-uploads-sweep`; `20261129100000_registration_uploads_sweep.sql` | Fixed, LIVE on the database 2026-12-05: `20261205100000_registration_uploads_sweep_runs.sql` (CLI, not in the ledger; the job only posts; `registration-uploads-sweep-alarm` checks the run 30 minutes later). Close this row once the first runs are checked. ToDo.md AR2-H1 |
| 2026-12-01 | Nothing limits how fast one account can send chat messages | Low (spam, notification and storage abuse; accounts are free while the dummy sign-in is on) | `public.messages` insert (`guard_message_insert` and the other triggers); checked on production | Open. A message body is capped at 4,000 characters and blocks work; no per-sender or per-conversation rate limit was found. Fix: a per-sender limit counted under a lock in the guard trigger |
| 2026-12-01 | A buyer sets their own country, which marks their requirements as overseas | Low (self-declared by design) | `buyer_profiles.country_code` (browser may update it), stamped by `rfqs_overseas_stamp()` | Open, for Mitra to accept or change. A buyer who picks another country makes their requirements visible to Gold and VIP sellers only. It narrows who sees their own requirement and exposes no one else's data; nothing verifies the country |
| 2026-12-01 | Support data is never purged: the `support-sweep` job is not scheduled | Medium (the Privacy Policy's retention promise isn't enforced) | `scripts/support-sweep-schedule.sql`; no matching job in `cron.job` on production | Open, waiting for Mitra's approval of the job (D-21). So resolved chats aren't closed, a deleted account's support requests aren't erased and fraud reports aren't deleted after one year. 1 support ticket on production (oldest 2026-10-15), so nothing is overdue yet |
| 2026-12-01 | The published Grievance Officer address is a personal Gmail account | Low (complaints carrying personal data go to a mailbox the company may not control) | `src/lib/grievance.ts`; shown on `/grievance` and in the Terms | Open. Use a Cosora mailbox (ToDo.md, the Grievance Officer entry) |
| 2026-12-01 | `supabase/.temp/` is not in `.gitignore` in a public repo | Low (information only today) | Buyer and Cosora-Admin repos; `supabase/.temp/cli-latest` and `linked-project.json` are tracked, `pooler-url` and others are untracked | Open. The untracked `pooler-url` holds the database pooler's host and user, no password (checked 2026-12-01); a `git add -A` would publish it. Fix: ignore `supabase/.temp/` and untrack the two files |
| 2026-12-03 | **Buyers can review the 28 sample sellers and their listings** (Mitra: "any buyer should be able to review any venodr and any product"; live 2026-12-03; `20261203090000`) | Medium until the samples are removed (real ratings appear publicly on invented businesses, and accounts are cheap while the dummy sign-in is on, so ratings can be stuffed) | `reviews`, `product_reviews`, `admin.sample_vendors` | Accepted until the samples go before launch; their reviews are deleted with them. In place: one review per account per seller or listing, reporting and staff removal (Cosora-Admin › Reported reviews) |
| 2026-12-02 | **Buyers can chat with and send requests to the 28 sample sellers** (Mitra, 2026-12-02, "Open Chat and Call"; live 2026-12-03 IST; `20261202130000`) | Low while Cosora isn't open to customers (a message or request is never answered, and a real visitor wouldn't know why) | `admin.sample_vendors`; `scripts/samples/remove-sample-listings.sql` | Accepted until the samples are removed before launch. The removal script deletes those chats and requests. Replaces the "nobody can reach them" guard in the 2026-11-24 row below; reviews stay refused |
| 2026-11-24 | **280 unlabelled sample listings from 28 invented sellers are live on cosora.in** (Mitra, 2026-11-24: "remove the sample listing from all the 280 posts ... the app is not open for customers ... will show how it will actually look"). The "(Sample)" store names, "Sample ·" listing names, description notices, page notices and card tags are off (`SAMPLES_LABELLED` in `src/lib/samples.ts`, `LABELLED` in `scripts/samples/details.py`), so to anyone visiting they read as real businesses and products. Still in place: nobody can review them (`admin.refuse_sample_contact`; since 2026-12-03 chats and requests are accepted and never answered, see the row above), they have no phone, GSTIN, PAN or badge and their accounts are banned, and every photo is openly licensed and credited. Risks while they stay: a visitor, search engine or reviewer (Meta was checking the company's identity on 2026-11-24) takes them for real sellers; the database's refusal text, reached only by an unusual route (a direct requirement), still says "sample seller" | High until removed (misrepresentation to the public; must not survive launch) | `admin.sample_vendors` (28 sellers, 280 products); `scripts/samples/` | **Open: remove every sample before Cosora opens to customers** (ToDo.md, High priority): run `scripts/samples/remove-sample-listings.sql` with the CLI, then delete `product-images/<seller>/samples/` for the 28 sellers it lists. To label them again instead, set both switches to true, rebuild and apply `update-sample-details.sql` |
| 2026-11-23 | **Several accounts on several addresses can still switch image search off for an hour** (audit run-2 F-03, residual) | Low (availability; spend stays capped) | `image_search_rate_check()`, `image-search` | Open until real SMS sign-in: accounts are free while the dummy sign-in is on |
| 2026-11-13 | **The dummy sign-in code can't carry real load**: `otp-dev-verify` signs anyone in with any 6 digits and makes its Auth calls (create, generate link, verify) from the function's own address with no rate limit of its own, so a burst of sign-ins (or a script) meets Auth's per-address limits for everyone at once, and every account it creates is unverified (buyer sign-up audit item 12) | High (availability and abuse while it is on; see the 2026-09-27 row) | `supabase/functions/otp-dev-verify` | **Open, accepted** until real SMS: no load test or real-user launch over the dummy (D-14). Real SMS through Supabase's Send-SMS hook moves verification to each user's own address |
| 2026-11-17 | A seller with 2 spare accounts could confirm that one buyer searched a guessed term (residual of SH-077) | Low | `vendor_engagement_events()` | Open until real SMS sign-in makes accounts costly |
| 2026-10-18 | **Trending searches publish what people typed**: a few cheap signed-in accounts can put words that pass the filters on /search | Low (residual) | `admin.search_trend_terms()`; `/search` | Open until real SMS sign-in. In place: signed-in accounts only (3 different), filters, staff take-down (`admin_search_trend_hide`) |
| 2026-10-11 | **Plan checkout and autopay are open to every seller while Razorpay runs on test keys**: anyone can take any plan, VIP included, with Razorpay's published test card numbers and pay nothing; with no GST billing details a purchase gets a receipt, not a tax invoice | High (revenue; the plan's seal, featured places and lead access come with it) | `feature_flags` `subscription_checkout`, `subscription_autopay` (enabled 2026-10-11); Razorpay secrets are test keys; `admin.billing_entity` empty | **Open, accepted by Mitra 2026-10-11** (told before choosing "All 11 for everyone"). Ad checkout runs on the same test keys (its keyless demo path is inert while the secret is set), so ads can be "paid" with test cards too; they still need review. Closes when the live Razorpay keys and the GST details are in. Until then plans bought in test mode carry `payment_mode = 'test'`, so they can be found and reviewed (Cosora-Admin › Subscriptions) |
| 2026-10-02 | Seller registration collects the owner's masked Aadhaar (live 2026-10-02) | Medium (compliance, for counsel) | `src/pages/Onboarding.tsx`, `src/pages/Kyc.tsx`, `vendor_documents` (`aadhaar`), bucket `business-docs` | Open: live without counsel's confirmation, at the user's instruction (ToDo.md). Also (2026-12-01): the consent line promises the copy "is deleted if I delete my account" (`src/pages/Kyc.tsx`, and its Hindi and Gujarati text), but a seller can't delete their account in the app, so only support can remove it |
| 2026-10-17 | Many accounts can each add one enquiry a day to a listing and lift its ranking (residual of the demand-counter fix) | Low | `increment_product_enquiry` | Open until real SMS sign-in: accounts are cheap while the test code is on (D-14) |
| 2026-09-28 | Microsoft Clarity's script is running and can read every buyer-site page | Medium (third-party script, live) | `src/lib/analytics/clarity.ts` (loads `https://www.clarity.ms/tag/<id>`) | Open. **Live**: found running 2026-11-29, still in the live bundle 2026-12-01 (this row used to say dormant). Accepted with Mitra's decision to install Clarity. Masking controls what Clarity uploads, not what its script can read: like any third-party script it runs with the page's privileges. In place: it identifies no one, and the sign-in, chat, onboarding, KYC, profile, requirement, quote, lead and billing screens and every overlay are masked. The script Content-Security-Policy is still report-only and doesn't list Clarity's hosts, so nothing limits which scripts load. To do: confirm masking mode Strict; add `www.clarity.ms` and `*.clarity.ms` and enforce the policy (ToDo.md) |
| 2026-09-28 | Session replay is running without asking the visitor | Medium (legal; live) | `src/lib/analytics/clarity.ts`; the notice on `/terms` (`#analytics`) and the Privacy Policy | Open, a decision for Mitra and counsel, now about a live recording (was logged as dormant until 2026-12-01). The Privacy Policy carries the Clarity section worded "may use" (live 2026-11-29). Nothing asks for consent, and Clarity sets its cookies on the first page. Clarity offers a consent API and a project setting that holds cookies until consent. The wording has had no legal review (ToDo.md) |
| 2026-09-27 | **Dummy OTP is live: any 6 digits sign in as any phone number's account** | High (accepted for now, on Mitra's instruction; Critical once real users hold phone accounts) | `supabase/functions/otp-dev-verify/index.ts` (deployed 2026-09-27, version 1), called by `src/lib/auth/otp.ts` when Supabase refuses to send an SMS | Open, on purpose. Mitra asked for it on 2026-09-27 while SMS delivery isn't live. Anyone who types a number is signed in as that number's account, and accounts can be created without limit. It signs in only to accounts it created itself (never a Google or email account, never an admin, and it fails closed). Kill switch: the secret `OTP_DEV_BYPASS=off`. Switch it off or delete it before real users sign up by phone, then review the accounts with `app_metadata.created_by = otp-dev-verify`. Log entry below. The same switch-off closes the 2026-10-16 log entry (fraud reports and feedback can be filed in anyone's name) |
| 2026-09-24 | WhatsApp account-deletion codes will arrive as Meta's fixed text, "<code> is your verification code.", which doesn't say the code deletes the account | Low (social engineering; dormant until WhatsApp is configured) | `supabase/functions/account-deletion/index.ts` (`sendWhatsApp`) and the Meta template it names (`WHATSAPP_TEMPLATE`) | Open, setup guidance. Someone holding a stolen session could request a deletion, then ask the owner for "the verification code"; the email version says what the code is for, and Meta's authentication templates can't. Create the template with Meta's security recommendation ("For your security, do not share this code.") and a 10-minute expiry. Already in place: the code only confirms a deletion and signs no one in, deletion waits 14 days with Cancel on `/profile`, and scheduling posts an in-app notification. My Profile Phase 18; `myprofileflags.md` MPF-24 |
| 2026-09-22 | Mobile + OTP is the primary login but has no delivery yet. When the in-house OTP API is wired, OTP brute-force and SMS-pumping (toll-fraud) protection must exist before it goes live | Medium | `src/lib/auth/otp.ts` (the single OTP seam); Supabase Auth phone settings / the future `otp-verify` edge function | Open, suspected gap, not exploitable today. Nothing is sent now: `phone_provider_disabled`. Once live, an unauthenticated caller can make the platform send SMS to any number, and a 6-digit code is guessable without attempt limits. The seam only surfaces the server's rate-limit error; it does not enforce one. Before go-live: per-number and per-IP send limits, a verify-attempt cap with lockout, code expiry, and ideally a CAPTCHA on send |
| 2026-09-22 | Integration option (B), the custom API verifying codes itself with an edge function minting the session, would make that edge function an authentication authority | High (design-time) | Future `otp-verify` edge function (not written); `TODO(otp-integration)` in `src/lib/auth/otp.ts` | Open, design constraint, nothing built. If (B) is chosen, the function must verify the code with the API **server-to-server**, and never trust a client-sent "verified" flag or API response. It must keep the API secret server-side, bind the code to the exact E.164 number, make codes single-use, rate-limit, and create or find the user without letting client metadata set `is_admin` (`handle_new_user()` whitelists `active_role` only; keep it that way). Option (A), Supabase's Send SMS hook, keeps generation and verification inside Supabase and avoids this class entirely |
| 2026-09-13 | A seller with no postable address can still buy a printed Verified Certificate | Medium | `vendor_profiles.address_line`, `postal_code`; the purchase path does not require them | Open: 2 of 8 registered sellers lack an address or pincode (checked 2026-12-01). `certificate_dispatch()` refuses such an order, so the seller pays for a parcel that can't be sent |

Fixed and closed flags are removed from this file (pruned 2026-11-28, after checking each against `changelog.md`, the code and production). The Log below and git history keep the record.

## Log

### 2026-12-18 — Ads chosen by a buyer's interests and activity, on by default — Severity: Medium (privacy), accepted, released 2026-12-18
- Mitra, 2026-12-18: "turn the switch on and add this with the right wording to the privacy policy", after being told
  that a lawyer should confirm it first. So `ad_personalised` ships on and the Privacy Policy says so (§2, §4, §10, §13,
  §15). It reads what a buyer already gave or did on Cosora (interests, listings viewed and saved, requirements), nothing
  from outside, and a buyer can turn it off (Profile › Interest Preference).
- Not reviewed by counsel. India's DPDP Act 2023 generally wants consent given by a clear action, and an off switch is not
  that; counsel should confirm, or the default goes to off. The policy also promises to tell people in the app about a
  significant change: nothing tells existing buyers yet.
- Who saw an ad is no longer kept at all: views are stored as counts in 64 groups. Checked 2026-12-18: no function or
  grant gives a seller a viewer's identity (`engagement_events.viewer_id` and `session_id` aren't readable by browsers).
- Anyone can report a false view of any running ad, as before. It inflates that seller's total, but can't cost a rival its
  turn: each group of viewers counts for at most 4 times the middle one.
- The push's security review (2026-12-18) found that a signed-out viewer's group fell back to `x-forwarded-for` and then
  the session id the caller sends, so a caller without Cloudflare's address could spread false views over every group.
  Not reachable through Supabase today (`cf-connecting-ip` arrives on every request; forged forwarded-for never reached a
  function, 2026-09-11), fixed anyway: `20261218160000_ad_viewer_bucket_edge_only.sql` groups by `cf-connecting-ip` only,
  and puts callers without it in one shared group (harness `scripts/ads/serving.sql`, red first). Accounts are still cheap
  while the dummy sign-in code is on, so a script with many accounts gets many groups: the cap per group bounds it.

### 2026-12-09 — Seller registration pre-ticks the WhatsApp updates and promotional offers boxes — Severity: Medium, accepted
- Mitra asked for every tick box on Business Details to start ticked. Told that India's DPDP Act 2023 (s. 6: consent by a
  clear affirmative action) and WhatsApp Business's opt-in policy don't count a pre-ticked box, and that claude.md said
  these are never ticked for you, Mitra chose: "pre tick the promotions tick boxes". So "Send me Cosora updates on
  WhatsApp" and the offers by WhatsApp and email start ticked at seller registration; the seller can untick each, and what
  is submitted is recorded as before (`contact_consent`, `marketing_consent` with source signup). Checkout and Settings
  still start unticked. Nothing sends marketing today. Before marketing goes out, counsel should confirm these records
  count as consent, or the boxes go back to unticked.

### 2026-12-08 — Seller registration's documents step is skippable — Severity: Medium, accepted
- Mitra asked for a skip on the documents step and chose, when asked, to let a seller who skips keep every right a
  registered seller has (listings, videos, catalogues, quotes), India and overseas. So a business with no PAN, business
  registration or Aadhaar on file can now quote buyers. Paid ads stay gated on an approved identity document, overseas
  approval now requires the documents (it would otherwise have passed with none), and a skipped submit can't smuggle
  unchecked documents in (refused, tested on a scratch Postgres with the real function). Suggested follow-ups, not built:
  a buyer-facing "documents not verified yet" marker, and a deadline after which an undocumented seller's listings pause.

### 2026-12-05 — Vendor subscriptions review: unlimited signed-out featured impressions — Severity: Medium, fixed and LIVE
- Found in the 2026-12-05 subscriptions review: `log_featured_impressions()` deduplicated a signed-out caller only by the
  session id it sent, so a new id per call added rows without limit (2,000 calls, 4,000 rows in about 3 s on the local
  stack), inflating a seller's "seen in Featured places"; nothing deleted old rows.
- Fixed: `20261205160000_subs_review_medium.sql` (LIVE 2026-12-05): signed out, 120 calls per 10 minutes per address
  (Cloudflare's `cf-connecting-ip`, IPv6 by /64; 2,000 shared without it), through `admin.engagement_rate_ok`; the daily
  `engagement-retention` job deletes impressions older than 91 days. Harness `scripts/subscriptions/subs_review_medium.sql`.

### 2026-12-05 — Vendor subscriptions review: a late payment kept an old credit — Severity: High, fixed and LIVE
- Found in the 2026-12-05 subscriptions review: an unpaid upgrade order had no expiry, and `subscription_fulfil()` valued
  the upgrade credit as of the order's creation, so an order paid 300 days later gave a full Gold year for ₹9,490 (the
  credit by then was ₹2,628). Reproduced on the local stack (rolled back; functions equal to production).
- Fixed: `20261205150000_subs_review_high.sql` (LIVE 2026-12-05): an order keeps its price 24 hours; later, a run-down
  credit is refused (`price_changed`) with a billing incident for the refund. Harness `scripts/subscriptions/subs_review_high.sql`.

### 2026-12-02 — The 2026-11-29 fixes re-checked on Mumbai; the thumbnail queue calls its own project — Severity: Low
- After the move to Mumbai (2026-11-30) every fix of 2026-11-29 was checked on production read-only and found in place, with the three edge functions' deployed code downloaded and read. One more function family named a project's edge-function address in its text (`admin.queue_product_thumbs`, `queue_product_thumb_url`, `queue_product_photo_removal`; the local stack's copy still named Sydney). Fixed and LIVE: `20261202100000_thumbs_call_own_project.sql`; no function names one now.

### 2026-12-01 — Open flags re-checked against production — Severity: Medium / Low
- Read-only: SELECTs and secret names on production (Mumbai), the code, and the live front page and its bundle. Nothing was changed.
- Removed as fixed: the rejected `BUNNY_API_KEY` (new Stream library, 2026-11-29: `bunny-config-check` passed and `bunny-reconcile` listed it).
- Corrected: both Microsoft Clarity rows said "dormant"; Clarity is running on cosora.in.
- Added: no chat message rate limit; self-declared buyer country; the unscheduled support sweep; the Grievance Officer's personal mailbox; `supabase/.temp/` not ignored.
- Verified fixed, from the buyer audit's leftover list: `ad_category_benchmarks` returns null to a signed-out caller (anon still holds EXECUTE; the guard is what stops it); `hero_slides` honours `starts_at`; review photo URLs are guarded on `product_reviews`, the only review table with photos; `image-search` and `embed-query` log the provider's error text and don't return it.


### 2026-11-29 — The Low rows fixed and LIVE — Severity: Low / Info
- Mitra, 2026-11-29: "fix the task with lo proirity"; decisions the same day: managers assign only team roles; a seller's plan is public and shown on the store page; the Clarity clause in the Privacy Policy; the Admin Log masks a seller's private fields; staff reads narrowed ("Narrow them now"). Plan: `documentation/low-flags-plan-2026-11-29.md`.
- Migration `20261129140000_low_flags.sql` (applied with the CLI, not in the ledger; self-check passed; `scripts/rls-policy-check.sql` 171 policies, 0 findings); `subscription-verify-payment`, `image-search` and `embed-query` deployed; buyer app on main. Rehearsed first with `scripts/low-flags/harness.sql` (13 cases, local stack).
- Closed: run-1 F09 (Admin Log), F10 (manager re-grants), F11 (`ad_category_benchmarks`), F13 (likes moved), F15 (`created_at` on messages, profiles, buyer_profiles, vendor_documents), F17 (requirement photo swap); run-2 F-04's read half and F-07 (plan public by decision); `hero_slides` `starts_at`; outside picture URLs on requirements and review photos; provider error text from image-search / embed-query; the verify-payment "already" answer to a non-owner; client-supplied review names; local-stack snapshot triggers calling production; `business-docs` limits; chat message length; a visitor's grant on a buyer's PAN, GSTIN, street and pincode.
- embed-query's per-IP key probed on production (temporary nonce-gated echo, removed by the next deploy): with no header, forged IPv4, pair, token, IPv6 and X-Real-IP, the header was always `<real>,<real>, <proxy>`; no forged value reached the function. Same as image-search on 2026-09-11.

### 2026-11-25 — Security audit run-2: F-02 to F-06 fixed and live — Severity: Medium / Low
- Migration `20261125100000_audit_run2_fixes.sql` (applied with the CLI, not in the ledger), `bunny-upload-url` deployed. F-02 Bunny slots (registered seller, 10 a day, 3 open), F-03 image search guest half-budget, F-04 staff review/category writes by role + Admin Log, F-05 no WhatsApp deletion code to a number only the dummy sign-in confirmed (an account with no confirmed email is told to contact support), F-06 invoice GSTIN from the profile only. Rehearsed on the local stack first; production checked after. Still open: staff reads (F-04), the plan's public fields (F-07), F-03's residual with free accounts.

### 2026-11-24 — F-01 fixed & LIVE (KYC / agreement file swap) — Severity: Medium, resolved
- Migration `supabase/migrations/20261124130000_business_docs_no_swap.sql`. Closes the delete+re-insert half of the
  `business-docs` swap (the overwrite-via-upsert half was AR-H03, already live): adds a `business-docs` case to
  `public.storage_object_in_use()` — "in use" for a same-owner object that is a **verified** `vendor_documents.file_url`
  or **any** `vendor_contracts.signature_url` — and appends `not storage_object_in_use(bucket_id, name)` to both
  `business_docs_owner_insert` and `business_docs_owner_delete`. Same predicate the other four buckets already use for
  their insert/update; business-docs needs it on insert **and** delete because it has no UPDATE policy and its files are
  evidence (verified IDs, append-only contracts).
- **Verified in the audit sandbox** (`audit_sandbox_db`, production policy set, rolled back), as the owning seller:
  pre-fix the delete RLS gate evaluates **true** (the hole); post-fix it evaluates **false** (blocked) and a real
  re-insert at the verified path is refused with 42501. Legitimate flows unaffected: a fresh-path upload inserts, and
  after the DB row is deleted first (the `replaceVendorDocuments()` order) the stale object deletes cleanly.
- **Applied to production 2026-11-24** (Mitra's go, auto mode off). The MCP `apply_migration` declined (its usual
  refusal on `drop policy`/`raise`), so applied via `execute_sql`: `create or replace function` then two gap-free
  `ALTER POLICY` statements (no drop/create window on a live table). Not recorded in the migration ledger, matching
  house practice; the migration file stays in the repo as the canonical form (uncommitted).
- **Verified on production:** both business-docs write policies carry the guard, read policy untouched;
  `storage_object_in_use('business-docs', …)` = TRUE for the one real verified KYC object and for a real signed
  agreement, FALSE for an unverified doc and for a fresh path. `scripts/rls-policy-check.sql` = 170 policies, 0 bare
  calls, 0 multi-policy overlaps. DB-only change; no app deploy.

### 2026-11-23 — Live API / edge probes against production (non-destructive) — Severity: no new finding
- Unauthenticated, anon-key-only, and bad-signature requests only; each rejected before any side effect (no rows, no
  Razorpay/OpenAI/Bunny spend).
- **Edge functions:** no `Authorization` header → gateway 401 on every `verify_jwt=true` function; public anon key with no
  user token → the function's own `verifiedUser()` returns 401 `unauthenticated` (so the public anon key passes the
  gateway but can't act as a user); webhooks with missing/bad `x-razorpay-signature` → 400 "invalid signature". Deployed
  `verify_jwt` is false only for the two webhooks; true for the other 28 (admin-invite/admin-staff/admin-refund-payment
  included — resolves the earlier "deploy setting unknown"). `account-deletion {status}` shows WhatsApp+email both
  unconfigured (F-05 latent); `otp-dev-verify {status}` = enabled (the accepted dummy-OTP risk).
- **PostgREST as anon:** `profiles.phone` / `vendor_profiles.phone` → 401 (columns not granted); `vendor_documents`,
  `subscription_invoices`, `messages`, `quotes` → `200 []` (RLS empty); `rpc/admin_list_admins` → 401; public reads
  (live products, vendor public columns) OK. `buyer_profiles.pan` is granted to anon but returns `[]` (dead surface —
  tighten the grant). **Vercel:** `/sitemap.xml` 200; `/blogs/api/revalidate` without the secret → 401.
- **Input tampering:** payments re-price from the DB and recheck ownership server-side; orders are inserted only by the
  service role; forging amount/planId/vendorId in the body changes nothing. No access or tamper at the HTTP boundary;
  the only data-plane break stays F-01 (authenticated owner, Storage layer).

### 2026-11-23 — Active penetration test (sandbox, rolled back) — Severity: no new finding
- Tried to break in, as buyer / seller / anon, with **forged JWT claims** (any `sub`, any `role`) — a stronger attacker
  than reality, since a real client can't mint a signed token. Each attempt ran as the attacker role and was rolled back.
- **Held:** admin escalation (`admin_grant`/`admin_set_role`/`set_account_status`/`admin_product_remove`/
  `admin_subscription_grant` all role-refused; `authenticated` can't even reference the `admin` schema); cross-tenant
  reads (other users' phone/PAN/KYC/invoices/messages → column denied or RLS 0 rows); seller self-escalation (free VIP via
  `plan_id`, self `is_verified`/`ad_verified_until`, own paid subscription/invoice, reprice a plan, another seller's plan,
  own active ad → all blocked); payment internals (`subscription_fulfil`/`_activate`/`discount_reserve`/
  `ad_order_refund_claim` → service-role only, permission denied); moderation bypass (INSERT `status='live'` persists as
  `under_review`); quote money tampering (vendor self-accept blocked, buyer rewriting the vendor's price blocked, buyer
  accept works); IDOR on support tickets and reviews; broadcasting to another user's Realtime hub topic. SQL injection:
  the only 3 dynamic-SQL sites use a whitelisted `%I` and bound `$1..$4` params — none injectable.
- **Only reproduced break:** F-01 (KYC file swap by Storage delete + re-upload; the row stays verified) — already logged
  above. Analytics events stay client-asserted for any seller/product (`log_engagement_event`), bounded only by the
  documented caps — a known design tradeoff, not a new hole.
- Full attempt list and outputs: `~/security-audit-skill/cosora-platform/run-2/INLINE-AUDIT.md` → "Active penetration test".

### 2026-11-23 — Security audit run-2 (inline, every endpoint) — Severity: Medium / Low
- **Scope:** every endpoint of cosora.in, the blog and Cosora-Admin, listed one by one in
  `~/security-audit-skill/cosora-platform/run-2/ENDPOINTS.md` (112 app routes, 2 Vercel functions, 8 blog routes, 52 admin
  routes, 30 edge functions, 387 API-callable database functions, 71 API tables, 14 buckets, Realtime, 9 jobs). Proofs and
  method in `INLINE-AUDIT.md` there. Production read only (metadata); nothing changed.
- **Found:** the five Open rows dated 2026-11-23 (KYC swap by delete + re-upload, Bunny upload slots, staff-wide review
  deletes and category writes, image-search cap, public plan and invoice GSTIN). Also: the deletion code can be sent to any
  number while the dummy sign-in is on, once WhatsApp is configured (part of the 2026-09-27 accepted risk); the main
  site's script CSP is still report-only (the admin's is enforced).
- **Checked and holding:** RLS on all 71 API tables; all 387 callable functions called as a plain buyer (every staff
  function refuses, 42501, or checks input first and the role before any write); all 16 staff guard helpers answer
  false, never NULL, for buyer, seller, a token without a user and anon; listing and ad moderation; the product cap at
  Free = 10; the repo's security harnesses (their failures were out-of-date fixtures, each re-tested); cross-account
  reads on 48 private tables and 5 private buckets; payment signatures, server pricing, free orders, refunds; Realtime
  hub topics (owner only, private, id-only payload); sign-in never reaching staff; user-written links (website, social,
  buyer card); live headers.
- **Sandbox = production:** policies and function bodies compared by checksum (CR stripped, grants sorted): identical,
  except the local-only `business_docs_owner_update` and four internal non-API functions.

### 2026-11-20 — Medium batch 4 (built, not released) — Severity: Low
- **Accepted (Mitra, 2026-11-19, "Leave as is"; review M-75):** every account's name stays readable (`profiles` is
  `SELECT true` for names). A script can list every account's name; it can't read email or phone (column grants).
- **Fixed on the branch:** a browser could set a logo, banner, premises photo or avatar to any address (a tracking pixel
  on another person's screen); now only this project's public Storage (`admin.image_urls_check`, fails closed).
- **Fixed on the branch (code reviews):** the seller's buyer card took any http(s) link under any platform label, so a
  "Facebook" chip could open a phishing page; and a WhatsApp or Telegram link as a "Website" (seller or buyer) handed a
  phone number over round the chat's number lock. Both sides now follow `normaliseSocialLink()` /
  `chat_buyer_social()`, with `MESSAGING_HOSTS` refused. **Residual (Low):** a link shortener or an ordinary site that
  forwards to WhatsApp still passes; chats are monitored and staff take down a profile link.
- **Fixed on the branch:** `ad_impressions()` let one call add 48 impressions to one campaign; now once per call.

### 2026-11-15 — Ranking Standing (live 2026-11-15) — Severity: Low
- **Fixed before release (automated security review of the first version):** (1) interest counted signed-out viewers, whose keys the browser makes, so a seller could mint "people": now only signed-in viewers, follows and messages count; (2) the new-seller floor keyed off the oldest live listing, so unlisting and relisting re-armed it: now the account's age; (3) `public.vendor_standing(uuid)` was open to anon, so anyone could watch a seller's number halve when staff record a fraud finding: now no client can call it, and `top_vendors` / `new_brand_suggestions` run as definer to read it.
- **Residual (Low):** accounts are cheap while the test sign-in code accepts any 6 digits, so a seller could still make accounts to view, follow or message themselves. Interest is log-scaled with a fixed ceiling and weighs 0.30, and the public lists show only an order. Reviews come only from buyers' own review rows. The parts stay in `admin.vendor_standing`, which clients can't read.

### 2026-11-01 — Ranking Fit reads the buyer's private state (live 2026-11-15) — Severity: Low
- **Location oracle, fixed before release:** `match_vendor_rfqs` (definer) scores a lead on the buyer's `buyer_profiles.state_code`, which only the buyer and support can read, and returns `near` and the score. In the first version a seller could cycle "states I serve" and binary-search a posted lead's buyer state in about six edits (found by the automated security review). Location is now read as the seller's state and served states were when the lead was posted (`admin.vendor_location_history`, not readable by clients), so editing them can't change a posted lead.
- **Residual (Low):** each lead tells a seller once whether the buyer is in their state or a state they serve — what "Near you" is for. Several seller accounts with different states could each learn one bit about a new lead.

### 2026-10-22 — Profile score ranks sellers; CSV import off (live 2026-10-22) — Severity: Medium
- **Self-written ranking input:** `vendor_profiles.profile_score` was computed and written by the seller's browser. Harmless while only the seller saw it; once it ranks sellers for buyers a seller could have set 100. Now computed by the database (`vendor_profile_score_of()`, trigger `trg_vendor_profiles_zz_profile_score` replaces any client value; listings and quotes rescore through `admin.vendor_score_refresh()`). The inputs are the seller's own fields and counts, so it rewards a complete profile; the checks themselves (e.g. "a website", "2 quotes sent") can still be filled with little effort, which is why it ranks only within the same plan tier and is a small push on requirement matching.
- **CSV import off:** `import_products` revoked from clients and the switch off. It was the only way to put outside photo addresses on a listing (whose content can change after review).

### 2026-10-21 — Vendor audit, items 6-10 (live 2026-10-21) — Severity: Info
- `my_quoted_rfqs()` (security definer, authenticated only) returns, for requirements the caller has quoted, the title, product name, quantity, picture, buyer id, status and the number of quotes from all sellers. It bypasses rfqs_select for those rows only: a seller keeps the details of a requirement they quoted after it is removed, closed or its buyer blocks them (the chat itself stays blocked). It reveals no competitor's identity or price, only the count the card already promised.

### 2026-10-21 — Storage links, follow-up (live 2026-10-21) — Severity: High
- **Parser differential:** the "looks like Storage" test ran on the raw address, so `\` for `/`, a tab or newline inside "storage", or `%73torage` passed as an outside link while a browser (and the server) loaded Cosora's file, which could then be swapped after review. Now decided on a normalised copy (percent-decoded, `\`→`/`, controls and whitespace dropped, lower case); anything mentioning supabase or storage…v1 must be the plain address. Found by the automated security reviews of the 20261021100000 commit and push.
- **Cross-seller links:** a seller could link another seller's file on their own listing (a stolen photo), which also froze it as "in use" for its owner. Links into Cosora's Storage must be in the row owner's folder; only the owner's links count as in use.

### 2026-10-21 — Vendor audit, serious list (live 2026-10-21) — Severity: High
- **Moderation bypass through Storage:** a seller could overwrite (upsert), or remove and upload again, the file behind an approved listing photo, catalogue or video; buyers saw the new file while the listing stayed live. The owner insert and update policies on product-images, catalogues and product-videos now refuse a path that a `product_images`, `catalogues` or `product_videos` row points at (`public.storage_object_in_use`, definer, authenticated only). Removing such a file is still allowed: it breaks the picture but can't swap it. The check matches the plain address, so those rows may point at Cosora's Storage only by it (`storage_url_plain` constraints): a second spelling (`?v=1`, `#x`, `%65`, `/./`, the render endpoint, `/STORAGE/`) loads the same file but wasn't seen as in use (found by the automated security review of the migration; fixed before release). Still open: CSV-import photo links can be outside addresses, whose content can change after review.
- **Open public buckets:** product-images, avatars and catalogues had no size limit and no type list, so any signed-in account (a buyer included) could keep any file there (20 MB of binary was accepted): free public hosting, and Free-plan storage used up. Now pictures up to 10 MB (catalogues: PDFs and pictures up to 20 MB); no SVG.
- **Self-dealing quotes:** a seller could quote, and as the buyer accept, their own requirement, inflating order value and acceptance rate. Now refused by `enforce_quote_rfq_open`.

### 2026-10-20 — Admin audit, low list: account search by phone (live 2026-10-21) — Severity: Info
- `admin_profile_search` now matches phone digits (6 or more) for super admin, support and manager. It answers "which account has this number" and never returns a number, so it reveals no more than the audited reveal-contact path; it lets those roles confirm whether a number has an account, which a fraud report needs.

### 2026-10-20 — Admin audit, medium list: fixed and live — Severity: Medium
- **Leaked-password protection off:** a Pro-plan setting; Cosora is on Free. Mitigated in the app: Have I Been Pwned (k-anonymity) at every place staff choose a password (admin-staff `set_password`, ResetPassword). Still open: a password set through the Auth API directly isn't checked.
- **Staff temporary passwords:** server-side now (`is_admin()` / `admin_role()` / `admin.am_staff()` read `must_change_password` from the token), 72-hour expiry, manager reset of a deactivated super admin refused.
- **Unthrottled counters:** `ad_click` and `increment_video_view` limited (once per viewer per day, owner excluded, 100 signed-out a day per item).
- **Blog revalidate secret in the URL:** the route takes the header only.
- **7-day guarantee closable on a failed refund:** `admin_refund_guarantee_close` checks `refund_status`.

### 2026-10-20 — Admin audit: serious findings fixed and live — Severity: High / Medium
- **Blog JSON-LD script injection (High, super_admin-written):** `JsonLd.tsx` replaced `<` with `'<'`, which JavaScript reads as "<", so a post title containing `</script>` ran as script on www.cosora.in (proven locally: `window.__xss = 1`). Fixed in cosora-blogs `fix/jsonld-escape` (<, >, &, U+2028/2029 escaped; proven: no execution, structured data unchanged).
- **Unfiltered requirement photo links in Cosora-Admin Leads (Medium):** fixed in the app (http(s) only) and in the database (`rfqs_image_urls_web`, `rfq_submissions_image_urls_web`, migration `20261020120000`). Production data was clean (checked 2026-10-20).
- **Account emails readable by every staff role (Medium):** `admin_profile_search` / `admin_profile_emails` checked `is_admin()` only and the search didn't escape `%` / `_` ("__" returned 500 accounts locally). Now role-gated to the roles whose pages call them.
- Not fixed here, still open from the same audit: leaked-password protection off; `ad_click` / `increment_video_view` unthrottled; manager can reset an inactive super admin's password; temporary passwords client-enforced and never expire; refund function edge cases; rejected products invisible to vendors (todo.md).

### 2026-10-19 — Buyer audit, second batch fixed and live — Severity: Medium / Low
- Branch `fix/audit-second-2026-10-19`, migration `20261019100000_audit_second_fixes.sql` (live 2026-10-19 with `20261019110000`): `match_rfq_vendors` loses its browser grant; the search cost guards check the caller's own limit before the shared budget; `search_products` returns at most 200; `log_engagement_event` is sized and limited per caller (signed out: per network address, Cloudflare's `cf-connecting-ip` first, else per browser session) and signed-out events without a Cloudflare address are capped at 2,000 per 10 minutes per seller. Two commit security reviews: the leftmost x-forwarded-for can be prefixed by the caller (so the per-seller ceiling was added), and a hard shared ceiling lets a flood crowd out a seller's real visitors (so visitors with Cloudflare's address don't count toward it, and every drop is recorded in System Health). Third review (push): IPv6 keyed on the /64, Cloudflare-addressed traffic got its own ceiling (10,000 per 10 min per seller), made-up seller ids are ignored, the record keeps no caller text (`20261019110000`, live 2026-10-19). Fourth review (push of 110000): forwarded-for and Cloudflare keys separated, IPv4-in-IPv6 keyed on IPv4 (`20261019120000`, live 2026-10-19); its other point (the shared per-seller ceilings can suppress real signed-out visitors) is the inverse of the third review: a trade-off. **Mitra decided 2026-10-20: "keep the per seller 10000 count and also add that per min only one view will be counted"** (`20261020100000`): ceilings of 10,000 (Cloudflare-addressed) and 2,000 (not) signed-out events per seller per 10 minutes, drops recorded in System Health, and one counted view per visitor per listing or store per minute. Accepted risk: a large flood can pause a seller's signed-out counts for up to 10 minutes; reviews asking to remove or add ceilings repeat this accepted trade-off. Remaining: if production's API doesn't pass `cf-connecting-ip`, every signed-out visitor counts toward the ceiling, and a flood can suppress one seller's signed-out analytics for 10 minutes at a time (visible in System Health). Check the header after release. App side: sign-out resets the data cache (shared phones); a quote is accepted only at the terms on screen. Live 2026-10-19 (buyer main b282909).
- Still open from the audit: `ad_category_benchmarks`, `hero_slides` `starts_at`, (`notifications` UPDATE columns: closed, see SH-040 below), any-host `avatar_url` / review `photos`, upstream error text from image-search / embed-query.

### 2026-10-18 — A chat file's name skipped moderation — Severity: Medium (fixed and live the same day)
- Found by an automated security review of `20261018160000` after it was applied: `messages.attachment_name` is shown in the thread but the blocklist and flag patterns read only `body`; a direct API insert could carry a phone number or a blocked term in the name. Fixed by `20261018160300` (the guard writes the body from the name and checks the name against the blocklist). Live 2026-10-18.

### 2026-10-18 — Full buyer-side audit; the "fix first" list fixed on a branch — Severity: Medium / Low
- **Scope:** origin/main 089c97a (production on 2026-10-18), read-only, nine reviewers by area, each headline finding re-read in code. Report in the session notes; findings already in this file were left out.
- **Fixed on `fix/first-fixes-2026-10-18`** (not applied or released): account-deletion codes per account (row above); chat Block real (row above); chat files real and private (`chat-attachments`, type and size from Storage, uploads only into your own folder of an active, unblocked chat); contact cards reveal a number only to the other participant, never in message text; the My Quotes chat now shows the monitoring notice (legal requirement); fake "Looking for these?" cards whose Call Now dialled a number made up from an id (could ring a stranger) replaced with real listings. Service Vendors and Freelancers still dial `demoPhone()` numbers: kept as they are by Mitra's decision, 2026-10-18 (the same stranger-dialling risk remains there).
- **Open (logged in the table):** `match_rfq_vendors` (`20260910120000` grant to authenticated, body `20261017140000` has no caller check); `image_search_rate_check` / `embed_query_rate_check` increment `global` before the per-IP counter; `search_products(text, int)` anon, `match_count` unbounded through `match_products`; `log_engagement_event` anon, no length or rate limit, any vendor id; `ad_category_benchmarks` (`if not (vid = auth.uid() or is_admin())` is NULL for anon, so it falls through; anon holds EXECUTE); `hero_slides_public_read` ignores `starts_at`; `notifications_mark_read` UPDATE any column (closed, SH-040: the trigger allows only `read`); `profiles.avatar_url` and `product_reviews.photos` any host; image-search / embed-query return up to 300 characters of the upstream error.
- **Suspected, not verified** (needs a production look): buyer `country_code` writable and trusted by the overseas stamp; support data of deleted accounts stays while `support-sweep` is unscheduled; no length or rate limit on chat messages (the baseline table has none in the migrations).

### 2026-10-17 — Mitra's ten bugs reviewed — Severity: Medium (fixed before release) / Low
- **Fixed before release, Medium:** the new Cosora-Admin "Review details" linked vendor-written picture URLs
  (`product_images.url` is free text): a `javascript:` URL would have run in an admin's session on click. Only http(s)
  URLs are rendered (`safeHttpUrl`), also for requirement pictures in the review queue. Found by the commit security
  review.
- **Closed:** a buyer could skip requirement review by inserting an open RFQ straight into `rfqs`; `rfqs_insert`
  now requires `vendor_id`. **Closed, Medium (found by the commit security review before release):** through the
  buyer's own update right on `rfqs` (unused by the app) a buyer could still (1) write a request to one seller and
  then clear `vendor_id`, an open requirement nobody reviewed, or (2) rewrite an approved requirement. A trigger
  (`trg_rfqs_reviewed_content_guard`) now refuses, for browser buyers, any change of who it's for and any change to
  an open requirement's content; closing it stays allowed. Submissions take only content columns; the state, reviewer and decision are the
  server's (`rfq_submissions_guard`, column grants); the buyer can't read who reviewed.
- `product-files` takes PDFs only, 10 MB, writes under the owner's folder; `product_documents` readable like
  `product_images`, at most 3 per listing. `product_view_daily` has no client grants.
- **Open, Low:** views with made-up browser keys (table above).

### 2026-10-16 — Fraud reports and feedback open to every signed-in account while the dummy sign-in is on — Severity: Medium — OPEN
- Mitra asked for every report to reach Cosora-Admin instead of email (migration `20261016100000`). Fraud reports and
  feedback no longer wait for the support rollout. D-14 says no launch to real users (rollout "Everyone") while the
  dummy sign-in code accepts any 6 digits: with it on, anyone can sign in as any phone number and file a report or
  feedback in that person's name, or read that person's My requests (which was already true). Chat and callbacks
  stay behind the rollout. Close it by turning the dummy code off (real OTP), as D-14 already requires for launch.
- Mitigated 2026-10-16 (migration `20261016120000`): Cosora-Admin's request page warns "Phone number not verified" on any
  request from an account the test code created, so staff don't act on the reporter's identity as proven. Still OPEN:
  only SMS delivery closes it (switching the code off without it locks every phone account out).
- Reports keep their limits: signed in only, 3 fraud reports and 5 notes a day, fraud evidence write-only for the
  reporter, nobody posts to another's ticket (harness `scripts/reports-jpeg/harness.sql`).

### 2026-10-16 — Cosora-Admin pictures are JPEG only — Severity: Info
- `site-content` accepts `image/jpeg` only; insert/update policies want .jpg/.jpeg; Cosora-Admin checks the first bytes
  as well as the type. Content type is still declared by the uploader, so the bucket check alone can't tell a renamed
  file; the app's byte check and the policies' names cover Cosora-Admin's own uploads, and only staff can write there.

### 2026-10-14 — Unread chat messages reviewed — Severity: Info
- `public.conversation_reads`: RLS on, each person reads only their own lines, no client writes. `mark_conversation_read`
  and `chat_unread_counts` are SECURITY DEFINER with `search_path = ''`, closed to anon; the first refuses anyone who
  isn't in the chat (42501), the second filters on `auth.uid()` and returns nothing without one. Neither returns message
  text. The realtime listeners are filtered to the person's own conversation rows and RLS still applies. Harness
  `scripts/chat-unread/harness.sql` 11/11.

### 2026-10-14 — Requirement pictures and the New Arrivals carousel — Severity: Low / Low–Medium
- **Found:** requirement pictures were never uploaded, so `rfqs.image` held nothing from the app, but the column takes
  any URL the buyer's browser writes, and vendors' lead lists rendered it unchecked. Fixed in the app (only this
  project's Storage URLs are shown; `src/lib/storageUrl.ts`). Listing pictures are the vendor's and aren't checked.
- **Found, not fixed:** the `product-images` bucket has no size or type limit (Open Flags). Requirement photos are now
  shrunk to WebP/JPEG in the browser before upload (`src/lib/shrinkImage.ts`), which bounds what the app sends but
  not what a crafted request can send.
- **New surface reviewed:** `public.hero_slides` (migration `20261014150000`): RLS on; anon and authenticated read
  four columns of slides that haven't ended, nothing else; no client writes. `admin_hero_slides()` and
  `admin_hero_slides_save(jsonb)` are SECURITY DEFINER with `search_path = ''`, closed to anon, and gated by
  `admin.require_hero_slides_admin()` (coalesced: super_admin and manager). A listing joining the carousel must be
  live; the buyer app also loads picks through `feed_products`, which returns live listings only. Harness
  `scripts/hero-slides/harness.sql`: 27/27 on the local stack.
- **Quick Quote** wrote nothing and told the buyer it was submitted (not a security flag; a false confirmation). It now
  writes through the same `rfqs_insert` policy as the full form.

### 2026-10-10 — Edits to approved content, follower counts, and two tests Mitra asked for — Severity: Medium / Low (fixed and live 2026-10-10)
- **Edits.** Mitra decided (2026-10-10) that an edit sends approved content back to review and that staff see what
  changed. Through the API an owner could change a live listing (name, price, description, any detail), a live video
  (caption, the video itself) or a live catalogue, and add, remove or replace a live listing's pictures, all without
  review: the moderation triggers checked the owner's own status change, not the content. The vendor app already
  sends its edits to review, so the gap was the API. `20261010124955_listing_edit_rereview.sql` closes it for all four tables and keeps
  what changed (`admin.listing_edits`), shown on the Products and Videos queues.
- **How "the owner, from a browser" is told apart** in SECURITY DEFINER trigger functions (they must write the admin
  table, so `current_user` is their owner): `current_setting('role') = 'authenticated'` and `auth.uid()` is the
  item's vendor, as `guard_ad_deletion` does. Moderators' updates, definer functions acting for another account
  (counters, ratings), the service role and scheduled jobs are left alone; the harness covers each.
- **Followers.** Nothing maintained `followers_count` and since server_owned_columns a browser can't set it, so the
  number could only be fixed in the database. `20261010125031_follower_count.sql`.
- **Paid-seller ad, tested end to end** on the local stack (all four paid plans) and, rolled back, on production: the
  server_owned_columns fix holds at every door a browser has (table, functions, purchase). Locally this needed a third
  side runtime serving the ad functions with the mock Razorpay keys (`scripts/local-stack/README.md`).
- **Following page, tested:** only followed sellers in the followed sections. Not a security issue, logged for scale:
  it loads every seller and live listing into the browser.
- **Still open, for Mitra:** catalogues have no approval screen; reviews need no dealings with the seller; the
  verify-payment "already" answer to a non-owner.
- Related changelog entry: 2026-10-10 (Edits, followers, and two tests)

### 2026-10-10 — Full test after the release: advertising without paying, and values the server is meant to own — Severity: High / Medium (fixed and live 2026-10-10)
- **How it was found:** the full test Mitra asked for on 2026-10-10 (local stack only). After the attack pass on
  plans and payments held (44 attempts), a sweep wrote every column of an account's own rows, one at a time, and read
  the database afterwards. The first pass asked for the row back and was refused on tables with private columns before
  the write was tried; the sweep that mattered sent `Prefer: return=minimal`. Scripts: `scripts/security/full-test/`.
- **Advertising.** `enforce_ads_moderation()` let an owner set four statuses from any status, and
  `resume_ad_campaign()` makes `paused_by_vendor` active. So: draft (no payment) → `paused_by_vendor` → resume →
  live, in the slots and until the date the draft named. The same from `paused_by_admin`, `suspended`, `rejected`
  and `expired`. Nothing held a running campaign's `ends_at`, `placement`, `starts_at`, `created_at`, `title`,
  `image_url` or `product_id`. A browser's insert as `pending_review` reached the review queue with nothing to
  tell it from a paid one, and `approve_ad_campaign()` grants the verified badge for a `trustedSeal` placement.
  `create_certificate_order()` ran for any insert naming `verifiedCertificate`, a draft included. A Free seller was
  already refused (no ads on Free); every paid plan was open.
- **Counts, ratings, dates, vectors.** Listed in the open-table row. `admin.featured_candidates`,
  `spotlight_listings`, `admin.apply_product_cap`, `for_you_products`, `related_products`, `match_products` and
  `search_suggestions` read the product counts. The search vectors could be written but not read, so a seller would
  have had to compute one with the same public model.
- **What already held** (and still does): plan, expiry, verification and the vendor-level rating on
  `vendor_profiles`; a subscription's row, invoices and orders; a quote's status; a review's reply and author; a
  document's verification; a listing's and a video's status; impressions and clicks.
- **The fix** (`20261010060959_server_owned_columns.sql`, live 2026-10-10, applied before its branch was pushed; checked on production as the roles, in a block that rolled back: a running ad's owner has four direct changes refused and can still pause and resume; a listing edit saves while its counts and date stay; views and enquiries still count. No seller there has a paid plan now, so a paid seller's browser insert was checked on the local stack only): described in the changelog entry of the same date. The rule for new work is in
  `documentation/claude.md` ("A row policy is not a column policy").
- **Production:** the same functions (md5 equal), grants and triggers, read from the catalogue; the gap was not tried
  there. All 22 campaigns are active, expired or in review, none dated in the future or ending more than 400 days out.
  None carries an order id (they predate the column), so an unpaid campaign cannot be told apart by data.
- **Not fixed, for Mitra:** (1) *edits to live content.* Options: send a listing back to review only when its name,
  description or pictures change (not price or stock); or keep it live and queue the edit for a moderator; or leave as
  is. (2) *Reviews with no dealings.* (3) *`followers_count` is never updated by anything:* a follow or unfollow leaves
  the number where it was. A functional gap, not a security one; with the guard above, the fix is a definer trigger
  on `follows`.
- Related changelog entry: 2026-10-10 (Full test after the release)

### 2026-10-10 — Subscriptions: the database half of S-1 to S-8 is live — Severity: Info
- P0 to P12 were applied to production on 2026-10-09 with every switch off (changelog, 2026-10-10). The fixes that
  live in the database are in force: **S-1** (`get_vendor_plan` no longer answers a caller with no session; checked
  after P0), **S-3** (invoices can't be edited; corrections are credit notes), **S-4** (least-privilege reads on plan
  orders) and **S-7** (upgrade credit counts live invoices only).
- **Not closed until the edge functions are deployed and `main` is pushed:** **S-2** and **S-5** (the checkout gate
  and `auth.getUser()` are in the payment functions), **S-6** (the GSTIN and PAN checks are in the app), and **S-8**
  (`subscription_fulfil` exists, but the deployed functions still make the old separate calls). The old functions
  keep working on the new database: the two payment-mode triggers fill in what they don't send.
- **Later on 2026-10-10:** the fourteen functions are deployed and `main` carries the app, so S-2, S-5, S-6 and S-8
  are closed with this release. One scheduled job was added, `billing-reconcile` (approved 2026-10-08): it sends the
  service-role key from Vault to this project's own `billing-reconcile` function and nowhere else. Checked after the
  deploy: no function serves a caller without credentials; the two webhooks, which take none, refuse a bad signature.
- New execute grants were compared with the tested copy for anon, authenticated and service_role, function by
  function: no difference. No new scheduled job was created.

### 2026-10-09 — Subscriptions P13: truth pass reviewed — Severity: Info
- **Stricter writes:** with P1's shims off, an order or invoice without its payment mode is refused instead of being
  guessed as "test"; nothing can be recorded in the wrong money mode by omission.
- **Less surface:** `subscription_usage` had insert, update and delete grants for visitors and signed-in users (its
  RLS let nobody through, but the grants were there); they are revoked. Dropping it is in the release runbook.
- **Claims:** the plans page and FAQs no longer promise a dedicated manager to Silver, SMS alerts or a "100%" seal.

### 2026-10-09 — Subscriptions P12: admin tooling reviewed — Severity: Info
- **Who:** the figures, lists, price history and complimentary plans are read by super_admin, finance_admin and support
  (as invoices are); prices and complimentary plans are changed by super_admin and finance_admin only. Every function
  checks the role itself; visitors can't call them; `admin.apply_due_plan_prices` can't be called by any signed-in user.
- **Giving away revenue is bounded and visible:** a complimentary plan never replaces a paid period or autopay (and
  can't race a payment: it takes the same per-vendor lock as activation); at most two years; the reason is required
  and kept in the Admin Log (append-only) and on the grant.
- **Prices can't surprise a payment in flight:** an order and a mandate carry their own price; a price only takes
  effect through the history (who, when, why, what it was before).
- **Search** in the lists is a plain substring match, not a pattern; at most 100 characters.

### 2026-10-09 — Subscriptions P11: bulk import reviewed — Severity: Info
- **The product rules can't be skipped:** `import_products` runs with the seller's own rights (the migration refuses a
  definer version), so the insert policy, the listing limit and moderation apply to every row; nothing goes live.
- **Bounded:** 500 rows a call, 20 calls a day, one at a time per seller (an advisory lock, so the daily count holds
  under concurrent calls); a 5 MB file limit in the page. Image links must be https and are stored as links, not fetched.
- **History rows:** a seller can insert their own `product_import_batches` rows directly (the invoker import needs
  that); it only changes their own history and their own daily count. Another seller's rows can't be read or written.
- **Category lookup** (`category_for_import`) was callable by visitors (ids of public categories only); since
  2026-12-05 (VS-D1, `20261205170000`) it and `import_products()` are closed to every browser role while import is parked.

### 2026-10-09 — Subscriptions P10: featured listings reviewed — Severity: Info
- **What visitors can call:** `featured_listings`, `spotlight_listings`, `featured_listings_on` and
  `log_featured_impressions`. The first three return only live products and ids that browsing shows anyway.
- **Impressions can't be faked into someone's figures cheaply:** each insert checks the product is live and that its
  seller really has that place, skips the viewer's own, and counts an account or session once per product and place
  per 30 minutes; at most 20 a call. A visitor with many sessions can still add views; the page says "seen", not "sold".
- **Impressions are private:** RLS on with no policies; a seller reads only their own totals (`my_visibility`).
- **Seal tiers** are drawn from plan fields already public on `vendor_profiles`.

### 2026-10-09 — Subscriptions P9: account managers reviewed — Severity: Info
- **Staff see only the vendors they serve.** Every `admin_am_*` function checks `admin.am_serves()`: an account manager
  gets their named vendors and the shared team, never another manager's vendor; support and other roles get nothing.
  Only super admins and managers name a manager, and only an active account manager can be named. Assignments,
  notes and call outcomes are in the Admin Log.
- **A vendor reads only their own thread, calls and notes** (RLS), and writes only through the functions; the
  assignments table has no browser access at all.
- **What leaves the app:** nothing. The bell names who wrote; the words stay on the page.
- **Volume:** 30 messages an hour per vendor under the vendor's lock (forced-overlap test, mutation-checked); one open
  call request per vendor by a unique index.
- **Accepted:** a named manager's first name and photo are shown to their Gold and VIP vendors (the plan); ordinary
  support still shows "Cosora Support" only (D-06).

### 2026-10-09 — Subscriptions P8: the CRM reviewed — Severity: Info
- **A seller's CRM is theirs alone.** RLS lets a vendor read only their own leads, notes and follow-ups; anon nothing;
  staff nothing (P9 will give account managers a summary through a checked function).
- **No way round the functions:** the tables have no insert, update or delete grants for browsers. Each `crm_*`
  function checks the plan (with the switch), the owner and the limits; a requirement can be tracked only when the
  vendor could see it (the overseas rule included), never the vendor's own or a removed one.
- **Volume:** 5,000 leads, 500 notes a lead and 1,000 open follow-ups per vendor, counted under the vendor's own lock
  (forced-overlap test, mutation-checked); the reminder run takes at most 5,000 follow-ups and never runs twice at once.
- **Nothing a buyer wrote leaves the app:** the WhatsApp reminder carries the vendor's own name and a count. The bell
  shows the lead's title (the vendor's copy, tidied) in the app only.
- **Accepted:** a tracked lead keeps a copy of the requirement's title after the requirement closes, as the vendor saw
  it; it is replaced if Cosora removes the requirement. A buyer's later edits don't reach the copy.

### 2026-10-09 — Subscriptions P7: VIP's head start could be skipped — Severity: Low — Fixed before release
- **Found by** the background review of the first P7 commit ("logic-bypass", no detail given). Re-reading the rule's
  inputs: posting decided the head start, but the buyer's update policy lets them change `vendor_id` and
  `category_id` afterwards.
- **The way round:** send an overseas requirement to one seller (no head start, since it isn't open), then open it to
  everyone, and Gold saw it at once. Likewise post with no category, or in a category no VIP lists in, then choose
  the VIP's category. Only the buyer could do it, and only to bring their own requirement to Gold sooner.
- **Fixed:** the stamp also runs when `vendor_id` or `category_id` changes, and gives VIP the head start those
  edits would otherwise skip (from the moment it opens; or from posting, when a category is chosen later). A running
  head start is never shortened. Harness case 19, mutation-checked; two end-to-end checks over PostgREST.
- **Also tightened:** a VIP account that isn't in good standing no longer earns a head start.
- **Checked and fine:** the ranked feed can't be called without a session (no anon grant), so its "caller is the
  vendor" test can't be skipped; the catch-up's run log has one row per requirement; a quote moved onto an
  overseas requirement is checked like a new one.

### 2026-10-09 — Subscriptions P7: overseas requirements reviewed — Severity: Info
- **The rule is the database's.** Every path that hands a requirement to a vendor applies it: the read policy, the
  ranked feed (definer), the quote guard (definer) and lead alerts (definer). The page and the badge only label
  what comes back. The harness reads through each path for every plan.
- **The marks can't be forged.** `overseas`, `buyer_country_code` and `overseas_vip_until` are stamped by a
  trigger and a browser's write is undone, so a buyer can't move their requirement to everyone or end VIP's head
  start, and a seller can't learn more by setting them (checked over PostgREST).
- **What lower plans learn:** a count (this month, open) and nothing else; no ids or titles. The tier function for
  another vendor is the service role's.
- **Accepted:** a buyer chooses their own country, so they decide who sees their requirements; that is the point.
  `admin.support_check_entity` (Help & Support) still accepts any open requirement's id in a ticket, so a seller
  who has an overseas requirement's id can learn that it exists. Ids are random UUIDs and the ticket shows staff,
  not the seller, its title; not changed here.

### 2026-10-09 — Subscriptions P6: a filter was the wrong control — Severity: Medium — Fixed before release
- **Found by** the third background review, of the second fix (filter bypass / parser differential, and two more
  it didn't name).
- **The control changed.** Two rounds of tightening a filter were answered by two more ways round it, which is what
  filters over free text invite. Now **no message that leaves the app carries a buyer's words**: alert email,
  WhatsApp, SMS and digest carry a category, a quantity and the vendor's own name. There is nothing to bypass. The
  tidy function remains for in-app text only and is documented as not a control.
- **Also fixed, from re-reading the commit for what the review didn't name:**
  - `rfqs.title` has no length limit and the tidy ran eight patterns over all of it, inside the buyer's write. Its
    input is now cut to 400 characters.
  - The fan-out's lock was global, so any account posting in a loop could make every other buyer's post wait up
    to three seconds. It is now per buyer.
  - `coalesce(auth.role(), 'service_role')` trusted a caller with no role claim. `admin.trusted_caller()` decides
    by the connection, and fails closed for anything through the API.
- **What is left:** in the app, a buyer's words are shown to vendors as they always were on Leads. Several accounts
  can each spend their own daily cap. The vendor's hourly cap can be exceeded by as many fan-outs as overlap.

### 2026-10-09 — Subscriptions P6: the first fix's filter and limit could be sidestepped — Severity: Medium — Fixed before release
- **Found by** the background security review of the hardening commit (input validation / parser differential;
  race condition / rate-limit bypass), again by category only.
- **The filter.** It matched links and numbers as they are usually typed. A mail or chat app links `evil.com/pay`
  with no scheme; digits can be written in Devanagari; a zero-width character splits "https" for a pattern but not
  for a reader. **Fixed two ways:** the channels where a wrong guess costs most (WhatsApp, SMS, the email's subject)
  no longer carry the buyer's words at all; and `admin.alert_text` now normalises first and removes anything with a
  dot in a name, any scheme, any address and eight or more digits however spaced.
- **The limit.** `buyer_daily_cap` counted committed runs, so requirements posted in the same instant each found
  room. **Fixed:** fan-outs take one advisory lock. Proven by forcing the overlap with two sessions, with and
  without the lock.
- **What is left:** a filter can only remove what it recognises; words alone ("your account is suspended, reply to
  this") still reach an email's body and the bell, quoted as the buyer's. Several accounts can each spend their own
  daily cap. Both are bounded by the per-vendor hourly cap and by moderation of requirements (R3).

### 2026-10-09 — Subscriptions P6: lead alerts could be used to reach vendors — Severity: Medium — Fixed before release
- **Found by** the background security review of the P6 commit (authorization; content injection and abuse), which
  gave categories only; the specifics below are from re-reading the migration against them.
- **Content.** A requirement's title is its buyer's text, and P6 pushed it to up to 50 vendors by bell, email,
  WhatsApp and SMS under Cosora's name. Markup was already escaped by the email renderer, but the words themselves
  could carry a link or a number to call. **Fixed:** `admin.alert_text()` strips links, email addresses and phone
  numbers from everything pushed.
- **Volume.** Nothing limited how many requirements one account could post to set alerts off; the hourly cap is per
  vendor. **Fixed:** `buyer_daily_cap` (5 in 24 hours); one requirement tells at most `max_vendors` in total.
- **Authorization.** `rfqs.embedding` was writable by the requirement's buyer (the update policy covers every
  column and nothing guarded this one, since before P6). With P6 that let a buyer choose which vendors were "close"
  and re-run the second pass by clearing and setting it. **Fixed:** `trg_rfqs_embedding_guard` ignores a browser's
  write; the update pass runs only for the service role. This also protects `match_vendor_rfqs` ranking.
- **Also:** `lead_digest_run` checks its caller as well as its grant; a removed requirement's title no longer shows
  in a vendor's alert history.
- **Left:** a title's long number range (for example "10000-20000 pcs") is dropped from alerts along with phone
  numbers. The requirement itself and the Leads page are unchanged.

### 2026-10-09 — Subscriptions P6: lead alerts reviewed — Severity: Info
- **What a vendor learns from an alert** is what the Leads page already shows them for an open requirement: its
  title, category and quantity. Never the buyer's name or contact.
- **Who is told** is decided in the database (`admin.lead_alert_fanout`), which a browser can't call; the daily run
  is the service role's. A vendor reads only their own alerts (through `my_lead_alerts`) and settings (RLS), and
  writes settings only through `set_lead_alert_settings`.
- **A buyer can't be blocked or slowed into failure by it:** the trigger catches every error, and the matching is
  bounded (`max_vendors`). A buyer can't make it alert twice (one row per requirement and vendor).
- **Consent and switches are P2's:** WhatsApp and SMS need the vendor's recorded consent; the email honours the
  vendor's "New requirements (RFQs)" switch; nothing is queued unless `notification_delivery` lists the vendor.
- **Volume:** at most `hourly_cap` alerts an hour reach a vendor as they happen, and one digest a day.
- **Existing, noted:** `match_rfq_vendors` is callable by any signed-in account (RFQ/leads R2) and returns vendor
  ids and scores for a requirement the caller may not own. Not changed here; worth restricting.

### 2026-10-09 — Subscriptions P5: ad reach reviewed — Severity: Info
- **The plan's reach is decided in the database**, from the plan in force, for every path that creates or edits an
  ad: a browser's write (trigger), the order before payment, and both publish functions. The publish functions run
  as the service role, so they don't trust the stored spec: they ask again and clamp.
- **Fails closed:** if the reach can't be read, nothing is published and a paid order goes to refund review.
- **Who can ask:** `ad_reach_resolve` is the service role's; `ad_reach_check` answers only for the caller's own ad
  or an admin; `ad_viewer_location` and the eligibility functions aren't callable from a browser (the migration's
  self-check). `active_ads` stays open to signed-out buyers and returns no location.
- **A buyer's location is never returned to a vendor.** It is read inside `active_ads` and used only to filter.
- **Closed here:** a vendor in their grace days was treated as Free by the publish functions (they read the
  subscription row themselves); `razorpay-create-order` charged a Free vendor before the publish step refused.
- **Open, for Mitra:** an ad bought on a bigger plan keeps its reach after a downgrade until it ends (reach is
  decided when the ad is made or edited, not at each view).

### 2026-10-08 — Subscriptions P4: plan lifecycle reviewed — Severity: Info
- **Who can pause or resume a listing:** only `admin.apply_product_cap()` (reached from the trigger on
  `vendor_subscriptions`) and the vendor's own `vendor_set_live_products()`, which checks ownership and the plan's
  limit under the cap trigger's lock. A browser's write to `paused_at` or `paused_from` is refused, and a vendor
  can't set `paused` or `live` by hand (the moderation trigger, unchanged). Resubmitting a paused listing is held to
  the limit by the cap trigger.
- **No way round moderation:** a listing resumes into the status it was paused from; any save while paused sends it
  to review on return, so photos or text changed while hidden are reviewed.
- **Grace can't be stretched:** a renewal paid in the grace days starts at the old period end. `grace_days` is
  capped at 28.
- **Internal functions** (`admin.feature_on_for`, `admin.grace_interval`, `admin.apply_product_cap`, the job) are
  not callable from a browser (the migration's self-check). `admin.feature_on_for` has no role test by design: schema
  `admin` isn't exposed.
- **Left as it is:** production has 6 vendors over the Free limit with no plan. P4 doesn't touch them (only a plan
  getting smaller pauses listings). Mitra to decide whether they should be brought under the limit.

### 2026-10-08 — Subscriptions P3: autopay reviewed — Severity: Info (one thing to verify before go-live)
- **Who can set one up:** an Auth-confirmed, registered, active vendor the `subscription_autopay` switch lists, through
  the same checkout gate as a one-off order. The mandate's functions are service-role only (the migration's
  self-check); a vendor reads only its own mandates.
- **Proof of payment:** the checkout signature is HMAC of `payment_id|subscription_id` with the key secret, checked
  in constant time; the subscription must be the caller's. The flow check fails if the order is reversed.
- **Double charging:** one-off checkout is refused while autopay is on; a replaced mandate is cancelled at Razorpay
  and, if that fails, opens a billing incident. A charge of an unexpected amount opens one too.
- **To verify before go-live:** the Razorpay behaviour here is from Razorpay's documentation and a local mock, not
  from Razorpay's test mode. In particular whether `subscription.charged` fires for the upfront payment (handled both
  ways) and the exact authorisation amount with a future start.

### 2026-10-08 — Subscriptions P2: outbound messages reviewed — Severity: Info (no open flag)
- **Addresses at rest:** the outbox keeps each message's email address or phone number. It is in the `admin` schema
  with RLS on and no client privilege; Cosora-Admin sees only masked addresses (`admin_notification_health`); finished
  rows are pruned after 90 days.
- **Opt-in:** WhatsApp and SMS are queued only with a recorded opt-in, written only by the person through
  `set_contact_consent`, with every change kept (`admin.contact_consent_log`).
- **Injection:** payload values are HTML-escaped in email bodies and URL-encoded in link paths
  (`notification-dispatch-check` proves both); WhatsApp and SMS carry plain text.
- **Abuse:** `notify_deliver` and the dispatcher's RPCs are service-role only (the migration's self-check); the admin
  test send goes only to the caller's own address, super admins only, five an hour.

### 2026-10-08 — Subscriptions P1 fixes S-3, S-7 and S-8 on its branch — Severity: Medium
- **S-3** was proven, not assumed: with the immutability trigger removed, the harness's finance-admin browser session
  edits and deletes an issued invoice (cases 13 and 14 fail); with it, both are refused.
- **S-7:** with the live-only filter removed, a demo invoice earns upgrade credit after live payments begin (case 16).
- **S-8:** the four separate calls (claim, confirm, activate, invoice) and the webhook's copy of them are gone. A paid
  order whose plan can't be activated is recorded as paid and opens a billing incident; nothing is left to a console
  line.
- New surfaces checked in the same harness: the `invoices` bucket (a vendor reads only its own folder; a moderator
  nothing), credit notes (the vendor's own only), billing incidents (finance and support read; a moderator is
  refused; resolving needs a note), and every new service-role function refused to browser roles by the migration's
  self-check. `invoice-render` answers 404, never 403, for someone else's invoice.

### 2026-10-07 — Vendor subscriptions audit: eight findings — Severity: High / Medium / Low
- Found during the subscription audit (`cosora testing/subscription-session/SUBSCRIPTION-ANALYSIS-REPORT.md`), read
  against origin/main and the live database. The open-table rows above, dated 2026-10-07, are its findings S-1 to S-8.
- **S-1 was verified live:** in a transaction that rolled back, as `anon` with no JWT, `get_vendor_plan('<vendor>')`
  returned that vendor's usage and `subscription_end`. The cause is the uncoalesced guard this file warns about for
  `ad_category_benchmarks`.
- **S-2:** production had 9 "paid" invoices and none carried a Razorpay payment id. With Razorpay in test mode
  (Mitra, 2026-10-08), published test cards would do the same through a real checkout.
- Fixes S-1, S-2, S-4, S-5 and S-6 (for /subscription) are built on `subscriptions/p0-foundations` (2026-10-08);
  S-3, S-7 and S-8 are planned for subscriptions P1.

### 2026-10-02 — Collecting a masked Aadhaar at seller registration — Severity: Medium (compliance, for counsel)
- **What:** Andy asked for every document in the Seller Registration FAQ to be collected, Aadhaar included. The code had left Aadhaar out on purpose (Aadhaar Act 2016 / UIDAI rules for entities that aren't an authorised KUA/AUA).
- **As built (branch `faq-truth/registration-plans-refunds`, not merged):** a masked copy only (first 8 digits hidden), a consent tick, the private `business-docs` bucket under the seller's own folder (`business_docs_owner_select`: the seller and admins), opened through a 5-minute signed URL. **Correction (2026-11-13):** the consent says the copy is "deleted if I delete my account", but a seller can't delete their account in the app (a vendor's deletion request is refused and sent to support), so today it is removed only when support deletes it; the wording is open with counsel (ToDo). The number is never asked for or stored, and `vendor_documents_detail_check` refuses an Aadhaar row not marked masked. Phase 11 limits admin reads of `vendor_documents` to super_admin, vendor_ops and support.
- **Risk:** a seller can still upload an unmasked copy; the reviewer is told to check ("Masked copy; check that only the last 4 digits show"), but nothing detects it. Whether a private marketplace may *require* Aadhaar is a legal question (2018 Puttaswamy judgment).
- **Next:** counsel (ToDo.md, "Counsel: confirm collecting a masked Aadhaar at seller registration"); the branch was merged and deployed on 2026-10-02 at the user's instruction ("do this"), before counsel answered. If counsel says no, switching it off means making the Aadhaar row optional in `Onboarding.tsx` and `Kyc.tsx` and deleting the stored files.

### 2026-10-01 — Review of the SECURITY DEFINER functions signed-out callers can run — Severity: Low
- **Asked for:** Andy, 2026-10-01 ("check … and fix if needed"), closing the 2026-09-30 suspected flag.
- **Method:** the live catalog (`pg_proc`, `has_function_privilege('anon', …)`), each body read, the policies that
  call each helper counted (`pg_policy`), and the app's callers found with a search of both repos.
- **The 34 functions, by kind:**
  - **11 trigger or event-trigger functions** (`check_message_blocklist`, `check_message_flag_patterns`,
    `create_certificate_order`, `guard_ad_activation`, `log_ad_submission`, `sync_product_rating`,
    `sync_vendor_rating`, `sync_video_likes_count`, `vendor_contracts_skip_duplicate_version`,
    `vendor_documents_guard_review_columns`, `rls_auto_enable`). No client can call them, and a trigger fires
    without an EXECUTE check, so the grant only put them on the list. **Revoked** by
    `20261001113147_revoke_trigger_function_execute.sql`. Rehearsed first: a signed-in buyer's video like still fired
    `sync_video_likes_count` (likes 1 → 2), a signed-out direct call got 42501, then rolled back.
  - **7 policy helpers** (`account_is_active`, `account_not_deleted`, `admin_role`, `is_admin`,
    `is_conversation_member`, `owns_product`, `owns_rfq`). **Kept.** Postgres runs a policy's functions as the
    querying role: 8 policies written `TO public` call `account_is_active` and 40 call `account_not_deleted`, so a
    revoke would break signed-out reads (for example `video_likes_owner`). For a signed-out caller five answer about
    the caller (false or null). The two account helpers say whether a given account is active or deleted, which
    anyone can already read from `profiles.account_status` (`profiles_select` is `USING (true)`).
  - **6 public read paths** (`active_ads`, `match_videos`, `related_products`, `search_products`,
    `search_suggestions`, `support_status`). **Kept**: signed-out browsing needs them. They return live rows only.
    `match_count` is unbounded, so a caller can ask for every live row at once: cheap to cap later, and public data.
  - **6 signed-out writes by design** (`ad_impression`, `ad_click`, `csp_report_ingest`, `log_engagement_event`,
    `increment_product_view`, `increment_video_view`), plus `increment_product_enquiry`. **Kept.** `ad_impression`
    is capped per session and throttled, `csp_report_ingest` caps its rows, and `log_engagement_event` records
    failures (MPF-23). The four counters have no limit: **new Open flag, 2026-10-01**.
  - **3 signed-in functions** (`get_vendor_plan`, `ad_category_benchmarks`, `submit_report`). **Kept.** For a
    signed-out caller the first two return null (they answer only for the caller's own vendor id, or an admin) and
    `submit_report` refuses non-members. Revoking would turn a null into an error for any caller that runs before
    sign-in settles, for no gain.
- **Not related to admin-completion Phase 11**, which narrows admin SELECT on six tables.

### 2026-09-30 — Help & Support planning session: three findings — Severity: Medium / Medium / unknown (suspected)
- **Found:** during Stage 1 of the Help planning session (verifying the Help audit report). Read-only: no code or data
  was changed. The plan that fixes the first two is `documentation/help-feature-plan.md`.
- **1. The fraud form discards reports** (`src/pages/ReportFraud.tsx`).
  - It asks for the reporter's name, email and phone, the suspect number, a city and a description.
  - Submit only shows "Report submitted. Our team will review it within 48 hours." (`:82`). Nothing is stored or sent.
  - The "attach" box toggles a boolean and never reads a file (`:67`).
  - It is linked from the signed-out home page footer (`Landing.tsx:524`), `/seller` and vendor onboarding.
  - Risk: a fraud victim believes they reported and waits for a review that never comes.
  - Fix: P1 replaces it with a prefilled `mailto:` and drops the 48-hour line; P3 builds a stored report reviewed in
    a restricted Cosora-Admin queue.
- **2. Support chat without the monitoring notice, and invented staff.**
  - `ChatModal` in `Help.tsx` (opened by "Contact Us" and "Start Live Chat") has no `CHAT_MONITORING_NOTICE`.
  - It shows an agent "Abdul" and a two-second "typing" indicator, and never replies.
  - `SupportChat.tsx` (`/profile/help/chat`) shows the notice, but replies on a timer from a canned list and shows
    "Online" and read ticks.
  - Neither sends anything anywhere.
  - Risk: a legal requirement is missing, and users are misled about being helped.
  - Fix: P1 removes both chats; P3 builds a real chat with the notice.
- **3. Suspected: `anon` can execute 33 SECURITY DEFINER functions in `public`.**
  - Supabase's default PUBLIC EXECUTE grant was left on them (the same pattern as the 2026-09-13 ad-helper flag).
  - Checked: `submit_report` refuses callers who aren't in the conversation, so it is safe.
  - Not checked: the other 32. Some are meant to be public.
  - Next step: list them, and revoke from `public` and `anon` where a function isn't meant for signed-out callers.
    This probably belongs with admin-completion Phase 11.

### 2026-09-29 — Discount codes: what stops a vendor pricing their own order — Severity: n/a (design, admin completion Phase 10)
- **The browser never sends a discount or an amount**, only a code. The payment functions price the order,
  and the database decides the discount (`admin.discount_evaluate`).
- **The four RPCs that hold and spend uses are service-role only** (`discount_check`, `_reserve`, `_confirm`,
  `_release`): revoked from public, anon and authenticated, confirmed with `has_function_privilege`, and
  absent from the advisors' anon/authenticated lists. The three tables are in the admin schema with no
  client privileges.
- **Guessing:** ten unknown codes in an hour lock that vendor out of every code for the rest of the hour,
  in the quote and at checkout. A lockout is per vendor account; account creation is OTP-gated.
- **Races:** the last use is taken under the code's row lock; checked with real concurrent requests
  (`scripts/discount-race-check.sql`).
- **₹0 orders** have no signature to check, so fulfilment requires the caller's own order, a stored amount
  of 0 and a redemption that confirms (`free: true` only for `free_` ids).
- **Admin edits:** super_admin and finance_admin only, in the database; a used code's meaning can't change;
  both tables in the Admin Log.
- **Still open (not changed here):** the 2026-09-12 flag. Checkouts run in demo mode because the Razorpay
  keys aren't set, so a vendor activates a plan or submits ads without paying, code or not.

### 2026-09-29 — Self-reviews and forged seller replies — Severity: Medium (fixed the same day)
- **Found:** while auditing the reviews pipeline for Mitra.
  - The insert policies on `reviews` and `product_reviews` checked only `buyer_id = auth.uid()`. A seller could toggle to the buyer side and 5-star their own store or products, and `sync_vendor_rating()` would publish the result. None of the 20 live reviews is a self-review.
  - `reviews_update_own` let a review's author set `reply_body`, so a buyer could put words in the seller's mouth under "Reply from …".
- **Fixed:** `guard_review_write()`, SECURITY DEFINER and not executable by clients, runs BEFORE INSERT/UPDATE on both tables:
  - it refuses a self-review with 42501;
  - it fixes a review's author and subject;
  - it keeps the reply columns unless `reply_to_review` / `reply_to_product_review` set the transaction-local `cosora.review_reply`.
  - Both RPCs are now authenticated-only (they were PUBLIC and anon), and they refuse suspended accounts.
  - Verified by 14 rolled-back SQL cases and `tests/reviews-pipeline.spec.ts`. See changelog 2026-09-29.
- **Left open:** `reviewer_name` is still client-supplied (Open Flags).

### 2026-09-28 — Microsoft Clarity on the buyer site (admin completion Phase 8) — Severity: Low (dormant until configured)
- What was done: Mitra chose "native dashboard + install Clarity". `src/lib/analytics/clarity.ts`
  adds Clarity's tag only in a production build with `VITE_CLARITY_PROJECT_ID` set, after the
  page's load event, and never identifies anyone.
  - Masked in the browser, so never uploaded: 32 routes wrapped in `<ClarityMask>` (sign-in and
    sign-up, chats, onboarding and KYC, profile and settings, requirements, quotes, leads,
    billing, notifications, fraud reports), every dialog, alert dialog, drawer and sheet, the
    vendor page's revealed phone number and Help's delete-account card. Clarity also masks every
    input box in all modes.
- Risks logged (two new Open rows):
  - The script itself can read any page it runs on. Masking limits uploads, not access. No CSP
    limits scripts on the buyer site.
  - Nothing asks for consent before recording; the Terms notice only describes it. Legal review
    is pending (`ToDo.md`).
- Not a risk: the id is not a secret (it's in the tag URL), and the admin panel only links to
  Clarity's dashboard, which needs a Microsoft sign-in.
- Related changelog entry: 2026-09-28 (Phase 8: live activity and Clarity).

### 2026-09-28 — Vendor private fields, Phase 4a: readers first — Severity: High (open until Phase 4b)
- What was done: the fix for the 2026-09-27 Open row, first half. Nothing was revoked yet (the
  MPF-19 order: readers and code first, then the revoke).
  - `my_vendor_private()`: the vendor's own eight fields.
  - `call_vendor_contact(vendor)`: phone and WhatsApp for a signed-in account.
    - callGate's three rules are enforced in the database, and a refusal is 42501 with the reason
      code.
    - **Anti-harvesting:** at most 30 different vendors an hour and 100 a day per account.
      Concurrent calls are serialised per caller with an advisory lock, and the ledger
      (`admin.vendor_contact_reveals`) has no client grants.
    - Nothing is revealed on page load, only when the buyer asks.
  - `admin_vendor_private(ids)`: super_admin, vendor_ops, support and finance_admin only.
  - `has_phone` / `has_whatsapp`: public flags that say a number exists.
  - Both apps now read the eight fields only through these. `select("*")` on `vendor_profiles`
    is gone from both apps' `src/` and from the specs.
- Verified: `scripts/admin-completion/07_vendor_contact.sql` 25/25 as expected. No function, view
  or policy reads the columns as the caller, so 4b affects direct table reads only.
- Found on the way:
  - The Admin Log copies the fields for admin actions (new Open row, Low).
  - `catalog_embedding` (1,536 numbers per vendor) is readable signed out. No client reads it, so
    4b will leave it out of the grant.
- Status: Fixed 2026-09-28 by Phase 4b (`20260928042152`), after the rehearsal caught that the
  app's upserts would be refused and `writeOwnVendorRow()` shipped first.
- Related changelog entries: 2026-09-28 (Phase 4a; before Phase 4b; Phase 4b).

### 2026-09-27 — Admin writes admitted every admin role, and moderation could be bypassed — Severity: High (fixed the same day)
- What was found:
  - The admin panel's `roles.ts` is UX only, and the database didn't match it for writes. RLS write policies admitted any active admin (`is_admin()`), so any admin role could:
    - reprice or delete plans;
    - delete any profile;
    - edit any quote or Video Closeup;
    - rewrite KYC review fields;
    - insert, update or delete analytics events.
  - `guard_ad_activation` let any admin switch a campaign on with a plain UPDATE, skipping the review RPCs and `admin.ad_review_log`.
  - Product moderators could edit a listing's content while approving it, and reject with a blank reason.
  - vendor_ops could extend a plan (trust seal and search boost).
  - Vendors could set their own ad counters.
  - Support could suspend super admins and itself.
  - A match-everything chat pattern was accepted.
  - The dispatch RPC checked the address before the role.
  - The admin roster (emails) was readable by every admin role.
- Where: the policies and functions listed in the Fixed rows above (2026-09-27).
- How it was discovered:
  - the admin-panel research pass of 2026-09-26/27, re-checked live;
  - a baseline run of the harnesses under `scripts/admin-completion/`, which also found the `profiles` DELETE, `engagement_events`, moderator-edit and vendor-counter gaps.
- Risk: a low-privilege admin account (or a stolen session) could change prices, delete accounts, fake verification, and alter what buyers see and what vendors paid for, with no review trail on the ad path.
- Fix applied: migrations `20260927145549`, `20260927150304`, `20260927150657`, `20260927150904` (admin completion, Phase 1). Each was rehearsed in a rolled-back transaction, and each harness was run before, in the rehearsal and live. Harness `04` confirms 12 ordinary app paths still work.
- Status: Fixed. Admin **reads** are narrowed in Phase 11.
- Related changelog entry: 2026-09-27 (admin completion, Phase 1: database write hardening).

### 2026-09-27 — Dummy OTP switched on: any 6 digits sign in as any phone number — Severity: High (accepted for now)
- What was found: Nothing new was discovered. This is a deliberate change that opens a hole.
  Mitra (2026-09-27): "just typing any otp for now should let me log in", and asked for it to
  be logged here. No SMS can be sent yet, so the parked `otp-dev-verify` edge function was
  hardened and deployed, and `src/lib/auth/otp.ts` uses it whenever Supabase refuses to send
  an SMS. Any 6 digits return a real session for the typed number.
- Where: `supabase/functions/otp-dev-verify/index.ts` (deployed 2026-09-27, version 1, JWT
  gate on); `src/lib/auth/otp.ts` (`sendOtp` returns `test_mode`, `verifyOtp` calls
  `verifyDummyOtp`); `src/pages/OtpVerify.tsx` (the "Test mode" notice).
- How it was discovered: requested by Mitra, after the code screen stopped everyone at "No
  code was sent".
- Risk / impact if left unaddressed:
  - **Anyone can be anyone with a phone account.** Typing a number signs in as that number's
    account, so a phone account has no protection at all. Whoever knows or guesses the number
    can read its chats, quotes and requirements, and act as it.
  - **Unlimited accounts.** A script can create an account per number, with no rate limit or
    CAPTCHA, and post requirements or messages from them.
  - **Squatted numbers carry over.** The accounts are created with `auth.users.phone` set, so
    they are the same accounts real SMS sign-in will open later. Someone who signed in as a
    number now still holds a refresh token then.
  - The anon key is public, so the JWT gate only turns away callers who lack it.
- What limits it:
  - It signs in only to accounts it created. They carry `app_metadata.created_by =
    "otp-dev-verify"`, which users can't write. A Google or email account with the same
    number is refused (`phone_exists`), and so is an email signup that claimed the
    `p<digits>@phone.cosora.invalid` address first.
  - It never signs in to an admin. `admin_status_of()` must answer `is_admin = false`, and any
    failure refuses. The parked version read `profiles.is_admin`, which was dropped on
    2026-09-22, so its query would have errored and the check would have been skipped (fail
    open).
  - New accounts take only `full_name`, `phone`, `active_role` and `brand_name` from the
    request, and `handle_new_user()` limits `active_role` to buyer or seller.
  - No email is sent: the magic-link token is generated and redeemed inside the function.
  - The code screen says no SMS was sent and that any 6 digits work. There is no timer and no
    "code sent".
- Tested:
  - Against the deployed function: a new number got a session and a tagged account; the same
    number with another code got the same account; 5 digits and a number without `+` were
    refused; an `is_admin` key in the signup data was dropped.
  - `admin_status_of()` answers true for demo-admin and false for the probe account.
  - Not staged live: the untagged-account and number-on-another-account refusals, which need
    direct `auth.users` edits that the session's safety check blocked; and an admin-number
    refusal end to end, which would write test rows to the admin audit log.
- Fix applied (or recommended fix):
  - Applied: the limits above.
  - Not applied, because each would stop the dummy OTP working on the live site: off by
    default, refusing the production project, a number allowlist, a secret header, and CORS
    limited to the app.
  - To switch it off at once: set the secret `OTP_DEV_BYPASS=off` (Supabase → Edge Functions →
    Secrets). The app goes back to "No code was sent".
  - Before real users sign up by phone, or on the day SMS delivery works: switch it off and
    delete the function. Then review the accounts with `created_by = otp-dev-verify`, and sign
    them out or delete them.
- Status: Open (accepted risk, on Mitra's instruction, 2026-09-27)
- Related changelog entry: 2026-09-27 "dummy OTP signs in" in documentation/changelog.md
### 2026-09-23 — Every user's email and phone readable with the public anon key — Severity: High (fixed; the signed-in half closed 2026-09-24)
- What was found: `profiles_select` is `USING (true)`, and anon and authenticated held
  table-wide SELECT, so `email` and `phone` were readable by anyone with the anon key, which
  ships in the app bundle.
- Where: `public.profiles`, columns `email` and `phone`.
- How it was discovered: My Profile Phase 2 recon (account deletion), with two count-only HTTP
  requests. It was logged then in the Open table. Re-proven at the start of Phase 11, before any
  change: `select=id&email=not.is.null` → `0-0/20`, and the same for `phone` → `0-0/7`.
- Risk / impact if left unaddressed: a complete, unauthenticated list of every user's email
  and phone. Open RFQs are readable by any signed-in user, so any RFQ also led to its buyer's
  contact details.
- Fix applied: migration `20260923171821_profiles_contact_columns_private.sql`.
  - It revokes table SELECT and grants column SELECT on the 7 other columns to anon and
    authenticated. Names, avatars, roles and `account_status` stay readable, as the app needs.
  - Four SECURITY DEFINER readers, with `search_path = ''` and EXECUTE for authenticated only:
    `my_contact_info()`, `call_buyer_contact(buyer)`, `admin_profile_search(term, limit)` and
    `admin_profile_emails(ids)`.
  - `call_buyer_contact()` moves the vendor→buyer phone read into the database, with the RFQ
    relationship (the caller has quoted on one of the buyer's RFQs) and callGate's rules:
    caller suspended, target suspended, chat under review. A refusal is a 42501 whose message
    is the reason code.
  - Callers moved: in the buyer app `AuthContext`, `fetchProfileFull()`, the data export and
    `useCallBuyer()`; in Cosora-Admin the Accounts search, Chats search, chat participants and
    suspension-history actors, plus one admin test script.
  - It was rehearsed rolled back first, with 18 behaviour checks as anon, demo-buyer,
    demo-vendor and an admin. The migration self-asserts the grants.
- Verification: the two proof requests → HTTP 401, 42501, no `Content-Range`, no rows. The
  script and spec results are in the Fixed row.
- **Incident during the fix:** the migration went live before the new front-end code. Both
  production front ends (`cosora.in`, `cosora-admin.vercel.app`) still select the columns
  directly as a signed-in user, so profile loading and the admin searches broke. In that
  window, a profile edit on `cosora.in` could also have saved blanks over the user's name,
  email, phone and photo, because the old edit form seeded itself from the refused read. On
  Mitra's decision, `20260923174653` granted the two columns back to **authenticated only**.
  Signed out stayed closed. The grant stood until both deploys, and `20260923190354` revoked
  it on 2026-09-24 (MPF-19).
- Lesson: revoking a column that clients read is a two-step change. Ship the new readers and
  the code, deploy, check the live bundles, and only then revoke.
- Status: Fixed. Signed out since 2026-09-23 (Phase 11); signed in since 2026-09-24, when
  `20260923190354` revoked the interim grant after both deploys (MPF-19).

### 2026-09-23 — A vendor can mark their own quote accepted — Severity: Low
- What was found: `quotes_update` admits `vendor_id = auth.uid()` with no column guard, so a
  vendor can set their own quote's `status` to anything, including `accepted`.
- Where: `quotes_update` on `public.quotes`. Accepted quotes are read by the buyer's quote
  list and by the vendor's acceptance rate and Total Order Value (`vendorAnalytics.ts`,
  `Quotes.tsx`).
- How it was discovered: Phase 11, while choosing the relationship rule for
  `call_buyer_contact()`. A rolled-back probe as demo-vendor updated 1 row to `accepted`.
- Risk / impact if left unaddressed: a vendor can fake a buyer's acceptance, which the buyer
  then sees in their list, and inflate their own acceptance rate and Total Order Value. It
  gates nothing else today: `call_buyer_contact()` ignores quote status for this reason.
- Recommended fix: a trigger letting only the RFQ owner or an admin change `status`, while the
  vendor edits only price, MOQ, lead time and comment.
- Status: Fixed 2026-09-25 (`20260925173024`). Detail: `myprofileflags-fixed.md` → MPF-18.

### 2026-09-23 — New `faqs` table exposed which admin wrote each FAQ — Severity: Low (fixed the same phase)
- What was found: Phase 9's migration `20260923144549` granted SELECT on the whole of
  `public.faqs` to anon and authenticated. The RLS policy limits the rows to active ones, not
  the columns, so `created_by` was readable without signing in.
- Where: `public.faqs`, column `created_by` (→ `profiles.id`), set by `admin_faq_add()` to
  the calling admin.
- How it was discovered: while documenting Phase 9. A rolled-back probe as anon read
  `created_by` on all 17 rows. All 17 were seeded rows with a null `created_by`, and the
  test rows that carried demo-admin's id had already been deleted, so no admin id was ever
  exposed.
- Risk / impact if left unaddressed: every FAQ an admin adds would carry their profile id.
  Profiles are readable signed out (the open High flag on `profiles_select`, MPF-3), so the
  id resolves to a name, email and phone: a public list of who holds super_admin, which is
  a ready-made target list for phishing.
- Fix applied: migration `20260923150408_faqs_hide_created_by_from_clients.sql`.
  - Clients get column SELECT on every column except `created_by`. It was rehearsed
    rolled-back against live first. Its self-check asserts the column is unreadable, the
    content columns are readable, and there is no write grant, for both roles.
  - After: over HTTP as anon, the app's exact query → 200 with 12 rows, `select=created_by`
    → 42501, and `select=*` → 42501. No client uses `*`.
  - The admin still sees creators: `admin_faq_list()` is SECURITY DEFINER, so column grants
    don't apply to it.
  - The spec now asserts 42501 on `created_by` for anon and demo-buyer.
- Lesson for new public tables: table-wide SELECT plus a row policy still exposes every
  column. Grant columns when a row carries who wrote it.

### 2026-09-23 — Buyer-written `calls` rows feed vendor analytics unchecked — Severity: Low
- What was found: the only write check on `public.calls` is `buyer_id = auth.uid()`. Every
  other column is the client's to choose: `vendor_id` (any profile), `created_at`,
  `product_context` and `direction` within its CHECK list. `calls_write` (FOR ALL) also
  admits UPDATE and DELETE of the buyer's own rows. Nothing checks `account_is_active()`.
- Where: `calls_insert`, `calls_write`; read by `callAnalytics.ts` (`useVendorCalls`) and
  `vendorAnalytics.ts`.
- How it was discovered: Phase 1 of the profile-stats work read the `calls` policies before
  counting. The SELECT side is why the Calls stat filters `buyer_id` (see `claude.md`,
  "A 'my N' count filters on the owner column").
- Risk / impact if left unaddressed: the vendor's call analytics (count, trend, today, top
  contexts) can be inflated, backdated or erased by any signed-in buyer with a script. A
  suspended buyer can keep logging calls. The profile stat can also be inflated, but only
  for the buyer themselves. Not exercised live, so this is suspected, not proven.
- Recommended fix: a SECURITY DEFINER `log_call()` as the only insert path (active account,
  vendor target, server-set `created_at` and `direction`, rate limit); no client
  UPDATE/DELETE on `calls`.
- Status: **Fixed 2026-09-23** (My Profile Phase 12), migration
  `20260923182259_calls_writes_only_through_log_call.sql`.
  - Proven first, in a rolled-back transaction as demo-buyer: a call dated 400 days ago with
    direction `missed` to demo-vendor was accepted; re-targeting it to another profile and
    re-dating it was accepted; deleting it was accepted.
  - The fix, as recommended: `log_call()` is the only insert path, and clients have no
    INSERT/UPDATE/DELETE/TRUNCATE on `calls`. `calls_insert` and `calls_write` are dropped, so a
    grant restored by mistake would still meet RLS with no write policy. The rate limit is the
    account-deletion idiom: a per-caller advisory lock, 60 seconds between calls to the same
    vendor, and caps of 5 per vendor per day and 30 per hour.
  - It also refuses calling yourself, so a vendor can't inflate their own count.
  - Verification is in the Fixed row and in `test.md`.
  - **Production:** the live `cosora.in` bundle still inserts directly. That insert is now
    refused, but the bundle ignores the result and dials anyway, so calls placed there aren't
    logged until the Phase 12 code is deployed (the same deploy as MPF-19).
    Deployed 2026-09-24: the live bundle calls `log_call()` and has no direct insert.
- Related changelog entry: 2026-09-23 "Profile Calls stat is real" and "Phase 12, MPF-2".
  Fuller context: `myprofileflags-fixed.md` → MPF-2.

### 2026-09-23 — Plan caps bypassable by concurrent requests — Severity: Medium (fixed the same day)
- What was found: `enforce_product_cap()` and `enforce_lead_cap()` count the vendor's rows
  and then decide, with nothing serializing two writes from the same vendor. Concurrent
  requests all count the same free slot.
- Where: both trigger functions (they fire on `products` and `quotes`).
- How it was discovered: Master Prompt 12 Part E asked for an advisory lock as insurance
  against a race that the 2026-09-16 probe had NOT observed. Before adding it, the race was
  tested properly: `scripts/cap-race-check.mjs` sent 10 simultaneous HTTP inserts, as separate
  transactions on separate connections, at a vendor with one free slot. That broke the product
  cap in 5/5 rounds (up to 5 accepted, 6/2 listings) and the lead cap in 4/5 (11/10). The
  earlier "PASS" came from inserts run one after another in a single SQL session.
- Risk / impact if left unaddressed: any vendor could exceed a paid limit (listings, monthly
  leads) with a trivial script, or by accident with a double-submit.
- Fix applied: migration `20260923082118`, a per-vendor `pg_advisory_xact_lock` before each
  count. After: exactly 1 accepted in every one of 20 rounds (10 and 20 concurrent). See the
  Fixed table and `technicalimplementation.md` → "Plan caps".

### 2026-09-23 — Load-test accounts made able to sign in; quotes accepted on closed RFQs — Severity: Medium / Low
- What was found: (1) All 370 `loadtest-*@cosora.test` users had NULL in four GoTrue string
  columns, so every sign-in failed with HTTP 500. Repairing them, as Master Prompt 12 Part D
  requires, turns 370 dormant rows into working production accounts that share one password.
  (2) `quotes_insert` admits any quote whose `vendor_id` is the caller's, whatever the RFQ's
  status or target.
- Where: `auth.users` (`loadtest-%@cosora.test`); the `quotes_insert` policy.
- How it was discovered: Master Prompt 12. (1) The Part D repair itself: four untouched
  accounts returned 500 before and 200 after. (2) The Part A live check: a quote on a
  targeted RFQ the buyer had just closed was accepted, while the vendor's own read of that
  RFQ returned 0 rows.
- Risk / impact if left unaddressed: (1) Anyone with the password can act as 120 vendors and
  250 buyers towards real users until cleanup. (2) Buyers can receive quotes on requests they
  closed. A cross-vendor quote needs an RFQ id the vendor cannot list.
- Fix applied (or recommended fix): (1) None yet, by design. Run the Part G cleanup script
  when testing is done, and rotate the password first if that is not soon. (2) None; this is a
  product decision (should a closed RFQ accept quotes?). If it should not, add
  `exists (select 1 from rfqs r where r.id = rfq_id and r.status = 'active' and (r.vendor_id
  is null or r.vendor_id = auth.uid()))` to the policy's WITH CHECK.
- **Update, same day:** (2) decided and fixed. Mitra: "closed RFQs should not receive any
  quotes". Implemented as a trigger rather than the WITH CHECK above, so the vendor gets a
  specific message and every role is covered (migration `20260923081708`). The cross-vendor
  case was proven exploitable before the fix. See the Fixed table.
- **Update, same day:** (1) closed. `scripts/loadtest-cleanup.sql` was run, dry run then
  commit, and deleted all 370 accounts with their identities and sessions. The shared
  password now signs in to nothing. See the Fixed table and the changelog entry "load-test
  population deleted".

### 2026-09-22 — Primary login moved to mobile + OTP with delivery stubbed: the risks to settle before go-live — Severity: Medium (High for option B, design-time)
- What was found: Mobile number + OTP was restored as the primary sign-in and signup (branch
  `auth/restore-mobile-otp`). All send/verify goes through `src/lib/auth/otp.ts`. No code
  can be delivered yet: the in-house OTP API is not integrated, and Supabase answers
  `phone_provider_disabled`. Nothing is exploitable today. What matters is what must be true on
  the day delivery is switched on.
- Where: `src/lib/auth/otp.ts`, `src/pages/Login.tsx`, `src/pages/Register.tsx`,
  `src/pages/OtpVerify.tsx`; Supabase Auth phone and hook settings; the future `otp-verify`
  edge function if option (B) is chosen.
- How it was discovered: designing the integration seam for the restore-mobile-OTP brief
  (2026-09-22).
- Risk / impact if left unaddressed:
  - **SMS pumping / toll fraud:** the send endpoint is unauthenticated by nature, so without
    limits anyone can make the platform pay to text arbitrary numbers.
  - **Code brute force:** 6 digits is 10^6, trivial without an attempt cap.
  - **(B) only:** a session-minting edge function that trusts its caller would be a full
    authentication bypass.
  - **Client-supplied metadata:** the signup data rides on the OTP request from the browser.
    `handle_new_user()` whitelists `active_role` to buyer/seller, and admin status is not
    settable from metadata at all. Since Phase 5c (2026-09-22) `profiles` has no admin column;
    admin identity is only `admin.admin_users`, written only by the admin_* RPCs or as postgres.
    That must stay true on any new path.
- Fix applied (or recommended fix):
  - Nothing to fix yet.
  - Before go-live: per-number and per-IP send limits, a verify-attempt cap with lockout, short
    code expiry, and ideally a CAPTCHA on send.
  - Prefer option (A), Supabase's Send SMS hook, which keeps generation, verification and
    session issuance inside Supabase.
  - If (B): verify server-to-server, keep the secret server-side, make codes single-use and
    bound to the E.164 number, and create users without client control of privileged columns.
- Status: Open (monitoring until integration)
- Related changelog entry: 2026-09-22 "Auth · mobile number + OTP restored as the primary
  login" in documentation/changelog.md

### 2026-09-11 — Super-admin demo credential shipped in the production bundle — Severity: Critical
- What was found: `DEMO_ACCOUNTS` in `src/contexts/AuthContext.tsx` is a module-level export
  holding the email and the shared demo password for `demo-buyer`, `demo-vendor` and
  **`demo-admin@cosora.dev`, which is a `super_admin`** on the live project. `DevAccountSwitcher`
  correctly renders nothing in production (`if (!import.meta.env.DEV) return null`), but the
  constant it reads is not dev-gated, so the literal ships in the bundle whether or not the
  button renders.
- Where: `src/contexts/AuthContext.tsx` (the constant). The same password is also hardcoded in
  16 other tracked files under `scripts/` and `tests/` (`git grep` on HEAD, 2026-09-11). The
  repository `abhishekmitraaa/textile-spark-net` is public. The password has been in the
  repository since 2026-07-05 (`2ac5be8`).
- How it was discovered: Master Prompt 7 (buyer-trust thread), Phase 5 — the Bunny spec signs
  in as demo-admin. Confirmed in a local production build (`dist/assets/index-*.js`) AND on the
  live deployment: the bundle served by `textile-spark-net.vercel.app` on 2026-09-11
  (`/assets/index-DGTU6TCp.js`) contains the admin email and password as a string literal.
- Risk / impact: anyone who opens devtools on the production site, or reads the public repo,
  can sign in to Cosora-Admin as a super_admin — suspend accounts, approve or reject KYC and
  content, open every vendor's KYC scans through signed URLs (`business_docs_owner_select`
  admits `is_admin()`), and read admin-only tables. Removing the literal from the bundle does
  NOT undo the exposure: it is in public git history and in every bundle already deployed.
- Fix applied (2026-09-11, Master Prompt 8, Phase 1), in the order recommended above:
  1. **Rotation, first, before any code.** A new random password per account was generated
     and bcrypt-hashed locally; only the hash was sent to the database
     (`auth.users.encrypted_password`), so no new value appears in any tool log or file but
     the gitignored `.env`. In the same transaction every `auth.sessions` row was deleted and
     every `auth.refresh_tokens` row revoked, because a password change alone does not end a
     session an attacker may already hold (demo-admin had 1 live session and 1 unrevoked
     refresh token at the time). Accounts: demo-admin, and — on Mitra's decision —
     demo-buyer and demo-vendor. Also rotated, because their passwords were in the same
     public repo: `zz-mp4-vendor`, `zz-mp5-link` and the three `zz-test-vendor-*` accounts.
     Verified with a password grant against `/auth/v1/token`: each old password now returns
     HTTP 400 `invalid_credentials`; each new one returns 200.
  2. **demo-admin keeps `super_admin`** — Mitra's decision, asked rather than assumed. Its
     password is now a secret held only in `.env`.
  3. **No build can contain a demo password.** `vite.config.ts` defines `__DEMO_PASSWORDS__`
     from `.env` only when `command === "serve"`; every build, including `build:dev`, gets
     `null`, and `DEMO_ACCOUNTS` is `null` without it. Verified: after `npm run build`, no
     file in `dist/` contains the old password, any new one, or even the demo-admin email.
  4. **Every test credential comes from the environment.** `scripts/lib/test-credentials.mjs`
     in both repos (process env first, then `.env`); names in `.env.example`; CI maps them
     from repository secrets. Scripts call `credential()`, which throws with the variable's
     name; specs use `optionalCredential()` plus `test.skip`, the pattern
     `mp7-admin-vendor-panels.spec.ts` introduced. Beyond the 17 files counted above, the
     sweep found the throwaway-vendor password in 7 more textile-spark-net files (one of them
     a tracked handoff file under `screenshots/`, written by `vendor-signup.spec.ts`, which
     no longer writes it), and the rlstest/chatfx fixture password in 13 Cosora-Admin files,
     including the two seed scripts that create admin logins. The seeds now read
     `current_setting('cosora.fixture_password')` and abort if it is unset. No fixture
     account exists today, so nothing needed rotating there. Verified: `git grep -lF` for
     each of the three old values returns 0 files in both repositories.
- Still true, and not fixable: the old passwords remain in public git history and in
  previously deployed bundles. Rotation is what makes them worthless. CI secrets must be
  created in GitHub by a human; until they are, the specs that need them skip.
- Status: Fixed 2026-09-11
- Related changelog entries: 2026-09-11 (Master Prompt 7, buyer-trust thread · security finding);
  2026-09-11 (Master Prompt 8 · Phase 1)

### 2026-09-11 — A vendor could set its own review count and star rating — Severity: Medium
- What was found: `vendor_profiles.reviews_count` and `rating_avg` are what buyers see as a
  supplier's reputation (vendor page, New Arrivals tiles, RFQ vendor cards). `vprofiles_update`
  admits `id = auth.uid()`, and `enforce_vendor_profile_admin_fields()` guarded only
  `is_verified`, so a vendor could write both numbers directly.
- Where: `vendor_profiles` RLS + `enforce_vendor_profile_admin_fields()`.
- How it was discovered: Master Prompt 8, Phase 2, while making the vendor aggregates truthful.
  Proven, not inferred: signed in as demo-vendor through the anon key, an update setting its
  own `reviews_count` 5 → 10004 and `rating_avg` → 5 was ACCEPTED; reverted immediately.
- Risk / impact: any vendor could claim thousands of reviews and a 5.0 rating.
- Fix applied: migration `20260911120000_vendor_review_aggregates_truthful.sql`. The trigger
  forces both to 0 on a signed-in INSERT and raises `42501` on a signed-in UPDATE that changes
  either. `sync_vendor_rating()` is SECURITY DEFINER, so it runs as the owner and stays the
  only writer. Verified after applying: the vendor's self-write → `REFUSED 42501`; a
  super_admin's write → `REFUSED 42501`; an ordinary vendor profile update → ok; a buyer
  editing their own review still moves the aggregate (4.4 → 3.8 → 4.4 on revert).
- Status: Fixed 2026-09-11
- Related changelog entry: 2026-09-11 (Master Prompt 8 · Phase 2)

### 2026-09-11 — Product-level counters are vendor-writable and have no real source — Severity: Low
- What was found: `products.rating_avg`, `reviews_count` and `sold_count` have no writer and
  no source (`reviews` has no `product_id`; there is no orders table), and `products_update`
  admits `vendor_id = auth.uid()` with no guard on these columns.
- Where: `products` RLS; read by `src/lib/queries/products.ts` for listing cards.
- How it was discovered: Master Prompt 8, Phase 2, next to the vendor-level fix above.
- Risk / impact: the cards already show seeded values (Mitra chose to keep them for now),
  and a vendor could also raise its own. Guarding them before they are computed from
  something real would only freeze the seed values.
- Fix applied: `rating_avg` and `reviews_count` are written by `sync_product_rating()` from `product_reviews`, and
  `products_server_columns_guard()` keeps a browser from setting any of the three. On 2026-12-07 (Mitra, "remove them
  now") migration `20261207110000` replaced the 22 seeded ratings with what each listing's reviews give (0 / 0 without
  reviews; cards then show none). `sold_count` stays seeded and is shown and ranked nowhere.
- Status: Fixed 2026-12-07
- Related changelog entry: 2026-09-11 (Master Prompt 8 · Phase 2); 2026-12-07

### 2026-09-11 — Public vendor profile invents a vendor's missing identity and contact details — Severity: Medium
- What was found: on `/vendor/:id`, every empty field on a REAL vendor falls back to a
  hardcoded demo value. The fallbacks cover the Company MD / owner name, phone, email,
  website and a Gwalior street address in the contact card, plus a GSTIN and PAN in "Detailed
  information", an About paragraph and a stock banner. A buyer can call a phone number, or
  trust a GSTIN, that belongs to no one on the platform.
- Where: `src/pages/VendorProfile.tsx` — `detailRows`, `detailRowsResolved`, `contactRows`,
  `contactAddress`, `aboutText`, `websiteValue`, `bannerSrc`.
- How it was discovered: Master Prompt 8, Phase 2, while removing the same page's invented
  rating fallback.
- Risk / impact: misattributed contact details and fabricated tax identifiers on a real
  business's public page.
- Fix applied: none — Mitra chose to log it for a later round. The fix is to render "Not
  provided" or omit the row, as `/product/:id` already does.
- Status: Open
- Related changelog entry: 2026-09-11 (Master Prompt 8 · Phase 2)

### 2026-09-22 — Privileged writers could still set vendor review numbers — Severity: Medium
- What was found: Master Prompt 8 made `vendor_profiles.rating_avg` / `reviews_count`
  truthful and refused signed-in writes, but `enforce_vendor_profile_admin_fields()` began
  with `if current_user <> 'authenticated' then return new; end if;`. Any service_role,
  postgres or migration insert could therefore set any number. On 2026-09-16 17:36:02 UTC a
  load-test batch did: 120 "[LOADTEST] Vendor Co N" rows, 118 of them with
  `reviews_count = N` (1–49) and a rating of 3.0–4.9, against 0 rows in `reviews`.
- Where: `enforce_vendor_profile_admin_fields()`; the batch came from the Master Prompt 11
  thread (its commit `08a0550` uses `loadtest-vendor-3@cosora.test`). No script in either
  repository creates it.
- How it was discovered: Mitra's Master Prompt 9 re-audit, 2026-09-22 —
  `total 130, mismatched 118` on the prompt's own query.
- Risk / impact: the one-writer rule held only for app users. Any seed, load test or future
  admin tool running with privileges could hand vendors a reputation they never earned.
- Fix applied: migration `20260922200000_vendor_review_aggregates_single_writer.sql`. On
  INSERT, from any role, both columns are computed from `reviews`, whatever the payload says.
  On UPDATE, from any role, changing either raises `42501` unless the transaction-local
  setting `cosora.review_aggregate_sync` is `'on'`. `sync_vendor_rating()` sets it around its
  own UPDATE and clears it straight after; PostgREST gives clients no way to set it. A
  privileged session can set it deliberately; that is the documented escape hatch, and the
  migration's own recompute uses it. The badge and plan guards added on 2026-09-14
  (`20260914110000`) were carried over unchanged. Verified: mismatched 118 → 0. In a
  rolled-back probe as postgres: a direct UPDATE was refused `42501`; an INSERT claiming
  (999, 5.0) was stored as (0, 0.0); one real review gave (1, 4.0); the setting read `''`
  after the sync, and a direct UPDATE later in the same transaction was still refused.
  Signed in: a vendor's own count, badge date and plan were each refused `42501`; an ordinary
  profile edit worked; a buyer's review edit moved the aggregate 4.4 → 3.8 → 4.4.
- Status: Fixed 2026-09-22
- Related changelog entry: 2026-09-22 (Master Prompt 9, buyer-trust thread)

### 2026-09-22 — Load-test fixtures are live in the buyer catalogue — Severity: Medium
- What was found: 370 `loadtest-*@cosora.test` accounts (250 buyers, 120 sellers), created
  2026-09-16 17:35 UTC, with 120 "[LOADTEST] Vendor Co N" vendor profiles (40 of them
  `is_verified = true`) and 351 "[LOADTEST] …" products, all `live`. That is 351 of the 377
  live products a buyer can see.
- Where: `auth.users`, `profiles`, `vendor_profiles`, `products` (and, per `08a0550`, quotes
  on open RFQs that the anon key cannot see).
- How it was discovered: Master Prompt 9, tracing the 118 mismatched review counts.
- Risk / impact: buyers browse a catalogue that is 93% test listings, from vendors whose
  verified badge was never earned. The project's own precedent is to delete synthetic data
  after a load test and verify 0 remain (the 2026-09-10 scale run, `d3b5ccf` / `1a926ad`).
- Fix applied: none here. Mitra chose to leave the cleanup to the Master Prompt 11 thread that
  created the data (`08a0550`: "The other 369 are left for Part 3"). Only the review
  numbers were corrected (all 120 now read 0 / 0.0).
- **Update 2026-09-23:** removed. `scripts/loadtest-cleanup.sql` (written in Master Prompt 12
  Part G) was run, dry run then commit. The buyer catalogue is now the 26 real live listings.
  0 `[LOADTEST]` products, RFQs, quotes, vendors or ads remain, and every real-row count the
  script tracks is unchanged.
- Status: Closed 2026-09-23
- Related changelog entry: 2026-09-22 (Master Prompt 9, buyer-trust thread); 2026-09-23
  "load-test population deleted"

### YYYY-MM-DD — <short title> — Severity: Critical / High / Medium / Low
- What was found:
- Where (file / module / endpoint / dependency):
- How it was discovered:
- Risk / impact if left unaddressed:
- Fix applied (or recommended fix, if not yet fixed):
- Status: Open / Fixed / Accepted risk / Monitoring
- Related changelog entry: (link the dated entry in documentation/changelog.md, if any)

### 2026-09-11 — Unverified claim that image-search's per-IP key cannot be spoofed via x-forwarded-for — Severity: Low
- What was found: The 2026-09-10 session reported that on this project "the client IP can't be faked"
  via `x-forwarded-for`. That rested on ONE observation: a forged value `zz-xffprobe-…` was counted under
  the real address. The value was not a valid IP, so a gateway that simply discarded malformed entries
  would have produced the same result. Community reports on Supabase disagree. One describes a forged
  value arriving with the real IP appended AFTER it (forged value at position 0); another describes the
  header being overwritten. `image-search` keys its per-IP bucket on position 0 (`.split(",")[0]`).
  If a forged prefix could survive there, anyone could mint a fresh per-IP bucket on every request.
  The global and per-user buckets would still hold.
- Where (file / module / endpoint / dependency): `supabase/functions/image-search/index.ts`, the
  `const ip = …split(",")[0]` line before the `image_search_rate_check` call.
- How it was discovered: Raised as an open question in the brief for the 2026-09-11 session, and
  settled empirically on this deployment instead of from either report.
  - **Method:** a temporary build (v6) echoed its IP-related headers in response to a one-off nonce,
    returning before the limiter and before any OpenAI call. v7 removed it.
  - **Ground truth:** the client's real public IPv4 was confirmed by three independent outside services.
  - **Cases,** 3 requests each plus a curl repeat of (c): (a) no forged header; (b) a forged single
    IPv4; (c) a forged `a, b` pair; (d) a forged non-IP token; (e) a forged IPv6 address; (f) a forged
    `X-Real-IP` only.
  - **Observed, in all 19 requests:** the header that reached the function was exactly
    `<real>,<real>, <upstream proxy>`.
    - No forged value appeared in any position.
    - `X-Real-IP` was stripped entirely.
    - `cf-connecting-ip` carried the real address.
    - The trailing proxy address varied per request (`13.248.105.16`–`.46`).
- Risk / impact if left unaddressed: As tested, none. There is no bypass on this deployment. The real
  risk was the reverse. The textbook hardening ("use the last `x-forwarded-for` entry") would have keyed
  every caller on a shared, rotating proxy address. That would have throttled unrelated buyers together
  and made the per-IP budget meaningless.
- Fix applied: No code change to the parsing; `.split(",")[0]` is correct here. The comment next to it
  now records exactly what was tested and observed, replacing the generic "spoofable/not spoofable"
  wording, and warns against switching to the last entry. Deployed as v7. The probe branch is confirmed
  gone: the nonce now receives `400 no_image`. `claude.md` and `technicalimplementation.md` record the
  same finding with its limits: one date, one IPv4 client, observed platform behaviour, not a Supabase
  guarantee.
- Status: Fixed (question closed; re-open if the platform's proxy chain changes).
- Related changelog entry: `documentation/changelog.md`, 2026-09-11, "x-forwarded-for settled
  empirically on this deployment".

### 2026-09-11 — embed-query's per-IP key parses x-forwarded-for identically but was never probed — Severity: Low
- What was found: `supabase/functions/embed-query/index.ts` derives its per-IP rate-limit key with the
  same `(req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim()` that image-search uses, and
  passes it to `embed_query_rate_check`. The 2026-09-11 probe was run against `image-search` only.
- Where (file / module / endpoint / dependency): `supabase/functions/embed-query/index.ts` (the `ip`
  line before the `embed_query_rate_check` RPC).
- How it was discovered: Reading embed-query while settling the same question for image-search on
  2026-09-11. Not edited: embed-query was explicitly out of scope for that session.
- Risk / impact if left unaddressed: Probably none. Both functions sit behind the same Supabase edge,
  and the probe showed that edge rebuilding the header before function code runs, so embed-query very
  likely receives the same `<real>,<real>, <proxy>` shape. But it was not observed for embed-query
  itself. If a forged prefix could ever reach it, only embed-query's per-IP bucket would be bypassable.
  Its global 10,000/hour bucket still bounds spend, at ~$0.00002 per call.
- Fix applied (or recommended fix, if not yet fixed): Recommended, not applied. The next time
  `embed-query/index.ts` is touched, run the same probe against it: a temporary nonce-gated echo of
  `x-forwarded-for` / `x-real-ip` / `cf-connecting-ip`, cases (a)–(f) as in the entry above, then
  remove it. Keep `.split(",")[0]` if the result matches, and add the same precise comment. Do NOT
  switch to the last entry: on this deployment that is a rotating proxy address.
- Status: Open
- Related changelog entry: `documentation/changelog.md`, 2026-09-11, "x-forwarded-for settled
  empirically on this deployment".

### 2026-09-10 — image-search has no rate limit — Severity: Medium
- What was found: The `image-search` edge function made one billable OpenAI vision call (`gpt-4o-mini`)
  per request with no limit of any kind: no per-IP, per-user or global ceiling. Its only gate is
  `verify_jwt`, and the anon key that satisfies it ships in the client bundle, so in practice anyone
  could call it. Before 2026-09-10 the exposure was theoretical, because `OPENAI_API_KEY` was unset and
  every call returned `not_configured`. It became live the moment the key was added.
- Where (file / module / endpoint / dependency): `supabase/functions/image-search/index.ts`
  (`POST /functions/v1/image-search`).
- How it was discovered: Reported at the end of the previous 2026-09-10 session, which verified photo
  search end to end with the real key and, as out of scope, noted it as "callable by any holder of the
  public anon key … with no rate limit". It was left unfixed there on purpose. This session confirmed
  it against the deployed v4 source (no limiter call anywhere) before fixing it.
- Risk / impact if left unaddressed: Unbounded spend. A scripted loop could run up OpenAI charges at
  the rate the function can serve, limited only by OpenAI account limits. Every such call also ran a
  real catalogue search.
- Fix applied: New `public.image_search_rate_check()` (migration
  `20260910190000_image_search_rate_limit.sql`), a structural copy of the proven
  `embed_query_rate_check`. It uses a fixed-window UPSERT in the existing `embed_query_rate_limit`
  table under new `img:`-prefixed keys, so embed-query's keys and rows are untouched. There are three
  budgets, checked in order:
  - `img:global`: 300 per hour. This bounds total spend.
  - `img:ip:<addr>`: 10 per 10 minutes.
  - `img:user:<jwt sub>`: 10 per 10 minutes. This is the one bucket a caller cannot spoof.
  The function is SECURITY DEFINER, with EXECUTE revoked from `public, anon, authenticated` (both
  grants; verified with `has_function_privilege`) and granted to `service_role` only. `image-search` v5
  calls it on EVERY request that would reach OpenAI (there is no cache to exempt) and returns
  `{ error: "rate_limited" }` at 200. It fails OPEN if the RPC itself errors, so a limiter outage cannot
  take photo search down. `Search.tsx` shows a dedicated "Too many photo searches" toast for it.
  Verified live: the per-IP limit tripped on exactly the predicted call. The budgets were exercised in
  a self-rolling-back `DO` block at the database layer, and again through the real function and a real
  browser. `get_advisors(security)` showed no new findings.
- Residual risk (accepted, same trade-off as embed-query): the global bucket is shared, so one abuser
  burning 300 calls in an hour disables photo search for everyone until the window rolls. The
  alternative is an unbounded bill. Also observed: this project's gateway sets `x-forwarded-for` itself
  (a client-supplied value was ignored, measured 2026-09-10), so the per-IP bucket is harder to evade
  than the code comment assumes.
- Status: Fixed
- Related changelog entry: `documentation/changelog.md`, 2026-09-10, "Photo search now refuses
  non-product images and is rate limited".

### 2026-09-10 — No rejection path for non-product images — Severity: Low
- What was found: The vision prompt asked for a product query UNCONDITIONALLY, and nothing in the
  function could return "this is not a product photo". Any image produced a plausible garment
  description. A flat blue rectangle came back as "men blue denim jacket" and ran a real search.
  Separately, `Search.tsx` had one catch-all error branch, so every failure (including any future
  error code) showed "Couldn't recognise that image", which blames the photo.
- Where (file / module / endpoint / dependency): `supabase/functions/image-search/index.ts` (the
  prompt and the raw-string response parsing); `src/pages/Search.tsx` (`handleImageFile`).
- How it was discovered: Observed in the previous 2026-09-10 session's real-browser compression
  check. A generated transparent PNG was answered with a fabricated denim jacket, and it was reported
  there as out of scope. Re-confirmed this session from the deployed v4 source: there was no
  classification gate.
- Risk / impact if left unaddressed: An integrity problem rather than an exploitable hole. The
  platform silently presented fabricated matches as results for an irrelevant photo, which conflicts
  with the project rule "no fabricated data on the search surfaces". It also spent a vision call AND a
  catalogue search on input that should have been refused.
- Fix applied: The vision request now uses OpenAI Structured Outputs:
  `response_format` `json_schema` named `image_search_result`, `strict: true`, with required
  `is_apparel_or_textile: boolean` and `query: string | null`. The prompt tells the model to describe
  the item only when the photo clearly shows an apparel, fabric, trim, accessory or other
  textile/fashion product, and otherwise to return false/null ("do not guess"). A false verdict, a null
  query or a safety refusal returns `{ error: "no_match" }`. Unparseable output returns
  `bad_model_output`. `Search.tsx` now has an explicit branch per code, and anything unrecognised gets
  the generic "Image search unavailable" copy, never the recognition copy. Verified live:
  - the real garment fixture still returns a real query;
  - a generated solid-colour square returns `no_match`, and the browser shows "Couldn't recognise that
    image" without running a search;
  - an unknown code (mocked, since the live function cannot be made to produce one) shows the generic
    copy.
- Status: Fixed
- Related changelog entry: `documentation/changelog.md`, 2026-09-10, "Photo search now refuses
  non-product images and is rate limited".
- **2026-10-13 (built on `build/todo-batch-2026-10-13`, not applied):** S-6 is closed in the database as well as the forms: `trg_vendor_profiles_tax_ids` refuses an invalid or mismatched GSTIN or PAN on any browser write to `vendor_profiles`, and `/onboarding` checks them like `/subscription`. Two new surfaces were built closed: `admin.activity_views` and `admin.review_reports` have RLS on, no policies and no browser grants, and every function over them is refused to `anon`; the migrations' self-checks fail otherwise. One limit to know: `report_review()` lets any signed-in account file up to 10 reports a day, so a group of accounts could fill the queue; reports have no effect until a person decides them.
- **2026-10-13 (found by the automated commit review, fixed on the branch before any release; Low):** an off-site link through a recorded admin path. `admin_activity_record()` accepted any path starting with a slash, and Cosora-Admin's Activity tab rendered it as a link, so an admin could record a path beginning with two slashes and a super admin or manager clicking it would have left the panel. Only an admin could write the row and it needed a click, and no script could run from it. Fixed in both places: `admin.activity_path_ok()` in the table's CHECK and in the writer, and `isPanelPath()` in `AdminActivity.tsx`, which shows anything else as text. Harness case 16. Never reached production.
- **2026-10-13 (re-checked, still open, Low):** `BUNNY_API_KEY` is still rejected by Bunny Stream. `bunny-reconcile` as a super admin returns 502 `bunny_list_failed` with Bunny's 401. Listing and deleting Bunny videos can't work until the key is replaced; `bunny-upload-url`'s probe still passes because it only checks that the secrets exist. Also fixed on `build/todo-batch-2-2026-10-13`: the Bunny spec's cleanup removed its database row even when the provider delete had failed, which strands a paid asset with nothing pointing at it.
- **2026-10-13 (found by the automated commit review, fixed on the branch before any release; Low to Medium):** `search_ads()` as first written took the relevance cutoff from the caller and returned `matched_by`. It is callable signed out (ad rails render for visitors), so anyone could have (a) passed a wide cutoff and been served every eligible campaign as a semantic match, outside its category targeting, and (b) used the cutoff as an oracle for the distance between any cached search and any promoted product's embedding. Location targeting, status and standing were never affected: `is_ad_eligible()` ran first. Fixed: the rule is `admin.search_ads_ranked()` with no browser grants; `public.search_ads()` has no cutoff parameter and returns `active_ads()`'s columns only; the self-check fails if a public `search_ads` takes a distance or returns match details. Harness cases 10 to 12. Known and accepted, as with `search_products()`'s `embedding_used`: the ORDER of sponsored cards still reflects nearness, and whether a query has a cached embedding can be inferred. Never reached production.
- **2026-11-18 (branch `fix/leftovers-2026-11-18`, not yet applied):** the 2026-10-13 buyer-side review's unreleased
  fixes, re-checked against today's code after a read-only comparison of production's functions with the local copy
  showed them missing on production. A participant can no longer rewrite a conversation's participants, preview or
  dates; a chat report must name a message in that chat, isn't repeated while one is pending, and is limited to 10 a
  day under a lock per reporter; a full CSP table always recycles its least-seen row, so a new report is always
  recorded (`20261118120000`). A direct request's reference images are private (`rfq-attachments`, signed links;
  `20261118130000`). Nine functions that named the caller from the token's own `sub` now ask Supabase Auth
  (`verifiedUserId`): every one already sat behind `verify_jwt`, so a forged token never got in, but a signed-out or
  banned account's token kept working until it expired. The CSP endpoint stores reports about cosora.in and this
  project's Vercel hosts only. Two commit security reviews on the port were addressed: the report-limit race (lock),
  and a CSP eviction rule that trusted the caller-controlled hit count (dropped: always recycle).
