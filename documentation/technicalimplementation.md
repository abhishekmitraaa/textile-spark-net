# Technical Implementation

Updated automatically whenever implementation details change (schema, APIs, libraries,
patterns, infra choices). This is the depth layer — `documentation/claude.md` holds only
the snapshot.

Last updated: 2026-12-02

---

## Stack

**Frontend**
- Vite + React 18 + TypeScript
- React Router v6 (all routes declared in `src/App.tsx`)
- shadcn-ui (Radix primitives) + Tailwind CSS v3 (`tailwind.config.ts`, `postcss.config.js`)
- TanStack React Query v5 for server state
- React Hook Form + Zod for forms and validation
- Framer Motion for the animation system (`LazyMotion` + `m`; the engine loads after the first script)
- `tus-js-client` for resumable video upload
- `recharts` for analytics charts (loaded with the first chart), `sonner` for toasts (through `@/lib/toast`),
  `embla-carousel-react` for carousels
- `web-vitals` for real visitors' page speed (loaded after the page)
- Fonts are self-hosted (`src/styles/fonts.css`, `src/assets/fonts/`): no Google request

**Backend**
- Supabase (Postgres + Auth + Storage + Edge Functions + Realtime)
- Migrations in `supabase/migrations/`; edge functions in `supabase/functions/`
- Generated types in `src/lib/database.types.ts`

**Tooling / infra**
- ESLint (`eslint.config.js`), Playwright for E2E
- Vercel for hosting: one HTML file per route (`dist/app-pages/`, written by `scripts/route-pages.mjs`), and two
  functions in Mumbai (`bom1`): `api/public-data.ts` (signed-out reads through the edge cache) and `api/web-vitals.ts`
- Bunny: pull zone `cosora-img` for public pictures and videos (Optimizer on), Stream library 825163 for Video
  Closeups
- Dev server on `localhost:8080` (non-standard, set in `vite.config.ts`)
- TypeScript path alias `@/*` → `src/*` (tsconfig.json + vite.config.ts)

```sh
npm install          # Install dependencies
npm run dev          # Dev server on http://localhost:8080
npm run build        # Production build
npm run build:dev    # Development build
npm run lint         # ESLint
npm run test:e2e     # Playwright E2E (run npm run playwright:install first)
npm run check:fields # scripts/check-seller-fields.mjs
```

---

## Architecture


### Core Structure

- **`src/pages/`** – Page-level components corresponding to routes (Landing, Login, SellerHome, Products, etc.)
- **`src/components/`** – Reusable UI components organized by feature:
  - `buyer/` – Buyer-specific components (BuyerHomeTabs, BuyerProductCard, BuyerRouteShell)
  - `dashboard/` – Seller dashboard components (StatsCard, ProductCard, SellerQuickActionsGrid)
  - `layout/` – Shell layouts (DashboardLayout, DashboardSidebar, MobileBottomNav)
  - `ui/` – shadcn-ui primitives (accordion, alert, button, card, etc.)
  - `advertingments/`, `brand/`, `brands/`, `vendor brand profile/`, `vendorhome/` – Feature-specific components
- **`src/contexts/`** – React Context for app-wide state (UserRoleContext for role management)
- **`src/hooks/`** – Custom React hooks
- **`src/lib/`** – Utility functions
- **`src/data/`** – Constants and static data
- **`tests/`** – Playwright E2E test specs

### Multi-Role Architecture

The app supports distinct user roles (buyer, seller, vendor, freelancer, photographer) with role-based navigation and features:

- **User Role Management**: `UserRoleContext` provides role state across the app
- **BuyerRouteShell**: A wrapper component that renders buyer-specific routes with a consistent layout, description metadata, and related navigation links. Used for all buyer feature pages (search, trends, followings, profiles, etc.)
- **Role-Specific Routes**: Routes are defined directly in App.tsx with conditional components based on role logic

### Routing

All routes are defined in `App.tsx` using React Router v6. Routes include:

- **Auth Flow**: `/login`, `/auth/otp-verify`, `/auth/role-selection`, `/auth/sub-role`, `/auth/account-info`, `/auth/terms`, `/auth/welcome`
- **Seller Flow**: `/seller-home`, `/dashboard`, `/products`, `/uploads`, `/leads`, `/advertisements`, `/quotes`, `/upload-catalogue`, `/upload-video`, `/settings`
- **Buyer Flow**: `/browse`, `/home/new-arrivals`, `/home/for-you`, `/search`, `/product/:id`, `/chats`, `/saved`, `/requirement/*` (RFQ & quotes), `/profile/*`
- **Vendor/Freelancer**: `/services`, `/freelancers`, `/vendor/:id`
- **Fallback**: `*` maps to NotFound

The `buyerShellRoutes` array at the top of App.tsx defines all buyer feature pages that use the BuyerRouteShell wrapper.

### Forms & Validation

- **React Hook Form** for form management
- **Zod** for schema validation
- Input components via shadcn-ui

### Data Fetching & State

- **React Query** (TanStack Query) for server state and caching
- **QueryClientProvider** wraps the app for global query management
- **Buyer-side client stores** — Cross-page reactive state uses **module-level stores backed by `useSyncExternalStore` + `localStorage`** (no React context/provider). Each exposes a `useX()` hook plus mutation functions. Current stores: `src/lib/savedStore.ts` (wishlist folders/products + the global Save-to-folder modal state), `followingStore.ts` (followed brands), `preferencesStore.ts` (For You categories/locations), `profileStore.ts` (buyer profile/social/notifications/regional), `recentlyViewedStore.ts` (viewed products), `brandFollowStore.ts` (followed brand ids on the Search-Results **Brand tab** — a `Set<id>`, kept separate from `followingStore` because those search-surface brands have their own ids and shouldn't leak into the Following page). `src/lib/listingProducts.ts` holds the shared `ListingProduct` type + `img()`/`makeListingProduct()` helpers (kept JSX-free for fast-refresh).

### Buyer-Side Layout & Flows

- **BuyerShell** (`src/components/buyer/BuyerShell.tsx`) is the frame for buyer pages — BuyerTopBar + content + `MobileBottomNav` + ToTop. Buyer pages use this, **not** the vendor `DashboardLayout` (rendering DashboardLayout on buyer routes double-stacks the top bar). `MobileBottomNav` accepts an optional `autoHide` prop.
- **Wishlist flow** — every product card's bookmark calls `openSaveModal(product)` from `savedStore`; a single `<SaveToFolderModal />` is mounted globally in `App.tsx` inside `<BrowserRouter>`. Saved items feed `/saved` (My Saves) and `/saved/:collectionId`.
- **Create New Requirement** (`src/pages/PostRequirement.tsx`) — hub → category select → **schema-driven per-category form** (a `SCHEMAS` map keyed by category id renders category-relevant fields via a generic renderer) → coral success screen → `/requirement/my-quotes`.
- **New buyer routes**: `/search`, `/home/trends`, `/home/followings`, `/home/followings/view-all`, `/home/for-you`, `/saved`, `/saved/:collectionId`, `/recently-viewed`, `/profile/notifications`, `/profile/social-links`, `/profile/regional-settings`, `/profile/terms`, `/requirement/post-requirement`.

### Styling

- **Tailwind CSS** for utility-first styling
- **shadcn-ui** for pre-built accessible components
- Config: `tailwind.config.ts`, `postcss.config.js`
- **Vendor pages: Tailwind's breakpoints lie about available width.** `DashboardLayout` spends 256px on the sidebar plus 48px of `lg:p-6`, so at `xl` (1280px viewport) a vendor page only has ~976px of content, and at `2xl` (1536px) ~1232px. Anything that needs real room — a side rail, a 6-across stat strip — should be gated on arbitrary variants like `min-[1400px]:` / `min-[1700px]:` rather than `xl:`/`2xl:`. `/advertisements` uses this; do not "tidy" those back to named breakpoints without re-checking at 1280px.

### Path Aliases

TypeScript path alias `@/*` maps to `src/*` (configured in tsconfig.json and vite.config.ts).


---

## Data Model

Supabase Postgres. Generated types live in `src/lib/database.types.ts`; migrations in
`supabase/migrations/` (115 as of 2026-09-24, after the My Profile brief's Phase 16). **The Cosora-Admin repo owns some migrations
against the same Supabase project** (`resolve_conversation_review`, `regex_probe`, the
`admin_flags` CHECK) — check both `supabase/migrations/` directories before assuming a
function is missing.

**Neither repo, nor both together, can build this schema from scratch (measured 2026-09-23).**
Of 162 versions in `supabase_migrations.schema_migrations`, **45 have no file in either repo**,
including all 21 from 2026-07-04/05, which create `profiles`, `rfqs`, `quotes` and
`vendor_profiles`. Their SQL survives only in `schema_migrations.statements`. Separately,
most committed files are named by their authored timestamp while the live version differs
(`MIGRATIONS.md`: "Live version ≠ filename"), so a raw URL built from a live version 404s
even when the file is committed. From 2026-09-23 the lead-cap and subscription migrations
are named by their live version.

### Tables — by domain

| Domain | Tables |
|---|---|
| Identity & roles | `profiles`, `buyer_profiles`, `vendor_profiles` (+`recommended_product_ids` — the ordered, curated storefront strip; +`annual_turnover`, `capacity`), `vendor_documents` (+`rejection_reason`, `reviewed_at`, `reviewed_by`), `vendor_contracts` (append-only signed supplier agreements), `admin_role`, `admin_role_values` |
| Catalogue | `products` (+`unit` — the selling unit for `price_value`), `product_images`, `product_videos` (+`provider`/`bunny_video_id` — see Bunny Stream below), `catalogues`, `categories` |
| Sourcing | `rfqs`, `quotes`, `leads` (via rfq/quote joins), `recently_viewed` |
| Saves & follows | `saved_items`, `saved_folders`, `saved_folder_items`, `saved_videos`, `follows` |
| Video engagement | `video_likes` (per-buyer like rows; `product_videos.likes_count` is the denormalised counter kept in step by an AFTER trigger) |
| Chat | `conversations`, `messages`, `conversation_reviews`, `chat_block_reasons`, `flag_patterns`, `keyword_blocklist` |
| Reviews | `reviews` (vendor), `product_reviews`, `service_reviews` |
| Ads | `advertisements`, `active_ads` (view), `ad_orders`, `ad_category_benchmarks`, `vendor_ad_verifications` |
| Subscriptions | `subscription_plans`, `vendor_subscriptions`, `subscription_usage`, `subscription_invoices`, `subscription_payment_orders` |
| Moderation & safety | `admin_flags`, `account_suspensions`, `notifications` |
| Telemetry | `engagement_events` (visit-level event log — see below), `calls`, `ad_click`, `ad_impression` |

### Reviews: who writes what (2026-09-29, migration `20260928190320`)

- **Tables:** `reviews` (buyer → vendor, unique per vendor+buyer), `product_reviews` (unique per product+buyer, with photos) and `service_reviews` (mock service entities; text `service_id`, no FK, no replies). All three are `SELECT true`. Insert, update and delete are own-row only, with `account_is_active` / `account_not_deleted`. Admins may delete.
- **Aggregates:** `sync_vendor_rating()` and `sync_product_rating()` are AFTER triggers. They are the only writers of `rating_avg` / `reviews_count`.
- **Seller replies:** `reviews` and `product_reviews` each carry `reply_body` / `replied_at`.
  - They are written only by `reply_to_review(review_id, reply)` and `reply_to_product_review(review_id, reply)`: SECURITY DEFINER, authenticated only.
  - Each checks the caller owns the vendor or the product, refuses a suspended account and an empty reply, and sets the transaction-local `cosora.review_reply = 'on'` around its UPDATE.
- **`guard_review_write()`** is BEFORE INSERT/UPDATE on `reviews` and `product_reviews`. It is SECURITY DEFINER so the product-owner lookup doesn't depend on the caller's RLS, and it is executable by no client role.
  - INSERT: refuses a self-review with 42501, "You can't review your own business"; the product's owner is looked up for `product_reviews`.
  - UPDATE: `buyer_id` and the subject can't change. A moved review would leave the old subject's aggregate stale, because the sync triggers recompute only `coalesce(new, old)`.
  - The reply columns revert to the stored value (NULL on insert) unless the flag is on. A buyer's forged reply is dropped silently rather than raising, so a normal edit that happens to send them still works.
- **Client:** `src/lib/queries/reviews.ts` is the only module that reads or writes these tables. `fetchMyReviews` powers `/profile/reviews`, filtering on `buyer_id` and never on RLS. `fetchVendorProductReviews` scopes `product_reviews` with a `products!inner` join on `vendor_id`. Updates and deletes `.select("id")` and throw on zero rows (`assertChanged`).

### Notable functions / RPCs

`approve_vendor_content`, `approve_vendor_content_bulk`, `reject_vendor_content`,
`resolve_conversation_review`, `submit_report`, `set_account_status`, `regex_probe`,
`notify`, `account_is_active`, `is_admin`, `is_conversation_member`, `owns_product`,
`owns_rfq`, `get_vendor_plan`, `expire_subscriptions`, `grant_ad_verification`,
`vendor_buyer_geography` (aggregate-only buyer geography; see below),
`increment_product_view`, `increment_product_enquiry`, `increment_video_view`,
`log_engagement_event` (the only write path into `engagement_events`),
`sync_video_likes_count` (trigger fn), `next_invoice_number`,
`reply_to_review`, `reply_to_product_review`, `guard_review_write` (trigger fn), `user_has_password`.

Enforcement pattern used throughout: **RLS decides who may touch a row; BEFORE triggers
decide which state transitions are legal.** Moderation RPCs are `SECURITY DEFINER` and
carry no `EXECUTE` grant to `PUBLIC`. See Known Constraints below for the invariants that
must not be undone.

### Plan caps — the lead cap counts what the dashboard shows, and holds under concurrency (2026-09-16, 2026-09-23)

**The lead cap is off (RFQ/leads R2, Mitra 2026-10-02).** Every plan's `leads_per_month` is -1
and `enforce_lead_cap()` returned early for a negative cap, so no quote was refused for a count.
**Since 2026-12-05 the trigger, `enforce_lead_cap()` and `lead_cap_used()` are dropped** (VS-D2, migration
`20261205170000`, Mitra: "Drop them all"); `get_vendor_plan()`'s `leads_used` stays; nothing in the app shows the count.
What follows is the record of how the cap worked, for if one returns. The product cap below is unchanged. Migration `20261002200900_leads_same_on_every_plan.sql`.

`get_vendor_plan()` is the source of truth for what a vendor is shown; the four BEFORE
triggers (`enforce_product_cap`, `enforce_lead_cap`, `enforce_catalogue_plan`,
`enforce_ad_location_scope`) enforce it and must agree with it. For leads they did not.

- **What counts.** A lead is a distinct **open-marketplace** RFQ (`rfqs.vendor_id is null`)
  the vendor quoted inside the window. The window is the subscription period for an active
  paid plan, otherwise the calendar month. A reply to a request **addressed to the vendor**
  (`rfqs.vendor_id = vendor`) is not counted, and, since Andy's decision of 2026-09-22, is
  never refused either. `enforce_lead_cap()` returns early for it before any cap lookup.
- **Why the counting and the target check are SECURITY DEFINER helpers.**
  `enforce_lead_cap()` is SECURITY INVOKER and must stay so. Its first line,
  `if current_user <> 'authenticated' then return new`, is how it tells a signed-in request
  from a migration or service_role, and inside a definer function `current_user` is the
  owner, so the cap would silently switch off. But running as the vendor, anything it reads
  from `rfqs` is filtered by `rfqs_select`, which shows a targeted RFQ to its vendor only
  while `status = 'active'`. So an in-trigger join or lookup gets **closed** RFQs wrong:
  - a count would drop quotes on RFQs closed since, handing the slot back (a cap bypass;
    shown 7 vs 8 in a purpose-built rolled-back scenario). This still matters after the
    closed-RFQ rule below, because the count covers quotes made before the RFQ closed;
  - a target lookup would read NULL (the vendor's own read of a closed RFQ returns 0 rows,
    shown over real HTTP). The closed-RFQ rule now refuses that quote before the lead cap
    runs, so this helper is defence in depth.
- **The helpers.** `lead_cap_used(p_vendor, p_since)` (migration `20260916181213`) and
  `rfq_targets_vendor(p_rfq, p_vendor)` (`20260923074903`). Both are
  `STABLE SECURITY DEFINER`, `search_path = public`, and raise `42501` unless `p_vendor` is
  the caller or an admin. `is distinct from` keeps that closed with no JWT. EXECUTE goes to
  `authenticated` + `service_role` only, because the trigger runs as the vendor and needs it;
  anon is revoked by name, not just PUBLIC. `rfq_targets_vendor` deliberately returns a
  boolean for the caller, not the RFQ's target vendor id: a definer function returning
  `rfqs.vendor_id` for any id would reveal to any signed-in user what `rfqs_select` hides.
- **A quote needs an RFQ open to that vendor** (`enforce_quote_rfq_open()`, trigger
  `trg_quotes_accepting_rfq`, BEFORE INSERT OR UPDATE OF `rfq_id, vendor_id`, migration
  `20260923081708`). The rule: `rfqs.status = 'active'`, and a request addressed to a vendor
  may only be quoted by that vendor.
  - It applies to every role. It is SECURITY DEFINER because it must read the RFQ whatever
    its visibility, and it has no `current_user` test for definer rights to break. EXECUTE is
    revoked from every client role; a trigger function fires without it.
  - BEFORE INSERT fires before ON CONFLICT is resolved, so `submitQuote()`'s upsert cannot
    revise a quote on a closed request. An UPDATE that keeps both ids (the buyer's accept or
    reject, the upsert's DO UPDATE) returns at once.
  - Name order (`trg_quotes_accepting_rfq` < `trg_quotes_lead_cap`) makes it fire first, so
    a closed request reports `P0001 This request is closed…`, not a cap hit. A request
    addressed to another vendor gets `42501`.
- **Concurrency: one cap check per vendor at a time** (migration `20260923082118`).
  `enforce_product_cap()` (after its "takes a slot" early return) and `enforce_lead_cap()`
  (after its INSERT-only early return) take `pg_advisory_xact_lock(hashtext(vendor_id::text))`
  before counting.
  - Without it, real concurrent HTTP inserts at one free slot got through 2–5 at a time:
    product cap over in 5 of 5 rounds (peak 6/2), lead cap in 4 of 5 (11/10). With it,
    exactly 1 of 10 and 1 of 20 in all 20 rounds, at the same latency (~0.3–1.0 s per batch of
    10–20).
  - Correct only because each plpgsql statement in a VOLATILE function takes a fresh snapshot
    under READ COMMITTED, which is PostgREST's default. The waiter's count therefore sees the
    row the holder committed.
  - The key is per vendor, so vendors never wait on each other. The two triggers share the
    key, so one vendor's product and quote writes queue behind each other for milliseconds.
    Nothing else in the database takes advisory locks.
  - `enforce_ad_location_scope()` and `enforce_catalogue_plan()` take no lock: each checks
    only the row being written and counts nothing, so there is no race to close. The
    migration's final block proves each function changed by exactly the lock lines (md5 of
    the new definition minus the block = md5 before).
- **Re-runnable live checks,** all real HTTP as `loadtest-*` accounts, writing only
  `[LOADTEST]` rows on `[LOADTEST]` RFQs. **Since the 2026-09-23 cleanup those accounts no
  longer exist, so none of these runs until a new load-test population is created:**
  - `scripts/lead-cap-repro.mjs`: count agreement (removed 2026-12-05 with the lead cap's functions).
  - `scripts/targeted-lead-cap-check.mjs`: the targeted exemption; its `--closed` step now
    expects "closed".
  - `scripts/quote-rfq-open-check.mjs`: closed, other-vendor and post-close revision, 6
    cases.
  - `scripts/cap-race-check.mjs`: N concurrent inserts at one free slot, for products or
    quotes. It cleans up after each round.
- **Lapsed subscriptions** are also marked lapsed in the raw columns by the
  `subscription-expiry-sweep` cron job (daily 03:29 UTC, `20260916180244`). The triggers
  never relied on it: each re-checks `status = 'active' and current_period_end > now()`.

### `engagement_events` — visit-level tracking (migration 20260907170000)

**Filename does not match the recorded version, and that is expected.** `apply_migration`
over MCP stamps its own timestamp: this file is `20260907170000_engagement_events.sql`
locally but `supabase_migrations.schema_migrations` records version `20260907191048`, name
`engagement_events`. The same is true of `20260907180000_vendor_store_unit_and_
recommendations.sql`, recorded as `20260907182703`. A future `supabase db push` will
therefore see both as unapplied and try to re-run them — harmless here, because this
migration is written to be idempotent throughout (`create table if not exists`,
`drop policy if exists` before each `create policy`, `create or replace function`,
`create index if not exists`). Keep it that way, or rename the file to the recorded version
before anyone links the CLI.

**Status: APPLIED 2026-09-08.** Live on the project, verified by
`scripts/engagement-events-check.mjs` (19/19) plus an end-to-end run through the app. The
`installed: false` path below is retained deliberately — it is what a fresh branch database
or a restored-from-before-this-date environment will hit, and it must keep saying "not
switched on" rather than "no data" there.

```
id uuid pk · event_type text check(product_view|profile_view|search_impression|
  search_click|ad_impression|ad_click|cta_click) · vendor_id uuid not null →vendor_profiles
  · product_id uuid →products · ad_id uuid →advertisements · viewer_id uuid →profiles
  (null = signed out) · session_id text · source text check(organic_search|category_browse|
  recommendation|ad|external|direct) · query_text text · cta_name text · created_at timestamptz
index (vendor_id, created_at desc) · (vendor_id, event_type, created_at desc)
```

**One table, seven event types — not four tables.** Every panel this feeds is "group this
vendor's events by `<dimension>` over `<window>`". Four tables would mean four near-identical
schemas, four RLS policies to keep in step, four `(vendor_id, created_at)` indexes and a
UNION in every query that spans them — and the queries do span them, because "ad-attributed
profile views" is an ad event and a profile event at once. The type-specific columns are all
nullable and cheap.

**RLS: SELECT-only, and there is deliberately no INSERT policy at all.** Writes go
exclusively through `log_engagement_event`, a `SECURITY DEFINER` function, mirroring
`increment_product_view`. `viewer_id` is taken from `auth.uid()` *inside* the function and is
never a parameter — a client that could name the viewer could forge every unique-visitor and
attribution figure on the page. The vendor is likewise derived server-side from the product
or ad wherever one is named. `SELECT` is `(vendor_id = auth.uid()) or is_admin()`; a buyer
cannot read the events they generated, so `viewer_id` never becomes a way to enumerate who
looked at what. The function swallows every error: this is fire-and-forget telemetry sitting
in front of a buyer's navigation.

**The counters are NOT replaced.** `products.views_count` and
`advertisements.impressions/clicks` still run exactly as before — the buyer feed sorts on
one and the campaigns table reads the others, and they carry history predating this table.
Each client call site now does both writes side by side, under the *same* dedup key where one
exists (ProductDetail's `cosora.viewed.<id>` session key), because two different dedup rules
would make the counter and the event log disagree about the same visit. This is deliberately
NOT done by editing `increment_product_view` / `ad_impression` / `ad_click`: their bodies are
not reproduced in this repo's migration history, and `create or replace`-ing a function from
a guess at its body is how a `status = 'live'` filter silently disappears from production.

**The status guard is why the write path is a function and not an INSERT policy.** The
counter RPCs are one line each and each carries a filter — `increment_product_view` only
counts a `status = 'live'` product, `ad_impression`/`ad_click` only an `status = 'active'`
ad. `log_engagement_event` repeats exactly those filters for the three event types that
mirror a counter, so the log and the counters can never tell different stories about one
visit. Without it a vendor previewing their own `under_review` listing would bump no
counter but would log a `product_view` against themselves, quietly poisoning their own
analytics with their own page refreshes. The guard is scoped to those three types only: a
`cta_click` that happens to name a non-live product is still a real button press and is
still recorded. Proved in a self-rolling-back `DO` block — see `documentation/test.md`.

**Three states, not two.** Before the migration is applied PostgREST answers `PGRST205`.
`useEngagementWindow` reports `installed: false` for exactly that code and rethrows anything
else, and the `EventPanel` component renders "not switched on" — distinct from the genuine
empty-window message. Collapsing them is how a broken page passes for an empty one.

**`source` is resolved by a short-lived marker, not by router state.** The value is known at
the *origin* (the search page knows the click was a search result) but needed at the
*destination* (ProductDetail logs the view). Threading it through would mean adding state to
every `<Link to="/product/...">` in the buyer app. Instead `markNavSource()` writes a
`sessionStorage` marker and `consumeNavSource()` reads-and-clears it with a **15-second TTL**
— without the TTL, a stale marker from a search ten minutes ago would relabel a later direct
visit as organic search, which is worse than the honest `'direct'` default.

**`session_id` is `sessionStorage`, deliberately not `localStorage`.** It is a fallback for
counting one anonymous browsing session as one visitor, not a durable identifier for a
person; it dies with the tab, and the server ignores it entirely once `auth.uid()` is
non-null. Unique visitors are `count(distinct coalesce(viewer_id, session_id))` and are shown
**alongside** total views, never instead of them, labelled as a lower bound.

### `vendor_buyer_geography` — buyer geography without exposing buyers (2026-09-09)

Signature `(v uuid default auth.uid(), p_days int default 30) returns jsonb`, STABLE
SECURITY DEFINER, `search_path = public` — deliberately the same shape as
`ad_category_benchmarks`, this project's established pattern for "let a vendor see an
aggregate over rows they cannot read individually".

**`buyer_profiles` RLS is UNCHANGED, and that is the design.** The vendor needs counts per
city and must never gain read access to buyer rows; widening that policy even to "buyers who
viewed my products" would hand every vendor a queryable list of their buyers' home cities
joined to names and companies. The join happens inside the function and only tallies come
back. `scripts/vendor-buyer-geography-check.mjs` asserts the vendor still reads zero foreign
`buyer_profiles` rows, so a future change that "fixes" the card by loosening a policy fails
the suite.

**k-anonymity: `min_viewers = 3`.** Any city or state backed by fewer than three *distinct*
`viewer_id`s is folded into an unnamed `other` bucket that still carries the counts, so totals
reconcile (`named + other == events_with_location`, asserted). States are aggregated
server-side rather than rolled up from the censored city list: a state with five viewers
spread over three small cities is safe to name even though none of its cities is, and rolling
up would discard that for no privacy gain.

**Only buyer-initiated events count** — `product_view`, `profile_view`, `search_click`.
`ad_impression` is excluded because an impression is the platform choosing to render
something, not a buyer expressing interest; counting it would let ad spend inflate a map
meant to answer "where is demand".

**Grants are tighter than the function it was modelled on**: `revoke ... from public, anon`
then `grant execute ... to authenticated`. An anonymous caller has no vendor identity to be
granted one. See the NULL-guard entry in `claude.md` for why the self/admin check also had to
`coalesce`.

**No map ships yet, and the reason is a dependency fact.** The spec assumed MapLibre GL JS was
already available "so no new dependency" — that is true of **Cosora-Admin, a separate repo**.
`maplibre-gl` is not in this project's `package.json` and is not installed. The card renders a
ranked state/city list plus the coverage line; `states` is already shaped for a choropleth, so
adding the map is additive. Adding the dependency needs a decision about ~800 KB on a bundle
already at 745 KB gzipped and a runtime tile-provider dependency.

### Storage buckets

- `product-images` — public; insert policy is uploader-scoped
  (`(storage.foldername(name))[1] = auth.uid()::text`). Review photos live here under
  `${buyerId}/reviews/…` — **not** a separate bucket.
- `product-videos` — holds both videos and their posters. MIME allowlist must keep
  `image/jpeg` + `image/webp`; `file_size_limit` 50 MB. Raising that cap has a
  dashboard-first ordering that cannot be skipped — see "Raising MAX_VIDEO_BYTES" in
  `claude.md`. Reconciling objects against rows: `documentation/orphan-reconciliation.sql`
  (read-only by design; the delete step is deliberately a human one).

### Video closeup engagement — why three different shapes

`product_videos` carries two counters and has two companion tables, and the differences
between them are deliberate rather than incidental:

- **`views_count`** — monotonic. A view happened and cannot un-happen, so `+1` forever is
  the correct semantic and a `SECURITY DEFINER` RPC (`increment_video_view(p uuid)`,
  scoped to `status='live'`) is enough. Exactly mirrors `increment_product_view`; a buyer
  owns no video row, so the write cannot be a client UPDATE. Dedup is the caller's
  responsibility — `recordVideoViewOnce` in `lib/queries/videoEngagement.ts` layers an
  in-memory `Set` under `sessionStorage`, because a reel slide re-activates and remounts
  in a way a product page never does.
- **`likes_count` + `video_likes`** — a like is a *toggle*, so it needs a row that can be
  deleted, not a number that only grows. The join table is the source of truth (and the
  only way to answer "did I already like this?"); the counter is a denormalisation the
  feed sorts and renders from, maintained by `sync_video_likes_count` (AFTER INSERT/DELETE,
  `SECURITY DEFINER`, floored at 0).
- **`saved_videos`** — same RLS shape as `saved_items` but deliberately outside
  `savedStore.ts`, because that store models folders-of-products and a saved video has no
  folder. Kept separate from the in-session `bookmarkedVideoIds` signal that
  `rankVideoCloseUps` reads: durable saves and this-session interest answer different
  questions.

### Bunny Stream — the first non-Supabase media provider (built, deployed, verified end to end)

The first time this codebase delivers media from somewhere other than Supabase Storage,
and the first time an edge function mints a signed upload URL. Both are new patterns, so
the reasoning matters more than the mechanics.

**Why a server hop at all.** Every other upload here goes browser→Supabase Storage
authorised by RLS on `storage.objects`. Bunny's TUS upload is authorised by
`SHA256(library_id + api_key + expiration + video_id)`, which cannot be computed in a
browser without shipping the key. Hence `bunny-upload-url` — the only thing in either repo
that holds `BUNNY_API_KEY`. The **Library ID is not and cannot be a secret**: Bunny
requires it as a plain `LibraryId` header on the client's own request.

**Three functions, all `verify_jwt = true` in `config.toml`** (load-bearing: each decodes
the JWT payload without verifying the signature, exactly as the payment functions do, which
is sound only because the platform validated it first):

| Function | Caller | Authorization |
|---|---|---|
| `bunny-upload-url` | vendor | must have a `vendor_profiles` row **and** `account_status='active'`; fails closed on lookup error. Also serves `{"probe":true}`, a config check that creates nothing. |
| `bunny-delete-video` | vendor or moderator | resolves the `product_videos` row by id and reads owner + GUID **from the row** — never from the request body |
| `bunny-reconcile` | `super_admin` / `product_moderator` | read-only two-way diff of the library against `bunny_video_id` |

**Why the delete function takes a row id, not a GUID.** `pvideos_select` is
`status='live' OR vendor_id=auth.uid() OR is_admin()`, so every live row's
`bunny_video_id` is readable by anon with the publishable key in the bundle. It is an
attacker-known value. Ownership must come from the row.

**Provider selection is a runtime fallback, not a build flag.** `createProductVideo` asks
`bunny-upload-url` for a slot; `not_configured` (a **200**, per the `razorpay-create-order`
convention) means Bunny was never set up and the original Supabase path runs unchanged.
Every other error throws. This is why the migration can ship dark — and why it is silent,
so `scripts/bunny-config-check.mjs` and the provider census in
`documentation/orphan-reconciliation.sql` exist to tell you which path is actually running.

**Two coupled constants.** `UPLOAD_WINDOW_SECONDS` (6h) bounds the whole upload, not its
start, because tus-js-client resends the auth headers on every PATCH and Bunny re-validates
per chunk. `bunny-reconcile`'s `ORPHAN_MIN_AGE_HOURS` (8h) must stay above it — that
inequality is what makes the age guard *provable* (an upload cannot outlive its signature)
rather than the estimate the storage-side reconciliation settles for.

**Verified end to end on 2026-09-06** by `scripts/bunny-e2e-check.mjs`, which uploads the
platform's own 478×850 vendor clip through the real chain — slot, TUS, encode, row insert,
delete — and asserts each step against Bunny's API. Two things it settled, both of which
had looked like blockers:

1. *Hotlink protection is on, and playback is fine.* The library blocks direct URL file
   access, so every playback URL 403s a blank-`Referer` request and returns 200 from
   `localhost:8080` and the production origin. A script `HEAD` looks exactly like a
   hotlink; a `<video>` element does not. Probing without a Referer once produced a
   false "catalogue-wide 403" report, so the check now probes both shapes and treats the
   blank-referer 403 as the *expected* negative control.
2. *The rendition is derived, not hardcoded.* Bunny only builds renditions the source
   supports: the 478×850 clip yielded 240p/360p/480p and no 720p. `pickRendition()` picks
   from the client-probed dimensions (shorter edge, small tolerance — 478 selects 480p,
   which Bunny really built), capped at 720p. The e2e check asserts the chosen rendition
   is one Bunny actually produced, which is what makes it a tested rule rather than a guess.

**The CDN is not a usable oracle for "does this file exist"**, both because of the referer
rule above and because a protected zone answers identically for present and absent files.
So the check asserts through `bunny-reconcile`, whose `library` block carries `status`,
`encodeProgress`, `availableResolutions`, `hasMP4Fallback` and `thumbnailFileName` per
video for exactly this purpose. Deploy order and the non-retroactive settings are in
`claude.md`.

**And the CDN is not a usable oracle for "does this file *play*" either — which is why
this provider is verified at two layers, not one.** The referer rule means Node can only
ever establish that Bunny's *API* reports a healthy asset; it structurally cannot decode
one. `tests/video-closeups-bunny.spec.ts` closes that gap in Chromium, which sends a real
`Referer`: it asserts `readyState >= 2` and `videoWidth > 0` on the stored MP4 in both the
Cosora-Admin moderation player and the buyer reel, drives an approval through the real
admin UI and reads the resulting `status` back from Postgres independently, and proves the
renamed-`.mov` rejection with a request spy rather than a toast — the brief's claim is
"rejected *before any upload attempt*", and only the spy tests that. The split follows the
boundary `chat-pipeline.spec.ts` already draws against `chat-pipeline-matrix.mjs`, for the
same reason: the failure worth catching is a correct database under a UI that has not
caught up.

None of these paths trips `enforce_product_videos_moderation` — it short-circuits on
`current_user <> 'authenticated'`, and a `SECURITY DEFINER` function owned by `postgres`
runs as `postgres`. It guards only `status` and `rejection_reason` regardless.

---

#### Bunny's video status enum — read it from Bunny, not from a comment (2026-09-11)

Bunny's API reference defines `status` as 0 Created · 1 Uploaded · 2 Processing · 3 Transcoding ·
4 Finished · 5 Error · 6 UploadFailed · 7 JitSegmenting · 8 JitPlaylistsCreated. Only **4** means
the renditions exist; `tests/video-closeups-bunny.spec.ts` used to treat 3 as finished. Anything
that waits on an encode should also fail fast on 5 or 6, and should create the DB row that owns
the asset *before* it waits, so a timeout never strands a paid video with nothing pointing at it.

## Product search — hybrid FTS + vector (2026-09-07)

### Schema on `products`
| Column | Type | Maintained by |
|---|---|---|
| `category_name` | `text` | BEFORE `INSERT OR UPDATE OF category_id` trigger (`sync_product_category_name`, SECURITY DEFINER — `categories` has RLS) |
| `search_text` | `text` GENERATED STORED | Postgres, from own-row columns incl. `category_name` |
| `fts` | `tsvector` GENERATED STORED | Postgres — **inlines the whole expression**, because a generated column may not reference another generated column |
| `embedding` | `extensions.halfvec(1536)` | `generate-embedding` edge function via `set_product_embedding` |

Indexes: `products_fts_idx` (GIN on `fts`), `products_trgm_idx` (GIN trgm on `search_text`).
**HNSW (`halfvec_cosine_ops`) is deliberately NOT created yet** — it is built after the
backfill, per the standard "index a populated table" ordering. At 26 rows a sequential scan
is faster anyway; add it before the catalogue grows.

`halfvec` rather than `vector`: half-precision halves the index footprint at no measurable
recall cost for OpenAI embeddings. Requires pgvector ≥ 0.7 (project is on 0.8.2).

### Pipeline
`products` trigger → `pgmq` queue `embedding_jobs` → `pg_cron` (`embedding-worker`, every
minute, guarded so it fires **only** when a visible message exists **and** the Vault secret
is present) → `net.http_post` → `generate-embedding` → OpenAI `text-embedding-3-small`
(1536 dims, whole batch in one call) → `set_product_embedding` → `pgmq.archive`.

An OpenAI round-trip must never sit on the critical path of a vendor saving a listing, which
is why this is a queue and not an inline call. A message is archived **only after** the row
is written, so failure is the retry.

`pgmq` is not exposed to PostgREST (only `public` and `graphql_public` are), so the worker
reaches the queue through four SECURITY DEFINER wrappers — `embedding_jobs_read`,
`embedding_jobs_archive`, `embedding_jobs_set_vt`, `set_product_embedding` — rather than
widening the exposed schema list and putting the whole queue API on the wire for every key.

#### Throughput (rewritten 2026-09-10)
The cron dispatches `ceil(waiting / 20)` concurrent `net.http_post` calls per tick, capped
at 10. Before this it fired exactly one, which — with `BATCH = 20` per invocation — pinned
throughput at **20 jobs/minute regardless of backlog**, measured: 300 jobs drained at
exactly 20/tick, no faster with 300 waiting than with 20. That was 25 minutes before a
500-listing bulk import became searchable. It is now ~2.5 minutes; a 200-job burst drains
in **one tick / 25 seconds**.

This is safe because `pgmq.read()` sets the visibility timeout in the same statement that
returns the rows, so concurrent invocations get disjoint message sets — demonstrated on this
database (30 queued, two reads claimed 20 and 10, **overlap 0**). `VT_SECONDS = 90` exceeds
the 60-second tick, which is what makes it hold across ticks as well as within one.

The cap of 10 exists because these are real concurrent OpenAI calls; uncapped, a large
backlog converts a throughput problem into a rate-limit problem. Raise it only after
checking the account's actual rate limits.

#### Failure handling
A batch that OpenAI rejects leaves **every** message queued — that is what made the 3-day
billing outage self-healing. Added 2026-09-10: exponential backoff (90 s → 1 h, keyed on
`read_ct`) on 429/5xx so a rate-limited account is not hammered at a fixed cadence; a non-429
4xx deliberately does **not** back off, since waiting cannot fix a malformed request. Jobs
are dead-lettered to the pgmq archive after `MAX_ATTEMPTS = 5` deliveries, and input text is
truncated to 30,000 characters. Both guard the same latent failure: `search_text`
concatenates `products.description`, the table has **no length constraint**, and one
oversized row would 400 the whole batch of 20 — failing 19 innocent jobs on every retry,
permanently.

#### Vendor catalogue recompute — asynchronous since 2026-09-10
`recompute_vendor_catalog_embedding` used to run **inside** the product write trigger.
Measured at ~1,000 live listings it cost **0.45–1.4 s per write**, in the vendor's own
transaction, and was O(N²) across a bulk import. It now enqueues into
`vendor_catalog_recompute_queue` — a table keyed on `vendor_id`, so repeated writes for one
vendor collapse to a single pending row (that dedupe is why it is a table and not pgmq) —
drained by the `vendor-catalog-recompute` cron. Product writes are now **5–8 ms**.

The trade is that `catalog_embedding` is eventually consistent by up to one tick. That is
acceptable because it feeds **only** RFQ↔vendor matching; a vendor's own listings still
appear in buyer search immediately, via `products.embedding` on a different path.

#### Observability
- `embedding_pipeline_health()` — point-in-time verdict, service_role only. **Must stay cheap:
  both health crons call it.** Until 2026-09-23 its `worker_last_run` / `worker_last_failure`
  columns did `max(start_time) from cron.job_run_details … where jobname='embedding-worker'`,
  a full parallel seq scan of pg_cron's whole run history. That table is never pruned and has
  no `jobid` index; it is owned by `supabase_admin`, so `postgres` cannot add one.
  - The cost: 120 MB, 50,692 rows, 63% of the database. 1.26 s per read on an idle system,
    ~3 s per health call on average, and **64 s** once, during the 50-VU load test, when
    PostgREST's pool ran dry (Master Prompt 12 Part F).
  - The fix (migration `20260923093304`): the newest worker run is found by walking `runid`
    backwards (exact, 6 buffers). The newest failure is searched only among the latest 5,000
    cron runs (~1.4 days). The whole call now takes ~24 ms.
  - Rule for anything new that reads `cron.job_run_details`: `order by runid desc limit n`,
    never `max()` or `where jobid =` over the whole table.
- `embedding-health-log` cron (*/10) → `embedding_pipeline_health_log`, 90-day history, and
  notifies admins **on transition** into a bad state only.
- `embedding-health-alarm` cron (5-55/10) → RAISEs when unhealthy, so it surfaces in
  `cron.job_run_details`. Split from the logger because pg_cron runs each job in one
  transaction and a RAISE would roll back the log row it just wrote.
- `embedding_usage_daily` view — jobs/day/source, chars, a crude `est_usd` (~4 chars/token,
  for spotting a 10× jump, **not** an invoice) and avg/max queue lag. Needs no new logging:
  pgmq's archive already retains `enqueued_at` and `archived_at`.

#### Where the alert actually surfaces (2026-09-10)
Three places, in increasing order of how hard they are to miss:

1. **`cron.job_run_details`** — `embedding-health-alarm` RAISEs, so a bad state is a failed
   run. Requires someone to look.
2. **In-app notifications** — a transition into a non-OK state writes one `kind='system'`
   row per active admin (`admin.admin_users where is_active`, joined through `profiles` for the
   `notifications.profile_id` FK; since admin-schema separation Phase 5c, 2026-09-22, when
   `profiles.is_admin` was dropped). These render in the BUYER/vendor app's `/notifications`
   (it filters no `kind` and falls back gracefully on unknown ones) and, since 2026-09-10,
   on **Cosora-Admin's System Health page**, which reads
   `admin_embedding_pipeline_health()` — a SECURITY DEFINER RPC gated on
   `super_admin`/`vendor_ops`. The log table itself stays service_role-only with RLS on and
   no policies; it is deliberately not widened to `authenticated` to make that page
   possible.
3. **An outbound webhook, opt-in.** `notify_embedding_alert_webhook()` POSTs via pg_net to
   the Vault secret `embedding_alert_webhook_url`, **CRITICAL only**. This project has no
   email sender, Slack app or webhook integration, so this is the cheapest path out of the
   app: it is completely inert while the secret does not exist (no call, no error), and an
   admin can point it at any URL that accepts a JSON POST — Slack incoming webhook, Discord,
   PagerDuty Events v2, an internal receiver — **without a redeploy**.

   WARN deliberately stays in-app. WARN is what a transient backlog produces, and paging on
   it is how an alert channel gets muted — the same reasoning behind notifying on the
   transition rather than on every 10-minute sample.

**Nobody is paged.** All three surfaces are pull, or push into a channel that must first be
configured. Closing that properly needs an on-call integration this project does not have.

`set_product_embedding` writes `embedding`, which is **not** in the enqueue trigger's column
list. That is load-bearing: without it every successful embedding would enqueue another one,
forever.

### RPCs
| Function | Used by | Notes |
|---|---|---|
| `match_products(query, query_embedding, match_count, boost_weight)` | `search_products` | RRF k=60 over two ≥40-deep lists; boost applied **after** fusion as `× (1 + 0.05 × tier)`, max 1.20 |
| `search_products(query, match_count)` | `useProductSearch` | Resolves the cached vector server-side; returns `embedding_used` so the UI can admit a keyword-only degrade |
| `related_products(p_id, match_count)` | `useYouMightLike` | Cosine NN with a same-category fallback; the two branches are mutually exclusive by construction |
| `search_suggestions(q, max_results)` | `useSearchSuggestions` | Keyword-only autocomplete over real categories / products / vendors |

All are `STABLE SECURITY DEFINER` with `set search_path = public, extensions` — pgvector's
`<=>` is unresolvable without `extensions` on the path. Because SECURITY DEFINER bypasses
RLS, the explicit `status = 'live'` filter inside each is the **only** thing keeping drafts
out of buyer results.

### Query-embedding cache
`search_query_embeddings (query_norm PK, embedding, hits, created_at, last_used_at)`, RLS on
with **no policies** — service_role / SECURITY DEFINER only. Warmed by the `embed-query` edge
function, read by `search_products`. The vector never crosses the wire to a browser.

### Edge functions
- **`generate-embedding`** — queue drainer. `verify_jwt = true` **plus** an in-handler
  `role = 'service_role'` check, because the anon key ships in the client bundle and
  `verify_jwt` alone accepts it. Anon → 403, verified.
- **`embed-query`** — buyer-facing cache warmer. Returns a status, never the vector.
  Deliberately a separate function so an auth mistake here cannot expose the drainer.
  Cost exposure: one OpenAI call per *novel* query (a cached phrase costs nothing). **Rate limited
  since 2026-09-10** by `embed_query_rate_check()` (migration `20260910160000`): a fixed-window
  counter in `embed_query_rate_limit`, 30 novel queries per IP per 5 min and 10,000 globally per
  hour. It is metered ONLY on a cache miss, returns `{ ok: false, error: "rate_limited" }` at 200
  (search degrades to keyword-only), and fails OPEN if the limiter errors. Changelog: 2026-09-10
  (Master Prompt 6). The same table and pattern were then reused for `image-search` under `img:`
  keys — see "Photo search" below and the changelog entry "Photo search now refuses non-product
  images and is rate limited" (2026-09-10). *(This line previously said "no rate limit"; it went
  stale on 2026-09-10 and was corrected 2026-09-11.)*

Both follow the project's `not_configured`-as-200 convention and carry a `{"probe":true}`
branch that reports configuration without spending a token.

### Photo search — `image-search` (rate limit + Structured Outputs, 2026-09-10)

Photo → vision model → a short text query → the normal catalogue search (`/search/results?q=`).
The photo is never matched against product images; that design is deliberate and unchanged.
`verify_jwt = true`. The client downscales large photos to a 1024px longest edge before sending
(`compressForUpload()` in `src/pages/Search.tsx`, since the model runs at `detail:"low"`).

**Response contract** (all HTTP 200 except a malformed request):

| Body | Meaning | Search.tsx toast |
|---|---|---|
| `{ query }` | apparel/textile photo, described in 3–6 lowercase words | none — runs the search |
| `{ error: "no_match" }` | the model's verdict: not a product photo (or a safety refusal) | "Couldn't recognise that image" |
| `{ error: "rate_limited" }` | over an `image_search_rate_check` budget | "Too many photo searches" |
| `{ error: "not_configured" }` | `OPENAI_API_KEY` missing | "Image search isn't set up yet" |
| `{ error: "vision_failed" \| "request_failed" \| "bad_model_output", detail? }` | a service failure | "Image search unavailable" (the generic fallback) |
| 400 `{ error: "no_image" \| "bad_json" }` | malformed request; returns before the limiter | generic catch |

Every code has its own branch in `handleImageFile`. The fallback is the *generic* failure copy on
purpose: a new code added later must never borrow "couldn't recognise", which blames the photo.

**Structured Outputs.** The Chat Completions call sends
`response_format: { type: "json_schema", json_schema: { name: "image_search_result", strict: true,
schema: { is_apparel_or_textile: boolean, query: string | null }, both required,
additionalProperties: false } }`. The prompt tells the model to describe the item ONLY when the
photo clearly shows an apparel, fabric, trim, accessory or other textile/fashion product, and
otherwise return `false` / `null` — "do not guess". The function parses `message.content` as JSON;
`is_apparel_or_textile !== true` or an empty query → `no_match`; a `message.refusal` → `no_match`;
unparseable content → `bad_model_output`. `max_tokens` went from 40 to 80 because the JSON envelope
adds ~15 tokens and a truncated object cannot parse. Model unchanged (`gpt-4o-mini`,
`IMAGE_SEARCH_MODEL` overridable). Confirmed live on 2026-09-10: the API accepted the schema, a real
garment photo still returned `men white t-shirt`, and a generated solid-colour square returned
`no_match`, where the old prompt had produced "men blue denim jacket".

**Rate limit — `image_search_rate_check(p_ip, p_user_id default null, p_ip_limit default 10,
p_ip_window_secs default 600, p_global_limit default 300, p_global_window_secs default 3600)
returns boolean`** (migration file `20260910190000_image_search_rate_limit.sql`, recorded in the
database as version `20260910132753`). A structural copy of `embed_query_rate_check`: the same
fixed-window UPSERT (`on conflict (caller) do update`, window reset by a `case` on
`window_start < now() - make_interval(...)`), the same global-before-per-IP ordering, SECURITY
DEFINER with `search_path = public, extensions`, EXECUTE revoked from `public, anon, authenticated`
and granted only to `service_role` (checked: `has_function_privilege` false for anon/authenticated).
It **reuses `embed_query_rate_limit`** with new, namespaced keys, so the two budgets never collide
and embed-query's own keys and rows are untouched:

| Key | Budget | Notes |
|---|---|---|
| `img:global` | 300 / hour | Checked first. The one ceiling that bounds total spend however many IPs or accounts the calls come from |
| `img:ip:<addr>` | 10 / 10 min | Leftmost `x-forwarded-for`; empty → the shared `img:ip:unknown` bucket |
| `img:user:<uuid>` | 10 / 10 min (reuses `p_ip_limit`/`p_ip_window_secs`) | Only when the JWT has a `sub`. The only bucket a caller cannot spoof |

A call that fails an earlier bucket does not increment the later ones. Two differences from
embed-query, both deliberate:
- **Every call is metered.** embed-query meters only a cache MISS because a cache hit costs nothing;
  image-search has no cache, so the check runs on every request that would reach OpenAI (after the
  `no_image` / `not_configured` early returns, which cost nothing).
- **The user id comes from the JWT payload without re-verifying the signature.** `verify_jwt` has
  already rejected an invalid token before the handler runs; decoding `sub` is therefore safe.
  An anon-key token has no `sub`, so anon callers get the global + IP buckets only.

**Fail-open lives in the edge function, not the SQL.** Exactly as embed-query: the SQL function has
no exception handler, and the TypeScript `catch` around the RPC lets the request through. A limiter
outage costs a bounded amount of extra spend, not a feature outage.

**`x-forwarded-for` on this deployment — what was actually tested (2026-09-11).** The 2026-09-10
version of this paragraph rested on one anecdote. An anon call carrying a forged `zz-xffprobe-…`
was counted under the real address, but that value was not even a syntactically valid IP, so a
gateway that merely dropped malformed values would have produced the same result. Community reports
also disagree about whether Supabase appends the real IP after a forged prefix or replaces the header
outright. So it was measured directly.

- **Method.** A temporary build of `image-search` (v6) answered a one-off nonce by echoing its
  IP-related headers, before the limiter and before any OpenAI call. v7 removed it; the nonce now
  gets `400 no_image`. The client's public IPv4 was confirmed independently by three outside
  services (api.ipify.org, api64.ipify.org, ifconfig.me) as `136.233.9.123`. The machine has no
  public IPv6.
- **Cases**, 3 requests each through Node `fetch`, plus case (c) once through `curl`:

  | Case | Sent | `x-forwarded-for` that reached the function |
  |---|---|---|
  | a | no forged header | `136.233.9.123,136.233.9.123, 13.248.105.x` |
  | b | `x-forwarded-for: 203.0.113.7` | identical shape; `203.0.113.7` absent |
  | c | `x-forwarded-for: 203.0.113.7, 198.51.100.9` | identical shape; both forged values absent |
  | d | `x-forwarded-for: zz-xffprobe` (non-IP) | identical shape |
  | e | `x-forwarded-for: 2001:db8::1` (IPv6) | identical shape |
  | f | `x-real-ip: 203.0.113.50` only | identical shape; `x-real-ip` **not present at all** |

  `cf-connecting-ip` carried the real address in every request; no `forwarded` header arrived.
- **Conclusion for this deployment.** The header is rebuilt at the edge. **No forged value
  survived in any position**, so position 0 is always the caller's real address and
  `.split(",")[0]` is correct. The **last** entry was an upstream proxy address that changed from
  request to request (`13.248.105.16`–`.46`). The "take the last entry" hardening that is often
  recommended for `x-forwarded-for` would therefore have been a **bug here**: every caller would
  have been bucketed by a shared proxy address.
- **Limits of the claim.** One date, one IPv4 client, one route to the platform. This is observed
  behaviour, not a documented Supabase guarantee. Re-run the probe after any sign the proxy chain
  has changed.

`embed-query` parses the header identically but was not itself probed. That is an open item in
`documentation/securityflags.md` (2026-09-11), to be confirmed the next time that file is touched.

**Housekeeping** comes from the existing nightly `prune-embed-rate-limit` job, unchanged: it deletes
every row whose caller is not exactly `'global'` and whose window is a day old. That includes all
`img:*` rows; a stale `img:global` pruned this way is simply recreated on the next call.

**Known trade-off (same as embed-query):** the global bucket is shared, so a caller who burns 300
calls in an hour disables photo search for everyone until the window rolls. The alternative is an
unbounded bill. Raise `p_global_limit` in the edge function's RPC call if real traffic approaches it.

Verified by `node scripts/image-search-check.mjs` (see `documentation/test.md`, 2026-09-10).

---

## For You ranking — `for_you_products()` (location soft boost 2026-09-23)

`for_you_products(p_buyer_id, match_count)` returns `(id, distance, source)`. The app
(`forYou.ts`) calls it with `match_count = 200`, which is the whole live catalogue today (26
rows), and orders the already-fetched product pool by the returned rank. It never re-sorts
by `distance`.

- **Three tiers, in order:**
  - `taste`: `buyer_taste_embedding()`, built from the buyer's history.
  - `cold_start`: `buyer_cold_start_embedding()`, from `preferred_categories` through
    `pref_category_map`. Verified in Master Prompt 5 and deliberately left untouched.
  - `popularity`: `enquiries_count, views_count`, with `distance` NULL.
- **Ground rules:** SECURITY DEFINER, STABLE, `search_path = public, extensions`, the
  `auth.uid()` self-access guard (another buyer's feed is 42501), and EXECUTE for
  authenticated and service_role only (not anon). Migration `20260923133539` self-asserts
  all of them after its replace. The function makes no OpenAI calls; it only ranks
  embeddings that already exist.
- **Location soft boost** (migration `20260923133539_for_you_location_soft_boost`):
  - **Vector tiers only.** The sort key is `distance − boost`: 0.05 for a same-city
    product, 0.02 for a same-state one (the larger applies, not both). The returned
    `distance` stays raw.
  - **Same rows.** The candidates are the pre-boost query verbatim, as a CTE (the
    index-served `ORDER BY embedding <=> v_emb`, the same LIMIT). The boost only reorders
    inside it.
  - **No location takes a verbatim branch.** A buyer with neither city nor state runs the
    old query exactly, so an unchanged result holds by construction.
  - **An unmatched city is identical too.** With every boost 0, the order is the same keys
    in the same order. Verified byte-identical against a baseline.
  - **Where a product's location comes from:** `products.location` ("City[, State]": the
    city before the first comma, the state after it), falling back to
    `vendor_profiles.city` / `state`. This mirrors what `products.ts` displays. Matching is
    trim + lower-case equality, so "Navi Mumbai" does not match "Mumbai".
  - **The popularity tier is untouched.** It has no score, and ranking location first
    there would turn the boost into a hard sort.
- **Scale today:** 1 of 7 buyer profiles has a city (demo-buyer, Mumbai), so the boost is
  visible for that buyer only. Its four Mumbai products moved from ranks 8, 17, 18, 19 to
  5, 12, 15, 16; the top 4 (distance 0.20–0.24) held. See `test.md`, Phase 5.
- **Tuning:** the two constants sit at the top of the function body. Raising the city
  boost past about 0.1 would start lifting same-city products over clearly better matches;
  measure against a baseline before changing it.

---

### Buyer interests — `pref_category_map` (Interest Preference v2, 2026-10-11)

- **Vocabulary:** 17 ids plus `others` in `src/lib/buyerCategories.ts`, saved in
  `buyer_profiles.preferred_categories`. `pref_category_map(pref_id, category_id)` says what each covers; it is
  read by `buyer_cold_start_embedding()`, the For You filter and ad targeting (`forYou.ts`), New Arrivals and the
  reels. Families are mapped as "every child of", so a category added there is covered without a migration.
- **Overlaps are allowed** (fabrics ⊂ raw-materials; the old ids' rows overlap the new ones). That is why
  `ForYou.tsx` filters on the set of covered category ids; `categoryToPrefId()` was removed.
- **Old ids:** `tshirts, shirts, coords, dresses, bottomwear, activewear`. Translated once by the v2 migration,
  on every write by `trg_buyer_profiles_interest_ids` (`buyer_profiles_interest_ids_tidy()`, BEFORE INSERT OR
  UPDATE OF preferred_categories; it sorts before the words trigger, which reads the translated list), and by
  `normaliseInterestIds()` on every load in the app (DB and localStorage). The SQL table is in one place,
  `interest_ids_translate(text[])` (immutable, executable by everyone because the trigger runs as the buyer).
  Their map rows stay for a month after the release, for tabs still running the old app.
- **Starting feed:** `buyer_cold_start_embedding()` averages each live product once
  (`category_id in (…covered categories…)`), however many of the buyer's interests cover it (2026-10-12).
- **"Others":** `preferred_interest_other` text, check 1–60 characters, column grants to `authenticated` (select,
  insert, update). `trg_buyer_profiles_interest_other` (BEFORE INSERT OR UPDATE) folds control characters and
  whitespace, maps '' to NULL, nulls the text when `others` isn't in `preferred_categories`, and drops a bare
  `others` (no words) from `preferred_categories`, so a tap on Others followed by a reload saves nothing. The client
  mirrors the tidy (`tidyOtherInterest()`). The registration and profile screens won't save "Others" without words;
  For You saves them 700 ms after typing stops, on blur and when the picker closes, and unpicks an "Others"
  left empty when it closes. Saves to
  `buyer_profiles` run one at a time (`saveChain` in `preferencesStore.ts`), so the last change wins.
  The 60 limit is in characters (code points), as the check counts them (`clipOtherInterest()`).
- **Photos** are in `buyerCategoryImages.ts`, imported only by the picker (`buyerCategories.ts`, which
  the store loads on every page, has none). `vite.config.ts` sets `assetsInlineLimit` so files under
  `src/assets/interests/` are never inlined: the app is one main bundle, and the default put eight of them in it
  as base64 (about 33 KB).

## Key Modules

### Data access — `src/lib/queries/`
`adPerformance.ts`, `ads.ts`, `callAnalytics.ts`, `calls.ts`, `catalogues.ts`, `chat.ts`,
`follows.ts`, `forYou.ts`, `notifications.ts`, `payments.ts`, `products.ts`, `profile.ts`,
`reviews.ts`, `rfqs.ts`, `search.ts`, `subscriptions.ts`, `vendor.ts`,
`vendorAnalytics.ts`, `vendorDashboard.ts`, `vendorDocuments.ts`, `vendorOnboarding.ts`,
`vendorStore.ts`, `videoEngagement.ts`, `videos.ts`.

`search.ts` owns the search read model: `useSearchSuggestions` (debounced autocomplete),
`useProductSearch` (server-ranked results, hydrated through `fetchCatalogueByIds` so search
rows and browse rows share one mapping), and `useDebounced`. Facets are computed over the
returned result set (`SEARCH_MATCH_COUNT = 200`), not over the whole catalogue — a search
page's facet counts describe the results, which is what a buyer expects.

### Vendor store — the profile score is a contract, not a number (2026-09-08)

`calculateProfileScore()` in `vendorDashboard.ts` returns **`{ score, checks }`**, not a bare
integer. The thirteen weighted signals are evaluated once by `profileScoreSignals()`; the
score sums them and `checks` reports each one by key. Three surfaces read it and therefore
cannot disagree: the dashboard ring, the `/my-store` completion bar, and the
`/business-profile-score` checklist — whose tiles are keyed to those same signal names, so a
completed task renders a tick instead of the hardcoded "Missing" every tile used to carry.
`MyBusiness` derives its "N to add" badge from the same list.

**`DEFAULT_PROFILE_SCORE = 45` is a placeholder for a session with no vendor row, and must
never reach a signed-in vendor.** `useProfileScoreState()` enforces that: signed out returns
the placeholder, signed in but still loading returns `isLoading` so the caller renders a
skeleton, and a loaded vendor returns their real score. Returning the placeholder while
loading is what made a real vendor see 45% flash on every page load.

**Storefront presentation lives on the profile, not on the product.**
`vendor_profiles.recommended_product_ids uuid[]` holds the curated, **ordered** subset of live
products in the "Brand's Recommendations" strip. A `products.display_order` column could not
express "these four, in this order" without implying something about the other 200. The ids
are not FK-enforced — a deleted or unpublished product is filtered out on read rather than
cascading a storefront edit.

**Two writers, one picker.** `/onboarding` and `/business-profile` both write
`vendor_profiles.category`, so they share
`src/components/vendor/AddBusinessCategoriesModal.tsx` over
`src/data/businessCategoryGroups.ts`. Likewise `/reviews` and the Business Tools "Get
Reviews" tile share `src/components/vendor/ReviewLinkShare.tsx`, which generates a **real**
QR (the `qrcode` package) for `${origin}/vendor/:id` — the buyer-facing storefront where a
working review modal already lives. Both pages previously drew a lucide `<QrCode>` *icon* and
called it a QR code, and both shared a link to `/reviews`, which is the vendor's own
dashboard.

**KYC is read-only to the vendor and unverifiable by the app.** `vendorDocuments.ts` backs
`/kyc`; `vendor_documents.verified` is flipped by an admin and by nothing in this codebase, so
the only states are *not submitted*, *in review* and *verified*. Onboarding's PAN check is a
**format** check that says "Format looks right" (until 2026-11-13 "Submitted for review", before anything was sent) — it once showed a green "Verified"
tick derived from a regex and a 1.2-second timer, which is the app vouching for a document
nobody had looked at. `saveVendorOnboarding` deletes and rewrites this vendor's rows for the
doc types it is about to insert, so a retried submit does not grow duplicates (there is no
unique constraint on `(vendor_id, doc_type)`).

**Replacing a rejected document (2026-09-11, Master Prompt 8).** That rewrite is now the
shared `replaceVendorDocuments(vendorId, docs)`, used by onboarding and by
`resubmitKycDocument(vendorId, docType, file)`, which is behind `/kyc`'s "Upload a
replacement" control on a rejected row. Order: read the superseded rows' `id, file_url`,
insert the new rows, delete the superseded ones **by id**, then `remove()` their
`business-docs` objects (best-effort, logged). Insert-first means a failed write can
never leave a vendor with no row, where the old delete-first order could. A resubmission
is always a new row because `vendor_documents_guard_review_columns()` forbids a vendor to
touch the review columns and resets them on INSERT. `resubmitKycDocument` removes its
own freshly uploaded object if the row write fails.

**KYC documents are private, and the code makes that hard to undo (2026-09-08).** They were
in the PUBLIC `product-images` bucket, with `getPublicUrl()` stored in
`vendor_documents.file_url` — a PAN card fetchable by anyone with the URL, no auth at all
(confirmed live: an unauthenticated GET returned `200`). Now:

- `uploadKycDocument()` writes to the private **`business-docs`** bucket and returns a
  **storage path**, not a URL. `getPublicUrl()` on a private bucket returns a string that
  400s, which is worse than an error because it looks like it worked.
- The `${vendorId}/kyc/…` path shape is **required**, not cosmetic:
  `business_docs_owner_select` is `foldername(name)[1] = auth.uid() OR is_admin()`, so
  flattening the path breaks ownership.
- Reads go through `signedKycUrl()` (5-minute TTL), resolved **on demand for the one document
  being opened** — never eagerly for a list, because a signed URL is a bearer token.
- `assertKycBucket()` is called at the top of every function that touches a `/kyc/` path, so
  putting one back in a public bucket throws at the call site.
- `scripts/migrate-kyc-to-private-bucket.mjs` moved the three already-exposed objects
  (copy → verify → repoint the row → delete) and proves the negative afterwards.

**A vendor could mark their own KYC verified, and now cannot (2026-09-08).**
`vendor_documents_all` was a single `ALL` policy (split per command in admin completion Phase 12, 2026-10-02) with `(vendor_id = auth.uid()) OR is_admin()`
on both USING and WITH CHECK, so `update vendor_documents set verified = true` from the
client worked — proved against the live project before it was fixed. The anon key ships in
the bundle, so this was a one-line self-service trust badge. The policy is unchanged (a
vendor must still read/insert/delete their own rows); a `before insert or update` trigger
(`vendor_documents_guard_review`) now refuses the four review columns to non-admins, and
`set_vendor_document_verified()` — SECURITY DEFINER, gated to support/super_admin like
`set_account_status()` — is the only way to set them. It requires a reason to reject,
clears the reason on approve, and notifies the vendor.

### Vendor analytics — three modules, one rule (2026-09-07)

`vendorAnalytics.ts`, `callAnalytics.ts` and `adPerformance.ts` are the read model behind
`/analytics`, the `/advertisements` stats strip and the `/quotes` metrics rail. They exist
because those three surfaces previously rendered fixtures, and the rule they enforce is
that **a figure is either counted from a real row or it is not shown**.

**The windowed/lifetime split is the load-bearing idea.** `WINDOW_DAYS`, `inWindow()` and
`inPriorWindow()` scope anything with a real per-row timestamp; `METRIC_SCOPE_NOTE` is the
sentence rendered beside anything backed only by a monotonic counter. Nothing may quietly
sit in between — see "A metric is windowed or it is lifetime" in `documentation/claude.md`.

| Hook / helper | Source rows | Windowed? |
|---|---|---|
| `useVendorOrderValue` → `orderValueSince()` | `quotes` (accepted) × `rfqs.quantity` | yes (`quotes.created_at`) |
| `useVendorResponsiveness` | `conversations` + `messages` | no — measured over all threads |
| `useLeadFunnelData` → `funnelForWindow()` | `rfqs`, `quotes` | yes |
| `useRepeatBuyers` | `calls` + `conversations` + directed `rfqs` | no |
| `useVendorProductRatings` | `products` (live) + `product_reviews` | no |
| `useVendorCalls` → `callAnalyticsForWindow()` | `calls` | yes (`calls.created_at`) |
| `useAdPerformance` → `revenueBookedSince()`, `campaignEconomics()` | `ad_orders` (paid) + `advertisements` | revenue yes; impressions/clicks no |

**Response time from three columns.** `messages` has `(conversation_id, sender_id,
created_at)` and no response-time field or `read_at`. Per conversation, the buyer's first
message and the vendor's first reply after it give one real first-reply delay. The headline
is a 24-hour threshold percentage rather than a mean, and a thread opened **more than** 24h
ago with no reply counts as a miss rather than as missing data; a thread opened inside the
last 24h is excluded from the percentage but still counted as awaiting a reply. "Awaiting"
keys off the thread's tail (is the newest message the buyer's?), not its head.

**Per-campaign ad revenue works around a missing foreign key.** `ad_orders` has no `ad_id`
and its `amount` is in **paise**; one order publishes one `advertisements` row per spec
item (`razorpay-verify-payment`'s `adRows()`). So each paid order's amount is divided
evenly across its `spec.items[].productId`, and each item claims the not-yet-claimed
campaign promoting that product whose `starts_at` is nearest the payment. Anything
unmatched is reported as `unattributed` so the per-campaign column always reconciles with
the vendor-wide total. Demo-published campaigns have no `ad_orders` row and book ₹0.

**`profileScoreSignals()` (in `vendorDashboard.ts`) is the single evaluation of the
fifteen profile-score signals.** `calculateProfileScore` sums that list rather than
re-testing the conditions, so the dashboard ring and the Analytics gap nudge cannot
disagree about which signals are met or what each is worth.

**The whole score pipeline is four named pieces in `vendorDashboard.ts`, and there must
never be a fifth (2026-09-09):**

| Piece | Role |
|---|---|
| `PROFILE_SCORE_COLUMNS` | the only `vendor_profiles` select list the score reads |
| `profileScoreInputFrom(row, counts)` | the only snake_case→camelCase mapping |
| `calculateProfileScore(input)` | the only formula (via `profileScoreSignals`) |
| `syncProfileScore(vendorId)` | the only writer of the column outside `fetchVendorDashboard` |

`saveVendorOnboarding()` used to carry a **second** formula — `computeProfileScore()`, nine
unweighted booleans over the in-memory payload versus fifteen weighted signals over the
rows. Same column, two authors, whichever ran last won: a vendor finished onboarding on one
number and watched it change on their first dashboard load with nothing to explain the
drop. That function is deleted; onboarding calls `syncProfileScore` instead.

Two rules come with it. **`syncProfileScore` runs LAST in any write flow** — it scores rows,
not intentions, so the step-8 product must already be inserted or `liveProduct`/`tenProducts`
score against a catalogue that does not exist yet. And it is **non-blocking at the onboarding
call site** (warns, does not throw), matching the `profiles` update beside it and the
dashboard's own write-back: the registration is fully persisted either way and the next
dashboard load recomputes the column regardless, so failing a completed submit over a derived
integer would be the worse outcome. Verified on a real vendor: stored at submit **29**,
displayed on `/business-profile-score` **29**, after the dashboard's recompute **29** — the
recompute is a no-op instead of a silent correction.

### Product detail — rendered from the row, never a template (2026-09-11)

`src/pages/ProductDetail.tsx` builds its view model with `toViewModel(row)` from
`fetchProductById` (`src/lib/queries/products.ts`) and nothing else. It used to spread the real
row over a hardcoded "Premium Cotton Chinos" object, so any field the row did not override —
certifications, response time, product code, reviews, rating breakdown, and the description,
media and specs whenever the vendor left them empty — rendered as fiction on real listings.

- **No field without a column.** Certifications, vendor response time, product code and sold
  count are not rendered, because none has a real source. `products.unit` is now selected and
  shown only when present; MOQ is shown as listed, with the unit appended only to a bare number.
- **Ratings come from rows.** The product rating is `product_reviews` (count, average and
  breakdown via `useProductReviews`); the vendor rating is `reviews` via `useVendorReviews`. The
  denormalised `products.rating_avg` / `reviews_count` and `vendor_profiles.rating_avg` /
  `reviews_count` are not read here: they are correct where real reviews exist but hold
  never-reset seed values elsewhere (23 of 26 live listings; one vendor claims 4,800 reviews with
  none). Every listing card elsewhere in the app still reads them — known, not fixed in this pass.
  **Update, Master Prompt 8 (2026-09-11):** the vendor half is now truthful. Migration
  `20260911120000_vendor_review_aggregates_truthful.sql` recomputed `vendor_profiles.rating_avg` /
  `reviews_count` from `reviews` (4,800 → 0 for that vendor), and `enforce_vendor_profile_admin_fields()`
  now refuses any signed-in write to them, so `sync_vendor_rating()` (AFTER INSERT/UPDATE/DELETE on
  `reviews`, SECURITY DEFINER) is their only writer. The product half is unchanged by decision: the
  cards still read the seeded `products` columns.
  **Update, Master Prompt 9 (2026-09-22):** the guard now covers every role, not just
  `authenticated`. Migration `20260922200000_vendor_review_aggregates_single_writer.sql`:
  on INSERT the trigger computes both columns from `reviews`; on UPDATE it raises `42501`
  unless the transaction-local setting `cosora.review_aggregate_sync = 'on'`.
  `sync_vendor_rating()` sets it around its own UPDATE and clears it immediately, so the
  permission cannot leak into the rest of the transaction; the rolled-back probe proved a
  later direct UPDATE in the same transaction is still refused. Reason: a load-test batch
  inserted as a privileged role on 2026-09-16 gave 118 vendors invented counts.
- **Four distinct states.** Loading (spinner), error (`ProductLoadError`, with Retry), not-found
  (`ProductNotFound`, identical for missing and RLS-blocked ids), and the product. A malformed id
  is caught by `UUID_RE` before any request, because PostgREST answers a non-uuid with an error
  (22P02) rather than zero rows — without the guard a bad link would read as a load failure.
- **Known dead affordances, left in place** (reported, not fixed): the vendor card's Follow toggle
  is local state only; "Add Fabric", "Download PDF", "Translate", the review "Helpful?" counter
  and the ⋮ menu do nothing.

### Trends — curated chrome, real cards (2026-09-11)

`src/pages/Trends.tsx` is two things on one page, and they obey different rules. The **chrome**
(category chips, featured images, curated looks, suggested searches) is hand-picked editorial
content: no trends job exists in this codebase, so nothing on the page may claim to be live,
trending or measured, and every piece of it links into a real `/search/results?q=…` rather than
to a product id. The **product cards** come only from `useLiveProducts()`, sorted by
`sortTrending`, with loading / error / empty / populated as four distinct states — there is no
generator and no fallback. The invented "Top Brands" section was removed rather than rewired,
because there is no per-trend brand data to wire it to. The curated imagery is still hotlinked
from picsum.photos and needs owned replacements.

### Client stores — `src/lib/*Store.ts`
Module-level stores backed by `useSyncExternalStore` + `localStorage`, **not** React
context. Each exposes a `useX()` hook plus mutation functions: `savedStore`,
`followingStore`, `brandFollowStore`, `preferencesStore`, `profileStore`,
`recentlyViewedStore`, `notificationsStore`, `quotesStore`, `callStore`.

**`followingStore` is the SIGNED-OUT fallback only** (2026-09-16). Signed in, `useFollowing()`
(`queries/follows.ts`) reads and writes the `follows` table and never consults this store. It
carries no seed: the seven invented brands it used to return for an empty list are gone, and
`load()` drops any row whose id is not a UUID (a real follow is keyed by `vendor_profiles.id`)
and rewrites storage. The empty-array check went with them — `Array.isArray(parsed) &&
parsed.length` treated "I unfollowed everything" as "nothing stored" and resurrected the seed,
so an intentionally empty list now stays empty. One consequence worth knowing: `followBrand()`
patches a row already in the list and cannot insert one, so with no seed a signed-out visitor
has nothing to patch — `useFollowing().follow()` therefore asks them to sign in instead of
calling it and appearing to work.

**The quote chat is not a second messaging system** (2026-09-16). `VendorChatModal`
(My Quotes) uses the same `useChatThread()` hook, the same `conversations` / `messages`
tables and the same find-or-create-by-user-pair behaviour as `/chats/:id`, keyed on the
quote's `vendor_id`. A message sent from either surface appears in the other because they are
one thread. Its previous two hardcoded messages — one written in the buyer's own voice — are
gone, along with an "Online now" badge that nothing in this project could support.

**Recently Viewed has two backings, and says which one is authoritative** (2026-09-10).
Signed in → the `recently_viewed` table: StoreSync calls `setRecentUser(uid)`, the store is
replaced with the DB rows (hydrated into cards via `fetchProductCardsByIds`, which reads
through RLS, so a withdrawn listing drops out instead of rendering as a dead link), and
nothing is written to localStorage while signed in. Signed out → localStorage only. The
store carries **no seed** — the six `rv1`..`rv6` products it used to return for an empty
history were removed — and three details keep it honest:

- `load()` drops any stored row whose id is not a UUID and rewrites storage. Every real view
  has one (ProductDetail records only after its DB row loads), so a non-UUID row is a
  leftover from the removed seed, which older builds *persisted*: `recordView()` prepends to
  `items`, and on a first visit `items` was the seed.
- `hydrateRecent()` throws on a query error instead of treating it as `[]` — a failed fetch
  is not an empty history.
- `useRecentlyViewedHydrating()` / `useRecentlyViewedOwner()` let the page render loading,
  empty and populated as three distinct states. "Owner" closes a one-render gap: StoreSync's
  effect runs after the page's first commit, so for one frame a signed-in user's store
  still holds the signed-out list.

Verified by `scripts/recently-viewed-check.mjs` against the real app and DB with a real
login — fresh browser, legacy seeded storage, signed-out view, and signed-in DB history,
including a 10 ms poll from first paint proving the empty state never flashes while the
history loads.

### Shared helpers
`src/lib/listingProducts.ts` (`ListingProduct` type + `img()` / `makeListingProduct()`,
kept JSX-free for fast refresh), `src/lib/plan.ts`, `src/lib/searchFilters.ts`,
`src/lib/categoryTaxonomy.ts`, `src/lib/i18n.ts`, `src/lib/supabase.ts`.

### Seed / mock data (still client-side)
`chatData.ts`, `freelancersData.ts`, `serviceVendorsData.ts`, `quotesData.ts`,
`buyerCategories.ts`. Service vendors, freelancers and photographers have **no `profiles`
row** — which is why `service_reviews.service_id` is `text` with no FK.

Still reaching production (both tracked in `sides.md` → Known gaps): `followingStore.ts`'s
`SEED` — seven invented brands, served to every signed-out visitor by `useFollowing()`'s
signed-out fallback — and `VendorChatModal.tsx`'s two scripted messages. By contrast
`notificationsStore.ts`'s `SEED` is safe: it returns `import.meta.env.DEV ? SEED : []`,
which Vite replaces statically, so it is tree-shaken out of production builds.

### Animation system


All vendor-side pages use a consistent **Framer Motion** animation system. The standard constants are defined at the top of each page file:

```tsx
import { motion, useReducedMotion } from "framer-motion";

const E = [0.23, 1, 0.32, 1] as [number, number, number, number]; // strong ease-out
const TAP = { scale: 0.97 };
const TAP_T = { duration: 0.13, ease: E };
const page = { hidden: {}, show: { transition: { staggerChildren: 0.07, delayChildren: 0.04 } } };
const section = { hidden: { opacity: 0, y: 18 }, show: { opacity: 1, y: 0, transition: { ease: E, duration: 0.38 } } };
const listContainer = { show: { transition: { staggerChildren: 0.055 } } };
const listItem = { hidden: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0, transition: { ease: E, duration: 0.26 } } };
```

Rules:
- `const reduced = useReducedMotion()` in every component; pass `variants={reduced ? {} : page}` to disable for accessibility
- `whileTap={{ scale: 0.97 }}` on every interactive button
- `whileHover={{ x: 3 }}` on ArrowRight directional icons
- Never use `transition: all` — always use explicit property transitions
- Page wraps in `<motion.div variants={page} initial="hidden" animate="show">`; sections use `variants={section}`; list items use `variants={listItem}` inside a `listContainer` parent


---

## Account deletion — emailed code, 14-day cooling-off, anonymize (2026-09-23)

Phase 2 of the My Profile brief. Migrations `20260923115507_account_status_deleted` and
`20260923115839_account_deletion_requests` (the second one's header lists every design
decision and each deviation from the brief). Phase 18 (MPF-6) added the WhatsApp channel:
`20260923213225_account_deletion_whatsapp_channel`.

**Flow.**
1. `/profile/help` → `DeleteAccountCard` → edge function `account-deletion` `{action:"request"}`.
   The function calls `issue_account_deletion_code(uid, channels)` as service_role, passing
   the channels it holds secrets for. It sends the code by email through Resend, or, for an
   account with no usable email and a confirmed phone, by WhatsApp through Meta's Cloud API
   (Phase 18). The database picks the channel.
2. The user types the code: `confirm_account_deletion(code)` → `cooling_off`,
   `scheduled_for = now() + 14 days`, plus an in-app notification. `/profile` shows a banner
   with Cancel.
3. `cancel_account_deletion()` works any time before the sweep.
4. pg_cron `account-deletion-sweep` runs daily at 03:41 UTC (Phase 16, 2026-09-24).
   - When there is work and the Vault secret exists, it posts to the
     `account-deletion-sweep` edge function, with the service-role key from Vault.
   - Per due request the function:
     1. reads the avatar objects and `avatar_url` (`account_deletion_sweep_list()`);
     2. anonymizes (`complete_account_deletion()`: lock, re-check, `anonymize_account()`,
        `completed`; it never raises);
     3. then deletes `avatars/<user id>/` through the Storage API, and reports through
        `record_account_storage_cleanup()`, which re-lists the folder itself.
   - The same job then runs `process_due_account_deletions(interval '1 day')` as a SQL
     backstop for anything the function missed.

**Data.**
- **`account_deletion_requests`:** status `pending_confirmation | cooling_off | cancelled |
  completed`. There is a partial unique index allowing one open request per user.
  - `channel` (`email` | `whatsapp`, Phase 18) is set when the request opens. Every code
    for it goes the same way. If that channel stops reaching the account, the next request
    closes it and opens a new one.
  - Also stored: `codes_sent`, `last_code_sent_at`, `code_expires_at` (not secret) and
    `last_error` (set by the sweep).
  - `storage_cleaned_at` and `storage_error` (Phase 16) record the avatar-file cleanup. A
    completed request with no `storage_cleaned_at` is retried on every run.
  - Clients hold SELECT only; the policy admits the owner and support/super_admin. There is
    no client INSERT, UPDATE or DELETE.
- **`account_deletion_otps`:** `sha256(request_id || ':' || code)`, `expires_at` (10 minutes)
  and `attempts` (max 5). RLS is on, there are no policies, and every client role
  (service_role included) has its privileges revoked.

**Rules worth knowing before touching it.**
- **The code goes to `auth.users`, never to `profiles`.** Users can edit `profiles.email`
  and `profiles.phone`, so a hijacked session could redirect the code there first.
  - `account_deletion_channels()` decides: a confirmed `auth.users.email` that is not a
    `.invalid` placeholder → `email`; otherwise a confirmed `auth.users.phone` → `whatsapp`
    (Phase 18). Email wins when both exist.
  - With neither, `account_deletion_blocker()` answers `no_contact` (it was `no_email`).
  - `issue_account_deletion_code()` answers `not_configured` with the channel, writing
    nothing, when the edge function can't deliver on it.
- **A wrong code returns a status and never raises.** A RAISE would roll back the attempt
  counter it had just incremented, and the lock would never trigger. The same reasoning
  explains why the sweep records failures in `last_error` and never raises: a pg_cron job
  is one transaction.
- **Every writer takes `pg_advisory_xact_lock(hashtext('account_deletion:'||uid))`**, the
  plan-cap idiom. So a double tap, or a cancel racing the sweep, is serialized. The sweep
  re-reads the row under the lock.
- **Refused:** accounts with a `vendor_profiles` row, admins (any `admin.admin_users` row),
  suspended accounts ("contact support"), and accounts with neither a usable email nor a
  confirmed phone (`no_contact`). `anonymize_account()` re-checks all three at sweep
  time.
- **Never delete the account's rows; delete only its private activity.** `rfqs`,
  `messages`, `conversations` and `calls` CASCADE from `profiles`, and the three review
  tables CASCADE from `auth.users`, so the account is never deleted.
  - Its private activity *is* deleted (Phase 16): saved items and folders, saved videos,
    follows it made, recently viewed, video likes and notifications.
  - `engagement_events` keep their row with `viewer_id` cleared.
  - `anonymize_account()` scrubs the rest:
  - **profiles:** name becomes "Deleted user"; email, phone and avatar are nulled; status
    becomes `'deleted'`.
  - **buyer_profiles:** every descriptive or identifying column is nulled, and `social` is
    set to `{}`.
  - **Review tables:** the `reviewer_name` / `reviewer_company` copies on the review rows are
    scrubbed.
  - **Auth:** sessions, refresh tokens, MFA factors, one-time tokens and identities are
    deleted. On `auth.users`, email and phone are nulled, metadata is set to `{}`, the
    password is blanked, and `banned_until` is set to now + 100 years.
  - GoTrue's four string token columns stay `''`. Setting them NULL would bring back the
    load-test 500.
  - An `'infinity'` ban was avoided: GoTrue is written in Go and may fail to read that
    timestamp.
- **`'deleted'` is terminal.**
  - `account_is_active()` is false for it, so every gated INSERT refuses it.
  - `enforce_admin_grants()` already stops a signed-in user from changing
    `account_status`.
  - `set_account_status()` now refuses `'deleted'` in both directions (42501). Before, its
    else branch would have revived a deleted account.
  - `guard_deleted_account()` (BEFORE UPDATE on `profiles`, BEFORE INSERT/UPDATE on
    `buyer_profiles`, signed-in callers only) stops a still-valid access token from writing
    a name back.
  - `account_not_deleted(auth.uid())` (Phase 16) closes the rest of that window.
    - It is on all 46 own-row write policies: WITH CHECK on UPDATE and FOR ALL, USING on
      DELETE, and the own-folder storage policies.
    - It refuses `'deleted'` only; suspension is `account_is_active()`'s job.
    - **A new own-row write policy must include it.**

**Edge function `account-deletion`** (`verify_jwt = true`; the manual JWT decode depends on
that).
- `{action:"status"}` → `{configured: {email, whatsapp}}`.
- `{action:"request"}` → `sent | not_configured | send_failed | <blocker reason>`. `sent`,
  `not_configured` and `send_failed` carry `channel`; `sent` carries the masked address or
  number as `to`.
- It always answers 200 for business outcomes, because `functions.invoke()` drops a non-2xx
  body.
- Secrets:
  - Email: `RESEND_API_KEY` is required. Until it is set, an email account's `request`
    answers `not_configured` and mints nothing.
  - WhatsApp (Phase 18): `WHATSAPP_ACCESS_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID` are
    required. The optional `WHATSAPP_TEMPLATE` (`account_deletion_code`),
    `WHATSAPP_TEMPLATE_LANG` (`en`) and `WHATSAPP_API_VERSION` (`v25.0`) name the approved
    copy-code **authentication** template and the Graph version. The code goes in the body
    and the button parameter. Meta fixes the text ("<code> is your verification code.").
    A 200 from Meta means accepted, not delivered.
  - `RESEND_FROM` is optional. The default `onboarding@resend.dev` only delivers to the
    Resend account owner's address, so real users need a verified sending domain.
- On a failed send, the function discards the code and lifts the 60-second resend cooldown.

**Edge function `account-deletion-sweep`** (`verify_jwt = true`, and the handler also
requires role `service_role`). It is posted to by pg_cron only, returns a summary
(`due`, `completed`, `storage_cleaned`, ...), and needs no secret beyond the platform's.

**Known limits (tracked in `myprofileflags.md`):**
- No email is sent until the key is set (MPF-4).
- A phone-only account's code goes over WhatsApp (Phase 18), which isn't set up yet
  (MPF-24).
- A stale access token can still **read** for up to its hour. Every write is refused
  (MPF-7, fixed 2026-09-24).
- Message text and GoTrue's audit log keep what they held, by design.

---

## Profile editing — two routes, one hook (2026-09-23)

`/profile/edit` (`ProfileEdit.tsx`: photo and personal) and `/profile/business-details`
(`ProfileBusinessDetails.tsx`) replaced the Edit Profile modal on `/profile`, which is
deleted. There is one form implementation: the shared parts are in
`components/buyer/ProfileEditKit.tsx`, and the state and save are in
`hooks/useEditableProfile.ts`.

- **Data layer:** `saveProfileFull()`, `profileChanges()` and `uploadAvatar()` in
  `lib/queries/profile.ts`.
- **Seed once, after the load.** The hook keeps `form` null until `useProfileFull` resolves,
  and the pages render no inputs until then. It never re-seeds, so a refetch can't wipe
  typing in progress.
- **A save sends only what changed** (MPF-9, Phase 14, 2026-09-24).
  - The hook seeds a `baseline` with the form, and re-baselines after each save.
  - `save()` passes `profileChanges(baseline, form)` to `saveProfileFull()`. That function
    writes only the columns for the fields it is given, and skips a table with nothing to
    write. `buyer_profiles` is upserted, and an upsert updates only the columns it is sent.
  - An emptied field is a change, stored as NULL. An untouched form sends nothing, and the
    pages say "No changes to save".
  - `country` has no default: "India" is the field's placeholder.
- **Photos.** A photo uploads immediately and applies on Save. The Google picture shows
  when none is stored, but it is in the baseline, so it is saved only if the buyer picks a
  photo. Both pages go back to `/profile` on save or cancel.
- **The sign-in step** (`applyPendingSignupProfile()`) applies a signup name once (MPF-9,
  MPF-20).
  - It writes the buyer's company (`saveProfileFull()` with just `{ businessName }`) or the
    vendor's brand, and only while none is saved.
  - It then clears `brand_name` from the auth metadata with
    `auth.updateUser({ data: { brand_name: null } })`. Supabase Auth removes a key set to
    null.
  - If the write fails, the metadata is kept for the next sign-in.
  - It used to pass a whole `EMPTY_PROFILE`-based object for a buyer, and write a vendor's
    signup brand, on every sign-in.
- **`?focus=city`** autofocuses City. The `/profile` "Add city" nudge links there.
- **Email is a plain field.** The modal's fake verify flow was dropped (MPF-10).

---

## Data & Export — client-side, owner-filtered (2026-09-23)

Phase 3 of the My Profile brief. `src/lib/queries/dataExport.ts` holds
`buildRfqHistoryCsv()`, `buildAllDataJson()` and `downloadFile()`. They are called from
`ProfileAccountPrefs.tsx` (`/profile/data-export`). There is no backend: no edge function,
no service role, no job queue. Revisit that only if one buyer's own rows grow large.

- **Owner filter on every query.** RLS here admits more than "mine": other buyers' open
  RFQs, every review, every profile, the vendor side, and admins. So:
  - `rfqs` are filtered by `buyer_id`, and `quotes` by `rfq_id` in those RFQs;
  - `conversations` by `or(user_a, user_b)`, and `messages` by `conversation_id` in those
    conversations;
  - `reviews` and `product_reviews` by `buyer_id`, and the two profile rows by `id`.
  - Phase 19 (MPF-8): `calls`, `saved_items`, `saved_folders` and `recently_viewed` by
    `buyer_id`; `follows` by `follower_id`; and `saved_folder_items`, which has no owner
    column, by `folder_id` in the buyer's own folders. For a buyer these tables' RLS is
    owner-only already. `follows_select` and `calls_select` also admit admins, and the spec
    proves the filters with demo-admin.

  Probe numbers are in `test.md`.
- **Complete reads.** `allPages()` pages by 1,000 (PostgREST's cap) and orders by
  `created_at, id`, so pages never overlap. `inChunks()` splits `in.(…)` lists into groups
  of 100 ids, to stay under URL limits.
- **CSV** (`cosora-rfq-history-YYYY-MM-DD.csv`):
  - One row per quote received; an RFQ with no quotes still gets one row. Seller brand names
    come from `vendor_profiles` (public).
  - RFC 4180 quoting, a UTF-8 BOM so Excel reads it correctly, and CRLF line endings.
  - Formula-injection guard: vendors write quote comments, so a string cell starting with
    `= + - @` (or a tab or CR) gets a leading `'`. Numbers are untouched.
- **JSON** (`cosora-data-export-YYYY-MM-DD.json`):
  - An `export` header (generated_at, account_id, `format_version` 2 since Phase 19,
    contents, the `links` note, the chat-scope note, counts), then one section per table.
  - Phase 19 added five sections:
    - `vendors_contacted`: chat counterparts with a `vendor_profiles` row, plus called and
      quoting vendors, deduplicated, as `{vendor_id, brand_name}`;
    - `vendors_messaged`: the vendors whose conversation has a message the buyer sent;
    - `saved`: `all_saves`, and `folders` with their items;
    - `recently_viewed` and `following`.
  - Product and vendor rows carry an absolute `link` on the exporting site (`/product/:id`,
    `/vendor/:id`). The link is null when the product isn't `live` or the vendor row is
    gone, the My Reviews rule.
  - `embedding` and `search_text` are left out of RFQs: they're the search index, not buyer
    data.
  - Each conversation gets `other_party_name` (a brand name only, never contact details).
- **Filenames** use the IST date. Blob URLs are revoked 1 second after the click; revoking
  in the same tick can cancel the download.
- **Scope:** the brief's tables, plus the Phase 19 sections. Not exported: video likes,
  saved videos, service reviews, notifications, deletion requests, and the call log itself.

---

## Display currency — converted for display, never for money (2026-09-24)

Phase 20 of the My Profile brief (MPF-11). A buyer's Regional Settings currency (₹ INR, $ USD,
€ EUR, £ GBP) converts the INR prices the buyer app shows. Nothing is priced, quoted, paid,
settled or invoiced in another currency.

- **Rates.**
  - `public.fx_rates` is one row, base INR: `rates` = units of each currency per rupee,
    `rates_date` = the day the source published them, `updated_at` = the last refresh.
    Everyone can read it, signed out too; no client role can write.
  - pg_cron `fx-rates-refresh` (16:30 UTC daily) posts to the edge function `fx-rates-refresh`
    with the Vault service-role key: `verify_jwt = true`, and the handler requires
    `service_role`.
  - The function reads Frankfurter's v1 endpoint (the ECB's euro reference rates; free, no
    key), falling back to v2 (multi-source).
  - It computes INR rates from the EUR ones, since asking for an INR base returns 5-decimal
    numbers. It rejects an INR-per-EUR outside 40–400 and keeps the old row on any failure.
  - Migration `20260924161525`.
- **Client.**
  - `src/lib/currency.ts`:
    - `currencyCodeOf("$ USD")` → "USD";
    - `formatCurrency(amount, code)`: INR is `formatINR`'s exact shape, and `formatINR` now
      calls it; other currencies show 2 decimals, en-US;
    - `formatInCurrency(amountInInr, code, rates)`;
    - `convertInrText(text, code, rates)`, which converts every "₹n" in text the app built.
  - `useFxRates(enabled)`: react-query `["fx_rates"]`, a 1-hour stale time, and disabled for an
    INR buyer.
  - `DisplayCurrencyContext`, mounted in `App.tsx`:
    - the code comes from `buyer_profiles.regional.currency` (signed in) or the device's
      Regional Settings (signed out);
    - `show(amountInInr, inrText, sourceCurrency?)`, `showText(inrText)`, and `showBoth(...)`
      ("≈ $5.20 (₹499)");
    - each returns `inrText` exactly unless a conversion is active (a non-INR code with rates
      loaded). That is what keeps an INR buyer's page byte-identical;
    - a price in another source currency is never converted.
  - `ConvertedPriceNote` renders only while converting. It's under `BuyerTopBar`, and on search
    results, the vendor profile and the quote screens.
  - `useCurrencySetting` is the drawer picker's read and write of the same field.
- **Not converted, on purpose:**
  - vendor pages and vendor billing (`formatINR`);
  - amounts a buyer types (RFQ budgets);
  - the invented New Arrivals hero and the static service-vendor rates, which are unmarked;
  - anything stored or sent.

## GST — one formula, ready for a buyer charge that doesn't exist yet (2026-09-24)

Phase 20, MPF-11 part B. `supabase/functions/_shared/gst.ts`:
`gstOn(baseRupees, rate = GST_RATE)` → `{ base, rate, gst, total }`.

- **The formula, as found in the three copies it replaced** (`subscription-create-order`,
  `-verify-payment`, `-webhook`):
  - 18% flat on the whole-rupee plan price;
  - `Math.round` to the rupee;
  - total = base + gst, and the Razorpay amount is total × 100 paise.
  - It has no per-category rate and no CGST/SGST vs IGST split. The vendor's GSTIN is only
    recorded.
- **All three functions import it now.** `node scripts/gst-check.mjs` proves the same results
  (every plan, ₹0–₹1,00,000, the x.5 edges) and fails if any function keeps its own copy.
- **Not redeployed,** because the deployed functions are older than the repo (MPF-25).
- **Nothing buyer-facing calls it.** Buyers pay Cosora nothing today: plans, ads and
  certificates are all vendor purchases. When a real buyer-facing paid feature exists:
  - its edge function imports `gstOn()`, passing its own rate if its service differs;
  - a tax figure the browser shows before payment needs a client mirror kept in step by a
    check script, as `src/lib/adPricing.ts` is by `scripts/ad-pricing-check.mjs`.

  Don't build or simulate a charge just to call it.

---

## FAQs — one table, admin RPCs, three surfaces (2026-09-23)

Phase 9 of the My Profile brief. FAQ content used to be hardcoded in two components
(`faqCategories` in `Help.tsx`, `FAQS` in `Subscription.tsx`). It's now rows in `public.faqs`:
clients read the table directly, and Cosora-Admin writes to it through RPCs. Migrations
`20260923144549_faqs_admin_editable.sql` and `20260923150408_faqs_hide_created_by_from_clients.sql`.

- **Why this shape.** The only earlier admin-content page, Cosora-Admin's `Content.tsx`, is
  dev-seed with no table. The working pattern for an admin-managed text list is
  `chat_block_reasons` + `admin_block_reason_*` + `ChatReasons.tsx`, and this copies it:
  - SECURITY DEFINER, `search_path = ''` and schema-qualified names;
  - `#variable_conflict use_column`;
  - a role gate that raises 42501;
  - EXECUTE revoked from everyone, then granted to `authenticated`.
- **Reads:** policy `faqs_select_active` (anon and authenticated, `using (active)`). Grants:
  - Supabase grants ALL on a new public table to anon, authenticated and service_role,
    each in its own right, so the migration revokes it from those three and `public`.
  - It then grants **column** SELECT back to anon and authenticated: every column except
    `created_by`. The first migration granted the whole table; `20260923150408` narrowed it.
    `created_by` names the admin who wrote a row, and profiles are readable signed out
    (MPF-3), so it would have let anyone identify the super admins.
  - A column grant makes `select=*` fail with 42501. `useFaqs()` names its columns, and
    any new reader must too.
  - No client role, and not service_role, can write.
  - The partial index `faqs_surface_order (surface, position, created_at) where active`
    matches the one query the apps make.
- **Writes and the list admit support and super_admin**, with one predicate:
  `admin_role() = any (array['support','super_admin'])`. Writes were super_admin only until
  Phase 22 (2026-09-24, migration `20260924170736`). Every other admin role, an inactive admin,
  a non-admin and anon get 42501.
  - `created_by` records who **added** a row. An edit sets only `updated_at`, and there is no
    history (MPF-26).
  - `admin_faq_add(surface, category, question, answer, position default null)`:
    - an unknown surface raises 22023;
    - text is trimmed, and a blank category is stored as null;
    - with no position, the row goes to the surface's `max(position) + 10`, taken under
      `pg_advisory_xact_lock(hashtext('faqs:' || surface))` so two concurrent adds can't
      take the same slot;
    - `created_by = auth.uid()`.
  - `admin_faq_update(id, category, question, answer, active)`:
    - a null argument keeps the column, and `''` clears the category;
    - a blank question or answer keeps the old text (the table's check constraints forbid
      blanks anyway);
    - sets `updated_at`.
  - `admin_faq_delete(id)` is a real delete. Nothing references an FAQ, unlike block
    reasons, which reviews point at. Deactivate is the reversible option, and the admin
    page offers both.
  - `admin_faq_reorder(id, position)`: under the same per-surface lock, the row already at
    `position` on that surface takes the moved row's old position, and the moved row takes
    `position`. It's a swap, so order stays unique without renumbering. The admin's
    up/down arrows pass the neighbour's position, within one category group on Buyer Help.
    An unknown id returns no row, which the admin's `assertWrote` reports.
- **Positions are spaced by 10,** and Buyer Help categories by 100 (10–30, 110–130, 210–230,
  310–330), so an admin can insert between two rows without renumbering.
- **Client:**
  - `useFaqs(surface)` (`src/lib/queries/faqs.ts`) filters `surface` and `active = true`
    explicitly rather than relying on RLS alone. It orders by `position, created_at, id`, so
    ties are stable.
  - `groupFaqs()` groups by `category_label` (null → "General") in first-appearance order,
    so each category sits at its lowest position.
  - `<FaqSection surface title description contact>` (`src/components/FaqSection.tsx`) is
    the drop-in for any page: a card with an accordion, plus an optional contact row (label,
    href, hint). It renders nothing when there are no rows and no contact. It's used on
    `/subscription`. A contact `href` that starts with `/` renders a React Router `Link`
    (in-app, no reload); anything else (`mailto:`, `https:`) is a plain link.
  - Buyer Help keeps its own accordion and search (the brief changed only the data source),
    with `groupFaqs()` feeding its old shape.
  - The vendor landing page `/seller` (`VendorLanding.tsx`) also keeps its own markup and
    reads `useFaqs("seller_registration")`. Its block carries
    `data-faq-surface="seller_registration"` for tests, like `FaqSection`'s card.
  - `FaqSection` and `/seller` render answers with `whitespace-pre-line`, so an answer written
    as lines (`•` bullets) keeps them. Buyer Help doesn't yet, because its answers are single
    paragraphs.
- **Freshness (since Phase 23):** query key `["faqs", surface]`, `staleTime` 10 min,
  `gcTime` 30 min. An admin edit reaches every new page load within ~47 s (see "FAQ read
  path" below). A tab already open keeps its list for up to 10 minutes. There's no realtime
  subscription: FAQ edits are rare, and an accordion rearranging under the reader would be
  worse than the lag.
- **Seed:** the 17 hardcoded rows moved over verbatim (12 buyer_help, 5 subscription). The
  text wasn't edited on the way, so the inaccuracies in MPF-14 moved with it.
- **Andy's content (2026-09-23)** went in through the `admin_faq_*` RPCs as demo-admin, not a
  migration, so it's admin-owned from day one:
  - 10 seller_registration rows (10–100);
  - 5 subscription rows (10–50);
  - the old subscription rows kept live at 120–140;
  - the two superseded rows deactivated at 210 and 240.

  Source and decisions: `documentation/seller-registration-and-subscription-faq-content.md`.
- **Seeded by migration since Phase 24 (2026-09-25):** `20260925075432_faqs_seed_seller_registration_and_subscription.sql`
  reproduces the rows above on a fresh database, generated from the live rows so the text is
  identical. On the live database it changed nothing. Every statement is conditional:
  - seeded rows are matched on question **and** their original answer, so an admin-edited
    row is left alone;
  - an insert is skipped when an active copy of the question is already on the surface.

  If an admin later edits one of these rows, the live text and the migration's text
  diverge; the migration is the starting state, not a mirror.
  The "Lowest billing plan?" answer hardcodes plan prices; it isn't derived from
  `subscription_plans`.
- **Cosora-Admin `src/pages/Faqs.tsx`** has:
  - a tab per surface, with counts;
  - an add form, where Category (with suggestions) appears on Buyer Help only and is
    required there;
  - per-category tables on Buyer Help, and a flat table elsewhere;
  - Edit (a modal), Deactivate/Reactivate, and Delete (with a confirm).
  - up/down arrows that swap with the previous or next row **of the same visibility** in
    its group. A live row steps past hidden ones, so every press changes the live page.

  Every mutation goes through `assertWrote`. `canWrite(role, "faqs")` admits the same two
  roles as the RPCs, so no role that can open the page sees the read-only banner today. The
  database gate is the real one: widen or narrow both together.

### FAQ read path — Storage CDN snapshots, table fallback (2026-09-24, Phase 23)

Phase 9 Q2: the FAQ read path at 10k concurrent users. Migration
`20260924174051_faq_snapshots_cdn_cache.sql`, edge function `faqs-snapshot`.

- **Why:** the table was never the limit (~30 indexed rows, a boolean RLS check). PostgREST
  is: ~10 pool connections for the whole app, and every FAQ page load spent a request on
  content that changes a few times a month. From India that request also takes ~325 ms (the
  database is in Sydney); a CDN hit takes ~100 ms.
- **Files:** public bucket `faq-snapshots` (JSON only, 64 KB limit, **no storage policy**, so
  no client writes). `buyer_help.json`, `seller_registration.json`, `subscription.json`:
  `{ version: 1, surface, generated_at, count, rows: [{ id, category_label, question,
  answer, position }] }`, rows in display order.
- **Writer: `faqs-snapshot`** (verify_jwt plus a service-role check, no imports):
  - reads the active rows with the **anon key**, so RLS and the column grant apply (no
    inactive rows, never `created_by`);
  - uploads all three with `x-upsert` and `cache-control: max-age=300`;
  - re-reads, and runs up to 3 passes if an edit landed mid-upload (409 `unsettled` after
    that; the next call rebuilds). 502 on any read or upload error.
- **Callers, with the Vault `service_role_key` through pg_net:**
  - `trg_faqs_snapshot`, AFTER INSERT/UPDATE/DELETE/TRUNCATE, FOR EACH STATEMENT, calls
    `faqs_queue_snapshot()` (definer, `search_path ''`, EXECUTE revoked).
    - One call per transaction: the transaction-local setting `cosora.faqs_snapshot_queued`
      survives the definer function's exit, because the function's SET clause only restores
      `search_path` (proved in the rehearsal: 3 writes → 1 call).
    - pg_net queues inside the transaction, so a rolled-back write sends nothing.
    - Never raises: a missing key or a pg_net error is a WARNING, and the admin's write goes
      through.
  - cron `faq-snapshots-refresh`, `17 * * * *`: a `do` block that **raises** if the key is
    missing (so `cron.job_run_details` shows it), else posts. Bounds a lost trigger call to
    an hour, and doubles as a re-invalidation.
- **Reader: `useFaqs()`** (`src/lib/queries/faqs.ts`):
  - `fetch(publicUrl, { cache: "no-cache" })` with a 3 s AbortController;
  - `parseFaqSnapshot()` needs version 1, the right surface, `count === rows.length`, and
    typed fields on every row;
  - anything else (network, non-200, bad JSON, wrong shape) → the unchanged table query.
  - `no-cache` because the CDN sends no `Age` header: a browser caching on its own could
    keep a copy for a full max-age after the edge's copy was already old. The CDN ignores
    client cache headers (HIT with `max-age=0`, `no-cache` or `Pragma`), so revalidating
    costs a CDN hit, never an origin or database read.
- **The CDN is Smart CDN here, whatever the docs say about Free.** Responses carry
  `x-smart-cdn: true`. Supabase documents Smart CDN (edge copy kept until the object
  changes, invalidated on overwrite, "up to 60 s") as Pro only, and this org is Free. Measured:
  - the edge keeps a copy well past max-age: HIT for over 6 minutes without a change;
  - an overwrite is at the origin in 2–3 s. Every request has it within ~47 s (three
    trials, 45.9–46.8 s); in between, about a third of requests still get the old copy;
  - so the window is the invalidation spreading, not max-age. `max-age=300` bounds browsers,
    and would bound the edge if Supabase ever turned Smart CDN off for this plan.
  - Measure it again with `node scripts/faq-cdn-propagation.mjs`.
- **Capacity measured** (`scripts/load/faq-read.k6.js`, one load machine, Mumbai edge):
  - CDN: 500 req/s at p95 256 ms with 0 failures. ~940 req/s at p95 1.7 s is where the load
    machine gave out: the edge answered all 50,384 requests it received with 200, as cache
    hits, in ~15 ms.
  - Table fallback: flat p95 ~360 ms from 25 to 150 req/s, 0 failures (not pushed further,
    because that pool serves the whole app).
  - 10k concurrent users each opening an FAQ page every 20 s is 500 req/s.
- **Egress:** a CDN hit is ~1.9 KB on the wire and counts against the Free plan's separate
  5 GB cached-egress quota, not the shared 5 GB uncached one. The load test used ~125 MB.
- **Tests:** `tests/faqs-snapshot.spec.ts` (snapshot path, six fallbacks, edit timing);
  `scripts/faq-snapshot-check.mjs` (consistency and write refusal). The Phase 9 spec's pages
  block the snapshot and read the table, because it checks each edit at once.
- **The migration's header** says an edit reaches visitors "within 5 minutes". That was
  written from the docs' Free-plan claim before the measurement. The file stays as applied;
  this section is the correction.

---

### Seller Help and stored translations (Help & Support P5, 2026-10-01)
- **A fourth surface, `seller_help`**, shown on `/help` to sellers (`useUserRole`), grouped by category like Buyer Help. A surface is listed in:
  - the `faqs_surface_check` constraint and `admin_faq_add()`;
  - `SURFACES` in `faqs-snapshot`;
  - `FaqSurface` in `src/lib/queries/faqs.ts`;
  - `Surface` and `SURFACES` in Cosora-Admin `Faqs.tsx`;
  - the scripts and specs (`faq-snapshot-check`, `faq-cdn-propagation`, `load/faq-read.k6.js`, `faqs-support-write.spec.ts`).
- **`faqs.translations`** jsonb, `{"hi": {question, answer}, "gu": {…}}`, `{}` by default.
  - `faq_translations_valid()` is the CHECK: only hi and gu, both fields non-empty, nothing else.
  - Clients read it through a column grant.
  - Written by `admin_faq_set_translations(id, translations)` (support, super_admin); read in the admin by `admin_faq_translations(surface)`, merged with `admin_faq_list()` by id.
  - `admin_faq_update()` sets it to `{}` in the same statement when the English question or answer changes, so a translation never outlives its text.
- **Reading:** `faqText(row, lang)` returns the stored text for hi or gu when both fields exist, with `stored: true`. The renderer then marks it `data-no-translate`, so `AutoTranslate` leaves it alone. Otherwise the English goes through the catalogues as before.
- **Snapshots** carry `translations` per row and stay `version: 1`. `parseFaqSnapshot` treats the field as optional, so a file written before P5 still parses.
- **Deploy order:** the two migrations, then `faqs-snapshot` v2, then the apps. Both apps also cope if they ship first: the buyer app's table fallback retries without `translations` (42703), and the admin page shows the FAQs without translations if `admin_faq_translations` is missing (PGRST202).

## Profile contact details — private columns, narrow readers (2026-09-23)

Phase 11 of the My Profile brief (MPF-3). `profiles.email` and `profiles.phone` aren't
client-selectable. The migrations are `20260923171821_profiles_contact_columns_private.sql`, the interim
`20260923174653_profiles_contact_columns_interim_authenticated.sql`, and
`20260923190354_profiles_contact_columns_revoke_interim.sql`, which ended it.

- **Grants.** `profiles_select` is still `USING (true)`: names, avatars, roles and
  `account_status` are read everywhere (chat, reviews, quotes, callGate). anon and
  authenticated have **column** SELECT on `id`, `full_name`, `avatar_url`, `active_role`,
  `onboarded`, `account_status` and `created_at`.
  - `select=*`, or a filter, `order` or `or=` on `email`/`phone`, fails with 42501. So does
    returning either column.
  - UPDATE is unchanged: `saveProfileFull()` and `saveAccountInfo()` still write the user's own
    email and phone.
  - A new `profiles` column isn't client-readable until it's granted on purpose. The
    migration's self-check fails if the column list changes.
  - **Interim, ended:** `20260923174653` granted the two columns back to authenticated until
    both front ends were deployed (MPF-19). `20260923190354` revoked it on 2026-09-24, after
    the live bundles were checked. No client role can read them now.
- **Readers.** Each is SECURITY DEFINER, with `search_path = ''` and EXECUTE for authenticated
  only:

  | Function | Returns | Gate | Used by |
  |---|---|---|---|
  | `my_contact_info()` | own `email`, `phone` | `auth.uid()`'s row only | `fetchMyContactInfo()` in `src/lib/queries/myContact.ts` → `AuthContext`, `fetchProfileFull()`, the data export |
  | `call_buyer_contact(p_buyer_id)` | the buyer's `phone`, `full_name` | the caller has quoted on one of the buyer's RFQs; neither account suspended; their chat not under review | `useCallBuyer()` |
  | `admin_profile_search(p_term, p_limit)` | id, name, email, status, role, created | any active admin | Cosora-Admin Accounts and Chats search |
  | `admin_profile_emails(p_ids)` | id, name, email | any active admin | Cosora-Admin chat participants and suspension-history actors |

- **`call_buyer_contact()` is callGate in the database.**
  - A refusal is a 42501 whose message is the reason, checked in this order: `not_signed_in`,
    `caller_suspended`, `no_rfq_relationship`, `target_suspended`, `under_review`.
  - The relationship check comes before anything about the buyer, so a stranger learns nothing
    more.
  - It ignores quote status on purpose, because a vendor can set their own (MPF-18).
  - `useCallBuyer()` maps the reason to callGate's copy and no longer calls `callGate()` itself.
  - `useCallVendor()` works the same way since admin completion Phase 4, through
    `call_vendor_contact()`: a vendor's phone is private too (next section).
- **`fetchProfileFull()` throws on a read error.** It used to return blanks, and
  `useEditableProfile` seeds its form from the first result, and while `saveProfileFull()`
  wrote every field (MPF-9, fixed 2026-09-24) a refused read could have been saved over real
  values. It still matters: blanks would show in place of real values.
- **Tests:**
  - `scripts/profile-contact-privacy-check.mjs`: every role, over HTTP;
  - `scripts/contact-gate-check.mjs`: the client and server gates in every state;
  - `tests/profile-contact-privacy.spec.ts`: the page sweep, Call Buyer and the admin.

---

## Vendor private fields — readers first, then the revoke (admin completion Phase 4, 2026-09-28)

Mitra's decision (2026-09-27): a vendor's `pan`, `owner_email`, `phone`, `whatsapp` and street
address (`address_line`, `area`, `landmark`, `postal_code`) are private. GSTIN, CIN, owner name,
city, state, country and website stay public. It is the `profiles` contact pattern above, applied
to `vendor_profiles`, in the same order (MPF-19): readers and code first, the revoke last.

- **Migrations.**
  - `20260927184250_vendor_private_readers.sql`: the three readers and the reveal ledger.
  - `20260927185902_vendor_contact_channels.sql`: `has_phone` / `has_whatsapp`, and the
    ledger's last-day rule.
  - `20260928042152_vendor_private_columns_revoke.sql` (Phase 4b, applied 2026-09-28 after
    both apps and `writeOwnVendorRow()` were live): for anon and authenticated, column
    SELECT on every column except the eight and `catalog_embedding` /
    `catalog_embedding_updated_at`. anon has no INSERT, UPDATE or DELETE. The self-check
    lists every column, so a new one needs a deliberate grant.
- **Readers.** Each is SECURITY DEFINER, with `search_path = ''` and EXECUTE for authenticated
  only:

  | Function | Returns | Gate | Used by |
  |---|---|---|---|
  | `my_vendor_private()` | own eight fields | `auth.uid()`'s row only | `fetchMyVendorPrivate()` in `src/lib/queries/vendorStore.ts` → `useMyVendorProfile`, `fetchBillTo()` (invoice and receipt "Bill to"), the profile score (`fetchProfileScoreRow()`), `/subscription`'s tax fields |
  | `call_vendor_contact(p_vendor_id)` | `phone`, `whatsapp`, `brand_name` | signed in; neither account suspended; their chat not under review; the reveal limit | `useCallVendor()`, `useVendorContact()`, `useRevealVendorContact()` in `src/lib/queries/calls.ts` |
  | `admin_vendor_private(p_ids)` | id and the eight fields | super_admin, vendor_ops, support, finance_admin; at most 200 ids | Cosora-Admin Vendor detail |

- **`call_vendor_contact()` is callGate in the database, plus a limit.**
  - A refusal is a 42501 whose message is the reason, in this order: `not_signed_in`,
    `caller_suspended`, `not_a_vendor`, `target_suspended`, `under_review`, `rate_limited`.
  - **The limit:** at most 30 different vendors in the last hour and 100 in the last day, per
    account. The ledger `admin.vendor_contact_reveals` (caller, vendor, revealed_at; PK on the
    pair) has RLS and no client grants.
    - Concurrent calls from one account are serialised with
      `pg_advisory_xact_lock(hashtext('vendor_contact:' || caller))`, so parallel requests
      can't all read the same count (the plan-cap race lesson).
    - A vendor already revealed in the last day is served again without counting and without
      moving its timestamp.
    - Each call deletes that caller's rows older than a day, so the ledger holds at most about
      a day's reveals per account, without a scheduled job.
    - A vendor asking for their own number isn't counted.
  - The client maps each reason to copy (`CALL_REFUSAL_COPY` for Call Now,
    `CONTACT_REFUSAL_COPY` for the contact card and WhatsApp). A failure that isn't a refusal
    is thrown and shown with `errorMessage()`.
- **Nothing is revealed on render.** `useVendorContact()` is a React Query entry with
  `enabled: false`; it fills only when the buyer presses "Show phone number", Call Now or
  WhatsApp. All three share one cache key per (viewer, vendor), so one reveal serves the page.
  Call Now always asks afresh (`staleTime: 0`), because moderation can change between two taps.
- **`has_phone` / `has_whatsapp`** are stored generated columns
  (`nullif(btrim(phone), '') is not null`). The page uses them to offer the button and the
  WhatsApp action without reading a number. They're public and say only that a number exists.
- **The public page (`/vendor/:id`)** selects public columns only, and answers "not found" for
  an id that isn't a uuid without a request. Loading, failed and not found are separate
  states. An empty field reads "Not provided", or the row is left out (CIN).
- **Writes: never an updating upsert.** The Phase 4b rehearsal showed that
  `INSERT ... ON CONFLICT (id) DO UPDATE SET pan = EXCLUDED.pan` needs SELECT on `pan`, so the
  `.upsert()` the store save, Vendor Settings and onboarding used would be refused after the
  revoke. `writeOwnVendorRow(row)`:
  - UPDATEs the row (`.update(patch).eq("id", id).select("id")`);
  - when that matched nothing, INSERTs with `ON CONFLICT DO NOTHING` (`ignoreDuplicates`) and
    `RETURNING id`;
  - if the insert found a row created in between, applies the update again;
  - throws if RLS refused the row twice, so a refused save never reads as saved.

  None of these needs SELECT on the columns written. `scripts/admin-completion/08` proves
  both the refusal and the new shapes.
- **The vendor's own screens** no longer `select("*")`: `MY_STORE_COLUMNS` names the columns
  (the old `*` also pulled the 1,536-number `catalog_embedding`), and the eight private fields
  are merged from `my_vendor_private()`. `fetchMyVendorPrivate(id)` returns null unless `id` is
  the signed-in user, so it never shows the caller's own details under another vendor's id.
- **What 4b could and couldn't break.** No function, view or RLS policy reads the eight
  columns as the caller (checked 2026-09-28: every function that reads `vendor_profiles` is
  SECURITY DEFINER, and no view or policy refers to it). Edge functions use the service role.
  So the revoke affected direct PostgREST reads and writes only.
  - Reads: every live JS chunk was scanned before applying it. After it, every select
    string in both live bundles was replayed signed out: all return 200.
  - Writes: the upserts were the one break, found in the rehearsal (above).
- **Tests:**
  - `scripts/admin-completion/07_vendor_contact.sql`: every reader and refusal, the limits,
    the prune;
  - `scripts/contact-gate-check.mjs`: the client gate and both server gates in every state, and
    R-18 (signed out, nothing readable), which fails until 4b;
  - `tests/chat-pipeline.spec.ts` T9: the page gate, and the reveal on request.

---

## Payments ledger — one view, in paise (admin completion Phase 5, 2026-09-28)

Migration `20260928043917_payments_ledger.sql`. Cosora-Admin's Payments page reads it
(`src/lib/payments.ts`).

- **`admin.payment_entries`** (a view in the admin schema, which PostgREST doesn't expose; no
  client grants). One row per money movement:

  | Row | Source | `total_paise` | `net_paise` / `gst_paise` | `gateway_ref` | `verified` |
  |---|---|---|---|---|---|
  | subscription payment | `subscription_invoices` (any status) | (amount + GST) × 100 | amount × 100 / GST × 100 | `razorpay_payment_id` | payment id present |
  | refund | same row, `refund_status` set | −`refunded_amount` (paise), else −total | null | `razorpay_refund_id` | refund id present |
  | unfinished checkout | `subscription_payment_orders` `created`/`failed` | `amount` (paise, GST included) | null | order id | false |
  | ad / certificate order | `ad_orders` | `amount` (paise, no GST line) | null | order id | status paid or refund_review |

  - `entry_key` is `invoice:` / `refund:` / `intent:` / `ad:` plus the source id: unique, and
    the tie-breaker for paging.
  - Statuses: paid, pending (under 24 hours, or a refund in flight), abandoned (24 hours
    unpaid), failed, review (`ad_orders.refund_review`: paid, not fulfilled), refunded.
  - Kind `certificate` is an order whose `placementIds` is exactly `["verifiedCertificate"]`.
    A mixed order is `ad_purchase` with `includes_certificate`: orders don't store per-line
    prices, so its amount isn't split.
- **`admin_payments_ledger(kinds, statuses, from, to, vendor, search, cursor_at, cursor_key, limit)`:**
  - Keyset paging on `(occurred_at, entry_key)` descending; `limit` is clamped to 1–200, and
    half a cursor is 22023.
  - Search is literal: `%`, `_` and `\` are escaped. It matches the vendor's brand name
    (up to 500 vendors), the reference or the gateway id.
- **`admin_payments_summary(same filters)`:**
  - Counts per status and refunds; `paid_paise`, `subscriptions_net_paise`, `gst_paise`,
    `ads_paise`, `refunded_paise`, `review_paise`, `unverified_paise`.
  - Paid totals follow `admin_report_summary()`: paid invoices by `created_at`, paid ad orders
    by `paid_at`. Refunds are reported beside them, not netted in.
- **Gate:** super_admin, finance_admin, support (roles.ts `payments` read). Everyone else gets
  42501. EXECUTE is for authenticated only.
- **`subscription_invoices.refund_requested_at`:** `trg_subscription_invoices_refund_requested`
  (BEFORE UPDATE OF refund_status) stamps it when `refund_status` becomes `pending`, which is
  how `admin-refund-payment` claims a refund. A pending or failed refund sorts by it. A
  processed one sorts by `refunded_at`.
- **Indexes:**
  - `subscription_invoices (created_at desc)`, plus the refund time expression for rows with
    a refund;
  - `subscription_payment_orders (created_at desc)` for created and failed rows;
  - `ad_orders (coalesce(paid_at, created_at) desc)` and `ad_orders (vendor_id, created_at desc)`.
- **Tests:** `scripts/admin-completion/09_payments_ledger.sql`.

---

## Customers — a summary refreshed on demand (admin completion Phase 6, 2026-09-28)

Migration `20260928070410_customers.sql`. Cosora-Admin's Customers page reads it
(`src/lib/customers.ts`).

- **`admin.customer_summary`** (a materialized view; no client grants):
  - One row per `profiles` row that isn't `deleted` and has no active `admin.admin_users`
    row.
  - `kind`: vendor when a `vendor_profiles` row exists, else buyer.
  - `name`: the vendor's brand, else the buyer's company, full name or display name.
  - `city`: the vendor's, else the buyer's (`city`, then `business_city`).
  - `last_engaged_at`: the latest message sent, RFQ posted or quote sent.
    `last_active_at`: that, or `auth.users.last_sign_in_at`.
  - `interactions`: conversations (either side) + RFQs + quotes.
  - `spend_paise`: paid invoices × 100 (with GST) + paid `ad_orders.amount` − processed
    refunds (`refunded_amount`). `payments` counts the paid invoices and orders.
  - A unique index on `id`, for `REFRESH ... CONCURRENTLY`. Sort indexes on spend and on
    last-active.
- **`admin.customer_rows`** adds the segments, computed with `now()` at read time:

  | Segment | Rule |
  |---|---|
  | new | joined in the last 30 days |
  | active | engaged in the last 30 days |
  | high value | spend ≥ ₹25,000 |
  | at risk | last engaged 60 to 120 days ago |
  | dormant | last active (or joined, if never) more than 120 days ago |
  | never transacted | no paid invoice or ad order |

- **`admin_customer_refresh()`:**
  - Returns `fresh` when the last rebuild (`admin.customer_summary_meta`) was under 10
    minutes ago, and `busy` when another rebuild holds the advisory lock.
  - Otherwise it runs `refresh materialized view concurrently` inside the RPC (proven in
    harness 10), so reads never block.
- **Tags:** `admin.customer_tags` (unique label `^[a-z0-9][a-z0-9-]{0,31}$`) and
  `admin.profile_tags` (unique per profile and tag; cascades from both), each with
  `trg_admin_audit`. Create is idempotent: it lowercases, trims, and returns the existing id
  for a label that already exists.
- **Reads:** `admin_customer_list(kind, segment, tag, search, sort, offset, limit)` returns the
  rows with segments and tags, and the filtered `total_count` / `total_spend_paise` as window
  values.
  - Search is literal: name, email, city or a tag label.
  - Sorts: spend, recent, joined, name.
  - `limit` is at most 200. An unknown kind, segment or sort is 22023.
  - A phone sign-in account's placeholder email (`@phone.cosora.invalid`) is returned as
    "Phone sign-in".
- **Gates:** `admin.customers_can_read()` (super_admin, support, finance_admin) and
  `admin.customers_can_write()` (super_admin, support), called by every RPC.
- **Tests:** `scripts/admin-completion/10_customers.sql`.

---

## Leads — the RFQ pipeline (admin completion Phase 7, 2026-09-28)

Migration `20260928071643_leads_pipeline.sql`. Cosora-Admin's `/leads` page reads it
(`src/lib/leads.ts`). Read-only.

- **`admin.lead_rows`** (a view; no client grants). One row per RFQ, with its quotes counted
  by a lateral subquery over `quotes_rfq_idx`:

  | Stage | Rule |
  |---|---|
  | won | a quote with status `accepted` (whatever the RFQ's status) |
  | closed | RFQ not `active`, none accepted |
  | quoted | active, at least one quote |
  | new | active, no quote, under 24 hours old |
  | unanswered | active, no quote, 24 hours or older |

  - `overdue`: active, no quote, 48 hours or older.
  - `direct`: `rfqs.vendor_id` is set.
  - `first_quote_at`: the earliest `quotes.created_at`. A resubmitted quote keeps its
    original time.
- **`admin_leads_list(stage, min_age_hours, category, direct, search, cursor_at, cursor_id, limit)`:**
  - Keyset paging on `(created_at, id)` descending, served by
    `rfqs_created_idx (created_at desc, id desc)`. `limit` is at most 200.
  - `stage` also accepts `overdue`.
  - Search is literal over the title, the product, and the buyer's `full_name` and
    `buyer_profiles.company`.
  - An unknown stage or half a cursor is 22023.
- **`admin_leads_summary(days)`** (1–3650, or null for all time):
  - `open`: new, unanswered, overdue and quoted, over every active RFQ whatever its age;
  - `window`: rfqs, direct, won, closed, answered, `median_first_quote_hours` (the median of
    first quote minus created, in hours), `eligible_24h` (RFQs at least a day old) and
    `answered_24h` (of those, answered within 24 hours).
- **`admin_lead_detail(rfq_id)`:** the request (with description and images), its buyer
  (name only), its target vendor, and its quotes (vendor, price, MOQ, lead time, status,
  time). An unknown id is P0002.
- **Gate:** `admin.leads_can_read()`: super_admin, vendor_ops, product_moderator, support.
- **Tests:** `scripts/admin-completion/11_leads.sql`.

## Live Activity — computed from the event log (admin completion Phase 8, 2026-09-28)

Migration `20260928145827_admin_live_activity.sql`. Cosora-Admin's Live Activity page
(`/traction`) reads it every 30 seconds while its tab is visible (`src/lib/liveActivity.ts`).

- **`admin_live_activity(p_minutes default 60)`** returns one jsonb document. It's SECURITY
  DEFINER, with `search_path = ''` and EXECUTE for authenticated only. The gate is
  `is_admin()`, so every active admin role reads it (`roles.ts` section `traction`).
  - The window is clamped to 5–1440 minutes (null → 60).
  - One CTE reads `engagement_events` once, where `created_at > least(window start, now − 60
    min)`, through `engagement_events_created_idx (created_at desc)`. It's referenced by every
    figure, so Postgres materializes it.
  - A visitor is `coalesce(viewer_id::text, 's:' || session_id)`: the account when signed in,
    the tab's `sessionStorage` id when not (`log_engagement_event()` keeps `session_id` only
    signed out). Someone who signs in mid-visit counts once as each.
  - `active_now` (5 minutes) and `active_window`: distinct visitors, signed in and guest, plus
    `events` for the window.
  - `per_minute`: 60 buckets from `generate_series`, so an empty minute is 0. Always the last
    hour, whatever the window.
  - `by_type`: events per type in the window.
  - `top_products` (5): `product_view` rows, views and visitors, with the product's name and
    seller.
  - `top_vendors` (5): every event except `ad_impression` and `search_impression`.
  - `top_searches` (10): `search_impression.query_text` lowercased, trimmed and
    whitespace-collapsed, kept `having count(distinct visitor) >= 3`, cut to 100 characters. A
    search logs one impression per vendor shown, so it reports visitors, not rows.
- **Cost:** 2–10 ms on ~2,100 events (measured 2026-09-28). It scans the window's raw events on
  every call, so it grows with traffic (`ToDo.md`: "Pre-aggregate Live Activity").
- **Tests:** `scripts/admin-completion/12_live_activity.sql`.

## Microsoft Clarity on the buyer site (admin completion Phase 8, 2026-09-28)

- **Loader:** `src/lib/analytics/clarity.ts`, started from `main.tsx`.
  - `CLARITY_ENABLED` = a production build (`import.meta.env.PROD`) and a
    `VITE_CLARITY_PROJECT_ID` matching `^[a-z0-9]{6,32}$` (any case). Vite inlines the
    variable at build time, so switching it on or off needs a redeploy.
  - After the window's `load` event it defines Microsoft's queue stub (`window.clarity`) and
    appends `https://www.clarity.ms/tag/<id>` (async, marked `data-cosora-clarity`), once.
  - No `identify` call and no custom tags.
- **Masking.** Microsoft documents that `data-clarity-mask="True"` masks the element and its
  children in the browser, so the content is never uploaded, and that input boxes are masked in
  every mode.
  - `<ClarityMask>` (`src/components/analytics/ClarityMask.tsx`) is a `display: contents` div
    with the attribute, so it adds no box. `App.tsx` wraps 32 routes' elements in it:
    - sign-in and sign-up: `/login`, `/auth/login`, `/auth/otp-verify`, `/auth/account-info`,
      `/register` (their own files are unchanged);
    - chats: `/chats`, `/chats/:vendorId`, `/chat`, `/profile/help/chat`;
    - `/onboarding`, `/kyc`;
    - account: `/profile` and its edit, business-details, settings, social-links,
      regional-settings and data-export pages, `/business-profile`, `/my-store/business`,
      `/settings`, `/notifications`;
    - requirements and deals: `/requirement/post-requirement`, `/post-requirement`,
      `/requirement/my-quotes`, `/quotes`, `/leads`;
    - billing: `/subscription`, `/subscription/invoice/:id`, `/my-payments`,
      `/my-payments/receipt/:orderId`;
    - `/report-fraud`.
  - The wrapper exists from the moment the page's content does. Clarity doesn't document
    honouring an attribute toggled on `<body>` after it has seen the page.
  - Overlays render in a portal outside the route's wrapper, so `DialogContent`,
    `AlertDialogContent`, `DrawerContent` and `SheetContent` (`src/components/ui`) carry the
    attribute themselves.
  - Single elements on open pages: the vendor page's revealed phone number, and Help's
    delete-account card.
- **Notice:** `/terms` (`TermsConditions.tsx`, section `#analytics`) always describes the event
  log. Its three Clarity paragraphs render only when `CLARITY_ENABLED`.
- **Proven 2026-09-28** on a local preview, with Clarity's requests blocked in the browser: the
  tag loads once, after `load`; `/login` and `/register` render pixel-identical to production
  with the wrapper; `/`, `/search` and `/terms` aren't wrapped; with no id there's no tag and one
  notice paragraph.
- **No Content-Security-Policy** limits scripts on the buyer site (`vercel.json` sends no
  headers). Nothing needed changing for Clarity, and nothing would stop another script either
  (`securityflags.md`).

## Site content — banners and theme (admin completion Phase 9, 2026-09-29)

Migration `20260928195051_site_content.sql`; edge function `site-config-snapshot`; Cosora-Admin's
Content page (`src/lib/siteContent.ts`).

- **`public.site_banners`:** `placement` is `vendor_dashboard` only. CHECKs: title 1–80 trimmed,
  subtitle up to 160, `cta_label` up to 30 and only with a `link_path`, `link_path` up to 200 and
  `~ '^/[^/\\]'` with no whitespace, control characters, quotes or angle brackets, `image_path`
  `~ '^banners/[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$'`, `starts_at < ends_at`. `position` orders them.
- **`public.site_theme`:** one row (`id boolean primary key check (id)`). Five colours
  `~ '^#[0-9a-f]{6}$'`, two fonts `= any (admin.site_theme_fonts())` (ten Google Fonts families), and
  `site_theme_contrast`: `admin.contrast_ratio(ink, '#ffffff') >= 4.5` and white on each accent
  `>= 3`. `admin.srgb_luminance()` / `admin.contrast_ratio()` are WCAG 2's formulas; today's values
  give 12.08, 4.57 and 3.55.
- **Reads:** RLS `site_banners_public_read` (`active and (ends_at is null or ends_at > now())`) and
  `site_theme_public_read`; column grants without `created_by` / `updated_by` / `active` /
  timestamps.
- **Writes:** only the RPCs, each behind `admin.require_content_admin()` (super_admin, 42501
  otherwise): `admin_site_banners()`, `admin_site_banner_save(...)` (22023 with a readable message for
  each rule, and a check that the image object exists; P0002 for an unknown id),
  `admin_site_banner_delete()` (returns the image path; the panel removes the object after the row),
  `admin_site_banner_reorder(ids)` (every banner exactly once, else 22023), `admin_site_theme_get()`
  (theme, defaults, fonts, floors) and `admin_site_theme_save(...)`. Both tables: `trg_admin_audit`.
- **Storage:** `site-content` is public, 2 MB, JPEG/PNG/WebP; four policies let super admins select,
  insert, update and delete `banners/<uuid>.<ext>` only. `site-config` is public, 64 KB, JSON, with no
  client policy.
- **Delivery:** `trg_site_banners_snapshot` / `trg_site_theme_snapshot` (after each statement)
  queue one `pg_net` call per transaction to `site-config-snapshot` with the Vault service-role key.
  The function reads both tables with the anon key and uploads `site-config/site.json`
  (`{ version: 1, generated_at, theme, banners }`, max-age 300), re-reading until stable (at most 3
  passes). `faq-snapshots-refresh` (hourly at :17) now posts to both snapshot functions.
- **Buyer app:**
  - `index.css` holds `--brand-vendor|buyer|success|border|ink` as `R G B` channels and
    `--font-body` / `--font-heading` (today's stacks). `tailwind.config.ts` maps `brand.*` to
    `rgb(var(--brand-*) / <alpha-value>)`, so `bg-brand-buyer/10` works; body, headings and
    `.vendor-shell` read the font variables.
  - `scripts/theme-codemod.mjs` rewrote `<utility>-[#hex]` classes for the five hexes (1,334 in 85
    files); `--check` reports leftovers without writing. `brand(token, alpha255?)` gives
    `rgb(var(--brand-x) / a)` for inline styles.
  - `src/lib/siteConfig.ts`: `useSiteConfig()` (snapshot with a 3 s timeout, then the tables),
    `parseTheme()` / `parseBanner()` (colours, the font list, internal paths and banner images
    checked again; a bad banner is dropped), `isBannerLive()`, `themeVariables()`, `fontStack()`
    (today's stack stays behind a chosen font, so the defaults give today's stacks exactly) and
    `googleFontUrl()` (with each family's weights).
  - `SiteThemeApplier` (in `App.tsx`) sets the variables on `<html>`, adds a Google Fonts link for a
    family `index.html` doesn't preload, and stores `{ vars, fonts }` under `cosora_site_theme_v1`.
    The inline script in `index.html` applies that before the first paint, after checking each value
    with a strict pattern.
  - `VendorDashboardBanners` (on `/dashboard` for sellers) shows live banners in order, in the vendor
    blue, as a carousel when there are two or more; nothing while loading, on an error or with none.
- **Proven 2026-09-29** at the default theme against the pre-change build: pixel-identical on `/` and
  `/seller` at 390 and 1280 wide, and the vendor page at 1280; on the feed pages (whose pixels vary
  between loads with live data) every element's computed colours, fonts and shadows are identical.
- **Tests:** `scripts/admin-completion/13_site_content.sql`.

---

## Buyer feeds — pages from `feed_products()` (2026-10-14)

Migration `20261014120000_feed_products.sql`; `src/lib/queries/feed.ts`; harness `scripts/feeds/harness.sql`.

- **`feed_products(p_sort, p_limit, p_offset, p_category_ids, p_gender, p_vendor_ids, p_on_sale, p_query, p_exclude_ids,
  p_discount_above, p_discount_upto, p_ids)`**, plpgsql, STABLE, SECURITY DEFINER, `search_path = ''`, anon and
  authenticated. A `keyed` CTE reads only id and the sort keys of every matching live listing (products ⨝ vendor_profiles
  ⨝ subscription_plans for the boost: `limits.search_boost_tier` while `plan_expires_at > now()`); `page` takes the top
  `limit` after `offset` with `ORDER BY` CASE keys per sort (a top-N heapsort; a `row_number()` window sorted every row
  and cost 2×); the outer select joins the card columns, the category name and `array(first two pictures)` for the page.
  The text filter escapes `\`, `%`, `_`. Unknown sort, more than 500 sellers / 200 excluded / 200 ids / 300 categories:
  22023. Limit 1–48 (200 with `p_ids`), offset 0–960.
- **Why definer:** as an invoker the row policies of four tables ran on every live listing (915 ms at 100,000 as anon).
  It applies `status = 'live'` itself and returns no private column; the self-check refuses a non-live row.
- **`live_category_counts(p_limit)`**: SQL, SECURITY DEFINER, live listings per category, top `limit` (≤ 50).
- **Index:** `products_live_created_id_idx (created_at desc, id desc) where status = 'live'`.
- **Measured (local stack, 100,000 live listings from 1,000 sellers, 50 on Gold, as anon, warm):** newest first page
  84 ms, page 41 91 ms, trending + gender 63 ms, counts 1 ms. A precomputed ranked table refreshed by a job is the next
  step if a page needs to stay flat beyond that size (a new job is Mitra's call).
- **Client:** `useFeed()` = `useInfiniteQuery`, pages of 24, `getNextPageParam` stops on a short page or page 41;
  `items` deduplicated by id across pages (a listing that moves between requests). `mapFeedRow()` goes through
  `mapProductRow()`, so a card is built the same way everywhere. For You: `fetchForYouRanking()` ids → `useFeedSlice({ ids })`
  ordered by rank client-side → `useFeed({ excludeIds: ids })`; its location filter stays client-side (it reads the
  listing's place as the picker names it).
- **Search Results, nothing typed:** `useBrowseCatalogue()` = `useInfiniteQuery` of 96 ids from `feed_products('newest')`,
  hydrated by `fetchCatalogueByIds()` (groups of 100, order reapplied), deduplicated; the facets filter the loaded rows
  and the count shows "N+" while pages remain. With a query nothing changed: `search_products` (200) then hydration.
- **Load test:** `scripts/load/marketplace.k6.js` issues `rpc/feed_products` pages and grouped hydration, as the app does.

## Category pictures and brand suggestions (2026-10-14)

Migrations `20261014090000_category_images.sql` and `20261014090100_new_brand_suggestions.sql`; Cosora-Admin's
Category pictures page (`src/lib/categoryImages.ts`, `src/pages/CategoryImages.tsx`).

- **`public.category_images`:** `id` text (the slot; CHECK `^(new-arrivals|categories)/[a-z0-9-]+(/[a-z0-9-]+)?$`,
  at most 120), `surface` (`new_arrivals`, `categories_banner`, `categories_tile`), `label`, `group_label`, `position`,
  `image_path` (null = the app's default; else `^categories/[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$`), `updated_by`,
  `updated_at`. 191 rows seeded from `src/lib/categoryImageSlots.ts` (12 + 11 + 168). The slot is `id` so the Admin
  Log's `target_id` names it.
- **Reads:** RLS `category_images_public_read` (`image_path is not null`); column grants `id, image_path, updated_at`.
- **Writes:** `admin_category_images()` (every slot, `updated_by_name` from `admin.audit_actor_name()`) and
  `admin_category_image_set(p_slot, p_image_path)` (row lock; P0002 unknown slot; 22023 a path outside `categories/` or
  an object that isn't in `site-content`; returns the replaced path, null when nothing changed), both behind
  `admin.require_category_image_admin()` (super_admin, manager). `trg_admin_audit` on the table.
- **Storage:** `site_content_category_{select,insert,update,delete}` on `storage.objects`: `site-content`,
  `categories/<uuid>.<ext>`, super_admin and manager. The banner policies are unchanged.
- **Delivery:** `trg_category_images_snapshot` → `site_config_queue_snapshot()`; `site-config-snapshot` reads
  `category_images?image_path=not.is.null` with the anon key and writes `category_images: { slot: path }` into
  `site.json` (version stays 1). `parseCategoryImages()` checks slot and path again. `useCategoryImages()` caches the
  last map under `cosora_category_images_v1` and reports `ready: false` only on a first visit while loading.
- **Admin upload:** `preparePicture()` draws the file to a canvas at most 800 × 800 (tiles) or 1600 × 900 (banners)
  and encodes WebP (JPEG where the browser can't), keeping the original when that is already smaller; uploaded first,
  removed again if the save is refused; the replaced object is removed after the row.
- **`new_brand_suggestions(p_limit)`** (SECURITY INVOKER, `search_path = ''`, anon and authenticated): sellers among
  the newest 5,000 live listings (`products_live_recent_idx`) that have a picture, minus the caller and the sellers
  they follow, newest first, at most 24; per seller its live count and its two most enquired-about live listings with
  their first picture (`products_live_vendor_recent_idx`). 21 ms with 20,000 live listings from 1,000 sellers (it was
  85 ms aggregating every live listing, the first version).
- **`useFollowing()`** reads `follows` for the caller, then `vendor_profiles` and live `products` (vendor id only)
  for those sellers in groups of 100. `topProducts` is empty there; the carousel's come from the suggestions.

## New Arrivals carousel, requirement pictures, the pinned bar (2026-10-14, second batch)

Migration `20261014150000_hero_slides.sql`; edge function `site-config-snapshot`; Cosora-Admin's New Arrivals carousel
page (`src/lib/heroSlides.ts`, `src/pages/HeroSlides.tsx`).

- **`public.hero_slides`:** `id` uuid (so the Admin Log's `target_id` names the row), `product_id` unique → `products`
  ON DELETE CASCADE, `position` 1..12 (UNIQUE, DEFERRABLE INITIALLY DEFERRED so a save can swap places), `starts_at`,
  `ends_at` (CHECK end after start), `updated_by`, `updated_at`. RLS `hero_slides_public_read` (`ends_at` null or in the
  future); column grants `product_id, position, starts_at, ends_at` to anon and authenticated; no client writes.
- **RPCs:** `admin_hero_slides()` (the picks joined to name, status, seller and first picture) and
  `admin_hero_slides_save(p_slides jsonb)` (an array of `{product_id, starts_at, ends_at}`, at most 12; advisory xact
  lock; 22023 for a malformed id or date, a duplicate, an end before the start, or a listing joining that isn't live;
  upserts with `IS DISTINCT FROM` so an unchanged row writes nothing, then deletes the rest; returns the count), both
  SECURITY DEFINER, `search_path = ''`, behind `admin.require_hero_slides_admin()` (super_admin, manager).
- **Delivery:** `trg_hero_slides_snapshot` → `site_config_queue_snapshot()`; the snapshot reads
  `hero_slides?select=product_id,position,starts_at,ends_at&order=position.asc` with the anon key and writes
  `hero_slides: [...]` into `site.json` (version stays 1). **Deploy order: the migration before the function** (the
  function's read of a missing table fails the whole snapshot). `parseHeroSlides()` drops malformed or repeated
  entries and keeps 12; `useHeroSlideIds()` filters by schedule at minute resolution.
- **Buyer carousel** (`EverydayFashionHero`): `useFeedSlice({ sort: "newest", ids })` for the picks, re-ordered by the
  list (feed_products orders by its sort); `useFeedSlice({ sort: "trending" }, 8)` when nothing is picked, no pick is
  live, or the pick read fails; a pulsing placeholder while loading; nothing when there is nothing live.
- **Admin search** uses `feed_products(p_query)` (name or seller, live only, 24 rows).
- **Requirement pictures:** `uploadRfqImages(buyerId, files)` (`lib/queries/rfqs.ts`) shrinks each photo with
  `shrinkImage()` (longest side 1,600 px, WebP at 0.82 else JPEG; the original if the browser can't decode it, up to
  8 MB, or if re-encoding is no smaller) and uploads them in parallel to `product-images/<buyer>/rfq/<uuid>/<i>.<ext>`
  with a year's cache; `createRfq({ images })` writes `images` and `image = images[0]`. The direct request's
  customization pictures use the same helper. Buyer-written URLs (`image`, `customization_images`) pass
  `ownStorageUrl()` (`src/lib/storageUrl.ts`: `<VITE_SUPABASE_URL>/storage/v1/object/public/` prefix) where rows are
  mapped; listing covers (`product_images`) are not checked. My Quotes looks up the cover of each direct request's
  listing in one `product_images` read. `<RfqThumb>` renders the picture or an `ImageOff` placeholder, also on a load
  error.
- **Quick Quote** (`QuickRfqModal`): keeps `File`s with object-URL previews (revoked on remove and unmount); posts
  `createRfq({ title: name, productName, quantity: digits of the quantity text, description: "Quantity: <text>\n<notes>",
  images })` with no category; requires a session.
- **Pinned bar:** `usePublishedHeight(ref, name)` sets a CSS variable on `<html>` from a `ResizeObserver` and removes it
  on unmount. `MobileBottomNav` publishes `--bottom-nav-h`; Post Your Requirement's `PinnedBar` (portalled to `<body>`,
  `fixed`, `bottom: var(--bottom-nav-h)`, with an in-flow spacer of its height) publishes `--pinned-bar-h`; `ToTopButton`
  sits at `calc(var(--bottom-nav-h, 5rem) + var(--pinned-bar-h, 0px) + 1rem)` on phones. Step changes scroll to the top
  in `AnimatePresence`'s `onExitComplete` (an effect on `step` ran while the old step was still leaving).

## Mitra's ten bugs (2026-10-17)

Migrations `20261017100000_universal_pictures_jpeg_only`, `…110000_product_views`, `…120000_garment_categories`,
`…130000_product_documents`, `…140000_rfq_review_others`. Bodies of production functions they replace were read with
`pg_get_functiondef` on 2026-10-17 and changed only where marked.

- **Viewer.** Root `select-none touch-manipulation [-webkit-touch-callout:none]`, `onContextMenu` prevented; mouse drag
  ≥ 40 px → `scrollToSlide(±1)` and the ending click swallowed. `CallNumberModal` at z-[90] (an open Radix dialog sets
  `pointer-events: none` on body, so a dialog under the reel still took taps while the reel looked dead: test by
  z-index, not hit-testing). `listingUnavailable` = tagged but RLS returned no live listing. `onStorePage` hides store
  links. `isOverOverlay()` (useBackCloses) makes the chat fallback replace the overlay entry.
- **Pictures.** `categoryPicture(topId, sub)` = admin slot ?? `categoryTileDefault`; `SELLER_SUB_TILE` (182 entries);
  `NEW_ARRIVALS_TILES[].tile`. `StoreHeroBackground` + `STORE_HERO_BOX` (`aspect-[16/11] min-h-[13rem] sm:h-60`).
  `shrinkImage(file, 1600, "jpeg")` for banners. Path checks and `admin_category_image_set` / `admin_site_banner_save`
  JPEG only; `new-arrivals/*` rows deleted.
- **Views.** `product_view_daily (product_id, viewer_key, day IST)`, no client grants; `increment_product_view(p,
  p_viewer)` keys `u:<uid>` | `b:<uuid from lib/viewerKey.ts>` | `unkeyed`, inserts on conflict do nothing and adds 1
  only for a new row; purges days before yesterday on ~1 call in 500 (no new cron). `feed_products` gained
  `views_count` (drop + create in one transaction). Cards: `viewsLabel()`. Ranking (`20261017180000`, `…190000`):
  `product_trend.log2_score` = log2 Σ w·2^(demand_age_halflives(at)); `add_listing_demand` adds with
  `demand_log_add` (log-sum-exp), keeping the larger past a 2^-1000 gap (no underflow), `demand_log_of(w, at)`; `listing_demand_now(p)` = 2^(log2_score − age(now)).
  Rankings `left join public.product_trend tr` and order on `coalesce(tr.log2_score, '-infinity')`: feed_products
  (trending, then rating_avg), spotlight_listings, admin.featured_candidates, new_brand_suggestions,
  search_suggestions, related_products, for_you_products, match_products. product_trend readable by anon/authenticated
  for live listings (column grant + RLS), written only by add_listing_demand (revoked from clients). App: catalogue
  rows embed `product_trend ( log2_score )` (Popularity sort), Brand Picks order on the embed server-side (`order=product_trend(log2_score)`). Signed-out
  "Chat directly" → `cosora.pendingEnquiries` (sessionStorage, per listing, ≤ 10, < 24 h) → counted when a
  signed-in buyer opens `/chats/<that seller>`.
- **Sizes.** `data/sizeCharts.ts`: sets (`BRA_SIZES`, `ADULT_SHOE_SIZES`, …), `SIZE_CHARTS`, `SIZE_CHART_BY_SUB`
  (`"letters"` → men's / women's by gender). Upload: `FALLBACK_SIZES` only for apparel without a size field; edit mode
  resolves the listing's sub-category (`sellerIdsForCategoryId`). `SizeChartSheet` marks offered sizes (32B marks band
  32). Innerwear / footwear filters read `sizes[]`.
- **Product media.** Videos: `validateVideoFile()` then `createProductVideo({ productId })` (Bunny, else Supabase TUS);
  `duration_seconds` is an integer (round). PDFs: `checkPdf` (type + `%PDF-`), `product-files/<vendor>/<listing>/<uuid>.pdf`,
  `product_documents` (RLS like `product_images`, cap 3). Admin `fetchProductDetails()` / `ProductDetailsModal`;
  vendor-written URLs rendered only if http(s).
- **Requirement review.** `rfq_submissions` (buyer insert columns only; `rfq_submissions_guard` forces pending, ≤ 10
  waiting); `admin_rfq_review(id, approve|reject, reason, note)` inserts into `rfqs` as the definer (no rfqs trigger
  reads `auth.uid()`; the overseas stamp reads the buyer's profile) and `notify()`s the buyer (`kind rfq_review`).
  `rfqs_insert` requires `vendor_id is not null`. `rfq_category_is_open()` in `match_rfq_vendors`, `match_vendor_rfqs`,
  `lead_alert_fanout`. App: `createRfq` → `rfq_submissions`; `useMyRfqSubmissions` (30 s poll while pending);
  `BuyerBell`; Notifications picks BuyerShell for buyers. Admin `/requirement-review`, `/requirement-reasons`.

## Video Closeups: links, real reviews, saved videos (2026-10-16)

Migration `20261016140000_product_review_stats.sql`; `src/components/buyer/VideoCloseUpsViewer.tsx`, `src/lib/queries/videos.ts`.

- **Listing link:** `VIDEO_COLUMNS` (and the store page's query in `vendor.ts`) select `product_id, products ( id, status )`
  through `product_videos_product_id_fkey`; `liveProductId()` keeps the id only when the embedded listing is `live`
  (RLS hides others from buyers). `VideoCloseUp.productId`.
- **Reviews:** `product_review_stats(p_product_ids uuid[])` returns `(product_id, reviews_count, rating_avg)` for the
  first 100 ids with reviews, SQL, STABLE, SECURITY INVOKER (product_reviews is public-read), on
  `product_reviews_product_idx`. `useProductReviewStats(ids)` (staleTime 5 min) feeds the card.
- **Card:** a button (`data-testid="reel-card"`, `data-active` on the slide on screen) to `/product/<id>` or
  `/vendor/<vendorId>`; the seller's name to the store. `openLink()`: `navigate(path, { replace: true })` when the
  viewer holds a `useBackCloses` entry (over a page), a push on /video-closeups. `onActiveChange` lets
  VideoCloseUpsPage `setSearchParams({ v }, { replace: true })`.
- **Writes:** `likeVideo` / `unlikeVideo` / `dbSaveVideo` / `dbUnsaveVideo` return promises that reject on error; the
  viewer applies the change first and reverts it on rejection with a toast. Save invalidates `["saved_videos", uid]`.
  The bookmark set is computed from `savedRef` and handed to `onBookmarkChange` outside the state updater.
  Signed out (a uuid id), both show a sign-in toast and change nothing.
- **Loaded state vs taps** (2026-10-17): `knownSaved` seeds `saved` (My Saves passes its own list). On each opening
  the viewer loads likes and saves for the shown ids; `touchedSaves` / `touchedLikes` (refs, cleared at that load's
  start) record ids the buyer tapped since. When the load answers, every untouched id takes the loaded value (added or
  removed), a touched id keeps the buyer's; a failed load (`null`) changes nothing. It replaced a plain union, which
  put back a save removed while the load was in flight.
- **Saved list:** `useSavedVideoCloseUps(uid)`: `saved_videos` with `product_videos!inner (...)`, `status = live`,
  newest first, 60. `SavedCollections` renders it with its own viewer over a frozen copy of the list.
- **Keys:** window `keydown` while open and no share sheet: ArrowDown/PageDown, ArrowUp/PageUp (`scrollIntoView`
  smooth), Escape to `onClose`, M to mute; ignored in fields and with modifier keys.

## Category pictures, reports in Cosora-Admin, JPEG-only admin pictures (2026-10-16)

Migration `20261016100000_reports_in_app_admin_jpeg.sql`; `src/lib/categoryTileImages.ts`; Cosora-Admin `src/lib/jpeg.ts`.

- **Tile pictures:** `import.meta.glob("../assets/categories/tiles/*/*.jpg", { eager: true, import: "default" })` maps
  each file to its slot (`categories/<top>/<slug>`); `categoryTileDefault(topId, subLabel)` returns its URL. Each file is
  above Vite's inline limit, so it is emitted as its own hashed, cached asset and only the URLs are bundled (about
  12 KB). `Categories.tsx`: `categoryImageUrl(images, categoryTileSlot(...), categoryTileDefault(...) ?? active.image)`,
  so a picture set in Cosora-Admin still wins. `TopCategory.images` is removed. Files: tiles 480 × 480 JPEG q78
  progressive (168, 5.8 MB in the repo, ~32 KB each; a category page loads only its own), banners 1440 × 630 q74
  (11, 1.3 MB), New Arrivals tiles 400 px q82 flattened on white (12, 142 KB; they were 2.3 MB of PNG).
  `scripts/category-image-slots-check.mjs` checks one file per `categories_tile` slot and no stray files.
- **Reports:** `support_report_fraud` and `support_submit_feedback` call `admin.support_requester(false)`.
  `support_prepare_upload` and `support_post_message` call it with `false` and then raise `support_unavailable`
  (P0001) unless the ticket's channel is `fraud_report` or `feedback` or `admin.support_rollout_allows()`. Rate limits
  (3 reports, 5 notes a day), validation, `requester_can_view = false` for fraud evidence and ownership checks are
  unchanged. Bodies were taken from production with `pg_get_functiondef` on 2026-10-16. App: `ReportFraud` renders
  `FraudWizard` for any session and `SignInForSupport contact={false}` otherwise (the `EmailReportForm` path is
  removed); `AppFeedback` no longer reads `support_status`; `SupportThread` treats a fraud or feedback thread as
  available for replies.
- **JPEG:** `update storage.buckets set allowed_mime_types = '{image/jpeg}' where id = 'site-content'` (the bucket
  holds only Cosora-Admin's pictures: banners/, categories/, blog/; site.json is in `site-config`). `alter policy`
  on `site_content_admin_insert/update`, `site_content_category_insert/update`, `blog_media_admin_insert/update`:
  names `\.(jpg|jpeg)$`; the select/delete policies keep png/webp so older objects stay manageable. Cosora-Admin:
  `assertJpeg(file)` checks `file.type === "image/jpeg"` and the bytes `FF D8 FF`; `preparePicture()` encodes
  `image/jpeg` at 0.86; uploads are named `.jpg`. Staff support: `ACCEPTED_FILES` drops png/webp,
  `admin_support_prepare_upload` raises 22023 `file_type` for `image/*` other than `image/jpeg`.
- **Unverified reporters** (migration `20261016120000_support_requester_unverified.sql`): `admin_support_get()`'s
  `requester` gains `phone_unverified` = `auth.users.raw_app_meta_data->>'created_by' = 'otp-dev-verify'` (the stamp
  the test sign-in function puts on the accounts it creates; users can't write app metadata). Cosora-Admin's
  `RequesterPanel` shows a caution notice when it's true. Body is production's with that key added.

## Unread chat messages (2026-10-14)

Migration `20261014170000_chat_unread.sql`; `src/lib/queries/chatUnread.ts`.

- **`public.conversation_reads`:** PK (`conversation_id` → conversations ON DELETE CASCADE, `user_id` → auth.users
  ON DELETE CASCADE), `read_at`. RLS `conversation_reads_own_select` (`user_id = auth.uid()`); SELECT granted to
  authenticated only; no client writes. Backfilled for both participants of every existing chat at `now()`.
- **`mark_conversation_read(p_conversation_id)`** (SECURITY DEFINER, `search_path = ''`, authenticated): 42501 unless the
  caller is `user_a` or `user_b`; `read_at` = the newest `created_at` among the other person's messages (not `now()`, so a
  message still committing stays unread); upsert that only moves forward; nothing when they have sent nothing.
- **`chat_unread_counts()`** (SECURITY DEFINER, STABLE, authenticated): the caller's conversations whose
  `last_message_at` is past their line, each counted with `LIMIT 100` on `messages_conversation_idx (conversation_id,
  created_at)`, rows with a count only. `conversations_user_b_idx` added (the pair key already covers `user_a`).
- **Client:** query key `["chat-unread", uid]`, staleTime 30 s; one realtime channel per mount (unique topic, as
  `useNotifications`) with two `postgres_changes` listeners on `conversations` (`user_a=eq.uid`, `user_b=eq.uid`); any
  event invalidates; the `SUBSCRIBED` callback invalidates once (a message between the first read and the join was
  otherwise missed: found by the spec). `bump_conversation()` is what turns each message into a conversation UPDATE.
  `MobileBottomNav` shows `badgeLabel(total)` (`99+`) with `data-testid="nav-badge-chats"`; `Chat.tsx` maps `byOther`
  onto the list (keyed by the other person's id, the row id). `useChatThread` calls `markConversationRead()` after
  loading history, on an incoming message while `document.visibilityState === "visible"`, and on `visibilitychange`.

---

## Discount codes — priced by the server (admin completion Phase 10, 2026-09-29)

Migrations `20260929080502_discount_codes.sql` and `20260929084703_discount_code_save_defaults.sql`;
`supabase/functions/_shared/discounts.ts`; edge function `discount-quote`; the six payment functions;
Cosora-Admin's Discounts page (`src/lib/discounts.ts`).

- **What a code applies to.** `vendor_plan`: the plan's price for the cycle, before GST.
  `ad_purchase`: every line of an ad order except the Verified Certificate. `certificate`: the
  `verifiedCertificate` line only. `orderLineRupees(spec)` in `_shared/adPricing.ts` splits an order
  (certificate + ads = `computeOrderRupees`, asserted over 4,000 generated orders by
  `ad-pricing-check`).
- **The arithmetic is the database's** (`admin.discount_amount`): a percentage rounds to the nearest
  rupee, a flat discount never exceeds its lines, and a discount of ₹0 is refused (`no_discount`).
  Subscriptions: `base = list − discount`, then `gstOn(base)` (`subscriptionAmounts()`). Ads:
  `total = gross − discount`, no GST line (unchanged).
- **Tables (admin schema, no client privileges):**
  - `discount_codes`: code (upper case, `^[A-Z0-9][A-Z0-9_-]{2,31}$`, unique forever), kind, value,
    target, optional plans, cap, per-vendor limit, dates, on/off, note.
  - `discount_redemptions`: one per order (`unique (order_kind, order_ref)`), with the eligible amount
    and the discount in paise; `reserved` → `confirmed` or `released`; `expires_at` 30 minutes after
    reserving.
  - `discount_attempts`: codes a vendor tried that don't exist; ten in an hour locks that vendor out of
    every code for the rest of the hour.
- **Counting.** A use is a confirmed redemption, or another vendor's reservation that hasn't lapsed.
  The vendor's own open reservation doesn't count: a new checkout releases it (one open checkout per
  vendor per code). `discount_reserve` takes `select … for update` on the code row first, so concurrent
  reservations queue and each counts the ones before it. Under READ COMMITTED each statement in the
  volatile function takes a fresh snapshot, so the waiter sees the reservation that just committed.
- **The order of a live checkout (create-order):**
  1. `discount_check` (no lock) with the order's own amounts. A refusal returns
     `{ error: "discount", reason }` and creates nothing.
  2. The Razorpay order at the discounted amount, or `free_<uuid>` when it is ₹0.
  3. `discount_reserve` against that order id, passing the discount the order was priced with; if the
     code now gives a different one (an admin edited it) the answer is `changed`, and a lost race is
     `exhausted`. Either way the unpaid Razorpay order simply expires.
  4. The intent row with the discount columns; if that write fails, `discount_release`.
- **Fulfilment.** Verify and the webhook claim the intent (`created` → `paid`), confirm the redemption
  (idempotent, and it succeeds even after the reservation lapsed or was replaced, because the vendor
  was charged the discounted price), then invoice from the stored amounts. An intent from before the
  columns existed (`list_rupees` null) is invoiced from the plan, as before.
- **₹0 orders:** `{ orderId, free: true }` to verify-payment, only for `free_…` ids. It reads the
  intent, requires the caller's vendor id, `amount = 0` and a redemption, confirms the redemption, then
  claims and fulfils. No signature exists to check, so the stored order is the proof.
- **Demo mode** (no Razorpay keys, production today): verify reserves against `demo_<uuid>`, activates
  or publishes, then confirms (or releases on failure).
- **Checkout timeout.** Razorpay Checkout gets `timeout: 1500` seconds when a code is applied, inside
  the 30-minute hold.
- **Not decided here (ToDo):** a refund doesn't give the use back; a Free vendor's paid ad order still
  goes to refund review with its use confirmed.
- **Tests:** harness `scripts/admin-completion/14_discounts.sql`, `scripts/discount-race-check.sql`
  (real concurrency through pg_net), `scripts/discount-flow-check.mjs` (the functions' code, mocked
  network), and the extended `gst-check` / `ad-pricing-check`.

## Calls — one write path, `log_call()` (2026-09-23)

Phase 12 of the My Profile brief (MPF-2). Migration
`20260923182259_calls_writes_only_through_log_call.sql`.

- **No client writes.** anon and authenticated have no INSERT, UPDATE, DELETE or TRUNCATE on
  `public.calls`, and `calls_insert` and `calls_write` are dropped. `calls_select` (buyer,
  vendor or admin) is unchanged.
- **`log_call(p_vendor_id, p_product_context default null)`** returns jsonb. It's SECURITY
  DEFINER, with `search_path = ''` and EXECUTE for authenticated only.
  - It refuses: `not_signed_in` and `account_not_active` (42501); `not_a_vendor` (no
    `vendor_profiles` row) and `cannot_call_self` (22023).
  - It sets `buyer_id = auth.uid()`, `direction = 'outgoing'` and `created_at = now()`. No
    client value reaches them.
  - `product_context`: whitespace collapsed, trimmed, at most 200 characters, empty → null.
  - Rate limit, after a per-caller `pg_advisory_xact_lock`:
    - `{status: 'rate_limited', retry_after_seconds}` within 60 s of the caller's last call to
      the same vendor;
    - `{status: 'too_many_calls'}` at 5 calls to one vendor in 24 h, or 30 in an hour.

    Otherwise it returns `{status: 'logged', id}`.
- **`useCallVendor()`** calls it fire-and-forget, after callGate and the phone lookup. The dial
  never waits on it, and the Calls query is invalidated only on `logged`.
- **Nothing logs vendor-initiated calls.** `useCallBuyer()` doesn't log, so `direction` is
  always `outgoing`. `callAnalytics.ts` maps it to the vendor's point of view.
- **Tests:** `scripts/suspension-gate-check.mjs` (active/suspended pair and direct-write
  refusals). The check leaves one tagged call per run, because no client can delete `calls`.

---

## Profile stats — owner-filtered counts (2026-09-24)

Phase 13 of the My Profile brief (MPF-1). No migration.

- **Each "my N" count on `/profile` filters on the owner column.** Calls is `useCallCount()`
  (`calls.buyer_id`); Quotes and Chats are `useProfileStats()`. The SELECT policies admit more
  than the user's own rows: `quotes_select` admits the vendor who sent a quote and every admin,
  `conversations_select` admits support and super_admin admins, and `calls_select` admits the
  vendor and admins.
- **Quotes** = quotes received on the user's own RFQs. `quotes` has no buyer column, so the
  count embeds the parent with an inner join and filters on it:
  `select("id, rfqs!inner(buyer_id)", { count: "exact", head: true }).eq("rfqs.buyer_id", userId)`.
  There is one FK (`quotes_rfq_id_fkey`), so the embed is unambiguous. It is the set My Quotes
  totals.
- **Chats** = ``.or(`user_a.eq.${userId},user_b.eq.${userId}`)``, the filter `useConversations()` uses for
  the `/chats` list.
- Both throw on a read error rather than rendering 0.
- **Tests:** `tests/profile-quotes-chats-stat.spec.ts`. demo-admin catches the bug, which
  demo-buyer can't. `tests/profile-calls-stat.spec.ts` covers Calls.

---

## Flag-fix pass (2026-09-25): quote roles, the Admin Log, refused events, cron alarms

### Quotes: who changes what (MPF-18)
- `trg_quotes_update_roles`: BEFORE UPDATE on `public.quotes`, running
  `enforce_quote_update_roles()`. It is SECURITY INVOKER on purpose, because its first test
  is `current_user <> 'authenticated'`, the plan-cap triggers' idiom, and a definer function
  would always see its owner.
- Order of checks:
  1. an admin passes;
  2. id, rfq_id, vendor_id or created_at changing → 42501;
  3. the vendor (`old.vendor_id = auth.uid()`) changing anything but `status`, when it is
     not also the RFQ owner → `new.status := 'pending'`;
  4. a status change by someone who isn't the owner, other than the vendor moving to
     pending → 42501;
  5. a non-vendor changing anything but `status` → 42501.
- Terms are compared as `to_jsonb(new) - 'status'` against the old row, so a column added
  later is covered without editing the trigger.
- `submitQuote()` already upserts with `status: 'pending'`, so the vendor app needed no
  change. `setQuoteStatusDb()` (the buyer's) is unaffected.
- Check: `node scripts/quote-status-roles-check.mjs`.

### The Admin Log (MPF-26)
- **Table.** `admin.audit_log`, keyed by an identity column. Columns: `at`, `actor_id`, and
  `actor_role` and `actor_name`, snapshotted at write time so a later change doesn't
  rewrite history. Then `action` (insert, update, delete, sign_in, sign_out, invite,
  refund), `target_table` (`schema.table`), `target_id`, `own_row`, `changes` jsonb and
  `source`.
- **What `changes` holds.** An update stores `{"col": {"from": …, "to": …}}` for the changed
  columns; an insert or delete stores the row.
- **Append-only.** No grants, RLS on with no policy, and `trg_audit_log_append_only`
  refusing UPDATE and DELETE even for postgres.
- **`admin.audit_row_change(owner_col)`**, AFTER ROW, SECURITY DEFINER. It returns at once
  unless `auth.uid()` is an active admin and `pg_trigger_depth() = 1`.
  - Depth 1 is what makes the log show what an admin did, not its side effects. A definer
    RPC's own statements run at depth 1; a trigger reacting to them runs at 2.
  - Counters and derived columns are removed before comparing. An update touching only
    those is skipped, which is how an admin viewing a product (`views_count`) logs nothing.
- **Attached as `trg_admin_audit` to:**
  - FAQs and account status: `faqs`, `admin.account_suspensions`, and
    `profiles.account_status` (the trigger is `AFTER UPDATE OF account_status` there);
  - chat moderation: `conversations`, `admin.conversation_reviews`,
    `admin.keyword_blocklist`, `admin.flag_patterns`, `admin.admin_flags`,
    `admin.chat_block_reasons`;
  - vendors and catalogue: `vendor_documents`, `vendor_profiles`, `vendor_subscriptions`,
    `products`, `product_videos`, `catalogues`;
  - ads and fulfilment: `advertisements`, `certificate_orders`;
  - admin access: `admin.admin_users`.

  That is every table Cosora-Admin's RPCs and direct updates write. `admin.ad_review_log`
  is left out, being a log itself.
- **Edge functions.** Writes made with the service-role key have no JWT user, so
  `admin-invite` and `admin-refund-payment` call
  `admin_audit_record(actor, 'invite'|'refund', table, id, changes, source)`, which is
  service_role only. It is best effort: a failed record is logged in the function and
  never fails the invite or refund.
- **Readers.** `admin_audit_log_list(p_actor, p_table, p_action, p_from, p_to, p_before_id,
  p_limit ≤ 500)` pages by id, and `admin_audit_log_actors()` fills the admin filter. Both
  require super_admin or manager.
- **Cosora-Admin.**
  - `pages/AdminLog.tsx` renders times with `Intl` in `Asia/Kolkata` and shows each update
    as `field: before → after`, with the full record behind "Full record".
  - `Login.tsx` and `useAdminSession.signOut` call `admin_audit_session()`, best effort.

### Managers assign teammates' roles (2026-09-26)
- **Team roles.** `admin.is_team_role(admin_role_type)` (immutable, `search_path = ''`, no
  client grant) is true for product_moderator, vendor_ops, ads_moderator, finance_admin and
  support. They are listed by name, so a role added later isn't assignable by a manager
  until it is added there, and to `TEAM_ROLES` in Cosora-Admin's `roles.ts` and in
  `admin-invite`.
- **The four functions** (migration `20260925210601`) keep their signatures, grants and
  super_admin behaviour. The caller check is now: the service role, or an active admin
  whose `admin_role()` is super_admin or manager. For a manager:
  - `admin_set_role`: the target's current role and the new role are team roles, and the
    target isn't the caller;
  - `admin_grant`: the new role is a team role, the target isn't the caller, and an active
    admin target already holds a team role (a grant to an active admin is a role change);
  - `admin_revoke`: the target isn't the caller, and an active admin target holds a team
    role;
  - `admin_search_candidates`: admitted, because adding an existing account needs it.

  Refusals are 42501, with a message naming the rule. The last-super-admin guard is
  unchanged.
- **`admin-invite` v8.** `admin_status_of()` must say super_admin or manager. For a manager,
  a non-team role is refused (403), and so is an existing account that is the caller, a
  super admin or a manager, all before the invite or the recovery email. `admin_grant` is
  then called with the caller's own `Authorization` header and the anon key, not the service
  role, so its rule applies to every invite and `trg_admin_audit` logs the grant with the
  real actor. `admin_audit_record()` still adds the invite's outcome.
- **Cosora-Admin.** `roles.ts` has `TEAM_ROLES` and `assignableRoles(role)` (super_admin: every
  role; manager: the team roles; anyone else: none), and `admins` in `SECTION_READ` and
  `SECTION_WRITE` for manager. `Admins.tsx` offers `assignableRoles` in every role picker.
  For a manager it shows super admins, other managers and the manager's own row as text,
  with Remove disabled.
- **Admin Log.** A manager's changes arrive through `trg_admin_audit` on `admin.admin_users`,
  with `actor_role = 'manager'`.

### Scheduled jobs removed (2026-09-26)
- `20260926082046_unschedule_all_cron_jobs.sql` calls `cron.unschedule()` on every row of
  `cron.job` and raises if any remains. On 2026-09-26 that was twelve jobs. `cron.job` is now
  empty, and `cron.job_run_details` keeps their history.
- The functions and edge functions the jobs called are unchanged and still work when
  called: `drain_vendor_catalog_recompute`, `prune_search_query_embeddings`,
  `record_embedding_pipeline_health`, `sweep_ad_schedules`, `expire_subscriptions`,
  `process_due_account_deletions`, and the edge functions they posted to. The Vault secret
  `service_role_key` stays.
- Each job, what it did and the migrations that define it: `ToDo.md`, "Restore the
  scheduled jobs".

### Refused analytics events (MPF-23)
- `log_engagement_event()` keeps its signature, defaults and grants. Its handler became:
  - `when foreign_key_violation then return` (junk ids);
  - `when others`: an upsert into `admin.engagement_event_failures` keyed by
    `(date_trunc('hour'), error_code, constraint_name)`, which counts, keeps the latest
    message and event type and source, and prunes rows older than 30 days. It sits inside
    its own `exception when others then null`, so recording can never fail the page.
- The key never holds client data, so a flood of bad calls grows a count, not the table.
- `admin_engagement_event_failures(p_days)` (super_admin, vendor_ops) feeds System Health.
- Check: `node scripts/engagement-event-failures-check.mjs`. It leaves one marked row, to
  remove with SQL.

### Cron alarms (MPF-27)
- `fx-rates-refresh` is a DO block like `faq-snapshots-refresh`: read the Vault key, raise if
  it's missing, otherwise `perform net.http_post`.
- `account-deletion-sweep` is unchanged. A multi-statement pg_cron command runs in one
  implicit transaction, so a raise there would undo `process_due_account_deletions(interval
  '1 day')`. `account-deletion-sweep-alarm` (`43 3 * * *`) raises on its own when the key is
  missing.

### Subscription functions redeployed (MPF-25)
- Deployed through the MCP with `<name>/index.ts` and `_shared/gst.ts` as the file paths,
  entrypoint `<name>/index.ts`, which resolves the `../_shared/gst.ts` import.
- Versions: `create-order` v4, `verify-payment` v5, `webhook` v4 (`verify_jwt` false, as
  before).

## UI language — catalogues, the page translator, the account setting (2026-09-26)

### Catalogues
- `src/i18n/hi.json`, `src/i18n/gu.json`: flat `{ "<English>": "<translation>" }`, the same keys in
  both (7,056 on 2026-09-26). Loaded by dynamic import in `lib/i18n.ts` (`loadCatalog`), so each is
  its own chunk (~166 KB gzipped) and an English session loads neither. `main.tsx` waits up to 3 s
  for the saved language's catalogue before the first render.
- Keys are whitespace-collapsed English. A key may hold `{0}`…`{9}`: `"{0}/{1} leads used"`. The
  pattern allows an empty value, so `"{0} minute{1} ago"` matches "1 minute ago". A translation
  may leave a placeholder out (the English plural `s`), never add one. A caught value is itself
  looked up, one level deep (`"MOQ: {0}"` + `"{0} pieces"`), and capitalised if needed.
- Dates: `"4 Jul 2026"`, `"Jul 4, 2026"`, `"Jan 2025"` keep their numbers and translate the month
  name (`DATE_RE`, `MONTHS`). The bare text nodes `s` and `es` map to `""`.
- `lookup()` caches misses and hits per language (5,000 entries, then cleared).

### The page translator (`components/i18n/AutoTranslate.tsx`)
- Walks text nodes and the `placeholder`, `title`, `aria-label` and `alt` attributes, remembers each
  node's English, and re-runs on language change, on catalogue arrival and on DOM mutations.
- Skips `SCRIPT/STYLE/NOSCRIPT/TEXTAREA/CODE/PRE` text, `contenteditable`, and anything under
  `[data-no-translate]`. A `<textarea>`'s placeholder is translated; its content never is.
- No code reads rendered text back (`textContent`/`innerText`), so translating the page can't
  change behaviour; option values and data stay English.

### The coverage check (`scripts/i18n-coverage-check.mjs`, `npm run i18n:check`)
- Parses every file reachable from `src/main.tsx` with the TypeScript API and collects JSX text,
  display attributes, object values under non-technical keys, array elements, return values,
  `toast()`/`new Error()` messages, display-named variables, and template literals as `{n}` keys.
  Filters: class lists (only when every word is a class), paths, URLs, MIME types, CSS values,
  emails, file names, snake/camel identifiers (lowercase words are allowed where JSX renders them).
- Adds `src/i18n/external-strings.json` (notifications, FAQs, categories, plans, dates, data words).
- Fails on any string missing from either catalogue, or a translation with a placeholder its key
  lacks. `--write-missing out.json` lists them with their files. Skipped on purpose: `lib/i18n.ts`,
  `AutoTranslate.tsx`, `lib/supplierAgreement.ts` (English only), generated types.

### The account setting (`lib/languagePreference.ts`, `components/i18n/LanguageSync.tsx`)
- `ui_language` in `auth.users.raw_user_meta_data`, written with `supabase.auth.updateUser({ data })`
  (merges; `null` removes the key). Private to the user and arrives with the session, so no table,
  grant or extra request.
- `chooseLang(l)`: switches the device, then saves to the account if signed in; signed out, it
  records the pick in `sessionStorage` (`cosora.lang.pickedSignedOut`).
- `LanguageSync` runs `syncLanguageForUser()` once per account per page load: a signed-out pick in
  this tab is newer, so it is applied and saved; otherwise the account's language is applied; an
  account with none keeps the device's (nothing written).
- The device's language stays in `localStorage` (`cosora.lang`), so the sign-in screen after a
  sign-out is in the last language.
- `buyer_profiles.regional.language` and `vendor_profiles.regional.language` are no longer read or
  written for language (one buyer row held "English"; no vendor row held any).

### Glossary kept across both catalogues
| English | Hindi | Gujarati |
|---|---|---|
| Cosora | कोसोरा | કોસોરા |
| Buyer / Seller, Vendor | खरीदार / विक्रेता | ખરીદદાર / વિક્રેતા |
| Quote | कोटेशन | ક્વોટ |
| Requirement | आवश्यकता | જરૂરિયાત |
| Lead | लीड | લીડ |
| Product | उत्पाद | ઉત્પાદન |
| Campaign / Ad | अभियान / विज्ञापन | ઝુંબેશ / જાહેરાત |
| Verified | सत्यापित | ચકાસાયેલ |
| Under review | समीक्षाधीन | સમીક્ષા હેઠળ |
| Video Closeup | वीडियो क्लोज़-अप | વિડિયો ક્લોઝ-અપ |
| Total Order Value | कुल ऑर्डर मूल्य | કુલ ઓર્ડર મૂલ્ય |
| RFQ, MOQ, GSM, GST, PAN, KYC, TrustedSEAL, TradeSEAL | unchanged | unchanged |

## Dummy OTP: mobile sign-in without SMS (2026-09-27)

Until SMS delivery exists, any 6 digits sign in (Mitra's instruction). It is a sign-in bypass
by design, logged in `securityflags.md`.

**Client (`src/lib/auth/otp.ts`, still the only OTP seam).**
- `sendOtp()` calls `signInWithOtp` as before.
  - Accepted: `sent`.
  - Refused with `phone_provider_disabled`: it asks `otp-dev-verify` for `{ action: "status" }`
    and returns `test_mode` when enabled, otherwise `not_live`.
  - Once real SMS works, the send succeeds and the function is never asked.
- `verifyOtp(phone, code, { delivery, signupData })`: with `delivery = "test_mode"`, it posts
  `{ action: "verify", phone, code, data }` to the function and applies the tokens with
  `supabase.auth.setSession()`. The code screen passes `delivery` from its route state, so it
  survives a reload.
- `OtpVerify.tsx` shows a "Test mode" notice and hides the timer and resend link.

**Function (`supabase/functions/otp-dev-verify/index.ts`, JWT gate on).** Any 6 digits, then:
1. **Create the account** with the service-role key: placeholder email
   `p<digits>@phone.cosora.invalid`, `phone` confirmed, whitelisted `user_metadata`, and
   `app_metadata.created_by = "otp-dev-verify"`.
   - `email_exists` means the number was seen before.
   - `phone_exists` means another account owns the number, so it is refused.
2. **Generate a magic-link token** for the placeholder email (no email is sent). The account
   must carry the `created_by` tag, or it is refused.
3. **Check admin status:** `admin_status_of(user_id)` must answer `is_admin = false`. Anything
   else refuses.
4. **New account:** clear `profiles.email`, which `handle_new_user()` copied from the
   placeholder.
5. **Redeem the token** at `/auth/v1/verify` and return `access_token` and `refresh_token`.

**Switches.**
- Set the secret `OTP_DEV_BYPASS=off` to turn it off at once; `status` then reports
  `enabled: false` and the app shows "No code was sent".
- Or set `ENABLED = false` and redeploy.

**Tests.** `tests/dummy-otp-login.spec.ts` covers Login and Register with the probe number
+1 555-010-0001.
## Admin write model: roles live in the database (admin completion, 2026-09-27)

Cosora-Admin's `roles.ts` decides which buttons render. The database decides what a write
does. Phase 1 of the admin-completion plan made the two agree for **writes**; Phase 11
narrows **reads** once the pages that read these tables call RPCs.

**RLS admin arms name their roles.** A write policy's admin arm is
`is_admin() and admin_role() = any (array[...])`, never a bare `is_admin()`:

| Table | Admin writes | Other arms |
|---|---|---|
| `subscription_plans` | super_admin, finance_admin (with `trg_admin_audit`) | public read |
| `quotes` update/delete | super_admin | vendor and RFQ owner unchanged |
| `product_videos`, `catalogues` | super_admin, product_moderator | own-row vendor |
| `advertisements` | **none**: admins act only through the review RPCs (definer, `ad_apply_decision`) | own-row vendor |
| `vendor_documents` | none (reviews via `set_vendor_document_verified()`); SELECT for every admin | own-row vendor ALL |
| `buyer_profiles` | none; SELECT for super_admin and support | own-row buyer ALL |
| `profiles` | delete super_admin; update super_admin and support; insert own row only | own row |
| `engagement_events` | none (writes only via `log_engagement_event()`) | vendor reads own |

**Column guards in the BEFORE triggers** (all INVOKER; each returns early unless
`current_user = 'authenticated'`, so definer functions and the service role pass through):
- `enforce_products_moderation` / `enforce_product_videos_moderation`:
  - A non-owner admin may change only `status` and `rejection_reason`. The comparison is
    `to_jsonb(new)` against `to_jsonb(old)`, minus those two and minus every generated column.
    A BEFORE trigger doesn't see generated values, so they must be skipped or every update
    would look like an edit.
  - A move to `rejected` needs `btrim(rejection_reason) <> ''`. `reject_vendor_content()`
    applies the same rule for products and videos.
- `enforce_vendor_profile_admin_fields`:
  - `is_verified` → super_admin, vendor_ops;
  - `plan_id`/`plan_expires_at` → super_admin, finance_admin;
  - `ad_verified_until` → super_admin.
  - On INSERT, each is reset unless the caller holds its roles.
- `enforce_ads_moderation`:
  - `impressions`/`clicks` refuse any client change, owner included, and a client insert starts
    them at 0. Only `ad_impression()`/`ad_click()` (definer) move them.
- `guard_ad_deletion`: no admin bypass. A reviewed campaign is never deleted through the API.

**RPC guards:**
- `set_account_status()` refuses the caller's own account, and refuses an active admin's account
  unless the caller is super_admin.
- `request_ad_changes()` needs a note.
- `certificate_dispatch()` checks `certificate_fulfiller()` before any business rule.
- `admin_list_admins()` → super_admin, manager.
- `admin.flag_pattern_breadth_problem(text)` (no client grant) backs `admin_flag_pattern_add` and
  `_update` (when switching a pattern on). It refuses a pattern that matches `''` (so every
  message), or 2 or more of 12 ordinary sourcing messages, and caps length at 200. The 3 live
  patterns (email, Indian mobile, off-platform apps) match none.
  - A malformed regex is left to the table's CHECK, so its message is still Postgres's own.
  - To change the sample set, keep it free of contact details and app names, or the live
    patterns start failing their own check.

**Grants:** anon and authenticated hold no TRUNCATE (not subject to RLS), TRIGGER or REFERENCES
on any public table. `alter default privileges for role postgres` revokes them for new tables
too. A table created through the dashboard (as `supabase_admin`) still gets them, so revoke
by hand there.

**Admin RPCs that are whole (Phase 3, 2026-09-27):**
- `block_account_from_review(review, profile, side, reason, resume)`: row-locks the review, checks the profile is a participant and the reason is an active block reason, then calls `set_account_status()` and `resolve_conversation_review()` in one transaction.
- `approve_vendor_videos_bulk(vendor) returns int`: videos only. It replaces `approve_vendor_content_bulk()`, which also published products and catalogues.
- **Ad reasons** live in `admin.ad_reason_codes` (code, label, active, sort), read through `admin_ad_reason_codes()`.
  - `ad_apply_decision()` stores `reason_code` and `note` in `admin.ad_review_log`, and `moderation_reason` as `"<code> <note>"`. The panel shows the code's label.
  - Vendor notices use the note, else the label.
- **Reasons in the Admin Log:** an RPC calls `set_config('cosora.audit_reason', <reason>, true)` before its writes. `admin.audit_row_change()` copies it into `admin.audit_log.reason` for every audited row in that transaction, and the RPC clears it afterwards.
- **Subscriptions:** `admin_subscription_change_plan()` and `admin_subscription_cancel()` keep `vendor_subscriptions` and `vendor_profiles.plan_id`/`plan_expires_at` in step, the same pair the payment functions write on activation.
- **Reports:** `admin_report_summary(from, to)` aggregates in SQL and returns paise. Invoice amounts are rupees ex-GST, ad orders are paise, and IST days are used for grouping.

**How it was verified:** `scripts/admin-completion/01`–`04`, see `test.md` (2026-09-27).

### Reads (admin completion Phase 11, 2026-10-02; migration `20261002064904_admin_least_privilege_reads.sql`)

Seven tables let every admin role read every row through `... or is_admin()`. Each read policy now names the
roles whose Cosora-Admin section reads the table (`roles.ts` `SECTION_READ`):

| Table | Admin roles that read it | Read by |
|---|---|---|
| `vendor_documents`, `vendor_contracts` | super_admin, vendor_ops, support | Vendors: `VendorKycPanel`, `VendorContractPanel` |
| `subscription_invoices`, `vendor_subscriptions` | super_admin, finance_admin, support | `Subscriptions.tsx` |
| `ad_orders` | super_admin, ads_moderator, finance_admin, support | `AdsMonitoring` (in Ads) |
| `certificate_orders` | super_admin, finance_admin | `lib/certificates.ts` |
| `engagement_events` | super_admin | no page; Live Activity uses `admin_live_activity()` |

`buyer_profiles` was already super_admin and support (Phase 1). Vendors keep their own rows.

- **What doesn't change:** every admin function that reports across these tables (`admin_report_summary`,
  `admin_payments_*`, customers, leads, `admin_live_activity`, the support RPCs) is SECURITY DEFINER, and the views
  over them (`admin.payment_entries`, `admin.customer_summary`) are in the `admin` schema with no client grant. The
  only INVOKER functions that read the seven tables are `admin.support_context` / `admin.support_check_entity`
  (reached only through definer functions, so they run as the owner) and four trigger functions.
- **The plan-cap triggers.** `enforce_product_cap` and `enforce_catalogue_plan` fire on UPDATE as well as INSERT,
  and Cosora-Admin's Products page updates `status` directly, so a product moderator re-approving a rejected listing
  runs them as the moderator. They used to read `vendor_subscriptions` with the caller's rights; under the narrowed
  policy that read returns nothing and the cap would fall back to the free plan. Both now call
  `public.vendor_cap_plan(p_vendor)`: SECURITY DEFINER, `search_path = public`, EXECUTE for authenticated only,
  42501 unless the caller is that vendor or an admin, and the triggers' rule unchanged (an `active` subscription whose
  `current_period_end` is in the future, else `free`; `vendor_id` is unique). The triggers stay INVOKER: a definer
  trigger would see `current_user` as the owner and skip the cap. `enforce_ad_location_scope` and `enforce_lead_cap`
  keep their direct read, because only vendors reach them (admins change campaigns through the review RPCs and
  don't insert quotes).
- **Checks:** the migration's self-check (no read policy on the seven tables with `is_admin()` and no
  `admin_role()`; the helper's definer flag, path and grants; the triggers INVOKER and reading through the helper),
  and `scripts/admin-completion/15_admin_reads.sql`.

### Policies are evaluated once per query (admin completion Phase 12, 2026-10-02; migration `20261002072403_rls_per_statement.sql`)

A policy expression is evaluated for every row the query scans. A bare `auth.uid()` there is a function call per
row; a bare `is_admin()` or `admin_role()` is worse, because both are SECURITY DEFINER SQL functions, which
Postgres never inlines, so each call is a query against `admin.admin_users`. Wrapped as a scalar subquery,
`(select public.is_admin())`, the planner turns it into an InitPlan that runs once per statement and reuses the
value. All four helpers involved are STABLE and depend only on the caller, so the answer is the same.

- **Rewritten:** 87 policies in `public` and `admin` (the advisor's `auth_rls_initplan` counted 53, the
  `auth.uid()` ones; it doesn't see `is_admin()`). The statements were generated from the live `pg_policies`
  text by a query that only adds the wrapping, and the file's statements were md5-compared with its output.
- **Per row on purpose:** `owns_product(product_id)`, `owns_rfq(rfq_id)` and `is_conversation_member(conversation_id)`
  take the row's id, so they can't be hoisted.
- **One policy per command on ten tables** (`buyer_profiles`, `catalogues`, `categories`, `follows`,
  `product_images`, `recently_viewed`, `subscription_invoices`, `subscription_plans`, `vendor_documents`,
  `vendor_subscriptions`). Each had FOR ALL beside FOR SELECT, so reads OR-ed both. The ALL policy became
  INSERT/UPDATE/DELETE with identical expressions. Reads stayed the same because each ALL policy's USING was
  contained in the SELECT policy (e.g. catalogues: owner or super/product_moderator ⊆ live or owner or any admin;
  product_images: `owns_product()` is the caller's own product, which `products_select` shows). On
  `buyer_profiles` and `vendor_documents` the owner's rows came from the ALL policy and the admins' from a separate
  SELECT policy, so the new SELECT policy is their union.
- **Proof of no change:** `scripts/admin-completion/16_rls_equivalence.sql` counts what each of 10 personas sees in
  every RLS table, and how many rows an update and a delete reach on the ten split tables, before and after the
  change inside one REPEATABLE READ transaction (so live traffic can't move a count): 1,020 cells, 0 differ. Two
  injected faults gave 24 differences, so the zero is meaningful.
- **Plans:** `scripts/admin-completion/17_rls_explain.sql`. Before, every plan's Filter called `is_admin()` per row;
  after, it is an InitPlan. Buffers fell where the admin branch was reached (vendor messages 98 → 18). On 20,000
  open RFQs timing didn't move, because `rfqs_select` checks the open-RFQ branch first and that decides most rows;
  the saving is on rows the cheap branches reject (closed RFQs, non-live listings, other people's messages).
- **Not touched:** `storage.objects` policies (owned by `supabase_storage_admin`).

## Scheduled jobs: what runs, and the bounded history (2026-09-27)

Thirteen pg_cron jobs run after the 2026-09-26 deletion (`20260926082046`), the 2026-09-27 restore
(`20260927153142`) and the 2026-10-06 restore of the embedding jobs (`20261006165817_restore_embedding_jobs.sql`):

| Job | Schedule (UTC) | Does |
|---|---|---|
| `account-deletion-sweep` | 03:41 daily | Posts to `account-deletion-sweep` when work is due, then the SQL backstop `process_due_account_deletions('1 day')` |
| `account-deletion-sweep-alarm` | 03:43 daily | Raises if the Vault `service_role_key` is missing (split from the sweep so a raise can't roll back its fallback) |
| `subscription-expiry-sweep` | 03:29 daily | `expire_subscriptions()` |
| `ads-schedule-sweep` | every 5 min | `sweep_ad_schedules()`: scheduled → active at `starts_at`, and to expired at `ends_at` |
| `faq-snapshots-refresh` | :17 hourly | Rebuilds the FAQ CDN files; raises without the Vault key |
| `embedding-health-log` | every 10 min | `record_embedding_pipeline_health()` (System Health's history) |
| `fx-rates-refresh` | 16:30 daily | Posts to `fx-rates-refresh`; raises without the Vault key |
| `cron-history-prune` | 03:11 daily | Deletes `cron.job_run_details` rows older than 14 days |
| `embedding-worker` | every minute | Returns at once when nothing waits; otherwise posts to `generate-embedding` once per 20 waiting jobs (at most 10); raises if the Vault key is missing while work waits |
| `vendor-catalog-recompute` | every minute | `drain_vendor_catalog_recompute(50)` |
| `embedding-health-alarm` | :05, :15, … | Raises while `embedding_pipeline_health()` isn't OK |
| `prune-query-embedding-cache` | 03:17 daily | `prune_search_query_embeddings()` |
| `prune-embed-rate-limit` | 03:23 daily | Deletes `embed_query_rate_limit` rows older than a day (not the global one) |

- **Why the prune exists:** `cron.job_run_details` is never pruned by pg_cron and has no jobid index. It was 60,950 rows and 145 MB of the 212 MB database on 2026-09-27. At today's ~460 runs a day it now holds about 6,500 rows.
- **Reading it:** walk the `runid` primary key (`order by runid desc limit …`, or `runid > max(runid) - N`). `admin_cron_status()` does both.
- **Adding or changing a job** needs Mitra's say-so. A job whose work is conditional must RAISE when it can't do the work (see "A SQL statement that does nothing still SUCCEEDS" in `claude.md`).
- **Restored 2026-10-06:** the five embedding jobs. On the first two ticks the worker drained the 2 waiting jobs (one 7 days old), the recompute drained its 1 vendor, and `embedding_pipeline_health()` went from CRITICAL to OK. The worker's `net.http_post` has no `timeout_milliseconds`, so pg_net records a 5-second timeout when `generate-embedding` runs longer (a cold start); the function still finishes and writes the embeddings.

## Support: tickets, messages and the admin console (Help & Support, 2026-09-30; live 2026-10-01, rollout Off)

The plan and its decisions are in `documentation/help-feature-plan.md` (D-01 to D-23, A1 to A9). Migrations `20260930212818_support_schema`, `20260930213143_support_requester_rpcs` and `20260930213451_support_admin_rpcs`, and the edge function `support-attachment-verify`, are live (2026-10-01). Rollout is **off** until the launch gate (plan P7, G1).

### One request, one ticket (A1)
- Every request is one `support_tickets` row. `channel` is chat, callback, fraud_report or feedback; `category` is a `support_categories` code; `ticket_no` is `CS-` plus a six-digit sequence. `status` is new → open → resolved → closed. Resolved reopens when the requester replies within 7 days; closed is final.
- **Separate tables, not `conversations` (A2).** A chat message insert needs an active account and runs the moderation triggers, which would stop a suspended user appealing. So support has its own tables, and no requester function checks `account_is_active()`. `account_not_deleted()` still applies.
- **Staff-only fields live in `support_ticket_staff`** (assignee, the server-built `context`, fraud outcome, reviewed by and at). The requester's RLS reads `support_tickets` but never this table, so realtime can't carry the assignee to them (D-06).
- **No column a requester can read names a staff member (D-06).** `support_messages` and `support_attachments` are granted to `authenticated` column by column, leaving out `author_id` and `uploader_id`. Those would resolve to a name through `profiles.full_name`. Realtime drops columns the subscriber can't select, and staff read both tables through the definer RPCs. The schema self-check and test T5e both fail if either column becomes readable.
- `context` is built by `admin.support_context()` when the ticket opens: account status, side, and for a vendor the brand, plan and KYC counts; for a linked conversation, RFQ or quote, facts about it (last message by each side, quote state). The requester can't write it (A9).
- `support_events` records every status change by requester, staff or the system. `admin.audit_row_change()` only logs active admins, so it can't be the history (A8).

### Messages and visibility
- `support_messages.author_kind` is requester, staff or system; `visibility` is public or internal. The requester's select policy requires `visibility = 'public'`. Mutation check M1 proves the tests would notice if that filter went.
- Messages and events are append-only (`admin.support_append_only`). The only exceptions are nested trigger writes and the deletion scrub (`cosora.support_scrub = 'on'`, P6). An attachment's `status` changes once, `pending` to `clean` or `rejected`, through `support_attachment_checked()` (it updates only `where status = 'pending'`). Sending the file sets `message_id` once, and for a staff file `requester_can_view = not internal`. Clients have SELECT only; there is no append-only trigger on this table.
- Bodies are at most 4,000 characters and plain text. Render with `data-no-translate`.

### Access (A5)
- `admin.support_can_read()`: super_admin, support, manager. `admin.support_can_write()`: super_admin, support. Settings: super_admin (`admin.require_content_admin()`). Quick Guides: super_admin and support (`admin.help_content_require()`).
- Change a gate in four places together: the SQL helper, Cosora-Admin `roles.ts`, the RLS policies, and these docs. The table policies and the storage helper `support_attachment_read_allowed()` each repeat the role list rather than calling the helper, so search for the list.
- Phones are never in a readable column for staff. The admin functions return `admin.support_mask_phone()` (`+91•••••••226`; a number shorter than 12 characters shows only its last 3 digits, so at least 5 stay hidden); `admin_support_reveal_contact()` returns the full number after inserting a `reveal_contact` row in `admin.audit_log` (the action check was widened for it).
- EXECUTE is revoked from `public` and `anon` on every function except `support_status()`. One overload each; each migration's self-check fails the migration otherwise.

### Rollout and hours (A6)
- `support_settings.rollout`: off, staff (active admins plus up to 20 `test_profile_ids`), all. It starts **off**. `admin.support_rollout_allows()` is checked (through `admin.support_requester(true)`) by every function that starts a request or adds to one. With rollout Off a requester can still list and open their own requests, mark them read and end an open chat (`support_requester(false)`). `support_status()` is ungated. Tickets from test accounts are marked `is_test`. They are counted like any other request, and the inbox list can leave them out ("Include test requests").
- `support_hours` (0 = Sunday) and `support_holidays` drive `admin.support_is_open_at()` and `admin.support_next_open_at()`. After hours a chat still accepts messages (D-07); `support_status()` tells Help when the next reply can come.

### Attachments (A4)
- Private bucket `support-attachments`, path `{ticket_id}/{uuid}.{ext}`, 10 MB cap and a MIME allowlist. Photos and audio up to 5 MB, PDFs up to 10 MB, 30 files per ticket (`admin.support_reserve_upload()`).
- Upload order: a prepare function reserves the row and path (status `pending`) → the browser uploads → `support-attachment-verify` reads the first 64 bytes with the service key and calls `support_attachment_checked()` (service_role only). It checks the size cap, that storage serves the file as the type it was reserved as (the bucket only checks the type is on its list), and the signature. A refused file is deleted. Rejected files don't count toward the 30. **Only `clean` files can be sent** (`admin.support_check_files`, hint `file_unchecked`). A file whose check never ran can't sit on a message for good, because only its uploader can run the check. Cosora-Admin's `uploadStaffFile()` asks again on "pending" and reuses checked files when a send is retried. Storage policies go through `support_attachment_read_allowed()`, which admits only `clean` files, to the ticket's requester (unless `requester_can_view` is false) or to `support_can_read()`.
- **Fraud evidence is write-only for the reporter:** `requester_can_view = false`, and they see "N files received". Mutation check M3 covers it.
- Not a malware scanner. PDFs download in Cosora-Admin, never render inline. A scanner is chosen before video or signed-out uploads.

### "Waiting on us" (`admin.support_ticket_rows`)
- A request is waiting on staff while it is new or open and either its channel's own to-do is outstanding, or the requester wrote after staff last did. A system line asking them to reply doesn't count as a staff reply. Chat: the requester wrote last. Callback: the call is still to be made, or they wrote after the latest reply or call attempt. Fraud report: no outcome yet, or they wrote after the latest reply. Feedback: not marked reviewed and not waiting on the requester (taking it doesn't count as reading it).
- `waiting_at` is when the wait began. For a callback still to be made it is the booked slot, which can be in the future: the inbox shows "due in …", and the oldest-waiting figure leaves future slots out. The rules were rehearsed on their own (14/14, `test.md` 2026-09-30).

### Live updates (A3)
- `support_tickets`, `support_ticket_staff` and `support_messages` are in `supabase_realtime`. Clients treat an event as "refetch". Register `.on()` before `.subscribe()`, and give every mount its own topic (see "Realtime channels are shared by topic" below). The Free plan allows 200 connections; if that binds, swap to Broadcast behind the one hook.

### Notifications
- `admin.support_notify()` wraps `notify()` with kinds `support_reply`, `support_status`, `support_callback`, `support_receipt`. Email receipts (feedback and fraud only, D-22) are P6 and depend on Resend.

### Rate limits (`admin.support_rate_check()`)
- 5 new tickets an hour, 20 a day, 5 open at once (3 of them chats); 30 messages in 5 minutes; 20 uploads an hour; 3 fraud reports and 5 feedback notes a day; one pending callback.

### The requester side (plan P3, buyer app)
- **`src/lib/queries/support.ts`** is the only file that calls `support_*`. `supportError()` maps each refusal HINT to the words shown. `useSupportStatus(uid)` asks `support_status()` (anon too); `available` is per caller, so the key includes the user id. When it is false, or the call fails, pages show `SupportUnavailable` (phone and email), the plan's fallback.
- **`useSupportThread(ticketNo)`** uses `support_request_detail`, plus Realtime on `support_messages` INSERT and `support_tickets` UPDATE, filtered to the one ticket. Each mount gets its own topic. RLS and the column grants decide what arrives; the payload is only a "refetch" signal.
- **Uploads:** `support_prepare_upload` → storage upload with `contentType` exactly the reserved type (`baseMime()` strips `;codecs=…`) → `support-attachment-verify`, asked up to 3 times while it says `pending`. A message can carry only `clean` files. A retried send reuses files already checked.
- **Voice notes:** `src/hooks/useVoiceRecorder.ts`. MediaRecorder's first supported format from webm/opus, webm, mp4, aac, ogg; a 120 s cap; `denied` or `unsupported` falls back to the audio file picker. The mic button keeps pointer capture while recording; a keyboard press toggles instead.
- **Automatic messages** are rendered from `support_messages.event` and `meta` (`SupportThread.tsx` `systemText`), so they translate. `body` is the English fallback for an unknown code.
- **Links into support:** `supportChatHref({category, entityType, entityId})` (`lib/supportContact.ts`). `resolveTopic()` ignores a topic that's off or for the other side, and `category=account` means the person's own account topic. A link to a switched-off topic (billing, D-11) still works: the person picks one.
- **Frames:** `components/support/SupportFrame.tsx`. The seller dashboard for sellers, the back header otherwise; brand-vendor accents on seller surfaces, brand-buyer on buyer ones.

### Background (plan P6, 2026-10-01)
- **Confirmed fraud.** `trg_fraud_finding_on_outcome` (AFTER UPDATE OF `fraud_outcome` on `support_ticket_staff`) upserts `admin.fraud_findings` by ticket for warned, suspended or escalated_legal, and sets `withdrawn_at` for anything else.
  - The subject comes from `support_fraud_details`: a vendor or buyer id directly; a product's or ad's vendor; otherwise none.
  - The name is the store's `brand_name` or the profile's `full_name` then, falling back to the reported name.
  - "What they did" is the newest staff internal note, which `admin_fraud_set_outcome()` writes just before the update.
  - No foreign key to the ticket, so the record survives the purge; `support_sweep_purge()` nulls `ticket_id` and stamps `report_purged_at`.
- **The sweep.** `support-sweep` (edge, service_role) → `support_sweep_run(50)` → Storage `DELETE /object/support-attachments {prefixes}` per due request → `support_sweep_purge(ids)`.
  - What's due is `admin.support_purge_due()`: a fraud report filed over a year ago and resolved or closed; any other request whose requester is gone or `account_status = 'deleted'`.
  - Paths outside `{ticket_id}/` are never deleted; the request is left and logged.
  - `support_messages` and `support_events` are append-only (`admin.support_append_only`). The purge sets `cosora.support_scrub = on` for its transaction, and the cascade from `support_tickets` does the rest.
  - The schedule (`*/15`, raising without the Vault key) is `scripts/support-sweep-schedule.sql`, applied only after approval (D-21).
- **Receipts.** `support-receipt` → `support_receipt_target(ticket_no, sub)` → `_shared/resend.ts` → `support_receipt_record()`.
  - One `receipt_emailed` event per request; three `receipt_failed` events stop retries.
  - `not_configured` records nothing, so a receipt can still go once Resend is set up.
  - Phone sign-in placeholder addresses (`@phone.cosora.invalid`) and unconfirmed emails count as `no_email`.
- **`/grievance`** reads `GRIEVANCE_OFFICER` (`src/lib/grievance.ts`); null renders `NotFound`.

### Tests
- `scripts/support-role-simulation.sql`: 61 checks in one call; it writes nothing (the last statement aborts the transaction). 61/61 against the live functions on 2026-10-01 (`test.md`). Re-run it after any change to the support functions or policies.

## Staff registration — generated IDs, emailed temporary passwords (2026-10-01)
- **Who:** super admins and managers, on Cosora-Admin's Admins page. A manager registers people into the five team roles only. The edge function checks this, and so does `admin_grant()`, which runs with the manager's own token.
- **What's generated:**
  - `admin.staff_next_employee_id()`: `EMP-0001`, …
  - `admin.staff_work_email(name, id)`: `first.last@cosora.in`, made unique against `auth.users` and the directory.
  - A 16-character temporary password, from an alphabet with no look-alike characters. The edge function makes it and never stores it.
  - The formats are interim (`ToDo.md`).
- **Flow** (`admin-staff`, `register`):
  1. `admin_staff_identifiers()` (which also refuses a personal email already registered: 23505, HINT `already_registered`);
  2. GoTrue `POST /admin/users` with `email_confirm`, `app_metadata {created_by: "admin-staff", must_change_password: true}`;
  3. `profiles` email and name;
  4. `admin_staff_record()`;
  5. `admin_grant()` with the caller's token (on failure the auth user is deleted, and the directory row goes with it);
  6. Resend to the personal email, or `delivery: "shown"`;
  7. `admin_staff_password_event('issued')`;
  8. `admin_audit_record('insert', 'admin.staff_members')`.
- **First sign-in:** `RequireAdmin` renders `ChangeTemporaryPassword` while `session.user.app_metadata.must_change_password` is true. `set_password` changes the password and the flag together through the admin API, and the panel refreshes the session to get the new claim. This is a panel gate. The database authorises by role, as for every admin.
- **Resets:** the work email has no mailbox, so "Forgot password" can't reach these accounts. `reset_password` issues a new temporary password the same way, and nobody can reset their own. Existing sessions aren't signed out: GoTrue's admin API can't revoke another user's sessions by id.
- **Not touched:** buyer and vendor sign-in. No `auth.users.phone` is set, and `otp-dev-verify` only opens accounts it created.

## Seller registration — the documents step can be skipped (2026-12-08)

Migration `20261208171205_registration_documents_skippable.sql` patches three functions by anchored text (CRLF
normalised, each anchor once, re-runnable; self-check at the end):
- `submit_vendor_registration()`: `v_skip` from `documents.skipped` (boolean, default false). Skipped: any of
  pan / gst / registration / aadhaar / tax_id / owner_id as an object → `invalid_registration`; no identity checks; the
  profile upsert keeps the stored `pan`, `gstin`, `cin` (`case when v_skip then v.<col> else excluded.<col> end`);
  `v_doc_types` is `{catalog}` only, so only catalogue rows are replaced; no identity rows inserted; the result carries
  `documents_skipped`. The catalogue, the store PDF, the product-or-catalogue rule and everything else are unchanged.
- `admin_vendor_registration_decide()`: after AR-L03, an overseas approval needs a `business_registration` and an
  `owner_id` row with no `rejection_reason` (`documents_missing`, P0001).
- `seller_home_summary()` (still SECURITY INVOKER): `review.documents_missing`, inline (browsers can't call `admin.*`),
  counted only while `my_seller_registration().status` is registered or pending.

Browser: `RegistrationPayload.documents.skipped` and its branch in `validateRegistration()` (the same rules;
`scripts/registration-validation-check.mjs` has 5 new cases). Onboarding's `skipDocuments()` clears step 7's state and
`goToStep(8)`; `buildPayload` sends `{ skipped: true, registration: null, catalogue, catalogue_pdf }` and the submit
uploads no identity file. /kyc adds documents through `addGstDocument()` (writes `vendor_profiles.gstin` when none is
stored, then the `gst` row; `gstProblem()` needs the PAN on file and matching) and `addOverseasDocument()`
(`business_registration` kind `foreign_registration` with its number and country, `tax_id` with its number, `owner_id`
with passport / national_id), all through `resubmitKycDocument()` and so `replaceVendorDocuments()`.

Verified on a scratch Postgres 16 with the real function bodies from the migration files and stubbed tables: the patch
applies, compiles and re-runs as a no-op; skipped India registers with 0 documents and keeps an existing PAN; skipped
with a PAN is refused; not skipped with none is `missing_document`; the full set still registers; skipped overseas is
`pending_review`; approval is refused with 0 or 1 of the two documents and passes with both.

## Seller registration — one submit, a publish gate, reviewed photos (2026-11-13)

Onboarding audit fixes 1–20 (Mitra's decisions D1–D10 in `subscription-session/SESSION-CONTEXT.md`). Branch
`onboarding/registration-fixes` in both repos. Migrations, in release order: `20261113100000` core, `100100` submit,
`100200` publish gate, `100300` admin, `100400` Free catalogue / overseas billing / reach, then both apps, then
`100900` (the browser-write guard, which would break the old app's onboarding if it went first).

**State.** `vendor_registrations` (one row per submission: `pending_review`, `registered`, `rejected`, the reason,
who decided) beside `vendor_profiles.onboarding_complete`, which stays the flag every older reader uses.
`my_seller_registration()` returns `{status: none|pending|rejected|registered|exempt, reason, contract_signed,
country_code, gate_on, latest_submission}`; `seller_registered(uuid)` is the boolean the gate uses.
`admin.registration_exempt` lists the six demo sellers. `vendor_profiles.country_code` follows `country`
(`admin.sync_vendor_country_code`).

**The submit.** The browser uploads every file first (KYC to the private `business-docs` bucket under
`<uid>/kyc/` or `<uid>/contract/`, pictures to `product-images/<uid>/…`), then calls
`submit_vendor_registration(p_submission uuid, p jsonb)` once. The function:
- checks the caller is signed in and active and the payload is at most 64 KB;
- takes `pg_advisory_xact_lock(hashtextextended('cosora.vendor_registration:' || uid, 0))`, so two tabs or a
  double tap serialise; a repeated `p_submission` gets the first answer back (the lost-reply retry);
- refuses `already_registered` and `awaiting_approval` (P0001);
- validates everything (22023 with one key each: `invalid_phone`, `gstin_pan_mismatch`, `missing_document`…;
  `src/lib/registrationValidation.ts` mirrors the rules and `registrationErrorText()` words the keys), including
  that each private file exists in the caller's own folder (`admin.reg_private_file_ok`) and each public URL is a
  plain Storage URL in the caller's folder (`admin.reg_public_file_ok`);
- writes the profile, documents (returning the files of the documents it replaced as `superseded_files`, which the
  browser then removes), premises photos, the first product and its pictures, the catalogue (through review), the
  contract, the WhatsApp consent and the profile's role, and for India sets `onboarding_complete` last. An overseas
  submission stays `pending_review` until `admin_vendor_registration_decide()`.
The browser removes its uploads only when the database refused the submit; when the answer was lost it keeps them
(the registration may have been saved) and retries with the same submission id. `scripts/onboarding/race.mjs` fires
parallel submits: one registration, one product, one contract.

**The gate.** `admin.require_registered_seller()` runs as `trg_0_registered_seller` (named to run first) BEFORE
INSERT on products, product_videos, catalogues, advertisements and quotes, for `authenticated` callers that aren't
admins, while `admin.feature_on_for('seller_registration_required', uid)`; message "Finish your seller registration
first", hint `registration_required`. The app's `RegistrationBanner` says the same before the seller tries.
`RegisteredVendorGate` waits for `my_seller_registration()` instead of trusting the localStorage hint (the race that
showed a registered seller an empty form).

**Server-owned columns.** `trg_vendor_profiles_registration_guard` (migration `100900`) refuses an `authenticated`
write of `onboarding_complete` or `office_photos` (42501). Only definer functions set them.

**Premises photos.** `vendor_premises_photos` (url, position, status `under_review|live|rejected`, reason, reviewer).
The seller inserts (url, position) and deletes own rows; `admin.vendor_premises_photos_guard()` forces a browser's
row into review, checks the folder and keeps at most 12 not rejected under a lock per seller.
`admin.vendor_premises_photos_cache()` (definer, after every change) rewrites `vendor_profiles.office_photos` with
the approved URLs in order, so the store reads one column. Decisions: `admin_premises_photo_review()`.

**Admin queues.** `admin_registration_queue(kind, limit, after, after_id)` (approvals: pending registrations;
documents: sellers with unreviewed documents, through the partial index `vendor_documents_unreviewed_idx`) and
`admin_premises_photo_queue(...)` page oldest first by keyset; `admin_registration_queue_counts()` feeds the nav
(refetched every minute). `admin.require_admin_role(roles[])` is the shared role check. Every decision RPC takes
`p_reason` with no default: send `''` when approving, or PostgREST finds no function.

**Free catalogue, overseas billing, reach** (`100400`; each patched function's body is pinned by md5 first):
- `enforce_catalogue_plan()`: a plan without automatic catalogues keeps `limits.catalogues_max` (Free 1) catalogues
  not rejected, counted under `cosora.catalogue_cap:<vendor>`.
- `subscription_fulfil()`: an overseas seller's invoice has no place of supply, inter-state supply (IGST), and the
  recipient carries `country` and `country_code`.
- `admin.viewer_trade_buyer()`: the viewer's buyer type is one of the five trade types. `match_products` multiplies
  a registered overseas seller's score by 1.10 for them; `feed_products` adds 1.0 to its trending score.
- `feed_products` was dropped and recreated (a new parameter overloads otherwise): `p_supplier` ('india' |
  'international') and the column `vendor_country_code` (null until the seller is registered). The filter is an
  `IN (select … from vendor_profiles)` subquery: an `OR` over the joined seller's columns made every call about 5x
  slower (760–1,040 ms against 175–199 ms locally). `scripts/onboarding/reach.sql` pins the unfiltered results to
  md5 baselines taken before the change.

**After the final review (2026-11-13).**
- *Cosora's own Storage.* `admin.storage_origin` holds the project's address (production's is seeded; a local stack
  sets its own: `update admin.storage_origin set origin = 'http://127.0.0.1:54321'`). `public.own_storage_object(url,
  bucket, owner)` (definer; public buckets only; a signed-in caller about their own folder) is true for a plain URL
  on that origin, in the owner's folder, whose object exists. The premises-photo guard, the submit's file checks and
  `admin_premises_photo_review` (approve) use it, and Cosora-Admin compares the photo's origin with its own.
- *A photo's file can't be swapped.* Three restrictive policies on `storage.objects` refuse a browser's insert,
  update or delete of an object a `vendor_premises_photos` row points at (`premises_photo_file_in_use`). Delete the
  row first, then the file. `storage_object_in_use` is untouched (the unreleased 2026-11-05 security branch rewrites
  it; patching it here would collide).
- *Country.* `admin.sync_vendor_country_code()` refuses a browser that makes `country_code` anything but India (a
  first row may say India or nothing; a later edit may only fill in India where nothing was known). Admins and the
  definer submit aren't refused.
- *Held until registered.* `trg_hold_until_registered` (before update of status on products, product_videos,
  catalogues) refuses `live` while `public.registration_held(vendor)`: the latest registration is pending or sent
  back and the seller isn't registered or exempt. Whatever the gate switch says.
- *Resubmission.* The registration's `result` records `product_id` and `catalogue_id`. A resubmission after a
  rejection replaces that product and catalogue if never approved (they don't count against the limits), counts
  approved photos against the 12, and hands back to the browser (`superseded_files`, `superseded_public`) only files
  nothing points at any more. Replaying a submission that was sent back raises `submission_closed`.
- *Decisions name their submission:* `admin_vendor_registration_decide(vendor, submission, approve, reason)`.
- *The browser's cleanup.* Uploads are removed only when nothing can have been saved with them: the submit never
  left, or the database answered with an SQLSTATE (`isServerRefusal`). A dropped connection keeps them, and the next
  Submit sends the same files with the same submission id while the picks are unchanged
  (`registrationFilesSignature`). After a refusal the form starts a new submission id.
- *Smaller:* staff ids (`reviewed_by`, `decided_by`) aren't client-readable (column grants); `seller_registered()`
  answers a signed-in caller about themselves only; the photo cache writes only when the approved set changed;
  every address `office_photos` held before is kept in `admin.office_photos_before_20261113`; 100900 rebuilds the
  cache from the approved photos.

**Tests.** `scripts/onboarding/registration.sql` (113 cases), `reach.sql` (18; the feed is compared with its
previous version, recreated in the run), `race.mjs`, `audit-repro.mjs`, `scripts/registration-validation-check.mjs`
(32), `tests/local/registration-fixes.spec.ts` (22, buyer and admin).

## Integrations

### Supabase
**Production is `fjvwzcvaycjbzazcfpkj` (cosora-mumbai, ap-south-1) since 2026-11-30.** Sydney (`vxdhhgdfubqedfpwfyrb`)
is frozen and still running; never migrate it ("Production in Mumbai" below).
Postgres + Auth (OTP phone login, Google OAuth secondary) + Storage + Realtime +
Edge Functions. `conversations` and `messages` are in the `supabase_realtime`
publication. **The org is on the Free plan: 5 GB/month egress shared org-wide across
database, auth and storage.** Blowing it 402s the entire app. Most media constraints below
descend from this one fact.

### Edge Functions (`supabase/functions/`)
`image-search`, `razorpay-create-order`, `razorpay-verify-payment`, `razorpay-webhook`,
`subscription-create-order`, `subscription-verify-payment`, `subscription-webhook`.

### Payments — Razorpay


Full runbook: **`supabase/RAZORPAY.md`**. Read it before touching anything under
`supabase/functions/*razorpay*` or `*subscription*`.

Two independent flows — **ads** and **subscriptions** — share one Razorpay
account and one checkout helper, with three edge functions each
(`create-order` → `verify-payment` → `webhook`). There is **no Razorpay
Subscriptions API and no autopay**: every billing period is a discrete order the
vendor pays explicitly, which is why the subscription flow mirrors the ad flow.

Invariants that must survive any edit here:

- **Amounts are computed server-side, never accepted from the client** — from the
  placement price table (ads) or `subscription_plans` + 18% GST (subscriptions),
  at both create-order and verify time. The vendor id comes from the caller's JWT.
- **create-order must persist its intent row before the client opens Checkout.**
  Both fulfilment paths work by claiming that row; with no row a completed
  payment reports success and delivers nothing. Never let that insert go unchecked.
- **Only `not_configured` may fall back to the simulated checkout.** Any other
  create-order error must throw. Treating a real gateway failure as "not
  configured" publishes ads and activates plans for free.
- **Fulfilment is idempotent via a conditional `'created' → 'paid'` UPDATE**,
  shared by verify-payment and the webhook. Whichever lands first wins. Don't
  replace this with a read-then-write.
- **The two webhooks must keep `verify_jwt = false`** in `supabase/config.toml`;
  Razorpay authenticates by HMAC of the raw body, not a JWT. With the JWT gate on,
  every callback 401s before the handler runs and the backstop silently dies.
- **Both webhook URLs receive every `payment.captured`** for the account and
  no-op on order ids absent from their own intent table. Intended.

Secrets live only as Supabase function secrets (`RAZORPAY_KEY_ID`,
`RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`) — never in `.env`, which is a
Vite frontend file and ships to the browser. The key **ID** is public; the key
**secret** and webhook secret must never enter the repo.

The configured account is **live mode** — checkouts move real money. Unsetting
`RAZORPAY_KEY_SECRET` reverts both flows to simulated checkout with no redeploy.

`ad_orders.status = 'refund_review'` marks a paid order that must not be
fulfilled (a Free-plan vendor who paid for ads). **Refunds are manual** — there
is no automated gateway refund call. Monitor that status.


### Video upload (TUS)
Resumable via `tus-js-client`, 6 MB chunks (Supabase rejects any other size), against the
direct `<ref>.storage.supabase.co` hostname. Import as `{ Upload }` — `{ tus }` typechecks
and fails at runtime.

### Deployment
**Primary — Vercel**: `https://textile-spark-net.vercel.app`, project
`abhishekmitraaas-projects/textile-spark-net`, team `abhishekmitraaas-projects`
(`team_m86fYQNTuPr5kMKkb6qWi32B`). Manual redeploy: `vercel --prod --yes` from the project
root (requires Vercel CLI login). GitHub auto-deploy is connected via `vercel git connect`
— pushing to `main` on `github.com/abhishekmitraaa/textile-spark-net` deploys to
production; other branches get preview deploys.

### Admin panel
Built, but in a **separate repo (`Cosora-Admin`)** against the same Supabase project.

---

## Load testing — k6 against the live project (Master Prompt 12 Part F, 2026-09-23)

`scripts/load/`: `mint-tokens.mjs` → `marketplace.k6.js` → `analyze.mjs`. There is no
staging project (branching needs a paid plan), so it runs against production, inside the
synthetic population, with these rules. Each one exists because breaking it would touch a
real user, a real bill or the moderation system. **That population was deleted on
2026-09-23** (see "The load-test population" below). Re-running the harness needs a new one,
tagged the same way so the same cleanup script can remove it:

- **Sign in first, outside k6.** GoTrue rate-limits password grants per IP: 151 sign-ins in 4
  minutes from one address drew two 429s, each cleared by a 60 s wait. Fifty VUs signing in at
  t=0 would measure that limit, not the marketplace. Tokens (1 h) go to a file outside the
  repo.
- **Same calls as the app.** Every select is copied from `src/lib/queries/*`: New Arrivals,
  product detail, search + hydration, My Quotes, the vendor dashboard's plan / pool / quoted-ids
  / vector ranking / direct inbox, quote submit, RFQ post, chat history + send.
- **Writes stay synthetic.**
  - View counters only on `[LOADTEST]` listings, and no `engagement_events`, so no real
    vendor's analytics move.
  - Quotes only on `[LOADTEST]` RFQs. Chat only in the buyer's existing loadtest↔loadtest
    thread (0 of the 220 involve a real user).
  - Letters-only chat text: digits match the phone flag, `@` the email flag, and a flag locks
    the thread.
  - Searches only for terms with a cached embedding (no OpenAI call). New RFQs at 3% of buyer
    iterations, since each one is an embedding job.
- **Egress is metered** (5 GB/month, org-wide on the free plan). The New Arrivals query ships
  the whole live catalogue: 377 rows, 21 KB gzipped (149 KB raw). The vendor lead pool ships
  every open RFQ: 253 rows, 12.5 KB gzipped. One realistic 10→50-VU step run received
  36.8 MB.
- **Cap refusals are answers, not failures.** Each `P0001` lead-cap refusal is counted
  separately, and its "already quoted N" is checked against the vendor's dashboard number
  (the findings §2 regression).
- **Read the server side too.** The client error rate hides pool exhaustion (see claude.md:
  the gateway retries `504 PGRST003`). Sample `pg_stat_activity` during the run, then read
  `postgrest_logs` / `postgres_logs` / `edge_logs` for the window with `query_logs`, and
  split k6's own timings (`http_req_connecting` / `tls_handshaking` / `waiting`) to place a
  stall.

**Measured capacity on the current free-tier project (2026-09-23, from India to the project's
region, ~300 ms RTT floor).**
- **Realistic users (1–3 s think time):** throughput is linear to 50 VUs, at 7→15→22→30→38
  req/s with p95 0.65–1.1 s and 0 failures. That was after `20260923093304`; before it, the
  health check's 64 s scan emptied PostgREST's pool at 50 VUs.
- **No think time:** 66 req/s at 25 VUs, ~128 req/s steady at 50 VUs, p95 ~0.6 s. A burst of 50
  simultaneous requests queues up to 7 s behind PostgREST's pool of ~10 connections, with no
  PGRST003 at that size.
- **Connections:** peak 29 of 60 in total; PostgREST never exceeded ~11, whatever the load.
  The 60 ceiling (findings §1) is therefore not what limits 50 concurrent users. PostgREST's
  pool size and payload size are, in that order. Queries are cheap in the database (New Arrivals
  9.7 ms, search 20 ms, vendor plan 6.5 ms).
- **Payload scales with the catalogue, not the page.** New Arrivals sends every live product
  and the vendor lead pool every open RFQ. At 10k products a New Arrivals visit would be
  ~560 KB gzipped, and 5 GB of egress would cover ~9,000 visits a month. Pagination is the fix,
  and it is a UX decision, not done here.

## Testing Patterns

Established 2026-09-05, when the chat pipeline was first tested at both layers.
Follow these rather than reinventing them; each one exists because its absence
produced a wrong result.

### Test credentials come from the environment (2026-09-11, Master Prompt 8)

`scripts/lib/test-credentials.mjs` (Cosora-Admin has an identical copy) is the only
place a test reads a password. It checks `process.env` first, so CI can inject
repository secrets, then the gitignored `.env`. Names are in `.env.example`:
`DEMO_BUYER_PASSWORD`, `DEMO_VENDOR_PASSWORD`, `DEMO_ADMIN_PASSWORD`,
`MP_VENDOR_PASSWORD`, `MP5_LINK_PASSWORD`, `TEST_VENDOR_PASSWORD`, `FIXTURE_PASSWORD`.

| Caller | Use | Why |
|---|---|---|
| `scripts/*.mjs` | `credential(name)`, `demoAccount(role)`, `demoPasswordFor(email)` | Throws with the variable's name, rather than surfacing later as "Invalid login credentials" |
| `tests/*.spec.ts` | `optionalCredential(name)` / `hasCredentials(...)` + `test.skip(...)` | A throw while Playwright collects files aborts every spec, not just this one |
| The dev account switcher | `__DEMO_PASSWORDS__`, defined in `vite.config.ts` | Defined only for `command === "serve"`; `null` in every build |
| Fixture seed SQL (Cosora-Admin) | `current_setting('cosora.fixture_password')` + a guard `DO` block | The SQL editor cannot read `.env`; the guard aborts before any account is created if the setting is missing |

Every demo account now has its own password, so a script that signs in several of them
by address uses `demoPasswordFor(email)`, not one shared constant.

### Two layers, and a mismatch is a FAIL

Every feature needs a **database** check (`supabase-js` against the real project,
real logins) *and* a **UI** check (Playwright driving the real app). A feature
passing one and failing the other is a failure, not a partial pass. `/notifications`
is the worked example: `notifications-check.mjs` passed 6/6, the rows were correct
in the table, the RLS was right — and the page rendered blank, because nobody had
opened it in a browser.

### Judging a write

Inherited from `Cosora-Admin/scripts/rls-matrix.mjs` and not negotiable:

- **Table UPDATE/DELETE → judge on ROWS RETURNED.** An RLS denial does not raise.
  The row is invisible, the statement matches zero rows, and PostgREST returns
  success. Append `.select()` and count.
- **INSERT and RPC → judge on the error.** A `WITH CHECK` violation and a
  `raise exception` both surface.
- **A `returns void` RPC returns no rows on SUCCESS**, so row-counting inverts it.
  `rls-superadmin.mjs` carries an `{ rpc: true }` flag on those cases.

### Fixtures

`Cosora-Admin/scripts/seed-chat-fixtures.sql` — buyerA/buyerB/vendorA/vendorB at
deterministic ids `cf00000*`, `chatfx-*@cosora.test`. Torn down by
`drop-chat-fixtures.sql`.

**The load-test population** — `loadtest-buyer-1..250` / `loadtest-vendor-1..120`
`@cosora.test`, one shared password read as `LOADTEST_PASSWORD` (`.env`, never source),
content tagged `[LOADTEST]`. Created 2026-09-16 outside both repos, and live in the
production catalogue until **2026-09-23, when `scripts/loadtest-cleanup.sql` deleted it.** None
of these accounts exists now. The notes below stay as the rules for any future population.
A smaller one (40 buyers, 20 sellers) was made by `scripts/load/loadtest-seed.sql` on 2026-11-29, used for one
signed-in run and deleted the same night with the cleanup script (`cosora.loadtest_expected_users` 60). Its requests
are addressed to test sellers, so no lead alert reaches a real seller (all switches are on since 2026-11-17).

- **A user row inserted straight into `auth.users` must carry `''`, not NULL, in
  `confirmation_token`, `recovery_token`, `email_change_token_new` and `email_change`.**
  GoTrue scans them into non-nullable strings, so the password grant fails with
  **HTTP 500 "Database error querying schema"** before it ever checks the password. The
  row looks perfect in SQL and nobody can log in. All 370 were like this; repaired
  2026-09-23 by `scripts/loadtest-auth-token-repair.sql` and verified with
  `scripts/loadtest-login-check.mjs`. The other four token columns were already `''`.
- **A load-test vendor quotes `[LOADTEST]` RFQs only.** Open-marketplace RFQs include real
  buyers' requests, and a test quote would land in a real inbox.
- **Removal: `scripts/loadtest-cleanup.sql` (written 2026-09-23, run 2026-09-23).** It is not a
  migration and must stay out of `supabase/migrations/`.
  - **The run.** The committed file (md5 `7120cf99…` with LF endings, unchanged since
    `4c4a762`) was sent through MCP `execute_sql`, statements verbatim from `begin;` onward,
    with the header and some inline comments trimmed. It ran first as the dry run, then with
    only the mode set to `'commit'`. The dry run's report matched the expected population
    exactly. The commit run passed its own leftover and drift checks, and its final SELECT
    returned all zeros. The file on disk was never edited. To reuse it for a future
    population, use the same email pattern and `[LOADTEST]` tags. Apart from the mode line,
    only `cosora.loadtest_expected_users` then needs changing.
  - **Dry-run by default.** It deletes inside one transaction, verifies, then rolls back and
    reports. Change one line to `'commit'` to delete for real.
  - **Preflight refusals.** It pins the target to the exact email regex and a count of 370.
    It refuses if an admin, a Storage object, a Bunny video or a signed contract is involved,
    or if a real user's own content would be destroyed (a real vendor's quote on a synthetic
    RFQ, a mixed conversation, a real review).
  - **Post-checks.** Nothing synthetic may remain, and a before/after count of every table's
    real rows must be unchanged.
  - **The cascade was mapped from `pg_constraint` and the DELETE triggers, not assumed, and a
    single `delete from auth.users` is NOT safe:**
    - `trg_products_sync_vendor_catalog` inserts into `vendor_catalog_recompute_queue`
      (FK → `vendor_profiles`) on every product delete. Inside one cascade that can fire after
      the vendor row is gone, violate the FK and abort everything.
    - `messages.quote_id` / `messages.rfq_id` and `rfqs.product_id` are NO ACTION.
    - `engagement_events.viewer_id` is SET NULL, so synthetic views of real listings would
      survive, anonymised.
    - `vendor_contracts` is RESTRICT.
  - Hence the order: conversations → RFQs (quotes cascade) → leftover quotes → ads → products
    → synthetic viewers' events → `auth.users`.
  - Checked 2026-09-23: the population is closed. It has 0 links to real users' content and
    owns 0 Storage objects; every product and RFQ carries the tag.

- **Never the demo accounts.** `messages` has no DELETE policy for any role, so
  every probe message is permanent; and a crashed run leaves a demo account
  suspended. Probe traffic goes in a throwaway pair or nowhere.
- **A fixture must not be matchable by the rules it tests.** The first version
  tagged rows `chatfx-${Date.now()}`; a 13-digit timestamp contains a 10-digit run
  starting 6-9, which is exactly what the seeded *Indian mobile number* pattern
  matches. Every regex probe was flagged by the phone pattern first. Tags are
  alphabetic now.
- **Seed the state a test needs to observe surviving.** The suspension-scope
  regression needs a live product, an active ad and a review that predate the
  suspension, and a **live paid subscription** — without the last one
  `enforce_plan_limits` raises `P0001` from a BEFORE trigger before RLS is
  consulted, and the advertisement case reports DENY whether or not the gate works.

### Assert deltas, not absolutes

`conversation_reviews`, `messages` and `account_suspensions` have **no client
DELETE policy**, deliberately. A test cannot clean them, so an absolute count
measures history rather than the test. Snapshot ids before the action and diff.

### Prove the negative has a positive

Any "X is blocked when suspended" case must also run **while active** and pass.
Otherwise a refusal for an unrelated reason — a missing column, a plan limit, a
lock left by an earlier run — reads as a working gate. Both halves, every time.

### Playwright

`playwright.config.ts` (added 2026-09-05; the repo had none, and
`tests/new-arrivals.spec.ts` probed ports 8080–8085 itself).

- **`fullyParallel: false`, `workers: 1`.** These specs flip moderation state on
  shared fixture rows against one live database; in parallel one spec's
  suspension lands mid-assertion in another.
- **No `webServer`.** Both apps are long-running dev servers a human usually has
  open (`:8080` here, `:5174` for Cosora-Admin); letting Playwright start and kill
  them makes a test run stomp on that.
- **Screenshots go to `screenshots/`, never `test-results/`.** Playwright wipes
  `test-results/` at the start of every run, so evidence written there is
  destroyed by the next spec file.
- **Auth is injected, not driven.** Sessions are minted with `supabase-js` in Node
  and written to `localStorage` under `sb-<project-ref>-auth-token` via
  `addInitScript` before the app boots. Production auth is OTP; driving the
  password form would be testing a dev affordance.
- **Assert what the user sees, not what the DOM says.** The locked-thread send
  button is checked on **computed opacity**, not `toBeDisabled()` — it regressed
  once via a Framer inline-opacity issue where the button was genuinely disabled
  while still looking enabled, and `toBeDisabled()` passes straight through that.
- **For an action with a server effect, read the server back.** The admin Resume
  button is asserted by re-reading `conversations.status` after the click. A UI
  that forgot `p_resume=true` would show the same success toast over a still-locked
  thread.

### Realtime channels are shared by topic

`supabase.channel(name)` **returns an existing channel** when one with that topic
is already open. Two components using the same hook therefore share it, and the
second `.on()` after the first `.subscribe()` throws *"cannot add
`postgres_changes` callbacks … after `subscribe()`"* — which escapes the effect and
kills the React tree. Give each hook instance its own topic suffix. React Query
already dedupes the data; the channel is only an invalidation signal.

## Known Constraints / Tech Debt

The list below is the accumulated set of invariants and known-broken things. **Items marked
as invariants must not be "tidied" away** — each one records a bug that already happened.

- **DO NOT RUN `supabase db push` against this project until the migration history is reconciled (2026-09-05).** This repo has never been linked — `npx supabase migration list` fails with `LegacyProjectNotLinkedError` — and every migration applied this week went in through **Supabase MCP `apply_migration`**, which records the remote history under the *name* passed to it with a fresh version timestamp, not under the local filename. So `20260802130000_notifications.sql` and its siblings are live, but a linked `db push` would not recognise them by version and would try to reapply them. One file has already been deleted for this reason: the local T10.3 fix duplicated the applied `restrict_notifications_update_to_read_column` under different object names, and pushing it would have installed a **second, redundant trigger** rather than replacing the live one. Reconciling means: link, `db pull`, then repair `supabase_migrations.schema_migrations`. It needs an access token and DB password, and has not been done.
- **Chat-pipeline test fixtures no longer exist (2026-09-05).** `Cosora-Admin/scripts/chat-pipeline-matrix.mjs` and both chat Playwright specs depend on the `chatfx-*` and `rlstest-*` accounts, which were deleted after the test pass (they were logins with a known password in a live database). Re-run `seed-chat-fixtures.sql` **and** `seed-test-admins.sql` before the suite will execute. The scripts are unchanged and still correct; only the rows are gone.
- **`20260905170000_approve_vendor_content_clears_rejection_reason.sql` is written but NOT applied (2026-09-05).** `approve_vendor_content()`/`approve_vendor_content_bulk()` currently `CREATE OR REPLACE`d only in this file — the Supabase MCP connection was down for the entire session that wrote it (every MCP tool call failed, same disconnect pattern as the T10.3 entry above), and neither repo holds a service-role key or a linked CLI project to apply DDL another way. Confirmed still-live behavior in the interim: approving a video/product does not clear a stale `rejection_reason`, reproduced against the live DB with a throwaway row. Do not assume this migration is active just because the file exists — the exact throwaway-row sequence in the 2026-09-05 changelog entry above is how to confirm it once it is.
- **`products.colour` is ONE text value, and every writer truncates to it (invariant, 2026-09-08).** The upload taxonomy exposes colour as a multiselect, as free text, and as a single select (`resolveColour()` in `Upload.tsx`), and onboarding's step-8 chips are multi-select — but the column is singular, so the first pick is what lands on the listing. **Both forms say so on screen** rather than accepting four colours and silently storing one. Do not "fix" this by adding a second `colours text[]` column: two colour columns with only one of them read is worse than the truncation. If plural colours are wanted, migrate the readers first.
- **`npx tsc --noEmit` with no `-p` compiles nothing here and reports 0 falsely (invariant).** Use `npm run typecheck` (= `tsc --noEmit -p tsconfig.app.json`). The 23-error baseline was cleared on 2026-09-08 and the project has typechecked at **0** since; a bare `tsc --noEmit` also reports 0, so the number alone does not tell you which command ran. eslint baseline is **5 errors / 17 warnings** as of 2026-09-09 (shadcn primitives ×2, `payments.ts` async promise executor, `tailwind.config.ts` `require()`, one `any` in `admin-chat-moderation.spec.ts`).
- **New accounts CAN be created for tests, with two caveats (revised 2026-09-09).** The 2026-09-08 note that this was impossible was too strong. `auth.signUp` through the real `/register` form works and provisions `profiles` correctly — `zz-mp4-vendor@cosora.in` was created that way. The caveats: (1) `.test` and `example.com` addresses are rejected as invalid, `@cosora.in` is accepted; (2) **Supabase's built-in SMTP rate-limits hard** — a few signups per hour and the next returns `email rate limit exceeded`, which is why `tests/vendor-signup.spec.ts` fails intermittently with no defect behind it and why real signups will be rejected in production until custom SMTP is configured. Email confirmation is ON and the throwaway domains have no inbox, so confirmation is done out of band with the direct-SQL equivalent of `admin.updateUserById({ email_confirm: true })` (`update auth.users set email_confirmed_at = now()`), via Supabase MCP — there is no service-role key in this environment. Known passwords: `demo-vendor`, `demo-buyer`, and `zz-mp4-vendor@cosora.in`.
- **`vendor_contracts` append-only, and the two things that make it true (invariant, FIXED 2026-09-09).** The table has select + insert policies and no update or delete for anyone, admins included — "an editable contract is not evidence". That was bypassable: `vendor_contracts.vendor_id` referenced `vendor_profiles(id)` **ON DELETE CASCADE** and `vprofiles_write` was one `ALL` policy including `id = auth.uid()`, so a vendor could delete their own profile row from the browser and take every signed contract with it (demonstrated — demo-buyer's contract count went 1 → 0 through an anon client). Both halves are now load-bearing and **neither may be relaxed alone**: the FK is `ON DELETE RESTRICT`, and DELETE on `vendor_profiles` is a separate admin-only policy (`vprofiles_delete`) split out of the old `FOR ALL`. RESTRICT alone still lets a vendor delete their profile; an admin-only policy alone still lets an admin erase contracts by cascade. Nothing in the product deletes a `vendor_profiles` row — a profile that should stop existing is deactivated via `set_account_status()`, the same way an order is not un-created. Re-verify with `node scripts/vendor-contract-integrity-check.mjs` (6/6), which reads the row back on every assertion because an RLS-denied DELETE matches zero rows and returns success.
- **One signature per `(vendor_id, agreement_version)` — enforced by a TRIGGER, not a unique constraint (invariant, FIXED 2026-09-09).** A retried onboarding submit used to insert a second permanent contract that nothing could remove. `trg_vendor_contracts_one_per_version` skips the duplicate insert, and `saveVendorOnboarding()` also checks first so the normal retry path never depends on the trigger firing. **Do not "tidy" this into `unique (vendor_id, agreement_version)`:** vendor `9ddda61f-…` deliberately retains two rows at `2026-09-v1` as the record of the bug, a unique constraint cannot be created over existing duplicates, and Postgres has no NOT VALID for unique constraints (only CHECK and FOREIGN KEY) — the alternatives were deleting the evidence or hardcoding a UUID into a partial index. The trigger **skips rather than raises** because a retried submit has already persisted everything else and the contract demonstrably exists; that is idempotency, not the silent-authorization-denial trap. A re-sign after `SUPPLIER_AGREEMENT_VERSION` changes is a different version and still inserts.
- **Storage is not covered by a row delete, and there is no cascade (invariant, FIXED 2026-09-09).** Re-submitting KYC rewrote the `vendor_documents` row and stranded the old identity scan in `business-docs`, referenced by nothing and indistinguishable afterwards from a real vendor's. `saveVendorOnboarding()` now reads the `file_url`s about to be replaced **before** the row delete and removes them **after** it succeeds — that order is deliberate, so a failed storage delete leaves a harmless orphan instead of a live row pointing at a missing file. Best-effort by design: a registration must not fail over tidying. `node scripts/purge-orphaned-kyc-objects.mjs` clears what already accumulated (12 → 0); it *computes* the orphan set rather than taking a hardcoded list, and deletes as each object's owner under RLS rather than with a service-role key. **The same rule applies to any test that uploads** — see the note on `vendor-onboarding-write-path.spec.ts` below.
- **`/onboarding` has no role gate, and that is intentional (2026-09-09).** `uploadKycDocument()` has exactly one call site (`Onboarding.tsx:224`) and the route carries no guard in `App.tsx` and no role check in the page, because "Buyer → Vendor requires completing full vendor onboarding first" — a buyer walking into `/onboarding` is the intended way to become a vendor, and finishing it sets `active_role = 'seller'`. This is why `11111111-…` (**demo-buyer@cosora.dev**, a live account) had KYC objects at all. **Residual gap — CLOSED 2026-09-11 (Master Prompt 8, Phase 4):** a buyer who *abandoned* onboarding after picking a PAN left identity documents under an account with no `vendor_profiles` row and no vendor-side `/kyc` page to manage them, because the scan uploaded on pick. Onboarding now holds the picked `File` objects in state and uploads them at submit (PAN always; GST/CIN only with their number); a failed submit calls `discardUnreferencedKycUploads()`, which removes only uploads no `vendor_documents` row references. A scheduled cleanup was rejected: it needs a service-role function (direct deletes on `storage.objects` are refused) and deletes identity documents on a timer. Proven by `vendor-onboarding-write-path.spec.ts`: 0 objects under `<id>/kyc` with three files attached, before submit.
- **CIN is collected, Aadhaar is not, and that split is deliberate (2026-09-09).** Both used to be dead state feeding a payload that could only carry null. CIN now has an optional input and its own upload; it is optional permanently until an entity-type field exists, because only MCA-registered companies and LLPs have one and nothing in the form distinguishes a proprietorship. **Aadhaar is not built and the step-1 checklist no longer asks for it** — retaining Aadhaar numbers/images is constrained by the Aadhaar Act 2016 / UIDAI rules outside an authorised KUA/AUA, and PAN already identifies the entity. The payload key, column and `doc_type` are retained so readers do not break. `saveVendorOnboarding()` no longer hardcodes `file_url: null` for gst/cin: all three types upload through one `makeKycUploadHandler` factory into the same private bucket and path shape, so a fourth type cannot drift.
- **`profiles_id_fkey` makes `handle_new_user`'s conflict path unreachable — and `information_schema` will not tell you that (2026-09-09).** The constraint is `FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE`, so a `profiles` row cannot pre-exist its auth user and a deleted auth user takes its profile with it. A query against `information_schema.constraint_column_usage` filtered to `table_schema='public'` returns **nothing** for it, because the referenced table lives in the `auth` schema — that produced a wrong conclusion once. **Use `pg_constraint` for cross-schema foreign keys.** The handler's `on conflict do update` is defence in depth, not a live fix: it can only fill nulls, and only overwrites `active_role` when signup metadata explicitly named a whitelisted role. (`active_role` is `NOT NULL DEFAULT 'buyer'`, so "update it when null" is not a thing that can happen.)
- **`src/components/buyer/BuyerHomeTabs.tsx` is dead code and cost a test a false diagnosis (2026-09-09).** Nothing imports it. `tests/new-arrivals.spec.ts` was written against it and timed out on `[role="tab"]`, which looked like a stale selector; the real strip is inline in `NewArrivals.tsx` and had no tablist semantics and an active state **hardcoded** to `/home/new-arrivals` rather than derived from the route. The inline strip now carries `role="tablist"`/`role="tab"`/`aria-selected` and derives selection from `useLocation()`. The dead component is intentionally left in place for now — deleting it while another session was active in the repo was the riskier move — but it is a duplicate that will drift again.
- **Relaxed TypeScript Config**: `noImplicitAny` and `noUnusedLocals` are disabled; enforce stricter checks before production if needed.
- **Port**: Dev server runs on `localhost:8080` (non-standard, configured in vite.config.ts).
- **Current Phase**: Porting and correcting Vendor and Buyer UIs (from Next.js source to Vite/TSX). The admin panel **is** built — it is a separate repo (`Cosora-Admin`) against the same Supabase project, and it owns some of this project's migrations (`resolve_conversation_review`, `regex_probe`, the `admin_flags` CHECK). Check both `supabase/migrations/` directories before assuming a function is missing.
- **Bundle Size Warning**: JS bundle is ~1.9MB (522KB gzip). Not an error but worth code-splitting before scaling.
- **Video Closeup Terminology**: Product videos shown in the buyer feed are called **"Video Closeups"** — never "Reels". This is a deliberate brand/product naming decision.
- **Video Closeups — media rules (2026-07-31).** The whole feature is constrained by one fact: **the Supabase org is on the Free plan, so 5 GB/month egress is shared across database, auth AND storage, org-wide.** Blowing it 402s the entire app, not just video. Consequences that must not be undone:
  - **Uploads are capped at 50 MB / 60 s, enforced at BOTH the client and `storage.buckets.file_size_limit`.** 50 MB is the Free-plan ceiling — a bucket limit cannot exceed the project's global file size limit, and Free caps that at 50 MB. To reach 90 MB: upgrade to Pro, raise *Global file size limit* in Storage → Settings **first** (dashboard-only), then bump `MAX_VIDEO_BYTES` and the bucket.
  - **The bucket MIME allowlist must keep `image/jpeg` + `image/webp`.** Posters are written to the *same* `product-videos` bucket; a video-only allowlist makes the poster upload throw *after* the video object exists, so every upload half-succeeds with an orphan and no row.
  - **`video/quicktime` is deliberately excluded.** iPhone `.mov` is HEVC — plays on Safari, fails on Chrome/Android — and there is no transcoding step.
  - **Uploads are TUS-resumable** (`tus-js-client`, 6 MB chunks — Supabase rejects any other size — against the direct `<ref>.storage.supabase.co` hostname). Import it as `{ Upload }`; `{ tus }` typechecks and fails at runtime.
  - **The viewer must stay windowed.** `SLIDE_WINDOW` + preload-by-distance keeps at most 3 `<video>` elements in the DOM regardless of catalogue size. Don't reach for `react-window`/`react-virtuoso` — they fight scroll-snap and force the IntersectionObserver to re-observe. Don't add `ffmpeg.wasm`: threading needs COOP/COEP, which breaks third-party payment iframes, and **this project runs live-mode Razorpay Checkout**.
  - **No mock fallback in production.** `devOnlyVideoCloseUps()` returns `[]` outside dev. An empty catalogue is meant to render empty — rails omit themselves, `/video-closeups` shows an empty state. Do not "fix" that by seeding demo rows; if a populated demo state is ever wanted, write it as a tracked migration.
  - `product_videos.provider` (default `'supabase'`) is the exit ramp to Cloudflare/Bunny Stream. Suggested trigger points: >50 live videos, >2 GB/month storage egress, or the first vendor codec complaint.
- **Video Closeups — moderation invariants (2026-08-01, migrations `20260801085830`, `20260801100223`, `20260801100327`, `20260801102505`).** An adversarial audit found vendors could publish straight to the buyer feed. Things that must not be undone:
  - **`product_videos.status` defaults to `'under_review'`, and `trg_product_videos_moderation` is what actually enforces it.** The default used to be `'live'` — the only moderated table like that — so a vendor omitting the field published themselves. Do not "tidy" the default back, and do not assume RLS covers this: `pvideos_write` constrains `vendor_id` and says nothing about `status`, because *which transitions are legal* belongs in a BEFORE trigger. That is where `products` already puts it (`enforce_products_moderation`), and `product_videos` now mirrors it. The client sending `status:'under_review'` is convention, not a boundary.
  - **The trigger's `current_user <> 'authenticated'` early return is load-bearing.** It is how the `SECURITY DEFINER` moderation RPCs (owned by `postgres`) are still able to flip a row to `live`. Remove it and approve/reject stop working.
  - **`rejection_reason` is moderator-only, enforced by the same trigger** — nulled on insert for non-moderators, immutable on update. Without those clauses the column is vendor-writable (RLS lets them PATCH their own row), i.e. a vendor could erase the moderator's stated reason.
  - **Three moderation verbs, and the asymmetry between them is deliberate.** `approve_vendor_content(target_table, target_id)` and `reject_vendor_content(target_table, target_id, reason)` are **per item**; `approve_vendor_content_bulk(target uuid)` is the original vendor-wide function, renamed rather than recreated, and still flips every pending product + video + catalogue that vendor owns. **Approve is gated on `status='under_review'` and raises `P0002` on a draft or already-live row; reject may act from any status** so a live item can be taken down. Approving something already live is not a meaningful action and must not report success while doing nothing.
  - **No dynamic SQL in the moderation RPCs.** `target_table` is matched against a fixed list with a static `UPDATE` per branch; a text table name interpolated into `EXECUTE` inside a `SECURITY DEFINER` function is an injection vector. Unknown table → `22023`, nothing matched → `P0002`. All three verbs carry the same ACL (no `EXECUTE` to `PUBLIC`).
  - **`resumableUpload()` returns the object path; the caller must persist *that*, not the path it proposed.** tus fingerprints on `{name,type,size,lastModified,endpoint}` with **no `objectName`**, so a reload-and-resubmit resumes the previous session — bound server-side to the previous object — while a freshly minted path would be recorded. That combination produced a row whose `video_url` 404s plus a fully-uploaded orphan that `deleteProductVideo()` can never find. Path adoption is guarded on the folder prefix so a shared browser cannot resume into another vendor's folder.
  - **A failed duration probe must block submission.** `probeVideoFile()` returning null means the 60s cap was never checked; the only remaining limit is the 50MB byte cap, which at a low bitrate is many minutes of video. Also reset `probe` when a new file is picked — a stale probe means the previous file's duration is checked and persisted against the new upload.
  - **`VideoCloseUpsPage`'s `openList` snapshot exists to freeze reel order while the viewer is open** (bookmarking re-ranks, which would reshuffle slides mid-scroll). Keep the freeze, but it must re-arm when real rows supersede `devOnlyVideoCloseUps()` — that helper returns its samples synchronously while the query is pending, so a naive snapshot latches onto dev clips and never re-syncs. Production is unaffected (the helper returns `[]`), but in dev the reel otherwise shows fake clips even with real rows in the table, which makes hand-testing the feature actively misleading.
  - **`views_count` is currently dead data and is still the SQL sort key.** Nothing writes it (`increment_product_view` exists for products; there is no video equivalent), and `.limit(30)` is applied by `views_count desc` *before* client-side ranking — so every real upload sits at 0, the top-30 tiebreak is arbitrary, and a video ranked 31st can never surface. Likes and video saves are local component state and never reach `saved_items`/`saved_folder_items`, while *product* saves do. Known and deliberate; building real counters is a product decision, and the fix is a rate-limited `SECURITY DEFINER` RPC, never loosening `pvideos_write`.
- **Chat moderation — invariants (2026-08-01, migration `20260801095820`).** The chat pipeline is now moderated server-side. Things that must not be undone:
  - **`profiles.account_status` is the account-level suspension flag** (enum `account_status_type`). It replaced `vendor_profiles.account_status`, which was dropped — suspension has to be account-level because the same human toggles between buyer and vendor, so a vendor-table flag cannot stop them messaging as a buyer. `account_suspensions` is the audit ledger, **not** the live flag.
  - **`set_account_status()` is the ONLY writer of both.** `account_suspensions` deliberately has no INSERT/UPDATE/DELETE policy for any role, and a BEFORE trigger on `profiles` rejects direct `account_status` changes from `authenticated`. Do not "fix" that by adding a write policy — `profiles_update` allows `id = auth.uid()`, so a suspended user could otherwise self-reinstate.
  - **`conversations.status` is not participant-writable, for the same reason.** `conversations_update` allows either participant, so `enforce_conversation_status()` gates the column (participants blocked, support/super_admin allowed). A lock a participant can unlock is not a lock.
  - **Blocklist vs. flag are different mechanisms and must stay separate.** `check_message_blocklist()` is BEFORE INSERT and *raises* — no row, and nothing is flagged. `check_message_flag_patterns()` is AFTER INSERT and *keeps* the message (support needs to read it) while locking the thread. Both are `SECURITY DEFINER`, and for the blocklist that is load-bearing: `keyword_blocklist` is admin-only under RLS, so as SECURITY INVOKER it would read zero rows and silently never fire.
  - **`flag_patterns.pattern` is CHECK-validated** (`('' ~ pattern) is not null`). Without it one malformed regex raises on every message insert and takes chat down platform-wide.
  - **`messages_insert` requires conversation `status='active'` AND sender `account_status='active'`** on top of the ownership/membership check. This is the real gate; the Phase 2 UI disabling the composer is only cosmetic on top of it.
  - **`reported_reason` and `reason_id` are two different facts** (added `20260801154739`). `conversation_reviews.reported_reason` is free text — what the *reporter* claimed, straight from the Report modal. `reason_id` is the *admin's* verdict, an FK into the curated `chat_block_reasons`. Do not collapse them: the whole point is being able to see where a reporter and a reviewer disagreed. `reported_reason` is deliberately un-CHECKed — the seven `REPORT_REASONS` strings are UI copy, and constraining schema to UI copy makes a rewording into a migration.
  - **`submit_report()` is `(uuid, uuid, text DEFAULT NULL)` and must stay a single overload.** The third parameter was added by DROP-then-CREATE, not `CREATE OR REPLACE`: a defaulted extra parameter creates a *second* function, and the two-argument call site then fails with "function is not unique". If you ever extend it again, drop first.
  - **`conversations` is in the `supabase_realtime` publication** (alongside `messages`), so a lock/unlock reaches both parties live. Its **REPLICA IDENTITY is deliberately DEFAULT, not FULL** — `bump_conversation()` fires an UPDATE on every message sent, and FULL would write every column of every one of those to the WAL on a Free-plan project, for a `payload.old` nothing reads.
  - **A locked conversation CAN now be unlocked — that was not true before 2026-09-05.** Until `resolve_conversation_review()` shipped (Cosora-Admin migration `20260802120000`) there was no unlock path at all: `enforce_conversation_status()` permits support/super_admin to change the column, but `conversations_update`'s USING clause is participants-only, so an admin's UPDATE matched **zero rows and PostgREST returned success**. The panel would have reported a resumed chat that was still locked. The fix is a `SECURITY DEFINER` RPC, deliberately **not** a widened `conversations_update` — widening it lets an admin bypass the trigger's gating entirely, which is a bigger hole than a purpose-built function. Do not "simplify" it back into a policy.
  - **`resolve_conversation_review(p_review_id, p_verdict, p_reason_id, p_resume)` defaults `p_resume` to FALSE.** A verdict closes the review and leaves the thread locked unless the caller asks to reopen it; the admin UI asks, per case. `'kept_locked'` never resumes regardless of what is passed. Both settings are safe because `messages_insert` independently requires the **sender's** account to be active — reopening a thread cannot undo a suspension. The UPDATE is guarded by `and status = 'pending'`, so a double-click or a second admin gets `P0002` instead of overwriting the first decision and its `reviewed_by`.
  - **Flag patterns are POSIX ARE, so the word boundary is `\y`, NOT ``.** In Postgres `` is a **backspace character**. A `` pattern passes `flag_patterns_pattern_valid` (which only proves it COMPILES), saves without complaint, and then silently never matches anything. Two of the three seeded patterns were originally written with `` and were verified dead against the live DB before being corrected. `regex_probe(pattern, sample)` exists so the admin UI can test against the real engine — **never** `new RegExp()`, which is ECMA-262: it throws on one of these patterns and silently reads `\y` as a literal "y" in another. The seed migration `20260802130200` asserts its own patterns fire, and that they do not fire on ordinary trade talk.
  - **`keyword_blocklist` is deliberately EMPTY and must stay that way absent a human naming a term.** A blocklist hit is a hard stop with **zero review trail** — no message row, no lock, no queued review — so support cannot see what was blocked or that anything was. `chat_block_reasons` and `flag_patterns` are seeded (`20260802130200`); the blocklist is not.
  - **`notifications` is written ONLY by `SECURITY DEFINER` functions** (`20260802130000`). No insert policy exists for any role and `notify()` carries no EXECUTE grant for any role — both are load-bearing, since a client that can forge a row can forge *"Your account has been reinstated"*. Copy is read by buyers and vendors, never admins, so it must never name the reporter, the matched pattern, the verdict or the reason; `submit_report()`'s notice is deliberately **identical** to a pattern-triggered lock, because saying a report happened identifies the reporter by elimination in a two-person thread.
  - **`admin_flags.entity_type` is `text` but CHECK-constrained** (`20260802140000` widened it to include `'conversation'`). It is not free text; adding a value without widening the constraint fails 23514 on insert.
- **Suspension enforcement — scope (2026-09-05, migration `20260802150000`).** `account_is_active(uuid)` is ANDed onto the INSERT policies of `rfqs`, `quotes`, `products`, `product_videos`, `advertisements`, `reviews`, `product_reviews` and `service_reviews`. What that does and does not mean:
  - It stops a suspended account **creating** things. It does **not** hide content that is already live, does **not** stop a **running** ad campaign (`advertisements` is activated by an UPDATE after payment — `advertisements_insert` even requires `status <> 'active'` — so gating the INSERT cannot reach one that is already serving), and does **not** end an in-progress session.
  - **`product_videos` was split** from the single `pvideos_write` FOR ALL policy into `pvideos_insert` / `pvideos_update` / `pvideos_delete`, with the gate on INSERT only. Gating the FOR ALL policy would also have stopped a suspended vendor **deleting their own videos**, which is not content creation and should stay possible.
  - `account_is_active()` coalesces to **FALSE** for a missing profiles row. A content-creation gate fails closed.
  - Verified by `scripts/suspension-gate-check.mjs`, which runs each case **twice** — active and suspended — and passes only if the answer CHANGES. That pairing caught a real false pass: the demo vendor's subscription had lapsed, so `enforce_plan_limits` was refusing the ad insert with `P0001` from a BEFORE trigger long before RLS was consulted, and the suspended-only half looked like a working gate.
- **`vendor_profiles` is world-readable and that includes `phone` (known, 2026-09-05).** `vprofiles_select` is `USING (true)`. `VendorProfile`'s contact gating is a **UI** rule — it holds (a signed-out visitor sees a sign-in prompt, and the Website Address row is gated on the same resolved value) — but the anon key can read `vendor_profiles.phone` straight from PostgREST. Confirmed against the live project. Closing it means column-level restriction or a public view, which is a marketplace-discovery decision, not a bug fix. `scripts/contact-gate-check.mjs` records it as INFO so it cannot quietly change unnoticed.
- **Reviews — invariants (2026-08-01).** Four surfaces write reviews into three tables (`reviews`, `product_reviews`, `service_reviews`); `useMyReviews()` fans out to all three for `/profile/reviews`. Things that must not be undone:
  - **A review subject id must be the resolved entity id, never the route param.** `reviews.vendor_id` and `product_reviews.product_id` are real `uuid` FKs, but buyer-side vendor links carry **slugs** (`prezel`, `maison-lyra` — see `followingStore.ts`). `VendorProfile` submitting `id ?? "1"` was silently losing every review written from a mock vendor page with a `22P02` uuid cast error. Submit `vendor.id` / `row.id`, and **hide the Write-a-Review CTA when there is no real row** — an affordance whose insert can only fail is worse than no affordance.
  - **`service_reviews` is the exception: `service_id` is `text` with no FK**, because service vendors, freelancers and photographers are still client-side seed data. Read and write must use the *same* canonical seed id or the review writes to one key and is read from another.
  - **Review photos live in the `product-images` bucket under `${buyerId}/reviews/…`**, not a new bucket. That bucket's insert policy is uploader-scoped (`(storage.foldername(name))[1] = auth.uid()::text`), so a buyer may write under their own uid folder, and it is public so the photos read back on the product page — the same trick `rfqs.ts` uses. **Capped at 4 photos / 2 MB**: Free-plan egress is 5 GB/month shared org-wide and these are re-read on every product page view. Only `product_reviews` has a `photos` column.
  - **`undefined` photos means "leave stored photos alone"; `[]` means "clear them".** Build the payload by conditional spread — a `Record<string, unknown>` defeats Supabase's generated Insert/Update types.
  - **Never substitute a placeholder image for a missing review subject.** `products_select` RLS is `status='live' OR own OR admin`, so an unlisted product returns a null join; the page previously fell back to a random picsum photo, showing a real review beside an unrelated product. Render a neutral tile, say "no longer available", and drop the link.
  - **My Reviews must keep signed-out / loading / error / empty as four distinct states.** The query is `enabled: Boolean(user)`, so collapsing them makes a broken page look exactly like an empty one — which is how the write bug above went unnoticed.
- **App-wide React Query defaults (2026-07-31)**: `App.tsx` now sets `staleTime: 60_000`, `gcTime: 5min`, `refetchOnWindowFocus: false`, `retry: 1`. It was a bare `new QueryClient()`, i.e. `staleTime: 0`, so every query in the app refetched on every mount and every tab focus. Individual queries override where they need to (`useVideoCloseUps` 5 min, `useMyVideos` 30 s).
- **Settings Page (vendor)**: `/settings` is the **vendor** Settings page (`VendorSettings.tsx`) — Business (→`/business-profile`), Notifications (email/push toggles), Language, Security (email/phone + Log Out), Help & Legal. Both seller "Settings" entry points (sidebar secondaryNav + the MyStore App-and-User-Setting menu row) point here. The **buyer** side still has no dedicated Settings page — buyer sidebar "Settings" links to `/profile` (known bug, out of scope until a buyer pass).
- **No Orders Page**: There is no `/orders` route. "Track Orders" maps to `/requirement/my-quotes`; "View Order Details" maps to `/chat`.
- **`accent` / `primary` tokens are the BUYER coral, not vendor blue**: in `src/index.css` both `--accent` and `--primary` are `352 85% 62%` (`#ef4d62`). So `bg-accent`, `bg-primary`, `text-accent`, and a default shadcn `<Button>` all render coral. On a **vendor** page that silently breaks the brand rule (vendor CTAs must be `#256fef`). Vendor pages therefore hardcode `bg-[#256fef]` / `text-[#256fef]` (hover `#1d5ed6`). If a vendor page looks pink, this is why. `/cosora-studio` was fixed this way on 2026-07-26.
- **Role context follows the signed-in account (fixed 2026-09-24, MPF-13).** Until then, `UserRoleContext` started every page load as `"buyer"`, so a vendor was in buyer mode until they used the switcher. Now:
  - `role` is seeded from `profiles.active_role` when the profile loads, once per account per page load. A switch after that stands until a reload. A role set before the profile arrived (OtpVerify at sign-in) is kept. Signing out goes back to buyer.
  - `vendorRegistered` is `vendor_profiles.onboarding_complete` (react-query `["vendor_registered", id]`). localStorage `cosora.vendorRegistered.<id>` is only a hint until the read returns, and is corrected to match it.
  - Onboarding's `setVendorRegistered(true)` updates the cached answer after its own write.
  - Tested by `tests/role-on-load.spec.ts`. Seller-role accounts without a completed registration go to `/onboarding` when switching back (MPF-22).
- **Shared page, two navs**: `/cosora-studio` is listed in **both** `buyerNavigation` and `sellerNavigation` in `DashboardSidebar.tsx`. It is styled vendor-blue, so in buyer mode the coral sidebar sits beside a blue page. Deliberate, not a regression.

- **`memory/` does not exist in this repo (found 2026-09-05).** The previous CLAUDE.md
  instructed every session to read `memory/MEMORY.md` and `memory/cosora_platform.md`; no
  such directory is present. That instruction has been dropped in favour of this
  `documentation/` system.
- **Unit/integration tests are not configured** — Playwright E2E only, with a single spec.

---

## Skills Installed

- **`design-taste-frontend`** — general frontend design taste skill for polished UI.
- **`emil-design-eng`** (`emilkowalski/skill`) — Emil Kowalski's philosophy on UI polish,
  micro-interactions, animation decisions, invisible details. Invoke with
  `/emil-design-eng`.

## Local stack for tests (2026-10-01, Help & Support P7)
- **Why:** `supabase db reset` can't build Cosora's database from `supabase/migrations/`. Production records 230 migrations; the repo has the files for the ones from 2026-07-16 on, and the base schema (2026-07-04/05) was never saved. Specs that write must not run against production (myprofileflags decision 2), so P7 builds a local copy instead.
- **How:** `scripts/local-stack/catalog-export.sql` reads production's catalog (read-only) into statements: extensions, types, sequences, tables, every `public`/`admin` function, defaults, views, constraints, indexes, triggers (including `on_auth_user_created` on `auth.users` and the `ensure_rls` event trigger), RLS, policies on `public`, `admin` and `storage`, the realtime publication, and schema, table, column and function grants. `load-schema.mjs` replays them into `supabase start`'s Postgres 17, retrying in passes until nothing more loads, then loads reference rows with triggers off. Functions that call a URL (`faqs_queue_snapshot`, `site_config_queue_snapshot`, the three blog revalidate hooks) are repointed at the local gateway, or nowhere.
- **Fidelity check:** counts and md5 digests of function bodies, policy expressions and normalised grants, computed the same way in both databases, matched on 2026-10-01.
- **Local differences that matter:** the local Storage refuses direct `delete from storage.objects` unless `storage.allow_delete_query = 'true'` (test cleanup sets it); production code deletes files through the Storage API only, so it isn't affected. Edge functions run in the local edge runtime with no `RESEND_API_KEY` or Razorpay keys, so receipts, staff passwords and checkouts take their not-configured paths.

## Registration documents, plan changes and the 7-day guarantee (2026-10-02)
- **Why:** three live FAQs promised what the product didn't do; Andy chose to change the product (2026-10-01/02).
- **Documents.** `vendor_documents.doc_type` adds `business_registration` and `catalog`; `detail jsonb` holds what goes with a file. `vendor_documents_detail_check` requires a registration's `kind` (udyam, incorporation, shop_establishment, partnership, other) and a file, an Aadhaar row's `masked: true` and a file, and a catalogue file; every `coalesce`d, because a NULL CHECK passes. Writes are still the seller's own inserts under `vendor_documents_insert` (Phase 12 split `vendor_documents_all`), forced unreviewed by `vendor_documents_guard_review_columns()`. The kinds, their number formats and the file rules live in `src/lib/queries/vendorOnboarding.ts` (`BUSINESS_REGISTRATION_KINDS`, `catalogueFileProblem`), shared by onboarding and `/kyc`. A catalogue is one row per file; `replaceVendorDocuments` replaces the set. A certificate of incorporation's number is also written to `vendor_profiles.cin`.
- **Plan changes.** `admin.subscription_quote(vendor, plan, cycle, at)` is the rule (new, renewal, upgrade, downgrade; charge = list − credit). Credit = Σ over paid, uncredited, unrefunded invoices whose period isn't over of `amount × unused share of the period`, floored and capped at the new price. `subscription_activate()` (service role, advisory-locked per vendor) applies it again at activation: new/upgrade upsert the period from now and mark the credited invoices `superseded_at`; renewal moves `current_period_end`; a downgrade sets `scheduled_plan_id`/`_billing_cycle`/`scheduled_from` and moves `current_period_end` to the end of the paid lower plan, so every reader that checks "active and not ended" (the cap triggers, `vendor_cap_plan()`, `get_vendor_plan()`) never sees a gap; `expire_subscriptions()` renames the plan on `scheduled_from`. The payment functions charge `charge_rupees` (stored as the intent's `list_rupees`, with `credit_rupees` and `change_kind`), and the invoice records the credit and the kind. The browser reads the same rule through `subscription_change_preview()`.
- **The guarantee.** `refund_guarantee_requests` (one per seller; RLS: own row, or super_admin/finance_admin/support, as Phase 11 set for Subscriptions). `admin.refund_guarantee_eval()` measures 7 days from the first payment of any amount, refuses after any refund, and counts only invoices with a `razorpay_payment_id`. `refund_guarantee_request()` writes the request and notifies; `admin_refund_guarantee_close()` (super_admin/finance_admin) refuses until every invoice in it has a `razorpay_refund_id`, then cancels the subscription and notifies. The refunds themselves stay in `admin-refund-payment`, which never records a refund Razorpay didn't make.

## RFQ / leads pipeline (2026-10-03, `documentation/rfq-leads-pipeline-design-2026-10-02.md`)

### R1: signed-out visitors read no RFQ
- `rfqs_select` is `TO authenticated`; its predicate is unchanged (open active RFQs to any signed-in user, a direct request to its vendor, everything to the buyer and admins). Anon matches no SELECT policy on `rfqs`, so the open board, embeds through `quotes` and every count read nothing signed out. Migration `20261002195808_rfqs_select_signed_in_only.sql`.
- `quotes_select` was already safe for anon: `vendor_id = auth.uid()` and `owns_rfq()` are false when `auth.uid()` is null.
- The vendor pages don't query without a user (`enabled: Boolean(vendorId)`), so the UI leaked nothing, but it said there were no requirements. `SignInForLeads` replaces that state on `/leads` and seller home once `useAuth().loading` is false.
- Tests: `scripts/rfq-leads/r1_anon_lockdown.sql` (anon, a signed-in stranger, the buyer, the target vendor, an admin), `tests/local/rfq-leads.spec.ts` (R1 block).

### R2: the same leads on every plan
- `leads_per_month = -1` on every plan; `enforce_lead_cap()` returns early for a negative cap (see "Plan caps"). Migration `20261002200900_leads_same_on_every_plan.sql`.
- `fetchOpenRfqs()` scores every vendor through `match_vendor_rfqs(p_vendor_id, 200)`. Since Ranking Fit (2026-11-15) the score is 0.45 × catalogue similarity + 0.20 × category match + 0.15 × category answers + 0.12 × location + 0.08 × scale (`documentation/ranking.md` §6); before it was 0.7 × similarity + 0.3 × category. A failed call leaves the chronological order.
- Nothing in the vendor app shows a lead count or limit. `get_vendor_plan().usage.leads_used` is still returned.
- Tests: `scripts/rfq-leads/r2_same_leads.sql`, `tests/local/rfq-leads.spec.ts` (R2 block).

### R3: admin oversight, remove and flag
- **State.** A removal is `status = 'closed'` plus `removed_at`, `removed_by`, `removed_reason` (`rfqs_removal_shape`: all or none, and only on a closed RFQ). Everything that shows only active RFQs drops it with no change of its own: `rfqs_select`, `trg_quotes_accepting_rfq`, `match_vendor_rfqs`, the vendor pool, the Direct inbox.
- **Writes.** `admin_lead_remove(p_rfq_id, p_reason)` is definer, `search_path ''`, super_admin and product_moderator only; 22023 blank reason, P0002 unknown RFQ, 55000 already removed. It sets `cosora.audit_reason`, so the Admin Log row (`trg_admin_audit` on `rfqs`, owner `buyer_id`) carries the reason.
- **Guard.** `trg_rfqs_removal_guard` (BEFORE INSERT OR UPDATE, invoker) acts only when `current_user = 'authenticated'`: the removal columns can't be set or changed, and a removed RFQ can't be updated. The definer function runs as the owner, so it passes; so do service-role jobs.
- **No deletes.** No DELETE policy on `rfqs`, and DELETE revoked from anon and authenticated, so a browser delete fails with 42501 instead of quietly reaching 0 rows.
- **Flags.** `admin.admin_flags.entity_type` accepts `'rfq'`; `admin_flag_add` refuses an `'rfq'` flag from anyone but super_admin and product_moderator.
- **Reads.** `admin.lead_rows.stage = 'removed'` is checked before `won`. `admin_leads_list` keeps its signature (the reason is in the detail, not the list); `admin_leads_summary.window.removed`; `admin_lead_detail.removal = {at, by, reason}` (`by` from `admin.audit_actor_name`).
- **Apps.** Buyer: `RFQ_COLUMNS` reads `removed_at, removed_reason`; `Rfq.removedReason`; the My Quotes card. Cosora-Admin: `useRemoveLead()`, the Leads detail's Remove panel and `FlagLog entityType="rfq"` (`canAdd` for the two roles), `roles.ts` `leads` write list.
- Tests: `scripts/rfq-leads/r3_oversight.sql` (27 cases), `tests/local/rfq-leads.spec.ts` (R3 blocks).

## Product moderation: remove and flag with managed reasons (2026-10-07, `documentation/product-moderation-design-2026-10-07.md`)

- **Tables (admin schema, no client grant):** `product_moderation_reasons` (label 1–80, unique case-insensitively;
  `vendor_message` 1–500; `applies_to` within {remove, flag}; active; sort; `trg_admin_audit`; eight seeded) and
  `product_moderation_actions` (product `on delete set null`, vendor, name, action, reason, message, note, actor, role, time).
- **`products` columns:** `removed_at` / `removed_reason` (`products_removal_shape`: both or neither, only on `rejected`),
  `flagged_at` / `flag_reason` (`products_flag_shape`: only on `under_review` or `draft`). Table-level SELECT already
  covers them; buyers reach only `live` rows, where they are always null.
- **Guard `trg_products_moderation_guard`** (BEFORE INSERT OR UPDATE, invoker): for `authenticated`, the four columns can't
  be set or changed and a removed row can't be updated; for everyone, a move to `live` or `rejected` clears the flag.
  `enforce_products_moderation` leaves the flag columns out of its moderator comparison, so trigger order doesn't matter.
- **RPCs** (definer, `search_path ''`, authenticated only): `admin_product_remove`, `_flag`, `_reinstate`,
  `_reason_save`, `_reasons(include_inactive)`, `_moderation_history`. Gates `admin.product_moderation_can_act()`
  (super_admin, product_moderator, manager), `admin.product_reasons_can_edit()` (super_admin, manager),
  `admin.product_moderation_can_read()` (those plus support). Errors: 42501 role, 22023 reason or note, P0002 unknown,
  55000 wrong state (already removed, not live, not removed). Each sets `cosora.audit_reason` around its update.
- **Manager** joins `products_update`, `enforce_products_moderation` and the products branch of
  `approve_vendor_content` / `reject_vendor_content` (the latter no longer touches a removed listing).
  `admin_flag_add` refuses a `'product'` note from any other role.
- **Apps:** Cosora-Admin `lib/productModeration.ts`, `ProductModerationDialog` (reason required in the dialog, preview of
  the vendor's text), `Products.tsx` (Removed tab, keyset paging 50 at a time, Flag / Remove / Reinstate, history),
  `ModerationReasons.tsx`. Buyer app: `VendorProductRow.moderation` (`moderationOf()` in `lib/queries/products.ts`) and
  the My Products notice; three kinds in `notificationsStore.ts`; strings in `external-strings.json` ("product_moderation").
- **Tests:** `scripts/product-moderation/pm1_remove_flag.sql` (52 cases), `tests/local/product-moderation.spec.ts` (2).

## Personalised ranking (2026-10-07, `documentation/ranking-foundations-design-2026-10-07.md`)

Three parts: Foundations, then Fit (each vendor's lead feed), then Standing (vendors ranked for buyers).

### Part 1, F1: the forms keep every answer
- `products.attributes` and `rfqs.attributes` are `jsonb` objects (`*_attributes_shape`: an object, at most 8 KB). The product form writes the answers that have no column (`productAttributes()`), and `location`, which has a column but was dropped. The requirement form writes all its category answers (`requirementAttributes()`), alongside the guessed title, quantity and budget. Migration `20261007035941_attributes_capture.sql`.
- `attributes_search_text(jsonb)` (immutable) returns `''` for none, else a leading space and the string, number and list values ordered by key. It's appended to `products.search_text`, `products.fts` and `rfqs.search_text` (changed in place with `SET EXPRESSION`), so a row without attributes keeps exactly its old text and embedding.
- Both embedding triggers (`CREATE OR REPLACE TRIGGER`) also fire on `attributes`.
- Shown: up to four answers on a vendor's lead card, the rest behind "+N more" (`LeadDetails` in `OpenRfqLeads.tsx`); all of them in Cosora-Admin's lead detail (`admin_lead_detail()` returns `attributes`). Labels are humanised from the keys until F3 brings labelled definitions.
- Editing a product loads its attributes and location back into the form, so a save never blanks them.
- Tests: `scripts/ranking/f1_attributes.sql` (11 cases), `tests/local/ranking-f1.spec.ts` (helpers, product create and edit, requirement, lead card and admin detail).

### Part 1, F2: who the vendor is, and where
- `public.india_states` (code, name, `name_hi`, `name_gu`, aliases): the 36 states and union territories, ISO 3166-2:IN codes without `IN-`, readable by everyone. Seeded from `src/data/indiaStates.ts`.
- `state_name_key(text)` lower-cases, reads `&` as "and" and drops everything but letters; `state_code_for(text)` matches that key against names and aliases ("Orissa", "J&K", "Pondicherry") and returns the code or null. `stateCodeFor()` is the same in TypeScript.
- `vendor_profiles.state_code` and `buyer_profiles.state_code` (FK to `india_states`) are set by `sync_state_code()` (BEFORE INSERT / UPDATE OF `state`, `state_code`): a writer's own code wins, otherwise the code follows the name. Backfilled where the name matches.
- `vendor_profiles` gains `served_states text[]` (codes), `primary_type` and `capabilities text[]`, each checked against its list and granted column by column to anon and authenticated (the table's columns are granted one by one since the PII revoke).
- `vendor_type_from_labels(labels, business_type)` maps the onboarding business labels (`businessCategoryGroups.ts`) to a primary type (the first group ticked: manufacturer, trader / wholesaler, retailer, service provider) and capabilities. The backfill fills only empty values; the "Export-grade" capacity band also counts as export-ready.
- `public.vendor_capacity` (vendor, `category_root`, `monthly_capacity` > 0, unit in pieces / metres / kg / litres / orders / projects): RLS owner-or-admin read and owner write, nothing for anon, audited by `admin.audit_row_change`. `saveVendorCapacity()` makes the vendor's rows exactly the list: deletes the ones removed, upserts the rest.
- UI: one `StateSelect` in onboarding, the vendor's contact details and the buyer's business details. The business profile's Business Type row opens `BusinessTypeSheet`; two new rows, States You Serve and Monthly Capacity, open `ServedStatesSheet` and `CapacitySheet` (`src/components/vendor/BusinessReachSheets.tsx`, sharing `EditSheet`). Capacity units default by category (`defaultCapacityUnit()`).
- The buyer location nudge moved to Part 3: nothing reads buyer location until Fit ranks leads.
- Tests: `scripts/ranking/f2_vendor_profile.sql` (18 cases), `tests/local/ranking-f2.spec.ts` (state required and coded; buyer state code; type, served states and capacity end to end).

### Part 1, F3: one vocabulary, editable by admins (live 2026-11-01)
- `public.attribute_definitions` holds every category question of the listing form (773) and the requirement form
  (188), seeded from the code; Cosora-Admin › Form questions edits them (super admin), never deletes. Requirement
  questions carry `match_key` (the listing question they mean) and `match_weight`, which Fit reads.
- `attributes_problem()` + `admin.attributes_guard` refuse unknown keys and wrong shapes from a browser. Migration
  `20261031100000`; tests `scripts/ranking/f3_attribute_definitions.sql` (21), `tests/local/ranking-f3.spec.ts`.

### Part 3: Fit (live 2026-11-15)
- `match_vendor_rfqs` orders each seller's lead feed by Fit and returns `near`; `admin.rfq_fit` computes the
  answers, location and scale parts; `public.category_root_of` maps a category to its seller family; location is read
  from `admin.vendor_location_history` as it was when the lead was posted (trigger on every `vendor_profiles` update).
- App: "Near you" on the lead card; `BuyerStateNudge` on Profile and My Quotes; `?focus=state` on Business details.
- Migration `20261115100000`; tests `scripts/ranking/fit_match.sql` (21), `tests/local/ranking-fit.spec.ts`. Detail:
  `documentation/ranking.md` §6.

### Part 2: Standing (live 2026-11-15)
- `admin.vendor_standing` (one row per seller, not client-readable) is filled by `admin.refresh_vendor_standing()`
  every hour (pg_cron `vendor-standing-refresh`) from `admin.vendor_standing_parts()`: 0.30 interest + 0.25 reviews
  + 0.15 activity + 0.15 trust + 0.15 profile score.
- `public.vendor_standing(uuid)` (rounded, no client grant) is read by `top_vendors` and `new_brand_suggestions` (now
  SECURITY DEFINER), `search_suggestions`, `match_rfq_vendors` and `admin.lead_alert_fanout`, in place of
  `profile_score`; paid plan stays first. `quote_order_for_rfq()` orders a buyer's own quotes (My Quotes ›
  Recommended, `useQuoteOrder`).
- Interest reads `admin.seller_viewer_daily` (seller, signed-in viewer, IST day; not client-readable): written by
  `increment_product_view`, pruned past 90 days by the refresh, cleared by `anonymize_account`. Migration
  `20261115120000` (`product_view_daily` is the counter's two-day dedupe ledger).
- Migration `20261115110000`; tests `scripts/ranking/standing.sql` (22), `tests/local/ranking-standing.spec.ts`; a test
  that sets ranking inputs calls `admin.refresh_vendor_standing()`. Detail: `documentation/ranking.md` §5.

## Subscriptions P0: foundations and safety (2026-10-08)

Plan: build every vendor subscription feature, phase by phase behind switches (Mitra, 2026-10-08). Migration `20261009171435_subscriptions_p0_foundations.sql`.

- **`admin.vendor_effective_plan(p_vendor, p_at)`** (SQL, stable, no client grant) returns the plan, status
  (`active`/`free`), cycle, period, scheduled downgrade, auto_renew, subscription id and the raw period end. A
  scheduled downgrade switches at `scheduled_from`; `expire_subscriptions()` still renames it at 03:29, which is
  now tidying, not the rule. Callers: `vendor_cap_plan()`, `get_vendor_plan()`, `vendor_entitlements()`.
  `enforce_ad_location_scope` and `enforce_lead_cap` still read `vendor_subscriptions` themselves (P5 rewrites the
  first; the second is a no-op since R2).
- **`get_vendor_plan(v)`**: the same JSON shape; guard `coalesce(vid = auth.uid(), false) or is_admin() or
  service_role`; EXECUTE revoked from PUBLIC and anon (every caller in both repos is signed in).
- **`vendor_entitlements(p_vendor)`** (definer; raises 42501 unless the vendor, an admin or the service role):
  `{ plan_id, plan_name, status, paid, billing_cycle, period_start, period_end, scheduled_plan_id, scheduled_from,
  limits, features: { product_cap, ad_location_scope, search_boost_tier, seal_tier, crm, realtime_alerts,
  account_manager, auto_catalog, international } }`. `seal_tier` is vip/gold/verified for a paid plan with the
  badge, else verified for an admin-verified vendor or an unexpired ad seal, else none.
- **Feature switches:** `public.feature_flags(key, description, enabled, allow_profile_ids ≤ 200, updated_at,
  updated_by)`, RLS on with no policy and no client privilege; `trg_admin_audit`. Readers: `feature_on(key)`
  (authenticated), `feature_on_for(key, profile)` (service role), `my_feature_flags()` (authenticated). Admin:
  `admin_feature_flags()` (super_admin, manager), `admin_feature_flag_set(key, enabled, ids, reason)` (super_admin;
  unknown key P0002, blank reason 22023, unknown account 22023). Seeded: `subscription_checkout`, off.
- **`subscription_checkout_gate(p_vendor)`** (service role): `{ok}` or `{ok:false, reason}` with reason not_vendor
  (no profile or no finished registration), deleted, suspended, payments_not_open. `_shared/checkoutGate.ts` calls it
  and refuses on any failure (`unavailable`). `subscription-create-order` asks before pricing; the demo path of
  `-verify-payment` asks before activating. The live verify path needs no gate: its intent was created through it.
- **`_shared/auth.ts` `verifiedUserId(req, url, apikey)`**: `GET /auth/v1/user` with the caller's bearer token; null
  on any failure. Used by `subscription-create-order`, `-verify-payment` (free and demo paths) and
  `discount-quote`. The webhooks authenticate by HMAC and are unchanged.
- **Reads (S-4):** `subscription_payment_orders_select` and `subscription_usage_select` admit the vendor or
  super_admin, finance_admin, support (`alter policy`, the `(select …)` form).
- **VIP:** `subscription_plans.is_invite_only = false` for `vip`. The invite-only checks stay generic.
- **Tax ids:** `india_states.gst_code` (unique, two digits, column grant to anon and authenticated);
  `gstin_is_valid(text)` (immutable; shape, then the GSTN mod-36 check character over 14 characters);
  `src/lib/taxIds.ts` mirrors it, `scripts/tax-id-check.mjs` runs published GSTINs through both.
- **`admin.billing_entity`** (one row): legal_name, trade_name, address lines, city, state_code → india_states,
  postal_code, gstin (checksum), pan (= GSTIN characters 3–12), sac_code (6 digits, optional until the CA confirms
  it), invoice_prefix, email, phone; a trigger refuses a GSTIN whose first two digits aren't the state's GST code;
  `trg_admin_audit`. RPCs `admin_billing_entity()` / `admin_billing_entity_save(p jsonb, p_reason)`: super_admin,
  finance_admin.
- **App:** `src/lib/queries/featureFlags.ts` (`useFeatureFlags`, `useFeatureFlag`); `subscriptions.ts` maps the gate's
  refusals (`CHECKOUT_REFUSALS`); `Subscription.tsx` shows "Plan purchases open soon" and disables the checkout
  buttons while the switch is off for the account, and validates GSTIN/PAN before `writeOwnVendorRow()`.
- **Cosora-Admin:** `/feature-flags` (section `feature-flags`), `/billing-details` (section `billing-entity`),
  `src/lib/subscriptionSettings.ts`.
- **Tests:** `scripts/subscriptions/p0_foundations.sql` (29 cases), `scripts/discount-flow-check.mjs` section I,
  `scripts/tax-id-check.mjs`, `tests/local/subscriptions-p0.spec.ts`. Local specs that buy a plan list their fresh
  seller with `allowFeature("subscription_checkout", id)` and remove it in `afterEach`.

## Subscriptions P1: billing core (2026-10-08)

Migrations `20261009171650_subscriptions_p1_billing_core.sql` (guard: `admin.subscription_quote` md5
`c61474b3…`) and `20261010033959_subscriptions_p1_reconcile_job.sql` (the schedule: a new job, approved by Mitra on
2026-10-08, applied with P1's release after `billing-reconcile` is deployed). Built on branch
`subscriptions/p1-billing-core`; the first applied 2026-10-09, the job on 2026-10-10, after `billing-reconcile` was deployed.

- **`public.subscription_fulfil(p_order_ref, p_payment_ref, p_source)`** (definer; service role only; source verify,
  webhook, free, demo or reconcile). One transaction:
  1. `FOR UPDATE` on the order. Not `created` → `{ok: status = 'paid', already: true, invoice_id}`; unknown →
     `unknown_order`.
  2. A ₹0 order confirms its redemption first (`discount_unconfirmed`), or must have a list price of 0 (`not_free`).
  3. Claim (`paid`, `paid_at`, `payment_ref`); confirm a paid order's code; the first live order sets
     `admin.billing_settings.live_since`.
  4. `subscription_activate()`. Refused on a demo or ₹0 order → raises `activation refused: <reason>` (P0001), so
     nothing is kept. Refused on a paid order → an `activation_failed` incident, and
     `{ok:false, reason:'activation_failed', incident_id}` with the order kept paid (the money's record).
  5. The invoice. Taxable value = list − discount (rupees); GST paise = order amount − taxable × 100. Place of supply
     = the recipient GSTIN's state, else the vendor's `state_code`, else Cosora's. Intra-state: CGST = GST / 2
     (floor), SGST the rest; inter-state: IGST. Document type: demo → `demo` (DMO), test → `test` (TST), live and
     free → `tax_invoice` (billing_entity's prefix) with billing details set, else `receipt` (RCT), plus an
     `invoice_incomplete` incident for a live one. Supplier and recipient frozen as jsonb.
- **Numbering:** `admin.document_series(series, fy, last_no)`; `admin.next_document_number(series, prefix, at)` →
  `PFX/2627/000001` (≤ 16 characters with a 2–4 letter prefix, CGST rule 46). `admin.financial_year(at)` turns at
  midnight IST on 1 April. Test and demo documents and credit notes have their own series.
- **Columns:** orders `payment_mode` (not null), `payment_ref`, `reconciled_at`; invoices `payment_mode`,
  `document_type` (not null), `supplier`, `recipient`, `place_of_supply` → india_states, `supply_type`,
  `sac_code`, `cgst_paise`, `sgst_paise`, `igst_paise`, `total_paise`. Backfill: nothing before P1 was live
  (production on 2026-10-08: 9 invoices, all demo; 0 orders), so gateway rows would be `test` and the rest `demo`.
- **Transitional shim (expand phase; remove in P13):** BEFORE INSERT `trg_subscription_payment_orders_mode` and
  `trg_subscription_invoices_mode` fill a missing mode (free_ / demo_ prefix, else test) so the functions deployed
  before P1 keep working until P1's replace them. Once `live_since` is set a missing mode raises 23502.
- **Immutability (S-3):** `trg_subscription_invoices_immutable` (BEFORE UPDATE OR DELETE) refuses `authenticated`
  and `anon`. The admin UPDATE/DELETE policies still exist (the MCP refuses DROP POLICY) but can't change a row.
  Service-role writers (admin-refund-payment, the webhook, invoice-render's `pdf_url`) and definer functions pass.
- **Credit notes:** `public.subscription_credit_notes` (RLS: the vendor's own; super, finance and support admins),
  written only by `trg_subscription_invoices_credit_note` when `refund_status` becomes `processed`: taxable value
  and tax in the invoice's proportion, CGST/SGST or IGST like the invoice, series `credit_<document_type>`
  (CN, RCN, TCN, DCN).
- **Billing incidents:** `admin.billing_incidents` (kind `activation_failed` | `invoice_incomplete` | `dispute` |
  `reconcile_mismatch`; vendor, order and payment refs, detail, resolution), audited. `admin.billing_incident_open()`
  notifies active super and finance admins (`notify`, kind `billing_incident`). `admin_billing_incidents(p_open_only)`
  (super, finance, support; newest 200); `admin_billing_incident_resolve(id, resolution)` (super, finance; a blank
  note is 22023; the note is the Admin Log reason).
- **Webhook events:** `admin.payment_events` (event_id pk, event, source, order/payment/refund refs, payload hash,
  outcome, detail, processed_at); `payment_event_record()` → `{duplicate, outcome}`, `payment_event_finish()`.
  `subscription-webhook` keys an event by `x-razorpay-event-id` (else `sha256:<payload hash>`), returns early for a
  duplicate with an outcome, and answers 500 when fulfilment couldn't reach the database (the event stays unfinished
  and the retry processes it). Handled: payment.captured / order.paid → fulfil; refund.processed / refund.failed →
  `subscription_refund_event()` (a full refund also sets `status = 'refunded'`); payment.dispute.* →
  `billing_dispute_event()`: one incident per disputed payment, each later event (under review, action required, won,
  lost, closed) appended to `detail.events` with `detail.event` the latest; payment.failed recorded; the rest ignored.
- **S-7:** `admin.subscription_quote`'s credit counts only `payment_mode = 'live'` invoices once `live_since` is set.
- **Reconciliation:** `billing_reconcile_candidates(limit)` (unpaid live/test orders 15 minutes to 3 days old, not
  checked in the last 15 minutes) and `billing_reconcile_mark()`, service role. Since `20261223180000` the list takes
  turns: each vendor's first waiting order before anyone's second, never-asked first, then asked longest ago (it was
  the 50 oldest, so one vendor's unpaid orders could hold back another's). `billing-reconcile` (service-role
  token only) asks `GET /v1/orders/{id}/payments`: captured → recorded as `reconcile:<order>:<payment>` and fulfilled
  as `reconcile`; authorised only → recorded `authorized_not_captured`; Razorpay refusing the order itself (400,
  404) marks it, any other Razorpay error leaves it unmarked for the next run.
  The `*/15` job posts only when a candidate exists and raises without the Vault key.
- **PDF:** `invoice-render` (verify_jwt; the caller confirmed by Auth must be the invoice's vendor, or a super, finance
  or support admin; anyone else gets 404). `invoice-render/document.ts` builds the text (rule-46 fields, amount in
  words, a WinAnsi sanitiser: the standard fonts have no ₹, so "Rs."); `npm:pdf-lib@1.17.1` draws it; it is stored in
  the private `invoices` bucket at `<vendor>/<number>.v<RENDER_VERSION>.pdf` and the path kept in `pdf_url`. Answers
  `{path, fileName}`; the browser signs the path for 5 minutes (`invoices_read` storage policy: its own folder, or
  super, finance and support), so the link carries the browser's own Supabase host.
- **Edge functions:** `_shared/fulfil.ts` (`fulfilOrder`, `paymentModeForKey`, event, refund and dispute helpers; a
  raised "activation refused" maps to `activation_failed`, any other failure to `unavailable`).
  `subscription-verify-payment`: live → HMAC, then fulfil; free → owner and ₹0 checks, then fulfil (a refusal releases
  the code and fails the order); demo → gate, quote, reserve, a `demo_` order with `payment_mode = 'demo'`, fulfil (a
  refusal releases and fails). `subscription-create-order` records `payment_mode` from the key id
  (`rzp_test_` → test). Cosora-Admin's admin-refund-payment refunds `total_paise` when present.
- **App:** `subscriptions.ts` reads the P1 columns (stepping back on 42703) and `invoicePdfLink()`;
  `PurchaseResult.paid` when Razorpay took the money but the browser couldn't finish; `InvoiceDetail.tsx` renders
  the frozen document in vendor blue through `src/components/vendor/InvoiceSheet.tsx`, English only (Mitra,
  2026-10-08: `data-no-translate`, skipped by `scripts/i18n-coverage-check.mjs`). Cosora-Admin: `BillingIncidentsPanel`, invoice document badges, exact totals
  and a PDF button on Subscriptions.
- **Local stack:** `supabase start` serves only the functions present when it started; `invoice-render` and
  `billing-reconcile` were tested on a second edge-runtime container with the same environment
  (`LOCAL_INVOICE_RENDER_URL` routes the specs' calls there).
- **Tests:** `scripts/subscriptions/p1_billing_core.sql` (26 cases), `scripts/discount-flow-check.mjs` (B, C and H
  rewritten for the fulfilment call; J new), `tests/local/subscriptions-p1.spec.ts`.

## Subscriptions P2: notification delivery (2026-10-08)

Migrations `20261008130000_subscriptions_p2_notification_delivery.sql` and `20261010040629_subscriptions_p2_dispatch_job.sql`
(the schedule: applied 2026-10-10 as `20261010040629`, with Mitra's say-so, after `notification-dispatch` was deployed). Built on branch
`subscriptions/p2-notifications`; the first run by hand in the SQL editor on 2026-10-09 (the tool declined it), followed by
`20261009173853_subscriptions_p2_function_line_endings.sql`; the job not applied.

- **Switch:** `notification_delivery` (seeded off). `notify_deliver` queues nothing for an account it doesn't allow.
- **`admin.notification_templates`** (RLS on, no client privilege, audited): key, channel (email, whatsapp, sms), locale
  (en, hi, gu), version, subject, body with `{{payload_key}}`, cta_label and cta_path (email button), wa_template,
  wa_language, wa_params (payload keys in the template's {{1}}… order), sms_dlt_template_id, transactional,
  email_switch (the `vendor_profiles.notifications` key that turns a non-transactional email off), active. The highest
  active version in the account's language, else English, is used; a queued message keeps its template row. Seeded:
  `invoice_issued` (email) and `delivery_test` (email; WhatsApp = Meta's `hello_world`; SMS).
- **`admin.notification_outbox`**: profile, template, channel, to_address, payload, dedupe_key (unique with channel),
  status (queued, sending, sent, failed, skipped), attempts, next_attempt_at, locked_until, provider_id, last_error,
  sent_at. Indexes: due rows (partial), per profile, recent. No client access.
- **`public.notify_deliver(p_profile, p_template, p_payload, p_dedupe_key, p_channels)`** (definer; EXECUTE for the
  service role only, so definer callers such as triggers may use it): per channel → `queued`, `no_template`,
  `no_consent` (WhatsApp, SMS), `switched_off`, `no_address` or `duplicate`; answers `{queued, channels}` or
  `{queued: 0, reason: 'delivery_off'}`.
- **Addresses:** `admin.contact_address(profile, channel)` (see claude.md), `admin.phone_e164_digits()`,
  `admin.mask_address()` (`a*****@gmail.com`, `+91 *******210`).
- **Dispatching:** `notification_claim(limit)` (service role): due `queued` rows and `sending` rows whose 5-minute lock
  expired, `FOR UPDATE SKIP LOCKED`, set to `sending` with attempts + 1, returned with their template fields.
  `notification_mark(id, outcome, provider_id, error)` on a `sending` row only: sent; not_configured → skipped;
  failed; retry → queued at +1, 5, 30 or 120 minutes, or failed after 5 attempts. At least once.
  `notification_dispatch_heartbeat(configured, claimed, sent, failed)` records the run in
  `admin.notification_dispatcher_state` and prunes finished rows older than 90 days, 1,000 at a time.
- **`notification-dispatch`** (verify_jwt; service-role token only): claims 50 at a time for up to 40 seconds, sends 5
  at once, through `_shared/resend.ts` (now returns Resend's message id and whether a refusal is permanent; 4xx other
  than 429), `_shared/whatsapp.ts` (template messages; Meta's rate-limit and outage codes retry, other 4xx are
  permanent; an empty parameter is sent as "-"), `_shared/sms.ts` (no provider: not_configured; an Indian number needs
  the template's DLT id). Rendering is `_shared/notificationRender.ts`: values HTML-escaped in email bodies,
  URL-encoded in link paths; the button links to `SITE_URL` (default `https://cosora.in`) + the template's path. The
  job posts only when a message is due and raises without the Vault key.
- **Invoice email:** `trg_subscription_invoices_notify` (AFTER INSERT; not demo documents, only `paid`) queues
  `invoice_issued` (name, number, document label, a test-mode note, total in ₹, plan, period) with dedupe key
  `invoice_issued:<id>`, email only. A failure to queue is a warning, never the invoice's failure.
- **Consent:** `public.contact_consent(profile_id, channel, opted_in, changed_at, source)` (read own; no direct writes);
  `set_contact_consent(channel, opted_in, source)` (signed in; whatsapp or sms; source vendor_settings or onboarding)
  appends a real change to `admin.contact_consent_log`. `my_contact_channels()` answers delivery_on, the masked email,
  WhatsApp and SMS addresses, and the opt-ins.
- **Cosora-Admin:** `admin_notification_health()` (super_admin, vendor_ops: per-channel due, waiting, sending, sent,
  failed and skipped in 24 hours, oldest due; the last run; 20 recent failures and skips, masked);
  `admin_notification_test(channel)` (super_admin; to their own address; skips the switch and opt-in; 5 an hour).
  `NotificationDeliveryPanel` on System Health; `roles.ts` `system-health` write = super_admin (the test send).
- **App:** `src/lib/queries/contactChannels.ts`; Vendor Settings shows the WhatsApp alerts switch and the email
  address invoices go to when `delivery_on`. `NOTIFICATION_DELIVERY_LIVE` stays false: the email and push switches
  still have no sender (each phase that adds one says so).
- **Not in P2:** `notify_entity` (a link target for the bell) comes with the first phase that needs it (P6); the
  existing `account-deletion` sender keeps its own copy of the WhatsApp call.
- **Tests:** `scripts/subscriptions/p2_notification_delivery.sql` (21 cases), `scripts/subscriptions/notification-dispatch-check.mjs`
  (16), `tests/local/subscriptions-p2.spec.ts`.

## Subscriptions P3: autopay (2026-10-08)

Migration `20261009174014_subscriptions_p3_autopay.sql` (guard: `subscription_activate` md5 `0e8ce873…`, the same in
production on 2026-10-08). Built on branch `subscriptions/p3-autopay`; applied 2026-10-09.

- **Razorpay, as documented (checked 2026-10-08):** `POST /v1/subscriptions` with a future `start_at` and an `addons`
  upfront amount charges that amount in the authorisation payment (captured, not refunded) and the plan amount from
  `start_at`; with no addon the authorisation is a small refunded amount. Checkout returns `razorpay_payment_id`,
  `razorpay_subscription_id` and `razorpay_signature` = HMAC-SHA256(`payment_id|subscription_id`, key secret).
  `cancel_at_cycle_end` isn't allowed before the first charge, so cancellation is always immediate. UPI and e-mandate
  subscriptions can't be updated. `subscription.authenticated` carries the subscription only; `subscription.charged`
  the subscription and the payment.
- **Tables:** `admin.subscription_gateway_plans` (plan, cycle, mode, list_rupees, amount_paise, razorpay_plan_id; unique
  per plan, cycle, mode and amount); `public.subscription_mandates` (vendor, razorpay_subscription_id, plan, cycle,
  mode, list_rupees, amount_paise, first_order_ref, status created → authenticated → active / pending / halted /
  cancelled / completed / expired, method, start_at, charge_at; RLS: own, or super, finance and support; no client
  writes); `subscription_payment_orders.autopay`.
- **`auto_renew`:** reset to false, default false; `subscription_activate` no longer sets it and ends with
  `admin.autopay_sync(vendor)` (true while a mandate is authenticated, active or pending), because a first purchase
  authenticates its mandate before the plan row exists.
- **Service-role RPCs:** `autopay_gateway_plan` / `_save` (first saved wins a race); `autopay_mandate_create`;
  `autopay_vendor_open(vendor)`; `autopay_mandate_event(sub, status, method, charge_at)` (statuses only move forward;
  cancelled, completed and expired are final; a late "authenticated" changes nothing; answers `replace`, the vendor's
  other open mandates, when this one has just been set up; pending and halted ring the bell and queue
  `autopay_payment_failed` / `autopay_stopped`, one email per mandate per day); `autopay_charge(sub, payment, amount)`
  → `already` (an order carries the payment), `first` (the unfulfilled upfront order) or `renewal` (inserts
  `subchg_<payment id>` with the mandate's list price; another amount opens `autopay_amount_mismatch`);
  `autopay_incident(kind, sub, detail)`. `my_autopay()` (signed in): available, on, status, method, plan, amount,
  next charge.
- **`subscription-autopay`** (verify_jwt; Auth-confirmed caller; `not_configured` without Razorpay keys):
  - `start`: the `subscription_autopay` switch, the checkout gate, then either the plan-change quote (charge, code,
    GST → the upfront amount; `start_at` = the quote's `period_end`) or, with `existing`, the running plan
    (`start_at` = its period end, no upfront amount, no order). The Razorpay plan is looked up or created; the
    subscription gets `total_count` 120 (monthly) or 10 (yearly), `expire_by` 30 minutes; a start less than an hour
    away is refused (`too_close_to_renewal`). The order's id is the Razorpay subscription id; a ₹0 first period is a
    `free` order with no addon. A failure after the subscription exists releases the code and cancels it.
  - `verify`: signature, ownership, `autopay_mandate_event('authenticated')`, `subscription_fulfil` of the first order
    (payment null for a ₹0 one), then `retireMandates()` on the replaced ones.
  - `cancel`: cancels the open mandate at Razorpay, then marks it.
- **`_shared/razorpay.ts`** (plans, subscriptions, cancel, fetch, invoices, order payments; `RAZORPAY_API_URL` for a
  mock) and **`_shared/autopay.ts`** (`mandateEvent`, `chargeTarget`, `openMandate`, `autopayIncident`,
  `retireMandates`: Razorpay's "already cancelled" counts as done; any other failure is an incident).
- **`subscription-webhook`:** `subscription.authenticated` / `activated` / `charged` / `pending` / `halted` /
  `cancelled` / `completed` / `expired` → `autopay_mandate_event`. `charged` → `autopay_charge` → `subscription_fulfil`
  (outcome `renewed` or `fulfilled`). Authenticated or activated with the first order unfulfilled → the upfront
  payment is asked of Razorpay (`GET /v1/invoices?subscription_id=`), never taken from the event (at activation the
  event's payment is the first renewal's); none yet → `awaiting_payment`. `subscription.updated`, `paused`, `resumed`
  → ignored. The database unreachable → 500, as for payments.
- **`billing-reconcile`:** `sub_…` orders ask `GET /v1/subscriptions/{id}`; authenticated or active → the mandate,
  then the first order with the upfront payment; `subchg_<payment>` orders are fulfilled with that payment.
- **`subscription-create-order`:** `autopay_active` when `autopay_vendor_open` answers a mandate.
- **App:** `openRazorpaySubscriptionCheckout` (payments.ts); `useAutopay`, `startAutopay`, `cancelAutopay` and
  `purchaseSubscription({ autopay })`, which falls back to a one-off payment on `not_configured` or
  `autopay_not_open` (subscriptions.ts); `PlanCheckoutDialog` (the option, ticked; fixed on when autopay is already
  on); `AutopayCard` on /subscription. The current-plan card is now `relative` so its gradient layer stays inside it.
- **Cosora-Admin:** Subscriptions' "Auto-renew" column is "Autopay"; Feature switches names the delivery and autopay
  switches, and each panel has `data-testid="flag-<key>"`.
- **Tests:** `scripts/subscriptions/p3_autopay.sql` (18 cases), `scripts/subscriptions/autopay-flow-check.mjs` (49),
  `tests/local/subscriptions-p3.spec.ts` (needs `LOCAL_SIDE_FUNCTIONS_URL`; Razorpay Checkout is a stand-in that signs
  with the mock key secret).

## Subscriptions P4: reminders, grace days, paused listings (2026-10-08)

Built on `subscriptions/p4-lifecycle`; applied 2026-10-09. Migrations `20261009174748_subscriptions_p4_paused_status.sql`
(the enum value, alone) and `20261009175141_subscriptions_p4_lifecycle.sql`. No edge function changes and no new
scheduled job.

### The plan in force
- `admin.grace_interval(vendor)`: `admin.billing_settings.grace_days` (7; 0 to 28) where the
  `subscription_lifecycle` switch allows the vendor, else zero.
- `admin.vendor_effective_plan(vendor, at)` keeps its columns. A row is live while `status = 'active'` and
  `current_period_end + grace > at`; its status is `grace` once the period has ended. `period_end` stays the end of
  what was paid for; callers add the grace interval to `raw_period_end` for the day the grace days end.
- `get_vendor_plan()` and `vendor_entitlements()` treat `grace` as paid and return `grace_until`;
  `get_vendor_plan()` also returns `grace_days` and `usage.products_paused`.
- `admin.subscription_quote()`: in the grace days the same plan and cycle is `renewal` with
  `period_start = current_period_end` (`in_grace: true`); anything else is `new` from now. The invoice's period
  follows, so no day is given away or billed twice.
- `subscription_activate()` writes `vendor_profiles.plan_expires_at = period end + grace`.
- `enforce_ad_location_scope()` reads `vendor_cap_plan()` instead of the subscription row.

### The daily job: `public.expire_subscriptions()`
Run by `subscription-expiry-sweep` (`29 3 * * *` UTC, 08:59 IST), in this order:
1. Paid downgrades whose day has come (unchanged).
2. Reminders for active paid plans ending within 8 days, for vendors the switch allows. Days left are counted on
   the IST calendar. Without autopay the reminder is the nearest of 7, 4, 2, 1, 0 not yet sent for this period
   (so a missed day is made up, with the real number of days): bell kind `plan_expiring`, and the `plan_expiring`
   email (switch `emailPlanExpiry`) and WhatsApp templates through `notify_deliver`. With autopay: one bell notice
   (kind `autopay`) at two days or fewer.
3. The grace notice (bell, and the `plan_grace` email) once the period is over, when autopay is off.
4. The lapse: `status = 'expired'` where the period and its grace days are over; the seal date is cleared; bell
   kind `plan_lapsed` and the transactional `plan_lapsed` email.
5. `vendor_profiles.plan_id` and `plan_expires_at` are brought in line for every active paid plan.
- `admin.subscription_reminder_log (vendor_id, period_end, kind)` is the once-only guard; a renewal moves the period
  end, so the next period starts clean.

### Paused listings
- `products.paused_at`, `products.paused_from` (`live` or `under_review`), check `products_paused_check`
  (paused exactly when both are set).
- `public.products_pause_guard()` (`trg_products_pause_guard`, before insert or update): a browser can't change the
  two columns; a browser's save of a paused row sets `paused_from = 'under_review'`; whoever changes the status, the
  columns are set or cleared to match.
- `admin.apply_product_cap(vendor, pause)`: under the cap trigger's advisory lock. Over the plan's limit and
  `pause`: rank by `keep_product_ids` order, then published before in-review, then `views_count`; pause the rest,
  clear the picks, tell the vendor (bell `listings_paused`, transactional email). Under it: resume paused listings
  into `paused_from`, picks first (bell `listings_resumed`).
- `admin.subscription_cap_sync()` (`trg_vendor_subscriptions_cap`, after insert or update of `plan_id`, `status`,
  `current_period_end`): `pause` is true only when an active row stops being active, or an active row moves to a
  plan that allows fewer listings.
- Vendor functions: `vendor_keep_products(ids)` (picks, most wanted first; needs a subscription row),
  `vendor_set_live_products(ids)` (the named go live or back to review, the rest are paused; within the limit),
  `my_product_cap()` (limit, active, paused, picks, and `next`: a paid downgrade, or the plan's end without autopay
  in its last 7 days and grace days, when the vendor has more listings than it allows).

### Switch tests
- `admin.feature_on_for(key, profile)`: no role test; reachable only from definer functions. `notify_deliver()`
  uses it (patched in place by the migration, guarded by its md5).

### Client
- `src/lib/queries/products.ts`: `useProductCap`, `keepProducts`, `setLiveProducts`; `VendorProductRow.status` gains
  `paused`.
- `src/components/vendor/LiveListingsDialog.tsx`: one picker, `keep` and `swap` modes.
- `src/pages/Products.tsx`: the paused / coming-limit notice, the Paused filter, `?status=paused`.
- `src/pages/Subscription.tsx`: the ending and grace notices (`data-testid="plan-ending"`), Renew.
- `src/components/vendor/PlanCheckoutDialog.tsx`: `listingsUsed`; the grace renewal's wording.
- `src/pages/Upload.tsx`: saving a paused listing leaves its status alone.
- `src/lib/notificationsStore.ts`: kinds `plan_expiring`, `plan_lapsed`, `listings_paused`, `listings_resumed`,
  `autopay`.

### Checks
- `scripts/subscriptions/p4_lifecycle.sql` (29 cases, rolls back). The enum value must be committed first.
- `tests/local/subscriptions-p4.spec.ts` (the job is run by hand with `select public.expire_subscriptions()`).

### Release order (when Mitra says)
1. Apply `20261009174748`, then `20261009175141`, as two migrations. P0 to P3 must be applied first (the guard).
2. No functions to deploy. The existing job picks the new function up.
3. Merge with the switch off. List test accounts on `subscription_lifecycle`, check, then turn it on for everyone.

## Subscriptions P5: ad reach by state (2026-10-09)

Built on `subscriptions/p5-ad-reach`; applied 2026-10-09. Migration `20261009175317_subscriptions_p5_ad_reach.sql`.

### Data
- `advertisements.target_states text[]` (india_states codes) and `target_countries text[]` (ISO alpha-2), both
  `not null default '{}'`, each checked for shape (two capital letters) and size.
- `target_cities` (jsonb) is kept for ads made before and for accounts the switch is off for.

### Who sees an ad
- `public.ad_viewer_location()`: the signed-in buyer's city, state code and country code (definer; not callable
  from a browser). The country is read with `to_jsonb`, so it works before and after P7 adds the column.
- `public.ad_targeting_matches(ad, categories, city, state, country)`, after the category test:
  1. country known and not `IN` → the country must be in `target_countries`;
  2. `target_states` not empty → the state is unknown or in the list;
  3. older ad with `target_cities` → the city is known and listed (unchanged);
  4. otherwise everyone.
- `is_ad_eligible` has the same five-argument form. The three-argument forms of both remain and pass nulls.
- `active_ads()` reads the viewer's location once and passes it on; its signature is unchanged.

### What a plan lets an ad reach
- `admin.ad_reach(vendor, states, countries, cities, strict)` → jsonb `{ ok, blocked, reason, message, scope,
  state_targeting, states, countries, cities, requested, allowed, allowance }`.
  - The plan is `admin.vendor_effective_plan()` (so the grace days count); the reach is
    `limits.ad_location_scope`: `none`, `state_1`, `state_4`, `pan_india`, `global`.
  - `none` → blocked (`no_ads_on_plan`).
  - Switch off for the vendor → no states or countries; cities kept to the plan's count.
  - Switch on → codes tidied (upper case, once each, in order); unknown states refused (strict) or dropped;
    countries only on `global`; on a one- or four-state plan, none named becomes the vendor's own state (or
    `choose_state` when the profile has none), and too many is `too_many_states` (strict) or the first N.
- `public.ad_reach_resolve(...)`: the same for the service role. `public.ad_reach_check(vendor, ...)`: strict, for
  the vendor's own ad or an admin, used by the trigger.
- `public.enforce_ad_location_scope()` (trigger on `advertisements`): checks a browser's insert, and an update
  only when the targeting changed; writes back the tidied states and countries and clears `target_cities`. With
  the switch off it applies the city-count rule as it was.

### Edge functions
- `_shared/adReach.ts` `adReach(url, key, vendor, spec, strict)` → `{ ok, blocked, reason, message, spec, requested,
  allowed }`. A failure to ask publishes nothing.
- `razorpay-create-order`: asks strictly before the Razorpay order; answers `{ error: "ad_reach", reason, message }`;
  stores the spec as the plan allows it.
- `razorpay-verify-payment` and `razorpay-webhook`: clamp a paid order; `!ok` → `refund_review`. The demo publish
  asks strictly (nothing was paid).
- `_shared/adPricing.ts`: `AdSpec.targetStates`, `targetCountries`; `buildAdRows` writes them (account-level rows
  carry none).

### Client
- `src/pages/Advertisements.tsx`: with `useFeatureFlag("ad_state_targeting")`, the "States" picker
  (`data-testid="ad-states"`, chips `ad-state-<code>`) replaces the city chips and, on `global`, adds
  "Outside India" (`ad-countries`). The selection is seeded once with the vendor's own state on a state plan.
- `src/lib/queries/payments.ts`: `AdSpec` fields, `adReachRefusal(reason)`. `src/lib/queries/ads.ts`:
  `useVendorHomeState`.

### Checks
- `scripts/subscriptions/p5_ad_reach.sql` (19 cases, rolls back); `scripts/discount-flow-check.mjs` (109);
  `tests/local/subscriptions-p5.spec.ts` (needs `LOCAL_AD_FUNCTIONS_URL`).

### Release order (when Mitra says)
1. Apply `20261009175317` (P0 to P4 first: the guard).
2. Deploy `razorpay-create-order`, `razorpay-verify-payment`, `razorpay-webhook` (they call `ad_reach_resolve`,
   so the migration comes first).
3. Merge with the switch off; list test accounts on `ad_state_targeting`; then turn it on for everyone.

## Ads by place (built 2026-12-18, not released)

Order and matching: `ranking.md` §4.6. Design, numbers and release steps: `ad-rotation-personalised-plan-2026-12-18.md`.

- **Write path.** `ad_impressions(ads, place, session)` inserts one row per page batch into `admin.ad_view_queue` (an
  insert: nobody waits on a campaign's row). Every minute `admin.ad_impressions_fold()` empties it into `advertisements.impressions`,
  `admin.ad_place_views` (per place and India day), `admin.ad_view_buckets` (per group of viewers, two days) and
  `admin.ad_view_minutes` (Live Activity). The two-argument `ad_impressions()` is for tabs opened before the release.
- **Turns.** `admin.ad_turns_refresh()` (job `ad-turns-refresh`, every minute) writes `admin.ad_turns`: a row per place, group
  and campaign with its step, boost and targeting; group `*` is every campaign of the place. `admin.ad_vectors` keeps the
  promoted listings' vectors inline for the search page.
- **Read path.** `ads_for_place()` finds the groups (the page's, else the buyer's), reads them by primary key, ranks, and checks
  only the chosen few against the live tables, so a campaign stopped since the last minute isn't shown. It is plpgsql with a
  forced generic plan: nested SQL functions were planned again on every call, more than the query itself cost.
- **Cap.** `admin.ad_next_start()` lays the running and scheduled campaigns of the groups on one timeline and returns the first
  moment with room for the whole run. `approve_ad_campaign()` calls it under one advisory lock.

## Ad auction: pay per click (longer run, not built; noted 2026-12-18)

Option D of `ad-serving-research-2026-12-18.md`. Mitra asked for it to be recorded for later; `todo.md` says when to look
again. It changes a project rule ("never price or bid: Cosora ads are flat-rate"), so it needs Mitra's yes first.

**How it would choose.** Per page view: the same gate as today (`is_ad_eligible()`, then relevance), then
`score = max bid × expected click rate × listing quality`. The winner pays the least that keeps its place
(`next score ÷ (own click rate × own quality)`, rounded up to a paisa), never more than its bid, and only for a click.

**What the rotation work leaves ready** (`ad-rotation-personalised-plan-2026-12-18.md`):
- `ads_for_place()`: one function for every place. The auction replaces its ordering step, nothing in the pages.
- `admin.ad_place_views`: views per campaign, place and day, the bottom half of a click rate per place.
- `admin.ad_places`, the relevance gate, "Not interested" and the personalised ads switch carry over unchanged.

**What it still needs:**
- **Click rate:** clicks by place and day (`ad_click_daily` has no place), smoothed towards the place's average, so a new
  campaign starts at the average and not at zero. Some views must go to new campaigns, or they never prove themselves.
- **Money:** a prepaid balance per seller with an append-only ledger in paise, topped up through Razorpay. A click is
  charged in one transaction under the seller's lock; a balance never goes below zero. `budget_exhausted` already exists
  as a status and nothing sets it today.
- **Pacing:** the daily budget spread over the day by entering only a share of the auctions, not by lowering the bid.
- **Click quality:** never charge for a repeat click by the same buyer that day, a seller's own click, staff, or a burst
  from one address. Refund what is found later. Signed-out clicks need their own rule: a session id can be invented.
- **Tax documents:** GST on an advance against GST on use, and a monthly statement. Ask the accountant before designing it.
- **Seller pages:** bids, budgets, a suggested range from real recent prices, cost per click. `claude.md`'s rule that ad
  money is "revenue booked, never CPC or ROAS" changes for these campaigns only.
- **Moving over:** running flat-rate campaigns finish as bought. The two kinds must not compete for one place: keep some
  places for each, or stop selling flat-rate in a place before the auction starts there.
- **Never:** a bid that widens state or country targeting, or that beats the relevance gate.

## Subscriptions P6: lead alerts and lead channels (2026-10-09)

Built on `subscriptions/p6-lead-alerts`; the first applied 2026-10-09, the job not. Migrations `20261009175832_subscriptions_p6_lead_alerts.sql`
and `20261010040633_subscriptions_p6_lead_digest_job.sql` (the schedule: applied 2026-10-10, written as `20261009100100`). No edge function
changes: messages go out through P2's outbox and dispatcher.

### Data
- `subscription_plans.limits.lead_alert_channels`: free `[]`, basic `["digest"]`, silver `["app","digest"]`,
  gold and vip `["app","email","whatsapp","sms"]`; vip also `lead_alert_priority: true`.
- `admin.lead_alert_config` (one row): `min_similarity` 0.35, `max_vendors` 50, `hourly_cap` 10, `max_age_hours` 48.
- `public.lead_alert_settings` (vendor's choices; RLS own-read; no direct writes): `instant`, `digest`,
  `category_ids`, `quiet_start`, `quiet_end` (IST).
- `admin.lead_alerts`: one row per requirement and vendor (`unique (rfq_id, vendor_id)`): `plan_id`, `channels`
  (what went out: `app`, and each channel a message was queued on), `held` (`off`, `digest_only`, `rate_limit`,
  `quiet_hours`), `digest_at`.
- `admin.lead_alert_runs`: that a requirement was matched, whether its embedding was there, the last error.

### Matching and telling: `admin.lead_alert_fanout(rfq)`
1. Skips a requirement that isn't active, is sent to one vendor, is removed, or is older than `max_age_hours`.
2. Candidates from `match_rfq_vendors(rfq, max_vendors * 4)`: kept when they list in the category or
   `similarity >= min_similarity`; not the buyer; plan has a channel; `lead_alerts` switch lists them; account in
   good standing. Ordered by VIP first, then score, then the bigger plan; at most `max_vendors` are told.
3. Per vendor: the category choice; then instant channels = the plan's without `digest`, unless instant is off
   (`held: off`), the plan has none (`digest_only`), `hourly_cap` alerts already went out in the hour
   (`rate_limit`), or it is the vendor's quiet hours (only `app`; `quiet_hours`).
4. Inserts the row (`on conflict do nothing`: a vendor told on the first pass isn't told again), rings the bell
   (`notify`, kind `lead_match`) and queues `lead_alert` on the other channels through `notify_deliver`
   (dedupe `lead_alert:<rfq>:<vendor>`; the email honours `emailNewRfq`). `channels` records what was queued.
- `admin.rfq_lead_alert()` (`trg_rfqs_lead_alert`, after insert or update of `embedding` on `rfqs`): runs the fanout
  on insert and when the embedding first arrives; any error is caught and written to `admin.lead_alert_runs`.

### Bounds on what a buyer can set off
- **Nothing the buyer wrote leaves the app:** the `lead_alert` payload is `name` (the vendor's own), `category`
  (Cosora's list) and `quantity`; the email's subject is "New buyer requirement in {{category}}" and its body has no
  title; WhatsApp's `wa_params` are name, category, quantity; `lead_digest` lists counts by category
  ("- 2 in Activewear"). The migration's self-check refuses a template or payload that carries the title.
- **In the app** the bell's title and the alert history show the title through `admin.alert_text(text, max)`: input
  cut to 400 characters; zero-width, direction and soft-hyphen characters removed; control characters to spaces;
  Devanagari, Gujarati, Arabic, Persian and full-width digits and the full-width `. @ : /` read as plain ones; then
  removed: anything with a scheme, `www.` tokens, any token with a dot followed by two or more letters, dotted
  numbers, tokens with `@`, and eight or more digits however spaced. It is a tidy, not a control.
- **One buyer's fan-outs at a time:** `pg_advisory_xact_lock('cosora.lead_alert_fanout:' || buyer_id)` with
  `lock_timeout` 3 s for the wait (restored after), so the buyer's cap and a requirement's total see every earlier
  fan-out of theirs. A timeout raises; the trigger records it and the daily run retries. The vendor's hourly cap is
  counted without a lock across buyers.
- `admin.trusted_caller()`: `session_user <> 'authenticator' or auth.role() = 'service_role'`. Used by the update
  pass of `admin.rfq_lead_alert()` and by `lead_digest_run()`.
- `admin.lead_alert_config.buyer_daily_cap` (5): when that many of a buyer's requirements raised alerts in the last
  24 hours, the next records `admin.lead_alert_runs.skipped = 'buyer_cap'` and tells nobody. The daily run doesn't
  retry it.
- `admin.lead_alert_runs.alerted`: vendors told so far; both passes together stop at `max_vendors`.
- `public.rfqs_embedding_guard()` (`trg_rfqs_embedding_guard`, before insert or update of `embedding`): for the
  `authenticated` role the column is set to null on insert and left as it was on update.
- `admin.rfq_lead_alert()` runs its update pass only for the service role or a job with no role claim.
- `my_lead_alerts`: a removed requirement shows as "A requirement Cosora removed", with no category or quantity.

### The daily run: `public.lead_digest_run()`
- Matches requirements from the last `max_age_hours` (older than 10 minutes) with no run row or an error.
- Per vendor with undigested alerts, when their digest is on and the switch lists them: counts alerts from the
  last 3 days on requirements still open, all of them on a plan with `digest`, only held ones otherwise; queues
  `lead_digest` (email; dedupe per vendor and IST day; up to 5 titles). Then marks the vendor's alerts digested.
- Scheduled by `lead-alert-digest` (`30 3 * * *` UTC), which is the separate, unapplied migration.

### The vendor's side
- `my_lead_alerts(limit)`: `available`, plan, `channels`, `live_channels` (an active template; for `digest` also
  the scheduled job), `settings`, `whatsapp_consent`, `categories` (where the vendor lists), `alerts`.
- `set_lead_alert_settings(instant, digest, category_ids, quiet_start, quiet_end)`.
- `vendor_entitlements().features`: `lead_alerts` (paid, a channel, and the switch) and `lead_alert_channels`.
- `admin_lead_alert_stats(days)` for super admins, managers and support.

### Client
- `src/lib/queries/entitlements.ts` (`useVendorEntitlements`), `src/components/TierGate.tsx`.
- `src/pages/LeadAlerts.tsx` at `/lead-alerts` (`data-testid`: `lead-alert-channels`, `lead-channel-<c>` with
  `data-live`, `lead-alert-settings`, `lead-alert-history`); `src/lib/queries/leadAlerts.ts`.
- Sidebar item and the Leads page's link, both only when the feature is the vendor's.
- Notification kind `lead_match` → /leads.

### Checks
- `scripts/subscriptions/p6_lead_alerts.sql` (20 cases, rolls back); `tests/local/subscriptions-p6.spec.ts`.

### Release order (when Mitra says)
1. Apply `20261009175832` (P0 to P5 first: the guard). No functions to deploy.
2. The digest job (`20261009100100`, applied 2026-10-10 as `20261010040633`). It needs P2's dispatcher job to send anything; that is scheduled too.
3. Merge with the switch off; list test accounts on `lead_alerts` (and `notification_delivery` for email); then on.

## Subscriptions P7: overseas requirements (2026-10-09; database applied 2026-10-09, switch off)

Migration `20261009180220_subscriptions_p7_overseas.sql`; harness `scripts/subscriptions/p7_overseas.sql` (18 cases);
spec `tests/local/subscriptions-p7.spec.ts`.

- **Guard.** md5 of `match_vendor_rfqs` (`2842cbb8…`), `enforce_quote_rfq_open` (`dfb7f447…`) and
  `admin_lead_detail` (`25692619…`), all equal to production on 2026-10-09; of `vendor_entitlements`,
  `lead_alert_fanout` and `lead_digest_run` as P0/P6 leave them; and of the `rfqs_select` expression
  (`e93c2cb9…`).
- **Countries.** `public.countries` (code, name, name_hi, name_gu, aliases): 249 ISO 3166-1 codes plus XK, names
  from CLDR, read by anyone, written by no one. `country_code_for(text)` matches a name or alias ignoring case,
  punctuation and "&"/"and" (through `state_name_key`); `countryCodeFor()` in `src/data/countries.ts` mirrors
  it, and every name and alias round-trips on both sides.
- **The buyer's code.** `buyer_profiles.country_code` references `countries`. `sync_country_code()` (before
  insert or update of country, country_code): a code the writer sends wins; otherwise it follows the name. Backfilled
  from `country`. The client sends both (`saveProfileFull`).
- **Plans.** `subscription_plans.limits.overseas_tier`: `none` (Free to Silver), `gold`, `vip`.
  `admin.vendor_overseas_tier(vendor)` reads it from `vendor_effective_plan` (the grace days count; service role
  only); `my_overseas_tier()` answers for the caller (it is in the policy, so every role may call it).
  `admin.lead_alert_config.overseas_head_start_hours` (24; 0 to 168).
- **Stamp.** `rfqs_overseas_stamp()`, definer, before insert or update of the three columns, `vendor_id` and
  `category_id`. Insert: `buyer_country_code` from the buyer's profile; `overseas` when that isn't IN and
  `feature_on_for('overseas_leads', buyer)`; `overseas_vip_until = now() + admin.overseas_head_start(category)`
  when the requirement is open (no `vendor_id`). `admin.overseas_head_start(category)` is the configured hours
  when an active VIP subscription (inside its grace days, account in good standing) has a live listing in the
  category, else null. Update: the three are restored unless `admin.trusted_caller()`; then, for an overseas open
  requirement, opening it (`vendor_id` was set) sets `greatest(vip_until, now() + head start)`, and a new
  category with no head start yet sets `created_at + head start` if that is still ahead. A running head start is
  never shortened. Index `rfqs_overseas_idx` on
  `created_at desc where overseas`.
- **Read rule.** In `rfqs_select`, for an active open requirement: `not overseas or (select my_overseas_tier()) = 'vip'
  or ((select my_overseas_tier()) = 'gold' and (overseas_vip_until is null or now() >= overseas_vip_until)) or
  vendor_quoted_rfq(id)`. The two `(select …)` are InitPlans (once per query); `vendor_quoted_rfq` runs only for
  overseas rows the others refuse, on the `quotes (rfq_id, vendor_id)` unique index. `match_vendor_rfqs` filters its
  pool the same way with the vendor's tier read once. `public.overseas_rfq_visible(overseas, vip_until, tier)` is the
  same rule for the quote guard and the fan-out (service role only).
- **Quote guard.** `enforce_quote_rfq_open`: on an overseas open requirement the vendor hasn't quoted on, a vendor
  whose tier can't see it is refused (42501): Gold during the head start with the time it opens (IST), anyone else
  with "Overseas requirements are part of the Gold and VIP plans."
- **Lead alerts.** One line added to `admin.lead_alert_fanout` (only vendors who can see it are told) and one to
  `lead_digest_run`'s catch-up (an overseas requirement whose head start has ended since its last run is matched
  again, which tells Gold). The fan-out's unique (rfq, vendor) keeps VIP from being told twice. Gold is therefore told
  at the next daily run after the head start ends.
- **Count.** `overseas_lead_count()`, definer, signed-in only: `available` (the switch lists the caller), `tier`,
  `this_month` (IST month) and `open`. No rows, ids or titles.
- **Entitlements.** `vendor_entitlements` gains `features.overseas_leads` (paid, Gold or VIP, and the switch lists
  the vendor) and `features.overseas_tier`.
- **Admin.** `admin_lead_detail` gains `overseas: {country_code, country, vip_until}` (null when not overseas).
  `admin_leads_list` is unchanged (its row type would need a drop).
- **Client.** `fetchOpenRfqs` reads `OPEN_LEAD_COLUMNS` (RFQ_COLUMNS plus the three); `LeadRfq` gains
  `overseas`, `buyerCountryCode`, `vipUntil`. `OpenRfqLeads` shows an "Overseas · country" badge and the VIP
  countdown (`useNow`, `timeUntil` in `src/lib/queries/overseas.ts`) and takes `overseasOnly`.
  `OverseasLeads` at `/overseas-leads` behind `<TierGate feature="overseas_leads">`; sidebar item after Leads.
  `useOverseasLeadCount` drives the Leads teaser. `CountrySelect` (India first, the rest sorted in the reader's
  language, options `data-no-translate`); `data/countries.ts` is skipped by the i18n check like `indiaStates.ts`.
- **Release.** Apply the migration (it refuses if a guarded function or the policy changed), rename it to its live
  version, merge with the switch off, then list test buyers and sellers on `overseas_leads`.

## Subscriptions P8: the CRM (2026-10-09; database applied 2026-10-09, switch off)

Migrations `20261009193707_subscriptions_p8_crm.sql` and `20261010040639_subscriptions_p8_crm_followups_job.sql` (applied 2026-10-10, written as `20261009120100`; the
job; needs Mitra's say-so); harness `scripts/subscriptions/p8_crm.sql` (19 cases); spec `tests/local/subscriptions-p8.spec.ts`.

- **Guard.** md5 of `vendor_entitlements` as P7 leaves it (`16f8cc7d…`); none of the three triggers may exist.
- **Levels.** `subscription_plans.limits.crm_level`: none (Free, Basic), pipeline (Silver), analytics (Gold), success
  (VIP). `admin.vendor_crm_level(vendor)` reads it from `vendor_effective_plan` (active or grace, not Free) where
  `feature_on_for('crm', vendor)`. `vendor_entitlements` gains `crm_level`, `crm_pipeline`, `crm_analytics`
  (the P0 `crm` flag, the plan's `has_crm`, is unchanged).
- **Tables.** `vendor_lead_pipeline` (vendor, rfq, buyer, title, buyer_name, stage, value_inr, tags, source, lost_reason,
  next_follow_up_at, stage_changed_at, closed_at; unique vendor+rfq), `vendor_lead_notes` (kind note/stage/follow_up,
  body, meta {from, to, by, reason, source, on_time}; `created_at default clock_timestamp()`), `vendor_lead_followups`
  (due_at, note, done_at, notified_at). Each: RLS select `vendor_id = (select auth.uid())`; select granted to
  authenticated, nothing else. `admin.crm_config`: max_leads 5000, max_notes_per_lead 500, max_open_follow_ups 1000.
- **Writes** (definer, authenticated only): `crm_track(rfq)`, `crm_add_lead(title, buyer_name, value, tags)`,
  `crm_update_lead(id, patch jsonb)` (keys title, buyer_name, value_inr, tags, stage, lost_reason; anything else 22023),
  `crm_delete_lead`, `crm_add_note`, `crm_add_follow_up(id, due, note)` (due within a day past to a year ahead),
  `crm_update_follow_up(id, done, due)` (moving resets notified_at; done writes a follow_up history entry with
  on_time = done within a day of due), `crm_delete_follow_up`. Limits raise P0001 (HTTP 400) "Your CRM is full…".
- **Helpers** (service role only): `crm_caller(min)` (42501 with the plan's line), `crm_lock` (per-vendor advisory
  lock, lock_timeout 3 s), `crm_rfq_for` (sent to them, quoted by them, or open and visible by the overseas rule; not the
  buyer's own, not removed), `crm_insert_lead` (existing id when already tracked; null when full), `crm_move`,
  `crm_refresh_next`.
- **Triggers** (after, definer, all errors caught and warned): `trg_quotes_crm` (insert: track as quoted with
  value = coalesce(price_inr, price_per_unit) × quantity, or move new/contacted to quoted and fill an empty value; status:
  shortlisted → negotiating, accepted → won, rejected → lost; never out of won), `trg_conversations_crm` (new → contacted
  for the pair's leads), `trg_rfqs_crm` (insert with vendor_id: a new direct lead; removed_at set: title replaced, open
  lead lost "Removed by Cosora"). Only for vendors with a level.
- **Reminders.** `crm_followup_run()` (`admin.trusted_caller()`; a try-lock so runs don't overlap): due follow-ups from
  the last 7 days not yet notified, 5,000 a run, grouped by vendor; bell `crm_follow_up` "Follow-up due: <title through
  admin.alert_text>" or "N follow-ups due"; Gold and VIP also `notify_deliver(vendor, 'crm_followup', {name, count},
  'crm_followup:<vendor>:<IST hour>', ['whatsapp'])`. Every picked follow-up gets notified_at, even off the plan.
- **Analytics.** `crm_analytics(days 7–365)` (analytics or success): open by stage, open value, created, funnel (furthest
  stage reached from the stage history and the current stage), won, won value, lost, win rate, average days to win,
  top 5 lost reasons, by source, follow-ups (due, done, on time, overdue now).
- **Client.** `src/lib/queries/crm.ts`; `Crm.tsx` (board/list), `CrmFollowUps.tsx`, `CrmAnalytics.tsx`
  (responsiveness and order value from `vendorAnalytics.ts`), `components/vendor/CrmLeadSheet.tsx`; routes behind
  `TierGate` `crm_pipeline` / `crm_analytics`; "Track in CRM" on `OpenRfqLeads`; bell kind `crm_follow_up`.
- **Release.** Apply the migration, rename it, merge with the switch off, list test sellers on `crm`; the job only with
  Mitra's say-so; activate the WhatsApp template once Meta approves `crm_followup_reminder` (name, count).

## Subscriptions P9: account managers and priority support (2026-10-09; database applied 2026-10-09, switch off)

Migrations `20261009193742_subscriptions_p9_account_manager_role.sql` (`alter type admin_role_type add value
'account_manager'`, alone because a new enum value can't be used in its own transaction) and
`20261009193949_subscriptions_p9_account_managers.sql`; harness `scripts/subscriptions/p9_account_managers.sql` (20 cases);
spec `tests/local/subscriptions-p9.spec.ts`.

- **Guard.** md5 of `admin.is_team_role` (`8ea276c1…`), `admin_support_list` (`80b5bccd…`) and
  `admin_support_counts` (`939873de…`), all equal to production on 2026-10-09, and `vendor_entitlements` as P8
  leaves it (`d9db97f3…`); the role must exist.
- **Levels.** `limits.am_level` none/shared/named/vip and `limits.support_priority` 0/0/1/2 (Free, Basic 0; Silver 0;
  Gold 1; VIP 2). `admin.vendor_am_level()` (plan in force, grace counts, switch). Entitlements: `am_level`, `am_page`
  (the P0 `account_manager` flag is unchanged).
- **Tables.** `vendor_account_managers` (one current row per vendor, partial unique index; history; no browser access;
  audited), `account_manager_threads` (read marks; `clock_timestamp()` like the messages), `account_manager_messages`
  (author_kind vendor/staff, author_label frozen at writing), `account_manager_callbacks` (date, morning/afternoon/
  evening, one open per vendor by partial unique index; staff updates audited), `account_manager_notes` (concierge with
  rfq_id, success_review with the month as period; audited). The vendor reads the last four (RLS own); no writes granted.
- **Vendor functions:** `my_account_manager()` (available, level, manager {name, photo} on named/vip, unread, open
  callback, concierge), `am_send` (30 an hour under `admin.am_lock`), `am_mark_read`, `am_request_callback` (today to
  30 days in IST), `am_cancel_callback`. Refusals: "An account manager comes with the Silver, Gold and VIP plans." (42501).
- **Staff functions** (super admin, manager, account manager; each checks `am_serves`): `admin_am_managers`,
  `admin_am_vendors(filter mine/shared/unassigned/all)` (all: super admin and manager), `admin_am_vendor`, `admin_am_send`
  (bell `account_manager_message` naming who wrote, never the words), `admin_am_mark_read`, `admin_am_callback_set`
  (done/missed; missed rings the vendor's bell), `admin_am_concierge` (VIP: open requirements from the last 72 hours in
  the vendor's live categories, the overseas rule applied), `admin_am_note` (VIP: a concierge note, its requirement
  checked with `admin.crm_rfq_for`, or the month's review once; bell `account_manager_note`), `admin_am_assign`
  (super admin and manager; the manager must be an active account manager).
- **Priority support.** `admin.support_requester_priority(requester, side)`; `admin_support_list`'s ordering gains one
  line (priority desc among those awaiting staff; its row type is unchanged, a change there would need a drop);
  `admin_support_counts` gains `awaiting_priority`; `admin_support_priorities(ids)` returns {tier, target_at} for
  support readers, target = (waiting_at, or the next open time if support was closed) + 1 h (VIP) or 4 h (Gold).
- **Client.** Seller: `src/lib/queries/accountManager.ts`, `src/pages/AccountManager.tsx` behind `TierGate am_page`,
  sidebar Support item, bell kinds. Admin: `src/lib/accountManagers.ts`, `src/pages/MyVendors.tsx` (section
  `my-vendors`), the inbox's VIP/Gold badge and "reply by" (`useSupportPriorities`), role label and team roles.
- **Release.** Apply the role migration, then the main one; rename both; deploy `admin-invite` and `admin-staff`; merge
  with the switch off; give staff the role; list test vendors on `account_managers`.

## Subscriptions P10: featured listings, spotlight and seal tiers (2026-10-09; database applied 2026-10-09, switch off)

Migration `20261009194104_subscriptions_p10_visibility.sql`; harness `scripts/subscriptions/p10_visibility.sql` (13 cases, its own test
categories); spec `tests/local/subscriptions-p10.spec.ts`.

- **Guard.** md5 of `vendor_entitlements` as P9 leaves it (`bcaef0ad…`).
- **Plans.** `limits.featured`: none (Free, Basic), top10 (Silver), top5 (Gold), spotlight (VIP).
  `admin.vendor_featured_tier(vendor)` 3/2/1/0 from the cached plan while `plan_expires_at` is ahead, account active.
- **Choosing.** `admin.featured_candidates(cats, state, day, session, viewer)`: paid sellers whose plan features them and
  whose account is active (a join), then their live products in the category subtree (`admin.category_subtree`), one per
  seller (best by sold + enquiries), with tier, `nearby` (Gold+ and the buyer's `state_code` is the seller's or in its
  `served_states`) and `turn` = md5(vendor || IST day || session). `featured_listings` reads them once: places 1–5 by
  (tier desc, nearby desc, turn), places 6–10 by turn among the rest. Returns [{product_id, vendor_id, slot, tier, nearby}].
  `spotlight_listings(category?, session, limit ≤ 12)`: VIP sellers' live products, each seller's best first, by turn.
  Both return [] unless `feature_on_for('featured_listings', viewer)`; both are callable by visitors.
- **Impressions.** `featured_impressions` (vendor, product, placement featured/spotlight, viewer, session, at), RLS on with
  no policies; `log_featured_impressions(items ≤ 20, session)` inserts only for a live product whose seller's tier has that
  place, not the viewer's own, and not seen by that account or session in the last 30 minutes.
- **Seller page.** `my_visibility(days 7–90)`: place, boost, live categories with counts, impressions (featured,
  spotlight, by IST day) and the vendor's ads' all-time impressions. Entitlements gain `featured` and `visibility_page`
  (paid, boost ≥ 1, the switch lists the vendor).
- **Client.** `src/lib/queries/visibility.ts`; `SpotlightRail` (home and category pages); Search Results: a category page
  is `?category=` without `q`, or browsing with a category picked; featured rows (fetched by id if the results lack them)
  move to the top on the default order with a Featured tag; nearby Gold+ ahead within a boost when browsing; seal chips.
  `BuyerProductCard` shows "TradeSEAL · Gold/VIP". `/visibility` behind `TierGate visibility_page`.
- **Release.** Apply, rename, merge with the switch off, list test buyers (and a test VIP seller for the page).

## Subscriptions P11: bulk catalogue import (2026-10-09; run in the SQL editor 2026-10-09, switch off)

Migration `20261009150000_subscriptions_p11_catalogue.sql`; harness `scripts/subscriptions/p11_catalogue.sql` (9 cases); spec
`tests/local/subscriptions-p11.spec.ts`.

- **Guard.** md5 of `vendor_entitlements` as P10 leaves it (`52f044b2…`).
- **Plans.** `limits.catalogue`: manual (Free), pdf (Basic), bulk (Silver, Gold, VIP); `display.catalog` rewritten to match.
  Entitlements gain `catalogue` and `bulk_import` (paid, catalogue = bulk, the switch lists the vendor).
- **History.** `product_import_batches` (vendor, file name, as_draft, total, created, failed, errors jsonb, at). RLS: the
  seller selects and inserts their own (the invoker import needs insert); no update or delete.
- **Categories.** `category_for_import(name)`, stable, invoker: "Parent > Child" exactly, otherwise the name with a
  sub-category first, case-insensitive.
- **Import.** `import_products(rows jsonb, file_name, as_draft)`, SECURITY INVOKER, authenticated only. Refuses without
  `bulk_import`, for 0 or over 500 rows, and past 20 imports in a day; takes a per-seller advisory lock for the call so
  imports run one at a time and the daily count is exact. Per row, in its own sub-transaction: name (≤ 200), category,
  prices (₹ and commas allowed, > 0), gender (Men, Women, Unisex, Boys, Girls, Kids), up to 6 https image links, description
  ≤ 4,000; then the product insert (status `under_review`, or `draft`) with the product triggers, and its images. Returns
  {batch_id, total, created, failed, results: [{row, product_id | error}]}. 500 full rows: about 1 s locally.
- **Client.** `src/lib/csv.ts` (RFC 4180 parse and write, byte-order mark for Excel); `src/lib/queries/catalogueImport.ts`
  (template, `readSheet` with spreadsheet row numbers, `importProducts`, `useImportHistory`, the category list);
  `src/pages/BulkImport.tsx` at `/catalogue/bulk-import` behind `TierGate bulk_import`; the link on Products.
- **Release.** Apply, rename, merge with the switch off, list test sellers, then everyone on Silver and up.

## Subscriptions P12: admin tooling and KPIs (2026-10-09; database applied 2026-10-09)

Migration `20261009194403_subscriptions_p12_admin_tooling.sql`; harness `scripts/subscriptions/p12_admin_tooling.sql` (13 cases);
spec `tests/local/subscriptions-p12.spec.ts`; Cosora-Admin `src/lib/subscriptionAdmin.ts`, `SubscriptionKpis`,
`PlanPricesPanel`, `GrantPlanModal`, `pages/Subscriptions.tsx`.

- **Guard.** md5 of `expire_subscriptions` as P4–P11 leave it (`1d5bfaf0…`).
- **Prices.** `subscription_plan_prices` (plan, monthly, yearly, effective_from, status scheduled/applied/canceled,
  applied_at, previous_*, reason, created_by, canceled_*); one `scheduled` row per plan (partial unique index); seeded
  with each plan's price as `applied`. RLS: the subscription readers select; no writes but through functions.
  `admin_plan_price_set(plan, monthly, yearly, effective date?, reason)`: super/finance; Free has no price; paid ≥ ₹1;
  yearly ≤ 12 × monthly; up to a year ahead; not today's prices; replaces a waiting change; null/today applies now.
  `admin_plan_price_cancel(id, reason)`. `admin.apply_due_plan_prices()` locks the plan row, then the change (the
  setter's order), records the previous price and writes the plan. `expire_subscriptions()` calls it first, inside its
  own exception block (a failure leaves the change waiting and shows as overdue; the run goes on).
- **Complimentary plans.** `subscription_grants` (vendor, subscription, plan, starts, ends, reason, granted_by).
  `admin_subscription_grant(vendor, plan, until date, reason)`: super/finance; paid plan; until tomorrow to two years;
  active account; takes `subscription_activate`'s per-vendor lock; refused with an autopay mandate that can still charge
  (authenticated, active, pending, halted) or a paid period running that isn't itself a grant. Upserts the subscription
  (monthly, active, now → midnight IST after the last day, autopay off, schedule and picks cleared), the cached plan with
  grace, the grant row; Admin Log reason "Complimentary plan: …"; notice "You have a complimentary plan". The cap trigger
  brings paused listings back.
- **Worklist.** `admin_subscription_worklist(view, days, plan, search, after_at, after_vendor, limit ≤ 200)`: from
  `vendor_profiles` left join `vendor_subscriptions`, one row per vendor; views all (created desc), expiring (end asc),
  grace, autopay_trouble (mandate pending/halted or a failed order within days, newest trouble first; vendors without a
  subscription included), granted, downgrade, lapsed (updated desc); keyset on (sort_at, vendor_id). Per page: grace end,
  latest open mandate, granted, last failed payment in 30 days.
- **KPIs.** `admin_subscription_kpis()`: running, in grace, by plan, granted, expiring 7/30 (and without autopay),
  autopay on, MRR by mode (open mandate's own price, else today's list price for the cycle when the latest paid invoice was
  live or test; grants, demo and unbilled left out), lapsed in 30 days, mandates pending/halted, failed payments in 7 days,
  open incidents, outbox delivery by channel and status over 7 days.
- **Release.** Apply, rename, merge; nothing to switch on (admin-only).

## Subscriptions P13: the truth pass (2026-10-09; built, not live)

Migration `20261009170000_subscriptions_p13_truth_pass.sql`; harness `scripts/subscriptions/p13_truth_pass.sql` (8 cases);
spec `tests/local/subscriptions-p13.spec.ts`; release order in `subscription-session/RELEASE-RUNBOOK.md`.

- **Plan copy.** `display` rewritten for all five plans (products, international, ad, trust, search,
  account_manager, lead_channel, alerts, crm; catalog from P11). The self-check ties `products` to
  `limits.product_cap` and refuses "dedicated", "100%", SMS, "custom global" and "top 1 in segment". The harness maps
  every other row to its limit (`overseas_tier`, `ad_location_scope`, `has_verified_badge`, `featured`/`search_boost_tier`,
  `am_level`/`support_priority`, `lead_alert_channels`/`lead_alert_priority`, `has_realtime_alerts`, `crm_level`,
  `catalogue`).
- **FAQs.** Five answers (six rows) updated with `translations.hi/gu.answer`, each matched on its question and
  the md5 of the answer it replaces; an edited row is left alone with a notice. The FAQ snapshot trigger rebuilds
  the CDN copies on the write.
- **Retired.** `subscription_usage`: grants revoked, comment says so. `trg_subscription_payment_orders_mode` and
  `trg_subscription_invoices_mode` (P1's expand-phase shims): disabled. Drops are SQL-editor steps in the runbook.
- **Client.** `Subscription.tsx`: comparison row labels; accent → `brand-vendor` (the popular plan's button
  included). `vercel.json`: rewrites for the eight new pages.
- **Harness adjustments.** P0's fixture names its orders' mode when the column exists; P1's case 26 checks the
  refusal when the shims are off and the old fill-in when they are on.

## Subscriptions: releasing the database (2026-10-09 and 10)

P0 to P12 went to production in order, with every switch off; the functions and both apps follow. What was learnt
on the way is in `claude.md` ("Postgres facts that are not guessable"); the list of files and versions is in
`MIGRATIONS.md`.

- **The wrapper.** A migration typed into the Supabase tool can be mistyped, and a mistyped migration that still
  parses is applied. So each file went inside one statement that checks the text before running it:
  `do $cosora_apply$ declare q text := $cosora_mig$<file, LF>$cosora_mig$; begin if md5(q) <> '<md5 of the file>' then
  raise exception …; end if; execute q; end $cosora_apply$;`. One statement: it applies whole or not at all. The
  ledger's `statements[1]` is the wrapper; `split_part(split_part(statements[1], '$cosora_mig$', 2), '$cosora_mig$', 1)`
  is the file. From P4 on the wrapper also carries two hex digits of each line's md5, so a refusal names the lines
  that differ. Enum additions (`paused`, `account_manager`) went in directly: they are one line and need their own
  transaction.
- **`\u` in SQL text.** The tool decodes `\uXXXX` to the character before the database sees it (other
  backslashes, `\n`, `\.`, `\1`, arrive as written). P6's regex of invisible characters was sent with
  `~~BS~~u` and `q := replace(q, '~~BS~~', chr(92))` before the check.
- **A file the tool declines** goes to the SQL editor inside the same idea, with the editor's carriage returns
  removed first: `q text := replace($cosora_mig$<file>$cosora_mig$, chr(13), '')`. Without that, a paste leaves CR LF
  inside function bodies (P2), and a later guard on `md5(prosrc)` or a patch by text no longer matches. Which
  files the tool declines can't be told from their text: it took P8 (two deletes inside functions) and declined
  P2 (one) and P11 (none).
- **Guards.** Every guard here compares `md5(prosrc)` with a value written into the file. That value must be the
  md5 of the body as the earlier FILE creates it (LF), not as some database holds it: P4's guard on
  `subscription_activate` had been taken from the local stack, where P3 had been piped in with CR LF.
- **The check afterwards** compared production with the local stack by digest, in buckets sent as a `values` list
  and narrowed where they differed: for functions, the body without CR, `prosecdef`, `provolatile`, `proconfig`
  and `has_function_privilege` for anon, authenticated and service_role; for tables, columns with types and
  defaults, policies with their expressions and roles, triggers with `tgenabled`, constraints, index definitions and
  table privileges. The only differences were ones with a known cause.
- **Functions (2026-10-10).** The fourteen went out with the Supabase CLI
  (`supabase functions deploy <name> --project-ref <ref> --use-api`) from the committed files: each upload includes
  every `_shared` file the function imports, 9,138 lines in all, too much to type through the Supabase tool with
  nothing to check it against. New ones first (`invoice-render`, `notification-dispatch`, `billing-reconcile`,
  `subscription-autopay`), the payment entry points last, so a run that stops half way leaves the live paths on old
  code. `verify_jwt` comes from `supabase/config.toml` (both webhooks false; Cosora-Admin's three use the default,
  true). Checked after: each answers, and each refuses a caller with no credentials (401 at the gateway, or 400
  `invalid signature` from a webhook).
- **The CLI and an agent.** Supabase CLI 2.119 looks for an AI agent in the environment (`AI_AGENT`, `CLAUDECODE`;
  the flag is `--agent yes|no|auto`). Found, it answers in JSON and never prompts, so `supabase login` in a window
  opened from an agent's shell exits at once. A person signs in from a window with those variables cleared and
  `--agent no` (`subscription-session/SIGN-IN-SUPABASE.cmd`); the agent then deploys with that sign-in.
- **Then** the reconcile job (`20261010033959`), and `main` in both repos, straight after the functions: the old app
  against the new functions was never tested, so the two were kept minutes apart.

---

## Server-owned values and the advertising path (2026-10-10)

Migration `20261010060959_server_owned_columns.sql` (applied 2026-10-10 with Mitra's yes, md5 `edaadc0f…` = live; written as
`20261010120000`). Harness `scripts/security/server_owned_columns.sql` (18 cases); end to end
`scripts/security/full-test/`. Found by the full test after the subscriptions release (`documentation/test.md`,
2026-10-10; `documentation/securityflags.md`, same date).

**The principle.** A row policy says which rows an account may write. It says nothing about columns, and every column
of these tables is granted to `authenticated`. A value the server owns therefore needs a BEFORE trigger that acts
when `current_user = 'authenticated'` (a browser). Definer functions and the service role are not `authenticated`,
so the code that is meant to write these values passes untouched.

**Advertising** (`enforce_ads_moderation()`, replaced; guarded by md5):
- A browser's INSERT becomes a draft: `status = 'draft'`, no order id, `created_at = now()`, counters zero. The
  campaigns a reviewer sees are written by `razorpay-verify-payment` and `razorpay-webhook` with the service role
  (requested `active`, turned to `pending_review` by `guard_ad_activation()`).
- An owner cannot set `status`. It moves through `pause_ad_campaign_by_vendor()` (from active or scheduled),
  `resume_ad_campaign()` (from paused) and `resubmit_ad_campaign()` (from changes requested), each of which writes
  `admin.ad_review_log`. Before, `paused_by_vendor` could be set from any status, and resume made it active.
- What an owner may edit directly depends on where the campaign is: a draft, everything but its date and order;
  `changes_requested`, the wording, picture and targeting; any other status, nothing. The check compares the whole
  row (`to_jsonb(new) - open columns`), so a column added later is closed until someone opens it.
- `create_certificate_order()` returns at once for a draft.
- The vendor app never inserts or updates `advertisements` (`createAd` in `src/lib/queries/ads.ts` has no caller;
  status goes through the RPCs; delete is unchanged), so no screen changes.

**Counts, ratings, dates, vectors** (new functions; each trigger fires on INSERT and on UPDATE OF its columns):

| Table | Trigger → function | Held |
|---|---|---|
| `products` | `trg_products_server_columns` → `products_server_columns_guard()` | `views_count`, `enquiries_count`, `sold_count`, `rating_avg`, `reviews_count`, `created_at`, `embedding`; `category_name` is read from `category_id` |
| `product_videos` | `trg_product_videos_server_columns` → `product_videos_server_columns_guard()` | `likes_count`, `views_count`, `rating`, `reviews`, `created_at`, `embedding` |
| `vendor_profiles` | `trg_vendor_profiles_server_columns` → `vendor_profiles_server_columns_guard()` | `followers_count`, `created_at`, `catalog_embedding`, `catalog_embedding_updated_at` |
| `rfqs`, `reviews`, `product_reviews`, `service_reviews` | `trg_<table>_created_at` → `created_at_guard()` | `created_at` |

A browser's value is **ignored, not refused**: a new row starts at zero (or null) and now, an edit keeps what is
stored, and the rest of the same statement saves. A form that sends a whole row back therefore still works, and a
count that moved between its read and its save is not put back. `vendor_profiles.profile_score` is left alone: the
vendor dashboard computes and writes it (`vendorDashboard.ts`), and nothing ranks by it.

**Catalogues** (`trg_catalogues_moderation` → `catalogues_moderation_guard()`): the rule product videos already had.
A seller's insert that asks for anything but `draft` becomes `under_review`; an owner sets `draft` or
`under_review`; other statuses need super_admin or product_moderator. `approve_vendor_content()` (definer) puts a
catalogue live as before.

**Not changed:** an owner's edit to a live listing, video or catalogue keeps it live (a decision for Mitra, logged in
`securityflags.md`); `created_at` on `profiles`, `buyer_profiles` and `vendor_documents`.

**Also on this branch:** `razorpayApiBase()` in `supabase/functions/_shared/razorpay.ts`. `subscription-create-order`,
`razorpay-create-order` and Cosora-Admin's `admin-refund-payment` named `https://api.razorpay.com` in the code, so
the local stack's mock never saw an order or a refund being created. They read `RAZORPAY_API_URL` now, as the other
Razorpay calls did; unset (production), the address is Razorpay's.

**Released 2026-10-10** in this order: the migration (the self-checking wrapper, md5 of the file's LF text), a check on
production as the roles that rolled back, the file renamed to its live version, `main` pushed in both repos, and the
three functions deployed (`subscription-create-order` 10, `razorpay-create-order` 10, `admin-refund-payment` 9). The
migration went first because the repositories are public.

---

## Edits to approved content go back to review; follower counts (2026-10-10)

Migrations `20261010124955_listing_edit_rereview.sql` and `20261010125031_follower_count.sql` (applied 2026-10-10 with Mitra's yes; written as `20261010124955` and `20261010125031`). Harnesses
`scripts/security/listing_edits.sql` (16) and `scripts/security/follower_count.sql` (10); browser
`tests/local/listing-edits.spec.ts` and `tests/local/following.spec.ts`.

**Re-review.** `admin.listing_edit_rereview()` is a BEFORE UPDATE trigger on `products`, `product_videos` and
`catalogues` (`trg_*_rereview`; the names sort after `trg_*_moderation`, so the moderation trigger has already checked
the owner's own status change). It acts only for the item's owner from a browser (`current_setting('role') =
'authenticated'` and `auth.uid() = old.vendor_id`: the function is SECURITY DEFINER, so `current_user` can't be used).
It compares `to_jsonb(old)` and `to_jsonb(new)` minus the columns that aren't content (status, moderation, plan
pausing, counts, dates, vectors, `category_name`, generated columns):

| Before | Owner changes content | Result |
|---|---|---|
| live | status left as live | `under_review`, record opened (`was_status` live) |
| live | asks for draft or under_review | as asked, record opened |
| live | nothing changed, status to under_review | record opened empty (a resubmission; the app's pictures land on it) |
| rejected | any | status as asked, record opened (`was_status` rejected) |
| paused, `paused_from` live | any | stays paused, `products_pause_guard` marks it for review on resume, record opened |
| draft or under_review never approved | any | unchanged, nothing recorded (unless a record is already open) |

`admin.product_images_rereview()` (AFTER INSERT/UPDATE/DELETE on `product_images`): the owner's picture change on a live
listing sets it `under_review` (the products trigger records the resubmission) and counts the pictures; on a paused
listing it sets `paused_from` to `under_review`. `admin.listing_edit_resolve()` (AFTER UPDATE OF status) closes the open
record when the item becomes live or rejected, with `auth.uid()` as `resolved_by`. `admin.listing_edit_note()` writes
through one `insert … on conflict (entity, entity_id) where resolved_at is null`, merging with
`admin.listing_edit_merge()`, so concurrent picture writes meet at the unique index.

**Reading it.** `public.admin_listing_edits(entity, ids[])` (any active staff member; at most 500 ids) returns the open
records. Cosora-Admin: `src/lib/listingEdits.ts` (fetch, field labels, "before → after" lines; ids and file
addresses read as "changed" or "replaced") and `src/components/ListingEditNotice.tsx` (the badge and the list) on
`Products.tsx` and `Videos.tsx`. No screen lists catalogues.

**Followers.** `public.follows_count_sync()` (SECURITY DEFINER, AFTER INSERT, DELETE, UPDATE OF follower_id, vendor_id on
`follows`): one `+1`/`-1` per follow on the seller's row, `greatest(…, 0)`, self-rows ignored. `follows_not_self` is
a NOT VALID check (production has one old self-follow). The migration recounts every seller once; CREATE TRIGGER's
lock on `follows` keeps follows out until it commits. The buyer app (`src/lib/queries/follows.ts`) leaves the
viewer's own business out of the brand list, refuses following yourself with a message, and reports a failed follow.

**Scale notes.** One row update per follow serialises follows of one seller on that seller's row: fine for this
traffic. The Following page still loads every seller and live listing into the browser (`fetchBrands`,
`useLiveProducts`); a server-side feed is the step when the catalogue passes 1,000 live listings.

**Released 2026-10-10:** both migrations through the self-checking wrapper, a check on production as the roles in a block that rolled back: an owner's API price change sent a live listing to review and was recorded; staff read the record and the seller couldn't; a moderator's approval put it live and closed it; a new picture sent it back with "1 added"; a follow moved a seller from 2 to 3; following yourself was refused; files renamed to their ledger versions; `main` pushed in both repos. No edge functions change.

---

## Catalogue review (2026-10-10)

Migration `20261010133347_catalogue_review.sql` (applied 2026-10-10; written as `20261010133347`). Harness `scripts/security/catalogue_review.sql` (8);
browser `tests/local/catalogue-review.spec.ts`.

- **Screen:** Cosora-Admin `src/pages/Catalogues.tsx`, section `catalogues` in `src/lib/roles.ts` (read: super_admin,
  product_moderator, support; write: super_admin, product_moderator), route `/catalogues`, Moderation menu. Like Products
  and Videos it writes one `catalogues` UPDATE of `status` and `rejection_reason`; RLS (`catalogues_update`) and the
  BEFORE trigger refuse everyone else. It reads open edit records with `admin_listing_edits('catalogue', ids)`. No
  Flag / log: `admin_flag_add()` doesn't take catalogues.
- **Database:** `catalogues.rejection_reason text`. `catalogues_moderation_guard()` (first written in
  20261010060959_server_owned_columns) adds: a moderator who isn't the owner changes status and reason only; a
  rejection needs a non-blank reason (22023); approving (a change to live) clears it; only a moderator writes it
  (42501), and a browser's new catalogue carries none. The guard pins the earlier body's md5 (`b2e5a4a6…`).
- **Seller:** `src/lib/queries/catalogues.ts` reads `rejection_reason` for the seller's own catalogues;
  `UploadCatalogue.tsx` shows it on a rejected catalogue. The buyer-facing query doesn't read it.
- **Addresses:** `catalogues_web_urls` allows only http(s) file and cover addresses; Cosora-Admin and the seller's
  Business Profile render a link or picture only through `webUrl()`. Found by the security review before release.
- **Released 2026-10-10:** checked on production as the roles in a block that rolled back: a seller's upload with a `javascript:` address was refused, a normal upload went to review without the reason it tried to pre-write, rejecting without a reason was refused and with one kept, the seller couldn't overwrite it, and a buyer saw only the approved catalogue; file renamed; both repos pushed.

---

## Cleanup ahead of P13: subscription_usage and the payment-mode shims (2026-10-10)

- `20261010142813_retire_usage_and_mode_shims.sql` (live): `revoke all on public.subscription_usage from anon,
  authenticated` and `disable trigger` on `trg_subscription_payment_orders_mode` and `trg_subscription_invoices_mode`.
  `payment_mode` is NOT NULL on both tables, so a writer that forgets it fails loudly instead of being guessed for.
  Writers that set it: `subscription_fulfil()`, `autopay_charge()`, `subscription-create-order`,
  `subscription-verify-payment`, `subscription-webhook`, `subscription-autopay`.
- `20261010180100_drop_usage_and_mode_shims.sql` (declined by the Supabase tool; run by Mitra in the SQL editor on
  2026-10-10, so no ledger row and the written version stays): dropped the table, the two triggers and
  `admin.subscription_order_mode_default()` / `admin.subscription_invoice_mode_default()`. Local and production match.
- `subscription_usage` is gone from both apps' `database.types.ts`.

## Tax-id guard, admin activity, review reports, delivery team (2026-10-13; built, not live)

Migrations `20261013100000` to `20261013100400` (authored names; rename to the live versions after the apply). Harness
`scripts/todo-batch/harness.sql` (48 cases, rolls back); browser spec `tests/local/todo-batch.spec.ts`.

- **Tax ids.** `public.vendor_profiles_tax_ids()` is a BEFORE INSERT OR UPDATE OF gstin, pan trigger, SECURITY INVOKER,
  so `current_user` tells a browser (`anon`, `authenticated`) from a job or the service role. It normalises for
  everyone and refuses (23514, with a constraint name per case) only for browsers and only when the value differs from
  the stored one compared in normalised form: a lower-case value saved earlier and sent back unchanged is not a change.
  `pan_is_valid()` mirrors `isValidPan()`; `gstin_is_valid()` is P0's.
- **Admin activity.** `admin.activity_views` (kind `page` or `record`, path, target table and id, label; RLS on, no
  policies, no grants). `admin.activity_path_ok()` says what a path inside the panel is (one leading slash, no second slash, no backslash,
  no control character); the table's CHECK and the writer both call it, because the Activity tab renders the path as a
  link. `admin_activity_record()` dedupes on actor, kind, path and target within one minute.
  `admin_activity_list()` pages by `at`; `admin_activity_summary(days)` joins the views with `admin.audit_log` counts per
  active admin. The prune deletes `kind = 'page'` rows older than 180 days and is scheduled only where pg_cron exists.
  Cosora-Admin: `src/lib/activity.ts` (`useRecordPageViews` in the Shell, `useRecordView` on VendorDetail, SupportTicket
  and ChatThread), `src/components/AdminActivity.tsx` (the Admin Log's Activity tab).
- **Review reports.** `admin.review_reports` (unique open report per review and reporter; `review_snapshot` jsonb) and
  `admin.review_report_reasons`. `admin.review_lookup(kind, id)` is the one place that reads a review whichever table it
  is in (`store` = `reviews`, `product` = `product_reviews`, `service` = `service_reviews`). `report_review()` returns
  `reported`, `already_reported` or `rate_limited`; it takes `pg_advisory_xact_lock` on the reporter before it counts.
  `admin_review_report_decide()` sets `cosora.audit_reason`, deletes the review when removing (the existing
  `sync_vendor_rating` / `sync_product_rating` triggers move the rating), calls `notify(author, 'review_removed', …)`
  and closes every open report on the review. `trg_admin_audit` is on `admin.review_reports`. App:
  `src/components/reviews/ReportReviewButton.tsx`; Cosora-Admin: `src/pages/ReviewReports.tsx`, section `review-reports`.
- **Delivery team.** The enum value is its own migration. `certificate_fulfiller()`, `certificate_orders_read` and
  `admin.is_team_role()` are replaced in the second. The role reads `certificate_orders` only: an order carries the
  delivery address as a snapshot, so it needs no reader of vendors' private details.

## Ads in semantic search; RLS and translation checks in CI; the Bunny slow-encode proof (2026-10-13; built, not live)

- **`admin.search_ads_ranked(query, max_count, filter_placements, filter_categories, max_distance)`** is the rule:
  SECURITY DEFINER, `search_path = public, extensions` (the `<=>` operator lives in `extensions`), no grant to any
  browser role; it returns `matched_by`, `distance` and `pos`. **`public.search_ads(query, max_count,
  filter_placements, filter_categories)`** is the wrapper the app calls (anon too, like `active_ads()`): it passes
  `admin.search_ads_cutoff()` (0.60) and returns `active_ads()`'s columns in `pos` order.
  The cached query vector is a MATERIALIZED one-row CTE read as a scalar subquery; candidates are the eligible
  campaigns for the placements, each with `p.embedding <=> query` (null without either vector) and the category rule's
  answer (`ad_targeting_matches` with the page's categories). Order: semantic first by distance, then bump, recency,
  id. The ads table is small and filtered first, so no vector index is involved. Client: `fetchActiveAds(…, searchQuery)` in `src/lib/queries/ads.ts` picks the RPC; the query key
  carries the search.
- **`scripts/rls-policy-check.mjs`** strips `--` comments, takes each `create policy` / `alter policy` statement,
  replaces `(select helper(` with a marker and fails on any helper call left, or on `for all`. BASELINE is Phase 12's
  version; `--all` reports the older files without failing. **`scripts/rls-policy-check.sql`** does the same on
  `pg_policies` text (Postgres prints a wrapped call as `( SELECT auth.uid() AS uid)`) and counts permissive policies per
  table, command and role (`anon`, `authenticated`; FOR ALL counts for each command).
- **`.github/workflows/checks.yml`**: `npm ci` (the translation check parses with the TypeScript package), then the
  two scripts. Separate from `e2e.yml`, whose specs stop before their first test in CI.
- **`scripts/bunny-slow-encode-check.mjs`**: lists the Bunny library through `bunny-reconcile` (and stops if that
  fails), runs `npx playwright test tests/video-closeups-bunny.spec.ts -g T8.2` with `BUNNY_ENCODE_TIMEOUT_MS=1`, expects
  the spec's "did not finish encoding" error, then lists the library again: no new guid, and no `zz-bunny-uitest-` row.
  The spec's afterAll deletes its row only when `bunny-delete-video` answered ok.

## Trending searches (2026-10-18; built, not live)

What /search shows under "Trending", and how it holds up at volume. Migrations `20261018120000_search_trends.sql`
and `20261018120100_search_trends_job.sql`; harness `scripts/search-trends/trends.sql`.

- **Source.** `engagement_events`: `search_impression` rows (SearchResults logs one per seller shown, so a counted
  term had results) and `search_click` rows (the product gives the category). A visitor is
  `coalesce(viewer_id, 's:' || session_id)`; a term is lower-cased, trimmed, spaces collapsed (as Live Activity).
- **Counting** (`admin.search_trend_terms(from, to)`, `admin.search_trend_categories(from, to)`; India dates,
  inclusive). Terms: grouped (term, visitor, day) → (term, visitor) → term, `having count(qv.visitor) >= 3`; the
  word filters and the hidden list run after grouping. Categories: clicked results' categories, plus distinct terms
  that equal a category name or its plural either way ("shirts" → Shirt, "dresses" → Dress), matched once per
  distinct term rather than per row. Ranked by visitors, then visitor-days, then name; top 10 terms, top 6 categories.
- **Volume** (1M synthetic search events, local stack). The first version took 21.6 s for 30 days, for two reasons:
  `admin.search_term_norm()` has a SET clause, so it was never inlined and ran 4× per row; and the staff exclusion
  became a nested loop over 26 admins per row (17.5M comparisons). Now the expression is written out, staff are an
  `array(select …)` InitPlan, and distinct counts are grouping steps: 30-day terms 5.8 s, categories 1.5 s, one day
  0.19 s, a full refresh with a day window 0.49 s. The 30-day path only runs when traffic is thin.
- **Storage.** `admin.search_trend_runs` (one per computation: India day, window, start, counts, source) and
  `admin.search_trend_items` (rank, label, visitors, visitor-days). A refresh only inserts; the newest run is in
  force; the job prunes runs over 90 days old (the delete is in the job command, not a function).
- **Reads.** `trending_searches()` (anyone): `{version, public, shown, window, ist_day, window_start, computed_at,
  terms:[{label}], categories:[{label}]}`, empty lists unless `search_trending_on()`. `site-config-snapshot` puts
  the signed-out answer into `site.json` (`search_trends`); `trg_search_trend_runs_snapshot` (a new run) and
  `trg_feature_flags_search_trending_snapshot` (a switch change) queue the rebuild, and the hourly job rebuilds it
  too. The app (`useTrendingSearches`) uses the file when `public`, otherwise the RPC for a signed-in account the
  switch lists (known from `my_feature_flags`), otherwise nothing: no per-visitor database call once it is on.
- **Admin.** `admin_search_trends()` (super_admin, support, manager), `admin_search_trend_hide/_unhide(term, reason)`
  (super_admin, support), gated by `admin.require_search_trends(write)`; both set `cosora.audit_reason` and
  recompute. `admin.search_trend_hidden` keeps the row on unhide (`hidden = false`) as history.
- **Local stack note.** `public.site_config_queue_snapshot()` posts to the production URL, so on the local stack a
  new run doesn't rebuild the local `site.json`: `scripts/search-trends/rebuild-local-snapshot.mjs` runs the real
  function under Node with a Deno shim.

## Chat files, blocks and per-person chat state (2026-10-18; migration `20261018160000_chat_real_actions.sql`)

- **Columns:** `messages.attachment_path / attachment_name / attachment_mime / attachment_bytes / attachment_seconds` (name ≤ 200, seconds 0-600).
- **Bucket `chat-attachments`:** private, 10 MB, `image/jpeg|png|webp`, `application/pdf`, `audio/webm|ogg|mp4|mpeg|aac|x-m4a|wav`. Path `{conversation}/{sender}/{uuid}.{ext}` (`chat_attachment_path_ok()`). Insert policy `chat_attachments_insert` → `chat_attachment_upload_allowed(name)`: own folder, participant, chat `active`, account `active`, no block. Read policy `chat_attachments_read` → `chat_attachment_read_allowed(name)`: participants, support / super_admin. No update or delete policy. Files of a sent-but-refused message stay (no delete path); none is reachable without a message pointing at it.
- **`guard_message_insert()`** (BEFORE INSERT on messages, SECURITY DEFINER, not callable by clients): refuses a block either way (`chat blocked: …`, 42501); kind `contact` unless `cosora.chat_contact_share` is on (set only by `share_chat_contact()`); kind image/file/audio without a stored object in that chat's folder or with a mismatched type (image/*, audio/*, application/pdf), 22023; sets `attachment_mime` / `attachment_bytes` from `storage.objects.metadata`; clears them on other kinds. `quote_request` / `quote_reply` / `text` pass as before.
- **`chat_blocks`** (blocker, blocked, created_at, unblocked_at; PK pair; RLS select own; no client writes). `chat_blocked_between(a, b)` (internal). `chat_set_block(other, block)` requires an existing conversation with them; unblock sets `unblocked_at` (no DELETE). `chat_block_state(other)` → `{blocked_by_me, blocked_me}`.
- **`conversation_member_state`** (conversation, user, starred_at, archived_at, cleared_at, updated_at; RLS select own; no client writes). `chat_set_state(conversation, starred?, archived?, clear?)`: NULL leaves a flag; clear sets `cleared_at = now()` and calls `mark_conversation_read`. The app filters the list (cleared and no newer message → hidden; archived only under Archived) and the thread (`created_at > cleared_at`).
- **Contact cards:** `share_chat_contact(conversation)` (participant, active chat, active account, a sign-in phone on `auth.users`, else P0002) inserts kind `contact`, body "Shared their contact". `chat_contact_number(message)` returns `+` + the sender's `auth.users.phone` to a participant while the chat is active and unblocked.
- **App:** `useChatThread()` returns `sendAttachment(file, kind, seconds?)` (photos through `shrinkImage`), `shareContact()`, `memberState` / `updateState()`, `block` / `blocked` / `setBlocked()`, `markRead()`; `reportSendError()` is the one place a refusal is explained. `useAttachmentUrls(paths)` batches `createSignedUrls` (6 h; asked again 5 minutes before expiry). The inbox (`fetchConversations`) reads `conversation_member_state` alongside conversations.
- **Blocks everywhere (`20261018160200`):** `chat_blocked_between(a, b)` is the one test (internal); `blocked_with_me(other)` (authenticated, own pair only) serves row policies. Checks in `call_vendor_contact`, `call_buyer_contact`, `log_call` (raise `blocked`, 42501), `reply_to_review`, `reply_to_product_review`, triggers `trg_rfqs_block` (direct requests) and `trg_quotes_block` (insert/update; a buyer's reject passes), `match_rfq_vendors` (WHERE on the final select: lead alerts and digests), `match_vendor_rfqs` (pool) and `rfqs_select` (`and not blocked_with_me(buyer_id)` on the seller-facing half). The migration pins each replaced body with an md5 pre-check.
- **Cosora-Admin:** `admin_conversation_state(id)` → `{blocks:[…], members:[…]}`; `admin_chat_contact_number(id)` → the number, and an `admin.audit_log` `reveal_contact` row on `public.messages`. Both require `admin_role()` in super_admin / support. The admin thread reads messages in pages of 1,000 and signs file links in batches of 100 (1 h).
- **A block reaches the other side at once** (2026-12-04, migration `20261204100000`): setting or lifting one sends a
  "block" event on the live-update hub to both people, and an open chat re-reads `chat_block_state()`. Only while the
  `live_updates_hub` switch allows the account; otherwise the composer learns on its next send or a reload. **Not done:** a seller's public website / social columns stay anon-readable (audit finding); the store page hides them for a blocked pair through `callGate`.

## Account-deletion code limits are per account (2026-10-18; migration `20261018160100_account_deletion_code_cap.sql`)

`issue_account_deletion_code()` sums `codes_sent` and takes `max(last_code_sent_at)` over the account's requests touched in the last 24 h (requested or last sent), cancelled ones included: `rate_limited` within 60 s, `too_many_codes` at 5. The per-request checks remain. Same signature (grants kept); the rest of the body is 20260923213225's.

## Error boundaries (2026-10-18)

`AppErrorBoundary` (class; `resetKey` clears it) wraps `<App/>` in `main.tsx`; `RouteErrorBoundary` wraps `<Suspense><Routes>` and resets on `location.pathname`. `isChunkLoadError()` / `reloadOnceForNewDeploy()` (`src/lib/newDeploy.ts`, sessionStorage key `cosora.chunkReloadAt`, 30 s) handle a missing lazy chunk; `main.tsx` also listens for Vite's `vite:preloadError`.

## The rest of the buyer audit (2026-10-19; migration `20261019100000_audit_second_fixes.sql`)

- **Search cost limits.** `image_search_rate_check()`: per-IP, then per-user, then `img:global`; `embed_query_rate_check()`: per-IP, then `global`. A refused call stops before the shared counter. Same signatures, grants (service_role only) and defaults.
- **`search_products(query, match_count)`** passes `least(greatest(coalesce(match_count, 60), 1), 200)`.
- **`match_rfq_vendors`**: EXECUTE revoked from public/anon/authenticated (service_role and the owner keep it; `admin.lead_alert_fanout()` is owner-run).
- **`log_engagement_event`**: fields cut (session 64, query 200, CTA 60); `admin.engagement_rate_ok(key, limit, window)` (fixed window in `embed_query_rate_limit`, pruned nightly with it) with keys `eng:user:<uid>`, else `eng:ip:<cf-connecting-ip, or the leftmost x-forwarded-for, from request.headers>`, else `eng:sess:<session>`, else `eng:anon` (3,000); 300 per 600 s. Signed-out events without `cf-connecting-ip` also count toward `eng:vendor:<seller>`, 2,000 per 600 s (a client can prefix x-forwarded-for and rotate session ids); a drop there upserts `admin.engagement_event_failures` (`error_code` ceiling, `constraint_name` seller:<id>, per hour). Since `20261019110000`: IPv6 keys are the /64 (since `20261019120000`: an IPv4-in-IPv6 address keys on its IPv4 address, and a forwarded-for value keys as `eng:xff:<value>`, apart from Cloudflare's `eng:ip:<address>`); Cloudflare-addressed signed-out events had their own ceiling `eng:vendor-cf:<seller>` (10,000 per 600 s), removed by `20261019130000` and restored by `20261020100000` (Mitra); since `20261020100000` a `product_view` / `profile_view` also takes `eng:once:<caller key>:<event>:<listing for product_view, seller for profile_view>` (1 per 60 s; since `20261020110000` a store view ignores any listing id and a product_view without a listing is not counted), so one visitor's repeat views count once a minute; the seller must exist in `vendor_profiles` first; the record keeps event type / source only from the allowed lists.
- **Requirement deadline.** `rfqs.expires_at` (null on direct requests). `trg_rfqs_deadline` (BEFORE INSERT OR UPDATE OF expires_at): insert sets now() + 7 days for an open requirement (the browser's value is ignored); an `authenticated`, non-admin update is reverted unless `cosora.rfq_extend` is on. `extend_rfq_deadline(rfq)` (authenticated): the buyer's own, active, not removed, open, a day or less left → now() + 7 days. `enforce_quote_rfq_open()` refuses a new quote past it (an existing quote's edits and status changes are unaffected); `match_vendor_rfqs()` leaves it out; the app's lead query filters `expires_at > now`. Partial index `rfqs_open_expires_idx`.
- **`top_vendors(p_limit)`** (anon, authenticated; SECURITY INVOKER, so row policies and column grants apply): sellers with a brand name and a live listing, `plan_expires_at > now()` first, then rating, review count, id; the first live listing's (created_at, id) first picture; 1 to 12 rows.
- **App.** `useChatThread`: `CHAT_PAGE_SIZE` 40, `hasOlder` / `loadingOlder` / `loadOlder()` (cursor `created_at.lt."…" or (created_at.eq."…" and id.lt.…)`, limit 41), `mergeMessages` (by id, ordered by created_at then id); subscribes first (waits up to 5 s for SUBSCRIBED), then reads the newest page; on the `system` "postgres_changes ok" event reads it again. ChatThread scrolls to the end only when the newest message changes, restores the offset after an older page (`useLayoutEffect` on the oldest id), loads at `scrollTop < 120`. `setQuoteStatusDb(id, "accepted", terms)` adds `eq`/`is` on currency, price_per_unit, moq, lead_time, sampling_cost, sample_timeline and `select("id")`; no row → `QuoteChangedError`. `StoreSync` calls `queryClient.resetQueries()` when the signed-in account changes away from a previous one.

## Buyer sign-up: the record, the steps, the gate and the back button (2026-11-14; branch `buyer-signup/fixes`, not live)

The buyer sign-up audit of 2026-11-13 (items 1–15). Plan and findings: `subscription-session/SESSION-CONTEXT.md`.

- **Database** (local stack; production needs Mitra's yes, in this order):
  - `20261114100000_buyer_signup_record.sql`: `buyer_profiles.buyer_role` (check: brand_owner, sourcing_manager,
    merchandiser, designer, buying_house, retail_chain; `src/data/buyerRoles.ts` mirrors it); `profiles.terms_version` /
    `terms_accepted_at` (SELECT to authenticated only); `public.terms_acceptances` (own-row SELECT, no browser writes);
    `buyer_terms_version()` = `'2026-11-v1'`; `accept_buyer_terms(p_version)` (definer: refuses no caller, a deleted
    account, `stale_terms`; inserts the acceptance, source `reaccept` when already onboarded, and sets the three profile
    columns); `admin.profiles_signup_owned()` / `trg_profiles_signup_owned` (a browser insert gets no Terms record, a
    browser update may not change it); switch `buyer_signup_required` (off).
  - `20261114100100_buyer_field_checks.sql`: `trg_buyer_profiles_field_checks` and `trg_profiles_field_checks`, for
    `current_user` anon/authenticated and new or changed values only, 23514 with the constraint names
    `buyer_profiles_{display_name,company,postal_code,gstin,pan}_valid`, `buyer_profiles_gstin_matches_pan`,
    `profiles_{full_name,email}_valid`. Names are trimmed and spaces-only becomes NULL; the pincode rule applies when
    `coalesce(country_code, 'IN') = 'IN'` (the country trigger runs first, by name).
  - `20261114100200_real_seller_rule.sql`: `admin.is_real_seller(p)` (no browser grant); `account_deletion_blocker`'s
    vendor arm and `anonymize_account` (which now deletes a bare `vendor_profiles` row before scrubbing). Guards pin the
    bodies of `20260923213225` and `20260923200739`.
  - `20261114100300_staff_email_verified.sql`: `admin_email_verified(ids)` (super_admin, support, manager, vendor_ops);
    `admin_support_get()` gains `requester.email_verified` and `has_store` = `is_real_seller`. Guard pins `20261016120000`.
  - After the app is live: `20261114100600_profiles_signup_guard.sql` (the same trigger also refuses a browser's change of
    `onboarded`, and a browser insert starts unfinished; guard pins the `100000` body). After both apps are live and the
    bundles checked: `20261114100500_profiles_signed_out_columns.sql` (revokes SELECT on account_status, onboarded,
    active_role, created_at, terms_version, terms_accepted_at from anon).
- **Signed-out readers of those columns** (inventory 2026-11-14, buyer, Cosora-Admin and cosora-blogs): only `callGate()`
  (`src/lib/queries/calls.ts`, account_status, via `useContactGate` on store and product pages) ran signed out; it now
  returns no block for a visitor without reading. Signed in: `lib/auth/profileRead.ts` (AuthContext, the code screen),
  `dataExport.ts`, `profile.ts` (created_at), `callGate` for members, Cosora-Admin's account and chat readers. No view
  reads them; the one policy that does (`messages_insert`) only matters to a signed-in sender; no visitor-callable
  invoker function reads them.
- **App**:
  - `SignupStep` decides once on arrival from `useAuth().profile` (now with `terms_version`): no session → `/auth/login`;
    onboarded with a Terms record → Home (Seller Home for the seller side); onboarded without one → `/auth/terms` only.
    `lib/signupDone.ts` (a per-tab note) is gone.
  - Terms: `acceptBuyerTerms()` (`BUYER_TERMS_VERSION`), `refreshProfile()`, then `finishAuthFlow(navigate,
    "/auth/welcome")`. The card renders `src/data/terms.ts` through `<TermsClauses compact>`; `/terms` renders the same.
    `finishOnboarding()` is removed from AuthContext.
  - Sub-role: a `radiogroup`, prefilled by `fetchBuyerRole()`, saved by `saveBuyerRole()` only when changed. Edit
    Profile: `ProfileData.buyerRole` in `SAVED_FIELDS`.
  - Account Information: `useProfileFull()` → `accountInfoFrom()` is the baseline; `saveAccountInfo(uid, before, after)`
    writes `accountInfoChanges()` only (name also to `display_name`; postal_code, city and state together).
    `lookupPincode()` (`lib/reverseGeocode.ts`) rounds to 2 decimals, checks `res.ok` and `countryCode === "IN"`.
  - `preferencesStore`: `sync` {status, userId}; `writesBlocked()` while signed in and not ready; `readAccount()` checks
    the read's error; `setCategories()` is async (reverts on a refusal); `usePreferencesSync(user, authLoading)` counts
    "store not told about this account yet" as loading. For You: error → Retry screen; loading with no completed first run
    → a loading screen. Interest Preference: the picker is a disabled fieldset until ready.
  - `BuyerSignupGate` (inside `BuyerShell`): `useFeatureFlag("buyer_signup_required")`, then `useSellerRegistration()`;
    exempt: seller side, registered/exempt/pending, read error, `/help*`, `/profile/help*`, `/report-fraud`, `/feedback`.
  - `useStepBack(fallback)`: `navigate(-1)` unless `location.key === "default"`, then `navigate(fallback, { replace })`.
    Register: `?step=2` via `useSearchParams` (push), Back = `navigate(-1)`.
  - Sign-in files (Phase C): `readProfileRow()` (retries 0.5 s and 1 s, never for 503/520, which postgrest-js already
    retries after 1, 2 and 4 s); AuthContext `profileError` (latest read wins, `readSeq`); AuthCallback and OtpVerify show
    Retry / Sign out. `lib/authHistory.ts`: Login and Register read `history.state.idx` on arrival (Login passes it to
    Register in link state) and `markAuthStart()` stores it in sessionStorage `cosora.authStart` when the code is sent;
    `finishAuthFlow()` takes the mark (≤ 2 h old), leaves `{ at, dest }` in sessionStorage `cosora.authFinishing`,
    `history.go(mark - now)`, waits for `popstate` (5 s cap; not after `pagehide`), then navigates to `dest` unless the
    page it landed on already did: Login and Register call `takeAuthLanding()` on arrival (valid 10 s), which is what
    lands a rewind to an entry of an earlier page load (after a reload the browser loads that entry afresh). OtpVerify: a new account's next step replaces the code screen (Register buyer → Sub-role, Register seller →
    `/onboarding` with the mark cleared, Login → role selection); a returning one finishes the flow. Login and OtpVerify
    send an account that is already signed in on arrival to its place. `cleanPhoneDigits()` drops a written country code
    (exactly code + a full number, or code + 0 + number) and leading zeros; the phone inputs have no `maxLength`.

## Seller Home high-priority fixes (2026-11-16; branch `seller-home/fixes`, not live)

The audit's nine High items outside sections A–C. Plan, rulings and review:
`documentation/seller-home-high-fixes-plan-2026-11-16.md`.

- **Before applying on production:** read `pg_get_functiondef()` of `enforce_quote_rfq_open`, `match_vendor_rfqs`,
  `ad_apply_decision`, `approve_ad_campaign`, `resume_ad_campaign` and `sweep_ad_schedules` there and compare each with
  what the migration replaces (written against the local copy; a later SQL-editor change would be undone), and confirm
  `authenticated` can't execute `ad_apply_decision`.
- **Release order.** Migrations `20261116110000`, `110100`, `110200`, `110300` (after the A–C ones, `100000`–`100400`);
  then deploy `razorpay-verify-payment` and `razorpay-webhook` (they call `ad_order_fulfil`, so the migration goes
  first; `_shared/adPublish.ts` ships with them); then the buyer app and Cosora-Admin (branch
  `seller-home/high-fixes`). The admin app reads no new column, so it doesn't depend on the order.
- **Quotes** (`20261116110000`). `trg_quotes_accepting_rfq` is `before insert or update` with no column list.
  `enforce_quote_rfq_open()` returns early on an update only when `to_jsonb(new) - 'status' - 'updated_at'` equals the
  old row's and the status isn't being moved by the quote's own seller (`auth.uid() = old.vendor_id`; the function is
  a definer, so `current_user` can't tell). The app's own save is an upsert, whose INSERT half was already checked;
  the hole was a plain PATCH.
- **Lead ranking** (`20261116110100`). `admin.rfq_fit_set(vendor, rfq ids)` is one SQL query: the seller's
  capabilities, location history and capacity read once; `mine` = the values its live listings carry per matched
  question (each listing's attributes spread out once, "colours" also under "colors", plus fabric, gsm, pattern and
  sizes); answers joined to `attribute_definitions` and to `mine`, with `admin.fit_values()`'s rule inline; weights
  summed in the answers' own order (`sum(w order by ord)`) so the floating-point totals equal the old loop's;
  a category's family and unit worked out once per category. `match_vendor_rfqs` reads the seller's blocks and the
  open category once, computes similarity in the pool, and joins the fit. The harness makes 5,000 requirements and
  ten sellers (one with 121 listings) and compares rows, scores and order with the old function kept in `pg_temp`.
- **Paid ad orders** (`20261116110200`, `_shared/adPublish.ts`). `publishOrder()` reads the waiting order, asks
  `adReach`, builds the rows, and calls `ad_order_fulfil`, which locks the order row, refuses unknown keys and rows
  for another seller, marks it paid and inserts the campaigns. Answers: published; `already`; `retry` (nothing
  written: a 5xx, a 401/403/404, a failed fetch, or the plan couldn't be read); `blocked` + `refundFlagged` (one PATCH
  from `created` to `refund_review`), with `reason` "plan" or "refused" (`ad_order_fulfil` answered 400, 409 or 422:
  the same rows would be refused again). The page's words for each answer are `src/lib/adPaymentOutcome.ts`. `payments.ts` asks up to
  three times while the answer is retry. The caller on the free and demo paths is still read from the token the
  gateway verified (`vendorIdFromJwt`): asking Auth again is one of the October fixes left out.
- **Ad days** (`20261116110300`). Approval: `ends_at = now() + (ends_at - starts_at)`, `starts_at = now()` when the
  window has begun; seals are granted to the new end. `ad_apply_decision()` sets `paused_at = coalesce(paused_at,
  now())` on a paused status and clears it otherwise. Resume: `ends_at += greatest(0, now() - greatest(paused_at,
  starts_at))` unless the placement carries a seal, then the usual status decision (a refusal undoes the update with
  the call). Sweep: a paused campaign past `ends_at` is ended only when `paused_at` is null, at or after `ends_at`,
  or the campaign is a seal. Campaigns paused at release take `paused_at` from `admin.ad_review_log`.
  `trg_ads_paused_at` nulls a browser's value on a new draft. The app mirrors the rule in `holdsDays()`
  (`src/lib/campaignRunState.ts`), which is checked before "Finished".
- **Edit and resubmit** (`src/components/vendor/EditCampaignDialog.tsx`). `fetchCampaignForEdit()` reads the seller's
  campaign only while it is `changes_requested`, with the promoted listing's pictures; `saveAndResubmitCampaign()`
  updates the changed columns (filtered on the status, asking for the row back) and calls `resubmit_ad_campaign()`.
  Categories and states can be switched on and off (states within `adStateAllowance`); cities and countries only off.
- **Small ones.** `AdvertisementSlideshow` replaces its history entry on the way to `/advertisements`.
  `createProductVideo()` converts the cover first (`coverForUpload()`), tracks what it uploaded and removes it on any
  later failure (a Bunny video has no row to delete it by; `bunny-reconcile` lists those). `UploadCatalogue` has no
  visibility state. `ChatThread` takes the name and picture from `useChatThread()` (`otherName`, `otherAvatar`) and
  shows "User" until they arrive.
- **Harness note.** In one SQL statement a query doesn't see what a function it calls has just written
  (`if f(x) <> 'a' or (select col from t ...)` reads the old row): call, then read, in two statements.

## Seller Home fixes (2026-11-16; branch `seller-home/fixes`, not live)

The Seller Home audit of 2026-11-15, sections A–C (SH-001…SH-033). Audit `documentation/seller-home-audit-2026-11-15.md`;
plan and every task `documentation/seller-home-fixes-plan-2026-11-16.md`; the calls made while building are the
`Ruling:` lines in the plan's ledger (summarised in `subscription-session/SESSION-CONTEXT.md`).

- **Database** (local stack; production needs Mitra's yes, in this order):
  - `20261116100000_rfqs_select_block_peers.sql`: `public.my_block_peers() returns uuid[]` (definer, stable, empty
    search path; the other side of every open block, either direction; `'{}'` signed out). `rfqs_select`'s block arm
    becomes `not coalesce(buyer_id = any (((select public.my_block_peers()))::uuid[]), false)`: one call per query
    instead of `blocked_with_me()` per row. The `::uuid[]` cast is needed (`uuid = uuid[]` otherwise).
    `scripts/seller-home/rfqs_select_equivalence.sql` compares the live policy with the old rule for six callers (Free,
    Gold, VIP, a seller who blocked a buyer, a seller a buyer blocked, a plain buyer): the same rows.
  - `20261116100100_seller_home_summary.sql`: `public.seller_home_summary() returns jsonb`, SECURITY INVOKER (so
    `rfqs_select` decides which requirements count), authenticated only. Keys: `counts` (total, live, under_review,
    open_leads, direct_requests, enquiries, quotes_sent, quotes_accepted), `profile` (the score's inputs, private phone
    and email through `my_vendor_private()`), `review` (registration_status, contract_signed, documents_pending /
    rejected, products_in_review, premises_in_review), `top_products` (≤ 3 live, by enquiries), `recent_leads` (≤ 3,
    direct first, `quoted`), `recent_chats` (≤ 3; no archived, no cleared-without-newer, no empty; unread from
    `chat_unread_counts()`). Arrays are never null. `scripts/seller-home/summary.sql` checks anon is refused, another
    seller's data isn't returned, the shapes, every count against its own query and the overseas counts for Free,
    Gold and VIP. 24 ms cold, 5.5 ms warm on the local copy.
  - `20261116100200_free_plan_ten_listings.sql`: the Free plan's `limits.product_cap` and `display.products` are 10;
    `admin.resume_free_plan_listings()` runs `admin.apply_product_cap(v, false)` for every seller whose effective plan is
    Free and has paused listings (47 locally), except a seller whose registration is held (pending or sent back: nothing
    of theirs may go live, and that refusal aborted the whole migration in the first version; harness
    `free_resume_skips_held`).
  - `20261116100300_small_fixes.sql`: `chat_unread_counts()` leaves out chats the caller archived
    (`conversation_member_state.archived_at`); `trg_vendor_registrations_notice` (AFTER INSERT on
    `vendor_registrations`) writes `registration_received`: "Your registration is in" for registered, "Waiting for
    Cosora's approval" for pending_review; an error is only a warning. `scripts/seller-home/plan_and_small_fixes.sql`.
  - `20261116100400_live_updates_hub.sql`: switch `live_updates_hub` (off); policy `hub_user_topic` on
    `realtime.messages`, SELECT for authenticated, `extension = 'broadcast'` and `(select realtime.topic()) = 'user:' ||
    (select auth.uid())` and the row's own `topic = (select realtime.topic())` (the documented form lets an account read
    other topics' rows once its session topic is its own; the harness showed it). `admin.hub_send(uuid[], text)`
    (definer) only appends `<profile>:<event>` to the transaction-local setting `cosora.hub_pending`: no write, no
    subtransaction. `admin.hub_flush()` (definer), run by deferred constraint triggers on the same five tables, empties
    it at commit and writes every event in one `insert … select` into `realtime.messages` (realtime.send's shape:
    payload `{id}`, `private`, `extension = 'broadcast'`), for accounts the switch allows, inside one guarded block (a
    warning, never a failed write). One subtransaction per transaction however many sellers a fan-out reaches: the
    first version (`realtime.send` per person inside `hub_send`'s own handler) cost two per seller and overflowed the
    subxid cache (final review). A rolled-back write sends nothing. Nothing on Cosora sets constraints immediate (a
    transaction that did would send a statement's events at its next hub write). Statement-level AFTER triggers with transition tables (one per operation, which
    transition tables require): notifications insert/update/delete → `notifications`; messages insert → `chat` to both
    people; conversation_reads and conversation_member_state insert/update → `chat` to that person; conversations
    update where `status` changed → `chat` to both. All `admin.hub_*` are definer and closed to browser roles (the
    migration's self-check). `scripts/seller-home/hub.sql`: own topic only, one event for 50 rows marked read, a message
    reaches both people, nothing with the switch off.
- **App**:
  - `src/lib/queries/sellerHome.ts` (`fetchSellerHome()`, types, `sellerHomeFrom()`), read by `useVendorDashboard()`;
    `SellerHomeState` (signed out, not a seller, error with Retry, loading); the score has no 0% default.
  - `NextStepCard` (first unmet `profileScoreSignals()`), `GettingStartedCard` (`gettingStartedRows(review)`), alerts card
    by `vendor_entitlements().features.lead_alerts`, `SellerPromoBanner` (`VendorDashboardBanners` when a banner is
    live, else the built-in slides: object-contain over a blurred copy, dots, pause, 6 s, held on hover/focus, none under
    reduced motion, `inert` off screen).
  - `src/lib/sellerRoutes.ts` (`routeSide()`); `DashboardLayout` and `BuyerShell` set the side from it.
    `DashboardLayout` also puts `vendor-theme` on `<body>` and takes `registrationBanner`.
  - `src/lib/realtimeHub.tsx`: `RealtimeHubProvider` (inside the auth and query providers, above the router;
    `supabase.realtime.setAuth()` before joining and on `TOKEN_REFRESHED` / `SIGNED_IN`; `live` false on
    `CHANNEL_ERROR` / `TIMED_OUT` / `CLOSED`), `useHubEvent()`, `useHubLive()`. While live: `useUnreadCount()` is a
    head count (`notifications_unread_idx`, key `["notification_unread", uid]`, 60 s), `useNotifications()` 60 s, and
    `useChatUnread()` re-reads on `chat` (and Seller Home's `["vendor_dashboard", uid]`); their postgres_changes
    channels close.
  - `useFocusLead()` (`/leads?rfq=<id>`: card `id="lead-<id>"`, scrolled into view, form opened unless quoted). A quote,
    an upload and a catalogue invalidate `["vendor_dashboard"]` (a quote also `["quotes","mine"]`).
  - Header search → `/products?q=` (Products reads `q`, focuses its box); sidebar `z-[60]`, overlay `z-[55]`; `TierGate`
    shows "We couldn't check your plan" with Retry on an error.
- **Tests**: `tests/local/seller-home-fixes.spec.ts` (36; the hub tests read the app's own client through the dev
  server, `import("/src/lib/supabase.ts")`, and count websocket `phx_join` frames); `tests/local/registrationForm.ts`
  (the form walker, moved out of `registration-fixes.spec.ts`).

## Cosora-Admin review 2026-11-22: the High batch (LIVE 2026-11-22)

- **Plan autopay and admin actions (AR-H01).** `admin.vendor_has_live_mandate(vendor)` (statuses authenticated / active /
  pending / halted, `ended_at` null) is checked by `admin_subscription_cancel`, `admin_subscription_change_plan` and
  `admin_refund_guarantee_close`, which raise P0001 with hint `autopay_active`. `subscription-autopay` action
  `admin_cancel { vendorId }`: `verifiedUser` (Auth, refuses `must_change_password`), `admin_status_of` super_admin /
  finance_admin, `openMandate` + `retireMandates` (Razorpay cancel, `mandateEvent`), Admin Log `autopay_cancel`
  (`audit_log_action_check` and `admin_audit_record` widened). Cosora-Admin `withAutopayOff(vendor, action)` runs the
  action, on `autopay_active` cancels and runs it once more.
- **Fulfil and price changes (AR-H02).** `subscription_fulfil`'s stale line now reads
  `coalesce(q.credit_rupees, 0) < coalesce(o.credit_rupees, 0)` (patched by anchored text, CRLF-normalised).
- **KYC rows (AR-H03).** `vendor_documents_update` dropped; `vendor_documents_guard_review_columns` refuses a non-admin
  change of `file_url`, `doc_type`, `detail`. `20261122100200` drops `business_docs_owner_update` after the app ships
  `upsert: false` (Storage's upsert needs the update permission).
- **Support take-over (AR-H05).** `admin_support_claim(ticket, take_over boolean)`; the one-argument form calls it with
  false. Event `claimed` carries `took_over_from`.
- **Keywords (AR-H08).** `admin.keyword_breadth_problem(term)`: trimmed lower-case length 3–100, refused when it is a
  substring of any of the 12 ordinary sample messages (the flag-pattern list); `admin_keyword_add` raises 22023,
  hint `too_broad`.
- **Vendors (AR-H09).** `admin_vendor_list(search, onboarding, after_brand, after_id, limit ≤ 100)` (super_admin,
  vendor_ops, support), keyset on `(lower(coalesce(brand_name,'')), id)` with index `vendor_profiles_brand_sort_idx`,
  literal ILIKE on brand / city / GSTIN, account status joined from `profiles`.
- **Listing revisions (AR-H10).** `admin.listing_revs (listing_kind, listing_id, rev, changed_at)`; AFTER triggers
  `trg_*_listing_rev` on products / product_videos / catalogues (content = the row's jsonb minus status, the moderator's
  notes, counters, embeddings and derived text) and on product_images / product_documents (any change). Read with
  `admin_listing_revs(kind, ids ≤ 500)`; decided with `admin_listing_decide(kind, id, from, to, reason, rev)`, SECURITY
  INVOKER, which locks the listing, compares the status (returns `{ok:false,status}`) and the revision (hint
  `changed_since_loaded`), then updates as the caller.
- **Overturned rejections (AR-H11).** `admin.notify_moderation_outcome` sends `<kind>_approved` for under_review or
  rejected → live.
- **Support counts (AR-H12).** `admin_support_counts` filters `status in ('new','open')` (every figure already required
  it), so `support_tickets_queue_idx` applies; Cosora-Admin coalesces realtime refreshes to one per 2 s over
  `["support","list"|"counts"|"ticket"|"priorities"]`.
- **Money modes (AR-H13).** `ad_orders.payment_mode` (live / test / demo / free; existing rows test), set by
  `razorpay-create-order` through `paymentModeForKey`. `admin.payment_entries` gains `payment_mode` (invoices: their own,
  else demo without a payment id, else test) and an `adrefund:` branch. `admin_payments_summary` totals `live`/`free`
  only and returns `test_paise`, `test`, `demo_paise`, `demo` (unverified_* kept as "not live"); `admin_payments_ledger`
  was dropped and re-created with `p_modes text[]`; `admin_report_summary` likewise (Payments = Reports still holds).
- **Credit notes (AR-H14).** `subscription_credit_notes.pdf_path`; `invoice-render` `{ creditNoteId }` →
  `creditNoteModel()` (document.ts: the invoice's frozen parties, the note's own tax split, "Against invoice"),
  `<vendor>/<CN number>.v1.pdf`. Cosora-Admin `CreditNotes`; seller `useInvoiceCreditNotes` / `creditNotePdfLink`.
- **Ad refunds (AR-H15).** `ad_orders` gains `razorpay_payment_id`, `refund_status`, `razorpay_refund_id`,
  `refunded_paise`, `refund_requested_at`, `refunded_at`, `refund_note`; status `refunded`; browsers lose
  insert/update/delete grants; `trg_admin_audit` added. `ad_order_refund_claim(order, amount, note)` (service role,
  lock, paid or refund_review, one refund, amount ≤ order) and `ad_order_refund_record(order, payment, refund, status,
  amount)` (processed → refunded + seller notice). `admin-refund-payment` `{ adOrderId, amountPaise?, note? }` finds the
  captured payment with `GET /v1/orders/{id}/payments`. `subscription_refund_event` falls back to ad orders by refund id.
  `trg_advertisements_paid_stopped` sets a paid order to `refund_review` when an admin rejects or suspends its campaign;
  `admin_ad_order_resolve(order, note)` puts it back to paid.
- **Cosora-Admin dialogs (AR-H16, AR-M06).** `Modal` tracks typed changes (`onInput`/`onChange`), asks before a
  backdrop click, Esc, its close button or Back closes it; pushes its own history entry (the router's state kept) so
  Back closes it, popped on close on the next tick (StrictMode-safe); `beforeunload` while dirty; `aria-labelledby`,
  focus moved in and returned, body scroll locked.
- **Smaller fixes.** Blog publish time `istInputFromIso` / `isoFromIstInput` (AR-H04); `useDebounced` and
  `keepPreviousData` on Chats and the Subscriptions worklist (AR-H17); `grid-cols-1` base on the ticket and carousel
  grids (AR-H18); `admin-staff` / `admin-invite` / `admin-refund-payment` confirm the caller with `/auth/v1/user` (AR-H06).

## Cosora-Admin review 2026-11-22: Medium batch 1 (LIVE 2026-11-22)

- **Address state (M04).** `useUrlState(key, fallback, allowed?)` and `useUrlFilters(defaults, prefix?)` in Cosora-Admin
  write with `setSearchParams(…, { replace: true, state: history.state.usr })`. Filter fields are read back by their
  default's type (text, number or null, boolean "1"/"0"). Pages with a debounced search keep the APPLIED filters in the
  address and seed the box's draft from it. Key names per page: `tab`, `q`, `filter`, `view`, `sort`, `range`, `status`;
  the ad review queue `queue` and manual work `manual`, Admin Log activity `viewer` / `kind`.
- **Back (M05).** `BackLink` reads `history.state.idx` once per render; in-app it calls `navigate(-1)` (modifier clicks
  open the fallback), otherwise it is a plain link to the list. Sign-in: `Guard` passes path + query + hash in
  `state.from`, `Login` sends a signed-in session to `safeReturnPath(from)` (same-site paths only, never the sign-in pages).
- **Sign-out (M02).** `AdminSessionProvider` calls `queryClient.clear()` on sign-out and whenever the signed-in user id
  changes from one account to another (not on the first load).
- **Contrast (M07).** `text-ink-ghost` is decoration only; meaningful empty values use `ink-faint`. Dark `ink-muted`
  180 180 190, dark `ink-faint` 146 146 158 (at least 4.5:1 on every dark surface up to rgb(40 40 46)).
- **Geography (M09).** `admin_vendor_location_counts()` (super_admin, vendor_ops, support) returns `jsonb` of
  `{city, state, n}` groups; `aggregate()` takes `count` per row.
- **Trending hide (M11).** `admin_search_trend_hide` deletes the term's rows (`admin.search_term_norm(label)`) from the
  latest run; `trg_search_trend_items_snapshot` (AFTER DELETE, per statement) calls `site_config_queue_snapshot()`.
  Unhide still runs `admin.search_trends_refresh('unhide')`.
- **Queues (M12, M13).** `afterCursor(cursor, sort)` builds the `or` filter (`gt`/`lt` on created_at, then id);
  `nextCursor` and `mergeQueuePages` in `lib/queuePaging.ts`. Indexes `products_status_created_idx`,
  `product_videos_status_created_idx`, `catalogues_status_created_idx` on (status, created_at, id).
- **Approved photos (M14).** Cursor `at` is `reviewed_at`, or "" past the stamped rows; the "" phase pages
  `reviewed_at is null` by id.
- **Stale decisions (M15, M16).** `admin.premises_photo_decide(photo, approve, reason, check, from)` and
  `admin.vendor_document_decide(doc, verified, reason, check, seen_reviewed_at)` lock the row and compare; the public
  three-argument forms pass `check = false`, the new four-argument forms `true`. `admin.review_report_decide(…, ids)`
  takes an advisory lock per review, dismisses only `ids`, and a removal closes all; the five-argument public form passes
  the ids (empty means none seen, so refused). `admin_review_reports_list(status, before_at, before_id, limit ≤ 200)`.
- **My vendors (M17).** `admin_am_vendors` computes unread per vendor inside `picked`, filters `am_serves` there, orders
  unread desc, last message desc, brand, then `limit 500`.
- **Chat thread (M18, M19).** File links: one `useQueries` entry per 100 paths, keyed by (conversation, first path,
  length, last path). Thread: `staleTime` 60 s with focus refetch. Participants: profiles, emails and vendor names 100 ids
  per request. `admin_conversation_review_page(status, before_at, before_id, limit)` orders by `sort_at`
  (`coalesce(reviewed_at, created_at)` on closed tabs, `created_at` on pending) and id.
- **Failed refunds (M21).** `billing_incidents_kind_check` adds `refund_failed`; `billing_incident_open` titles it "A
  refund failed"; `subscription_refund_event`'s failed branch opens it with `invoice_id`, `refund_id`, `amount_paise`,
  `guarantee_request_id`, `guarantee_closed`.
- **System Health (M10).** `expectedGapMinutes(schedule)`: every minute → 10; `*/N` → 2N (min 10); hourly → 120; listed
  hours → 2 × 1440 / count; daily → 2880; day-of-week → 2 weeks; day-of-month → 2 months. Only active jobs are late.

## Cosora-Admin review 2026-11-22: Medium batch 2 (LIVE 2026-11-22)

- **Customers (M28).** `admin.customer_summary_meta` gains `last_attempt_at`, `last_error`. `admin.customer_summary_rebuild()`
  takes `pg_try_advisory_xact_lock(hashtext('admin_customer_refresh'))`, refreshes concurrently and records success or the
  error; job `customer-summary-refresh` `*/10 * * * *`. `admin_customer_refresh()` is STABLE and returns
  `{refreshed:false, refreshed_at, reason:'scheduled', last_attempt_at, last_error, every_minutes:10}`. The page warns when
  the last rebuild failed or the data is more than 30 minutes old.
- **Admin Log actors (M29).** Recursive CTE over `audit_log_actor_idx` (one probe per actor), newest row per actor for
  name and role; `entries` is null (unused).
- **Account search (M25).** `profiles_full_name_trgm_idx`, `profiles_email_trgm_idx` (`extensions.gin_trgm_ops`); the page
  debounces 300 ms and keeps the term in `?q=`.
- **Requirement queue (M31).** `admin_rfq_submissions_page(state, after_at, after_id, limit ≤ 200)`: `sort_at` is
  `created_at` while pending (ascending), else `coalesce(reviewed_at, created_at)` (descending); index
  `rfq_submissions_state_created_idx`.
- **Certificates (M36).** `fetchCertificatePage(status, cursor)` (open statuses oldest first, finished newest first, by
  purchased_at, id), `fetchCertificateCounts()` (head counts per status), `fetchOpenCertificateVendors()` (vendor ids of
  processing + printed). Index `certificate_orders_status_purchased_idx`.
- **Ads (M23).** Ads and the review queue use `lib/queuePaging.ts` (newest / oldest first). Ads Monitoring reads every
  row through `readAllPages`; `todayWindow` / `monthWindow` are India-time; `bookedBetween` counts live and free orders.
- **Unsaved edits (M24).** `useUnsavedChanges(dirty)`: `beforeunload`; a capture-phase click listener asks before an
  in-app link; a guard history entry (`cosoraUnsaved` marker) makes Back ask; removed (deferred `history.back()`) when
  the edit is saved or reset.
- **Identity (M27).** `ADMIN_REFUSED_EVENT` from the QueryCache's `onError` on a refusal; the provider re-reads
  `admin_whoami` quietly on it, on focus and every 60 s (at most every 5 s), keeping the same object when nothing changed.
- **Sign-in log (M30).** `admin_audit_session('sign_in')` after `updateUser` on /reset-password and after
  `setOwnPassword`'s re-sign-in.
- **Support settings (M33).** The Rollout and Hours panels reset from saved values only when their JSON changes.
- **UI (M34–M41).** `refreshMoney(qc)`; plan dialogs read `limits.product_cap`; `Tabs` measures its scroll edges
  (ResizeObserver) and scrolls the open tab into view; `Explainer` (`<details>`, open at ≥ 640 px); `RoleLink`;
  `ownStorageUrl` (origin of `VITE_SUPABASE_URL`, `/storage/v1/object/public/` or `/storage/v1/render/image/public/`).

## Cosora-Admin review 2026-11-22: Medium batch 3 (LIVE 2026-11-22)

- **Videos (M42).** `trg_product_videos_live_requirements` (BEFORE UPDATE OF status): moving to live needs `video_url`
  or `bunny_video_id`, and `duration_seconds` ≤ 60 (null passes); 22023 with the reason. `approve_vendor_videos_bulk`
  filters on the same.
- **Live Activity (M44).** The old body moved by anchored text to `admin.live_activity_compute(int)`;
  `public.admin_live_activity` (now VOLATILE) returns `admin.live_activity_cache.payload` when under 30 s old, else takes
  `pg_try_advisory_xact_lock('admin_live_activity:<minutes>')`, recomputes and upserts; without the lock it returns the
  last payload.
- **Feature switches (M46).** Five-argument `admin_feature_flag_set` locks the row, compares `updated_at` with the
  loaded value (hint `changed_since_loaded`) and calls the four-argument form.
- **Admin site headers (M45).** `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'
  fonts.googleapis.com; font-src 'self' data: fonts.gstatic.com; img-src/media-src 'self' data:/blob: https:;
  connect-src 'self' *.supabase.co (https, wss) api.pwnedpasswords.com tile.openstreetmap.org; worker-src 'self' blob:;
  frame-src 'none'; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self';
  upgrade-insecure-requests`, plus X-Robots-Tag, HSTS, COOP same-origin-allow-popups (signed links open in new tabs).

## Cosora-Admin review 2026-11-23: Low batch 1 (LIVE 2026-11-23)

- **Patches.** The migration patches `admin_vendor_registration_decide`, `admin.vendor_document_decide`,
  `resume_ad_campaign`, `blog_blocks_valid` and `admin_blog_settings_save` by anchored text (`pg_temp.patch_fn`, CRLF
  normalised, exactly one anchor or the migration fails; an already-applied patch is skipped).
- **Overseas (L03).** On approve: `vendor_registrations.country_code <> 'IN'` and any `vendor_documents` of the vendor with
  `reviewed_at is null` → `documents_unreviewed`.
- **Queue (L01).** `dropFromQueue(qc, key, id)` filters the row out of every loaded page; `invalidateQueries({ refetchType:
  'none' })` marks the other tabs stale.
- **Incidents (L12).** Keyset (created_at, id) desc, limit ≤ 200; the panel reads 50 a page.
- **Blog links (L18).** `blog_href_ok(href)`: `^(https?://…|/path|/|mailto:…|tel:+digits|#anchor)$`; `//host` is refused.
- **Blog pictures (L19).** `admin_blog_unused_images(paths)` returns the `blog/…` paths no post (hero, thumbnail, share
  image, image blocks) and not the blog hero uses; the editor removes the ones it held but no longer keeps, after a save
  or a cancel.
- **Routes (L20).** `COSORA_ROUTES` from textile-spark-net's App.tsx; `isKnownCosoraRoute()` matches `:param` as one
  segment and ignores query, hash and a trailing slash. A warning, not a refusal.

## Cosora-Admin review 2026-11-23: Low batch 2 (LIVE 2026-11-23)

- **Embedding usage (L39).** `admin_embedding_usage(p_days)` reads `pgmq.a_embedding_jobs` where `archived_at` is within the
  last 1–90 India days (its `archived_at` index), grouped by India day and `message->>'table'`; cost estimated as
  characters / 4 / 1e6 × $0.02. The old view grouped the whole archive and had no reader; it is dropped.
- **CSP reports (L40).** `admin_csp_violations(p_limit)` reads `csp_violations` (written by `csp_report_ingest` from
  `/api/csp-report`; the buyer site's policy is report-only) by `last_seen` desc, at most 500.
- **Tabs (L36).** One tab stop; arrows, Home and End select and focus the neighbour. Six pages remount the strip while a
  tab loads, so the "focus the new tab" intent is a module variable that a remount reads within 5 s.
- **Queue page (L34).** `QUEUE_PAGE` is 15 when `(max-width: 640px)` matches at load, 50 otherwise; keyset paging takes any size.
- **Tap targets (L33).** `@media (pointer: coarse)`: min 24 px on buttons, tabs, selects, summaries, checkboxes, radios, and
  `a:not(p a, li a)` as inline-flex.

## Cosora-Admin review 2026-11-23: Low batch 3 (LIVE 2026-11-23)

- **Bulk imports (L41).** `admin_vendor_import_batches(vendor, limit ≤ 100)`: `product_import_batches` newest first, the
  first 20 row errors of each (`errors` is `[{row, error}]`). super_admin, vendor_ops, support.
- **Contact reveals (L41).** `admin_contact_reveals(profile, limit ≤ 200)`: `theirs_by` (someone revealed this account's
  number) and `by_them` (it revealed someone's), from `admin.vendor_contact_reveals` (one row per caller and seller, the
  latest) and `admin.buyer_contact_reveals` (every reveal); named by brand, else full name. The roles of
  `admin_vendor_private()`. New index `vendor_contact_reveals_vendor_time_idx (vendor_id, revealed_at desc)`.
- **Confirmations (L51).** `ConfirmProvider` (inside the router in App.tsx) renders one `Modal`; `ask()` resolves false
  on Cancel, Esc, the backdrop or Back, and a second `ask()` answers the first false. The Modal now focuses
  `[data-autofocus]` first (React's `autoFocus` sets no attribute, and the Modal's focus took it away).
- **Lead links (L43).** `?lead=` (or the older `?open=`) is read in an effect, removed with `replace`, then the dialog
  opens, so the Modal's history entry is pushed over the cleaned address.
- **Tables (L44, L52).** `Table` measures its scroller (ResizeObserver on it and the table) and shows the cue while
  `scrollLeft + clientWidth < scrollWidth`; `fit` removes `min-w-[640px]`.

## Company disclosure and marketing consent (2026-11-24; LIVE)

Plan: `documentation/company-disclosure-plan-2026-11-24.md`. Migration `20261124100000_company_disclosure_marketing_consent.sql`,
applied with the CLI (not in the ledger). Cosora is a brand of Fearce Textiles Private Limited; Meta's WhatsApp review
checks the brand against the company, so every page says it the same way.

- **One copy of the facts.** `src/lib/company.ts` (`COMPANY`, `COMPANY_COPYRIGHT`, `COMPANY_REGISTRATION_LINE`,
  `COMPANY_OWNERSHIP_LINE`, `COMPANY_WHATSAPP_URL`). The Journal keeps the same values in `cosora-blogs/src/lib/site.ts`
  (and its Organization JSON-LD); the support email and phone are also `support_settings` rows. Never retype one.
- **`<LegalFooter>`** on every public page; `/contact`, `/refund-policy` and `/grievance` are public routes (in
  `vercel.json`, the sitemap and `llms.txt`).
- **Legal texts are data files rendered in English** in every language: `src/data/privacyPolicy.ts`,
  `src/data/refundPolicy.ts`, `src/data/terms.ts`. They carry `data-no-translate`, and the i18n check skips them
  (`SKIP_FILES`). `[PLACEHOLDER: …]` is highlighted on the page until the value exists.
- **Buyer Terms v3** (`buyer_terms_version()` → `2026-11-v3`): names the company, adds the Communications clause, and
  drops the personal Gmail that clause 15 published.
- **Marketing consent is separate from `contact_consent`** (consent to service messages):
  - `public.marketing_consent` (per account and channel; the owner reads its own rows, `marketing_consent_select`) and
    `admin.marketing_consent_log` (every change, the words shown and the source: signup, checkout, settings).
  - Written only by `set_marketing_consent()`; read by `my_marketing_consent()`. The server takes the address and the
    wording itself (`admin.marketing_consent_wording()`).
  - `<MarketingOptIn>` (unticked; on the buyer Terms step, seller onboarding, plan checkout and both ad checkouts) never
    withdraws a yes; `<MarketingConsentSwitches>` (Profile › Notifications, seller Settings) does, saved at once.
  - A deleted account's consent goes (`trg_profiles_marketing_consent_off_when_deleted`); the log keeps no address.
  - Nothing sends marketing yet. A sender must read `marketing_consent` and honour WhatsApp "Stop promotions" / STOP and
    an email unsubscribe link, none of which is built.
- The data export (v4) includes `marketing_consent`.

## Sample sellers (2026-11-24; LIVE, remove before launch)

`documentation/sample-listings-2026-11-24.md`; migration `20261124120000_sample_listings_guard.sql`. 28 sample stores,
one per main category, 10 listings each, with openly licensed photos (Wikimedia Commons, credited per listing,
`scripts/samples/photo-sources.json`).

- **Since 2026-12-03 no guard trigger is left** (`20261202130000` dropped the chat and requirement ones,
  `20261203090000` the review ones): the next bullet is how it was built.
- **The guard is in the database.** `admin.sample_vendors` lists them; `public.is_sample_vendor(id)` and
  `public.sample_vendor_ids()` answer anyone. `admin.refuse_sample_contact()` refuses a chat
  (`trg_conversations_no_sample`), a requirement sent to one (`trg_rfqs_no_sample`) and a review of one or its listings
  (`trg_reviews_no_sample`, `trg_product_reviews_no_sample`). They have no phone, WhatsApp, GSTIN or badge, and their auth
  accounts are banned.
- **The app** reads the ids once per visit (`src/lib/samples.ts`: `useSampleVendorIds()`, `useIsSampleVendor()`).
  `SAMPLES_LABELLED` is **false** since 2026-11-24 (Mitra: testers see the site as a customer would): the "(Sample)" names,
  notices and tags are off; the contact guard is not. `useCallVendor()` dials nothing for a sample seller.
- Rows come from `scripts/samples/seed-sample-listings.sql` (generated: edit `scripts/samples/` and rebuild, never the
  SQL). **`scripts/samples/remove-sample-listings.sql` removes every one**, then delete `product-images/<seller>/samples/`
  for the 28 sellers it lists (`todo.md`).

## KYC and signed-agreement files can't be swapped (security audit run-2 F-01, 2026-11-24; LIVE)

Three migrations, applied in order: `20261124130000_business_docs_no_swap.sql`,
`20261124140000_business_docs_pin_referenced.sql`, `20261124150000_kyc_verified_archive.sql`.

- **The hole.** A seller could delete a verified KYC scan (or the agreement's signature) in `business-docs` and upload a
  different file at the same path: the row stayed verified and now named another file. `storage_object_in_use()` had no
  `business-docs` branch, and the owner's insert and delete policies had no in-use check.
- **The fix.**
  - `business_docs_owner_insert` / `business_docs_owner_delete` carry `not storage_object_in_use(bucket_id, name)`, as
    the other four buckets do (applied with `ALTER POLICY`, so the live table never lacked a policy).
  - `storage_object_in_use()` pins any `business-docs` object named by a `vendor_documents` row (verified or not, so a
    file can't change between an admin opening it and verifying it), by any `vendor_contracts` row, or by
    `admin.vendor_documents_archive`.
  - **Verification evidence outlives its row:** deleting or un-verifying a verified `vendor_documents` row first copies it
    to `admin.vendor_documents_archive` (`vendor_documents_guard_verified_delete`), whatever the route. The archive has its
    own key, because a browser insert may reuse a document id.
- Legitimate flows are unchanged: every upload takes a fresh random path (`uploadKycDocument`), and
  `replaceVendorDocuments()` deletes superseded rows before their files, best-effort, so a replaced verified scan simply
  stays in Storage.

## Security audit run-2: F-02 to F-06 (2026-11-25; LIVE)

Migration `20261125100000_audit_run2_fixes.sql` (CLI, after a local rehearsal); `bunny-upload-url` redeployed. Rows in
`securityflags.md`.

- **F-02, Bunny upload slots.** `bunny-upload-url` asks `bunny_upload_slot_claim()` first: a registered seller
  (`seller_registered()`), at most `BUNNY_DAILY_SLOTS` a day and `BUNNY_OPEN_SLOTS` unused at once, counted under a lock per
  seller; `bunny_upload_slot_record()` stores the Bunny video id on the slot. Both are service role only.
- **F-03, image search.** Signed-out callers share half of the hourly budget of 300 (`'img:global:guest'` in
  `image_search_rate_check()`), so a drain without accounts leaves signed-in buyers the other half.
- **F-04, staff writes.** Review deletes are super_admin and support only; category writes super_admin and manager; the
  four tables get `trg_admin_audit`. Staff reads were narrowed later (Low flags, 2026-11-29).
- **F-05, deletion codes.** `account_deletion_channels()` offers WhatsApp only for a number not confirmed by the dummy
  sign-in (`otp-dev-verify` creates accounts on numbers nobody proved).
- **F-06, invoice GSTIN.** `subscription_fulfil()` prints only the seller's saved `vendor_profiles.gstin` (which
  `trg_vendor_profiles_tax_ids` requires to contain the seller's PAN), never what the checkout sent. Every payment path
  fulfils there.

## Home tab strip, carousel and store page (2026-11-25 and 2026-11-28; LIVE)

- **`components/buyer/HomeTabs.tsx`:** 14 px tabs that snap as they slide, edge to edge on a phone; the open tab is
  scrolled into view and a fade marks the side with more; centred where all five fit.
- **New Arrivals carousel** (`EverydayFashionHero.tsx`): no pause button; it advances 3 s after each slide change. Hover
  holds it for a mouse only, and focus doesn't (a tapped dot kept focus on a phone and stopped it).
- **Store page** (`VendorProfile.tsx`): no WhatsApp button (Mitra); Follow, Chat and Call Now are at least 48 px tall
  (`STORE_ACTION`), and a longer Hindi or Gujarati label wraps inside its box.
- **Default store banner on phones** (`StoreHeroBackground.tsx`, `FittedWordmark`): the whole store name as a faint
  wordmark fitted to the width, instead of a first letter that read as a cropped name. Wider screens keep the monogram.

## Speed plan D-1 (2026-11-27/28; LIVE)

Plan and progress: `documentation/speed-build-plan-2026-11-27.md` §5 and §9. Measured with `scripts/perf/page-speed.mjs`
(see "Measuring speed" below).

- **Caching.** `vercel.json`: `/assets/*` `max-age=31536000, immutable`; HTML `max-age=0`. A build plugin in
  `vite.config.ts` adds the Supabase preconnect only when `VITE_SUPABASE_URL` is set (a literal `%VITE_…%` broke CI's
  build).
- **Signed-out public reads through Vercel's edge cache** (4.1). `api/public-data.ts` (region `bom1`) proxies listed
  functions and public tables; `src/lib/publicData.ts` (`proxiedUrl()`, `publicDataFetch()`) sends a signed-out visitor's
  listed reads there. 60 s fresh, 120 s stale (reference tables longer since R-4, below). Private reads are refused.
  `scripts/public-data-check.mjs` covers both lists.
- **Data starts with the app** (4.2, 4.4). `src/lib/routeData.ts` (`prefetchRouteData()`) starts product, store and
  search reads from the address before the page's code arrives, under the page's own query keys.
- **Public data kept between visits** (4.5). `src/lib/queryPersist.ts` dehydrates public query keys only
  (`isPublicQueryKey()`: no ads, no For You, nothing of an account's own) to IndexedDB with React Query's own
  `dehydrate`/`hydrate`.
- **Engagement events in one request** (4.6). Migration `20261127110000`: `log_engagement_events(jsonb)` (SECURITY
  INVOKER, at most 50) runs each event through `log_engagement_event()`, so the counting rules stay in one place. The app
  queues events for 2 s or 25 events (search results: 27 calls → 2).
- **Thumbnails for every live photo** (2.1). Migration `20261127100000`: `trg_product_images_thumbs` and
  `trg_products_thumbs_insert` queue `admin.queue_product_thumb_url()` for a photo added to a live listing and a listing
  inserted live (before, only a change *to* live queued one). Backfilled once (`scripts/perf/thumbs-backfill.sql`).
  `ThumbImg` on the carousel, sponsored rails, New Arrivals rails and store grids.
- **Smaller first script.** framer-motion's engine loads after the first script (`<LazyMotion features={domMax}>`,
  `lib/motionFeatures.ts`; first-script files import `m`); tap-opened buyer dialogs load on first open
  (`LazyModals.tsx`); `errorMessage` no longer pulls the registration validator (`registrationErrors.ts`); recharts
  loads with the first chart (`components/vendor/Recharts.tsx`); the Radix toaster is gone; `TooltipProvider` lives in
  Onboarding only; search results render 24 cards at a time.
- **Warm-up** (1.4): `lazyPage(…, { warm })`, at most three pages per side, after the first page's files and data and
  when idle; never on data saver, slow links or low-memory phones.
- **`/seller`'s YouTube player** loads on the first tap (`components/YouTubeFacade.tsx`).
- **Bundle budget.** `scripts/perf/bundle-budget.mjs` with `scripts/perf/budget.json` is the last step of
  `npm run build`; it fails the build over budget. Lower the budget when a change makes the build smaller.
- **CI.** E2E had run nothing for weeks (runner OS, Node 18, `.env` read at import, local-stack specs, no Supabase
  settings). Since `ed3b6df` it runs on Node 22 / ubuntu-24.04 without a `.env` and skips local-stack specs.

## Performance audit (2026-11-29; LIVE)

`documentation/performance-audit-2026-11-29.md`; prompts in `performance-implementation-prompts-2026-11-29.md`.

- **R-2:** the Journal runs in Mumbai (`cosora-blogs/vercel.json` `"regions": ["bom1"]`; it ran in `iad1`).
- **R-4:** `api/public-data.ts` `cdnCacheControl()`: `categories`, `attribute_definitions`, `pref_category_map` and
  `subscription_plans` get `s-maxage=600, stale-while-revalidate=86400`. Listings, feeds, ads, reviews and stores keep
  60 s / 120 s, so a takedown leaves within about 3 minutes. The payment functions read plan prices themselves.
- **R-3, real visitors' page speed.** Migration `20261129120000_web_vitals.sql`.
  - `src/lib/analytics/webVitals.ts` loads `webVitalsReport.ts` and `web-vitals` after the load event, in production
    builds only. One row per page load goes by `sendBeacon` (tab hidden) to `api/web-vitals.ts`, then to
    `web_vitals_ingest()` with the anon key.
  - The row: route pattern (`routePattern()`, from the SPA rewrites; ids, queries and unknown paths never leave the
    browser), language, signed in or not, form factor, device tier, connection, navigation type, build, and
    LCP/INP/CLS/FCP/TTFB. Nothing identifies a person.
  - The database re-checks every field (no digits in a route, ranges), takes at most 20 rows a call and 2,000 a minute
    site-wide, and keeps 90 days (`web-vitals-prune`, daily 03:27 UTC). Rows are in **`admin.web_vitals`** (column `at`).
  - `admin_web_vitals_summary(days)`: p75 per page and screen size, for super_admin and vendor_ops; Cosora-Admin › System
    Health shows it. Privacy Policy §9 describes it.
  - `scripts/perf/page-speed.mjs` blocks `/api/web-vitals`: a lab load is not a visitor.
- **R-6, Hindi and Gujarati first screens.** `scripts/i18n-coverage-check.mjs --write-core` (`npm run i18n:core`, run by
  the build) writes `src/i18n/hi.core.json` / `gu.core.json` (the strings of the files the first screens can show, ~30 KB
  gzip of ~230) and `src/i18n/core-routes.json`. `main.tsx` awaits `loadCoreCatalog()` on those routes, then loads the
  whole catalogue; every other route waits for the whole catalogue, so no page flashes English. Generated: never edit
  them by hand; `i18n:check` fails when they are stale.
- **R-7, self-hosted fonts.** `scripts/fonts/self-host-fonts.mjs` writes `src/styles/fonts.css` and 18 woff2 files
  (latin + latin-ext) under `src/assets/fonts/`; `main.tsx` imports the CSS. No Google request; the theme's Google
  loader stays for admin-picked fonts that aren't self-hosted.
- **R-9:** the country list and the checkout code left the first script (`countryName()`; `useVendorPlan` /
  `fetchVendorPlan` moved to `lib/queries/vendorPlan.ts`, same query key).
- **Measured, no change:** R-5 (jobs starting together don't slow visitors), R-10 (Vercel's edge runtime would save a
  few hundred ms on misses only), R-11 (seller pages' calls already go out in one parallel burst; repeats are the
  live-updates hub's catch-up). R-8 (WebP thumbnails) replaced by Bunny Optimizer.
- **Blocking time on `/` and `/seller`.** `components/ui/accordion.tsx` is our own (same API and markup, no measuring on
  mount; Radix's collapsible measured every closed answer). Landing's 18 framer-motion elements are CSS (`enter()`, a
  `Reveal` IntersectionObserver). Lower sections and footers have `content-visibility: auto` (not the seller FAQ, which
  specs read by text).
- **Notifications.** Card entrances are CSS; `usePublishedHeight` takes the height from the ResizeObserver entry and
  writes only on change; `useIsMobile` answers from the first render with `matchMedia`.
- **Cosora-Admin:** 42 pages lazy through `page()`, then prefetched one after another when idle (`prefetchPages()`); a
  replaced page file reloads the tab once (`vite:preloadError`, `lib/newDeploy.ts`).
- **Registration uploads nothing uses** (migration `20261129100000_registration_uploads_sweep.sql`; edge function
  `registration-uploads-sweep`, daily 03:53 UTC). `admin.registration_upload_orphans(age, limit)` lists registration
  folders' files older than `age` (the sweep passes 30 days; it refuses less than 7), not pinned by
  `storage_object_in_use()` and not named in any text,
  JSON or text-array column of `public`, `admin` or `auth`. The function brakes above 50, re-checks each folder, deletes
  through the Storage API and records the run (`admin.registration_upload_sweeps`).
- **Load tests** (`documentation/load-test-2026-11-29.md`). `scripts/load/public-read.k6.js` (signed-out reads, to
  Supabase or `TARGET=edge`): 131 req/s at 50 visitors, 0 failures, the database almost idle. Signed in:
  `scripts/load/loadtest-seed.sql` (40 buyers, 20 sellers through `admin.registration_exempt`, requests addressed only to
  test sellers so `lead_alert_fanout` never reaches a real one; the password comes from a setting), `mint-tokens.mjs`,
  `marketplace.k6.js`: 10→50 visitors with real writes, 0 failures. The population was deleted the same night.
- **Unused indexes:** 127 never scanned in three months of test traffic (2.3 MB); nothing dropped (`todo.md`).

## Low security flags (2026-11-29; LIVE)

Plan `documentation/low-flags-plan-2026-11-29.md`; migration `20261129140000_low_flags.sql` (CLI);
`subscription-verify-payment`, `image-search` and `embed-query` redeployed. Mitra's decisions: Admin Log "Mask them",
plan label "Paid plans only", Clarity "Always shown, 'may use'", staff reads "Narrow them now".

- **Staff reads name their roles** on `products`, `product_images`, `product_videos`, `catalogues`, `advertisements`,
  `rfqs`, `quotes` and `calls`: only the roles whose Cosora-Admin section shows them.
- **The Admin Log masks a seller's eight private fields** as `[hidden]` (`admin.audit_mask()` in
  `admin.audit_row_change()`).
- **Server-owned values:** `created_at` on messages, profiles, buyer_profiles and KYC documents
  (`trg_*_created_at`); a review's name is its author's (`admin.review_author_fill()`, `trg_*_reviews_author`);
  requirement and review photo addresses must be this project's Storage (`admin.photo_urls_check()`,
  `trg_rfqs_photo_urls`, `trg_rfq_submissions_photo_urls`, `trg_product_reviews_photo_urls`).
- Also: a manager grants only team roles, never to a former super admin or manager; likes can't move between videos;
  requirement photos are pinned once a requirement names them; `ad_category_benchmarks` answers no signed-out caller;
  carousel picks wait for their start; chat messages are at most 4,000 characters; `business-docs` takes PDFs and
  pictures up to 10 MB; visitors lose the grant on a buyer's PAN, GSTIN, street and pincode; the snapshot triggers call
  their own project.
- Edge functions: `image-search` and `embed-query` log a provider's error text instead of returning it;
  `subscription-verify-payment` answers a paid order only to its own seller.
- App: the store page shows a paid plan's name; the Privacy Policy always carries the Clarity section ("may use").
- Test: `scripts/low-flags/harness.sql` (13 cases; case 1 fails without the migration).

## Image CDN: Bunny pull zone `cosora-img` (2026-11-29/30; LIVE)

Reports: `documentation/image-cdn-pilot-2026-11-29.md`, `documentation/image-cdn-purge-fix-2026-11-30.md`.

- **The zone** `cosora-img` (`https://cosora-img.b-cdn.net`) pulls from the project's public Storage. Optimizer is on
  (WebP, `?width=`, width caps 1600 / 1200 px). Cache slicing, request coalescing, stale-while-updating and
  stale-while-offline are on. **Bunny keeps any copy for one hour at most** (the zone's setting).
- **The app.** `src/lib/imageCdn.ts`: `cdnUrl()` rewrites an allow-listed public Storage address to the zone when shown;
  `originUrl()` turns it back; `installCdnFallback()` retries any failed CDN picture from Supabase, document-wide.
  `<CdnImg>` (`src/components/CdnImg.tsx`) tries CDN → Supabase before its own `onError`; `cdnWidth` asks Optimizer for a
  smaller copy. The allow-list keeps out premises, KYC and contract folders, private buckets and other projects.
  `VITE_IMAGE_CDN=off` turns it all off. The CSP's `img-src` and `media-src` allow the zone and `*.b-cdn.net`.
- **Purging deleted files** (migrations `20261129150000`, `20261129160000`, then `20261130100000`, `20261130110000`):
  - Bunny answers 200 to a purge of one address and doesn't act on it; a whole-zone purge clears every variant in about
    3 s. Supabase's own edge cache serves the old file for 53–62 s after a delete or overwrite.
  - So `trg_image_cdn_purge` on `storage.objects` (any public bucket, delete or replace) only writes
    `admin.image_cdn_purge_queue`, in the delete's transaction. `admin.image_cdn_purge_run()`, every minute, sends **one
    whole-zone purge** for every change at least **2 minutes** old, through pg_net with the Vault key
    `bunny_account_api_key`. Rows go only on Bunny's 204; anything else puts them back. After 60 purges in 24 hours they
    are at least 10 minutes apart. `site-config` and `faq-snapshots` aren't queued. Runs are in `admin.image_cdn_purges`.
  - A deleted picture leaves Bunny 2–3 minutes later. **Never purge single addresses, and never shorten the 2 minutes
    without measuring Supabase's cache again.** Nothing in either app overwrites a served path (every upload takes a new
    name), and it must stay that way.
- Test: `scripts/image-cdn-check.mjs`.

## Video Closeups through Bunny (2026-11-29; LIVE)

- **Playback.** The reel plays its clip through `cosora-img` (byte ranges, `206`), and if that fails tries Supabase once
  before the poster. Posters use `<CdnImg>`; the 48 px reel card asks for a 96 px copy (1.6 KB instead of 9.0 KB).
  `product-videos` is on the CDN allow-list.
- **The Stream library** `cosora-video-closeups`, id **825163**: storage replicated to Singapore, pull zone
  `vz-0977f502-156.b-cdn.net`, 240p–720p, MP4 fallback, originals kept, hotlink protection allowing the buyer site, the
  admin panel and `localhost:8080`. The secrets `BUNNY_API_KEY`, `BUNNY_LIBRARY_ID` and `BUNNY_CDN_HOSTNAME` point at it.
- Checks: `bunny-config-check`, `bunny-reconcile`, and `scripts/bunny-e2e-check.mjs` (17 steps: slot, upload, encode,
  MP4 fallback, 480p, hotlink protection, playback from both origins, the moderation trigger, delete, cleanup).

## Fewer round trips (2026-11-29; LIVE, main 39b000d)

- `fetchCatalogueByIds()` sends its groups of 100 together, and `mapCatalogueRows()` reads categories, plan boosts and
  sellers together; `loadCategories()` keeps its promise, so parallel callers share one read. Search's hydration went
  from six rounds to two.
- Signed-out `search_products` goes through `/api/public-data`. The cold-query retry asks for one more row, so it
  reaches the database instead of the cached answer.
- `vite.config.ts` also preconnects to `cosora-img.b-cdn.net`.

## Production in Mumbai (2026-11-30)

Runbook `documentation/region-move-runbook-2026-11-28.md`; scripts in `scripts/region-move/`.

- **Production is `fjvwzcvaycjbzazcfpkj` (cosora-mumbai, ap-south-1, Postgres 17)** since 07:27 UTC on 2026-11-30.
  Sydney (`vxdhhgdfubqedfpwfyrb`) is **frozen and still running: never migrate it**. `unfreeze.sql` must never run while
  the apps use Mumbai.
- **How it was moved.**
  - **The freeze** (`freeze.sql`): a statement trigger on every public and admin table, on `storage.objects` and on
    `auth.users` INSERT refuses writes from every role, definer functions and the service key included. What did not work:
    `default_transaction_read_only` on `authenticator`, `pgrst.db_pre_request`, revoking on `storage.objects`.
  - Dump and restore, `build-post-restore.py`, `copy-storage.mjs` (files, with their cache setting), `rewrite-ref.sql`
    (old ref → new in 8 columns and 6 functions, self-checking), `cron-apply.sql` (Vault `service_role_key` and
    `blog_revalidate_secret`, the jobs with the new ref, and the Bunny Vault key last).
  - **Compared:** `fingerprint.sql` + `compare-fingerprints.mjs --exact-rows` (schema, rights, row security, policies,
    triggers, row counts), `content-fingerprint.sql` + `compare-content.mjs` (row contents: counts can't see edits),
    `file-fingerprint.sql` (checksum, cache setting, owner), `system-fingerprint.sql` (event triggers, unfilled views,
    jobs, bucket limits, role settings).
- **What a dump loses** (repaired by `20261130120000_region_move_repairs.sql`): event triggers (`ensure_rls`, which turns
  on row security for every new public table) and materialized views' contents (`admin.customer_summary`, whose
  `CONCURRENTLY` refresh fails on a never-filled view while the job reports success; the error is in
  `admin.customer_summary_meta.last_error`). Files lost `max-age=` until re-copied.
- **Secrets** are entered again by hand; values can't be read back. Only Mitra has `OPENAI_API_KEY` and the three
  `RAZORPAY_*` values. Auth settings (site URL, redirects, Google provider, templates, rate limits, OTP and sessions) are
  per project.
- **Webhooks retry.** `subscription-webhook` answers **500** to an event the database couldn't save, leaving it
  unfinished so Razorpay resends it (it answered 200 and lost it until 2026-11-30). `scripts/webhook-retry-check.mjs`.
  Delivery from Razorpay to Mumbai isn't proven yet (`todo.md`).
- A freeze also makes `embed-query` and `image-search` fail open (their limiter can't write), so
  `public.embed_query_rate_limit` was left out of it.
- The CSP, `cosora-blogs/next.config.mjs` and Bunny's origin name the new host. Maintenance scripts that still name the
  old ref are in `todo.md`.

## Phone speed (2026-12-01/02; LIVE 2026-12-02, main 5b5a0ee)

Plan, results and release checks: `documentation/phone-speed-plan-2026-12-01.md`. No database change. Rules in
`claude.md`.

- **One HTML file per route.** `npm run build` = `spa-routes.mjs` → `i18n-coverage-check.mjs --write-core` → `vite build`
  → **`scripts/route-pages.mjs`** → `emit-404.mjs` → `csp-inline-hashes.mjs` → `perf/bundle-budget.mjs`.
  - `scripts/lib/route-table.mjs` reads `App.tsx`: each `<Route path="…" element={…} />` on one line, and each
    `const X = lazyPage(() => import("./pages/X")…`. Keep that shape.
  - For each route it writes `dist/app-pages/<route>.html` with the route pattern (`<meta name="cosora-route">`), the
    page's own files as `modulepreload` (from Vite's manifest), and its first public reads (`<meta name="cosora-early">`).
    `dist/index.html` is Landing's page; `emit-404.mjs` copies the plain app page to `404.html`.
  - `vercel.json`'s rewrites send each route to its file (`npm run routes:sync`; 113 of them), and `/app-pages/` answers
    `X-Robots-Tag: noindex`. Don't restore only an old `vercel.json`: `/index.html` is now Landing.
- **Drawn first screens.** For the 18 routes in `FIRST_SCREENS`, the build renders the real page in Node
  (`src/entry-prerender.tsx`, `renderRoute()`) into `<div id="first-screen">` beside `#root`, with its own CSS inline
  (`scripts/lib/critical-css.mjs`).
  - The inline script in `index.html` adds `no-first-screen` (hiding it) unless the visitor is signed out (no
    `sb-*-auth-token`), English (`cosora.lang`) and on the route it was drawn for.
  - While it shows, `#root` renders unseen beside it; `<FirstScreenGone>` (`src/lib/firstScreen.tsx`) removes it in the
    frame the app's page appears, and the error boundary removes it too. Its fields and buttons ignore the pointer and
    can't be focused; links work.
  - A page in `FIRST_SCREENS` must render in Node: check `typeof window` before using the browser while a module loads
    or a page renders. Data pages draw their loading state. Sign-in, sign-up and account pages are never drawn.
  - `entrancesPlayed()` stops CSS entrances playing twice; `entrance()` / `entrancesOn()` (`src/lib/entrance.ts`) keep
    page content from starting at opacity 0 on the first page.
- **Early reads.** The build records each route's first reads by running `prefetchRouteData()` (`routeData.ts`, with
  `src/lib/reads/home.ts` and `reads/categories.ts`). The inline script starts them; `takeEarly(url)`
  (`src/lib/earlyReads.ts`) hands each answer to the app once, within 15 s. The site settings (`site-config/site.json`)
  start for everyone. Reads through `/api/public-data` start only for signed-out visitors, and only on `cosora.in` or
  `*.vercel.app` (the meta `cosora-early-host` = `any` allows another host for tests). Search's follow-up
  reads are described by `CHAINS` in `route-pages.mjs` (the field, group size and address made from the first answer).
- **The animation engine** (framer-motion's `domMax`, ~30 KB) waits until idle or the first touch
  (`whenIdleOrTouched()`, `src/lib/whenReady.ts`) only on drawn pages. Elsewhere it loads at once: the sign-in forms start
  at opacity 0. The four `NEEDS_ENGINE` routes (`/login`, `/auth/login`, `/register`, `/auth/otp-verify`) also list its
  files in their HTML. Sign-in itself is unchanged.
- **Less up front.** `useAfterFirstPaint(shown)` (`src/hooks/useAfterFirstPaint.ts`) renders what's below the first
  screen after it, on New Arrivals, search results, product and store pages; search's two "load more" observers wait for
  it, or both markers are in range and desktop search draws 48. It isn't a React transition: Chrome then downloads
  `loading="lazy"` images early. `toast` comes from `@/lib/toast` (the toaster, `components/ui/sonner-toaster.tsx`, loads
  on the first message, tap, key or idle); the buyer drawer (`BuyerMenuDrawer.tsx`) and the store's 3-dot menu
  (`StoreMoreMenu.tsx`) load on tap; product pages use `useCategoryVocabulary()`; `useCountryName()` and
  `data/vendorTypeLists.ts` keep big tables out; product cards are memoised; `preloadPhoto()` / `cardPhotoUrl()` preload
  the first card photos; search reuses one `Intl.NumberFormat`.
- **Assets.** A 5 KB logo (was 65), separate `₹` font files (1 KB, was 63), smaller landing and seller pictures, and
  Landing's headline font preloaded with a narrower fallback (layout shift 0.051 → 0).
- **CSP.** The two inline scripts' hashes are in the **report-only** policy (`Content-Security-Policy-Report-Only`), which
  is the one that lists scripts; `csp-inline-hashes.mjs` checks that every route file carries only those scripts. After
  changing an inline script: build, `npm run csp:sync`, build again.
- **Budget:** `scripts/perf/budget.json`: `firstLoadGzipKB` 222, `entryGzipKB` 96, `vendorCoreGzipKB` 120 (built:
  215.8 / 90.8 / 117.5). The first load is now `index.html`'s, so it includes Landing's own files.
- **Results.** Live, 8 key pages, against 30 November: phone first paint 3.4 → 0.6 s and LCP 4.6 → 3.3 s on the median
  page. Phone data finished later on New Arrivals, search and `/seller` in that one run (`todo.md`).

## Measuring speed (2026-11-27 onwards)

- **`scripts/perf/page-speed.mjs`** (`npm run perf`, `perf:local`, `perf:key`): Lighthouse's phone limits (390×844 @3,
  4× CPU, 150 ms, 1.6 Mbps / 750 kbps) and desktop, cold runs in new profiles plus a warm reload. Fields include `ttfb`,
  `lcpImageTtfb`, `pageData` (use it, not `dataDone`, which counted the activity log), `interactMs` (`--interact`),
  journeys (`--journeys`) and `--compare` against `scripts/perf/key-baseline.json`. Writes are answered locally and
  counted (`blockedWrites`); Clarity, analytics and `/api/web-vitals` are blocked.
- **Rules learned the hard way:** test on mains power and check Windows' power, sleep and session events (105, 42, 566);
  stop at Vercel's first 403; compare builds side by side in one run, never times from different days; check opacity
  yourself (Playwright's "visible" ignores it); compare exact counts with the live code; keep Playwright's `--output`
  outside the folder Vite watches; TBT counts only blocking after first paint, so an earlier first paint can raise it.
- `scripts/web-vitals-check.mjs`, `scripts/public-data-check.mjs` and `scripts/image-cdn-check.mjs` check their parts
  without a browser. Lab tools for comparing builds live only on the computer that made them (`.claude/tmp/lab/`).

## Five buyer-side fixes (2026-12-02; live 2026-12-03 IST, `buyer_activity_notices` on for everyone)

Plan and evidence: `documentation/buyer-five-fixes-plan-2026-12-02.md`.

- **Notification audiences** (`20261202120000`): columns `audience`, `link`, `actor_id`, `dedupe_key`;
  `admin.notification_audience(kind)` with the before-insert trigger `trg_notifications_audience`; a unique open-notice
  index on `(profile_id, dedupe_key)`; `admin.notify_activity()` (switch, block and self checks, a lock per sender and
  recipient, 20 new rows a day, an open notice bumped at most every 30 s); `admin.notify_failures`. The app reads by
  side in `queries/notifications.ts`; views in `components/notifications/`.
- **Buyer activity notices** (`20261202120100`): triggers on `quotes`, `messages`, `conversation_reads`, `reviews` and
  `product_reviews`; hourly `admin.rfq_closing_reminders()`; daily `admin.followed_listings_digest()` (18:00 IST) over
  `admin.product_first_live`. Checks: `scripts/buyer-five/notifications_harness.sql`.
- **Sample sellers** (`20261202130000`): drops `trg_conversations_no_sample` and `trg_rfqs_no_sample`. The review
  triggers stay.
- **Brand cards** (`20261202140000`): `search_brand_cards(uuid[])`, at most 48 sellers.
- **Zoom and overflow**: `index.html` viewport, `index.css` (word wrapping, `touch-action: manipulation`,
  `overflow-x: clip` unless `html[data-noclip]`, 16 px touch fields), `PhotoViewer` through `LazyModals`.
  `tests/local/overflow-sweep.spec.ts`; `scripts/viewport-meta-check.mjs` after a build.
- **Phone sheets**: `hooks/usePhoneSheet.ts`, `components/buyer/PhoneSheet.tsx` (vaul with `repositionInputs={false}`
  and `noBodyStyles`).
- **Release order**: the four migrations first (the new app selects `audience`), then push `main`, then turn on
  `buyer_activity_notices`.

## Seller pages at phone widths (2026-12-14; branch, not live)
- Swept with Playwright on a mocked Supabase (every seller page, shared pages and `/seller`, 360 and 412 px, `isMobile`).
  Checks run in the page: document wider than the screen; an element past the edge outside a scroller; text wider than
  its box (spilling, or cut with no ellipsis, including `truncate` on a flex/grid box, which draws none); controls
  overlapping; controls under the bottom bar at full scroll; a square lucide icon narrower than tall (a flex row
  squeezed it: give it `shrink-0`); an element holding text at opacity ≤ 0.05 after the entrances; a word wider than its
  block's content box (the browser breaks it mid-word). The harness lives in
  the session scratchpad, not the repo.
- framer-motion: swapping `<motion.div variants={a}>` for `<motion.div variants={b}>` in a ternary keeps one element; if
  `b`'s `show` sets no opacity and the swap happens before `a`'s entrance ran, the element stays at `a`'s hidden values.
  Key the branches (KYC was the one place it happened).
- `VendorProductRow.priced` says a price is stored; `price` stays "0" without one so sorting keeps working.
  `fetchMyProducts` falls back to `portrait-placeholder.svg` (bundled) for a listing with no photo; the buyer mappers'
  Unsplash `PLACEHOLDER` is unchanged.

## Seller loader and seller surfaces (2026-12-14; branch, not live)
- `SellerLoader` (`src/components/vendor/SellerLoader.tsx`) is in the first script on purpose: it is the route fallback
  while a seller page's file downloads, so it can't be loaded lazily itself. The mark is inline SVG (6 warp bars, 6 weft
  rows that scale in from alternate sides with `transform-box: fill-box`, and static warp-coloured squares on top where a
  warp thread passes over), the logo is `/cosora-seller-logo.svg`. `role="status"`, `aria-live="polite"`; the slow line
  appears after 8 s from a timer. Animations are CSS keyframes (`seller-weave`, `seller-loom-breathe`, `seller-loader-in`,
  `seller-shimmer`), all off under `prefers-reduced-motion`.
- `RouteFallback` in `App.tsx` picks it by `routeSide(pathname)`: seller pages, `/onboarding`, and shared pages while the
  account's role is seller. React Router runs without the `startTransition` flag, so the fallback shows on every lazy page
  load, not only the first.
- `sellerRouteContext(pathname)` maps a seller path to the line under the title ("Opening your leads"); a new seller page
  may add its line there, with its hi and gu entries.
- Seller surface classes in `src/index.css` (outside `@layer`, after the loader): `seller-canvas` (5 % seller blue over
  the background, on `DashboardLayout`'s shell), `seller-card`, `seller-hero` (white text on a woven gradient of seller
  blue), `seller-icon-chip`, `seller-stat`, `seller-shimmer`. All colours come from `--brand-vendor` / `--background` /
  `--card` with `color-mix`, so they follow the theme; no hex.
- `MobileBottomNav` and `DashboardHeader` are shared with buyer pages: every new class there is behind `role === "seller"`.
- Seller Home's greeting uses the hour in Asia/Kolkata (`Intl.DateTimeFormat`, `hourCycle: "h23"`) and the account's first
  name, rendered `data-no-translate`; the date chip is formatted in India time.

## Buyer loader (2026-12-16; LIVE 2026-12-16, main 409e736)
- `BuyerLoader` (`src/components/buyer/BuyerLoader.tsx`) is in the first script for the same reason as `SellerLoader`: it
  is `RouteFallback`'s answer for every page that isn't the seller's (`App.tsx`). `variant="screen"` fills the viewport,
  `"page"` sits under the buyer's bars; `delayed` keeps it invisible for 0.2 s (`.buyer-loader[data-delayed]`).
- The mark is `CosoraLogo` (the bundled SVG wordmark), then a stitch row: one `span` whose background is a
  `repeating-linear-gradient` of 8 px dashes on a 13 px pitch, revealed by `clip-path: inset()` in `steps(10)` (12.5 px a
  step, so every step shows one whole stitch), and a small SVG needle translated 125 px over the same first half of the
  2.8 s cycle. The row fades as one, so the next row never overlaps the last. Keyframes `buyer-stitch`, `buyer-needle`,
  `buyer-logo-breathe`, `buyer-quote-in`, `buyer-loader-in`; under `prefers-reduced-motion` the row is static, the
  needle hidden and the line never changes.
- The lines are `BUYER_LOADER_QUOTES`: Cosora's own sentences, attributed to nobody (the rule on invented endorsements:
  no quote is put in a person's or a customer's mouth). Each loader takes the next line from a module counter that starts
  at a random one, so two loads in a row differ; a long wait moves on every 4.5 s, the `<blockquote>` keyed by the line so
  it fades in again. The quote marks are separate spans, so the catalogues key the bare sentence. The lines are an
  exported constant, invisible to the i18n extractor, so they are listed in `external-strings.json` → `computed`, which
  is a core group: they paint in Hindi and Gujarati on the first screen.
- `role="status"` with a screen-reader "Loading"; the figure is `aria-hidden`. The slow line after 8 s is the seller
  loader's ("Still working on it…").
- Also used for For You's interests read (`context="Loading your interests…"`) and Video Closeups' first read. Sign-in
  and sign-up screens (`AuthCallback`, Account Information) keep their spinners: sign-in isn't changed by other work.

## Email verification by code (2026-12-21; LIVE and on for everyone, main cfba5bc)

Design `documentation/email-verification-design-2026-12-21.md`, plan `email-verification-plan-2026-12-21.md`, migration
`20261221100000_email_verification.sql`, edge function `email-verify`.

- **Data.** `public.verified_emails (profile_id, email, verified_at)`: RLS on, no browser privilege, read through
  `my_email_verification()` (`{switch_on, email_live, verified[]}`, the confirmed sign-in email included).
  `admin.email_codes`: `code_hash = sha256(id || ':' || code)`, 10-minute expiry, `attempts`, `used_at`,
  `superseded_at`; kept 7 days (the retention job) so the daily limits can count them.
- **Issue** (`public.issue_email_code(profile, email)`, service role): switch, plain-address shape, not deleted, then
  `pg_advisory_xact_lock` per account and per address, `already_verified`, 60 s / 5 a day per account, 3 a day per
  address, supersede the live code, make one with `issue_account_deletion_code`'s generator. `discard_email_code(id)`
  removes a code whose email the provider refused, so it never counts.
- **Confirm** (`public.confirm_email_code(email, code)`, the signed-in account): locks per account; `no_code`,
  `expired`, `locked` (5 wrong), `invalid` with `attempts_left`, `verified` (inserts `verified_emails`).
- **Send** (`email-verify`, `verify_jwt` and `verifiedUserId`): `not_configured` before anything is made; the email is
  en / hi / gu by the app's language (`lang` in the body; it only picks the words), Cosora's words and the code only;
  sent directly like `account-deletion` and `support-receipt`, not through the outbox, because the person is waiting.
- **Who Cosora emails.** `admin.contact_address` and `support_receipt_target` branch on
  `admin.feature_on_for('email_verification', profile)`; off, they are byte-for-byte today's behaviour (both bodies were
  replaced after an md5 check of the old body with carriage returns removed). `admin_email_verified()` uses the rule.
  `anonymize_account()` deletes the account's `verified_emails` and codes.
- **Browser.** `src/lib/queries/emailVerification.ts` (`useEmailVerification`, `sendEmailCode`, `confirmEmailCode`,
  `looksLikeEmail`), `src/components/EmailVerify.tsx`, `src/components/dashboard/EmailUnverifiedAlert.tsx`. Wired into
  `AccountInfo`, `ProfileEdit`, `Onboarding` (owner step) and `BusinessProfile` (Contact Details; `?focus=contact`).
  `fetchProfileFull()` lost its fake `emailVerified = Boolean(email)`.
- **Release (2026-12-21, Mitra: "Release it and turn it on for everyone").** Both migrations via the CLI and in the
  ledger (`20261221110000` turns the switch on); `email-verify` deployed with `--use-api`; CI Checks and E2E green. At
  switch-on 17 sellers had a business email, 7 verified; the other 10 get Cosora email only once they verify, or at their
  confirmed sign-in email.
- **Tests.** Harness 46/46, two-session race 4/4, edge function 14/14 (Resend stub on :8787, f3 runtime), browser 5/5
  on the local stack. The subscription harnesses' two failures on 2026-12-21 (p6 `mail=` duplicates, p10 spotlight n=9)
  are leftover rows from other runs on the shared stack (4 gold and 4 VIP `lead_alert` outbox rows and 5 live VIP
  listings from 2026-12-18), not this change: both read rows outside their fixtures.

### The code email's template (2026-12-21)

`supabase/functions/_shared/otpEmail.ts` (`renderVerifyEmail({code, email, lang, minutes, siteUrl})` → subject, HTML,
text), used by `email-verify`. Modelled on how SaaS products send codes (Sequenzy's and Loops' write-ups of verification
emails; Slack-, Notion- and Vercel-style code emails):
- **Subject and preview line** name Cosora and the purpose ("Your Cosora verification code"); never the code, which
  lock screens and inbox previews would show.
- **Body, top to bottom (Mitra's final look, 2026-12-21):** a Cosora-red band with the white COSORA wordmark in the
  logo's own lettering (`public/email/cosora-wordmark-white.png`, hosted at
  `https://www.cosora.in/email/cosora-wordmark-white.png`: a PNG, because Gmail and Outlook draw neither SVG nor web
  fonts; its alt text is "Cosora"); "Verify your email address"; "Enter this code on Cosora to verify <address>"; "Your
  Cosora verification code is"; the code alone in a grey box, 34 px monospace, letter-spaced, real text (copyable, shown
  with images off); "expires in 10 minutes and can be used only once"; a rule; "Didn't ask for this? … ignore this
  email; nothing will change"; "Never share this code … Cosora will never ask for it on a call, on WhatsApp or in a chat"
  (bold). The card is white in light mode; Gmail's dark mode turns it dark by itself and the red band stays. This is the
  template for every Cosora code email; a new one reuses `otpEmail.ts`'s layout and the hosted wordmark.
- **Gmail's "Copy code" pill** (Android 2026.09.07+, iPhone 6.0.260907+, not web) is Google's own detection with no
  markup to ask for it; it did not show on this email on 2026-12-21. The code is plain text next to "verification code",
  so a person can press and hold to copy it.
- **Footer:** support email, Help and Privacy Policy links, why they got it, and "Cosora is a brand of Fearce Textiles
  Private Limited · Gurugram, Haryana, India" (English in every language, as src/lib/company.ts).
- Table layout with inline styles (email clients), 560 px wide, phone padding and code size by media query, dark-mode
  colours for clients that honour `prefers-color-scheme`, `lang` set. A plain-text part carries the same lines.
- English, Hindi and Gujarati by the app's language. `node scripts/email-verify/otp-email-check.mjs` (in CI): the code
  never in the subject or preview, once in the box and once in the text, the address escaped, only the logo image, only
  https/mailto links, the legal line in every language; `PREVIEW_DIR=…` writes the rendered files.

## Page titles, links and structured data (2026-12-22; branch, not live)

**One table, read twice.** `src/lib/seo.ts` holds each route's title, description, whether it may be listed and its canonical
address. `scripts/route-pages.mjs` writes them into `dist/<route>/index.html` through `src/entry-prerender.tsx` (`seoFor`,
`homeLd`), which is what a crawler that runs no script reads. `<PageMeta>` (lazy, in `App.tsx`) rewrites the head on each move.

- `seoFor(pathname)` matches the route pattern. A route with `:id` or `dynamic: true` gets no canonical in its static HTML, because
  one file serves every product. The page supplies it at run time with `usePageMeta({ title, description, canonical, index,
  jsonLd })` (`src/lib/pageMeta.ts`, a small store that clears when the page unmounts). A listing or store that doesn't exist, and
  every sample, is `noindex`.
- A route without a row is `noindex, follow`.
- `SearchResults` is one page per category (`?category=<name>`), listed only when it has listings; typed searches never are.
- JSON-LD blocks are data, so the CSP's script hashes don't apply: `scripts/csp-inline-hashes.mjs` skips
  `application/ld+json`. The inline scripts in `index.html` are still hashed.

**Frames.** `BuyerShell` = `BuyerFrame` + top bar + `<main>` + footer + bottom bar. `BuyerFrame ownHeader` and `OwnHeaderPage` draw
the `<main>`, a laptop-only Cosora bar (`LaptopTopBar`), the footer where the address is public, and the To-top button.
`BuyerFooter` decides by address and lazy-loads `BuyerFooterLinks`, holding its space.

**Overlays.** `useBackCloses` keeps a stack of open overlays. `keydown` is noted in the capture phase and acted on in the bubble phase,
so an overlay that closes itself on Escape doesn't take the one under it along.

**Budget.** The first load is 221.7 KB of 222. Moved out of it: `BuyerFooterLinks`, `PageMeta` with `seo.ts`, `NotFound`,
`RegistrationPending` and the canvas half of `shrinkImage()` (`shrinkImageDraw.ts`; if it can't be fetched the photo goes up as it
is). To build on Windows, start Vite from a path with an upper-case drive letter; from `c:\` its HTML proxy fails.
