# Ad rotation, personalised ads and a cap per place (plan, 2026-12-18)

Mitra: "yes write the plan for rotation plus cap with personalised ads and make a note of implementing D in the longer
run". This is option C of `ad-serving-research-2026-12-18.md`, with ads chosen for each buyer. Option D (pay per click) is
recorded in `todo.md` and `technicalimplementation.md` → "Ad auction".

**Status, 2026-12-18: RELEASED** (Mitra: "release"). Migrations `20261218100000`, `20261218110000` and the follow-up
`20261218160000` (viewer groups, from the push's security review) on production with ledger rows; buyer main 0fa2035,
`razorpay-create-order` deployed, Cosora-Admin main 62e35e2. `ad_rotation` on for two test accounts, then for everyone;
`ad_personalised` on (decision 3); `ad_place_cap` off. No campaign was running at release. Branches: buyer app
`test/ads-all-types-2026-12-18`, Cosora-Admin `ads/places-2026-12-18`. Building changed some of the
design; sections 2 to 5 describe what was built, section 8 what differs from the first version of this plan, and section 9
how it holds 10,000 people at once.

> Built inline with superpowers:executing-plans. The tasks below are the plan as first written; section 8 lists what was
> done differently.

**Goal:** every paid campaign gets its turn, and a buyer sees only ads that match what they do and like on Cosora.

**Architecture:** one new database function, `ads_for_place()`, replaces the app's calls to `active_ads()` and
`search_ads()`. A job works out every place's turns once a minute (`admin.ad_turns`); a page view reads the few rows that
match the buyer or the page, least shown first. Views are queued in batches and folded each minute. The cap is applied
when Cosora approves a campaign, which gives it a later start if the place is full.

**Tech stack:** Postgres (Supabase), React + TanStack Query, Vercel's edge cache for signed-out reads, Playwright on the
local stack.

---

## 1. What changes, in plain words

| | Today | After |
|---|---|---|
| Who gets a place | The newest 8 or 12. Older ones get nothing. | Everyone in turn, the least shown first. |
| What a buyer sees | Any ad, whatever they buy (only For You passes their interests). | Ads from categories they picked at sign-up or have viewed, saved or asked for. |
| A page about one thing (a product, a search) | Mostly any ad. | Ads that match that page. |
| A new or signed-out visitor | Any ad. | The page's category if it has one, otherwise every ad in turn. |
| Nothing matches | An unrelated ad. | No ad. |
| Too many sellers for one place | No limit. | At most 5 × its size per group of categories; the next one starts later. |

It is released in three stages. Each works on its own and has its own switch, off at first:

1. **Rotation and relevance** (`ad_rotation`, `ad_personalised`), with the buyer's off switch and the privacy wording.
2. **"Why this ad?", "Not interested", and honest numbers for sellers.**
3. **The cap** (`ad_place_cap`), turned on when a place in one group reaches four times its size (Cosora-Admin › Ads ›
   Places says "filling up"). No ads are running today.

## 2. Decisions for Mitra

Each has a default the plan uses unless you say otherwise.

1. **The cap is counted per group of categories, at 5 × a place's size.** Decided (Mitra, 2026-12-18): per group, and
   "increase the limit from just 3 to 5". Brand Picks, Looking for New Brands? and Most popular take 40 campaigns per
   group, the other five places 60. A buyer with one full group sees each ad in about 1 page view in 5; with two full
   groups, about 1 in 10. Counted across all of Cosora, packaging sellers could shut out a denim seller who isn't
   competing for the same buyers. Checkout never promises a share; sellers see their measured views.
2. **A boosted Wholesaler Pick takes at most a third of a place.** Decided (Mitra, 2026-12-18): "make it one third for
   now". Rounded down: 4 of 12, 3 of the product page's 10, 2 of 8. It goes first today with no limit: in the
   ten-of-every-type test, ten boosted ads filled all 10 places on the product page and 10 of 12 on Trends.
3. **Personalised ads are on by default, with an off switch.** Decided (Mitra, 2026-12-18): "turn the switch on and add
   this with the right wording to the privacy policy". `ad_personalised` is created on, and the Privacy Policy says so
   (§2, §4, §10, §13, §15). Counsel hasn't reviewed it (`securityflags.md`, 2026-12-18).
4. **The same ad goes to the back after one buyer has seen it 4 times in a day (default).** It is not hidden, so a quiet
   category isn't left empty.

## 3. How an ad is chosen

In this order, inside the database:

1. **Allowed:** running, in date, seller in good standing, right state or country, and not hidden by this buyer.
2. **Relevant.** Categories are compared by **group**: one of the 17 interests a buyer picks at sign-up
   (`pref_category_map`). Main categories are too broad: "Apparel & Home" holds men's, women's and children's clothes.
   Clothing with no interest of its own joins one for ads only (`admin.ad_group_extras`, e.g. Sarees with Women's
   Clothing); anything else goes by its main category. A campaign's categories are the ones its seller targeted, otherwise
   its listing's.
   - A page with its own subject (a listing, a chosen category, a search) → the ad shares a group with it, or is close in
     meaning to the words searched (0.60).
   - Otherwise a signed-in buyer with personalised ads on → it matches their **activity** or their **interests**.
   - Otherwise, or if we know nothing about the buyer → every allowed campaign.
3. **One campaign per listing** in a row: the one whose turn it is.
4. **Boosted** Wholesaler Picks first, in at most a third of the place.
5. **Not tired:** ads this buyer has seen 4 times today go last. Their own browser keeps that count.
6. **Least shown:** by views in this place today and yesterday, per day running, in doubling steps (0, 1–2, 3–6, 7–14 …).
7. **Closest** within a step: the very sub-category the buyer acted on, then one in its group, then an interest. Then random.

**Activity** uses For You's weights and fading (view 1, save 3, requirement 5; `exp(−0.023 × days)`). A category counts
while its total is at least 0.5, so one view counts for about 30 days, a save for 78 and a requirement for 100.

**Why categories decide, and not the taste score.** For You's taste score ranks well, but it can't say "unrelated". I
measured it on the live site (24 buyers with history, 282 listings, listings they had already seen left out):

| Cut-off | Lets in of related listings | Lets in of unrelated ones | Related, out of all let in |
|---|---|---|---|
| 0.40 | 27% | 6% | 22% |
| 0.45 | 44% | 13% | 17% |
| 0.50 | 70% | 24% | 15% |

At any cut-off most of what gets through is from categories the buyer never looked at. So categories decide who gets in.
The score isn't used for the order either: it cost more than everything else in the call together, for a weak signal.
Search keeps its own meaning match (0.60): it compares with the words just typed.

**Why views are counted over two days, and per place.** Counting since the start would let an old campaign from a quiet
month block new ones while it caught up. Counting across places would make a campaign popular on Search lose its turn on
New Arrivals.

**False views can't cost a rival its turn.** Anyone can report a view, so a script could have "shown" a rival's ad 3,000
times and sent it to the back. Viewers are put in 64 groups, and no group counts for more than 4 times the middle one. The
seller's own total still counts every view (Mitra, 2026-11-18). A signed-out viewer's group is the address Cloudflare sets,
never one the caller sends; without it, one shared group (`20261218160000`).

## 4. Global constraints

- Never price or rank by bid or amount paid. Never widen a campaign's state or country targeting.
- The buyer is always `auth.uid()`, never an argument. Distances, cut-offs and view counts never reach the browser.
- Every view of a running campaign is still counted (Mitra, 2026-11-18). "Tired" changes the order, not the count.
- With `ad_rotation` off, `ads_for_place()` returns exactly what `active_ads()` / `search_ads()` return today. For You reads
  the buyer's interests there only while `ad_personalised` and the buyer's own switch are on, so the switch shows whenever
  `ad_personalised` is on (a commit security review, 2026-12-18).
- `active_ads()`, `search_ads()` and the two-argument `ad_impressions()` stay, for open tabs. Nothing is dropped.
- A page view costs at most 20 ms in the database, with 1,000 running campaigns and a buyer with 100 viewed listings.
  Built: 3.4 ms with eight at once (section 9).
- `documentation/ranking.md` changes in the same commit as the order (its own rule). New text has Hindi and Gujarati.
- Pick the migration version at build time: check main, production's ledger and other sessions' worktrees first.

## 5. Review focus

Where this is most likely to go wrong for a person. Each has a test in the task named.

1. The ads on screen swap places while someone is about to tap one (Task 3).
2. A buyer turns personalised ads off, but For You still passes their interests as the page's category (Tasks 3 and 4).
3. Someone signs out and the next person on that phone sees ads chosen for the first (Task 3).
4. One campaign with no view for two days jumps the queue everywhere at once, or a new one never gets in (Task 2).
5. Two approvals at the same moment both take the last place (Task 8).

---

## Stage 1: rotation and relevance

### Task 1: count views per place

**Files:** create `supabase/migrations/<version>_ad_serving.sql`, `scripts/ads/serving.sql` (harness, rolled back);
modify `scripts/ad-slot-map-check.mjs`.

**Produces:**
- `admin.ad_places (id text primary key, types text[], size int, capped boolean)`: the 8 live slots of `AD_SLOTS`, plus
  `productPage` (`ON_PLATFORM_CARD_TYPES`, 10, not capped)
- `admin.ad_place_views (ad_id uuid, place text, day date, views int, primary key (ad_id, place, day))`, India days,
  `ad_id` references `advertisements` on delete cascade; closed to browsers
- `public.ad_impressions(p_ads uuid[], p_place text, p_session text default null) returns void`, beside the old one
- `admin.ad_impression_queue.place text` (null from old tabs)
- feature flags `ad_rotation`, `ad_personalised`, `ad_place_cap`, all off

- [x] **Harness, failing first.** `views counted per place`: 3 views in `searchSponsored` and 2 in `saleSponsored`, then
  `admin.ad_impressions_fold()` → rows of 3 and 2, and `advertisements.impressions` +5. `unknown place`: counted in
  `impressions`, no place row. `old call`: `ad_impressions(p_ads, p_session)` still adds to `impressions`.
- [x] Write the migration. The fold adds to `ad_place_views` in the same statement that empties the queue, so a view can't
  be counted in one and lost from the other. `admin.engagement_retention_run()` deletes place rows older than 90 days.
- [x] `ad-slot-map-check.mjs`: the migration's `ad_places` rows equal `AD_SLOTS`' live slots (id, types, size). Break one
  on purpose and see it fail.
- [x] Run `docker exec -i supabase_db_localstack psql -U postgres -At < scripts/ads/serving.sql` → `FAILS: 0`. Commit.

### Task 2: `ads_for_place()`

**Files:** same migration and harness; modify `documentation/ranking.md` (§4.6, the summary table).

**Consumes:** Task 1's tables. **Produces:**
- `public.ads_for_place(p_place text, p_context uuid[] default null, p_query text default null)`, returning
  `active_ads()`'s columns plus `why text` (`activity`, `interest`, `page`, or null) and `why_category text`.
  SECURITY DEFINER, STABLE; anon, authenticated and service_role may run it. Types and size come from `admin.ad_places`,
  so a browser can't ask for other types. A search match reports `page`, never that it matched by meaning.
- `admin.buyer_ad_categories(p_buyer uuid) returns table (main_category uuid, why text)`; closed to browsers
- `buyer_profiles.personalised_ads boolean not null default true`

- [x] **Harness, failing first:**
  - `switch off = today`: for every place, the same ids in the same order as `active_ads()`, and as `search_ads()` with a
    query.
  - `everyone gets a turn`: 20 campaigns for `newArrivalsBrandPicks` (8), 1,000 visitor calls, views added to
    `ad_place_views` after every 25 → no campaign at 0, and the most shown has at most 2.5 × the least.
  - `new campaign`: a 21st, approved half-way → shown within the next 3 calls, and level with the rest by the end.
  - `quiet spell`: a campaign with no views for 2 days among 20 busy ones → back in step within a day, and never all 8.
  - `only relevant`: a buyer with interest Fabrics and one saved Footwear listing → only those two, with `why` `interest`
    and `activity`. A campaign targeted at Fabrics on a Packaging listing counts as Fabrics.
  - `nothing matches` → no rows. `no interests and no history` → every allowed campaign.
  - `switch off by the buyer`, or `ad_personalised` off → as a visitor; state targeting still applies.
  - `page wins`: a Fabrics buyer with `p_context` = Packaging → Packaging only, `why` = `page`.
  - `fading`: one view 29 days ago counts, 31 days ago doesn't.
  - `tired`: 4 views today by this buyer → after every fresh match; another buyer isn't affected.
  - `boost`: 10 boosted and 10 ordinary for `productPage` (10) → 5 boosted first, then 5 by turn.
  - `time`: the 20 ms budget in section 4, on the local stack's 8,600 sellers.
- [x] Implement. Step = `floor(log(2, 1 + views ÷ days))`, where days is the part of today and yesterday the campaign has
  been running, at least 0.25. Read the taste vector once (`materialized`), and only when there is activity.
- [x] Migration self-checks: the switch-off equality on real data, and no browser access to the `admin` helpers.
- [x] Update `ranking.md`. Re-run `scripts/todo-batch/search_ads.sql` (still passes: those functions are untouched). Commit.

### Task 3: the app asks for a place

**Files:** modify `src/lib/queries/ads.ts`, `src/hooks/useAdImpressions.ts`, `src/components/buyer/SponsoredRail.tsx`,
`src/lib/reads/home.ts`, `src/lib/publicData.ts`, `api/public-data.ts`, `scripts/public-data-check.mjs`; callers
`NewArrivals`, `ForYou`, `Following`, `NewBrandsCarousel`, `Trends`, `Sale`, `Search`, `SearchResults`, `ProductDetail`.
Test: `tests/local/ads-all-types.spec.ts`.

**Produces:** `adsForPlaceQuery(place: AdPlaceId, opts?: { context?: string[]; query?: string; viewer?: string })`, where
`AdPlaceId = AdSlotId | "productPage"`; `useAdImpressions(place: AdPlaceId)`; `ActiveAd.why`, `ActiveAd.whyCategory`.

- [x] **Spec, failing first.** Change the ten-of-every-type checks:
  - `every type is seen`: after 30 visits to each page by visitors, each of the ten campaigns of every in-app type has a
    view; Store Promotion is no longer at 0.
  - `a buyer sees only their categories`: a Fabrics buyer on New Arrivals, Trends, Sale, For You, Following and Search →
    every ad's listing is in Fabrics; a Packaging-only buyer sees none of them.
  - `cards stay put`: leave the tab and return after 2 minutes → the same ads in the same order.
  - `next person`: buyer A signs out and B signs in without a reload → B's ads.
  - `off means off`: with `personalised_ads` false, For You's request carries no `p_context`.
- [x] Switch `useActiveAds` and its callers to `adsForPlaceQuery`. One set per page visit: `staleTime: Infinity`,
  `gcTime: 60_000`, no refetch on focus. The signed-in user's id is part of the query key.
- [x] `p_context` is the page's own subject only: the product's category, or a chosen category. For You stops sending a
  signed-in buyer's interests (the database reads them). Signed out, it sends the ones picked in that browser, as now.
- [x] Signed-out calls without `p_query` go through the edge cache (add `ads_for_place` to both lists). Visitors then
  rotate about once a minute, not on every view. With `p_query` they go direct, as `search_ads` does.
- [x] `node scripts/public-data-check.mjs`, typecheck, `npm run build`, the spec → all pass. Commit.

### Task 4: the buyer's off switch

**Files:** modify `src/pages/InterestPreference.tsx` (no new route), `src/lib/queries/profile.ts`, `hi.json`, `gu.json`.

- [x] **Spec, failing first.** `switch saves`: turn it off, reload → still off, and Trends shows ads outside the buyer's
  interests again. `a refused save` → the switch goes back and says "Couldn't save".
- [x] Add a card under the interests. Title **"Personalised ads"**; text "See ads that match your interests and what you
  view, save and ask for on Cosora. If you turn this off you'll still see ads, chosen by the page you're on." Saving
  writes that one column. Signed out, the card isn't shown. Commit.

### Task 5: the Privacy Policy

**Files:** modify `src/data/privacyPolicy.ts` (§2, §4, §15), `hi.json`, `gu.json`, `documentation/securityflags.md`.

- [x] Draft, for the lawyer:
  - §2 "What you do on Cosora: the listings you view, save and ask for, what you search for, and the ads you see and tap."
  - §4 "We use your interests and what you do on Cosora to choose the listings and ads you see. We don't use what you do
    on other sites or apps for this. Sellers see how many people saw their ad, never who. You can turn personalised ads
    off in Profile › Interest Preference."
  - §15 add "turn personalised ads off".
- [x] Before publishing, check each sentence against the code, above all "never who": read every function that returns
  `engagement_events` to a seller. Commit.

**Release stage 1:** migration with the CLI and a ledger row; push to main; `ad_rotation` on for two test accounts, then
everyone; `ad_personalised` only after decision 3. To undo, turn the switch off: no deploy is needed.

## Stage 2: explain it, and honest numbers

### Task 6: "Why this ad?" and "Not interested"

**Files:** a new migration; create `src/components/buyer/AdMenu.tsx`; modify the four components that draw ad cards and
`src/lib/queries/dataExport.ts`.

**Produces:** `public.ad_hides (buyer_id, ad_id, created_at)`, the buyer's own rows; `public.ad_hide(p_ad uuid)`.
`ads_for_place()` leaves out a hidden campaign and any other campaign for the same listing.

- [x] **Tests, failing first.** Hidden → gone from every place for that buyer, still shown to others; deleted with the
  account by `anonymize_account()`; in the data export. Opening the menu neither opens the ad nor counts a click.
- [x] A ⋯ button beside the card's link, not inside it, at least 40 px on a phone. Text by `why`:
  - `activity`: "Because you viewed, saved or asked for something in {category}."
  - `interest`: "Because {category} is one of your interests."
  - `page`: "Because it matches what you're looking at."
  - none: "Ads here take turns. This one isn't based on your activity."

  Then "Not interested" (signed in only) and "Ad settings". Commit.

### Task 7: sellers see what they get

**Files:** modify `src/lib/campaignRunState.ts`, `src/pages/Advertisements.tsx`; Cosora-Admin `src/pages/Ads.tsx`; the
stage 2 migration.

**Produces:** `public.ad_audience(p_categories uuid[], p_states text[]) returns int`: matching signed-in buyers active in
the last 30 days, rounded down to tens, 0 when fewer than 10. `public.admin_ad_places()`, for the Ads roles.

- [x] **Tests, failing first.** A campaign running over 24 hours with 0 views reads "Running until {date}. No matching
  buyer has seen it yet.", not "being shown to buyers". An audience of 9 returns 0; 27 returns 20.
- [x] Builder: "Shown to buyers interested in {category}. About {n} active buyers match today, plus visitors who aren't
  signed in." Under 10: "Fewer than 10 active buyers match today, plus visitors who aren't signed in."
- [x] Cosora-Admin › Ads › **Places**: per place and main category, how many are running, the size, and the least, middle
  and most views in 7 days. It shows whether the turns are fair, and when stage 3 is due. Commit.

## Stage 3: the cap

Start it when Places shows any place at four times its size in one group ("filling up": 32 for Brand Picks, 48 for most
others). The limit is five times (40 and 60).

### Task 8: a full place gives a later start

**Files:** a new migration; modify `src/pages/Advertisements.tsx`, `supabase/functions/razorpay-create-order/index.ts`;
harness `scripts/ads/cap.sql`.

**Produces:**
- `admin.ad_cap_multiple() returns int` → 5 (Mitra, 2026-12-18; 3 in the first version). Limits per group: Brand Picks,
  Looking for New Brands? and Most popular 40; the other five 60. The product page has no limit of its own.
- `admin.ad_next_start(p_types text[], p_categories uuid[], p_days int) returns timestamptz`: the first moment every
  capped place of those types has room for the whole run, counting `active` and `scheduled` campaigns
- `public.ad_start_estimate(p_types text[], p_products uuid[], p_days int) returns table (product_id uuid, starts_on date)`

- [x] **Harness, failing first:**
  - 40 running, approve a 41st → `scheduled` for the day the first one ends, its 7 paid days intact; `sweep_ad_schedules()`
    starts it then.
  - Another main category isn't affected. An Open Listing + Brand Ad campaign waits until both have room.
  - A resumed campaign always resumes, even over the limit: its days were paid for.
  - `two at once`: two sessions, one holding its transaction open, 1 place left → one `active`, one `scheduled`.
  - Switch off → `approve_ad_campaign()` behaves as today.
- [x] `approve_ad_campaign()` takes one advisory lock and uses `ad_next_start()`. The place is given at approval, not at
  payment, so nobody is refused after paying.
- [x] Builder, before Pay: "This place is full in {category}. Your campaign will start around {date}, and you'll still get
  all {n} days." The estimate is stored with the order. If approval would start it more than 3 days later than that, the
  reviewer is warned first, so the seller can be offered a refund. Commit.

---

## 6. Checks before each release

Typecheck (`tsconfig.app.json`), `npm run i18n:check`, `npm run build`, `npm run rls:check`, the harnesses above,
`ads-all-types`, `vendor-ft-ads`, `manual-ads` and `search-brands` on the local stack, and a look at each buyer page on a
phone. Compare the ad functions with production first (71 of 71 equal on 2026-12-18).

## 7. Not in this plan

Pay per click or bidding (option D). Using activity from outside Cosora. Ads in chat, email or WhatsApp. Changing prices.
Choosing ads by gender, age or anything in a message.

## 8. What was built differently

| Planned | Built | Why |
|---|---|---|
| Match by main category | By group (section 3) | "Apparel & Home" would have shown menswear ads to a buyer of sarees. |
| Taste score orders ads within a step | Same sub-category, then group, then interest | Slow, and weak evidence (section 3). |
| Turns worked out in each request | Once a minute, read by key | 14 times the calls a second. |
| "Tired" counted in the database | In the buyer's browser | No row per view per person, and nothing about a person stored. |
| Every ad view an event row with the viewer | One queued row per page batch, folded each minute into counts | 40 times the calls a second, and Cosora keeps no list of who saw which ad. |
| Trends sends its chip as the page's subject | Only a chip the buyer tapped | The first chip is open by default and says nothing about them. |
| "No matching buyer has seen it yet." | "No buyer has seen it yet." | True whether the switch is on or off. |
| The start estimate stored as one date | One per listing in the order | An order can hold listings from several categories. |
| Privacy Policy sentences for the lawyer | Published, with `ad_personalised` on (`PERSONALISED_ADS`) | Mitra's decision 3. |
| The reviewer warned on the card | Warned on the Approve click | No extra read per campaign in the queue. |
| A cap of 3 × a place's size; boost up to half | 5 ×; boost up to a third | Mitra's decisions 1 and 2. |

Also built: **a listing is in a row once** (Mitra, 2026-12-18), however many campaigns its seller bought for it; those
campaigns take turns. The menu shows only while ads take turns, and the "Personalised ads" card only while `ad_personalised` is on.
`scripts/ad-slot-map-check.mjs` holds the app's slots and the database's places equal, and had a stale check on rail
headings, now fixed.

## 9. Built for 10,000 people at once

Measured on this laptop with `scripts/ads/bench.sh`: 8 connections, 1,000 running campaigns, buyers with 100 viewed listings.

| Call | Before | Now |
|---|---|---|
| A buyer's ads | 170 a second (47 ms) | 2,330 (3.4 ms) |
| The ads of a search | 68 (118 ms) | 2,330 (3.4 ms) |
| Views of 8 ads recorded | 79 (101 ms) | 3,200 (2.5 ms) |
| When a listing could start, for a seller with ten listings (1,500 campaigns) | – | 145 ms, once per category |

Each minute, one job folds the views (about 30 ms) and one works out the turns (about 120 ms).

- **Visitors cost almost nothing.** Their request says only the place, so it is the same for all of them and the edge
  answers it. A new set goes out about once a minute; turns stay fair that way (tested over an hour of shared sets).
- **Nothing grows with visitors.** The queue is emptied every minute, views are kept as counts for 90 days, and there is no
  row per person.
- **One slow caller can't hold up others.** There is no lock on a page view. The one lock is on approvals, which staff make.

10,000 people at once would be roughly 500 page views a second. If half of them are signed in, that is 250 ad calls and 500
view reports a second: about 2 processor cores of work at the times above, and 3 if everyone is. **The ads are ready for that; Cosora as a whole is not on its present plan.** The same people would make about 4,000
database requests a second in all. The free Supabase plan has a shared processor and about 11 working connections, so it
needs a larger plan, and a load test from a data centre before launch (open as SH-112 in `todo.md`). These are estimates
from a laptop, not a load test.

## 10. Release

1. Compare the functions the two migrations replace with production again. Check the migration versions against other
   sessions.
2. Apply `20261218100000` then `20261218110000` with the CLI, a ledger row for each. Then push the buyer app, deploy
   `razorpay-create-order`, push Cosora-Admin. The app needs the migrations first: it asks for `ads_for_place()` even with
   the switches off, and gets today's ads.
3. Turn `ad_rotation` on for two accounts, then everyone. Off again undoes it, with no deploy.
4. `ad_personalised` is on from the migration, and the Privacy Policy with it: it acts once `ad_rotation` is on. To undo,
   turn it off and set `PERSONALISED_ADS` false together.
5. `ad_place_cap`: when Places says "filling up".
