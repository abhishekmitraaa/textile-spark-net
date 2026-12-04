# Cosora-Admin review 2026-12-04: the four Medium fixes (plan, 2026-12-05; LIVE 2026-12-05)

Mitra, 2026-12-05: "yes, fix the medium ones too"; AR2-M4 answered "Honest wording + overdue alert". The items are
AR2-M1 … AR2-M4 in `ToDo.md`. Branches `fix/admin-review2-medium-2026-12-05` in both repos. Nothing goes to production
without asking first.

## AR2-M1 — a crash or a missing page file empties Cosora-Admin
- Cosora-Admin `src/components/RouteErrorBoundary.tsx`: inside the shell around each section (keyed on the route, so
  another section starts clean) and around the whole app. A page file that won't load reloads once (`newDeploy.ts`),
  then says "This section couldn't load" with Reload; any other crash says so with Try again / Reload.
- Tested: Leads' file blocked in the browser → the message inside the shell, sidebar kept, Reports opens after it.

## AR2-M2 — chat review can't block when both or neither people have a seller profile
- The database already accepts either participant (`block_account_from_review`); only the page refused. Now, when the
  sides can't be told, the queue offers "Block <name>" for each person, and the reason dialog asks which role that
  person played in the chat (nothing preselected; Suspend stays off until chosen). Resolved chats are unchanged.
- Tested: "Local Buyer ↔ Extra Three" → Block Local Buyer, role Buyer → review `buyer_blocked`, account suspended.

## AR2-M3 — Ads › Monitoring downloads every campaign and paid order
- `supabase/migrations/20261205120000_admin_ads_monitoring.sql`: `admin_ads_monitoring()` (super_admin, ads_moderator,
  support) returns booked today / month (India time, live or free money), all-time impressions, clicks, active count,
  the per-seller leaderboard, live campaigns' schedules and the campaigns worth a look; each list its first 100 rows
  with a full count. Cosora-Admin's tab reads it; the browser-side totalling helpers are removed.
- Tested: one call, no `advertisements` / `ad_orders` reads, 67 sellers listed locally; a buyer is refused.

## AR2-M4 — requirement review promised "3–5 minutes"
- Buyer app: "This usually takes a few hours on working days" in PostRequirement, Quick Quote and My Quotes (hi / gu
  and the core catalogues updated).
- `supabase/migrations/20261205130000_rfq_review_status.sql`: `admin_rfq_review_status()` (the reviewers' roles):
  waiting, overdue (over 4 hours) and the oldest. Cosora-Admin shows the count in the sidebar and, on every other
  page, an alert to everyone who reviews while any requirement is overdue; the queue marks a requirement overdue
  after 4 hours (was 5 minutes). `admin_rfq_pending_count()` stays for the panel build already live.
- Tested: 1 overdue requirement locally → the alert on Reports and Ads, not on the queue itself; "waiting 48 d" there.

## Checks and release
- Buyer: tsc, i18n:check, full `npm run build` (bundle budget). Cosora-Admin: tsc, `vite build`, all 44 routes as
  super admin with no errors.
- Order: apply 20261205120000 and 20261205130000 with the CLI, then push both apps (the new Cosora-Admin calls the
  new functions; the live one keeps working until it is replaced).
- Production on 2026-12-05: 2 requirements waiting since 2026-11-16 (18 days); the alert will show at once.
