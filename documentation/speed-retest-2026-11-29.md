# Speed re-test after the speed plan, and files served that nothing needs (2026-11-29)

Mitra (2026-11-28): "test the speed of everything and compare it with the original speeds, and also check for the
files which are not needed but Supabase and Vercel still serve". Measured the night of 2026-11-28/29 on production
`main` b9a0d04 (seller pages: the same commit built against the local stack). Baseline:
`speed-build-plan-2026-11-27.md` §2 and `scripts/perf/baseline-2026-11-27.json`. Nothing was written to production and
nothing was deleted.

## 1. How

- Same script, pages and profiles as the baseline (`scripts/perf/page-speed.mjs`; phone = 4× CPU, 150 ms, 1.6 Mbps;
  desktop = no throttling). **Now: median of 3 runs. Before: the average of the two single-run sweeps of 2026-11-27**
  (`/` uses its re-measured values, as the plan did).
- **One fix to the script first.** It answered analytics writes with Playwright's `page.route()`, which switches the
  browser cache off for the page, so every "warm" (repeat) visit re-downloaded everything. It now intercepts through CDP
  (`Fetch.enable` on `/rest/v1/*` only), which leaves the cache alone, and counts the edge-cache reads
  (`/api/public-data`) as data calls. Analytics calls (`increment_*`, `log_*`, ad impressions) are still answered
  locally; checked on a product page.
- Because of that fix the baseline's warm column was measured with the cache off. To separate the two, five pages were
  also re-run the old way (cache off): §2.3.
- Seller pages: local stack, the test vendor as before, served with a year-long cache on `/assets` like Vercel. The
  local database is on this machine, so these understate production by the Sydney round trips, as in the baseline.

## 2. Results

### 2.1 Public and buyer pages (production)

Median phone LCP **4.8 s → 3.5 s**; repeat visit **3.7 s → 0.8 s** (see §2.3); 31 of 33 pages faster by more than 10 %,
1 the same, 1 slower.

| Page | Phone LCP before → now | Change | Blocking time (TBT) | Data calls | Transfer KB | Repeat visit | Desktop LCP |
|---|---:|---:|---:|---:|---:|---:|---:|
| Buyer home `/home/new-arrivals` | 12.1 → 6.7 s | −45 % | 1291 → 818 ms | 11 → 10 | 3313 → 1680 | 10.9 → 1.0 s | 4.9 → 0.8 s |
| `/search/results?q=shirt` | 14.3 → 7.6 s | −47 % | 3469 → 406 ms | 40 → 16 | 1985 → 1168 | 7.6 → 1.3 s | 6.8 → 1.3 s |
| `/search` | 8.9 → 5.4 s | −39 % | 1194 → 424 ms | 4 → 4 | 1584 → 1083 | 6.0 → 1.2 s | 3.4 → 0.9 s |
| Store `/vendor/04d9d594…` | 7.1 → 4.3 s | −39 % | 1152 → 221 ms | 7 → 7 | 1788 → 1066 | 6.8 → 1.5 s | 2.9 → 1.1 s |
| Product `ffe46099…` | 7.0 → 5.4 s | −23 % | 596 → 315 ms | 15 → 15 | 1000 → 840 | 4.8 → 1.1 s | 3.8 → 0.8 s |
| Product `fd983490…` | 6.0 → 4.5 s | −25 % | 573 → 361 ms | 15 → 15 | 1155 → 1007 | 4.8 → 1.2 s | 3.1 → 0.8 s |
| `/categories` | 7.4 → 4.7 s | −36 % | 112 → 40 ms | 0 | 1172 → 861 | 5.9 → 1.3 s | 2.8 → 0.7 s |
| `/` (Landing) | 5.8 → 4.0 s | −32 % | 104 → 95 ms | 0 | 998 → 816 | 5.0 → 1.7 s | 7.3 → 1.6 s |
| `/seller` ¹ | 4.0 → 4.6 s | +15 % | 1150 → 275 ms | 0 → 1 | 1299 → 929 | 2.0 → 1.2 s | 3.7 → 0.8 s |
| `/home/trends` | 5.4 → 4.6 s | −15 % | 758 → 487 ms | 5 | 1626 → 1203 | 4.8 → 1.2 s | 1.9 → 0.6 s |
| `/home/sale` | 6.0 → 4.0 s | −34 % | 110 → 55 ms | 3 | 853 → 712 | 3.7 → 1.0 s | 2.4 → 0.7 s |
| `/home/for-you` | 4.8 → 3.6 s | −24 % | 46 → 18 ms | 3 | 862 → 729 | 3.2 → 0.9 s | 2.3 → 0.7 s |
| `/video-closeups` | 5.1 → 3.3 s | −36 % | 14 → 28 ms | 2 | 752 → 609 | 4.5 → 0.5 s | 3.4 → 1.0 s |
| `/services`, `/freelancers` | 5.7, 4.2 → 4.2, 3.4 s | −27, −19 % | ≤ 308 → ≤ 64 ms | 0 | ~1070 → ~850 | 4.2, 3.8 → 1.0, 0.6 s | 3.0, 1.8 → 0.6 s |
| `/help`, help guide | 4.8, 4.9 → 4.1, 3.5 s | −14, −29 % | ≤ 177 → ≤ 91 ms | 2, 1 | ~770 → ~620 | 3.7, 4.0 → 1.0, 0.5 s | 2.5, 2.9 → 1.2, 1.1 s |
| Text pages (Terms, Privacy, Refund, Contact, Grievance, Login, Recently viewed) | 4.3–4.9 → 2.9–3.5 s | −20 to −40 % | 0–228 → 0–168 ms | 0 | ~760 → ~610 | 3.1–3.7 → 0.5–0.9 s | 1.6–2.1 → 0.4–0.7 s |
| `/cosora-studio` | 5.7 → 4.0 s | −29 % | 21 → 17 ms | 0 | 926 → 743 | 4.8 → 1.1 s | 2.0 → 0.7 s |
| Journal `/blogs…` (8 pages) ² | 2.2–3.4 → 1.8–2.5 s | −47 to +7 % | 186–327 → 158–341 ms | 1–3 | unchanged | 1.1–1.9 → 0.3–0.6 s | 1.1–1.7 → 0.4–0.6 s |

¹ The largest element on `/seller` is now the video's poster picture (`seller-video-poster.jpg`, §9.1 of the plan); the
embedded YouTube player it replaced never counted. The page paints the same way and blocks the phone for far less time
(TBT 1150 → 275 ms), so the higher LCP is the yardstick moving, not the page getting slower.
² The Journal is a separate app the plan didn't change; its first-visit figures moved within run-to-run noise
(`/blogs/gsm-explained-fabric-weight` 2.3 → 2.5 s). Its repeat visits look faster only because of the script fix.

### 2.2 Seller pages (local stack)

Median phone LCP **5.0 s → 4.2 s**; repeat visit **4.2 s → 1.3 s**; 15 of 18 faster by more than 10 %, 3 the same,
none slower. Data calls per page are unchanged (19–36): Phase 5.2/5.3 were measured and not built.

| Page | Phone LCP before → now | TBT before → now | Data calls | Transfer KB | Repeat visit |
|---|---:|---:|---:|---:|---:|
| Seller Home | 5.4 → 4.4 s | 922 → 457 ms | 20 → 19 | 894 → 608 | 4.8 → 1.5 s |
| My Store | 5.2 → 4.2 s | 332 → 155 ms | 21 | 861 → 577 | 4.0 → 1.2 s |
| Products | 5.7 → 4.1 s | 114 → 44 ms | 20 | 861 → 566 | 4.4 → 1.9 s |
| Upload | 5.0 → 4.6 s | 372 → 101 ms | 20 | 1411 → 1194 | 4.8 → 1.3 s |
| Leads | 4.4 → 3.8 s | 252 → 36 ms | 25 | 896 → 573 | 4.0 → 1.1 s |
| Analytics | 6.0 → 4.5 s | 204 → 126 ms | 36 | 1053 → 661 | 4.7 → 1.5 s |
| Advertisements | 5.6 → 4.8 s | 942 → 486 ms | 30 | 1224 → 887 | 4.8 → 1.7 s |
| Subscription | 4.7 → 4.3 s | 435 → 349 ms | 25 | 997 → 713 | 4.2 → 1.3 s |
| My Payments | 3.8 → 3.2 s | 168 → 330 ms | 21 | 890 → 631 | 3.3 → 0.6 s |
| Business Profile | 4.9 → 4.2 s | 424 → 161 ms | 28 | 880 → 640 | 4.8 → 1.8 s |
| Chat | 5.5 → 3.8 s | 256 → 97 ms | 24 | 830 → 552 | 4.4 → 0.7 s |
| Notifications | 5.8 → 4.8 s | 1254 → 946 ms | 19 | 938 → 657 | 5.1 → 1.3 s |
| Settings | 4.8 → 4.1 s | 215 → 101 ms | 23 | 862 → 578 | 4.2 → 1.3 s |
| CRM (→ Subscription, test vendor has no CRM) | 7.2 → 4.8 s | 1746 → 547 ms | 27 | 1002 → 668 | 5.0 → 1.7 s |
| Profile | 4.3 → 3.5 s | 52 → 32 ms | 23 | 813 → 677 | 3.9 → 1.1 s |
| KYC | 5.0 → 4.4 s | 318 → 52 ms | 23 | 850 → 566 | 4.0 → 1.3 s |
| Quotes | 4.3 → 4.0 s | 279 → 170 ms | 27 | 929 → 634 | 3.9 → 1.3 s |
| Profile score | 4.8 → 3.8 s | 394 → 83 ms | 19 | 856 → 572 | 3.7 → 1.0 s |

### 2.3 How much of the repeat-visit gain is real

Five pages re-run with the old, cache-off method (2 runs each):

| Page | Baseline repeat visit (cache off) | Now, cache off | Now, cache on (what a visitor gets) |
|---|---:|---:|---:|
| `/terms` | 3.3 s | 2.4 s | 0.6 s |
| Buyer home | 10.9 s | 5.4 s | 1.0 s |
| Product `ffe46099…` | 4.8 s | 3.7 s | 1.1 s |
| `/search/results?q=shirt` | 7.6 s | 4.3 s | 1.3 s |
| `/seller` | 2.0 s | 4.5 s ³ | 1.2 s |

The site got faster on its own (column 2), and the rest is the browser cache working, which real visitors do get now:
built files are cached for a year (plan 1.1) and public page data is kept between visits (4.5). Before 1.1 the files
were served `max-age=0, must-revalidate`, so a real repeat visit then asked the server again for every file; the true
"before" for visitors was somewhere between the baseline's figure and a fully cached one.
³ Cache off, `/seller` now waits for the poster picture as its largest element (note ¹).

### 2.4 What is still slow, and why

- **Buyer home (6.7 s) and search results (7.6 s)** are the slowest. Their largest element is already a 480 px server-made
  thumbnail (`product-thumbs/…jpg`), so what's left is the photo's trip to and from Sydney plus the feed's data. With the
  region move dropped (D-2), the next step is an image CDN in India in front of Storage (plan D-3 (b): Bunny, already a
  vendor) — Mitra's call.
- **Every page pays ~3 s for the app shell on the phone profile** (text pages: FCP 2.6–3.2 s; it was 3.5–5 s): the first
  script and its parsing on a slow CPU.
- **Seller pages still make 19–36 calls**, 15 of them the same on every page (plan 5.2, measured and not built).
- **Notifications** still blocks for ~0.95 s and Advertisements/Seller Home for ~0.5 s.

## 3. Files served that nothing needs

Checked read-only. Vercel: the three projects' deployments and `public/`. Supabase: every Storage object matched against
every text, JSON and array column in `public` and `admin`, every edge function against its callers (both apps, other
functions, jobs, database code), and every scheduled job's last 24 hours.

### 3.1 Not needed — all five groups deleted 2026-11-29 (Mitra: "delete the 5 groups")

Done: the 164 Storage files (22 + 70 + 72) through the Storage API (`supabase storage rm --linked`), after their list
was matched to the database's by fingerprint (164 names, same md5); `product-images` went 424 files / 72.9 MB → 260 /
45.0 MB, thumbnails untouched, no live listing lost a photo. The 35 Unsplash rows were deleted from `product_images`
(drafts of 6 demo and test accounts seeded 2026-07-04; the demo accounts themselves stay, AR-L49). The two SVGs were
removed from `public/`. The cause of row 1 is fixed the same day (Mitra: "yes add a cleanup"): the daily
`registration-uploads-sweep` deletes registration uploads nothing uses 30 days after upload (migration
`20261129100000`, `documentation/claude.md`).

| What | Where | Size | Notes |
|---|---|---:|---|
| 22 premises ("office") photos from 6 accounts with no seller record, uploaded 2026-10-14 → 11-02 | Storage `product-images/<account>/office/` (public bucket) | 25 MB | No row points at them: registrations started and never submitted, or test runs. Photos of someone's premises in a public bucket (random names, but reachable by URL). Nothing removes a started registration's uploads today. |
| ~70 sample-listing photos superseded on 2026-11-24 (made 2026-11-23) | `product-images/<sample seller>/samples/` | 2.7 MB | The Commons photos replaced them; `remove-sample-listings.sql` removes referenced ones, so these would stay behind. |
| 72 tiny test images (70 bytes each) from 2–3 test seller accounts, 2026-09-07 → 09-09 | `product-images/…/office`, `onboarding-product`, `store` | 5 KB | Left by early tests. |
| 35 Unsplash links on 26 seed listings from July, all drafts | `product_images.url` | – | Buyers never see drafts; they break the "no hotlinked images" rule if a draft is ever published. |
| `placeholder.svg` (Lovable template) and `cosora-vendor-logo.svg` (2026-05) | buyer repo `public/`, served at the site root | 5 KB | Nothing in the three repos or the database uses them. |

Together ~28 MB, 38 % of the `product-images` bucket.

### 3.2 Checked and needed (or harmless)

- **Vercel:** every old deployment of the three projects needs a Vercel sign-in (302 to Vercel's login), so no old
  build is publicly reachable; an old build's files on www.cosora.in answer 404. `public/` is 10 files, 125 KB;
  `1004fe0e9e345836f28f1c81c902b27d.txt` is the IndexNow key the Journal uses. No duplicate built files; the 492 KB
  second `index-*.js` is the chart library, loaded on Analytics only. The 11 routes nothing links to are 10 one-line
  redirects from old addresses plus `/go/post-rfq` (the Journal's "Post RFQ" buttons).
- **Supabase Storage:** all 236 thumbnails belong to a listing photo, and every live photo has one; no listing photo
  points at a missing file. `faq-snapshots` and `site-config` are read by fixed names. Six buckets are empty and waiting
  for their features (avatars, catalogues, product-files, invoices, rfq-attachments, support-attachments).
- **Edge functions (30):** each has a caller, a job or a reason. `razorpay-webhook` and `subscription-webhook` are called
  by Razorpay; `bunny-reconcile` is a manual, read-only orphan check; `support-sweep` waits for its schedule (Help &
  Support D-21).
- **Scheduled jobs (27):** none failed in 24 hours; the six every-minute jobs take 13–57 ms each.

## 4. Changed in this pass

- `scripts/perf/page-speed.mjs`: CDP interception instead of `page.route()` (the cache stays on), edge-cache reads
  counted as data calls. Future sweeps' repeat-visit figures are comparable with this report, not with the 2026-11-27
  baseline's.
