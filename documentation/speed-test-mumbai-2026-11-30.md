# Speed test after the move to Mumbai: final report (2026-11-30)

Mitra (2026-11-30): "run a complete speed test and compare from previous findings". Tested: production
(www.cosora.in, buyer main `1276fcc`, database in Mumbai), signed out, from one laptop in India. The browser tests
answered the writes they caught locally, and the layer probe only made signed-out reads.

## 1. Results in brief

- **Desktop is faster.** In both live runs, all 8 key pages showed their main content (LCP) sooner than in the last
  Sydney run. `/terms`, which makes no database calls, was faster too, so some of the gain isn't the database move.
- **Phones: no clear change overall.** The median key page took 4.63 s in the last Sydney run, and 4.75 s and 4.62 s
  in the two Mumbai runs.
- **Search improved most, mainly from new code.** In side-by-side tests, the new code showed a phone's main content
  about 1.6–1.8 s sooner, in all 12 rounds. The move made little difference to that time on phones. On desktop, both
  helped.
- **Database requests respond much faster.** On an open connection, the first byte of the product feed took 72 ms
  instead of 329 ms, and search took 57 ms instead of 305 ms. In the desktop comparison, page data arrived sooner with
  the database in Mumbai in all 5 rounds on search, product and store, and in 3 of 5 on New Arrivals.
- **Since 27 November:** phone LCP is lower on 32 of the 33 public pages. The exception is `/seller`, which was a much
  smaller page then. This covers every change since then, not just the move.
- **Worse:** phone blocking time (TBT) is higher than on 27 November on 16 of the 17 app pages outside the key set
  (median 47 → 255 ms). Vercel's first-byte times were also higher than on 29 November. Neither cause is known (§6).

## 2. How to read the results

- **Phone** means Lighthouse's mobile defaults (4× CPU slowdown, 150 ms latency, 1.6 Mbps), and **desktop** has no
  throttling. Each 28–30 November live phone figure is the median of 3 cold loads. The 27 November figures average two
  single runs. Each live desktop figure is a single load, so small differences don't mean much.
- **LCP** is when the main content appears. **TBT** adds up the time beyond 50 ms in long tasks that start after the
  first paint. Treat a TBT figure from one run as accurate to about ±50 %.
- **The comparison in §4 is the best evidence for what caused a change.** It runs three builds in rotating order:
  - A: the last Sydney run's code (`cfb9e80`), using Sydney
  - B: the live code (`1276fcc`), using Sydney
  - C: the live code, using Mumbai

  B minus A shows the code's effect, and C minus B shows the move's. The builds run locally and skip
  `/api/public-data`, the edge cache that live signed-out visitors use. Use them to compare versions, not as live load
  times.
- The live runs compare different days, so network and computer conditions also differ. The tool's "No regression"
  message isn't used as evidence. It only checks for a 20 % rise in LCP and the number of database calls, and it
  appeared in run 1 even though three phone pages were 10–21 % slower.

## 3. Live site: 8 key pages

Both Mumbai runs passed their checks: no Vercel block before or after, 0 navigation errors, the right final addresses,
and the same number of database calls per page as before. **Run 1** was saved at 09:45 UTC and **run 2** at 10:47 UTC.

Run 1's slower phone results didn't recur. Windows logged no switch to battery around run 1, though changes while a
laptop is asleep or off may not be logged. A slower computer is possible but unproven, so both runs are shown.

**Phone LCP, seconds**

| Page | 27 Nov | 28 Nov night | 29 Nov morning | After image CDN | Last Sydney run | Mumbai run 1 | Mumbai run 2 |
|---|---:|---:|---:|---:|---:|---:|---:|
| `/` | 7.8 | 4.2 | 4.0 | 4.1 | 4.1 | 4.2 | 3.9 |
| `/terms` | 4.5 | 3.4 | 2.8 | 3.4 | 3.2 | 3.4 | 3.1 |
| New Arrivals | 12.1 | 7.3 | 6.2 | 6.1 | 5.4 | 6.3 | 4.9 |
| Search | 14.3 | 9.1 | 7.4 | 7.3 | 7.4 | 7.0 | 5.5 |
| Product | 7.0 | 6.2 | 4.6 | 5.0 | 5.2 | 6.3 | 5.0 |
| Store | 7.1 | 4.9 | 4.4 | 4.3 | 4.7 | 5.2 | 4.3 |
| Categories | 7.4 | 6.2 | 5.5 | 3.4 | 3.5 | 3.6 | 3.7 |
| `/seller` (a much smaller page on 27 Nov) | 2.0 | 5.0 | 4.3 | 4.6 | 4.6 | 4.3 | 4.9 |
| **Median of 8** | not calculated | 5.59 | 4.46 | 4.44 | 4.63 | 4.75 | 4.62 |

**Desktop LCP (seconds) and phone TBT (ms)**

| Page | Desktop LCP: last Sydney run | Run 1 | Run 2 | TBT: 27 Nov | Last Sydney run | Run 1 | Run 2 |
|---|---:|---:|---:|---:|---:|---:|---:|
| `/` | 1.0 | 0.7 | 0.7 | 104 | 111 | 288 | 16 |
| `/terms` | 0.8 | 0.7 | 0.5 | 67 | 276 | 520 | 188 |
| New Arrivals | 1.5 | 1.2 | 1.3 | 1,291 | 1,267 | 2,714 | 1,279 |
| Search | 1.7 | 1.1 | 1.1 | 3,469 | 671 | 1,871 | 922 |
| Product | 1.1 | 1.0 | 0.9 | 597 | 752 | 921 | 479 |
| Store | 1.3 | 1.0 | 1.0 | 1,153 | 716 | 1,274 | 512 |
| Categories | 1.4 | 1.3 | 1.0 | 112 | 148 | 479 | 181 |
| `/seller` | 0.9 | 0.6 | 0.7 | 1,150 | 444 | 950 | 318 |

**When the page's own data had arrived (`pageData`, run 2 only, seconds).** No live Sydney run has this figure (§7).

| | New Arrivals | Search | Product | Store | `/seller` |
|---|---:|---:|---:|---:|---:|
| Phone | 3.5 | 4.9 | 4.6 | 4.0 | 3.3 |
| Desktop | 0.9 | 1.0 | 0.8 | 0.8 | 0.7 |

**Moving between pages:** home → product took 1.0 s on Sydney, then 0.6 and 1.1 s on Mumbai. Search → product took
0.9 s, then 0.8 and 0.7 s. These times vary too much to show an improvement.

## 4. What the code and the move each changed

There were two tests. **Test 1** had 7 phone and 7 desktop rounds, and **test 2** had 5 of each. Neither had page
errors or failed database calls, and every version showed the same number of product cards. Database calls matched too,
except on phone search in test 1 (A made 16; B and C made 15).

In test 2, the laptop was on mains power throughout and didn't sleep. A fixed processor task stayed steady, with round
medians of 705–729 ms on phone and 144–152 ms on desktop.

Each LCP cell shows the A / B / C medians. The last column counts the desktop rounds where C was faster than B.

| LCP, ms | Phone, test 1 | Phone, test 2 | Desktop, test 1 | Desktop, test 2 | Move, desktop: rounds faster (tests 1, 2) |
|---|---:|---:|---:|---:|---:|
| `/terms` (control) | 2760 / 2784 / 2704 | 2976 / 2796 / 3024 | 172 / 168 / 168 | 244 / 216 / 240 | 4 of 7, 1 of 5 |
| New Arrivals | 4028 / 4220 / 4260 | 5272 / 4860 / 4964 | 856 / 788 / 708 | 1132 / 1332 / 1472 | 5 of 7, **0 of 5** |
| **Search** | **7528 / 5668 / 5572** | **7664 / 6228 / 6300** | 2936 / 1716 / 1120 | 4372 / 2848 / 2236 | 6 of 7, 4 of 5 |
| Product | 4748 / 4832 / 4940 | 4560 / 4668 / 4968 | 848 / 808 / 528 | 1196 / 1192 / 1304 | 5 of 7, **1 of 5** |
| Store | 4564 / 4588 / 4472 | 4628 / 4496 / 4708 | 696 / 692 / 464 | 1312 / 1080 / 900 | 7 of 7, 4 of 5 |

**When the page's own data had arrived (`pageData`, test 2 only, ms: A / B / C)**

| Page | Phone | Move, phone: rounds faster | Desktop | Move, desktop: rounds faster |
|---|---:|---:|---:|---:|
| New Arrivals | 3848 / 3877 / 3813 | 4 of 5 | 1606 / 1474 / 1357 | 3 of 5 |
| Search | 7136 / 5751 / 5632 | 5 of 5 | 4590 / 2963 / 2130 | 5 of 5 |
| Product | 4700 / 4671 / 4360 | 3 of 5 | 1757 / 1885 / 1278 | 5 of 5 |
| Store | 4537 / 4463 / 4752 | 1 of 5 | 1076 / 1151 / 678 | 5 of 5 |

- **Code:** search is the clear gain. The new code lowered its LCP in 7 of 7 and 5 of 5 phone rounds, and in 5 of 7 and
  5 of 5 desktop rounds.
- **Move, desktop:** LCP on search and store improved in both tests. New Arrivals and product improved in test 1 but
  were slower in test 2. **This corrects the earlier finding that all four pages improved.** Their data still arrived
  sooner in test 2, so data arriving sooner doesn't always bring LCP forward. Why their LCP rose is unknown.
- **Move, phone:** there's no LCP gain that holds up in both tests.
- **Product on phones:** with the code and the move together (C compared with A), LCP was slower in 6 of 7 rounds in
  test 1 (by about 0.1 s) and 3 of 5 in test 2 (by about 0.5 s). That's a possible slowdown, not a proven one.
- **Search TBT on phones** was 569 / 753 / 769 ms in test 1 and 526 / 614 / 819 ms in test 2 (A / B / C). C's median
  was higher than A's both times, but C was higher in only 5 of 7 and 3 of 5 rounds. In test 1 the rise was mostly
  between A and B. In test 2, C was higher than B in 4 of 5 rounds. It's worth profiling, but a slowdown isn't proven.

## 5. The other 25 public pages, compared with 27 November

The results below were all measured on mains power. There were no blocks before or after any batch and no navigation
errors, and every page opened at the right address. The speed tool caught 0 writes, and each page made the same number
of database calls as on 27 November. With the 8 key pages, that covers all 33 public pages on the list. Each row shows
27 Nov → 30 Nov.

| Page | Phone LCP, s | Phone TBT, ms | Phone page size, KB | Desktop LCP, s |
|---|---:|---:|---:|---:|
| `/blogs/about` | 2.8 → 1.7 | 253 → 248 | 366 → 366 | 1.4 → 0.4 |
| `/cosora-studio` | 5.7 → 4.2 | 21 → 75 | 926 → 758 | 2.0 → 0.8 |
| `/video-closeups` | 5.1 → 3.1 | 14 → 83 | 752 → 462 | 3.4 → 0.7 |
| `/help` | 4.8 → 3.6 | 177 → 242 | 778 → 650 | 2.5 → 1.6 |
| `/privacy` | 4.8 → 3.3 | 228 → 633 | 756 → 625 | 1.8 → 0.9 |
| `/refund-policy` | 4.6 → 2.9 | 14 → 37 | 752 → 621 | 1.9 → 0.7 |
| `/contact` | 4.3 → 3.2 | 1 → 350 | 751 → 620 | 2.1 → 0.7 |
| `/grievance` | 4.9 → 2.9 | 49 → 358 | 752 → 621 | 2.1 → 0.4 |
| `/help/guides/complete-verification` | 4.9 → 3.3 | 37 → 235 | 758 → 626 | 2.9 → 0.8 |
| `/blogs` | 3.4 → 1.8 | 327 → 161 | 406 → 405 | 1.1 → 0.5 |
| `/blogs/category/community` | 2.3 → 1.8 | 282 → 147 | 370 → 370 | 1.3 → 0.4 |
| `/blogs/category/company` | 2.5 → 1.7 | 187 → 193 | 368 → 368 | 1.3 → 0.7 |
| `/blogs/authors/cosora` | 2.2 → 1.7 | 229 → 162 | 344 → 344 | 1.4 → 0.4 |
| `/blogs/gsm-explained-fabric-weight` | 2.3 → 2.0 | 278 → 233 | 390 → 390 | 1.7 → 0.5 |
| `/blogs/rfq-that-gets-comparable-quotes` | 2.3 → 1.9 | 190 → 229 | 508 → 508 | 1.4 → 0.5 |
| `/blogs/every-manufacturer-now-verified` | 2.6 → 2.0 | 326 → 266 | 478 → 477 | 1.1 → 0.5 |
| `/home/trends` | 5.4 → 4.6 | 758 → 1510 | 1626 → 1119 | 1.9 → 1.2 |
| `/home/sale` | 6.0 → 4.2 | 111 → 119 | 853 → 560 | 2.4 → 1.0 |
| `/home/for-you` | 4.8 → 3.7 | 47 → 255 | 862 → 548 | 2.3 → 1.0 |
| `/search` | 8.9 → 4.6 | 1195 → 995 | 1585 → 774 | 3.4 → 1.2 |
| `/services` | 5.7 → 4.4 | 309 → 720 | 1197 → 926 | 3.0 → 1.3 |
| `/freelancers` | 4.2 → 3.8 | 42 → 513 | 937 → 816 | 1.8 → 0.9 |
| `/product/fd983490-7dd…` | 6.0 → 5.7 | 573 → 1323 | 1155 → 911 | 3.1 → 1.0 |
| `/recently-viewed` | 4.4 → 3.5 | 46 → 123 | 817 → 688 | 2.0 → 1.0 |
| `/login` | 4.3 → 3.7 | 0 → 158 | 777 → 639 | 1.6 → 0.8 |

| Median | Phone LCP | Phone TBT | Phone page size | Desktop LCP |
|---|---:|---:|---:|---:|
| All 25 pages | 4.6 → 3.3 s (lower on 25) | 187 → 235 ms (lower on 7) | 756 → 621 KB | 1.9 → 0.8 s (lower on 25) |
| 17 app pages | 4.9 → 3.7 s (lower on 17) | **47 → 255 ms (lower on 1)** | 817 → 639 KB | 2.1 → 0.9 s (lower on 17) |
| 8 blog pages | 2.4 → 1.8 s (lower on 8) | 265 → 211 ms (lower on 6) | 380 → 380 KB | 1.3 → 0.5 s (lower on 8) |

**Don't credit all of this to the move.** Code and images changed between these dates, and network or computer
conditions may have changed too. The blog pages got faster even though their sizes barely changed, so conditions may
explain part of the gain.

## 6. What got slower, and what isn't explained

1. **Phone TBT on app pages.** It rose on 16 of the 17 app pages in §5. In run 2, `/terms` and Categories were also
   higher than on 27 November, and the other six key pages were lower.
   - The formula hasn't changed, but it only counts long tasks that start after the first paint. First paint is earlier
     on 16 of the 17 app pages, so work that used to happen before it may now count. This hasn't been tested.
   - `/product/fd98…` doesn't fit that explanation: its first paint was later (3.9 → 4.8 s), and its TBT still rose
     from 573 to 1,323 ms.
   - Other large rises: `/home/trends` (758 → 1,510 ms), `/freelancers` (42 → 513) and `/services` (309 → 720).
2. **Vercel and some Bunny timings** were higher than on 29 November (table below). The database move wouldn't be
   expected to slow the site's HTML or JavaScript. The network is a possible cause, but it wasn't checked.
3. **New Arrivals' images on phones** grew from 599 KB in the last Sydney run to 734 and 753 KB. In the local
   comparison, the old code on Sydney also had a median of 732 KB, which suggests that neither the new code nor the move
   caused the growth. Image weight also varies between loads (1,015–1,343 KB on desktop in test 2). The cause is
   unconfirmed.

**Time to first byte, ms: new connection / open connection.** These are medians of 8 requests on 29 November (Sydney)
and 10 on 30 November (Mumbai), so network changes between the two days are included. Every request counted here
succeeded.

| Layer | 29 Nov (Sydney) | 30 Nov (Mumbai) |
|---|---:|---:|
| Product feed | 718 / 329 | 153 / 72 |
| Search | 577 / 305 | 185 / 57 |
| Video feed | 556 / 324 | 141 / 49 |
| One-row read | 479 / 301 | 190 / 100 |
| Sign-in service health check | 443 / 317 | 181 / 101 |
| Supabase thumbnail | 569 / 93 | 91 / 100 |
| Supabase photo | 293 / 56 | 111 / 30 |
| Supabase video, 256 KB | 379 / 49 | 97 / 38 |
| Bunny thumbnail | 244 / 38 | 187 / 42 |
| Bunny photo | 172 / 82 | **203 / 104** |
| Bunny video, 256 KB | 329 / 49 | 153 / **86** |
| Site HTML (Vercel) | 118 / 32 | **176 / 94** |
| Site JavaScript (Vercel) | 128 / 31 | **149 / 91** |
| Admin panel (Vercel) | 210 / 91 | 236 / 94 |

Bold marks the clearest increases. The smaller ones aren't marked: the admin panel on both connection types, and the
Supabase and Bunny thumbnails on an open connection.

## 7. Corrections to earlier findings

- **"Data ready" (`dataDone`) could be too high.** It included an activity-log request sent about 2 s after the page
  opened. The speed tool's new `pageData` figure leaves out analytics and write calls. LCP, first paint and TBT weren't
  affected.
  - **Product is clearly affected.** In test 2, version A's old figure was 5.8 s and its `pageData` was 4.7 s on phone
    (2.9 s and 1.8 s on desktop). In live run 2, they were 6.3 s and 4.6 s on phone. The earlier live product figures
    can't be corrected exactly.
  - **Search can be slightly affected.** In live run 2 on phone, the old figure was 5.2 s and `pageData` was 4.9 s.
  - On New Arrivals, store and `/seller`, the two figures matched in live run 2 after rounding. Earlier live runs can't
    be rechecked.
  - The region move's comparison script (`region-compare.mjs`) counts every Supabase call too, so its "data ready"
    figures may also be too high.
- **The faster home → product time reported earlier** didn't repeat, so it's withdrawn.
- **"All four database pages are faster on desktop"** is withdrawn (§4).
- **The 29 November `/api/public-data` timing** came from 403 responses, so it isn't valid.

## 8. Results thrown out, and what wasn't measured

- **Sleep:** the laptop slept from 10:56 to 13:12 UTC during the first attempt at test 2. That attempt was thrown out,
  and test 2 was restarted. Both live key-page runs had already finished.
- **Battery:** the laptop was on battery from 13:44:08 to 14:03:17 UTC, apart from a brief reconnection at 14:03. This
  affected the desktop part of test 2 and public batches 1–3. `/help` had 2,068 ms of TBT on battery and 242 ms in the
  rerun on mains power. All four affected tests were thrown out and repeated between 14:21 and 14:48 UTC. The reruns
  had no power change, sleep or block.
- **Vercel block:** during the layer probe, Vercel's protection blocked this computer (403). Affected results were
  thrown out, and testing of the live site stopped until a check returned 200. The probe's 10 back-to-back requests on
  one connection may have caused it, but that isn't proven. The later browser runs weren't blocked.
- **Not timed on their own:** `/api/public-data` and `/blogs`. `/blogs` was measured as a full page (§5), which doesn't
  replace the missing server timing.
- **Not compared before and after the move:** signed-in pages, including seller pages. The 0.4–0.6 s gain suggested for
  seller pages was only an estimate.
- **No real-visitor data.** This is lab data from one computer in India. Check Cosora-Admin › System Health for real
  visitors' web vitals.

## 9. What to look at next

1. **Search on phones.** It's still the slowest key page by LCP (5.5 s in run 2). Profile its TBT at the same time.
2. **Blocking time on New Arrivals (about 1.3 s in run 2), `/home/trends` and product pages.** Profile these first, then
   the other app pages whose TBT rose. Stay on mains power, and compare old and new code side by side.
3. **Vercel's HTML and JavaScript timings.** Measure them again on another day, and from another network if possible,
   before treating this as a website problem. Keep the requests few and well spaced, and stop at the first block.
4. **Real-visitor data.** Check it after a week of traffic. Compare signed-in seller pages too if they matter next.

## Files

Only this report, the speed tool and the 27 November results are in git. The rest are only on this computer.

- **Live key pages:** `perf-key-mumbai.json` (run 1), `perf-key-mumbai2.json` (run 2) and `perf-key-final.json` (last
  Sydney run). The 27 November results are in `scripts/perf/baseline-2026-11-27.json`.
- **Side-by-side comparison, in `.claude/tmp/`:**
  - Scripts: `ab-build.mjs` and `ab-compare.mjs`
  - Test 1: `ab-result-mobile.json` and `ab-result-desktop.json`
  - Test 2: `ab-result-mobile2.json` and `ab-result-desktop3-1.json`
- **Public pages, in `.claude/tmp/ab/`:** `public-1-r1.json` to `public-3-r1.json`, `public-4.json` and
  `public-5.json`. The checks are in `fix-state.json` (batches 1–3 and the desktop rerun) and `public-state.json`
  (use only batches 4 and 5). `.claude/tmp/public-compare.mjs` makes the table.
- **Layer probe, in `.claude/tmp/`:** `latency-probe-mumbai.json`, `latency-probe-final.json` and
  `latency-probe-backend.json`.
