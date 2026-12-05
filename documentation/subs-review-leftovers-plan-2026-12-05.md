# Vendor subscriptions review 2026-12-05: the leftovers (LIVE 2026-12-05)

**LIVE 2026-12-05** (Mitra: "Release"): migration applied to Mumbai with the CLI after re-checking
`engagement_retention_run`'s md5 (`4193955c…`), the two empty columns and that nothing refers to the dropped pieces; not
in the ledger. Buyer main `0f2f0eb`, Cosora-Admin main `7df6ede`. Production after: the retention body's md5 equals the
local stack's (`0025f7d2…`), both functions closed to anon and authenticated, `bulk_import` off, the trigger, three
functions and two columns gone, the three date indexes there. Nothing was old enough to delete on the first run
(126 notices, all newer than 180 days).

Mitra, 2026-12-05: "fix/resolve/build the tasks which are left which were discovered from this session and then update
the documents". Asked three questions; the answers: bulk import "Keep it dormant", retention "180 days / 1 year", unused
pieces "Drop them all". Branch `fix/subs-review-leftovers-2026-12-05` in both repos. Migration
`20261205170000_subs_review_leftovers.sql`; it pins the one body it patches (`admin.engagement_retention_run`, identical
on production and the local stack, read 2026-12-05).

## VS-D1 Bulk import: parked
- Production, 2026-12-05: `product_import_batches` empty; `import_products()` already closed to browsers;
  `category_for_import()` callable signed out; the `bulk_import` switch on (all switches went on 2026-11-17).
- Correction to the question asked: the plans page doesn't promise bulk import. Gold says "done-for-you catalogue coming
  soon", VIP "AI catalogue coming soon"; since 2026-10-22 no plan offers bulk import.
- Done: both functions closed to every browser role, the switch off, a comment on the table. Nothing deleted. The
  switch change has no Admin Log row: the log records staff accounts, and a migration runs as the database owner
  (checked on production after applying); this plan and the changelog are its record. The P11 harness opens the functions inside its own transaction, so the parked code stays tested.

## VS-D2 Unused pieces: dropped
Read on production first: nothing references them, and both columns are empty.
- The trigger `trg_quotes_lead_cap` on quotes, `enforce_lead_cap()` and `lead_cap_used()`: the lead cap has been off
  since RFQ/leads R2; the trigger still ran on every quote and did nothing.
- `next_invoice_number()`: invoices are numbered by `admin.next_document_number` (P1).
- `vendor_subscriptions.account_manager_id` and `real_time_alerts_enabled` (and the foreign key).
- Code: both apps' `database.types.ts`, two comments, and `scripts/lead-cap-repro.mjs` removed (it tested the cap only).

## VS-S1 Scale
- **Retention, built.** The daily `engagement-retention` job now also deletes read notices after 180 days, any notice
  after a year, and lead alerts and their runs after 180 days, up to 50,000 rows each a run; indexes on their
  dates. A requirement closes within days, so no alert is ever sent twice.
- **`expire_subscriptions()`, measured, no change.** The 9.7 s was a probe artefact: every seeded subscription differed
  from the seller's cached plan, so the run rewrote ~8,000 seller rows (1.1 ms each through 12 triggers). A realistic
  daily run with all 8,035 local sellers on paid plans (211 lapsing, 1,696 reminders, caches in step) takes 4.1 s, in
  the 08:59 IST background job that nobody waits on.
- **`lead_alert_fanout`, accepted.** 442 ms at 7,967 sellers in one category, inside the admin's requirement approval
  (it was 407 ms before VS-H2 added every paid seller to the pool). Moving it to a queue would need a new job; at today's
  44 sellers it is a few milliseconds.

## VS-T1 Tests
- P0 and P4 pin Free's limit to 2 inside the harness (Free allows 10 since 2026-11-16), so they still test the limit and
  the pausing. P6: counts its own sellers' notices and requirements (the local copy keeps other tests' rows), and tries the
  embedding guard on an update (browsers insert only direct requests since the review flow). P11: see VS-D1.
- `discount-flow-check.mjs`: its stand-in database now answers the order checks every ad order makes since SH-094
  (registration, the certificate address, the seller's live listings); listing ids are uuids. 116 checks.
- `subscriptions-p5.spec.ts` passes as it is.
- New `scripts/subscriptions/run-harnesses.mjs`: every subscription SQL harness on the local stack, fails on any FAIL.
  CI's Checks job now runs the three offline edge-function checks (discounts 116, autopay 49, notification sending 16).
  The SQL harnesses need the local database, so they stay a local run.

## Tests
`run-harnesses.mjs`: all 17 harnesses pass (P0 29, P1 26, P2 21, P3 18, P4 29, P5 19, P6 26, P7 19, P8 19, P9 20, P10
13, P11 9, P12 13, P13 8, High 4, Medium 7, leftovers 3). Offline checks 116/49/16. Specs rfq-leads, p6 and High 11/11.
Typecheck both apps.

## Release (done 2026-12-05)
1. Re-checked `engagement_retention_run`'s md5 and the two empty columns on production; applied the migration with the CLI.
2. Pushed buyer main and Cosora-Admin main (types only).
3. Docs: changelog (both), ToDo section closed, this plan marked live.
