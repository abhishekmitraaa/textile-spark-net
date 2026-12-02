# Phone speed: plan and results (2026-12-01)

Mitra (2026-12-01): "start optimising the phone speed now to the max". Branch `perf/phone-speed`, local only. Nothing is
released until Mitra says so. Starting point: `speed-test-mumbai-2026-11-30.md`.

## 1. What slows a phone down (measured before any change)

Live code (`1276fcc`) in a local lab, described in §4, with Lighthouse's phone limits (4× slower processor, 150 ms
latency, 1.6 Mbps).

1. **Nothing shows until about 246 KB of script has downloaded and run.** It finishes downloading at about 2.35 s, and
   the first paint comes at 3.1–4.6 s. This affects every page.
2. **Page files load in a chain.** Search and product pages find 25–30 more small files only once the main script runs
   (from 2.5 s to 3.4 s).
3. **Data is requested late.** New Arrivals makes its nine reads at 3.3 s, after a 750 ms render. Only product, store
   and typed-search pages start any reads before rendering.
4. **Files that compete with the photos:**
   - the 65 KB logo, shown about 20 px tall
   - the 63 KB extended-Latin files for Open Sans and Roboto, loaded only for `₹`. Open Sans and Barlow Condensed don't
     even contain `₹`.
   - 58 KB of filter definitions on search
   - the 30 KB animation engine
5. **Rendering happens in long, unbroken tasks.** New Arrivals has tasks of 751, 402 and 768 ms, and search has one of
   468 ms. React doesn't split up a first render or a data update by default.
6. **The landing headline starts see-through**, so it appears about 0.75 s after the first paint.

## 2. Plan

| Phase | Change | Why |
|---|---|---|
| 1 | Smaller logo, a separate `₹` font file, smaller landing and seller pictures, no fade on the landing headline | Saves 60–190 KB on many pages |
| 2 | Cards that haven't changed aren't drawn again, and a first visit's content doesn't wait for a fade. **Splitting the first render was measured and dropped (§5.5)** | Less work, earlier photos |
| 3 | Each route's HTML names its own page files, so they download alongside the main script | Removes the chain |
| 4 | Signed-out visitors' first data starts with the HTML; other pages also start their reads before rendering | Data is ready when the app starts |
| 5 | Pages that don't need each other's code stop sharing it in the first script | Smaller first download |
| 6 | Public pages' HTML carries their first screen, drawn at build time from the real components | Shows content before the script runs |
| 7 | Less work per page: things below the first screen wait, and search's filter definitions load later | Less blocking, earlier photos |

**Not planned:**
- **Server rendering of live data, or moving to Next.js.** That would be a rewrite, and the audit rejected it.
- **Anything in sign-in.** Its pages keep their behaviour, and their forms aren't drawn ahead of the script.

## 3. Rules for this work

- **The app stays the source of truth.** The early HTML is a picture of the app's own first screen, for signed-out
  visitors in English. Anyone else gets the page as it is today. If the early HTML can't be used, the page still loads
  normally.
- **No fixed copies of query addresses.** Early data addresses come from the app's own query code at build time.
- **No content is removed.** A section may appear later, but never less of it.
- **Blocking time is reported two ways.** TBT only counts work after the first paint, so an earlier first paint can
  raise TBT even when there's less work. The results also show **all** blocking time and the longest task.

## 4. How it's measured

`.claude/tmp/lab/lab.mjs` (git-ignored) runs builds side by side, taking turns, after one warm-up round that isn't
counted. It uses HTTP/2 and TLS, and the real `/api/public-data` function with a warm in-memory cache, to act like
Vercel's edge. Only read-only database functions and plain reads reach production. Everything else is answered on this
computer. Tests run on mains power, with Windows' power and sleep events checked. Live results still need checking after
release.

## 5. Results (2026-12-02)

**Status:** released 2026-12-02 at 04:52 IST (Mitra: "Release"; `main` 1276fcc → 5b5a0ee, code at `a4f5938`). Live
checks and the first live speed test are in 5.10.

### 5.1 In brief

- **Phones: the page appears in about 1.1 s instead of about 3.7 s** on the typical key page, and sooner on all 21 pages
  measured. A typical page's main content (LCP) appears at 3.5 s instead of 4.9 s on the key pages, and at 3.3 s instead
  of 4.2 s on the other 13. It's sooner on 20 of the 21 pages; `/freelancers` is explained in 5.4.
- **Desktop:** the first paint is sooner on all 9 pages. Main content is clearly sooner on 6, about the same on 2, and
  mixed on one product page (1,316 → 1,348 ms, faster in 3 of 5 rounds).
- **Same content:** on every page measured, the text and the number of product links match the live code, and no page
  makes more data requests.
- **These are lab results, not live ones.** Measure the live site after the release.

### 5.2 Speed: live code → this branch

The live code is `1276fcc`, and "rounds faster" compares LCP in the same round. Search and Sale were measured at
`a4f5938`. The other key and desktop pages were measured at `1a18568`; `a4f5938` changed only search and Sale after
that. The other 12 public pages were measured again at `a4f5938`, because their first run was noisy (5.6). The median
page is worked out from each page's median.

**Phone: 8 key pages, 5 rounds**

| Page | First paint, s | LCP, s (rounds faster) | Page size, KB | Layout shift |
|---|---:|---:|---:|---:|
| `/` | 3.6 → 1.4 | 4.6 → 1.6 (5/5) | 741 → 436 | 0.051 → 0.000 |
| `/terms` | 3.4 → 1.1 | 3.4 → 1.1 (5/5) | 552 → 374 | 0.000 → 0.000 |
| `/home/new-arrivals` | 3.0 → 1.1 | 4.7 → 3.6 (5/5) | 1311 → 1048 | 0.007 → 0.000 |
| `/product/ffe4…` | 4.5 → 1.0 | 5.2 → 3.8 (5/5) | 732 → 634 | 0.005 → 0.000 |
| `/vendor/04d9…` | 3.9 → 1.0 | 4.6 → 3.4 (5/5) | 997 → 809 | 0.012 → 0.011 |
| `/categories` | 3.2 → 1.0 | 5.3 → 4.1 (5/5) | 913 → 682 | 0.000 → 0.000 |
| `/seller` | 3.8 → 1.1 | 5.2 → 2.4 (5/5) | 881 → 626 | 0.000 → 0.000 |
| `/search/results?q=shirt` | 4.4 → 1.0 | 6.5 → 4.6 (5/5) | 948 → 788 | 0.000 → 0.000 |

**Phone: 13 other public pages (Sale 5 rounds, the rest 3)**

| Page | First paint, s | LCP, s (rounds faster) | Page size, KB | Layout shift |
|---|---:|---:|---:|---:|
| `/home/sale` | 4.0 → 1.2 | 4.4 → 1.2 (5/5) | 505 → 542 | 0.002 → 0.002 |
| `/home/trends` | 4.0 → 1.2 | 5.0 → 2.9 (3/3) | 913 → 861 | 0.001 → 0.001 |
| `/home/for-you` | 4.0 → 3.7 | 4.2 → 4.2 (3/3) | 502 → 432 | 0.002 → 0.002 |
| `/search` | 3.9 → 1.1 | 5.6 → 4.4 (3/3) | 872 → 590 | 0.080 → 0.053 |
| `/services` | 4.2 → 1.2 | 5.1 → 2.2 (3/3) | 878 → 868 | 0.000 → 0.000 |
| `/freelancers` | 4.2 → 1.2 | 4.2 → 4.7 (0/3) | 617 → 605 | 0.001 → 0.001 |
| `/cosora-studio` | 3.6 → 1.1 | 4.5 → 2.0 (3/3) | 688 → 425 | 0.000 → 0.000 |
| `/privacy` | 3.7 → 1.2 | 3.7 → 1.2 (3/3) | 554 → 378 | 0.000 → 0.000 |
| `/contact` | 3.7 → 1.1 | 3.7 → 1.1 (3/3) | 550 → 372 | 0.000 → 0.000 |
| `/help` | 4.1 → 3.5 | 4.1 → 3.5 (3/3) | 429 → 415 | 0.100 → 0.101 |
| `/video-closeups` | 3.4 → 3.1 | 3.8 → 3.5 (3/3) | 554 → 523 | 0.001 → 0.001 |
| `/login` | 3.2 → 3.0 | 4.0 → 3.3 (3/3) | 423 → 469 | 0.000 → 0.000 |
| `/product/fd98…` | 4.7 → 1.0 | 5.7 → 4.0 (3/3) | 765 → 660 | 0.005 → 0.000 |

**Desktop: 8 key pages and Sale, 5 rounds**

| Page | First paint, s | LCP, s (rounds faster) | Page size, KB | Layout shift |
|---|---:|---:|---:|---:|
| `/` | 0.9 → 0.8 | 0.9 → 0.8 (5/5) | 741 → 605 | 0.014 → 0.003 |
| `/terms` | 0.9 → 0.7 | 0.9 → 0.7 (5/5) | 552 → 518 | 0.000 → 0.000 |
| `/home/new-arrivals` | 0.8 → 0.8 | 1.5 → 1.5 (3/5) | 1766 → 1609 | 0.001 → 0.001 |
| `/product/ffe4…` | 1.0 → 0.7 | 1.3 → 1.3 (3/5) | 1098 → 939 | 0.000 → 0.000 |
| `/vendor/04d9…` | 0.9 → 0.7 | 1.7 → 1.2 (5/5) | 1140 → 1040 | 0.000 → 0.001 |
| `/categories` | 0.9 → 0.7 | 1.4 → 1.4 (3/5) | 930 → 836 | 0.000 → 0.000 |
| `/seller` | 0.9 → 0.7 | 1.4 → 0.8 (5/5) | 881 → 758 | 0.000 → 0.004 |
| `/search/results?q=shirt` | 0.9 → 0.7 | 1.4 → 1.2 (4/5) | 1339 → 1180 | 0.000 → 0.000 |
| `/home/sale` | 0.9 → 0.7 | 1.3 → 0.7 (5/5) | 618 → 542 | 0.000 → 0.000 |

### 5.3 Work and blocking time on phones

Search takes the median of 7 rounds, as does Categories; the other four pages take 6. "Before" and "after" mean before
and after the first paint. "Together" adds the two medians. These runs compare `1276fcc` with the build that became
`a4f5938`. The second run overwrote the saved results for Search and Categories, so their rows come from the first run's
printed output. The other four are in `busy-base-fix2.json`.

| Page | Blocking before, ms | Blocking after, ms | Together, ms | Longest task, ms | All main-thread work, ms |
|---|---:|---:|---:|---:|---:|
| Search | 429 → 80 | 932 → 1,018 | 1,361 → 1,098 | 540 → 282 | 3,489 → 3,384 |
| Categories | 521 → 120 | 220 → 524 | 741 → 644 | 299 → 199 | 2,336 → 2,341 |
| `/seller` | 616 → 270 | 518 → 653 | 1,134 → 923 | 400 → 320 | 2,523 → 2,554 |
| Trends | 685 → 226 | 976 → 940 | 1,661 → 1,166 | 474 → 391 | 3,290 → 3,515 |
| Services | 690 → 248 | 404 → 693 | 1,094 → 941 | 440 → 326 | 2,768 → 2,763 |
| Contact | 536 → 185 | 319 → 578 | 855 → 763 | 314 → 246 | 1,902 → 2,079 |

- **Blocking before and after together is lower on all six pages, and so is the longest task.**
- **TBT can still look worse, because it only counts blocking after the first paint.** The page now appears 2–3 s
  sooner, so some work that used to block a blank page is now counted. "After" rose on five of the six pages. The same
  effect may explain the rise since 27 November (30 November report, §6), but that wasn't tested here.
- **Total work is about the same, except on Trends** (7% more, in all 6 rounds) and Contact (9% more, with mixed
  rounds). One possible reason is that the first screen is now drawn twice: once from the HTML, then by the app.

### 5.4 Known limits

- **`/freelancers` LCP is 4.2 → 4.7 s, but the same paragraph is on screen at about 1.2 s.** When the real font arrives,
  the app's copy is 1.7% larger (14,544 → 14,798), so it counts as new main content. Real visitors' figures can show
  this too, on any page whose main content is text.
- **The drawn first screen and early data are for signed-out visitors in English.** Signed-in visitors and those using
  Hindi or Gujarati get the smaller, parallel downloads, but their speed wasn't measured.
- **Fields and buttons on a drawn page do nothing until the app takes over.** Links work straight away.
- **Data pages draw their usual loading state, not products.** Their main photo still waits for the app.
- **Vercel's HTTP/2 behaviour and cold edge-cache requests aren't in these tests.**

### 5.5 Tried and left out

- **Splitting the first render with `startTransition`.** New Arrivals painted later.
- **framer-motion without its layout and drag features (`domAnimation`).** No gain. The profile had put ordinary layout
  time in that library's file.
- **Showing what's below the first screen as a transition.** Chrome then downloaded `loading="lazy"` photos early (167 →
  290 KB on a product page).

### 5.6 Problems found in this work, and fixed before any release

| Problem | How it was found | Fix |
|---|---|---|
| **Sign-in forms would have been hidden for 0.3–0.6 s longer.** They start see-through and need the animation engine | A test of real opacity; Playwright's "visible" ignores it | Only pages with a drawn first screen delay the engine. Login was visible at 3.3 s in the last sign-in test, against 3.4 s on the live code |
| **Desktop search showed 48 products instead of 24**, and read a second page with nothing typed | The final desktop run's product counts | Both "more" markers wait for the first 24. Exact counts match the live code on 8 pages, on phone and desktop |
| Landing's entrances played twice, and its photo moved 48 px when the font arrived | LCP times that varied, then element positions | Entrances play once. The headline font is preloaded, with a narrower stand-in. Layout shift 0.051 → 0 |
| `/search` selected its drawn search box, where typed text would be lost | Screenshots, then a Tab-key test | Drawn pages have no autofocus, and their fields and buttons can't be focused |
| Photos below the first screen downloaded early (5.5) | Page weight | A normal update instead of a transition |

Some runs were thrown out: one was on a build that had stopped, and the first run of the 13 other public pages had an
uneven computer-speed check (658–1,038 ms) and a Windows session change. Windows logged no battery switch or sleep
during any run used here. It logged session changes (event 566), but none during the final runs used in 5.2.

### 5.7 Tests

- **Full production build:** passes, including the route, CSP and bundle-budget checks. The main app script is 90.8 KB
  gzip (148.6 KB on 29 November). With the shared libraries, every page's first scripts are about 208 KB.
- **Browser checks on the production build:** 129 of 129 pass. They cover all 18 drawn pages, signed-in visitors not
  getting a drawn page, Hindi and Gujarati, no JavaScript, failed downloads, menus, dialogs, messages, Back, scrolling
  and desktop. The stricter search checks fail on the build with the 48-product bug, as they should.
- **The project's local tests (on the local database, at `1a18568`): 301 passed, 94 failed, 9 skipped.** Every failure
  was run again on the live code and on this branch:
  - **92 fail on both versions**, 90 of them at the same line with the same kind of error. The two exceptions are
    video sharing, whose order varies and which fails at the same line on the live code in 2 of 3 runs, and a photo queue
    in Cosora-Admin, which wasn't changed.
  - **One was the spec's fault** (New Arrivals' category pictures). It counted them before they appeared. It now waits
    for the first one and passes on both versions.
  - **One fails now and then on both versions** (social links: 3 of 20 runs on the live code, 2 of 20 here). See
    `todo.md`.
- **Twelve of those failures needed the local service on port 8099.** With it running, all 12 gave the same result on
  both versions: 9 passed (including sign-in code tests, Register, test payments and a video upload) and 3 failed.
- **Related tests at `a4f5938`:** 22 passed and 9 failed. Seven of the nine also fail on the live code. The other two
  (Quick Quote and Create New Requirement) failed because recordings saved inside the project folder made the test
  server reload the page. With the recordings saved elsewhere, both passed all 6 runs.
- **Save Playwright's output outside the project folder.** The full run had this problem too, and only on this branch:
  the live copy ran from its own folder. It can make this branch fail more, so it doesn't hide a failure.

### 5.8 Release and after

Pushing to `main` deploys to production. **113 addresses in `vercel.json` now point to the new page files**, so check
these straight after the release:

1. **Addresses:** `/`, the 18 drawn pages, `/login`, `/register`, a seller page and a product page open and refresh with
   a 200, and an unknown address gives a 404.
2. **Drawn pages:** the first screen shows when signed out, but not when signed in or in Hindi or Gujarati. There should
   be no new CSP reports.
3. **Search:** 24 results at first on phone and desktop, then more on scrolling.
4. **Sign-in:** one full sign-in and one sign-up on a real phone.
5. **Speed:** run the live key-page test (`npm run perf:key`) and compare it with the 30 November runs. Space out the
   requests and stop at the first 403. After a week, check real visitors' figures in System Health. Compare first paint,
   LCP and INP; TBT on its own isn't a fair comparison.

To undo it, revert `52ed5fa` to `a4f5938` together and deploy. No database changes are involved. Don't put back only the
old `vercel.json`: `/index.html` is now Landing's page.

### 5.10 Released: the live checks (2026-12-02)

`main` 1276fcc → 5b5a0ee at 04:52 IST (23:22 UTC). The previous production deployment, `textile-spark-3cddgv5q4`, can be put back.
Vercel built it in about 90 seconds, and CI's checks and its live browser tests passed (12 passed, 100 skipped).

**Checked on www.cosora.in**, one request at a time, with nothing written (writes answered on this computer; Clarity,
analytics and web vitals blocked):

- All 113 rewritten addresses and `/` return 200, except `/for-you` and `/service-vendors`, which still redirect (308)
  before the rewrite. Each page names its own files, and all 339 of those files are there.
- An unknown address gives 404. `/app-pages/…` files are `noindex`. `/home`, `/blogs`, the sitemap and robots.txt behave
  as before.
- Both inline scripts' hashes are in the report-only CSP. In Chrome, the only CSP report was Clarity's (already the case).
- In a phone-sized Chrome, the 18 drawn pages each showed their first screen, then the app took over: no errors,
  failed files, repeated reads or horizontal scrolling.
- A signed-in visitor (a stand-in token), Hindi on `/terms` and Gujarati on New Arrivals got no drawn page.
- Search, with and without a term, on phone and desktop: 24 products and one product request at first, then more on
  scrolling (185 and 216).
- `/login` and both steps of `/register` show their fields fully. Nothing was sent.
- A card opens its product; the product page survives a refresh; Back returns to New Arrivals.
- **Not done on the live site:** a real sign-in or sign-up (it would create a real account). Mitra to try on a phone.

**First live speed test**, `npm run perf:key`'s pages and settings (Lighthouse's phone limits, 3 cold runs per page), on
mains power with no power, sleep or session events. It was run once, 25 minutes after the release. It is compared with
the two live runs of 30 November, on another day, so it isn't a matched comparison:

| Page | Phone first paint, s | Phone LCP, s | Phone data ready, s | Data calls | Phone KB | Desktop LCP, s |
|---|---:|---:|---:|---:|---:|---:|
| `/` | 3.1 / 2.6 → 0.8 | 4.2 / 3.9 → 1.1 | – | 0 | 811 → 491 | 0.7 / 0.7 → 0.5 |
| `/terms` | 3.4 / 3.1 → 0.7 | 3.4 / 3.1 → 0.7 | – | 0 | 454 / 623 → 427 | 0.7 / 0.5 → 0.4 |
| New Arrivals | 3.1 / 2.8 → 0.6 | 6.3 / 4.9 → 3.3 | 3.5 → 4.8 | 10 → 9 | 1,380 / 1,409 → 1,163 | 1.2 / 1.3 → 1.5 |
| Search "shirt" | 4.3 / 3.6 → 0.6 | 7.0 / 5.5 → 4.5 | 4.9 → 5.7 | 15 → 13 | 969 / 983 → 812 | 1.1 / 1.1 → 1.3 |
| Product | 5.0 / 4.2 → 0.4 | 6.3 / 5.0 → 3.6 | 4.6 → 4.7 | 15 | 877 / 879 → 792 | 1.0 / 0.9 → 0.9 |
| Store | 4.9 / 4.0 → 0.5 | 5.2 / 4.3 → 3.2 | 4.0 → 3.3 | 7 | 1,072 → 998 | 1.0 / 1.0 → 0.9 |
| Categories | 3.3 / 3.1 → 0.7 | 3.6 / 3.7 → 3.5 | – | 0 | 1,004 / 1,001 → 879 | 1.3 / 1.0 → 0.8 |
| `/seller` | 3.9 / 3.7 → 0.7 | 4.3 / 4.9 → 2.0 | 3.3 → 4.1 | 1 | 954 → 849 | 0.6 / 0.7 → 0.7 |

30 November's two runs are before the arrow. Data ready (`pageData`) exists only for the second.

- **Phone, median page:** first paint 3.6 / 3.4 → 0.6 s, LCP 4.8 / 4.6 → 3.3 s, 962 / 969 → 831 KB. First paint is
  sooner on all 8 pages and LCP on all 8; Categories only just (3.7 → 3.5 s).
- **Desktop:** the median page's LCP is 1.0 / 0.9 → 0.8 s. New Arrivals (1.3 → 1.5 s) and search (1.1 → 1.3 s) are
  slower than on 30 November.
- **Phone data finished later** on New Arrivals (3.5 → 4.8 s), search (4.9 → 5.7 s) and `/seller` (3.3 → 4.1 s),
  although the main content appeared sooner. The edge cache had been emptied by the release 25 minutes earlier, and the
  page's own work now runs earlier and may compete with the data. Not yet explained: run it again on another day.
- Phone TBT (median page 936 / 399 → 642 ms) isn't comparable: it counts only blocking after first paint (5.3).

### 5.9 Files

- **In git:** `scripts/route-pages.mjs`, `scripts/lib/{route-table,critical-css}.mjs`, `src/entry-prerender.tsx`,
  `src/lib/{earlyReads,entrance,preloadPhoto,routeData,toast,whenReady}.ts`, `src/lib/firstScreen.tsx`,
  `src/lib/reads/`, `src/hooks/useAfterFirstPaint.ts` and `components/buyer/LazyModals.tsx`. The rules are in
  `claude.md`.
- **Only on this computer, in `.claude/tmp/lab/`:** `lab.mjs` (speed), `busy.mjs` (blocking), `signin.mjs` (when forms
  can be seen), `counts.mjs` (exact counts), `behave.mjs` (browser checks), `report.mjs` (the tables in 5.2), the saved
  `final-*.json` results and `suite-compare.json`.
