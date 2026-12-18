# Subscription pass and code review — 2026-12-18

Asked by Mitra (2026-12-18): "run an actual pass with all the subscriptions of the vendor side and check each feature of
each subscription; also do a code review of the same". Done inline in one session (Pro plan: no subagents), on the local
stack, progress saved here after each step.

## 0. Set-up and parity with production

- Production (`fjvwzcvaycjbzazcfpkj`) read only. Local stack function bodies compared with production's (public and
  admin schemas, md5 without CR): 829 production, 827 local; 5 differ and 2 are production-only, none of them a
  subscription function (product thumbnails, blog revalidation, `admin_vendor_registration_decide`). Plan limits are
  identical (md5 per plan). Plan copy (`display`) differs locally (older copy); the pass uses production's.
- Production switches: all on except `bulk_import` and `careers_page`. The browser pass runs with the same.
- Another session was using the local stack at the same time (`ads-all-types.spec.ts`, vite :8096). This pass uses its
  own accounts (`subpass-*`) and doesn't run other specs' cleanups.

## 1. What each plan gives (production `subscription_plans.limits`, read 2026-12-18)

| Feature | Free | Basic ₹699 | Silver ₹1,499 | Gold ₹2,299 | VIP ₹22,000 |
|---|---|---|---|---|---|
| Listings (`product_cap`) | 10 | 10 | 20 (19 until 2026-12-18, Q-1) | 200 | unlimited |
| Ad reach (`ad_location_scope`) | none | 1 state | 4 states | pan-India | global |
| Seal (`vendor_entitlements().seal_tier`) | none | verified | verified | gold | vip |
| Search boost tier | 0 | 1 | 2 | 3 | 4 |
| Featured place | none | none | top 10 | top 5 | spotlight |
| Lead alert channels | none | digest | app, digest | app, email, WhatsApp, SMS | same + priority |
| CRM level | none | none | pipeline | analytics | success |
| Account manager | none | none | shared | named | vip |
| Overseas requirements | no | no | no | gold (after VIP's 24 h) | vip (first) |
| Catalogue | 1 PDF | PDFs | bulk (switch off) | bulk (switch off) | bulk (switch off) |

## 2. Database rules: the 17 subscription harnesses

`node scripts/subscriptions/run-harnesses.mjs` on the local stack: 10 harnesses pass, 7 report failures. Every failure
is the test environment, not the product:

- The local switches were all on (another session had set them like production); the harnesses expect them off.
  `p0` cases 10, 11, 18 ("flags off by default", allowlist, "gate switch off").
- With `seller_registration_required` on, the harnesses' throwaway sellers aren't registered, so quotes, listings and ads
  are refused with "Finish your seller registration first" (`p0` 7, `p5` 15, `p7` 11, `p8` 9 and 16, `p11` 2–5,
  `subs_review_leftovers`).
- Rerun with every switch off inside each harness's own transaction: all of p0, p5, p7, p8, p11 and leftovers pass.
- `p6` case 2 ("VIP is told first, then the bigger plan") still expects Gold before Silver. Since Standing (2026-11-15)
  the order within the instant tier is match + 0.1 × Standing first, then plan (documented in `ranking.md` §7); with
  Standing equal for every seller, case 2 passes. The harness predates Standing.

Result: every plan rule in the database holds. The harnesses need updating for the registration gate, the switches and
Standing (finding T-1 below).

## 3. The pass per plan (`tests/local/subscription-pass-2026-12-18.spec.ts`)

One fresh seller per plan, on the plan through `subscription_activate` (what a paid order runs), switches as production.
**23 of 23 pass** (the 20 per-plan tests passed twice; the 3 purchase tests passed alone, then once lost port 8787 to the
other session's Razorpay mock).

| Checked | Free | Basic | Silver | Gold | VIP |
|---|---|---|---|---|---|
| `vendor_entitlements` = the table in §1 (16 fields) and `get_vendor_plan` names the plan | ✓ | ✓ | ✓ | ✓ | ✓ |
| Listing limit, publishing as the seller (batch, then one more): refused at the limit; a draft always kept | 10 ✓ | 10 ✓ | 19 ✓, 20 ✓ after Q-1 | 200 ✓ | 206, none refused ✓ |
| Sidebar lists exactly the plan's pages (Lead alerts, Overseas leads, CRM, Account manager, Visibility) | none ✓ | 2 ✓ | 4 ✓ | 5 ✓ | 5 ✓ |
| Each gated page opens, or sends the seller away (6 routes incl. CRM analytics) | ✓ | ✓ | ✓ | ✓ | ✓ |
| Lead alerts page lists the plan's channels | — | digest ✓ | app, digest ✓ | 4 ✓ | 4 ✓ |
| Subscription page names the plan | ✓ | ✓ | ✓ | ✓ | ✓ |
| Ads builder, with a product picked: only Free is told campaigns need a paid plan; the builder names the plan's reach | notice ✓ | 1 state ✓ | up to 4 states ✓ | pan-India ✓ | custom / global ✓ |
| Store page (signed out): TrustedSEAL; Gold / VIP chip; "Plan: …" | none ✓ | seal ✓ | seal ✓ | seal + Gold ✓ | seal + VIP ✓ |
| No page errors | ✓ | ✓ | ✓ | ✓ | ✓ |

Buying through the real payment functions (f3_edge_runtime, Razorpay test keys, a Razorpay mock): **Free → Basic**
(Razorpay asked for exactly the dialog's ₹824.82; invoice issued; seal and Visibility on), **Basic → Gold** (an upgrade,
charged less than Gold's full price, CRM analytics, overseas leads and 200 listings on), **Gold → Silver** (a downgrade:
paid now, Gold stays in force, Silver scheduled).

The existing per-phase browser specs (`subscriptions-p0…p13`, `plans-and-refunds`): 27 pass, 3 skipped, 9 fail. Each
failing assertion needs a state this stack didn't have, not a product fault (finding T-2): a switch off for a seller
not on its list (p0 checkout closed, p3 no autopay, p5 city chips, p10 another buyer sees no featured tag; p2 expects
the sentence without "plan reminders", shown when `subscription_lifecycle` is on), and an
unregistered seller (p7 quoting; p1 and plans-and-refunds ×2 buying a plan: the registration gate is on). A first reading
blamed Razorpay keys in the edge runtime for the last three; the runtime they call holds none, and they pass in demo mode
once the switches are off.

The ads row was corrected the same day: the first version looked for the notice before a product was picked, when no
plan shows it, so it could not have failed for a paid plan. It now picks a product first; 23 of 23 pass again.

Production, read only: no paid subscription exists yet; email, WhatsApp and SMS aren't live (no provider keys), so
Basic's only alert channel (the daily digest email) and Gold's email / WhatsApp / SMS show "Starting soon". Basic's copy
says "Alerts: No" and Gold's "Instant, in the app", so nothing promises more than is sent. The jobs exist and run:
`lead-alert-digest`, `subscription-expiry-sweep`, `billing-reconcile`, `notification-dispatch`, `engagement-retention`,
`vendor-standing-refresh`.

## 4. Code review

Inline review of the subscription code (Pro plan: no review agents): the payment functions
(`subscription-create-order`, `-verify-payment`, `-webhook`, `_shared/fulfil.ts`), `vendor_entitlements()`,
`enforce_product_cap()`, `admin.lead_alert_fanout()`, `src/lib/plan.ts`, `TierGate`, the sidebar's plan entries and the
Subscription page's purchase handling, plus every change to them since the 2026-12-05 review (seller loader, phone
layouts, CRM wording, invoice rows on a phone).

**Not read in the first reading:** `subscription-autopay`, `_shared/autopay.ts`, `_shared/discounts.ts`, `_shared/gst.ts`,
`admin.subscription_quote()` and `subscription_fulfil()` in full, `src/lib/queries/subscriptions.ts`, the rest of
`Subscription.tsx`, and Cosora-Admin's subscription screens. Read the same day at Mitra's word ("do the code review"):
§4b.

**No high-signal bugs found in what was read.** Checked in particular: the amount is priced on the server, never taken
from the browser; the
signature is checked before the order's owner; a ₹0 order is fulfilled only for its owner and only at amount 0; demo
mode can't run while a Razorpay secret is set; the webhook answers 500 only when the database is unreachable; the cap
trigger counts under a per-seller lock and a batch insert can't slip past it (tested: 200 at once, then one refused);
the phone invoice row adds GST the same way the table does; the sidebar and `TierGate` read the same entitlement keys.

## 4b. The rest of the subscription code (2026-12-18, Mitra: "do the code review and release")

Read: `subscription-autopay` (start, verify, cancel, admin_cancel), `_shared/autopay.ts`, `_shared/discounts.ts`,
`_shared/gst.ts`, `subscription-create-order`'s pricing, the production bodies of `admin.subscription_quote()`,
`subscription_fulfil()`, `subscription_activate()`, `autopay_charge()`, `autopay_mandate_event()`,
`autopay_mandate_create()`, `autopay_vendor_open()` and `admin.autopay_sync()` (production and the local stack have the same
md5 for the first three), `src/lib/queries/subscriptions.ts` (purchase, autopay), `Subscription.tsx` (purchase, renew,
autopay handling) and `PlanCheckoutDialog`, and Cosora-Admin's Subscriptions page (plan change, cancel, refund) with a scan
of Discounts, Payments and Billing details for money arithmetic.

Checked and sound: the autopay signature (HMAC of payment|subscription, constant-time compare) is checked before the
mandate's owner; a code is held under the code's lock and given back when anything after it fails; a Razorpay
subscription nobody can pay for is cancelled; the first period is priced by the same quote as a one-off order and each
renewal at list price with GST; an order's list and discount are what was charged, so the invoice's taxable value and GST
add up to the payment; an upgrade's credit is the unused share of paid, unrefunded, unsuperseded invoices, and the upgrade
supersedes them, so credit can't be counted twice; a ₹0 order needs its code confirmed or a ₹0 price; a paid order that
can't activate opens a billing incident instead of being lost; an autopay charge of the wrong amount opens one too;
Cosora-Admin changes and cancels plans only through the database functions, after turning the seller's autopay off.

One bug found (R-1 below), fixed and tested.

## Findings

| # | Severity | Where | Finding | Status |
|---|---|---|---|---|
| T-1 | Low (tests) | `scripts/subscriptions/*.sql`, `run-harnesses.mjs` | 7 harnesses fail on a stack whose switches are on: they assume every switch off and no registration gate, and p6 case 2 predates Standing. They pass with the switches off in the transaction and Standing equal. Fixed: `run-harnesses.mjs` turns the switches off inside each harness's transaction (rolled back, so the stack's switches never change); p6 case 2 gives the four sellers the same Standing. All 17 pass (283 cases). | Fixed |
| T-2 | Low (tests) | `tests/local/subscriptions-p0,p1,p2,p3,p5,p7,p10`, `plans-and-refunds` | 9 browser tests fail on a stack set like production: they assume a switch is off for sellers not on its list, or a seller who needn't register. Fixed: `switchesOff()` / `restoreSwitches()` in `tests/local/stack.ts`, called in each of the 14 files' beforeAll / afterAll (every switch off for the file, the earlier state kept in a file beside the stack's keys so a restarted worker restores it). 36 pass, 3 skipped by design (two need a side runtime with a Razorpay mock for autopay and ad payments; one runs only on a stack without billing details); switches back as they were. | Fixed |
| U-1 | Low (UX) | `src/pages/Advertisements.tsx` | A Free seller sees "Start Advertising — From ₹22 per day" and the ad types; "Advertising is a paid feature" appears only once a product is picked (the price panel). The Trusted Seal and certificate are on sale to Free, so the builder stays open. Fix: say "Campaigns need a paid plan; the seal and the certificate don't" at the top for Free. | Open |
| Q-1 | Question | `subscription_plans.limits` | Silver allows 19 listings (copy says 19 too). The other caps are 10, 10, 200 and unlimited; 19 looks like it was meant to be 20. Mitra: "it should 20 listings". Fixed: migration `20261218140000_silver_twenty_listings` sets the limit and the plans page copy to 20 and resumes any Silver seller's paused listings up to it; harness p11 and the pass spec expect 20. | Fixed |
| R-1 | Medium | `admin.subscription_quote()` | "One period paid ahead at most" (Subscription FAQ, claude.md) held for a downgrade but not a renewal: each Renew moved the period end one more period on, so a seller could pay any number of periods ahead (local stack: three renewals in a row ran three months out). Fixed: migration `20261218150000_one_period_paid_ahead` refuses a renewal or downgrade while the period end is more than one of the current plan's periods away, with the answer a scheduled change already gets (`already_scheduled`: "You've already paid for your next plan period"), so no page or payment function changed. Autopay renewals are charged when the period ends and aren't affected; upgrades are unchanged. The migration checks itself (renew 20 days before the end: allowed; 50 days: refused; upgrade: allowed). | Fixed |

## 5. The old tests, fixed (2026-12-18, Mitra: "check the old test and fix what needs to be fixed")

Nothing in the product changed. The tests now set the switches they were written for, and say why:

- `scripts/subscriptions/run-harnesses.mjs`: each harness runs inside `begin; update feature_flags set enabled = false
  …; <harness>; rollback;`. 17 of 17 pass on a stack whose switches are all on, and the switches are unchanged after.
- `scripts/subscriptions/p6_lead_alerts.sql` case 2: the four sellers get the same Standing, so the plan decides, as the
  case means to test.
- `tests/local/stack.ts`: `switchesOff()` / `restoreSwitches()`; the 14 per-phase spec files call them. 36 passed, 3
  skipped (by design), 0 failed; the switches were back to 18 of 20 on afterwards.
- The production-like check is `tests/local/subscription-pass-2026-12-18.spec.ts` (switches as production): 23 of 23.
