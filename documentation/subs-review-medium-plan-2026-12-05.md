# Vendor subscriptions review 2026-12-05: the Medium fixes (built, not live)

Mitra, 2026-12-05: "release and then start with the medium items". The list is in `ToDo.md` (VS-M1 … VS-M7). Branch
`fix/subs-review-medium-2026-12-05` (buyer repo only). One migration, `20261205160000_subs_review_medium.sql`, patching
three function bodies that were checked identical on production and the local stack (md5 of the body, CR stripped).

## VS-M1 A failed read says so
- `/subscription`: until the plan is read, the plan card is a spinner, or "We couldn't load your plan. Your plan hasn't
  changed." with Try again; the plan buttons are disabled and none is marked current. Billing History says it couldn't
  load the invoices instead of "No invoices yet".
- Visibility, Lead alerts, CRM, CRM follow-ups, CRM reports, Overseas requirements and Account manager: a failed read
  shows `<LoadFailed>` with Try again, not a spinner for ever or an empty page.
- An invoice that fails to load says so with Try again, apart from "Invoice not found".

## VS-M2 Phone Back closes the dialog
`useBackCloses()` inside the plan checkout, CRM's Add lead, the CRM lead sheet (board, list and follow-ups) and Choose
listings on Products. The lead sheet's links replace the sheet's history entry (`isOverOverlay()`), so Back from the chat
returns to the CRM.

## VS-M3 Invoice Back
"Back to Subscription" is `useStepBack("/subscription")`: it goes back, and opened from a link it goes to the page.

## VS-M4 CRM past 1,000 leads
Open leads are read 1,000 at a time up to the CRM's 5,000 (`readPaged()` in `queries/crm.ts`, ordered on a unique key),
and so are the requirements already tracked (the Leads page's marks).

## VS-M5 Featured impressions
- A signed-out caller of `log_featured_impressions()` is limited per network address: 120 calls (up to 20 items each)
  per 10 minutes, keyed on Cloudflare's `cf-connecting-ip` (an IPv6 address by its /64); callers without it share one
  ceiling of 2,000. Over it, nothing is recorded. The same counter as `log_engagement_event` (`admin.engagement_rate_ok`,
  its own `feat:` keys). Signed-in viewers keep the 30-minute dedupe per viewer.
- Kept 91 days: the daily `engagement-retention` job deletes older impressions (up to 50,000 a run), so no new job.
  Visibility's longest window is 90 days. Index on `created_at`.

## VS-M6 Gold and VIP seals on the store and product pages
`<SealTierChip>` ("Gold verified", "VIP trusted") beside the seal on the store header and the product page's seller card,
from `sealTierFromParts()`, shown where the `featured_listings` switch is on for the viewer, as on search.

## VS-M7 Complimentary plans
`get_vendor_plan()` returns `complimentary` (a `subscription_grants` row for the subscription in force, its plan and its
end: the rule `admin_subscription_kpis` uses). `/subscription` then says "Complimentary. Given by Cosora. Nothing to pay."
instead of the list price.

## Tests
- `scripts/subscriptions/subs_review_medium.sql`: 7/7 (rate limit per address, a second address, a signed-in viewer,
  no Cloudflare address, retention, complimentary and paid).
- `tests/local/subs-review-medium.spec.ts`: 5/5. Regression: p4, p8, p10 and subs-review-high specs 12/12; typecheck,
  i18n and the full build pass.

## Release (Mitra's yes first)
1. Re-check the three bodies' md5 on production; apply the migration with the CLI (`db query --linked`).
2. Push buyer main.
3. Docs: changelog, ToDo lines removed, this plan marked live, securityflags (the featured impressions row closed).
