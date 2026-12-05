# Vendor subscriptions review 2026-12-05: the High fixes (LIVE 2026-12-05)

Mitra, 2026-12-05: "store the bugs in todo.md and start fixing the tasks with high priority, ask me if something needs
directions and plan for the obvious fixes yourself". The list is in `ToDo.md` (VS-H1 … VS-T1). Branch
`fix/subs-review-2026-12-05` in both repos. One migration, `20261205150000_subs_review_high.sql`, patching function
bodies that were checked identical on production and the local stack (md5 of the body, CR stripped).

## VS-H1 A late payment for an old upgrade order
- Rule: an order keeps the price it was quoted for 24 hours. `subscription_fulfil()` now values the upgrade credit as of
  the later of the order's creation and 24 hours ago. Paid within a day: as before. Paid later: if the credit it
  counted is no longer there, it is refused like any stale order (`price_changed`), the money stays recorded and a
  billing incident opens for finance to refund (the path AR-H02 already uses).
- Why 24 hours: checkout holds a discount code 30 minutes and the reconciler looks back 3 days; a day covers a slow UPI
  or bank payment and gives away at most a day of credit.
- Test: a probe paying a 300-day-old order is refused with an incident; a 2-hour-old one is fulfilled.

## VS-H2 Lead alerts: VIP first, instant alerts before the daily summary
- Mitra's choice: "Instant first". Order of the 50 places: VIP (`lead_alert_priority`), then sellers whose plan tells
  them as it happens (Silver, Gold), then digest-only (Basic); within each, best match (score + 0.1 × Standing), then
  the bigger plan.
- `admin.lead_alert_fanout()` no longer takes its pool only from `match_rfq_vendors(max × 4)`, which orders before
  plans and cut VIP sellers in busy categories. The pool is every paid seller listing in the category (similarity
  computed for them) plus the vector-near sellers, ranked cheaply on the cached plan and limited to max × 4 before the
  per-seller checks, so the cost stays bounded.
- Tests: the two probes (211 paid sellers with a low-Standing VIP; 60 Basic + 5 Gold), P6 harness.

## VS-H3 Say email only when Cosora can send it
- `admin.notification_channel_ready(channel)`: what the dispatcher last reported as configured
  (`admin.notification_dispatcher_state.configured`; it reports on every run, so after Resend is set up, a test send
  from System Health turns it on).
- `my_lead_alerts().live_channels`: email, WhatsApp, SMS and the daily summary also need that channel ready; until then
  the page shows "Starting soon" (the existing rule: a page never promises a channel that isn't running).
- `my_contact_channels()` gains `email_live`; Vendor Settings says "are emailed to" only then, otherwise that they will
  be once Cosora starts sending email.

## VS-H4 Someone hears from a seller
- Cosora-Admin › My vendors gets a sidebar count: unread seller messages plus open call requests for the sellers the
  staff member serves (`public.admin_am_inbox_status()`, same rule as `admin.am_serves`: super admins and managers
  everyone, an account manager their own and the unassigned). Refreshed every minute, like the requirements count.
- A call request whose day has passed is closed as missed when the seller books a new one, and the seller's page no
  longer shows it as booked.

## Release (Mitra's yes for each step)
1. Migration with the CLI (`db query --linked`), after re-checking the patched bodies' md5 on production.
2. Push buyer main (Settings text) and Cosora-Admin main (badge).
3. Docs: changelog, securityflags (VS-H1 row closed), ToDo lines removed, this plan marked live.
