# How paid ads share limited places: research for Cosora (2026-12-18)

Mitra asked for research into how paid ads work on other platforms, and what they do to make paid ads deliver what was
bought, before deciding how Cosora's ad places should be shared. The problem it answers is in
`ads-all-types-test-2026-12-18.md`: each Cosora ad place takes 8 or 12 running campaigns, newest first, with no
rotation, so a full place gives later campaigns of a type no views at all (all ten Store Promotions got none).

## Short answer

Every platform that sells more ads than it has places does three things:

1. **It decides who appears on each page view, instead of showing a fixed list.** Auctions do it by bid and relevance;
   fixed-price sellers do it by rotation or share of voice.
2. **It spreads each advertiser's delivery over the whole period it paid for** (pacing), so nobody gets everything on
   day one and nothing after.
3. **It doesn't sell more than it can deliver**: fixed positions sell out, guaranteed packages are checked against the
   forecast, and ads are held to a share of the page.

Cosora does none of the three today. Because Cosora sells flat-rate days and has decided never to price ads by bid, the
models that fit are the fixed-price ones. **Recommendation: rotate each place among all its running campaigns, the least
shown first, and cap how many campaigns can share one place at a time, so each one gets a fair minimum.** The details
and alternatives are in the last section.

## 1. Auction platforms: Amazon, Flipkart, Meesho, Etsy, Alibaba, Google

- **Who appears is decided per search, by bid and relevance together.** Amazon cuts each search's pool of competing ads
  to under a thousand by relevance, then gives the top place to the ad that best balances relevance and bid; it says
  about 92% of ads it picked in 2024 were not the highest bid ([Amazon](https://aboutamazon.com/company-news/amazon-ftc-sponsored-ads-lawsuit-response)).
  Alibaba's pay-per-click ranks by "promotion score × bid" ([XTransfer](https://www.xtransfer.com/newsroom/p4p-marketing-on-alibaba?lng=es_ES)).
  Flipkart's visibility depends on bid, listing quality, seller rating and relevance, by practitioners' accounts; the
  formula isn't published ([Global Websters](https://globalwebsters.com/blog/flipkart-advertising-guide-2026/)).
- **The winner pays roughly what it took to beat the next ad**, per click (a second-price style auction; contested in the
  FTC's case against Amazon) ([SalesDuo](https://salesduo.com/blog/amazon-advertising-how-amazon-ads-work-for-sellers/)).
- **Budgets are spread through the day, not spent at once.** Etsy stops a shop's ads once its daily budget is used and
  says it optimises how the budget is spent over time ([Etsy](https://help.etsy.com/hc/articles/360033701174)). The usual
  technique is throttling: each campaign takes part in only a share of auctions, tuned so it lasts the day
  ([Wang et al.](https://arxiv.org/pdf/1610.03013); eBay: [MIT DSpace](https://dspace.mit.edu/handle/1721.1/155160);
  DoorDash: [arXiv](https://arxiv.org/html/2509.07929v1)).
- **Uneven delivery is a known failure.** Research on auctions with pacing finds that some advertisers' results end up
  unfair, and proposes measuring it (a Gini index) and allocating to reduce it without losing revenue
  ([arXiv 2502.01862](https://arxiv.org/abs/2502.01862), a preprint).
- **New ads get a deliberate share of views to prove themselves** (exploration), because an ad that is never shown never
  shows it is good ([arXiv 2508.21162](https://arxiv.org/html/2508.21162v1)). One system fills its budget round-robin,
  one place per campaign per pass, before favouring the best ([arXiv 2610.36020](https://arxiv.org/pdf/2610.36020)).

## 2. Fixed-price and guaranteed delivery: Google Ad Manager, Meta, TikTok

These are the closest match to Cosora's flat-rate days.

- **A sponsorship is sold as a share of the views, not as a place on every view.** In Google Ad Manager, sponsorships
  deliver a percentage of matching requests ("share of voice"), and competing sponsorships aren't ordered by price
  ([Google](https://support.google.com/admanager/answer/177426)). Google warns not to sell a per-day sponsorship as a 100%
  share-of-voice guarantee ([Google](https://support.google.com/admanager/answer/177426)).
- **Guaranteed campaigns are paced evenly to their goal.** The default spreads a booking's views evenly from start to
  end, setting an hourly goal from views booked, views served and time left; a guaranteed campaign that falls behind
  wins more often until it catches up ([Google](https://support.google.com/admanager/answer/2669484)).
- **Rotation can be even.** "Evenly" shows each item an equal number of times in random order; "Sponsorship" can rotate
  campaigns evenly whatever their volume ([Google](https://support.google.com/admanager/answer/99602)).
- **Frequency caps** limit how often one person sees the same ad (up to 10 caps per campaign in Ad Manager)
  ([Google](https://support.google.com/admanager/answer/177426)).
- **Fixed-price reach is sold only after a forecast.** Meta's Reservation (formerly Reach & Frequency) quotes a fixed
  price for a forecast reach and frequency, and holds that inventory until the booking is confirmed
  ([Meta](https://developers.facebook.com/documentation/ads-commerce/marketing-api/reservation)); TikTok sells the same
  up to 225 days ahead ([TikTok](https://ads.tiktok.com/resources/help/article/reach-frequency-ad-buying-type)).

## 3. Directory and B2B listing packages: IndiaMART, TradeIndia, JustDial, Zillow

None of these publishes how it shares places, so this section is thinner and partly second-hand.

- **IndiaMART** sells yearly packages (Star, Leader and their Pro versions) whose listings get priority in search, and
  the higher the plan, the more visibility ([IndiaMART](https://help.indiamart.com/knowledge-base/im-star),
  [OwnlyBrand](https://ownlybrand.com/blog/indiamart-im-star-pro-vs-maximiser-which-gets-better)). No source describes
  how paid suppliers in the same tier are ordered among themselves.
- **TradeIndia**: paid memberships add visibility; nothing public on ordering
  ([eChai](https://echai.ventures/gtm/gtm-channel-ecosystem/indiamart-tradeindia-or-justdial-which-brings-better-b2b-leads)).
- **JustDial** sells two kinds of place, by its own sales script: **fixed top-five positions**, "not biddable", sold
  only while available, and a cheaper package shown **on a rotational basis** when fixed places are taken
  ([sales script](https://www.scribd.com/document/812641689/TME-Script)). This is the clearest model of a flat-price seller
  that both guarantees and rotates: scarce fixed places that sell out, and rotation for the rest.
- **Zillow Premier Agent** sells share of voice per ZIP code: 100% means appearing every time; when more agents buy, each
  one's share falls in proportion to budget, leads follow the share, and order on the page is random
  ([Zillow](https://www.zillow.com/agents/core-principles-of-premier-agent-advertising)).

## 4. What keeps paid ads working for buyers too

- **Ads stay relevant**: Amazon filters by relevance before bids count (above).
- **Ads are held to a share of the page.** One vendor guide puts the ceiling at about 20% of results
  ([Hello Retail](https://helloretail.com/nl/blog/2026-05-06-sponsored-products-best-practices/)); eBay shows 48 listings
  with 13 sponsored ([Marketplace Pulse](https://marketplacepulse.com/articles/ebay-is-stuffing-its-search-results-pages-with-ads)).
- **Too many or poor ads cost trust.** Buyers view sponsored listings with suspicion and lean to organic ones
  ([Columbia](https://business.columbia.edu/press-release/cbs-press-releases/online-shopping-insights-sponsored-product-listings-actually));
  in a field experiment, more sponsored listings didn't change clicks or orders overall, and in clothing and shoes they
  outperformed organic ones ([INFORMS](https://pubsonline.informs.org/doi/full/10.1287/isre.2022.0188)), which is
  encouraging for a textile marketplace.

## 5. What this means for Cosora

Cosora's ads are flat-rate per day, sold per place type, reviewed by hand, and never priced by bid (project rule). So the
choice is among the fixed-price models in sections 2 and 3, not an auction.

| Option | What it does | Gives the seller | Trade-off |
|---|---|---|---|
| **A. Rotation, least shown first** | Each page view fills a place from all its running campaigns, picking the ones shown least so far (per day of their run), with random order among equals. | Every running campaign gets views; views are shared equally. | A seller's share falls as more campaigns run, with no floor. |
| **B. Sell-out cap** | A place type takes only as many running campaigns as it holds (per category and state); more wait or start later. | A guaranteed place, like JustDial's fixed positions. | Turns sales away; needs "booked until" dates in the builder. |
| **C. A + a soft cap** (recommended) | Rotation as A, and a cap on how many campaigns can share one place at once (for example 3 × its size), so nobody's share drops below about a third. | A fair, known minimum share; sales continue up to the cap. | Needs both a serving change and a check at checkout. |
| D. Auction / pay per click | Rank by bid × relevance, charge per click. | Most efficient at scale. | Against Cosora's flat-rate rule; a much bigger change. |

Whatever is chosen, two smaller steps follow from the research:

- **Pace and tell the truth.** Report each campaign's views honestly (already done) and say "being shown to buyers" only
  while it is actually getting views.
- **Keep the ad share of a page bounded and relevant**: state targeting applies everywhere, but
  category only filters campaigns whose seller picked target categories (`ad_targeting_matches`), so a campaign without
  them shows to every buyer whatever they buy; keep the number of
  sponsored blocks per page tied to the organic content, as Sale and For You do now.

Recommendation: **C**. Rotation alone is the smallest fix and removes the zero-views problem today; the cap keeps a
flat-rate price meaning something as the number of sellers grows. Both are a change to `active_ads()` (ordering by
views served instead of newest first) and to the checkout (a count of running campaigns per place), described in
`documentation/ranking.md` in the same commit, as its rule requires.

## How this was researched

Thirteen web searches on 2026-12-18, inline (no separate research agents, per the Pro-plan rule). Platform help pages were
used where they exist (Amazon, Etsy, Google, Meta, TikTok, IndiaMART, Zillow); Flipkart, Meesho, Alibaba's fixed ranking,
TradeIndia and JustDial publish little, so those points rest on practitioner guides and a sales script and are marked
as such. Prices and ranking formulas change; check the platforms' current pages before quoting any number.
