# Seller Analytics: synthetic test suite and fix plan (2026-12-12)

Mitra, 2026-12-12: "test the functionality and also fix the analytics feature in the vendor side … the UI of the
analytics page looks poor and cheap, remake the UI … without changing any functionality … run a synthetic test suite …
fix all the bugs discovered … rerun … until the analytics page works perfectly bug free and then delete the synthetic
data", then check every seller page on a phone and report.

## Where it runs

The local Supabase stack (`scripts/local-stack/`), never production. Before testing, every database function the page
reads was compared with production by the md5 of its body: `vendor_engagement_summary`, `vendor_buyer_geography`,
`vendor_response_threads`, `my_quoted_rfqs`, `ad_category_benchmarks`, `log_engagement_event`, `vendor_engagement_events`,
`admin.engagement_raw_days`, `admin.engagement_rate_ok` were already equal; `log_engagement_events` (migration
`20261127110000`) and `seller_home_summary` (production's body, copied) were brought level. All 11 then matched.

## What the page reads

| Panel | Source | Window |
|---|---|---|
| Views, Inquiries, Conversion, Active products | `products` counters (`useMyProducts`), `seller_home_summary()` | lifetime |
| Total Order Value | accepted `quotes` × `rfqs.quantity` (`my_quoted_rfqs()`) | window + previous window |
| Quote acceptance | `seller_home_summary()` | lifetime |
| Performance trends, Views, Traffic sources, Search terms, Ad-attributed traffic, Button performance | `vendor_engagement_summary(p_days)` | India days; > 90 days from daily totals |
| Buyer responsiveness | `vendor_response_threads()` | lifetime |
| Lead to order | `rfqs` + `quotes` | window |
| Calls | `calls` | window + previous window |
| Where your buyers are | `vendor_buyer_geography()` | rolling days, ≤ 90 |
| Campaigns | `advertisements` + paid `ad_orders` | lifetime |
| Ratings, Rated by buyers | `reviews`, `vendor_review_stats()`, `product_reviews` | lifetime + window trend |

## The synthetic data

One synthetic seller with five listings (three live, one in review, one paused), six synthetic buyers with saved cities
(three in Surat, two in Mumbai, one in Delhi), two signed-out sessions and one visitor with neither, plus the seller's
own visits. Every row is dated on fixed India days (0, 1, 2, 3, 5, 10, 12, 20, 25, 40, 60, 100, 200 days back), never
on a window's edge, so each window has one right answer. Also: four chats (answered in 2 h, answered in 40 h, unanswered
30 h, unanswered 2 h), five requirements and four quotes, five calls, three store reviews, three product reviews, two
ads and two paid ad orders, and daily totals 100 and 200 days back. A second synthetic seller has nothing at all.
Everything is created by `tests/local/analytics-synthetic.spec.ts` (accounts `analytics-synth-*@cosora.test`,
`scripts/analytics-synthetic/seed.sql`) and removed by `scripts/analytics-synthetic/cleanup.sql`.

## The checks

1. **Database answers** (through PostgREST, signed in as the seller): every figure of `vendor_engagement_summary` for
   7, 30, 90 and 365 days; the 3-visitor rule for search terms; geography's 3-buyer rule and coverage; response threads;
   the event logger's rules (one view a minute, live listings only, the seller's own activity).
2. **Derivations** (`scripts/analytics-check.mjs`, offline): `dailySeries`, `trafficSources`, `queryPerformance`,
   `ctaPerformance`, `funnelForWindow`, `callAnalyticsForWindow`, `campaignEconomics`, `formatInrCompact`, `formatDelay`,
   including a browser outside India.
3. **The page**: each window and each tab shows the expected numbers; no "NaN", "undefined", "Infinity" or console error;
   the empty seller sees honest empty states.
4. **Phone layout** (360 × 780 and 390 × 844, touch): nothing wider than the screen, every card inside it, tables and the
   tab bar scroll inside their own box, no text over text.

## Findings and fixes

| # | Found by | What was wrong | Fix |
|---|---|---|---|
| A1 | database checks | The seller's own visits, searches and taps counted as buyer activity: 10 product views for 9, 9 visitors for 8, a "Direct" visit and an unplaced map visit that were the seller. | `log_engagement_event()` records nothing a seller does about their own business; `vendor_engagement_summary`, `vendor_buyer_geography` and the daily rollup leave out what was recorded before (migration `20261212100000`). |
| A2 | page, every window | Lead to Order read requirements through `rfqs_select`, which hides one once the lapse job closes it, so past 7 days it counted only the open ones: on 90 days, 3 requirements and 4 quotes sent. Campaign "per lead" used the same short list. | `vendor_lead_funnel()`: every requirement the seller could quote on when it was posted, last 365 days (times and a direct flag only). |
| A3 | calculations | Button Performance listed the seller's own buttons (Promote Product, Add Product, Ask for Reviews, Upload Photos) as if buyers had tapped them. | Buyer buttons only (Message, View Reviews, Call Now). |
| A4 | calculations | The day axis used the browser's date while the database counts India days: a seller in Los Angeles lost the day's figures. | India-day buckets and labels. |
| A5 | page | Repeat Buyers counted channels, not occasions: a buyer who called and chatted the same day was a "repeat"; the synthetic seller showed 4 of 4. | A buyer came back when in touch on more than one India day (3 of 4). |
| A6 | code read while testing | The store page never recorded a visit (it imported the logger and didn't call it): store visits counted only from ad taps. | A store visit is recorded once per store per session; an ad tap's own record isn't doubled. |
| A7 | code read while testing | "Category browse", "Recommendations" and "External links" were never set, so Traffic Sources could only show Search, Direct and Ads; browsing a category on search results was labelled Search. | Search results without words are Category browse; For You and "You might also like" are Recommendations; a visit's first page from another site is External. |
| A8 | phone screenshots | The page at 360 px: "Lifetime" pills ran into card icons (cut to "Li"), "Last 7 days" wrapped to three lines, the chart's last day label was cut ("Sa"), the six tabs ran off the screen (Ads and Products out of sight), long product names pushed tables. | The redesign: one header with a full-width range switch, "Last N days" and "Lifetime" each one hairline grid, tabs three a row on phones, one bar-list style, tables that fit and a stacked campaign list. |

Caught by the review of the redesign itself and fixed before it was kept: chart colours given as CSS variables (an SVG attribute can't read them, so the line didn't draw), the ad-clicks line inside an area chart (never drawn), closed tab panels still taking 80 px. The suite now checks all three.

### Runs

| Run | Calculations | Browser suite |
|---|---|---|
| Baseline (before fixes) | 3 failed | 11 of 12 failed |
| After the fixes | all hold | 10 of 13 passed (the 3 failures were the suite's own: a page-wide text check and a fixture's own seller visit) |
| Suite corrected | all hold | 13 of 13 |
| After the design review fixes | all hold | 13 of 13 |

Also passing: the existing specs that read the page (`vendor-6-10` #8 and #9, `seller-home-low-b` SH-083, `profile-score-ranking` 1, `seller-home-medium`), updated where they encoded the old funnel and repeat-buyer rules. The production E2E spec (`tests/vendor-analytics.spec.ts`) reads names the redesign keeps.

## Seller pages on a phone (side task, 360 × 780 touch, the synthetic seller)

35 seller routes (the seven plan-gated ones show the plans page to a Free seller). Measured for overflow, fields under 16 px, tap targets under 28 px and overlapping text, then every screenshot looked at.

- **Every page, header:** at 360 px the notification bell is 14 px off the screen's right edge (338–374 px); it fits at 390.
- **Advertisements:** "Your Campaigns" figures break mid-number ("1,70 / 0", "3.8 / %"); duration chips break "DAYS" into "DAY S"; Direct Broadcast's "Set up by hand by the Cosora team" badge is a five-line oval that squeezes its radio into a sliver; the "Boost Your Visibility" hero wraps its title to three lines beside the button with empty space on the right; the trend placeholders on the four stat cards are a stray "—"; the closing "Advertise on Cosora" button and "the Right Buyers." are the buyer coral, and "Why Cosora" is pink, on a seller page (the side-colour rule); the "Why Advertise" cards are narrower than the rest of the page; the dark block repeats one icon four times.
- **My Payments:** each bill row is cut at the card's edge ("Advertising — no placeme…") and the amount is off-screen; the page has double side padding.
- **Products, Quotes, Chat, Chats, Business Profile, Add Social Links, Upload Catalogue, Upload Video:** search boxes and text fields are 14 px and the filter selects 12 px, so an iPhone zooms in on tap.
- **My Store:** the avatar's "Edit" bar sits over the initials; "My Business" wraps to two lines beside one-line "My Profile"; the pencil button is 16 × 16 px.
- **Business Profile:** the banner's faded duplicate of the store name is cut off behind the "Get verified" and "Banner" buttons; "Edit profile" appears twice in the Contact Details card; its Edit button is 22 × 16 px.
- **Seller Home:** the carousel's slide dots and pause button are 24 × 24 px; quick-action labels wrap to three lines.
- **Documents (KYC):** says 4 documents are missing where Seller Home says 3 (KYC counts the product catalogue); a 16 × 16 px icon button.
- **Old Advertisements:** an archived campaign shows "Ended" with an end date still to come.
- **Business Profile Score:** tile copy reads "Business Picture add 5 hd Photos", "Add Upto 10 Products"; a red "Missing" badge on every tile.
- **Blogs:** the search placeholder is cut ("…or keywor").
- Clean at 360 px: Upload, Leads, Settings, Subscription, Reviews, Competitor Ads, Cosora Studio, My Business, Business Tools, Help, Analytics.
