# Image CDN pilot: Bunny pull zone in front of Supabase Storage (2026-11-29)

Mitra (2026-11-29): "i already have a bunny … run it and check", then added the Bunny account API key to the buyer
repo's `.env` (`BUNNY_ACCOUNT_API_KEY`, git-ignored). Performance audit R-1 step 1
(`performance-implementation-prompts-2026-11-29.md`, prompt 4). Measurement only: no app change.

## What was set up

- **Bunny pull zone `cosora-img` (id 7102892), `https://cosora-img.b-cdn.net`,** created through Bunny's API.
- **Origin** `https://vxdhhgdfubqedfpwfyrb.supabase.co/storage/v1/object/public`: public Storage only.
- **Settings:** Standard tier, Asia on, the origin's `Cache-Control` respected (thumbnails and new uploads say one
  year), and the cache varying by query string (for Optimizer's `?width=` later). Optimizer off.
- **Address mapping:** a Storage URL `…/storage/v1/object/public/<bucket>/<path>` is
  `https://cosora-img.b-cdn.net/<bucket>/<path>`.
- The video library's Bunny secrets in Supabase (`BUNNY_API_KEY`, `BUNNY_LIBRARY_ID`, `BUNNY_CDN_HOSTNAME`) are the
  Stream library's and were not used.

## Results (from this machine in India, a fresh connection per request, 2026-11-29 ~06:00 UTC)

Measured on 20 random thumbnails (19–73 KB) and 5 photos of live listings (32–402 KB), 1.7 MB in all. Each file was
fetched direct from Supabase twice and through Bunny three times.

| | First byte, median | p90 |
|---|---:|---:|
| Supabase direct, 1st fetch | 1.12 s | 2.05 s |
| Supabase direct, 2nd fetch | 0.64 s | 1.29 s |
| Bunny, first fetch of a file (a miss: Bunny asks Supabase) | 1.45 s | 1.77 s |
| **Bunny, cached (a hit)** | **0.18 s** | **0.53 s** |

- **Served from Bunny's Mumbai location (`MU1`) 23 of 25 times.** Two photos came from `UK1` (~0.5 s), likely
  Bunny's routing for that request.
- **Every file was byte-identical** through Bunny (same size, `200`).
- **A private file can't be reached through the zone.** A `business-docs` (KYC) path answered `400` through Bunny,
  exactly as Supabase's public URL does. The origin is the public path, so private buckets stay private.
- A miss costs about what Supabase direct costs today (plus Bunny's own hop). After it, everyone that location serves
  gets the file in ~0.2 s.
- Re-check after one hour: see §4.

## What it means

- **Faster pictures.** Listing photos are the largest element on the slowest pages (buyer home, search results).
  First byte for a cached photo falls from ~0.6–1.1 s to ~0.2 s.
- **Less Supabase egress.** Each file is fetched from Supabase about once per Bunny location, not once per visitor.
  That eases the Free plan's 5 GB monthly egress, which images share with the database and Auth.
- **Cost** (Bunny's published rates on 2026-11-29; check the live page before budgeting):
  - $0.03/GB in Asia & Oceania, with a $1/month account minimum.
  - Bunny Optimizer (WebP, resized copies) is $9.50/month per zone, optional.
  - At ~0.6 MB of pictures per first page view: 10,000 views/month ≈ 6 GB ≈ $0.18, so the $1 minimum applies;
    100,000 ≈ 60 GB ≈ $1.80; 1,000,000 ≈ 600 GB ≈ $18.

**Recommendation: go** for step 2 (prompt 5), after Mitra's yes.
- An env-driven URL swap for public buckets only, on an allow-list, with the database URLs unchanged.
- The browser falls back to Supabase if Bunny fails.
- The CDN host is added to the CSP's `img-src`.
- A purge on every delete or takedown path, through the Bunny API from the edge functions. That needs the account
  key as a Supabase secret; it is never put in the browser.
- Optimizer can be judged separately: it adds WebP and sizes, but not speed of delivery.

## 4. One-hour re-check

10:13 UTC: 2 of 25 were still cached (median 0.66 s, p90 3.64 s). This says nothing about how long Bunny
keeps a file: Optimizer was turned on and the zone purged about 15 minutes after the first run, so the cache was
emptied on purpose. Measure retention again after a day of real traffic (the `CDN-Cache` header, or Bunny's
cache hit rate on its dashboard).

## 5. Optimizer and the rollout (Mitra, 2026-11-29: "yes build that also turn on the optimizer")

**Optimizer is on** for `cosora-img`, through Bunny's API: WebP, automatic optimisation, the manipulation engine
(`?width=`), desktop width cap 1600 px, mobile 1200 px, quality 85 / 75. CSS and JS minify are off. The zone was
purged afterwards.

| File | Before | Through Optimizer | `?width=240` |
|---|---:|---:|---:|
| A thumbnail | 42.7 KB JPEG | 35.8 KB WebP | 11.2 KB |
| A full photo | 411 KB JPEG | 398 KB WebP | 24 KB |

- A browser that doesn't take WebP gets the JPEG.
- A miss through Optimizer took 1.4–4.2 s and a hit 0.13–0.37 s.
- Costs $9.50 a month for the zone, on top of the bandwidth.

**The rollout (branch `perf/image-cdn`):**
- **The swap:** `src/lib/imageCdn.ts` `cdnUrl()` rewrites a public Storage URL to the CDN when a picture is shown.
  Stored URLs never change.
  - Allowed: `product-thumbs`, `product-images` (not `office/`, `kyc/` or `contract/` folders) and `site-content`.
  - Never: a private bucket or another project's URL.
  - `VITE_IMAGE_CDN=off` turns it off; another value replaces the host.
- **Where it applies:**
  - Feed cards (CardPhotos tries the CDN thumbnail, then the Supabase thumbnail, then the CDN photo, then the
    Supabase photo).
  - The product page's gallery (`<CdnImg>`).
  - Banners and category pictures (`siteConfig.ts`).
- **The fallback:** a document-wide error listener retries any other CDN `<img>` once from Supabase.
- **CSP:** `img-src` gained `https://cosora-img.b-cdn.net`.
- **Purge:** migration `20261129150000` adds a trigger on `storage.objects`. On a delete, or a replacement (a new
  `version`), of a file in any public bucket (the zone serves any public path to whoever types it, not only what the app rewrites) it asks Bunny to purge `https://cosora-img.b-cdn.net/<bucket>/<path>*`, through
  pg_net, after commit.
  - The key is the Vault secret `bunny_account_api_key`. Without it the trigger does nothing.
  - Errors are swallowed, so a purge never fails a delete.

**Checks:**
- `node scripts/image-cdn-check.mjs`: 12/12.
- Typecheck clean; the build is within the bundle budget.
- Purge trigger, on the local stack in a rolled-back transaction:
  - First version (allow-list only): 3 purges queued, for a replaced photo, a thumbnail whose name has a space, and
    a site picture.
  - The security review then pointed out that the zone serves ANY public file, so the trigger now covers every public
    bucket: 6 purges, with the `kyc/` and `office/` paths and a catalogue added. Nothing was queued for the
    `business-docs` and `invoices` files (private) or for a metadata-only update.
  - Production has the same owner and trigger right on `storage.objects`.
- Browser, on a local production build against production data (signed out, Clarity and web-vitals blocked):
  - New Arrivals: 43 of 43 pictures from the CDN.
  - Categories: 3 of 3.
  - A product page: 14 of 14.
  - With the CDN blocked, every one of them loaded from Supabase and none broke.

Sources: [bunny.net CDN pricing](https://bunny.net/docs/cdn/pricing), [Bunny Optimizer pricing](https://bunny.net/docs/optimizer/pricing),
[bunny.net pricing](https://bunny.net/pricing/).

## 6. Released and tested on production (2026-11-29, Mitra: "realase and then check/test all the real world usecase and do a complete test")

**Released:**
- Migration `20261129150000` was applied with the CLI.
- Main 806cf86 was pushed. It also fixes the security review's finding: the trigger now purges every PUBLIC bucket,
  because the zone serves any public path to whoever types it.
- Main 447189e was pushed after testing found 31 more surfaces reading pictures straight from Supabase (below).
- **Not done: the Vault secret.** Auto mode refused to write the account key into production. Until Mitra runs
  `bash .claude/tmp/store-bunny-key.sh`, nothing is purged: a deleted or replaced public file stays on Bunny until its
  cache expires, which is 30 days for thumbnails. `node .claude/tmp/cdn-purge-test.mjs` is the test to run after.

**Real-world test on www.cosora.in** (`.claude/tmp/cdn-prod-test.mjs`):
- Setup:
  - Production data.
  - Every write, view counter and ad impression was answered locally.
  - Clarity and web-vitals were blocked.
- Run 1, on 806cf86. 38 page visits:
  - signed out, on desktop and phone: home, New Arrivals, Categories, Trends, Sale, search, Video Closeups, two
    product pages, a store;
  - the same with Bunny blocked;
  - the demo buyer: New Arrivals, For You, Following, Saved, Profile, My Quotes, Chat;
  - the demo seller: Seller Home, Products, My Store, Business Profile, Leads, KYC.
  - Result: 0 broken pictures, and with Bunny blocked every picture loaded from Supabase.
  - But Following's new-brands strip and the requirement photo on Seller Home and Leads still came straight from
    Supabase.
  - A sweep found 31 surfaces like that (spotlight rail, recently viewed, saved folders, quotes, reviews, share
    sheet, ads, seller Products, Business Profile, store banner and logo, blogs). All were fixed in 447189e.
- Run 2, on 447189e, 48 page visits:
  - Every public picture came from Bunny, mostly as WebP, at a median of 55–270 ms each.
  - 0 broken.
  - All loaded from Supabase with Bunny blocked, a seller with listings (`zz-mp4-vendor`) included.
  - The only pictures still on Supabase are premises photos, by design.
- Bunny itself:
  - WebP for browsers that take it: 26.8 KB against 35.4 KB of JPEG for a browser that only accepts JPEG.
  - `?width=240` gives 9.7 KB.
  - A KYC file, an invoice, a missing file and a `../` path all answer 400.
  - Hits come from Mumbai (MU1) with Supabase's 30-day `Cache-Control`.
- CSP: the only violation on any page is Clarity's script (`www.clarity.ms/tag`). It has nothing to do with the CDN,
  and the policy is report-only.

**Speed** (`perf-key-cdn.json` against `perf-key-rerun.json`, earlier the same day, phone profile, medians of 3):

| Page | Phone LCP | Image KB | LCP picture's first byte |
|---|---:|---:|---:|
| `/categories` | 5.5 → **3.4 s** | 422 → 363 | 293 → 370 ms |
| `/home/new-arrivals` | 6.2 → 6.1 s | 788 → 749 | 458 → **228 ms** |
| `/search/results` | 7.4 → 7.3 s | 400 → **239** | 233 → 403 ms |
| a product page | 4.6 → 5.0 s | 286 → **174** | 213 → 597 ms |
| a store page | 4.4 → 4.3 s | 493 → **385** | – |

- **The target (phone LCP 0.5 s faster on home and search) is not met.** Those pages' LCP waits for their data: the
  feed calls finish at 3.9 s (New Arrivals) and 6.9 s (search), so a faster picture can't move it much. The next speed
  work for them is the data path, not pictures.
- Blocking time rose on several pages in this run, `/terms` included, which shows no pictures at all. The machine was
  busier; it isn't the CDN.
- Each picture is fetched from Supabase once per Bunny location instead of once per visitor, which eases the Free
  plan's 5 GB egress.
