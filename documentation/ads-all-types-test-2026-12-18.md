# Ten campaigns of every ad type, local stack (2026-12-18)

Mitra: "create 10 ads of each ads type that can be published on the cosora platform and check the route and make sure
everything is working and also do a code review of the same".

## How

- Local stack only (120 live campaigns on production would show to real buyers). Branch `test/ads-all-types-2026-12-18`,
  app on :8096, payment functions in `f3_edge_runtime` (:8099) against a Razorpay mock (:8787), as `vendor-ft-ads` does.
  The 71 ad-related database functions were compared with production first: every body is the same.
- Spec: `tests/local/ads-all-types.spec.ts` (17 tests, about 6.5 minutes). Accounts are `@adt.cosora.test`: other
  sessions share the local stack, and every local spec run's global-setup steps `@cosora.test` accounts out of the feeds
  (`tidy-leftovers.sql`); during the first full run another session's run archived all 120 campaigns half-way through
  the checks. The next run of the spec removes this run's accounts; until then they can be looked at on :8096.
- Bought through the seller's own `/advertisements` page, one checkout per seller and type:
  - the ten builder types (Open Listing, Search Listing, Featured Product, Store Promotion, Wholesaler Pick, Brand Ad,
    and the four the team runs by hand: Direct Broadcast, Facebook & Instagram, Google Product, Social Media Combo):
    a Gold and a VIP seller, five live listings each, 7 days, Gujarat: 2 × 5 = 10 campaigns a type;
  - the Trusted Seal and the Verified Certificate in "Get verified": ten Free sellers, one of each.
- Approved through `approve_ad_campaign` as Cosora (what Cosora-Admin's review button calls), then looked for wherever
  buyers meet them: each slot's `active_ads()`, each buyer page in a phone-sized browser (the ads it asked for and the
  cards it put on screen, from `ad_impressions`), the seal, the certificate orders, Manual work, and the seller's own list.

## What works

- All 120 checkouts: price on Pay = what Razorpay is asked for; one campaign per listing, of the type bought, in review,
  7 days; the builder takes every type, shows the by-hand notice and the broadcast message count.
- All 120 approve and go live. Each slot serves exactly its own types, ten of each; the by-hand types are in no slot.
- Buyer pages ask for and show their types: New Arrivals (Featured products, Brand Picks), Trends, Sale, For You,
  Following (Most popular, Looking for New Brands?), Search, Search results, and the listing page's rail.
- The seal: ten sellers' `ad_verified_until` set at approval; the certificate: ten orders waiting to be printed.
- Manual work lists all forty by-hand campaigns; marking one done notifies the seller.
- An ads moderator (not only a super admin) can approve a seal campaign (checked separately, rolled back).

## Found and fixed on the branch

1. **A campaign that runs only outside the app said "Running and being shown to buyers".** Facebook & Instagram, Google
   Product, Social Media Combo, Direct Broadcast, the printed certificate, and the old banner types show nothing on
   Cosora's pages. Their line now says "Running until {date}." (`showsInApp()` in `campaignRunState.ts`, read from
   `AD_SLOTS`, so a new slot or type can't leave it behind; the code review's one finding was that a first, hand-written
   list missed the deferred banners).
2. **Direct Broadcast showed "₹107/day".** It is sold per message (50 × ₹15 = ₹750 a listing); the per-day figure was
   that total spread over the days. A per-message campaign shows no per-day figure; its line already says "50 broadcast
   messages per listing".

## Found, not changed (needs a decision)

**Paid campaigns can get no place at all.** (Mitra chose turns, matching and a cap the same day: built, not released,
`ad-rotation-personalised-plan-2026-12-18.md`. With them every campaign below gets its turn.) Every slot takes a fixed number (8 or 12) of running campaigns, newest
first, with no rotation. With ten of every type running:

| Slot | Running for it | Places | Never shown |
|---|---|---|---|
| New Arrivals › Brand Picks | 20 (Store Promotion, Brand Ad) | 8 | 12: every Store Promotion |
| Following › Looking for New Brands? | 20 | 8 | 12: every Store Promotion |
| Trends | 20 (Featured Product, Wholesaler Pick) | 12 | 8 |
| Sale, For You | 20 (Open Listing, Featured Product) | 12 | 8 |
| Search, Search results | 20 | 12 | 8 |
| Following › Most popular | 10 (Open Listing) | 8 | 2 |

The ten Store Promotion campaigns, bought before the Brand Ads, had 0 impressions while their line said "being shown to
buyers". Sale and For You also show their sponsored blocks only between enough organic rows, so with few listings only
the first 4 of the 12 they fetch reach the screen. Options: share the places in turn (for example, fewest impressions
served first), or stop selling a slot once it is full.
