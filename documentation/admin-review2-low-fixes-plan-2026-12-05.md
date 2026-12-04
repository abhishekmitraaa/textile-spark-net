# Cosora-Admin review 2026-12-04: the seven Low fixes (plan, 2026-12-05; LIVE 2026-12-05)

Mitra, 2026-12-05: "continue to the lows". The items are AR2-L1 … AR2-L7 in `ToDo.md`. Branches
`fix/admin-review2-low-2026-12-05` in both repos. Nothing goes to production without asking first.

## Database: `supabase/migrations/20261205140000_admin_review2_lows.sql`
- L2: the seven older admin function versions are kept but browsers lose EXECUTE on them. They aren't dropped:
  `admin_feature_flag_set` with 5 arguments calls the 4-argument one inside, and each old one only wraps a newer one
  (all are SECURITY DEFINER, owned by postgres, so the inside calls keep working). Each gets a "Superseded" comment.
  Six old SQL harnesses that called the old forms now call the current ones (`registration.sql`,
  `04_app_paths_regression.sql`, `todo-batch/harness.sql`, `support-role-simulation.sql`, `p0_foundations.sql`,
  `p1_billing_core.sql`); `harness.sql` passes the report ids the reviewer saw, and test 40 expects the current
  "someone else decided" answer (P0001).
- L3: `admin.csp_violations_prune()`, job `csp-violations-prune` (03:33 UTC): CSP reports not seen for 90 days go.
- L5: `approve_ad_campaign()` grants a seal or certificate badge only when the campaign goes live at approval;
  `sweep_ad_schedules()` grants it when a scheduled one starts. Patched from the live text (identical on production
  and the local stack, CR stripped).
- L7: indexes on `admin.followed_digest_log(vendor_id)` and `admin.product_first_live(vendor_id)`; an identity
  primary key on `admin.buyer_contact_reveals` and `admin.support_purge_log` (their writers name their columns).

## Cosora-Admin
- L1: `useUnsavedChanges` takes its guard history entry off before following a confirmed link (and a `leavingRef`
  keeps the Back handler from asking again while the router re-renders), so Back lands on the edited page once.
- L4: the ad queue's oldest wait reads "55 days" past 48 hours.
- L6: Approve asks first when a listing has no photo, no price or no category ("Approve anyway"). A wrong category
  still needs the moderator's eye.
- L7: `src/lib/database.types.ts` regenerated from production (`supabase gen types --linked --schema public`); 41
  `as never` casts removed (25 function names, 16 argument objects); three nullable arguments cast with a note.

## Tests (local stack)
- Migration self-check (old versions not executable by anon/authenticated; newer ones are; job; badge move; keys).
- L5: a seal campaign starting tomorrow → approved "scheduled", no badge; started by the sweep → badge to its end; one
  starting now → badge at approval, 30 paid days from approval. L3: a 100-day-old report pruned, a 5-day-old kept.
- Harnesses before/after: registration 3 fail / 110 pass both; 04 6/6 both; todo-batch 49/0 both; p0 1/28 both;
  p1 0/26 both (the remaining failures predate this change: old fixtures).
- Cosora-Admin in the browser: L1 Admin Log → Back → Billing details → Back → Reports with one confirmation; Cancel
  keeps the edit; browser Back while editing leaves in one press; L4 "oldest waiting 55 days"; L6 dialog lists "no
  photo, no price"; all 44 routes clean as super admin; tsc and build.
