# Five buyer-side fixes: plan (2026-12-02)

Planned by an Opus 5.5 planner, saved by the orchestrator. Branch `fix/buyer-five-2026-12-02`. **Released 2026-12-03
IST** (main 997870c; the four migrations on Mumbai; `buyer_activity_notices` on for everyone). The text below is the plan
as written before the work.

## Orchestrator's changes to the plan below (these win)

- **No notification rows are deleted and the admin alert writers are not changed.** Admin alerts
  (`kind 'system'`, `billing_incident`) get audience `staff` and neither marketplace bell reads that audience. Drop
  migration A's step 5 (the function replacements and the `delete`) and its self-check lines about them.
- Requirements and quote requests to sample sellers are allowed, as the plan recommends.
- Android pinch zoom is turned off with `maximum-scale=1`, with the photo viewer, as the plan recommends (the user
  asked for pages that don't zoom). iPhone pinch can't be turned off.
- Sellers get no new message notices, and the activity notices don't follow the profile switches, in this release.
- Implementers don't edit `src/i18n/*.json`, don't commit, and apply nothing to production.

# Plan: five buyer-side fixes (worktree `.worktrees/buyer-five`, branch `fix/buyer-five-2026-12-02`, base c1d7ba7)

Paths below are relative to the worktree root `c:\Users\Abhishek Mitra\OneDrive\Desktop\cosora testing\cosora lovable\textile-spark-net\.worktrees\buyer-five`. The latest migration is `20261202100000_thumbs_call_own_project.sql`, so the new ones use the timestamps given below.

**How this was checked:**
- I ran graphify queries, then read the code.
- I took read-only measurements on production (cosora.in) with the Playwright MCP browser at 390×844. Pages render at 375 px wide because the browser draws a 15 px scrollbar. As a side effect that tool wrote snapshot and console files into `textile-spark-net\.playwright-mcp\`. Nothing was committed; delete that folder or add it to `.gitignore`.

---

## 1. Notifications: wrong look, wrong content

### Root cause
- **Admin alerts in the bell.** `public.record_embedding_pipeline_health()` (`supabase/migrations/20260922180000_retire_profiles_admin_columns.sql:108-147`) inserts `kind 'system'` rows titled "Embedding pipeline: …" for every active admin account. `admin.billing_incident_open()` (`20261009171650_subscriptions_p1_billing_core.sql:198-221`) sends `notify(…'billing_incident'…)` to super and finance admins.
- **No side filter.** `fetchNotifications()` (`src/lib/queries/notifications.ts:61-74`) and `useUnreadCount()` (`:170-201`) read every row the account owns. So a dual-role account sees seller notices (ads, KYC, plans, `lead_match`) on the buyer page, and seller-side "Mark all read" clears buyer rows too (`:222-230`).
- **Nothing buyer-relevant is written.** No quote, message, reply, deadline or follow event calls `notify()`. The only buyer kinds today are `rfq_review` and `review_removed` (see `KIND_META`, `src/lib/notificationsStore.ts:283-346`).
- **The page is built for the seller side.** `src/pages/Notifications.tsx`:
  - It is styled in seller blue throughout (`brand-vendor`, lines 68, 168, 342, 405) and uses `max-w-3xl` with no horizontal padding (line 334).
  - The sticky tab strip uses `-mx-4 … lg:-mx-6` and `top-14 lg:top-16` (line 391), which match DashboardLayout's padding. Inside BuyerShell, `<main>` has no padding, so on a phone the strip runs 16 px past both edges and the header text touches the screen edge. This also feeds problem 2.
  - Mark-read and dismiss only appear on hover (line 179), so a phone cannot dismiss anything.
  - The copy talks about "listings".

### Buyer design language to reuse
- Reference pages: `src/pages/RecentlyViewed.tsx:199-335`, `SavedCollections.tsx:260-262`, `MyQuotes.tsx:254-262`, and `ProfileNotifications.tsx:17-31`.
- Frame: `<BuyerShell>` → `div.max-w-2xl.mx-auto.px-4.pt-3.pb-24`.
- Title row: `ArrowLeft` back button `-ml-1 p-1` using `useStepBack(useHomePath())`, `h1.text-lg.font-bold.text-gray-900`, and a subtitle `p.text-xs.text-gray-500`.
- Rows: `rounded-xl border border-gray-200 bg-white p-3`.
- Accents: coral `brand-buyer` only.
- Empty state: `h-16 w-16 rounded-full bg-gray-100` icon circle, `text-base font-bold` title, `text-sm text-gray-500` text, and a CTA `rounded-xl bg-brand-buyer hover:bg-brand-buyer/90 text-white px-6 py-2.5 text-sm font-bold`.
- Skeletons: `rounded-xl border border-gray-200 p-3` with `bg-gray-100 animate-pulse` bars.

### What the buyer will see
- **Title row:** Back · "Notifications" · subtitle "N unread" or "You're all caught up" · a "Read all" text button on the right (`text-sm font-semibold text-brand-buyer`, greyed out when there is nothing unread).
- **Filter chips** (only chips that have content are shown):
  - All · Quotes · Messages · Requirements · Sellers you follow · Account.
  - Chip style: `rounded-full border px-3.5 py-1.5 text-xs font-semibold`; the active chip is `bg-brand-buyer text-white border-brand-buyer`.
  - The row scrolls sideways inside its own `overflow-x-auto` box. No negative margins.
- **Groups:** Today / This week / Earlier, headed in `text-xs font-semibold text-gray-400`.
- **Each row:**
  - A 40 px round icon tile `bg-brand-buyer/10 text-brand-buyer` (icon chosen by type).
  - Title `text-sm font-semibold text-gray-900`.
  - Body `text-xs text-gray-500 line-clamp-2`. It carries `data-no-translate` when it holds a user's words (a seller's name or a requirement title).
  - Time `text-[11px] text-gray-400`.
  - Unread rows get `border-brand-buyer/30 bg-brand-buyer/[0.04]` and a coral dot.
  - The whole row opens the notice's link. A dismiss X is always visible on touch screens (`[@media(hover:none)]:opacity-100`) and appears on hover on desktop.
- **States:**
  - Signed out: "Sign in to see your notifications" with a coral button.
  - Error: an amber box with `errorMessage(e)` and a Retry button.
  - Empty: Bell icon, "No notifications yet", "Quotes on your requirements, replies from sellers and new listings from sellers you follow show up here.", and a "Post a requirement" button.
- **Seller side** keeps today's blue view inside DashboardLayout, reading seller-audience rows only.

### Database: migration A, `20261202120000_notification_audience.sql` (Opus A)
1. **New columns on `public.notifications`:**
   - `audience text` with check `in ('buyer','seller','account','staff')`.
   - `link text` with check `link ~ '^/[A-Za-z0-9/_?=&.%-]*$' and link !~ '^//'`.
   - `actor_id uuid references profiles(id) on delete set null`.
   - `dedupe_key text`.
   - Clients already can't change these columns: the existing `enforce_notification_update_columns()` trigger (`20261117130000:3-22`) compares the whole row minus `read`. Confirm the table-level select grant on the local stack covers the new columns.
2. **Audience rule:** `admin.notification_audience(p_kind text) returns text`, immutable SQL with a CASE. It is the one place the server maps kinds:
   - buyer: `rfq_review`, `review_removed`, and the new buyer kinds.
   - account (both sides): `account_suspended`, `account_reinstated`, `chat_locked`, `chat_resumed`, `support_*`, `account_deletion_*`.
   - staff: `billing_incident`, `system`.
   - everything else, including the `ad_` and `certificate_` families: seller.
   - unknown kinds: account.
3. **Trigger:** `trg_notifications_audience` runs before insert and sets `new.audience := coalesce(new.audience, admin.notification_audience(new.kind))`. Existing `notify()` callers need no change. Backfill existing rows with `update … set audience = … where audience is null`.
4. **Indexes:**
   - `(profile_id, audience, created_at desc, id desc)`.
   - Unread: `(profile_id, audience) where not read`.
   - Open-notice dedupe: unique `(profile_id, dedupe_key) where not read and dedupe_key is not null`.
5. **Stop the admin alerts.**
   - `create or replace public.record_embedding_pipeline_health()` keeps the body word for word, except the `insert into public.notifications …` block is removed. The log row and `notify_embedding_alert_webhook` stay.
   - `create or replace admin.billing_incident_open()` drops the notify loop.
   - Then `delete from public.notifications where (kind = 'system' and title like 'Embedding pipeline:%') or kind = 'billing_incident'`.
   - Nothing is lost:
     - Cosora-Admin System Health reads `admin_embedding_pipeline_health()` from `embedding_pipeline_health_log` (`cosora-admin/src/pages/SystemHealth.tsx:235-237`).
     - Billing incidents live in `admin.billing_incidents`, shown by `cosora-admin/src/components/BillingIncidentsPanel.tsx`.
     - No Cosora-Admin source reads `public.notifications`; grep only found route names and a comment.
6. **Writer for activity notices:** `admin.notify_activity(p_profile, p_kind, p_title, p_body, p_link, p_actor, p_dedupe_key, p_audience) returns void`, security definer, `set search_path = ''`. In order:
   - Return if the `buyer_activity_notices` switch is off for the recipient (`admin.feature_on_for`).
   - Return if the recipient is deleted, the actor is the recipient, or `chat_blocked_between(actor, recipient)`.
   - Take `pg_advisory_xact_lock(hashtextextended('cosora.notify:'||actor||':'||profile,0))`. The lock is per sender–recipient pair, never global.
   - Cap: at most 20 new rows per pair per 24 h. Bumping an existing unread row doesn't count.
   - Body: `admin.alert_text(p_body)`.
   - Write with `insert … on conflict (profile_id, dedupe_key) where not read and dedupe_key is not null do update set created_at = now(), title, body, link`. One unread notice per key, bumped to the top.
   - Revoke execute from public, anon and authenticated.
7. **Error log:** table `admin.notify_failures(at, source, ref, sqlstate, message)`, pruned after 30 days by the job in migration B. Every trigger below catches everything and writes here.
8. **Feature switch:** insert `feature_flags` row `buyer_activity_notices`, switched off.
9. **Self-check `do` block:**
   - Every existing row has an audience.
   - `pg_get_functiondef` of the embedding function has no `public.notifications`.
   - `billing_incident_open` has no `notify(`.
   - The unique partial index exists.
   - The update-guard trigger still exists.
   - anon and authenticated can't execute the `admin.*` helpers.

### Database: migration B, `20261202120100_buyer_activity_notices.sql` (Opus A)
Every trigger function is security definer with `set search_path = ''`, catches everything into `admin.notify_failures`, and returns `new`. Text follows "Nothing one user wrote leaves the app": the notices are in-app only, titles are Cosora's fixed English, and the body holds only a seller's brand name or the buyer's own requirement title, passed through `alert_text`. Never a message body, never a price. Nothing goes through `notify_deliver`, so there is no email, WhatsApp or SMS.

| Kind | Fires on | Recipient → link | Dedupe key and limits |
|---|---|---|---|
| `quote_received` | `after insert on quotes` | `rfqs.buyer_id` → `/requirement/my-quotes?view=received&rfq=<id>` (`view=direct` when `rfqs.vendor_id` is set; that deep link exists, `MyQuotes.tsx:103-110`) | `quote:<rfq>:<vendor>` |
| `quote_revised` | `after update of price_per_unit, moq, lead_time, sampling_cost, sample_timeline, fabric, comment, currency` on `quotes`, only while the quote is pending (not when the buyer accepts or rejects) | same | same key, so a revision bumps the unread notice |
| `chat_message` (buyer audience) | `after insert on messages` with `kind in ('text','image','file','audio','contact')` and `quote_id is null` | the other conversation member, only when the sender is a registered seller (`vendor_profiles.onboarding_complete`) → `/chats/<sender>` | `chat:<conversation>`, so a burst of messages makes one unread notice. Skip when the recipient is a sample seller. The message body is never read (self-check: function text has no `new.body`) |
| (mark read) | `after insert or update on conversation_reads` | — | Marks unread `chat:<conversation>` notices read for that reader (`where profile_id = … and dedupe_key = … and not read`), so the bell and the chat badge agree |
| `review_reply` | `after update of reply_body on reviews` and on `product_reviews`, when the new value is not null and differs | `buyer_id` → `/profile/reviews` | `review_reply:<id>` |
| `rfq_closing` | hourly cron `rfq-closing-reminders` → `admin.rfq_closing_reminders()`. Picks `status='active'`, `vendor_id is null`, not removed, `expires_at` in `(now(), now()+1 day]`; this matches `extend_rfq_deadline`'s window (`20261120140000:31` and `canExtendDeadline`, `rfqs.ts:541`) | buyer → `view=received&rfq=` (actionLabel "Extend deadline") | Log `admin.rfq_closing_reminder_log(rfq_id, expires_at)` primary key, so there is one reminder per deadline and an extension earns a new one. At most 500 per run |
| `followed_new_listings` / `followed_listings_digest` | (1) `admin.product_first_live(product_id pk → products on delete cascade, vendor_id, first_live_at)`, filled by an after insert/update-of-status trigger on `products` when status becomes `live`, with `on conflict do nothing`. No change to `products` columns, grants or audit. (2) Daily cron `followed-listings-digest` at 12:30 UTC (18:00 IST) → `admin.followed_listings_digest()` | each follower with `follows.hidden_at is null`, not the seller, not blocked, account active. Sample sellers are excluded. Up to 3 individual notices per follower per day (`/vendor/<id>`); a follower with more gets one digest notice "Sellers you follow added new listings" → `/home/followings` | Log `admin.followed_digest_log(follower, vendor, day)` primary key, so running twice is safe. Set-based, no per-row function calls |

**Title copy** (English; also goes in `src/i18n/external-strings.json`):
- "New quote on your requirement"
- "A seller updated their quote"
- "New message from a seller"
- "A seller replied to your review"
- "Your requirement closes within a day"
- "New listings from a seller you follow"
- "Sellers you follow added new listings"

**Other items in migration B:**
- Cron jobs: `notify-failures-prune`, plus the two above.
- New log tables get foreign keys `on delete cascade` to `profiles`, `rfqs` and `products`, so account anonymization and sample removal still work.
- Self-check:
  - All triggers exist and are definer functions with a search path.
  - The switch exists and is off.
  - The cron jobs exist.
  - The message trigger doesn't mention `new.body`.
  - No function uses `notify_deliver`.

### Front end (Opus A)
- **`src/lib/queries/notifications.ts`:**
  - Add a `side: "buyer" | "seller"` parameter to `useNotifications`, `useUnreadCount`, `fetchNotifications` and `markAllNotificationsRead`.
  - Filter with `.in("audience", side === "buyer" ? ["buyer","account"] : ["seller","account"])`.
  - Put `side` in the query keys.
  - Also select `link` and `actor_id`.
- **`src/lib/notificationsStore.ts`:**
  - Give `KindMeta` an `audience` and a `bodyIsUserText` field.
  - Add the new kinds. The "quotes" group becomes "Quotes"; add "messages" and "following" groups.
  - In `toVendorNotification`, a row's own `link` wins over the kind's `href`.
  - Update the header comment, which still says only moderation kinds are real.
- **Pages and components:**
  - `src/pages/Notifications.tsx` becomes a thin switch on `useUserRole().role`.
  - New `src/components/notifications/BuyerNotificationsView.tsx` with the design above.
  - New `src/components/notifications/SellerNotificationsView.tsx`: today's code moved as it is, with `side="seller"`.
- **Bells:** `BuyerTopBar.tsx:77` calls `useUnreadCount("buyer")`; `DashboardHeader.tsx:32` calls `useUnreadCount("seller")`.
- **Check script:** `scripts/notification-kinds-check.mjs` also fails when:
  - a `KIND_META` audience differs from `admin.notification_audience`, read by a regex over the migration's CASE;
  - a new kind has no audience;
  - a direct `insert into public.notifications` in a migration uses a kind the map doesn't know.

### How to verify (problem 1)
- **Local stack:** apply A and B with `docker exec -i supabase_db_localstack psql -U postgres -v ON_ERROR_STOP=1 --single-transaction < …`.
- **SQL harness** `scripts/buyer-five/notifications_harness.sql`, with the switch on for test accounts:
  - A quote produces one buyer notice; three revisions still leave one unread row.
  - A blocked pair produces none.
  - 50 messages produce one notice, and `mark_conversation_read` clears it.
  - A review reply notifies the author.
  - The closing job run twice sends one reminder; extending the deadline allows a new one.
  - The digest run twice gives the same result, with 3 individual notices and 1 digest for a follower of 5 sellers.
  - A forced error (a test GUC that makes the helper raise) still commits the quote or message and writes `notify_failures`.
  - Audience: buyer reads contain no seller kinds.
  - `record_embedding_pipeline_health()` inserts nothing; `billing_incident_open` sends no notices.
- **Through PostgREST** (the safeupdate rule): insert a quote, send a message, call `mark_conversation_read`, mark read, Read all. No error 21000.
- **Checks:** `node scripts/notification-kinds-check.mjs`, `npm run rls:check`, and `scripts/rls-policy-check.sql` on local.
- **Playwright** `tests/local/buyer-notifications.spec.ts`:
  - A dual-role account sees buyer rows on the buyer side and seller rows on the seller side.
  - "Read all" on the buyer side leaves seller rows unread.
  - Row taps go to the deep links.
  - At 360 px: `scrollWidth == clientWidth`.

### Risks (problem 1)
- Trigger cost on `messages` and `quotes`: one primary-key lookup, the block check, a per-pair lock and one upsert. Measure on the local stack with 1,000 inserts.
- Duplicate pings: chat has its own unread badge as well. That is accepted because the user asked for both, and the conversation-read trigger keeps them consistent.
- Release order matters: the new front end selects `audience`, so migration A must be live first.

---

## 2. Pages zoom and slide sideways

### Evidence
- `index.html:5` is `width=device-width, initial-scale=1.0`: pinch and double-tap zoom are allowed, and iOS zooms in on focus of any field under 16 px. The rule in claude.md requires 16 px fields only in keyboard sheets, so the search box and many forms still trigger the zoom. A zoomed page then pans sideways and fixed sheets sit against the layout viewport.
- `scripts/route-pages.mjs` has no viewport tag of its own; the route HTML inherits `index.html`'s head.
- `src/index.css:126-164` sets no `overflow-x` or `touch-action` on `html`/`body`.
- **Gallery drag:** `ProductDetail.tsx:200-206` `MediaCarousel` is `drag="x" dragConstraints={{left:0,right:0}} dragElastic={0.15}`, so a horizontal swipe physically drags the whole photo stage sideways. The neighbouring slides are drawn at 45 % opacity on dark photos. This is the most likely "black side in the product card". `EverydayFashionHero.tsx:237-243` uses the same pattern.
- **Notifications strip:** the `-mx-4` sticky tabs on `/notifications` (`Notifications.tsx:391`, see problem 1).
- **Production measurement** at 375 px on `/search` and `/product/<id>` (scrolled to the bottom): `scrollWidth == clientWidth` and no unclipped element past either edge. The static overflow is therefore page-specific. The sideways slide most likely comes from zoom and the gallery drag, so the sweep below must cover every route and also use touch.

### Recommendation for "pages not zoomable" while keeping photos inspectable
1. Set `index.html` to `<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover">`.
   - Android Chrome: pinch zoom is off, except for people who turned on "Force enable zoom" in accessibility settings.
   - iPhone: focusing a field no longer zooms. Apple does not let any website turn off a deliberate pinch on iOS; we stop there and don't use `gesturestart` hacks.
2. `html { touch-action: manipulation; }` removes double-tap zoom.
3. Safety net: `html, body { overflow-x: clip; }`. Unlike `hidden`, this doesn't break `position: sticky`. Add it only after the sweep has fixed the real offenders, and run the sweep with it disabled (`?noclip` or a test-only class) so it doesn't hide them.
4. **Photo viewer:** tapping the active photo opens `PhotoViewer`, a new lazy modal loaded from `LazyModals.tsx`.
   - Full-screen on black (on purpose here), with the photo counter and Back-to-close (`useBackCloses`).
   - Double-tap or +/− zooms 1×/2×/3×; panning is native `overflow-auto` scrolling of the scaled image; on Android, a two-pointer pinch works inside the viewer.
   - This keeps product photos inspectable.
5. Replace `drag="x"` on both carousels with `onPanEnd` (or `dragElastic={0}`), so the swipe still changes slides but the stage never moves. Keep `touch-pan-y`.
6. Make every text field 16 px on touch screens. Recommended: `@media (pointer: coarse)` with `text-base` on the shared `Input` and `Textarea` and on the buyer search box. A blanket `!important` rule would shrink the large OTP boxes. `maximum-scale=1` already stops the iOS zoom, so this is a backstop.

**This is the user's decision (accessibility):** turning off pinch on Android goes against WCAG 1.4.4. Android's "Force enable zoom" still overrides it. iPhone pinch can't be turned off at all. If the user would rather keep pinch, drop step 1's `maximum-scale` and keep steps 2–6. That already fixes the accidental zoom and the sideways slide.

### Playwright overflow sweep: `tests/local/overflow-sweep.spec.ts` (Opus B)
- **Routes:** every `<Route path>` in `src/App.tsx`, read with `scripts/lib/route-table.mjs`. Skip `*`.
- **Route parameters** come from the local-stack env (`.claude/tmp/local-stack-env.json`) plus a lookup: a live product id, a sample and a real vendor id, a saved collection id, a support ticket number, an invoice id, a receipt order id, a blog id, `/services/:vendorId`, `/freelancers/:id`, a guide slug.
- **Each route runs three ways:** signed out, as a buyer, and as a seller for seller routes. Credentials come from `optionalCredential()`; skip when absent.
- **Viewports:** 360×800 and 390×844 (`isMobile: true, hasTouch: true, deviceScaleFactor: 3`), 768×1024 (touch), 1440×900.
- **Per page:**
  - Wait for the route's first content, scroll to the bottom (to trigger `useAfterFirstPaint` content), wait 800 ms, then run these assertions.
  - `documentElement.scrollWidth <= clientWidth`.
  - After `scrollTo(200, 0)`, `scrollX === 0`.
  - No visible element extends past `[0, vw]` unless an ancestor clips it with `overflow-x` hidden/auto/scroll/clip. Ignore elements that are `visibility: hidden`, `aria-hidden`, `inert`, inside `[data-state=closed]`, or fixed drawers translated off screen.
  - On touch viewports, every visible `input`/`textarea`/`select` has a computed font size of at least 16 px.
  - The failure message lists each offender with a selector path and its left/right edges.
- **Extra touch checks:**
  - On the product page, a touch swipe on the gallery leaves the stage's bounding box unchanged and `scrollX` at 0.
  - The same check on the New Arrivals hero.
- **Viewport tag check:** `scripts/viewport-meta-check.mjs` asserts every `dist/index.html`, `dist/404.html` and `dist/app-pages/*.html` carries the new tag. Run it after `npm run build`.
- **Report:** `test-results/overflow-sweep.json`.

### Files (Opus B)
`index.html`, `src/index.css`, `ProductDetail.tsx` (only the `MediaCarousel` block, lines 190-258), `EverydayFashionHero.tsx`, new `src/components/buyer/PhotoViewer.tsx`, `LazyModals.tsx` (sole editor), the sweep spec and the check script. Pages the sweep flags are fixed only after their owners are finished.

**CSP:** the inline script isn't touched, so `csp:sync` isn't needed. Confirm with `npm run build`.

---

## 3. Save and Share look like desktop pop-ups on a phone

### Root cause
- `SaveToFolderModal.tsx:77-87`, `ShareSheet.tsx:154-164` and `SizeChartSheet.tsx` are shadcn `Dialog`s restyled with `max-md:` classes.
- **Measured on production at 375 px:** the Share sheet does dock at the bottom (top 603 px, bottom 844 px). So this is not simply a missing breakpoint. What the user sees as "desktop style" comes from:
  - (a) It is still the desktop dialog. It opens with the dialog's fade plus `zoom-in-95` pop (`dialog.tsx:44`; the zoom isn't overridden below `md`), has the corner X, no grab handle and no swipe to close. Save also has no `useBackCloses`, so Back leaves the page instead of closing it.
  - (b) Any screen 768 CSS px or wider (a phone in landscape, a foldable, "Desktop site" mode) gets the centred dialog.
  - (c) After a zoom (problem 2), a fixed sheet lays out against the layout viewport and shows mid-screen.
- Worth asking the user which phone and browser they used, but the fix below covers all three.

### Fix (Sonnet A)
- **New hook `src/hooks/usePhoneSheet.ts`:** true for `(max-width: 767px)`, or `(pointer: coarse) and (max-width: 1023px)`.
- **New primitive `src/components/buyer/PhoneSheet.tsx`** (`PhoneSheet`, `PhoneSheetHeader`, `PhoneSheetBody`, `PhoneSheetFooter`):
  - **Phone:** a vaul `Drawer`, reusing `components/ui/drawer.tsx` (which already has `data-clarity-mask` and a handle).
    - Slides up from the bottom, with no zoom.
    - A 36×4 grab handle; swipe down to close.
    - `rounded-t-2xl`, safe-area bottom padding, `max-h-[90dvh]`.
    - Pinned above the keyboard with `useVisibleViewport()` when the sheet has a field.
    - Optional `aboveFullscreen` to sit on z-90.
    - No corner X; the title row has a text "Close" only where the sheet has no Cancel button.
  - **Desktop:** today's centred `Dialog`.
  - Open state comes from the caller (`useOverlayState`) or is wired with `useBackCloses` inside.
- **Move these onto it:**
  - `SaveToFolderModal`: add `useBackCloses(open, closeSaveModal)`; keep "Create new folder" first and the 16 px field.
  - `ShareSheet`: keep `aboveFullscreen`.
  - `SizeChartSheet`
  - `CallNumberModal`
  - The report dialog in `components/reviews/ReportReviewButton.tsx`
  - The dialogs in `SavedCollections.tsx` (lines 172, 289), `ForYou.tsx:843` and `DeleteAccountCard.tsx:163`
  - The `RecentlyViewed.tsx:222` AlertDialog stays centred; a confirm is fine centred.
- **Custom sheets** `ProductChatOptionsSheet.tsx:47`, `ProductQuoteRequestModal.tsx:153`, `QuickRfqModal.tsx:143` and `reviews/WriteReviewModal.tsx:79`:
  - They switch from bottom sheet to centred at `sm` (640 px). Align them to the same `usePhoneSheet` rule.
  - Add the grab handle and the slide-up entry, and confirm each uses `useBackCloses`.
- **Tests:** `tests/local/phone-sheets.spec.ts`. At 390×844 with touch:
  - Save and Share on the product page open with their bottom edge equal to `innerHeight`, a handle, and no scale transform once open.
  - Swiping down closes them; Back closes them and stays on the product.
  - At 1440 they are centred.
  - At 820×1180 with touch, they are sheets.

---

## 4. Chat and Call blocked for sample sellers

### Root cause
- Front end:
  - `SAMPLE_CONTACT_COPY` ("Not taking enquiries yet"), `src/lib/samples.ts:42-50`.
  - Shown by `useCallVendor()`, `src/lib/queries/calls.ts:335-341`.
  - Shown by Chat on the product page, `ProductDetail.tsx:736-738`.
  - Shown on the store page, `VendorProfile.tsx:220` and `:461`.
- Database: `admin.refuse_sample_contact` with the triggers `trg_conversations_no_sample` and `trg_rfqs_no_sample` (and the two review triggers), `20261124120000_sample_listings_guard.sql:50-90`.

### Decision on requirements to sample sellers: allow them
- Today a "Request a quote" from a sample listing's page fails with "Its seller can't be contacted", which is exactly the refusal the user wants gone.
- The request is saved and nobody answers, just like chat.
- Pre-launch only testers reach it, and the removal script will delete these requests (below).
- Reviews stay refused. "Write a Review" is already hidden for samples (`ProductDetail.tsx:446`, `VendorProfile.tsx:221`), so no refusal is shown.

### Changes (orchestrator)
- **Migration `20261202130000_sample_sellers_take_enquiries.sql`:**
  - `drop trigger if exists trg_conversations_no_sample on public.conversations` and the same for `trg_rfqs_no_sample` on `public.rfqs`.
  - Keep the function and the review triggers. No DROP FUNCTION.
  - Update the comments on `admin.sample_vendors` and the function.
  - Self-check: the two triggers are gone and both review triggers exist.
- **`samples.ts`:** delete `SAMPLE_CONTACT_COPY` and update the doc comment.
- **`calls.ts`:** remove the sample branch. For a sample, `call_vendor_contact()` returns no phone (samples have none), so the existing path at `calls.ts:366-371` shows "No phone number on file · Opening chat instead" and opens `/chats/<vendor>`. Never invent a number.
- **`ProductDetail.tsx`** (lines 444-448 and 736-738 only): Chat always opens the options sheet.
- **`VendorProfile.tsx`** (lines 215-221 and 461): Chat navigates to `chatHref`. `hideContact` stays `isSample && SAMPLES_LABELLED`.
- **`scripts/samples/remove-sample-listings.sql`:** before deleting the vendors, delete:
  - `rfqs` with `vendor_id` in the sample ids, with their quotes and attachments. First check the `rfqs.vendor_id` foreign key action on the local stack (`pg_constraint`). If it is `SET NULL`, a targeted request would turn into a public requirement. That must not happen.
  - conversations and messages where `user_a`/`user_b` is a sample, if they don't cascade;
  - notifications with `actor_id` in the samples;
  - `admin.product_first_live` rows (cascade);
  - follows and saved_vendors.
- **Docs:**
  - claude.md "One exception, until launch: the sample sellers": chats and requirements are accepted and go unanswered; only reviews are refused.
  - securityflags.md and ToDo.md: the removal must also clear testers' chats and requests.
- **Verify on the local stack:**
  - A signed-in buyer can create a conversation and send a message to a sample; the message is stored.
  - Call shows the "Opening chat" toast and lands on the chat.
  - A product quote request to a sample is saved.
  - A review insert is still refused with 42501.
  - Run the removal script in a transaction, then `rollback`, and count what is left: 0 sample-linked rows.
  - Spec: `tests/local/sample-sellers-contact.spec.ts`.

---

## 5. Brands tab in search results

### Root cause ("looks cheap")
`SearchResults.tsx:281-351` `BrandCard`:
- a grey initial circle even when the seller has a logo (`BrandAvatar` isn't used, and the logo isn't on the rows);
- a heart used for Follow, while hearts and bookmarks mean "save" elsewhere;
- a meta line "city · N matching listings" in `text-gray-400`;
- 76 px thumbnails with a bare price, or "—";
- an almost invisible `border-gray-100`;
- no seal label and no call to action;
- one column on phones, a loose two-column grid on desktop (line 1178);
- a plain summary sentence, and the tab is labelled "Brand N" (line 1077).
The data is `brandsFromProducts` (lines 181-197): id, name, location, verified, products (id, name, price, image) only.

### Real data to add (Sonnet B), migration `20261202140000_search_brand_cards.sql`
`public.search_brand_cards(p_ids uuid[])`:
- security definer, `set search_path = ''`, stable, at most 48 ids, set-based;
- execute for anon and authenticated; it is called with a POST RPC, so ids never go in a URL.
Returns per vendor:
- `brand_name`, `logo_url`, `city`, `state`, `country_code`;
- `member_since` (the profile's `created_at`);
- `live_count`, counted from `products` with `status = 'live'`;
- `followers`, `count(*)` from `follows`. Not `vendor_profiles.followers_count`, which may hold seeded values;
- `review_count` and `review_avg`, from `reviews` rows only. Never `vendor_profiles.rating_avg`;
- `is_verified`, `plan_id`, `plan_expires_at`, `ad_verified_until`, fed to `trustSealFromParts` and `sealTierFromParts` (`src/lib/plan.ts:138,153`). The plan name is public (claude.md).
Self-check: an unknown id returns nothing; there is no seeded-column reference (`prosrc !~ 'rating_avg|followers_count'`).

New hook `src/lib/queries/searchBrands.ts` `useSearchBrandCards(ids)`. While it loads or after an error, cards render from the result rows alone and the facts line shows a skeleton or is hidden. No placeholder numbers.

### Layout
- **Header:** "12 sellers make "t-shirt"", with the count in bold. A chip row of "All" and "Trust Seal" filters on the server's relevance order (no re-sort), kept in the address with `useUrlState("bf")`. The tab is renamed "Brands N".
- **Phone card** (360–430, one column, `gap-3`), `rounded-2xl border border-gray-200 bg-white overflow-hidden`:
  1. **Photo mosaic** (`h-40`): the first matching photo at 2/3 width, two stacked photos at 1/3. With 1–2 photos it uses full or half widths. Each photo opens its product. A bottom-left pill (`bg-black/60 text-white text-[11px]`) says "8 matching".
  2. **Identity:** `BrandAvatar` 48 px with `ring-4 ring-white`, overlapping the mosaic by −24 px. Name `text-[15px] font-semibold text-gray-900 truncate` with `data-no-translate`. A Trust Seal chip (`BadgeCheck` plus "Trust Seal", `bg-brand-buyer/10 text-brand-buyer text-[11px]`) when the seal holds. A Gold or VIP chip when the plan is in force.
  3. **Meta:** `MapPin` city and state · "On Cosora since 2025", `text-xs text-gray-500`.
  4. **Facts**, each shown only when real and greater than 0: "★ 4.6 (12 reviews)" · "48 listings" · "120 followers".
  5. **Price range** of the matched listings through `useDisplayCurrency().show`: "₹180 – ₹420". Hidden when no price.
  6. **Actions** in a row of 48 px buttons: "Visit store" (outline, `border-gray-300`) → `/vendor/<id>`, and "Follow"/"Following" (`bg-brand-buyer text-white`, or outline when following), using the existing `useFollowing()`.
- **Tablet** (768): two columns of phone cards.
- **Desktop** (1024 and up, `max-w-6xl`): one column of horizontal cards, `rounded-2xl border p-5 grid grid-cols-[300px_1fr] gap-6`.
  - Left: identity, meta, facts, price range and the two buttons stacked.
  - Right: up to 5 product tiles (4:5, `rounded-lg`, name truncated `text-xs text-gray-700` with the price under it), plus a last tile "+N more", linked to `/vendor/<id>`.
- **States:** a skeleton card for loading; empty keeps today's `SubmitRequirementCard`.
- **Files:** `SearchResults.tsx` (brand section, tab label and `brandsFromProducts` only), new `src/components/buyer/search/BrandResultCard.tsx`, the hook, the migration, and `tests/local/search-brands.spec.ts`:
  - layout at 390 and 1440;
  - no "—" prices;
  - no rating shown for a seller with no `reviews` rows;
  - follower count equals `count(follows)`.
- Card ordering doesn't change, so `documentation/ranking.md` isn't touched.

---

## Task and ownership table (no file has two owners at the same time)

| # | Owner | Files (exclusive) | Depends on |
|---|---|---|---|
| 1 | Opus A | migrations `20261202120000`, `20261202120100`; `scripts/buyer-five/notifications_harness.sql`; `src/lib/queries/notifications.ts`; `src/lib/notificationsStore.ts`; `src/pages/Notifications.tsx`; `src/components/notifications/*`; `BuyerTopBar.tsx` (the bell only); `DashboardHeader.tsx` (line 32); `scripts/notification-kinds-check.mjs`; `tests/local/buyer-notifications.spec.ts` | — |
| 2 | Sonnet A | `src/hooks/usePhoneSheet.ts`; `src/components/buyer/PhoneSheet.tsx`; `SaveToFolderModal`, `ShareSheet`, `SizeChartSheet`, `CallNumberModal`, `ProductChatOptionsSheet`, `ProductQuoteRequestModal`, `QuickRfqModal`; `components/reviews/WriteReviewModal.tsx`, `ReportReviewButton.tsx`; `DeleteAccountCard.tsx`; dialog blocks in `SavedCollections.tsx` and `ForYou.tsx`; `components/ui/drawer.tsx` (if needed); `tests/local/phone-sheets.spec.ts` | — |
| 3 | Sonnet B | migration `20261202140000`; `src/lib/queries/searchBrands.ts`; `src/components/buyer/search/BrandResultCard.tsx`; `SearchResults.tsx`; `tests/local/search-brands.spec.ts` | — |
| 4 | Orchestrator | migration `20261202130000`; `src/lib/samples.ts`; `src/lib/queries/calls.ts`; `ProductDetail.tsx` (lines 444-448, 735-744); `VendorProfile.tsx`; `scripts/samples/remove-sample-listings.sql`; `tests/local/sample-sellers-contact.spec.ts`; later `documentation/claude.md`, `technicalimplementation.md`, `securityflags.md`, `ToDo.md`; integration | — (do ProductDetail first, then hand it to Opus B) |
| 5 | Opus B | `index.html`; `src/index.css`; `ProductDetail.tsx` `MediaCarousel` block; `EverydayFashionHero.tsx`; `PhotoViewer.tsx`; `LazyModals.tsx`; `tests/local/overflow-sweep.spec.ts`; `scripts/viewport-meta-check.mjs`; then any page the sweep flags | Starts on the meta tag, CSS and carousels at once. Runs the full sweep and fixes others' pages only after tasks 1–4 have finished their UI |
| 6 | Haiku | `src/i18n/hi.json`, `gu.json`, `external-strings.json` (every new string reported by tasks 1–5, plus the 7 DB titles); comments in `src/lib/notificationDelivery.ts` and `ProfileNotifications.tsx:48-56` (both still say the bell never carries quotes or messages); `documentation/changelog.md`; then runs `npm run i18n:check`, `npm run i18n:core`, `node scripts/theme-codemod.mjs --check` | after tasks 1–5 |

**Order:**
- **Phase 1, in parallel:** tasks 1, 2, 3 and 4, plus task 5's early parts.
- **Phase 2:** task 5's sweep and fixes.
- **Phase 3:** task 6.
- **Phase 4, orchestrator:**
  - full local-stack run of all migrations and specs;
  - `npx tsc --noEmit --skipLibCheck -p tsconfig.app.json`;
  - `npm run build`;
  - `node scripts/notification-kinds-check.mjs`;
  - `npm run rls:check`.

## Release order (main auto-deploys)
1. Implementers apply nothing to production. The user, or the orchestrator with the user's go-ahead, applies the four migrations to fjvwzcvaycjbzazcfpkj in timestamp order. All four work with the current live front end:
   - the new columns are additive;
   - the activity triggers stay silent while the switch is off;
   - the sample triggers are dropped, and the old app still shows its pop-up harmlessly;
   - the new RPC is unused until the front end ships.
2. Re-run each migration's self-check output, plus `scripts/rls-policy-check.sql` on production.
3. Merge or push the front end. Vercel deploys. The new front end needs the `audience` column, which is why step 1 comes first.
4. Check the live bundle: `/notifications` on both sides, Save/Share on a phone, chat with a sample seller, the Brands tab, and the viewport tag in `/app-pages/*.html`.
5. Turn on `buyer_activity_notices` in Cosora-Admin › Feature switches, with a reason. Watch `admin.notify_failures` for a day.

## Decisions for the user
1. **Android pinch zoom off** (`maximum-scale=1`), at an accessibility cost; iPhone pinch can't be turned off. My recommendation is yes, together with the photo viewer.
2. **Message notices for sellers** ("New message from a buyer"). Not asked for, so they are left out: the trigger notifies only buyers who receive a seller's message. Say yes to add them.
3. **Should in-app activity notices follow the "New Quote / New Messages" switches** on `/profile/notifications`? Those are labelled email/push and "not live". Recommendation: not in this release.
4. **Cosora-Admin loses the bell ping for billing incidents.** Optional: an open-incident count badge in Cosora-Admin's Shell. That is a separate repo.
5. **Timing:** the digest at 18:00 IST, and the deadline reminder 24 h before closing (that's when an extension becomes possible).
6. **Problem 3:** the user's phone model and browser, to confirm which cause they hit. The fix covers all three.

### Critical Files for Implementation
- src/pages/Notifications.tsx (with src/lib/queries/notifications.ts and src/lib/notificationsStore.ts)
- supabase/migrations/20260922180000_retire_profiles_admin_columns.sql (embedding function to replace) and 20261124120000_sample_listings_guard.sql
- src/components/buyer/ShareSheet.tsx and src/components/buyer/SaveToFolderModal.tsx (with src/components/ui/dialog.tsx and drawer.tsx)
- src/pages/SearchResults.tsx (BrandCard lines 281-351, tab at line 1077)
- src/pages/ProductDetail.tsx (MediaCarousel lines 190-258; sample contact lines 444-448 and 736-744), plus index.html line 5

