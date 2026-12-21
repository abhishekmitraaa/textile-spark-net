# Email verification by code: implementation plan (2026-12-21)

> Executed natively in this session (Mitra's standing rule: no subagents on the Pro plan). **Done: every task built,
> tested and released on 2026-12-21 (main cfba5bc), switch on for everyone.**

**Goal:** A Verify button beside every email field sends a 6-digit code by Resend; the right code marks the address
verified; with the `email_verification` switch on, Cosora emails only verified addresses.

**Architecture:** The database owns the rule, the codes and the limits (`admin.email_verified_for`, `admin.email_codes`,
`admin.issue_email_code`, `public.confirm_email_code`, `public.my_email_verification`). A new edge function
`email-verify` mints through the database and sends through `_shared/resend.ts`. One React component wraps each page's
existing email input.

**Tech stack:** Postgres (Supabase), Deno edge function, React + TanStack Query, Playwright on the local stack.

**Spec:** `documentation/email-verification-design-2026-12-21.md` (approved by Mitra, 2026-12-21).

## Global constraints

- Sign-in is untouched: no change to `auth.users.email`, no Supabase Auth email flow, nothing in `src/lib/auth/`.
- Code: 6 digits, 10 minutes, 5 wrong tries. 60 s between codes, 5 codes a day per account, 3 a day per address.
- Verifying never blocks Next, Continue or Save.
- The code never reaches the browser, a log, a response or a draft.
- The switch `email_verification` ships **off**. With it off, every changed function behaves exactly as today.
- Function bodies replaced in full are guarded by `md5(replace(prosrc, chr(13), ''))` of today's production body;
  insertions use a patch helper that refuses unless its anchor occurs exactly once.
- Every UPDATE and DELETE in a PostgREST-reachable function carries a WHERE.
- New UI strings go in `src/i18n/hi.json` and `gu.json`. Colours come from theme tokens (`brand-side`), never hex.

## Review focus (inputs no task's happy path covers)

1. **Mixed case and spaces:** `" Name@Biz.IN "` is the same address as `name@biz.in`, both in the rule and on screen.
2. **Editing during a pending code:** changing the email while the code box is open closes it. A code made for the old
   address never verifies the new one.
3. **Two quick taps on Verify:** the second tap is refused (`rate_limited`) and doesn't send a second email.
4. **A page loaded before email went live, or the switch off:** a plain field, no button, no error.
5. **The Google sign-in email:** it shows ✓ at once, with no code.

## File structure

| File | Responsibility |
|---|---|
| `supabase/migrations/20261221100000_email_verification.sql` | switch, tables, rule, issue / confirm / status functions, changes to 5 existing functions |
| `scripts/email-verify/email-verify.sql` | SQL harness: rule, issue, confirm, limits, switch on/off, deletion |
| `supabase/functions/email-verify/index.ts` | the `send` action; email copy in en / hi / gu |
| `supabase/config.toml` | `[functions.email-verify] verify_jwt = true` |
| `scripts/email-verify/edge-check.mjs` | runs the function on the local runtime against a Resend stub |
| `src/lib/queries/emailVerification.ts` | `normaliseEmail`, `useEmailVerification`, `sendEmailCode`, `confirmEmailCode` |
| `src/components/EmailVerify.tsx` | the Verify button, the code box, ✓ Verified |
| `src/components/dashboard/EmailUnverifiedAlert.tsx` | the Seller Home reminder |
| 4 pages + `SellerHome.tsx` + `profile.ts` | wiring |
| `tests/local/email-verify.spec.ts` | browser test on the local stack |

---

### Task 1: The database

**Files:** create `supabase/migrations/20261221100000_email_verification.sql` and `scripts/email-verify/email-verify.sql`.

**Interfaces (produced)**
- `admin.email_norm(text) returns text`: `lower(btrim(x))`, or null when empty.
- `admin.email_verified_for(p_profile uuid, p_email text) returns boolean`
- `admin.issue_email_code(p_profile uuid, p_email text) returns jsonb`, service role only. Statuses: `ok` (with `id`,
  `code`, `expires_at`), `switch_off`, `invalid_email`, `deleted`, `already_verified`, `rate_limited` (with
  `retry_after`), `too_many_codes`, `address_limit`.
- `admin.discard_email_code(p_id uuid) returns void`, service role only.
- `public.confirm_email_code(p_email text, p_code text) returns jsonb`, authenticated. Statuses: `verified`, `no_code`,
  `expired`, `locked`, `invalid` (with `attempts_left`), `switch_off`.
- `public.my_email_verification() returns jsonb`: `{switch_on, email_live, verified: text[]}`. `verified` holds this
  account's verified addresses, normalised, including the confirmed sign-in email.
- Tables `public.verified_emails (profile_id, email, verified_at)` and
  `admin.email_codes (id, profile_id, email, code_hash, created_at, expires_at, attempts, used_at, superseded_at)`.
- Changed: `admin.contact_address` (email branch, behind the switch); `public.support_receipt_target` (behind the
  switch); `public.admin_email_verified` (uses the rule); `public.anonymize_account` (deletes `verified_emails`);
  `admin.engagement_retention_run` (deletes codes older than 7 days).

Steps:
- [ ] Write the harness first. Each case raises `FAIL: …` or notices `ok: …`, all inside `begin … rollback`:
  - the rule: a sign-in email counts, case and spaces don't matter, the phone placeholder never counts;
  - issue then confirm: a wrong code leaves 4 tries; 5 wrong locks it; the right code verifies; an expired code
    answers `expired`;
  - limits: a second code within 60 s is `rate_limited`; the 6th in a day is `too_many_codes`; the 4th for one
    address across 4 accounts is `address_limit`;
  - a new code supersedes the old one, and the old code answers `no_code`;
  - `contact_address`: switch off returns the typed `owner_email`; switch on and unverified skips to the sign-in
    email; once verified, returns the owner email;
  - `support_receipt_target`: a phone sign-in account with a verified profile email gets `ok`, with the switch on;
  - `anonymize_account` removes `verified_emails` rows.
- [ ] Run it against the local stack before the migration exists: it fails (functions missing).
- [ ] Write the migration. Same code generator and hash as `issue_account_deletion_code`. Locks:
  `pg_advisory_xact_lock(hashtext('email_code:' || profile))`, then `hashtext('email_code_addr:' || email)`.
- [ ] Apply it to the local stack and run the harness: every case is `ok`.
- [ ] Commit.

### Task 2: The edge function

**Files:** create `supabase/functions/email-verify/index.ts` and `scripts/email-verify/edge-check.mjs`; modify
`supabase/config.toml`.

**Interfaces**
- Consumes `admin.issue_email_code` and `admin.discard_email_code` through PostgREST with the service key
  (`Content-Profile`/`Accept-Profile: admin`, the way other functions reach `admin.*`; check it during the build).
- Produces `POST {action:"send", email}` → 200 with `{status}`:
  - `sent` (with `expires_at`, `resend_after: 60`);
  - `not_configured`, `send_failed`;
  - any refusal from Task 1;
  - 401 when there is no verified user.

Steps:
- [ ] Write `edge-check.mjs`. It starts a Resend stub on :8787, copies the function and `_shared` into the local
  stack's functions folder, signs in a test account and calls the f3 runtime at `http://127.0.0.1:8099/email-verify`.
  Assertions:
  - `sent`, and the stub received exactly one email to the typed address, containing a 6-digit code;
  - the response body has no 6-digit run;
  - an immediate second send is `rate_limited`;
  - a stub 422 gives `send_failed`, and no live code remains;
  - with the switch off, `switch_off`.
- [ ] Run it: it fails (no function).
- [ ] Write the function, with the email in en / hi / gu from `user_metadata.ui_language`.
- [ ] Run it: it passes. Commit.

### Task 3: The field

**Files:** create `src/lib/queries/emailVerification.ts` and `src/components/EmailVerify.tsx`; modify
`src/lib/queries/featureFlags.ts` (add `"email_verification"` to `FeatureKey`).

**Interfaces**
- `normaliseEmail(s: string): string`
- `useEmailVerification(): { ready: boolean; on: boolean; isVerified(email: string): boolean; refresh(): void }`
- `sendEmailCode(email): Promise<{status, expires_at?, retry_after?}>`
- `confirmEmailCode(email, code): Promise<{status, attempts_left?}>`
- `<EmailVerify email={string} valid={boolean} side?="buyer"|"seller">{input}</EmailVerify>`. It renders the input with
  the button (or ✓) on its right and the code box underneath. With `on` false it renders `children` alone.

Steps:
- [ ] Write the module and the component, with the states and wording from design §6.6. Typing a new address
  resets the box. The countdown comes from `resend_after`.
- [ ] Typecheck with `npx tsc --noEmit --skipLibCheck -p tsconfig.app.json`. Commit.

### Task 4: Wiring

**Files:** modify `src/pages/AccountInfo.tsx`, `src/pages/ProfileEdit.tsx`, `src/pages/Onboarding.tsx`,
`src/pages/BusinessProfile.tsx` (the field, plus `?focus=contact` opening the Contact Details sheet),
`src/lib/queries/profile.ts` (drop the fake `emailVerified`), and `src/pages/SellerHome.tsx`; create
`src/components/dashboard/EmailUnverifiedAlert.tsx`. The alert shows when the switch is on, the owner email is set and
not verified; it links to `/business-profile?focus=contact`.

Steps:
- [ ] Wrap each input; add the alert; typecheck; commit.

### Task 5: Strings, checks and the browser test

**Files:** `src/i18n/hi.json`, `src/i18n/gu.json` (and `external-strings.json` → `computed` for strings built in
variables); create `tests/local/email-verify.spec.ts`.

Steps:
- [ ] Write the spec. It turns the switch on locally for its run and restores it after, and uses the Resend stub.
  - Buyer Edit Profile: Verify, a wrong code ("tries left"), the right code read from the stub, ✓ Verified, then editing
    un-verifies it; Save is never disabled by the field.
  - Business Profile: the sheet opens from `?focus=contact`, and the same flow works there.
  - Seller Home shows the alert until the email is verified.
  - With the switch off, there is no Verify button.
  - Phone (390 px) and desktop widths.
- [ ] Run it against a dev server started from this worktree on its own port.
- [ ] `npm run i18n:check`, `npm run build`, `npm run rls:check`: all pass. Commit.

### Task 6: Docs, then release on Mitra's word

- [ ] `claude.md` rule, `technicalimplementation.md` section, `todo.md`. Check the Privacy Policy line (design §6.11).
- [ ] Ask Mitra before releasing. Release steps:
  - the migration through the CLI, plus the ledger;
  - `supabase functions deploy email-verify --use-api`;
  - push `main`;
  - list Mitra's account on the switch;
  - Mitra checks on a phone;
  - then on for everyone.
