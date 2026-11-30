# Latency test of production: final report (2026-11-29)

Mitra (2026-11-29): "now run a complete latency test and give me the final report". Production (www.cosora.in, main
cfb9e80), measured from this machine in India on the wired connection used for every run today. Read-only: the speed
script answers every write locally, and the network probe only makes signed-out reads.

> **Corrected on 2026-11-30** (`speed-test-mumbai-2026-11-30.md` §7). The "data ready" times below can be too high,
> because the tool also counted an activity-log request sent about 2 s after the page opened. Product is clearly
> affected and search can be slightly affected, but the earlier figures can't be corrected exactly. LCP, first paint
> and TBT aren't affected. Production moved to Mumbai on 2026-11-30, so the Sydney timings below are historical.

## 1. Results in brief

- **The median phone page now becomes usable (LCP) in 4.6–4.7 s.** That's against about 6.2 s on 28 Nov night and 7–14 s on
  27 Nov. Desktop is 0.8–1.7 s on every key page.
- **Search is the slowest page (7.4 s on a phone), then a product page (5.2 s) and New Arrivals (5.4 s).**
  On all three, the page waits for its data, not for scripts or pictures: data finishes at 7.2 s, 6.4 s and 4.1 s.
- **The cause is the distance to the database.** Every call to Supabase (Sydney) costs about 300 ms on an open
  connection and 480–720 ms on a new one, whatever the query does. The same round trip to the site (Vercel Mumbai)
  costs about 30 ms. A page that makes 10–15 Supabase calls, some one after another, pays for that.
- **Pictures are no longer the problem.** From Bunny they cost 150–250 ms on a new connection and 40–80 ms on an open
  one. Since 27 Nov, New Arrivals' image weight fell from 2.4 MB to 0.6 MB and search's from 1.0 MB to 0.24 MB.
- **Moving between pages inside the app takes about 1 s** (home → product, search → product).

## 2. Page loads

Phone profile: Lighthouse's mobile defaults (4× CPU, 150 ms latency, 1.6 Mbps), median of 3 cold loads. Desktop has no
throttling. "After image CDN" is the run straight after the Bunny release; "Final" is this test. The 27 Nov figures are
two single runs, on older code.

**Phone LCP**

| Page | 27 Nov | 28 Nov night | 29 Nov morning | After image CDN | **Final** |
|---|---:|---:|---:|---:|---:|
| `/` (landing) | 7.8 s | 4.2 s | 4.0 s | 4.1 s | **4.1 s** |
| `/terms` | 4.5 s | 3.4 s | 2.8 s | 3.4 s | **3.2 s** |
| `/home/new-arrivals` | 12.1 s | 7.3 s | 6.2 s | 6.1 s | **5.4 s** |
| `/search/results?q=shirt` | 14.3 s | 9.1 s | 7.4 s | 7.3 s | **7.4 s** |
| a product page | 7.0 s | 6.2 s | 4.6 s | 5.0 s | **5.2 s** |
| a store page | 7.1 s | 4.9 s | 4.4 s | 4.3 s | **4.7 s** |
| `/categories` | 7.4 s | 6.2 s | 5.5 s | 3.4 s | **3.5 s** |
| `/seller` (seller landing) | 2.0 s* | 5.0 s | 4.3 s | 4.6 s | **4.6 s** |

\* `/seller` was a much smaller page on 27 Nov.

**What each page waits for (final run, phone)**

| Page | First paint | Data ready | Supabase calls | Blocking time | Image KB | Desktop LCP |
|---|---:|---:|---:|---:|---:|---:|
| `/` | 2.9 s | – | 0 | 111 ms | 141 | 1.0 s |
| `/terms` | 3.2 s | – | 0 | 276 ms | 0 | 0.8 s |
| `/home/new-arrivals` | 3.0 s | 4.1 s | 10 | 1,267 ms | 599 | 1.5 s |
| `/search/results` | 3.7 s | **7.2 s** | 15 | 671 ms | 239 | 1.7 s |
| a product page | 4.5 s | **6.4 s** | 15 | 752 ms | 174 | 1.1 s |
| a store page | 4.4 s | 4.4 s | 7 | 716 ms | 385 | 1.3 s |
| `/categories` | 3.4 s | – | 0 | 148 ms | 364 | 1.4 s |
| `/seller` | 3.5 s | 3.5 s | 1 | 444 ms | 258 | 0.9 s |

- A repeat visit (warm cache) paints in 0.6–1.7 s on every page. 70–91 of the files come from the browser's cache.
- In-app navigation on a phone, tap → next page ready: home → product 1.0 s, search → product 0.9 s.
- Blocking time moves a lot between runs on this machine: `/terms`, which has no data or pictures, went 238 → 559 →
  276 ms today. Treat a single run's TBT as ±50 %.

## 3. Latency of each layer

Medians of 8 requests, each 1.5 s apart. A fresh connection means DNS, TCP and TLS every time, like a first visit. An
open connection means a kept-alive one, like the rest of a visit. The figure is time to first byte; p90 in brackets.

| Layer | Fresh connection | Open connection | Notes |
|---|---:|---:|---|
| Site HTML (Vercel, Mumbai) | 118 ms (221) | **32 ms** | |
| Site JavaScript (Vercel edge, cached a year) | 128 ms (295) | **31 ms** | |
| Admin panel (Vercel) | 210 ms (395) | 91 ms | |
| Supabase API: the buyer feed (`feed_products`) | 719 ms (1,128) | **329 ms** | Sydney |
| Supabase API: search (`search_products`) | 577 ms (940) | 305 ms | |
| Supabase API: Video Closeups feed | 556 ms (870) | 324 ms | |
| Supabase API: one-row table read | 479 ms (1,070) | 301 ms | the same cost as the feed: it's distance, not query time |
| Supabase sign-in service (health) | 443 ms (538) | 317 ms | |
| Supabase Storage thumbnail | 569 ms (861) | 93 ms | Supabase's own CDN once warm |
| **Bunny thumbnail** (WebP) | **244 ms** (354) | **38 ms** | 18 KB against 29 KB |
| Supabase Storage photo | 293 ms (537) | 56 ms | |
| **Bunny photo** (WebP) | **172 ms** (281) | 82 ms | 19 KB against 23 KB |
| Supabase Storage video, first 256 KB | 379 ms (578) | 49 ms | |
| **Bunny video**, first 256 KB | 329 ms (397) | 49 ms | Bunny's first run today: 126 ms |
| Bunny Stream (new library, Singapore) | – | 73 ms seek | tested when the library was made; it holds no videos yet |

- **A Supabase round trip costs about 300 ms, a Vercel one about 30 ms.** A new Supabase connection adds roughly
  200–400 ms more, for DNS, TCP and TLS on top of the round trip.
- On the phone profile (150 ms added latency), the first Supabase call of a visit costs about 1 s before any data
  arrives, and each call after it at least 450 ms.
- Not measured with curl: `/api/public-data` (the edge cache for signed-out reads) and `/blogs`. See §4. The browser
  run shows the edge cache working: the Supabase call counts match every earlier run, so nothing fell back.

## 4. Caveats

- **Vercel's automatic DDoS protection challenged this machine** (`X-Vercel-Mitigated: challenge`, a 403 checkpoint
  page). It started while the 33-page sweep and the first probe ran together, and it stayed on `/api/public-data` and
  `/blogs` for the rest of the test.
  - The site was not down: the same addresses fetched from outside returned real pages and JSON.
  - The interrupted 33-page sweep was discarded, and the key-page sweep ran alone afterwards.
  - Vercel's firewall overview needs the Pro plan, so its settings couldn't be read. There are no custom firewall
    rules.
  - Lab speed runs against production should stay small and paced.
- **The network was busier in the second half of the test.** TLS handshakes rose from about 55 ms to 60–180 ms.
  Comparisons are made within one run only. Fresh-connection p90s are noisy.
- **This is lab data from one place.** Real visitors' numbers are in Cosora-Admin › System Health (web vitals, live
  since this morning). Look again after a week of traffic.

## 5. What would make it faster, in order of payoff

1. **Fewer Supabase round trips on search, product and New Arrivals** (10–15 calls each, some in sequence).
   - Fold each page's first-screen reads into one RPC, as `feed_products()` did for the feeds.
   - Or let signed-out search use the edge cache: `search_products` isn't on `/api/public-data`'s list.
   - Each round trip removed saves at least 300 ms, and 450 ms or more on a phone.
2. **Preconnect.** `index.html` has no `<link rel="preconnect">`. Hints for the Supabase API and
   `cosora-img.b-cdn.net` would open those connections while the script downloads. That's about three round trips
   (450 ms or more on a phone) off the first data call and the first picture. A small, safe change.
3. **Moving the database nearer India** (D-2, dropped on 2026-11-28) remains the biggest single lever. Mumbai would
   cut each call from about 300 ms to roughly 30–60 ms. It's a project of its own, and `scripts/region-move` is kept
   for it.
4. **New Arrivals' blocking time** (1.3 s on the phone profile) is the largest left on a key page. Profile it the way
   `/` and `/seller` were today.

## Files

- `perf-key-final.json`: the page-load run (git-ignored, beside the earlier `perf-key-*.json`).
- `.claude/tmp/latency-probe-final.json` and `.claude/tmp/latency-probe-backend.json`: the layer probe.
- `.claude/tmp/latency-probe.mjs`: the probe (paced, read-only).
- `.claude/tmp/perf-compare.mjs`: the comparison tables.
