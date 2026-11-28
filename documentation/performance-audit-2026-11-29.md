# Cosora full-platform performance audit (2026-11-29)

Mitra (2026-11-29): a read-only performance audit of the whole platform, with recommendations only. Nothing was
changed. No source file, migration, setting, deployment or production row was touched; the only writes are this file,
its companion `performance-implementation-prompts-2026-11-29.md`, and a source-map build into the scratchpad.

**Progress (2026-11-29):** R-2, R-4 and R-3 are live (main 8e29559, Journal e54c639, Cosora-Admin eae7a82; changelog).
R-1 step 1 waits for the Bunny pull zone Mitra is creating.
Second round (2026-11-29, Mitra "start working on R6, R12, R13 … then R-5, R-9, R-10, R-11, R-7, R-8, Notifications,
admin lazy pages, unused indexes"):
- **Built:** R-6 core catalogues, R-12 speed-script additions, R-13 read-only load test
  (`load-test-2026-11-29.md`), R-9 (first load 278 → 266 KB), R-7 self-hosted fonts, the Notifications fix (−29 % JS),
  admin lazy pages (434 → 167 KB).
- **Measured, no change:** R-5, R-10, R-11.
- **Skipped:** R-8 (Bunny).
- **Reviewed:** indexes.
- Details in the changelog.

Read with: `speed-build-plan-2026-11-27.md` (the plan and its §9 progress table), `speed-retest-2026-11-29.md` (the
re-test after the plan), `region-move-runbook-2026-11-28.md` (D-2, dropped).

**How each figure was obtained** (labels used throughout):

- **[measured today]** Measured for this audit on 2026-11-29 from this machine in India: `curl` timings against
  production, read-only SQL on production (`pg_stat_statements`, `pg_stat_user_tables`, `cron.job_run_details`,
  `EXPLAIN ANALYZE` of read-only statements), Supabase edge logs, and a source-map build of `main` a69a625.
- **[re-test]** The Playwright sweep of 2026-11-28/29 (`speed-retest-2026-11-29.md`). The code has not changed since,
  except the registration-uploads sweep, which runs on the server.
- **[code]** Read from the repository.
- **[inferred]** A conclusion drawn from the above and not measured directly. Each one is marked.

---

# Document 1. Executive performance audit

## 1.1 Current architecture

| Part | What it is | Where it runs |
|---|---|---|
| Buyer + seller app | `textile-spark-net`: React 18 + Vite 5 SPA, React Router 6, React Query 5, Tailwind, supabase-js 2.110; one app with buyer and seller sides | Vercel, static files from the edge; `regions: ["bom1"]` for `api/*` |
| Admin app | `cosora-admin`: React SPA, 45 pages imported eagerly in `src/App.tsx`, only `Geography` is lazy | Vercel |
| Journal | `cosora-blogs`: Next.js with ISR (`revalidate` 3600 / 86400), reached through the `/blogs` rewrite in `vercel.json` | Vercel, **function region `iad1` (Washington)** [measured today: `X-Vercel-Id: …::iad1`] |
| Vercel functions | `api/public-data.ts` (edge cache for signed-out reads), `api/sitemap.ts`, `api/csp-report.ts` | `bom1` (Mumbai) |
| Database, Auth, Storage, Realtime, 30 edge functions | Supabase project `vxdhhgdfubqedfpwfyrb`, Postgres 17 | **`ap-southeast-2` (Sydney), organisation on the Free plan** [measured today: `get_organization` → `plan: free`; `max_connections` 60] |
| Scheduled work | 28 pg_cron jobs, 6 of them every minute | Supabase |
| Video | Bunny Stream | Bunny |

Data size today [measured today]: database 85 MB; 281 live listings, 43 sellers; Storage 537 objects, 77 MB.

## 1.2 What is already done (do not redo)

Status codes: **1** implemented and verified · **2** implemented, not fully verified · **3** partly done ·
**4** planned, not done · **5** tested and rejected · **6** no longer applicable · **7** needs fresh investigation.

| Optimisation | Status | Evidence |
|---|---|---|
| One-year immutable cache for `/assets/*` | 1 | [measured today] `Cache-Control: public, max-age=31536000, immutable`, `Content-Encoding: br` |
| HTML served from the edge | 1 | [measured today] `X-Vercel-Cache: HIT` from `bom1`, TTFB 0.11–0.29 s |
| Fonts no longer block the first paint | 3 | [code] `index.html` preloads the Google Fonts stylesheet as `preload`/`as=style`; six families from two third-party origins; self-hosting waits on D-5 |
| Supabase `preconnect` + `dns-prefetch` | 1 | [code] `vite.config.ts` plugin; [measured today] present in the built `index.html` |
| Page warm-up limited to 3 pages per side, after the network is quiet | 1 | [code] `src/lib/lazyPage.ts`; plan §9 |
| Route-level splitting, tap-to-open modals lazy | 1 | [measured today] 261 script files; plan 3.1 |
| Stable `vendor-core` library chunk | 1 | [measured today] 117.5 KB gzip, budget 120 |
| framer-motion out of the first script (`LazyMotion`) | 1 | [measured today] 6.3 KB of framer-motion left in the first load |
| Bundle budget in `npm run build` | 1 | [measured today] first load 278.1 KB gzip against a 280 KB budget: 1.9 KB of headroom |
| Server-made 480 px thumbnails for every live photo | 1 | [re-test] 236 thumbnails; [code] `supabase/functions/product-thumbs`, JPEG, `max-age=31536000` |
| First cards eager + `fetchpriority="high"`; `ThumbImg` on rails | 1 | plan 2.4; `src/components/buyer/CardPhotos.tsx` |
| `srcset`/`sizes`, WebP/AVIF | 4 | waits on D-3 |
| YouTube facade on `/seller` | 1 | plan §9.1 |
| Edge cache for signed-out reads (`/api/public-data`) | 2 | [measured today] HIT 0.13–0.15 s, **MISS 0.73–2.3 s**, cache kept 60 s + 120 s stale. Its hit rate under real traffic is unknown (§1.3, item 3) |
| React Query persisted to IndexedDB (public keys) | 1 | plan 4.5; [re-test] repeat visits 0.5–1.7 s |
| Early route data (`src/lib/routeData.ts`) | 1 | plan 4.4 |
| Product, store and search calls in parallel | 1 | plan 4.2 rows |
| `attribute_definitions` by category | 1 | plan 4.9 |
| Engagement events batched (`log_engagement_events`) | 1 | plan 4.6; search results 27 → 2 calls |
| Feed RPCs from `admin.feed_rank` | 1 | [measured today] `feed_products` called by anon averages 25–49 ms in the database |
| Seller Home summary RPC | 1 | plan 5.1 |
| Signed-in bootstrap RPC (5.2) | 5 | measured locally as one parallel wave; not built |
| Page RPCs (4.2) | 5 | replaced by parallel calls |
| GET RPCs (4.3) | 6 | only useful with a read replica |
| Region move (D-2) | 5 | rehearsed and dropped 2026-11-28 |
| Hindi/Gujarati catalogue split (1.5) | 4 | deferred; **the catalogues have grown to 940 KB / 249 KB gzip each** [measured today] |
| Real-user speed data (0.4 / D-4) | 4 | not built: **there are no field Core Web Vitals at all** |
| Load test harness (`scripts/load/marketplace.k6.js`) | 2 | last run 2026-09-23 (changelog): 50 VUs p95 645 ms, ~128 req/s; before the edge cache and batching |
| Unused files (2026-11-29) | 1 | five groups deleted; registration-upload sweep live (job 60) |

## 1.3 Current bottlenecks (in order of effect on a visitor in India)

1. **Listing photos come from Sydney, and Supabase's CDN is slow even when it reports a cache HIT.** [measured today]
   Five random thumbnails (36–60 KB) took **0.55–2.2 s to first byte**, all marked `CF-Cache-Status: HIT` from
   Cloudflare's Chennai location (`MAA`). One repeated request took 0.07 s. HTML from Vercel's Mumbai edge takes
   0.11–0.29 s. Thumbnails are the largest element on the buyer home (6.7 s phone LCP) and search results (7.6 s), the
   two slowest pages [re-test]. Supabase's own resizing (`/storage/v1/render/image`) answers **403
   `FeatureNotEnabled`** on the Free plan [measured today].
2. **Every Supabase call pays the trip to Sydney.** [measured today] On an open connection a one-row read takes
   0.23–0.32 s, of which the database itself takes 27–37 ms (`x-envoy-upstream-service-time`). A new connection takes
   0.37–0.95 s, and Auth's health check 0.79 s. Database work is about 10 % of each call; the rest is distance.
3. **At today's traffic the edge cache mostly misses, and a miss is slower than going direct.** [measured today] A
   miss took 0.73–2.3 s, against 0.23–0.95 s direct to Supabase. Answers are kept 60 s, then served stale for 120 s.
   Supabase's edge logs of the last 24 h show the cache's own requests to Supabase (`node`, BOM) peaking only during
   this week's sweeps [inferred: organic traffic is a few visitors an hour]. So a real first visitor of the minute
   usually gets the slower path. This applies equally to tables that change once a month (`categories`,
   `attribute_definitions`, `subscription_plans`, `pref_category_map`).
4. **The Journal answers from Washington.** [measured today] A cached Journal page takes 0.48–1.17 s to first byte
   (`bom1::iad1`, `HIT`/`STALE`). The plan's item 1.6 said to check this region; it was skipped.
5. **The app shell costs ~3 s on a mid-range phone** [re-test: text pages FCP 2.6–3.2 s]. The first load is 278.1 KB
   gzip [measured today]. Hindi and Gujarati visitors also wait up to 3 s for a 249 KB catalogue before anything renders
   (`src/main.tsx`, `catalogReady`) [code]. How many visitors that affects is unknown.
6. **Seller pages make 19–36 Supabase calls** [re-test, local stack]. Locally they go out in one parallel wave. Whether
   they stay one wave on production, with the Sydney round trip, has not been measured.
7. **Background work collides at the top of each minute** on the Free plan's shared CPU [measured today].
   `embedding_pipeline_health()` takes **33 ms on its own** but averages **0.9 s inside its cron job** (max 1.5 s,
   144 runs a day). The same job's predecessor emptied PostgREST's connection pool at 50 VUs on 2026-09-23. A
   `count(*)` of 26,775 cron-history rows took 1.16 s while reading only 8,012 cached pages. Calls from the apps
   average 5–96 ms but peak at 1–4 s (`pg_stat_statements` max) [inferred: CPU contention from the six every-minute
   jobs].

**Not a bottleneck** [measured today]:

- Database cache hit rate is 100 %.
- No app-facing statement averages over 100 ms. The slowest is a search RPC at 96 ms for anon and 42 ms signed in.
- In `public`/`admin`, every RLS policy wraps `auth.uid()`/`auth.jwt()` in `(select …)`. Only 10 `storage.objects`
  policies don't.
- Indexes are fine. The 209 unused ones total 3.4 MB.
- Realtime publishes 6 tables, and its WAL polling costs ~30 s of database time a day.

## 1.4 Biggest opportunities

| # | Opportunity | Expected effect | Confidence |
|---|---|---|---|
| 1 | An image CDN in India in front of public Storage (Bunny pull zone, Bunny Optimizer for WebP and sizes) | Photo first byte 0.55–2.2 s → ~0.05–0.2 s on a CDN hit [inferred from Vercel's Mumbai edge, 0.11 s, and the one 0.07 s Supabase hit]. Home and search LCP should fall by roughly 0.5–1.5 s | High that it helps; the size of the gain needs the pilot (prompt 4) |
| 2 | Journal function region `bom1` | Journal TTFB 0.5–1.2 s → ~0.1–0.3 s | High |
| 3 | Keep reference tables in the edge cache longer (minutes to an hour, stale up to a day) | Category, attribute and plan reads become ~0.13 s for almost every visitor instead of 0.73–2.3 s | High for those tables; feeds stay as they are |
| 4 | Field data (web-vitals → own table) | Every later decision rests on real p75 numbers instead of lab runs | Process, not speed |
| 5 | Hindi/Gujarati core catalogue | Removes up to 3 s before first paint for those visitors | High per visitor; reach unknown |
| 6 | Re-run the load test before launch | Shows whether the Free-plan database holds launch traffic | Process |

## 1.5 Overall assessment

The 2026-11-27 plan did most of what can be done in the browser and on Vercel. Median phone LCP on public pages went
4.8 → 3.5 s and repeat visits are under 2 s [re-test]. What is left is mostly **distance**: photos and data come from
Sydney, and the Journal from Washington. The fixes are configuration and delivery, not code. Splitting the bundle
further, adding more RPCs and more memoisation would each gain tens of milliseconds at real regression risk. The
database is fast. The Free plan's shared CPU and 60-connection limit is the capacity risk for launch, not a latency
problem today.

## 1.6 Critical risks

- **Capacity at launch.** The Free plan has a shared CPU and `max_connections` 60. The last load test (before
  today's call patterns) peaked at ~128 req/s, and a burst of 50 simultaneous requests queued for up to 7 s. The
  plan's 10,000-user load test (`todo.md`) has not been run.
- **Free-plan limits** apply to a production marketplace: no image transformations, no read replicas, no PITR
  backups; the project can be paused when idle; egress and Storage quotas apply [inferred from Supabase's published
  Free-plan terms; check the current terms before deciding].
- **Bundle headroom is 1.9 KB.** The next feature that adds code to the first script fails the build budget
  [measured today].
- **Any CDN in front of public Storage changes how a takedown works.** A cached photo stays reachable at the CDN
  address until it is purged. The design must purge on delete (prompt 5).

---

# Document 2. Detailed technical recommendations

Each recommendation has an ID (R-n), a category (A high-confidence, B worth investigating, C optional
architecture, D not recommended) and a priority from Document 3.

## 2.1 Frontend delivery

### R-2 Journal function region → `bom1` (A, P0)

| Field | |
|---|---|
| Existing | `cosora-blogs` has no `vercel.json`; Next.js ISR pages (`revalidate = 3600`, `about` 86400) render and cache in Vercel's default region `iad1` |
| Problem | [measured today] `https://www.cosora.in/blogs` TTFB 0.83–1.17 s (`STALE`), a post 0.48 s, direct `cosora-blogs.vercel.app/blogs` 0.50–1.15 s (`HIT`). Every Journal view crosses India → US East |
| Location | `cosora-blogs/` (project settings or a new `vercel.json` `"regions": ["bom1"]`); the rewrite in `textile-spark-net/vercel.json` stays |
| Approach | Pin the blogs project's function region to `bom1`, as the buyer project already is. Its ISR cache then lives in Mumbai, and revalidation calls Supabase from Mumbai (closer to Sydney than Washington is) |
| Benefit | Journal TTFB ~0.1–0.3 s [inferred from the buyer project's bom1 figures] |
| Difficulty / risks | Low / functional Low / security Low |
| Tests | Journal home, a post, a category page, `/blogs/about` render; `api/revalidate` still works (an admin publish shows within its window); IndexNow key file still served |
| Rollback | Remove the region setting and redeploy |
| Dependencies | none |

### R-6 Hindi/Gujarati: a small core catalogue before first paint (A for those visitors, P1)

| Field | |
|---|---|
| Existing | `src/main.tsx` waits for `loadCatalog(getLang())` (capped at 3 s) before `createRoot().render()`. `src/lib/i18n.ts` imports `@/i18n/hi.json` / `gu.json` whole |
| Problem | [measured today] `hi-*.js` 940 KB (249 KB gzip), `gu-*.js` 933 KB (248 KB gzip), up from 562 KB on 2026-11-27. At the phone profile's 1.6 Mbps, 249 KB is ~1.3 s of download plus parse, so the first visit hits or nears the 3 s cap |
| Approach | Plan item 1.5. Split each catalogue into a core file (shell, nav, buyer home, product, common buttons; target ≤ 60 KB gzip) awaited before paint, and per-area files loaded with their pages, which re-render when the area file arrives. Keys stay the same. Add a script check that every key used by an eager file is in the core |
| Benefit | A Hindi/Gujarati first visit paints ~1–2.5 s sooner [inferred] |
| Evidence gap | The share of hi/gu visitors is unknown. R-3 (field data) should record `lang` |
| Difficulty / risks | Medium / functional Medium (an untranslated flash if a key is missing from the core) / security Low |
| Tests | `npm run i18n:check`; Playwright in `hi` and `gu` on home, product, Seller Home, Login/OTP: no English flash on first paint for core screens; switching language at runtime |
| Rollback | Revert to the single-file import |

### R-9 Small first-script trims (B, P2)

| Field | |
|---|---|
| Existing | [measured today] The first script's app part is ~106 KB gzip. The largest source files in `index-*.js` (minified KB): `src/lib/queries/*` 93.7 in total, including `products.ts` 17.5, `videos.ts` 10.9, `subscriptions.ts` 9.4, `calls.ts` 8.4, `vendorStore.ts` 7.1, `payments.ts` 2.8; `src/data/countries.ts` 16.5; `Landing.tsx` 18.2; `NewArrivals.tsx` 16.3; `categoryTileImages.ts` 10.2; `categoryPicture.ts` 8.9 |
| Problem | Seller-only query modules (subscriptions, calls, payments, discounts, visibility, sellerHome) and the country list ride in every buyer's first script. The budget headroom is 1.9 KB |
| Approach | Find the eager importer of each (likely `TierGate`, `DashboardSidebar`, `InternationalSupplierTag` → `countries.ts`) and replace it with a narrow import, or a small lookup for the one value the eager code needs. Do not add `manualChunks` beyond `vendor-core` (the 2026-05 attempt broke at runtime) |
| Benefit | ~10–15 KB gzip [inferred: ~45 KB minified]; ~60–100 ms on a slow phone. Mainly headroom for future features |
| Difficulty / risks | Low–Medium / functional Low / security Low |
| Tests | `npm run build` (budget), the full Playwright suite, sign-in with the dummy OTP, seller sidebar badges, country flags on international supplier cards |
| Rollback | Revert the import changes |

### R-7 Fonts: self-host the faces in use (B, P2; decision D-5)

| Field | |
|---|---|
| Existing | [code] `index.html` preloads one Google Fonts stylesheet with six families. The live theme uses Open Sans + Roboto for the body (plan §3.4) |
| Problem | Two extra origins (DNS + TLS on a phone, ~0.3–0.6 s [inferred]) before the font files load. Text already paints with `swap`, so the cost is a late font swap (a reflow) and bytes, not paint time |
| Approach | D-5: self-host the theme's body faces (Latin subset, `woff2`, `font-display: swap`, preload one weight); load the display families only where used |
| Benefit | Small (fewer reflows; ~80–170 KB less on pages that load several families [plan §3.4]) |
| Difficulty / risks | Low / functional Low (design check: the admin Site-theme font switch must still work) / security Low (CSP `font-src` can drop the Google hosts) |
| Rollback | Restore the stylesheet link |

## 2.2 JavaScript, bundle and React rendering

- **Budget headroom (C, P2).** `scripts/perf/budget.json` allows 280 KB first load; today's is 278.1 KB. Keep the
  budget, and treat R-9 as the way to make room. Do not raise the budget to fit a feature.
- **TBT is no longer the main problem** [re-test]: 221–818 ms on public pages, with search results down from 3.5 s to
  0.4 s. Plan §9.1 profiled the home feed's remaining ~0.7 s task and found the first layout, not the warm-up or a
  library. A previous change there was reverted for no gain. **Adding React.memo/useMemo, or virtualising more grids,
  is not recommended** (D) without a profile that shows a specific component.
- **Notifications page (B, P2).** TBT 946 ms (seller, local) [re-test], the highest of any page. [code]
  `src/pages/Notifications.tsx` animates the header, tabs and each item with framer-motion `variants`. Profile it with
  a CPU trace before changing anything. If per-item motion is the cost, use a CSS transition for list items and keep
  the header animation.
- **Seller Advertisements / Seller Home (B, P3):** TBT ~0.5 s. Same approach: profile first.
- **Admin app (C, P3).** `cosora-admin/src/App.tsx` imports 45 pages eagerly. The last local build's entry was
  1.5 MB minified (2026-11-20). Admins are 3 people on desktop. Lazy pages would help their first load, but not any
  visitor.

## 2.3 Images and media

### R-1 Image CDN in India in front of public Storage (A, P1, in two steps; decision D-3)

| Field | |
|---|---|
| Existing | Photos and thumbnails are public Supabase Storage URLs (`src/lib/thumbs.ts`, `src/lib/storageUrl.ts`, rows in `product_images.url`). Thumbnails are 480 px JPEGs with a one-year cache. `<CardPhotos>`/`ThumbImg` fall back to the full photo if the thumbnail fails |
| Problem | [measured today] 0.55–2.2 s to first byte for 36–60 KB thumbnails, even marked `CF-Cache-Status: HIT`. Supabase resizing is off on the Free plan (403). The two slowest pages' LCP element is such a thumbnail |
| Options | (a) **Bunny CDN pull zone** with origin `https://vxdhhgdfubqedfpwfyrb.supabase.co/storage/v1/object/public/`, optional Bunny Optimizer (WebP, `?width=` sizes); Bunny is already a vendor (Stream). (b) Supabase Pro: image transformations + Smart CDN; check whether the slow HIT is a Free-plan behaviour. (c) Vercel Image Optimization: depends on the Vercel plan's terms and quotas; not preferred. (d) Extend `product-thumbs` to write WebP: smaller files, still from Sydney |
| Approach | **Step 1, pilot (prompt 4), no app change:** create a pull zone and measure the same 20 thumbnails through it and direct, cold and warm, from India. **Step 2, rollout (prompt 5), only if the pilot shows a clear gain:** an env-driven host swap at render time in `thumbs.ts`/`storageUrl.ts` for **public** buckets only (`product-thumbs`, `product-images`, `catalogues` only if wanted, category/site pictures). Stored URLs in the database stay unchanged; the browser falls back to the Supabase URL on error; CSP `img-src` adds the CDN host; a purge on photo delete or takedown |
| Benefit | Photo TTFB ~0.05–0.2 s on a CDN hit [inferred]; with Optimizer, WebP saves ~25–35 % of bytes [inferred, typical JPEG → WebP] |
| Must not change | Private buckets (`business-docs`, KYC, invoices, support files) never go through the CDN; signed URLs unchanged; upload paths and moderation flows unchanged |
| Difficulty / risks | Step 1 Low; step 2 Medium / functional Medium (a stale image after a takedown unless purged; a missing CSP host breaks images) / security Medium (a public cache of public files only; check that no private path matches the rewrite) |
| Tests | Step 2: home, search, product, store, carousel, sponsored rails, category tiles, seller Upload preview, admin moderation preview, takedown → purge → 404 at the CDN within the stated window; CSP report endpoint quiet |
| Rollback | Unset the env var (the host swap turns off; URLs go back to Supabase); delete the pull zone |
| Dependencies | Mitra: D-3 decision and the Bunny account; cost check on bunny.net's current pricing (77 MB of Storage today) |

### R-8 Thumbnails as WebP (B, P2)

If R-1 uses Bunny Optimizer, it serves WebP automatically and this item is moot. Without R-1:
`supabase/functions/product-thumbs/index.ts` encodes JPEG (`encodeJPEG(JPEG_QUALITY)`). Writing WebP as well, with
the app choosing WebP, would cut bytes by about a quarter [inferred], but not the Sydney trip, which is the larger
cost.

- **Note [code]:** `thumbUrl()` returns null for WebP/HEIC photos ("aren't thumbnailed"). Recent RFQ uploads are
  `.webp` (`product-images/<id>/rfq/…/0.webp`, [measured today]).
- Check that seller Upload never stores listing photos as WebP. If it does, those cards fall back to the full photo.

## 2.4 Supabase request architecture

Route-wise request map, public pages [re-test, data calls per first visit, phone profile]:

| Route | Data calls | First-screen blockers | Deferred / safe |
|---|---:|---|---|
| `/home/new-arrivals` | 10 | `feed_products`, `active_ads` (two slots), `pref_category_map`, `categories` (edge cache when signed out) | `video_closeups_feed`, `top_vendors`, `spotlight` rails below the fold |
| `/search/results` | 16 | search RPC (not edge-cached by design: it feeds trending), hydration `products` | ads, engagement batch (2 calls) |
| `/product/:id` | 15 | product row (starts with the app via `routeData.ts`) | related, videos, documents, reviews, seller stats (parallel) |
| `/vendor/:id` | 7 | store row + listings + videos together | catalogues, reviews, stats (parallel) |
| Text pages, `/categories`, `/` | 0 | – | – |
| Seller pages (local) | 19–36 | ~15 identical start-up reads (profile, contact, `is_admin`, saves, recent, flags, vendor profile ×3, plan + entitlements, notifications GET + HEAD, chat unread) | page data |

### R-4 Longer edge-cache life for reference tables (A, P0)

| Field | |
|---|---|
| Existing | `api/public-data.ts` sets `CDN-Cache-Control: public, s-maxage=60, stale-while-revalidate=120` for every listed read |
| Problem | [measured today] Miss 0.73–2.3 s vs hit 0.13–0.15 s. With a few visitors an hour, a 60 s life means most first reads miss. A miss is slower than going direct |
| Approach | Per-target cache life. **Reference tables** (`categories`, `attribute_definitions`, `pref_category_map`, `subscription_plans`): `s-maxage=600, stale-while-revalidate=86400` (Mitra may choose 300–3600). **Listings, feeds, ads, reviews:** unchanged (60 / 120), because a takedown must disappear within ~3 minutes (header comment of `api/public-data.ts`) |
| Benefit | Category and attribute reads become ~0.13 s for nearly every visitor [inferred]; fewer function invocations |
| Must not change | The allow-list, the anon-key-only rule, `X-Public-Data: refused` fallbacks, signed-in reads going direct |
| Trade-off for Mitra | An admin edit to a category or plan reaches signed-out visitors within 10 minutes (one visitor may see the old answer up to a day later, once, while the cache refreshes). Plan prices are also re-read at checkout by the payment functions [inferred: check `subscription-create-order` reads the price server-side before relying on this] |
| Difficulty / risks | Low / functional Low (staleness as above) / security Low |
| Tests | `api/public-data` unit checks (`argsOk`, `classify`); curl: reference reads show the new header, listing reads the old one; an admin category edit shows within the stated time |
| Rollback | Restore the single header |

### R-10 Why a miss costs 0.73–2.3 s (B, P2)

The function in `bom1` calls Sydney with `fetch` per request. A miss pays the function start, TLS from Mumbai to
Sydney when the instance's connection is cold, and the query. Measure with the Vercel CLI's function logs (duration,
cold or warm) before changing anything. If cold starts dominate, consider the Edge runtime for this one function.
Check first that `process.env` and the response API it uses are available there. If TLS dominates, R-4 already
removes most misses.

### R-11 Seller start-up calls on production (B, P2)

Plan 5.2 was rejected after a local measurement showed one parallel wave. Re-measure on **production** with a
`[LOADTEST]` seller from the synthetic population (never a real seller). Record call start times with Sydney's real
round trip. Build nothing unless there is more than one sequential wave, or a duplicate (the plan saw two
`chat_unread_counts` and a notifications GET + HEAD). Then fix only that duplicate or dependency, inside the existing
query keys. Do not build a bootstrap RPC.

## 2.5 Database

- **R-5 Spread the every-minute jobs (B, P2).** Six jobs start at second 0 of every minute: `feed-rank-refresh`,
  `product-views-fold`, `notification-dispatch`, `ad-impressions-fold`, `vendor-catalog-recompute`,
  `embedding-worker`. Every 10 minutes the two embedding health jobs and `customer-summary-refresh` join them.
  - The health check takes 33 ms alone and 0.9 s average in its job (above).
  - Evidence that this slows visitors is indirect: app-facing statements average 5–96 ms but peak at 1–4 s.
  - **First measure.** Log `clock_timestamp()` start and end per job for a day, and correlate the slow
    `pg_stat_statements` maxima with minute boundaries through `postgres_logs`.
  - If confirmed, move the health jobs off the 10-minute boundary (for example `7-57/10`, keeping the alarm 5 minutes
    after the log). Where pg_cron's interval schedule (`'30 seconds'`) is supported, use it to offset the heaviest
    every-minute job.
  - No logic change.
- **`cron.job_run_details` size.** 26,775 rows, pruned daily by `cron-history-prune` (2.4 s). Fine.
- **`admin.admin_users`** has 292,918 sequential scans of 3 rows: the admin check inside RLS policies. It is cheap at 3
  rows; no change.
- **`engagement_events`**: 25,373 sequential scans reading 8.7 M rows over 3 months (4,939 rows). This is the fold
  jobs [inferred]. Fine at this size. Add an index only if the table grows past ~100 k rows. Check with
  `pg_stat_user_tables` monthly.
- **Unused indexes (D now, review later).** 209 indexes, 3.4 MB, with no scans since the stats reset (2026-08-25).
  The write overhead is negligible at current volume. Review them after launch traffic exists (plan §6).
- **RLS (no action).** Every `public`/`admin` policy already wraps `auth.*()` in `(select …)`. The 10
  `storage.objects` policies that don't apply to uploads and listing, not public reads. Leave them unless a Storage
  advisor flags them.
- **EXPLAIN on the hot paths.** `feed_products` (25–49 ms), the search RPC (42–96 ms), `trending_searches` (21 ms)
  and `my_contact_info` (2.8 ms) are all fast. A new RPC is not justified by database time anywhere.

## 2.6 Geographic latency: Sydney vs Mumbai vs a read replica

| Path | Today, from India [measured today] | Retain Sydney + edge cache + image CDN | Move to Mumbai (D-2) | Read replica |
|---|---|---|---|---|
| Signed-out reads | 0.13 s hit / 0.73–2.3 s miss | ~0.13 s for nearly all reads after R-4 | ~0.05–0.1 s | n/a (edge cache already) |
| Signed-in reads | 0.23–0.95 s | unchanged | ~0.05–0.1 s | ~0.05–0.1 s for GETs only; needs GET RPCs (4.3), paid plan + Small compute |
| Writes, Auth (OTP sign-in), Realtime, edge functions | 0.23–0.95 s; Auth health 0.79 s | unchanged | ~0.05–0.1 s | unchanged (Sydney) |
| Storage photos | 0.55–2.2 s | ~0.05–0.2 s via CDN | lower, but still Supabase's CDN behaviour | n/a |

**Recommendation.** Keep Sydney now (D-2 stays dropped):

- It was rehearsed on 2026-11-28. The measured gain after the edge cache was modest: search 4.3 → 2.8 s, other pages
  about the same.
- R-1 and R-4 fix the signed-out path, which is most of today's visitors.

**When to revisit.** Do so when field data (R-3) shows signed-in pages (sellers, chat, RFQs) at p75 LCP over 4 s, or
when the plan is upgraded for other reasons.

**Read replica.** Reject it: a paid plan, Small compute and GET RPCs, for reads only.

## 2.7 Vercel and infrastructure

- `vercel.json`: `/assets` immutable; HTML `max-age=0`; security headers; CSP report-only; redirects and an SPA
  rewrite list generated by `scripts/spa-routes.mjs`. **Nothing here adds latency** [measured today: HTML HIT
  0.11–0.29 s]. The long rewrite list is matched at the edge and costs nothing measurable.
- `regions: ["bom1"]` covers `api/*`. Only the Journal project is outside Mumbai (R-2).
- Compression: brotli on HTML and assets [measured today].
- **Not recommended:** moving the buyer app to SSR/Next.js, a service worker, or HTTP-level changes (D, §3.5).

## 2.8 API architecture and caching

- Signed-out: edge cache (R-4) + IndexedDB persistence + early route data, a coherent design. Keep it.
- Signed-in: direct to Supabase, React Query `staleTime` 60 s, no refetch on focus. Keep it.
- Edge functions are on no page's critical path except search (`embed-query` warms the query cache, and
  `search_products` reads the cached vector) and payments. No change.

## 2.9 Monitoring

### R-3 Real-user Core Web Vitals (A, P0; decision D-4, recommended "own table")

| Field | |
|---|---|
| Existing | None. Microsoft Clarity loads after `load` (`src/lib/analytics/clarity.ts`) and does not report web vitals to Cosora |
| Problem | Every target in this audit is a lab figure from one machine. INP has never been measured. Whether hi/gu or seller pages matter in practice is unknown |
| Approach | The `web-vitals` library (~2 KB gzip, loaded after `load`, not in the first script). Send LCP, INP, CLS, FCP and TTFB with route pattern (not full URL), `lang`, role (`buyer`/`seller`/anon), `effectiveType`, device class and build hash. Send them batched on `visibilitychange`/`pagehide` via `navigator.sendBeacon` to a new `log_web_vitals(jsonb)` RPC (anon + authenticated, insert-only, size-capped, rate-limited per session like `log_engagement_events`). Store them in `admin.web_vitals` with a 90-day prune job and a 7-day p75 view in Cosora-Admin › System Health. Respect the same analytics consent answer Clarity uses |
| Benefit | p75 per route, per language, per role; the acceptance criteria in Document 5 become checkable |
| Difficulty / risks | Medium / functional Low (fire-and-forget) / security Low–Medium (a public insert RPC: validate types, cap sizes, no user ids beyond role) |
| Tests | Insert path refuses oversized or invalid payloads; nothing sent without consent; first-script size unchanged (`bundle-budget`); an admin view loads |
| Rollback | Remove the import; leave the table (or drop it in a follow-up migration) |

## 2.10 Performance testing

**What `scripts/perf/page-speed.mjs` measures** [code]:

- FCP, LCP, CLS and TBT (long tasks after FCP), on phone (4× CPU, 150 ms, 1.6 Mbps) and desktop profiles.
- Data-done and network-done times.
- Request count and KB, split into script and image KB.
- Supabase and edge-cache call counts, cached and 304 counts.
- Oversized images and DOM nodes.
- Median of 3 runs and a warm repeat visit. Writes are stubbed through CDP.

**Gaps:**

| Gap | Recommendation (R-12, A, P1) |
|---|---|
| No TTFB | Record `responseStart` of the document and of the LCP image request |
| No INP or interaction latency | One scripted interaction per key page (open a filter, tap a card), measured with the Event Timing API (`PerformanceObserver` type `event`) |
| No in-app navigation | Measure tap → next page's LCP-equivalent for home → product, search → product, Seller Home → Products |
| Seller pages only against the local stack (no Sydney trip) | Run the seller list against production with a `[LOADTEST]` seller, read-only pages only, writes stubbed as today |
| No admin pages | Low value (3 desktop users); skip |
| Manual only | A `perf:key` subset (8 pages, 3 runs) with a regression check against the last saved JSON (fail on > 20 % worse median LCP or any new Supabase call), run before a release that touches pages. Not in CI on every push: a production sweep takes minutes and lab noise is 10–15 % |

**Load testing (R-13, A, P1).** Keep `scripts/load/marketplace.k6.js`, which already uses the synthetic population,
`[LOADTEST]` rows only, no payments, no OTPs, no new embeddings beyond ~3 % RFQs, and minted tokens. Re-run it before
launch:

- 10 → 50 VUs, then the no-think-time throughput probe.
- Add a signed-out scenario for `/api/public-data`, with low VUs: it bills Vercel invocations.
- Sample `pg_stat_activity` and `postgrest_logs` for `PGRST003`.
- Compare with 2026-09-23 (p95 645 ms, ~128 req/s, peak 29/60 connections).

The 10,000-user target in `todo.md` is a capacity question for the plan tier. Answer it with these numbers, not by
running 10,000 VUs against the Free plan.

---

# Document 3. Prioritised roadmap

| Priority | ID | Work | Effort | Depends on |
|---|---|---|---|---|
| **P0** high impact, low risk | R-2 | Journal region `bom1` | 1 hour | – |
| | R-4 | Reference-table cache life | 2–3 hours | Mitra picks the reference-table cache life (default 10 minutes) |
| | R-3 | Field web vitals (own table) | 1–1.5 days | D-4 ("own table") |
| | R-1 step 1 | Bunny pilot: measure only | 2–3 hours | Bunny account access |
| **P1** high impact, careful validation | R-1 step 2 | Image CDN rollout | 1.5–2 days | pilot result, D-3 |
| | R-6 | Hindi/Gujarati core catalogue | 1.5–2 days | R-3 data on hi/gu share (or Mitra's call) |
| | R-12 | Perf script: TTFB, INP, navigation, prod seller run | 1 day | – |
| | R-13 | Load test re-run | ½ day + analysis | synthetic population still present |
| **P2** medium impact | R-5 | Spread the minute jobs (measure first) | ½ day | – |
| | R-9 | First-script trims | ½–1 day | – |
| | R-10 | Edge-cache miss path | ½ day measure | R-4 |
| | R-11 | Seller start-up calls on production | ½ day measure | R-12 (prod seller run) |
| | R-7 | Self-hosted fonts | ½ day | D-5 |
| | R-8 | WebP thumbnails | 1 day | only if R-1 is not adopted |
| | – | Notifications TBT (profile first) | ½ day | – |
| **P3** optional | – | Admin app lazy pages | 1 day | – |
| | – | Unused-index review | ½ day | real traffic |
| | – | Plan-tier review (Pro: backups, no pausing, transformations, larger compute) | decision | R-13 numbers |

## 3.5 Rejected (Category D)

| Idea | Why not |
|---|---|
| Move the project to Mumbai now | Rehearsed 2026-11-28. The gain was modest after the edge cache, and the risk and window are real. Revisit with field data (§2.6) |
| Read replica | Paid plan + Small compute + GET RPCs; reads only; the edge cache already covers signed-out reads |
| One RPC per page (4.2) / `session_bootstrap` (5.2) | Parallel calls already gave the gain; a bootstrap RPC touches sign-in-adjacent state for every page |
| Memoisation everywhere, virtualising more grids | TBT is 221–818 ms on public pages. The home-feed experiment changed nothing measurable and was reverted |
| More `manualChunks` | The 2026-05 attempt broke at runtime. `vendor-core` alone is safe and done |
| Replacing `supabase-js` with its sub-packages | Would save ~15 KB gzip and touches sign-in (mobile + OTP must not change) |
| Service worker / offline cache | The immutable cache + IndexedDB already give 0.5–1.7 s repeat visits; a SW adds stale-deploy risk |
| SSR / moving the buyer app to Next.js | A rewrite. The edge-served SPA is not the bottleneck |
| Supabase image transformations on the current plan | 403 `FeatureNotEnabled` (Free plan) |
| Vercel Image Optimization | Depends on Vercel plan terms and quotas; Bunny is already a vendor |
| Dropping unused indexes for speed | 3.4 MB; no read benefit; write cost negligible today |
| Rewriting storage policies' `auth.uid()` | Uploads and listing only; no measured cost |
| GET RPCs (4.3) | Only needed for a read replica |

---

# Document 4. Functionality preservation matrix

✓ = touched, must be proven unchanged. — = not touched.

| Area | R-1 CDN | R-2 Journal region | R-3 Web vitals | R-4 Cache life | R-5 Job timing | R-6 Catalogue split | R-9 Trims | R-12/13 Tests |
|---|---|---|---|---|---|---|---|---|
| Mobile + OTP sign-in, sessions | — | — | — | — | — | ✓ (OTP page strings) | ✓ (eager pages unchanged) | read-only |
| RBAC (admin/viewer, buyer/seller) | — | — | ✓ (role label only) | — | — | — | ✓ (sidebar/TierGate) | — |
| Seller entitlements, subscriptions | — | — | — | ✓ (plans table freshness) | — | — | ✓ (subscriptions query) | — |
| Payments, Razorpay webhooks | — | — | — | ✓ (displayed price only) | — | — | ✓ (payments query) | never triggered |
| KYC, private documents | ✓ (must stay off the CDN) | — | — | — | — | — | — | — |
| RFQ, quotes, chat, Realtime | ✓ (RFQ photos) | — | — | — | — | ✓ | — | [LOADTEST] rows only |
| Product upload, moderation, takedown | ✓ (purge on takedown) | — | — | — (listings keep 60 s) | — | — | — | — |
| Buyer feeds, search, ads | ✓ (images) | — | — | — | ✓ (feed-rank timing) | ✓ | ✓ | read-only |
| Notifications, CRM, analytics | — | — | ✓ (new insert path) | — | ✓ (dispatch timing) | ✓ | — | stubbed |
| Scheduled jobs, triggers | ✓ (purge hook) | — | ✓ (prune job) | — | ✓ | — | — | — |
| Admin controls | ✓ (moderation previews) | — | ✓ (System Health view) | ✓ (edit → visible delay) | ✓ (System Health alarms) | — | — | — |
| Journal (blogs) | — | ✓ | — | — | — | — | — | — |

Tests per change:

| Change | Required tests |
|---|---|
| R-1 | Every image surface (cards, carousel, rails, product gallery, store, category tiles, RFQ photos, seller Upload, admin moderation); takedown → CDN purge → gone; CSP report quiet; private bucket URLs unchanged (signed); fallback to Supabase when the CDN host is blocked |
| R-2 | Journal pages render; `api/revalidate`; IndexNow key; rewrite from www |
| R-3 | Consent off → no beacon; payload limits; RPC refuses bad input; `bundle-budget` unchanged; admin view |
| R-4 | Headers per target; allow-list unchanged; signed-in reads go direct; edit visibility |
| R-5 | Every moved job still runs (`cron.job_run_details` 24 h); System Health alarms still fire (a forced failure in a rolled-back test) |
| R-6 | `i18n:check`; no English flash in hi/gu on core screens; runtime language switch |
| R-9 | `npm run build` budget; full Playwright; dummy-OTP sign-in; seller sidebar |

---

# Document 5. Benchmarks and acceptance criteria

"Current" is verified [measured today / re-test]; "target" is proposed.

| Measure | Current | Target | How measured |
|---|---|---|---|
| Mobile LCP, buyer home | 6.7 s [re-test] | ≤ 5.0 s after R-1 | `npm run perf` phone profile, median of 3 |
| Mobile LCP, search results | 7.6 s [re-test] | ≤ 5.5 s after R-1 | same |
| Mobile LCP, median public page | 3.5 s [re-test] | ≤ 3.2 s | same |
| Mobile LCP, field p75 (India) | unknown | ≤ 2.5 s ("good") | R-3 |
| Desktop LCP | 0.4–1.6 s [re-test] | ≤ 1.5 s, no regression | `npm run perf` desktop |
| INP, field p75 | never measured | ≤ 200 ms | R-3 |
| CLS | recorded by the script, not in the re-test tables | ≤ 0.1 lab and field p75 | script + R-3 |
| TTFB, app HTML | 0.11–0.29 s [measured today] | ≤ 0.3 s | curl / R-3 |
| TTFB, Journal | 0.48–1.17 s [measured today] | ≤ 0.3 s after R-2 | curl |
| First-load script | 278.1 KB gzip (budget 280) [measured today] | ≤ 270 KB after R-9; never over 280 | `bundle-budget.mjs` |
| hi/gu catalogue before paint | 249 KB gzip [measured today] | ≤ 60 KB gzip core | build output |
| Thumbnail first byte (India) | 0.55–2.2 s [measured today] | ≤ 0.3 s p75 after R-1 | curl over 20 thumbnails; R-3 LCP |
| Signed-out reference reads | 0.13 s hit / 0.73–2.3 s miss [measured today] | ≥ 90 % hits | curl + `X-Vercel-Cache` sampling |
| Signed-in Supabase read | 0.23–0.32 s warm [measured today] | unchanged (distance; D-2 dropped) | curl |
| Supabase calls per first visit | 0–16 public, 19–36 seller [re-test] | no page increases; seller decided by R-11 | `npm run perf` |
| In-app navigation (home → product) | never measured | baseline first, then no regression | R-12 |
| Concurrency | 50 VUs p95 645 ms, ~128 req/s (2026-09-23) | 50 VUs p95 ≤ 800 ms, 0 `PGRST003`, connections ≤ 40 of 60 | R-13 |

Lab noise is 10–15 % per run (plan §2.3). Claim a change only from a median of at least 3 runs, against a baseline
taken the same day.

---

## Appendix: raw measurements (2026-11-29)

- HTML `/`, `/terms`: TTFB 0.20–0.29 s, `/index.html` 0.11–0.13 s, all `X-Vercel-Cache: HIT`, `bom1`.
- Asset `index-*.js`: 0.13 s TTFB, br, immutable.
- `/api/public-data` categories: MISS 1.81 s then HIT 0.13, 0.15 s. Forced misses: 2.31, 1.01, 0.73, 1.34 s.
- Supabase REST, new connection: 0.95, 0.77, 0.37 s (upstream 37, 27, 29 ms). Same connection: 0.32, 0.29, 0.24,
  0.23 s. Auth health 0.79 s. Cloudflare location MAA.
- Thumbnails (first, second request): 2.17/0.55, 1.56/1.73, 1.02/1.07, 0.81/1.19, 1.38/0.69 s, all `HIT`; one other
  1.26/0.07/0.17 s.
- Journal via www: 1.17, 0.83 s (`STALE`), post 0.48 s; direct 1.15, 0.56, 0.50 s (`HIT`), all `…::iad1`.
- Build of a69a625: 261 script files, 3,457 KB minified (42 % npm); first load 278.1 KB gzip (entry 160.5 +
  vendor-core 117.5); `hi` 940/249 KB, `gu` 933/248 KB; Analytics charts chunk 503/131 KB; Onboarding 126/32 KB.
- Database: 85 MB, cache hit 100 %, 28 connections (2 active), `max_connections` 60, 6 Realtime tables.
- `pg_stat_statements` since 2026-08-25:
  - Top consumers are the embedding health statements: 14.7 M ms and 13.6 M ms in total.
  - App statements average 0.2–96 ms.
- Cron, last 24 h: `embedding-health-alarm` 144 × 0.91 s, `embedding-health-log` 144 × 0.50 s,
  `feed-rank-refresh` 1,440 × 56 ms, `product-views-fold` 1,440 × 51 ms, `customer-summary-refresh` 144 × 0.32 s.
  0 failures.
