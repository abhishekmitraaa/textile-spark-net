# Cosora-Admin review 2026-12-04: the two High fixes (plan, 2026-12-05)

Mitra, 2026-12-05: "add them to todo.md and start fixing the high ones". The items are AR2-H1 and AR2-H2 in `ToDo.md`.
Branch `fix/admin-review2-high-2026-12-05` (buyer repo). Nothing is applied to production without asking first.

## AR2-H1 — the registration-uploads sweep never runs (LIVE on the database 2026-12-05)

- Cause: the job's check `select status, found, ran_at into v_bad from admin.registration_upload_sweeps` is ambiguous in
  PL/pgSQL (`found` is also a variable). The error rolls the block back, and `net.http_post` only sends at commit, so
  the sweep function was never called (production: 4 of 4 runs failed since 2026-12-01; one manual dry run 2026-11-28).
- Fix: `supabase/migrations/20261205100000_registration_uploads_sweep_runs.sql`.
  - `registration-uploads-sweep` (03:53 UTC) only posts, to the project's own address (`cosora.functions_origin`, else
    `admin.storage_origin`, as `20261202100000` does; the old text named Sydney).
  - `registration-uploads-sweep-alarm` (04:23 UTC) fails when no real run was recorded in 25 hours, or the last one was
    braked / error / partial. A failed job shows in System Health's job list, as `account-deletion-sweep-alarm` does.
- Tested on the local stack: the post is sent (it was never sent before); the alarm fails with no run, passes after an
  "ok" run, fails after a "braked" run, and a later manual dry run doesn't hide the braked one. The local stack lacked
  `20261129100000`, applied there first.
- Production before applying: `registration_uploads_sweep_due(51)` = 0 on 2026-12-05, so the first run deletes nothing.
- Release: apply with the CLI (`supabase.exe db query --linked -f ...`), not in the ledger like the other CLI migrations;
  then check `cron.job` and, after 04:23 UTC, `cron.job_run_details` for both jobs and a new row in
  `admin.registration_upload_sweeps`.

## AR2-H2 — engagement_events is never trimmed (Mitra 2026-12-05: 90 days + daily totals; LIVE 2026-12-05, main 9f7be08)

- Readers and how far back they look: Live Activity (24 hours), trending searches (30 days), seller buyer-geography
  (30 days by default), ad invalid-traffic queue (7 days by default), Seller Analytics `vendor_engagement_events`
  (up to 365 days: the 7 / 30 / 90 days / 1 year filter).
- Size: 2.8 MB for 5,520 rows (about 520 bytes a row with 8 indexes). Measured on production over 14 days: about one
  product view per visit and about 21 search-result impressions per searcher per day. At 10,000 concurrent users that
  is millions of rows an hour, so raw rows can't be kept for a year on the Free plan (500 MB) or the Pro plan (8 GB).
- Proposed: keep raw events for a short window, and keep a daily total per seller, event type, source, button and search term
  (events, signed-out events, and the day's distinct visitors) for a year, written by a nightly job before the trim. Seller Analytics reads raw rows
  inside the window and the daily totals beyond it; past the window "visitors" becomes the sum of each day's visitors,
  and the card says so. Every other reader stays inside the raw window.
- Decided: 90 days (Mitra, 2026-12-05). Built: `20261205110000_engagement_daily_totals.sql` (daily totals, the nightly
  `engagement-retention` job, `vendor_engagement_summary`), `src/lib/queries/engagement.ts` and `src/pages/Analytics.tsx`
  (the summary; geography capped at 90 days; the visitors note), `tests/local/seller-home-medium.spec.ts`.
- Tested on the local stack: the migration's self-check (totals equal raw events and per-day visitors); a seller's
  1-year summary from raw rows and from totals agree on daily views and ad clicks, sources, product views, signed-out
  views, ad-attributed views and buttons; visitors 625 exact against 765 day-by-day; a term used by 2 people stays
  hidden on both paths; trimming 1,681 old rows left the 1-year summary byte-identical; a second run is a no-op; the
  page shows the new note and "Last 90 days" on the map at 1 year; tsc, eslint and i18n:check pass.
- Release order: apply the migration first (the old app keeps calling vendor_engagement_events, which still works),
  then push the app. Production's oldest event is 2026-09-09, so trimming starts about 2026-12-08.
