# Buyer side check, 2026-12-22

Mitra asked for every buyer page, button and feature to be tried on a phone and a laptop as a real customer would, thinking
of someone aged about 40: is everything lined up, does anything cover anything else, does every button do something, and does
every page have links to it for search engines. Bugs, alignment and links were to be fixed; changes of opinion only suggested.

Everything was done on the local copy of Cosora (`.claude/tmp/localstack`), never on the live site. Branch
`fix/buyer-ui-qa-2026-12-22`.

## What was tried

- **Three buyers were made and used like real ones** (see "Test data"): signing up by phone and code, choosing a role and
  interests, accepting the Terms, posting requirements with photos, comparing, accepting and rejecting quotes,
  chatting (text, photos, a PDF, a voice note, a contact card, a report), calling, following, saving to folders, reviewing with
  photos, reporting fraud, sending feedback, changing language, currency, interests and social links.
- **Every buyer page was opened** at a phone's and a laptop's width, signed out and signed in: 49 pages signed out and 47 signed
  in on a phone, 47 signed in on a laptop, 40 again in Gujarati on a phone. None scrolls sideways and no picture is broken.
- **Every menu, sheet, picker and dialog** was opened and closed with its own button, the phone's Back and Escape.
- **Links between pages** were counted on the signed-out phone site, before and after.

## What was fixed

### Search engines and links
- Every page had the landing page's title and description. Each now has its own, with one address (`canonical`) and, for pages of
  an account, "don't list this" (`noindex`). One table: `src/lib/seo.ts`.
- Products, stores, guides and category results are named after what they show. Products carry their price, breadcrumb and real
  reviews as structured data; the home page says who runs Cosora.
- Every public page ends with links to the main sections. Before, these pages had almost no way in:

  | Page | Links to it before | After |
  |---|---|---|
  | `/services`, `/freelancers` | 0 | 9 |
  | `/video-closeups` | 1 | 11 |
  | `/cosora-studio`, `/seller` | 1 | 10, 11 |
  | `/home/trends`, `/home/sale` | 4 | 12 |
  | `/search` | 1 | 23 |
  | `/requirement/post-requirement` | 1 | 40 |

- The header, menu, breadcrumbs and cards are real links, so they open in a new tab too.
- The sitemap lists only pages meant for search. A page that doesn't exist says so in plain words, with somewhere to go.

### Things that didn't work
- **Chat:** a photo just sent didn't show until a reload; the chat opened a few messages up instead of at the end; the paperclip
  refused photos; every quote row in the inbox read "Quote · Chat".
- **Quotes:** a quote that arrived while the page was open needed a reload. Accept and Reject said what happened in a line that was
  off the screen; it's a message now. The details sheet's text showed through under its buttons.
- **Back and Escape** close every sheet and list. They ignored the filters, quote details, the review form, enlarged review photos
  and the sign-in page's country and language lists.
- **Saved products:** one tap in a small menu deleted a folder for good; it asks first. A second folder with a name already used
  is no longer made. Sharing a folder shares its products' links, because the folder's own address opens only for its owner.
- **Post a requirement:** a missed answer is marked on the form and scrolled to. The requirement is named with the buyer's own words.
- **Reviews:** the form's Save was under the bottom bar on a phone. 4.5 stars drew as five.
- **Sale:** "View all deals" did nothing when all deals were already showing. **Store page:** product pictures in the first row
  didn't open. **Notifications:** a support notice opened the list, not the request. **Microphone:** a refused search by voice said
  nothing. **Social links:** any text at all was marked "Added". **Sign-up:** typing a pincode lit up "Use current location".
- Ratings of "0.0", "Top Rated 0.0" and "0 enquiries" no longer show, "0 months" as a member is "New this month", and Following
  doesn't speak of "your followed brands" to someone who follows none.

### Alignment and look
- Prices read "₹1,20,000", not "₹120000", everywhere.
- Messages show at the top on a phone; at the bottom they covered the menu, the chat box and buttons.
- Pages with only a "← Back" heading (Edit profile, a store, the legal pages) have the Cosora bar on a laptop, where there was no way
  to search or open chats from them.
- The logo stands over the page's left edge. Colours a seller typed in one box ("White, pink") are separate colours. Trends shows
  its looks side by side on a laptop instead of one stretched picture. A category opens at its top. The code boxes are whole. The
  pincode box is wide enough for its own words. The last search row on a phone has no lone card under it. "Sample" no longer sits
  on a service's name.
- The TrustedSEAL badge and the rating sit on a product's photo; the seal hung half off its edge.
- 64 labels that stayed English in Hindi and Gujarati are translated.

### Speed
The first download stays within its limit (221.7 KB of 222): the footer, the page titles, the "page not found" page, the photo
shrinking and the overseas-approval notice load when needed.

## Suggestions (nothing below was changed)

Most useful first, thinking of a customer of about 40.

1. **Bigger small text.** Many labels are 10–11 px and light grey (dates, minimum order, seller's city). 12–13 px and a darker grey.
2. **Plain words** for RFQ, MOQ and GSM: "Request for quotes", "Minimum order", "Fabric weight (GSM)".
3. **Ask before Accept or Reject on a quote,** or offer Undo. One tap decides an order now. Show an "Accepted" count too.
4. **The landing page's Google title and description speak only to sellers** ("for Manufacturers", "Upload products"). The page itself
   already speaks to buyers; the title should too.
5. **Landing page claims with nothing behind them:** "50K+ Products listed", "10K+ Verified brands", "5K+ Manufacturers", "Every
   supplier is vetted", "TradeSEAL partners" (the badge is called TrustedSEAL). Prove or remove.
6. **Allow zooming with two fingers.** It's switched off by decision; people with weaker eyes need it.
7. **After posting a requirement,** make "See it in My Quotes" a full button, not a thin link.
8. **Requirement titles** start with the category, so the product's name is cut off. Put the name first.
9. **Fill in the state from the pincode** at sign-up (needs a pincode list).
10. **Store page:** hide "Not provided" rows and add Share. "Company MD" could be "Owner".
11. **Sale:** the "MEGA SALE" heading shows even with no deals.
12. **Services and Freelancers filters** act only on the sample profiles, not on real listings.
13. **One icon for saving:** a heart in some places, a bookmark in others.
14. **Quotes:** Chat and Call appear twice in the details; "Cancel" in the quote chat should be "Close".
15. **Chats page** offers Post Requirement twice; the quotes strip shows in a chat that has no quotes.
16. **"No ratings yet" and "No reviews yet"** show together; one is enough.
17. **To-top button** covers the last card on some pages; show it only while scrolling up.
18. **Notifications:** "Not live yet" reads like a fault. "Coming soon" is kinder, or hide the switches.
19. **The menu** hides "Blogs" behind the currency box on a short phone. **Trends'** "Denim" pictures aren't all denim. The landing
    page's "Join as a buyer" opens sign-in, which confuses people who already joined.
20. **After the sample sellers are removed:** add real products and stores to the sitemap, and link previews with their pictures.

## Test data (kept)

All on the local copy. A full export is in `.claude/tmp/bqa/test-data-2026-12-22.json`, about 400 screenshots in
`.claude/tmp/bqa/shots/`. Their sign-in numbers are in the export; any six digits work as the code.

| Buyer | What they have |
|---|---|
| Meena Sharma, Meena Boutique | Kurta requirement with 3 quotes (₹445 accepted, ₹480 shortlisted, ₹410 rejected); a starred and reported chat; follows Bangalore Shirt Co.; folder "Diwali order 2026" with 3 products; a 4★ product review with a photo and a 5★ store review; fraud report CS-001341 and feedback CS-001342 |
| Rajesh Khanna, Khanna Garments | Formal shirt requirement with 3 quotes (₹385.50 accepted, ₹390 shortlisted, ₹340 rejected); two requirements waiting for review; a chat with text, photos, a PDF, a contact card and a voice note |
| Farida Sheikh, Farida Silk House | A new account taken through every sign-up step on a phone |

Changed on the local copy and not put back: the `email_verification` switch is on, and the test seller "Local Textiles" has a
phone number.

## Checks

- `node scripts/buyer-pages-check.mjs` (new, in CI): every route has a title and description of a sensible length, no two alike; the
  sitemap lists only pages meant for search; prices, minimum orders and colours read correctly.
- Typecheck, `npm run i18n:check`, the full build with its size limit, and the offline scripts pass.
- Browser tests on the local copy: 191 tests in 34 files, all passed (buyer pages, chat, quotes, sheets, support,
  Video Closeups, ads, and the sideways-scroll sweep signed out and as a buyer). Three of them expect the seller-registration or
  email-verification switch off and were run that way. The sweep of the seller's pages, and a tablet, were not run.
- Seven tests were out of date and corrected: wording this work changed, an account without the Terms, switches that are on
  now, and the number of ads that fills a place (5 times its size since 2026-12-18).
- One test's clean-up (`clearSupport()`) emptied every support request on the local copy, the two reports above included. They were
  sent again through the app, and the clean-up now removes only the test accounts' own.
