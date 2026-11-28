# Performance implementation prompts (2026-11-29)

Companion to `performance-audit-2026-11-29.md` (Document 6). Each prompt below is self-contained: paste one into a new
Claude Code session. Run them in this order. Each one depends only on the prompts listed in its "Depends on" line.

**Rules every prompt includes** (copy them with the prompt):

> Before anything else, read `documentation/claude.md`, the audit section named in this prompt, and
> `documentation/speed-build-plan-2026-11-27.md` §9. Run `graphify query "<question>"` before your first code search,
> and `graphify update .` after code changes.
>
> Do not use subagents. Work on a branch in a worktree. A push to `main` deploys production, so ask Mitra before
> merging.
>
> Migrations: name them by the live version, apply them with
> `supabase.exe db query --linked -f supabase/migrations/<file>` from `textile-spark-net`, md5-check them, and
> self-guard definer functions.
>
> Never change sign-in (mobile + OTP only). Never write to production from a measurement. `scripts/*-check.mjs` hit
> production, so read a script before running it. Never put Mitra's email or personal details in an outside request.
>
> Write the result as a new dated `.md` in `documentation/`, add a changelog entry, and remove finished items from
> `todo.md`.

---

## Prompt 1: Journal function region → Mumbai (R-2, P0)

**Depends on:** nothing.

**Objective:** serve the Journal (`/blogs…`) from Vercel's Mumbai region, so its pages stop crossing to Washington.

**Inspect:**
- `cosora-blogs/` (`next.config.mjs`, `package.json`, `src/app/**/page.tsx` `revalidate` values,
  `src/app/api/revalidate/route.ts`)
- the `/blogs` rewrites in `textile-spark-net/vercel.json`
- the Vercel CLI project settings for `cosora-blogs` (`vercel project ls` / `inspect`; the Vercel connector 403s on
  these projects)

**Existing:** no `vercel.json` in `cosora-blogs`; ISR pages render and cache in the default region `iad1`. Measured
2026-11-29: TTFB 0.48–1.17 s from India, `X-Vercel-Id: …::iad1`, even on `HIT`.

**Problem:** every Journal view and every ISR revalidation goes India ↔ US East, and revalidation then goes US East ↔
Sydney (Supabase).

**Solution:** add `cosora-blogs/vercel.json` with `{"regions": ["bom1"]}`, or set the project's Function Region to
`bom1`. Keep one of the two; don't set both.

**Files affected:** `cosora-blogs/vercel.json` (new), or the project setting only.

**Must remain unchanged:**
- every Journal URL and the www rewrite;
- ISR windows;
- `api/revalidate` (admin publish → page refresh);
- the IndexNow key file;
- sitemap entries;
- canonical tags.

**Security:** none beyond normal. Don't change environment variables.

**Testing:**
- Before and after, measure each page 5 times with `curl -w '%{time_starttransfer}'` and the `X-Vercel-Id` header:
  `/blogs`, one post, one category, `/blogs/about`.
- Publish-to-visible: use the existing revalidate path from Cosora-Admin, or the documented revalidate call on a test
  post only.
- `npm run build` in `cosora-blogs`.

**Acceptance:**
- `X-Vercel-Id` ends in `bom1`.
- Median TTFB ≤ 0.3 s on a cached page.
- Revalidation still updates a page within its window.

**Rollback:** delete `vercel.json` (or reset the region) and redeploy.

---

## Prompt 2: Longer edge-cache life for reference tables (R-4, P0)

**Depends on:** nothing. Mitra decides the life. The default here is 10 minutes, served stale for up to a day.

**Objective:** make signed-out reads of slow-changing tables come from Vercel's edge almost every time.

**Inspect:**
- `api/public-data.ts` (whole file, especially the header comment on takedowns, and `classify`, `argsOk`)
- `src/lib/publicData.ts`
- any test of `api/public-data` (`graphify query "public-data tests"`)
- whether `subscription-create-order` and `subscription-verify-payment` read plan prices server-side

**Existing:** every listed read gets `CDN-Cache-Control: public, s-maxage=60, stale-while-revalidate=120`.

**Problem:** measured 2026-11-29: hit 0.13–0.15 s, miss 0.73–2.3 s (slower than going direct, 0.23–0.95 s). With low
traffic most reads miss.

**Solution:** choose the header per target. Tables `categories`, `attribute_definitions`, `pref_category_map` and
`subscription_plans` get `public, s-maxage=600, stale-while-revalidate=86400`. Everything else keeps the current header
exactly: listings, feeds, ads, reviews, `vendor_profiles`, `products`, catalogues and every RPC. Put the mapping in one
constant with a comment saying why listings stay at 60 s (takedowns visible within ~3 min).

**Files affected:** `api/public-data.ts`; its test file if one exists. Add a small test if none does.

**Must remain unchanged:**
- the allow-lists (`RPCS`, `TABLES`) and argument checks;
- the anon-key-only rule and the `X-Public-Data: refused` fallback;
- the browser `Cache-Control: public, max-age=0, must-revalidate`;
- signed-in reads going direct;
- `no-store` on errors.

**Security:** no new table or RPC may be added to the allow-list in this change. Confirm that plan prices used for
payment are read server-side. If they are not, keep `subscription_plans` at 60 s and say so.

**Testing:**
- Unit: the header per target.
- Preview deployment: `curl -D -` on a reference read and a listing read; check `CDN-Cache-Control`.
- `npm run build`; the Playwright public specs.

**Acceptance:**
- Reference reads show the new header; all others are byte-identical to before.
- On the preview, a second request to a reference read within 10 minutes is a `HIT`.

**Rollback:** revert the commit; the single header returns.

---

## Prompt 3: Real-user web vitals (R-3, P0)

**Depends on:** nothing. D-4 = "own table" (speed plan §6).

**Objective:** collect LCP, INP, CLS, FCP and TTFB from real visitors, and show a 7-day p75 per route in Cosora-Admin.

**Inspect:**
- `src/main.tsx`
- `src/lib/analytics/clarity.ts` (how analytics consent is checked)
- `src/lib/queries/engagement.ts` and the `log_engagement_events` migration (the batching, rate-limit and per-session
  cap pattern to copy)
- `scripts/perf/bundle-budget.mjs`
- Cosora-Admin System Health page (`graphify query "System Health page"` in `cosora-admin`)
- `documentation/claude.md` rules on definer functions and RLS

**Existing:** no field metrics at all; Clarity loads after `load`.

**Problem:** every target is a lab number from one machine. INP has never been measured. The hi/gu and seller shares
are unknown.

**Solution:**
1. Add the `web-vitals` npm package (state its gzip size in the commit). Import it dynamically after `load`, never in
   the first script.
2. Report each metric once per page view with:
   - the route **pattern** (`/product/:id`, never ids or query strings);
   - `lang`;
   - side (`anon` / `buyer` / `seller`);
   - `navigator.connection.effectiveType` if present;
   - a device class (from `deviceMemory` and `hardwareConcurrency`);
   - the build hash.
3. Queue the metrics and send them on `visibilitychange === "hidden"` / `pagehide` via `navigator.sendBeacon` to the
   RPC endpoint. Fall back to `fetch(keepalive)`.
4. Send only when the analytics consent answer allows it.
5. Migration: an `admin.web_vitals` table (RLS on, no browser grants).
6. Migration: `public.log_web_vitals(p jsonb)`, security definer, `search_path ''`, granted to anon and authenticated.
   It must:
   - validate the metric names, numeric ranges, string lengths and the route pattern;
   - accept at most 10 entries per call;
   - apply a per-session daily cap like the engagement RPC;
   - insert only.
7. Add a daily prune job (90 days). It is a new job, so it needs Mitra's yes.
8. Add a p75 view per route and metric for 7 days, readable by admins only. Show it in Cosora-Admin System Health.

**Files affected:**
- `package.json`
- `src/lib/analytics/webVitals.ts` (new)
- `src/main.tsx` (one deferred import)
- one migration
- `cosora-admin` System Health

**Must remain unchanged:**
- the first-load script size (`bundle-budget` must pass with the same numbers ± 0.5 KB);
- Clarity;
- engagement logging;
- sign-in;
- every page's behaviour (fire-and-forget, errors swallowed).

**Security:**
- No user id, email, phone or full URL is stored.
- The RPC refuses oversized or invalid input.
- No browser role can read the table.
- Add the new RPC to the RLS/definer self-checks the repo already runs (`npm run rls:check`).

**Testing:**
- SQL tests in a rolled-back transaction: valid insert, oversized, bad metric, cap reached.
- Playwright: with consent off, no beacon; with consent on, one beacon on `pagehide` whose payload matches the schema.
- `npm run build` budget; `npm run typecheck`; `npm run lint`.

**Acceptance:**
- After deployment, rows arrive from production visits.
- The admin view shows p75 per route.
- The first load is unchanged.

**Rollback:** remove the import (stops collection); a follow-up migration drops the RPC, view and job. The table may
stay.

---

## Prompt 4: Image CDN pilot, measurement only (R-1 step 1, P0)

**Depends on:** Mitra creating (or authorising) a Bunny CDN pull zone. Do not change the app in this prompt.

**Objective:** find out, with numbers, whether a Bunny pull zone in front of public Supabase Storage serves Cosora's
photos much faster in India than Supabase does today.

**Inspect:**
- audit §1.3 item 1 and §2.3 R-1
- `src/lib/thumbs.ts`, `src/lib/storageUrl.ts`
- `storage.buckets` (read-only SQL: which buckets are public)

**Existing:** measured 2026-11-29, five thumbnails 0.55–2.2 s to first byte (`CF-Cache-Status: HIT`, MAA); Supabase
transformations answer 403 on the Free plan.

**Solution (pilot):**
1. Pull zone with origin `https://vxdhhgdfubqedfpwfyrb.supabase.co/storage/v1/object/public/` on Bunny's default
   hostname (no DNS change). Bunny Optimizer is optional in the pilot; test with and without it if available.
2. Pick 20 random thumbnails and 5 full photos with read-only SQL on `storage.objects` (`product-thumbs`,
   `product-images`, excluding `/office/`, `/kyc/` and any non-public bucket).
3. Fetch each one 3 times from this machine, direct and through the pull zone, recording TTFB, total time, size,
   cache header and PoP.
4. Optimizer: `?width=240` and `?width=480` sizes and the WebP byte savings.
5. Repeat after 1 hour, to see whether the cache keeps the file.

**Files affected:** only the new report `documentation/image-cdn-pilot-<date>.md`, and a scratchpad script.

**Must remain unchanged:** everything in the app, Storage and the database.

**Security:**
- Never request a private bucket through the pull zone, and confirm the zone cannot serve one: request a
  `business-docs` path and expect the origin's 400/404.
- Don't put any key in the pull zone.

**Acceptance (the report must state):**
- median and p90 TTFB, direct vs CDN, cold and warm;
- bytes saved with Optimizer;
- the cost at current and 10× traffic, from Bunny's current pricing page;
- a clear go / no-go for prompt 5.

**Rollback:** delete the pull zone.

---

## Prompt 5: Image CDN rollout (R-1 step 2, P1)

**Depends on:** prompt 4 with "go", and Mitra's D-3 decision.

**Objective:** serve public listing photos, thumbnails and site pictures through the CDN, with automatic fallback to
Supabase, without changing any stored URL.

**Inspect:**
- `src/lib/thumbs.ts`, `src/lib/storageUrl.ts`
- `src/components/buyer/CardPhotos.tsx` (`ThumbImg`, fallback)
- every place that builds a public Storage URL (`graphify query "public storage url builders"`, then
  `grep -rn "storage/v1/object/public" src`)
- the `vercel.json` CSP (`img-src`)
- the product takedown and photo-delete flows: the moderation migration of 2026-11-18/19, `product-thumbs` deletes,
  and the registration-uploads sweep (`supabase/functions/registration-uploads-sweep`)
- Cosora-Admin moderation previews

**Existing:** browsers fetch `https://vxdhhgdfubqedfpwfyrb.supabase.co/storage/v1/object/public/<bucket>/<path>`.

**Solution:**
1. `VITE_IMAGE_CDN` (empty = off). One helper, `cdnUrl(url)`, rewrites only URLs that start with the public Storage
   prefix **and** whose bucket is in an explicit allow-list (`product-thumbs`, `product-images` excluding
   `/office/`, plus the site-picture buckets confirmed public in prompt 4). It returns the input unchanged otherwise.
2. Use it at render time in `thumbUrl()` and in the shared image components. Never write CDN URLs to the database.
3. On image error, retry once with the original Supabase URL, before the existing thumbnail → full-photo fallback.
4. CSP `img-src`: add the CDN host. Report-only first, then enforced (follow the repo's CSP process,
   `npm run csp:sync`).
5. Purge: when a listing photo or its thumbnail is deleted (takedown, seller delete, account deletion,
   registration-uploads sweep), purge its CDN paths. Bunny's purge API is called from the edge functions that already
   delete files, with the API key as a function secret. Database code never calls it. List every deleting path and
   cover each one.
6. Optimizer sizes (if adopted): `srcset` 240w/480w with `sizes` from the card grid on `ThumbImg` only.

**Files affected:**
- `src/lib/thumbs.ts`, `src/lib/storageUrl.ts`
- image components
- `vercel.json` (CSP)
- the edge functions that delete Storage files
- `documentation/claude.md` (a new rule: public pictures go through `cdnUrl`; deletes purge)

**Must remain unchanged:**
- private buckets and signed URLs (KYC, business-docs, invoices, support files, RFQ attachments if private);
- upload paths;
- `product-thumbs` generation;
- moderation decisions;
- every stored URL.

**Security:** an allow-list, not a deny-list; a unit test proving that `business-docs`, `office`, `kyc` and signed URLs
are never rewritten; the purge key stays server-side only.

**Testing:**
- Unit tests for `cdnUrl`.
- Playwright: every image surface (audit Document 4 row R-1).
- With the CDN host blocked (`page.route` abort), images still load from Supabase.
- Takedown on a `[LOADTEST]` listing → CDN returns 404 within the purge window.
- `npm run perf` home and search before and after: median of 3, same day.

**Acceptance:**
- Home and search phone LCP at least 0.5 s lower (median of 3).
- No 4xx images.
- CSP report endpoint quiet for 24 h.
- Purge proven.

**Rollback:** unset `VITE_IMAGE_CDN` and redeploy (all URLs go back to Supabase). Leave the purge calls in; they are
harmless with no zone, or remove them.

---

## Prompt 6: Perf script additions (R-12, P1)

**Depends on:** nothing.

**Objective:** make `scripts/perf/page-speed.mjs` measure what the audit found missing, without changing what it
already reports.

**Inspect:**
- `scripts/perf/page-speed.mjs` (whole)
- `scripts/perf/urls-public.json`, `urls-seller.json`
- `speed-retest-2026-11-29.md` §1 (CDP stubbing, why not `page.route`)
- the synthetic population docs (`technicalimplementation.md` → "Load testing"; `[LOADTEST]` accounts)

**Existing:** FCP, LCP, CLS, TBT, data and network done, request, script and image KB, Supabase calls, cache counts,
oversized images, DOM nodes; median of 3 plus a warm visit; writes stubbed through CDP.

**Solution:**
1. Add `ttfb`: the document `responseStart`, and the LCP element's image request TTFB.
2. Add `--interact`: per page, one scripted interaction from a small map (open filters on search, tap the first card on
   home), measuring the worst `event` entry duration (INP proxy) with `PerformanceObserver({type: "event",
   durationThreshold: 16})`.
3. Add `--journeys`: home → product, search → product, Seller Home → Products. Measure from tap to the next page's
   largest image or heading painted (SPA, no full load).
4. Add a `perf:key` npm script: 8 pages, 3 runs, comparing against the newest saved JSON. Exit non-zero on > 20 %
   worse median LCP or more Supabase calls on any page.
5. Allow the seller list against production with `--auth` for a `[LOADTEST]` seller (read-only pages, writes stubbed
   as now). Document that a real seller's session must never be used.

**Files affected:** `scripts/perf/page-speed.mjs`, `package.json` (one script), `scripts/perf/README` or the header
comment.

**Must remain unchanged:** existing output fields and their meaning (so old JSON stays comparable); the stubbing of
writes; Clarity and GA blocking.

**Security:** never write to production. Stubs must cover every non-GET request on the journeys too. Add a check that
aborts the run if any unstubbed POST, PATCH or DELETE reaches Supabase.

**Testing:**
- Run on 3 pages with `--interact --journeys` against `perf:local`, then production.
- Confirm in Supabase edge logs that no write came from the run.

**Acceptance:** the new fields appear; old fields match a run of the old script within noise; `perf:key` fails on a
deliberately slowed local build.

**Rollback:** revert the script.

---

## Prompt 7: Load test re-run before launch (R-13, P1)

**Depends on:** prompt 6 is helpful but not required.

**Objective:** measure today's database and API capacity on the Free plan, with today's call patterns, so the
plan-tier decision rests on numbers.

**Inspect:**
- `scripts/load/marketplace.k6.js`, `analyze.mjs`, `mint-tokens.mjs`
- `documentation/changelog.md` entry of 2026-09-23 (Master Prompt 12 Part F: results and safety rules)
- `technicalimplementation.md` → "Load testing"
- `api/public-data.ts`

**Existing:** 2026-09-23: 50 VUs p95 645 ms, ~128 req/s steady, peak 29/60 connections, after fixing the
health-check scan.

**Solution:**
1. Confirm the synthetic population and `[LOADTEST]` rows still exist (read-only SQL).
2. Update the script's calls to match today's app: batched `log_engagement_events` is excluded as before, and
   feed/search selects are copied from `src/lib/queries/*` as of today.
3. Run 10 → 50 VUs (60 s steps) and the no-think probe.
4. Separately, a 5-minute signed-out scenario against `https://www.cosora.in/api/public-data` at ≤ 10 VUs, to see
   hit rate and latency under steady traffic. Say in advance that it bills Vercel invocations.
5. Sample `pg_stat_activity` every 5 s, and `postgrest_logs` for `PGRST003`.
6. Note whether any every-minute cron job coincides with the slow seconds (feeds R-5).

**Files affected:** `scripts/load/marketplace.k6.js` (selects only), a new report `documentation/load-test-<date>.md`.

**Must remain unchanged:**
- no payments, OTP sends, emails, WhatsApp or SMS (check `notification-dispatch` has nothing queued for `[LOADTEST]`
  accounts before and after);
- no real vendor's counters;
- no engagement events;
- searches only on terms with cached embeddings.

**Security:** tokens stay out of the repo (scratchpad); k6 runs as a verified binary from the scratchpad.

**Acceptance (the report states):**
- p50, p95 and p99 and errors per level;
- the level at which `PGRST003` or p95 > 1 s first appears;
- peak connections;
- edge-cache hit rate;
- a recommendation on the plan tier (Free vs Pro + compute size) for the `todo.md` 10,000-user target.

**Rollback:** n/a (measurement). Remove any rows the run created beyond `[LOADTEST]` (there should be none).

---

## Prompt 8: Hindi/Gujarati core catalogue (R-6, P1)

**Depends on:** prompt 3 data on the hi/gu share helps decide; Mitra may go ahead without it.

**Objective:** a Hindi or Gujarati first visit waits only for a small core catalogue before the first paint; the rest
of the strings load with their pages.

**Inspect:**
- `src/main.tsx` (`catalogReady`)
- `src/lib/i18n.ts` (`loadCatalog`, the `hi`/`gu` import map)
- `src/i18n/hi.json`, `gu.json`, `external-strings.json`
- `scripts/i18n-coverage-check.mjs`
- the eager files in the first script (audit §2.1 R-9 list: shell, Landing, NewArrivals, Login, Register,
  OtpVerify, AuthCallback, layout, buyer cards)

**Existing:** one 940 KB (249 KB gzip) file per language, awaited up to 3 s before rendering anything.

**Solution:**
1. Split each catalogue by key prefix or by a generated list of keys used under each route's import graph: `core`
   (every key used by eager files) plus areas such as `seller`, `rfq`, `help` and `account`.
2. `main.tsx` awaits `core` only (keep a cap; propose 2 s).
3. Each area loads when its first page imports, and the app re-renders on arrival. A missing key shows English for at
   most that moment, the same as today's fallback.
4. Extend `i18n:check` so the build fails when an eager file uses a key not in `core`.

**Files affected:** `src/lib/i18n.ts`, `src/main.tsx`, the `src/i18n/` files (generated split, keep the sources as they
are), `scripts/i18n-coverage-check.mjs`, `vite.config.ts` only if needed for JSON chunking.

**Must remain unchanged:**
- every translation's text;
- the language switch;
- English as the default;
- OTP and sign-in screens fully translated on first paint (they are core);
- no English flash on core screens.

**Security:** none beyond normal.

**Testing:**
- `npm run i18n:check`.
- Playwright in `hi` and `gu`: Landing, buyer home, product, Login/OTP, Seller Home, Help. Screenshot at first paint:
  no English on core screens.
- A runtime switch en → hi → gu → en.
- `npm run build` (sizes).
- `npm run perf --only /terms` with `lang=hi` set in storage: before and after, median of 3.

**Acceptance:**
- `core` ≤ 60 KB gzip per language.
- Hindi first-visit FCP on `/terms` (phone profile) at least 1 s lower.
- No missing-key regressions.

**Rollback:** revert. The single-file import returns.
