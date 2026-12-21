# Email verification by code: design (2026-12-21)

Status: **LIVE and on for everyone since 2026-12-21** (main cfba5bc; migrations `20261221100000` and
`20261221110000`). Approved by Mitra on 2026-12-21; built on `feat/email-verification-2026-12-21`, merged and deleted.

## 1. Why

Email sending went live on 2026-12-21. It goes through Resend, from `Cosora <no-reply@team.cosora.in>` (secrets
`RESEND_API_KEY` and `RESEND_FROM` on the Mumbai project). Three things follow from how emails are stored today:

- **Sellers are emailed at the business email exactly as they typed it** (`admin.contact_address`). A typo, or someone
  else's address, now gets Cosora's emails.
- **A buyer's profile email (`profiles.email`) is used for nothing.** Receipts and account-deletion codes go only to
  the confirmed sign-in email, so a buyer who signed in by phone gets no email at all.
- **"Verified" has never meant anything.** Edit Profile's old Verify button sent nothing and accepted any 4 digits, so
  it was removed. `fetchProfileFull()` still sets `emailVerified = Boolean(email)`, and no screen shows it.

Mitra wants people to prove that the email they enter is theirs, with a code sent to that address (2026-12-21).

## 2. What Mitra decided (2026-12-21)

- **The look**, in Mitra's words: "a button on the right of that field as Verify, and when they click that, a field to
  fill the OTP should appear right below it, and the OTP should go to the email they entered."
- **Option B:** verifying is **optional**. It never stops anyone from moving on or saving. **Cosora sends email only to
  verified addresses.** Seller Home reminds sellers whose email isn't verified.
- **Where:** the same box in all four places a buyer or seller enters an email (§4).
- **Defaults Mitra was shown, with no objection:**
  - 6 digits, valid for 10 minutes, at most 5 wrong tries.
  - A new code can be sent after 60 seconds, with a daily limit per account.
  - Changing a verified email makes it unverified again.
  - The server checks the code.
  - The email reads "Your Cosora verification code is 123456. It works for 10 minutes. If you didn't ask for this,
    ignore this email."

## 3. Goals, non-goals, anti-goals

**Goals**
- A buyer or seller can prove, in one short step, that an email they entered reaches them.
- Every email Cosora sends goes to an address that was proven: by a code, or by a Google or email sign-in.
- Buyers who signed in by phone and verify an email get the emails they were missing (feedback and fraud receipts).

**Non-goals**
- **Sign-in.** It stays mobile number + OTP (Mitra, standing rule). This change never touches `auth.users.email`,
  never uses Supabase Auth's email flows and adds no way to sign in by email.
- The account-deletion code keeps going where it goes today, to the confirmed sign-in email or WhatsApp. Sending the
  code that deletes an account to a newly added address is a separate security decision; it can come later.
- Checking phone numbers, WhatsApp or SMS.
- Making verification required.
- Rewriting the seller's Settings › Notifications page (its own to-do item, which waits on Mitra's answers).
- A sender logo in Gmail. That is the Google account photo, done 2026-12-21.

**Anti-goals** (failures even if everything technically works)
- A "Verified" mark the server didn't check, like the old button or `Boolean(email)`.
- The code ever reaching the browser, a log or a draft.
- Cosora used to flood someone's inbox: someone types another person's address and taps Verify again and again, from
  one account or many.
- Anything the user typed appearing in the email, besides the code going to the address they gave.
- A buyer or seller stuck on a step because a code is slow or went to Spam.

## 4. How things work today

| Where | File | Saved to | Notes |
|---|---|---|---|
| Buyer sign-up, Account Information | `src/pages/AccountInfo.tsx` | `profiles.email` (`saveAccountInfo`) | Required. Prefilled with the sign-in email for Google and email sign-ins. |
| Buyer Edit Profile | `src/pages/ProfileEdit.tsx` | `profiles.email` (`saveProfile`) | A plain field since the fake Verify button was removed. |
| Seller registration, owner email | `src/pages/Onboarding.tsx` (~2392) | `vendor_profiles.owner_email`, through `submit_vendor_registration()` | Required. Prefilled from the buyer sign-up. Kept in the registration draft. |
| Seller Business Profile › Contact Details | `src/pages/BusinessProfile.tsx` (~327), `src/lib/contactDetails.ts` | `vendor_profiles.owner_email`, through `writeOwnVendorRow()` | A private column. |

Which address gets each email today:
- **The notification outbox** (`admin.contact_address(p, 'email')`): `owner_email` as typed, else the confirmed sign-in
  email unless it is the phone placeholder `…@phone.cosora.invalid`.
- **Receipts** (`support_receipt_target`): the confirmed sign-in email only, else `no_email`.
- **The account-deletion code** (`account_deletion_channels`): the confirmed sign-in email, else WhatsApp.

Production, read on 2026-12-21:
- 155 accounts.
- 17 sellers with a business email; 7 of those equal their confirmed sign-in email.
- 77 profiles with an email; 50 of those equal their confirmed sign-in email.
- 51 accounts have a confirmed sign-in email that isn't the phone placeholder.
- Resend's free plan allows **100 emails a day** for everything Cosora sends.

## 5. Approaches

1. **Cosora's own codes. Chosen.** The database makes and checks the code. A new edge function sends it through
   Resend's existing helper. This is the pattern the account-deletion code already uses (`issue_account_deletion_code`,
   `confirm_account_deletion`, edge function `account-deletion`), so it is known to work here.
2. **Supabase Auth's "change email" confirmation. Rejected.** It rewrites the account's sign-in email, which touches
   sign-in. It allows one address per account, while a seller's business email can differ from their personal one. It
   would also need Supabase's own mail set up separately.
3. **An address-checking service. Rejected.** It tells you an address exists, not that it belongs to the person typing it.

## 6. Design

### 6.1 What "verified" means (one rule)

An address E is **verified for account A** when either:
- A confirmed E with a code: a row in `public.verified_emails (A, E)`; or
- E is A's confirmed sign-in email: `auth.users.email_confirmed_at` is set and the address isn't the phone
  placeholder. Google or the email link already proved it.

Addresses are compared after `lower(btrim())` and nothing else. Gmail dots and `+tags` count as different addresses.

Because verification belongs to the account **and** the address:
- Typing a different address shows "not verified", so changing a verified email un-verifies it.
- Changing back to an address already verified shows it verified again.
- Nothing needs backfilling. The 7 sellers and 50 profiles whose saved email equals their sign-in email are verified
  on day one; everyone else starts not verified.

One function holds the rule: `admin.email_verified_for(p_profile uuid, p_email text) returns boolean` (definer,
closed to browser roles). Everything below calls it.

### 6.2 Data

- **`public.verified_emails`**:
  - Columns: `profile_id uuid` (references `profiles`), `email text` (lower-case, at most 254 characters),
    `verified_at timestamptz`; primary key `(profile_id, email)`.
  - RLS is on, with no client policies. The browser asks through `my_email_status()`.
  - Personal data, so **`anonymize_account()` deletes the account's rows** (profiles rows survive deletion, so a
    foreign-key cascade isn't enough). Add it to that function's self-check, as `20261119100000` did for saved vendors.
- **`admin.email_codes`**, for codes and sending limits:
  - Columns: `id`, `profile_id`, `email`, `code_hash`, `created_at`, `expires_at`, `attempts`, `used_at`,
    `superseded_at`.
  - At most one live code per account. A new request marks the old one superseded. Rows are kept so the daily limits
    can count them.
  - Never readable by any browser role.
  - Deleted after 7 days through `admin.engagement_retention_run()` (the rule: a growing table gets a line there,
    not a job of its own).
- The code is never stored; only `sha256(id || ':' || code)` is, as with deletion codes.

### 6.3 Database functions

**`admin.issue_email_code(p_profile uuid, p_email text) returns jsonb`** (service role only)
- Takes `pg_advisory_xact_lock` per account and per address. The rule: a limit that counts rows is checked under a lock.
- Refuses, in this order:
  - `invalid_email`: bad format, longer than 254, or ending in `.invalid`.
  - `deleted`: the account is deleted.
  - `already_verified`.
  - `rate_limited`, with `retry_after` seconds: less than 60 s since this account's last code.
  - `too_many_codes`: 5 codes in 24 h for this account.
  - `address_limit`: 3 codes in 24 h for this address across all accounts. This stops many accounts flooding one inbox.
- Otherwise it supersedes the account's live code, makes a 6-digit code with the deletion code's generator, stores the
  hash with a 10-minute expiry, and returns `{status: 'ok', id, code, expires_at}` to the service role only.

- **Only a plain address is accepted** (security review, 2026-12-21): lower-case letters, digits and `._%+'-` before
  the `@`, and dot-separated labels after it. That rules out a display name, a list, quotes or brackets, which a mail
  provider could read as a different recipient. The browser's `looksLikeEmail()` uses the same pattern.
- **Accepted trade-off:** the per-address limit (3 a day across all accounts) means someone who knows a person's
  address could use up that address's codes for a day from other accounts, and the person would have to wait until
  the next day. Letting the owner skip the limit would reopen inbox flooding from many cheap accounts, since sign-in
  accounts are cheap while the dummy code is on. The block lasts at most 24 hours, and support can help.

**`admin.discard_email_code(p_id uuid)`** (service role): deletes a code whose email couldn't be sent, so a failed send
neither leaves a live code nor counts toward the limits. Its UPDATE and DELETE carry a WHERE (PostgREST loads safeupdate).

**`public.confirm_email_code(p_email text, p_code text) returns jsonb`** (authenticated; the caller is `auth.uid()`)
- Locks per account and finds the account's live code for that address. Answers:
  - `no_code`: none was asked for, or it was superseded.
  - `expired`.
  - `locked`: 5 wrong tries.
  - `invalid`, with `attempts_left`. A wrong try adds 1 to `attempts`.
  - `verified`: inserts `verified_emails` (on conflict do nothing) and sets `used_at`.
- A suspended account may verify, since this isn't content creation. A deleted one may not
  (`account_not_deleted(auth.uid())`).

**`public.my_email_status(p_email text) returns jsonb`** (authenticated)
- Returns `{verified, email_live, switch_on}`. `email_live` is `admin.notification_channel_ready('email')`, the same
  source as `my_contact_channels()`.

### 6.4 Edge function `email-verify`

- `verify_jwt = true` in `supabase/config.toml`; the caller comes from `verifiedUserId()` (`_shared/auth.ts`).
- One action, `send {email}`. Every outcome answers **200 with a `status`**, because `supabase.functions.invoke()`
  drops the body of an error response. In order:
  1. The `email_verification` switch is off for the caller: `switch_off`.
  2. `resendConfigured()` is false: `not_configured`. Nothing is made.
  3. `admin.issue_email_code`. A refusal is passed on as it came.
  4. `sendEmail()` from `_shared/resend.ts`. A failure calls `admin.discard_email_code` and answers `send_failed`.
     Resend's daily limit lands here too.
  5. On success: `{status: 'sent', expires_at, resend_after: 60}`.
- The code never appears in the response or in any log line.
- It sends directly, not through the notification outbox, the same as `account-deletion` and `support-receipt`: the
  person is waiting on the screen and needs to know at once whether the code went. The outbox rule is about
  notifications triggered by events, and this follows those two precedents.
- **The email:** subject "Your Cosora verification code". The body says the code works for 10 minutes and that
  "Someone entered this email address on Cosora. If it wasn't you, ignore this email; nothing will happen." It holds
  no name and nothing else the user typed. Written in the account's `ui_language` (en, hi or gu) with a table like
  `support-receipt`'s `COPY`; the code itself is digits.

### 6.5 Who Cosora emails, behind the switch

The switch on for an account means verified addresses only:
- **`admin.contact_address(p, 'email')`** returns the first of:
  1. `owner_email`, when verified;
  2. `profiles.email`, when verified;
  3. the confirmed sign-in email;
  4. otherwise null.
- **`support_receipt_target`** uses the same three steps, so a phone sign-in buyer with a verified email gets receipts.
- **`account_deletion_channels`** stays unchanged (§3).

Everything that already reads `contact_address`, such as `my_contact_channels()`, lead alerts and the outbox, follows
on its own. A page that says "we'll email you at …" then shows only a verified address.

With the switch off, everything behaves exactly as it does today. Both function versions keep that branch, and the
migration self-checks it against the current body.

### 6.6 The field

One component, `src/components/VerifiedEmailField.tsx`, replaces the email input in the four places.

```
Email address
┌───────────────────────────────┐ ┌──────────┐
│ name@business.com             │ │  Verify  │
└───────────────────────────────┘ └──────────┘
We've sent a 6-digit code to name@business.com
┌───────────────────────────────┐ ┌──────────┐
│ _ _ _ _ _ _                   │ │ Confirm  │
└───────────────────────────────┘ └──────────┘
Didn't get it? Resend in 0:45 · Check your Spam folder
```

States:
- **Switch off, or email not live:** the plain field as today. No Verify button, so the page never promises something
  that isn't running.
- **Empty or not a valid email:** Verify is disabled.
- **Valid and not verified:** a Verify button on the right, in the side's colour (`brand-side`).
- **Sending:** the button shows a spinner.
- **Code sent:** the code box appears directly below the field, as above.
  - The box takes 6 digits, with `inputMode="numeric"`, `autoComplete="one-time-code"` and 16 px text.
  - Confirm sits beside it.
  - Under it: the resend countdown, then a "Send a new code" link, and the Spam hint.
- **Verified:** a green "✓ Verified" replaces the button. Editing the text goes back to "not verified".
- **Errors, in Cosora's own words:**
  - wrong code: "That code isn't right. 3 tries left."
  - expired: "This code has expired. Send a new one."
  - locked: "Too many wrong tries. Send a new code."
  - rate limited: "You can ask for a new code in 40 seconds."
  - too many today, from the account or for this address: "You've asked for too many codes today. Try again tomorrow."
  - send failed: "We couldn't send the code right now. Try again in a few minutes."

Rules:
- It **never blocks** Next, Continue or Save.
- The code is never saved in the seller registration draft (`draftAnswers`) or anywhere else.
- In Contact Details the field sits inside a sheet, so the sheet stays above the phone's keyboard
  (`useVisibleViewport()`).
- `fetchProfileFull()` loses its fake `emailVerified` flag, or takes the real one from `my_email_status`.
- New strings go in `hi.json` and `gu.json` (`npm run i18n:check`). The email's text goes in the function's own table.

### 6.7 Seller Home reminder

With the switch on, a seller whose business email is set but not verified sees a card on Seller Home: "Verify your
email to get emails from Cosora". Its button opens Business Profile with Contact Details open on the email.

`seller_home_summary()` gains `email_unverified boolean`.

A seller with no email keeps the existing "Add a business email" profile-score item. The score itself doesn't change.

### 6.8 Staff

`admin_email_verified()` uses `admin.email_verified_for()` on `profiles.email`, so Cosora-Admin's "verified" means the
same thing. Cosora-Admin needs no code change, because it only calls the function.

### 6.9 Switch and rollout

- Migration `20261221…` creates the switch `email_verification`, **off**, as the switch rule requires.
- Release with it off. Then list Mitra's account, have Mitra check all four places on a phone, and only then turn it on
  for everyone. Turning it on also starts option B's "verified only".
- When it goes on, the 10 sellers whose business email isn't verified stop getting Cosora emails until they verify.
  Seller Home tells them why.

### 6.10 Limits and cost

- Each code is one email out of the 100 a day on Resend's free plan.
- The per-account limit (5 a day) and per-address limit (3 a day) bound the worst case. If Resend's daily limit is
  reached, the person sees "couldn't send, try again later".
- If codes start crowding out other email, Resend's Pro plan ($20 a month, 50,000 emails) is the step up.

### 6.11 Privacy

- The Privacy Policy already says Cosora collects an email address. Check that it says the address is used to send a
  verification code, and add a line if it doesn't. The wording still waits for legal review.
- `verified_emails` is erased on account deletion (§6.2).
- Clarity: all four pages already sit inside `<ClarityMask>` routes or masked sheets. Confirm this during the build.

## 7. Tests

- **SQL harness** `scripts/email-verify/email-verify.sql`, on the local stack:
  - issue and confirm;
  - each refusal and limit;
  - expiry;
  - lock after 5 tries;
  - supersede;
  - a two-session race on the limits (the lock rule);
  - `contact_address` and `support_receipt_target` with the switch on and off;
  - `anonymize_account` removes the rows.
- **The edge function, offline:** `RESEND_API_URL` pointing at a local stub that records what was sent. Covers the
  `sent`, `send_failed` (code discarded), `not_configured` and `switch_off` paths, and that the code never appears in a
  response.
- **Playwright, on the local stack:** the four pages with the switch on and off.
  - Verify, then a wrong code, then the right code, then ✓.
  - Editing the email un-verifies it.
  - Next and Save are never blocked.
  - The draft never holds a code.
  - Phone and desktop widths.
- **The usual checks:** `npx tsc --noEmit --skipLibCheck -p tsconfig.app.json`, `npm run i18n:check`, `npm run build`,
  `npm run rls:check`.
- **After release:** Mitra verifies a real address on a phone, with the switch on for Mitra's account only.

## 8. Docs to update with the build

- `claude.md`: the rule "An email is verified by a code or by sign-in, and Cosora emails only verified addresses".
- `technicalimplementation.md`: an "Email verification" section.
- `todo.md`: the email items.
- The Privacy Policy line, if it's needed (§6.11).

## 9. Calls made in this design, for Mitra to check

1. Addresses that equal the account's Google or email sign-in count as verified without a code.
2. Limits: 5 codes a day per account, 3 a day per address across all accounts, 60 s between codes, 5 wrong tries,
   10 minutes.
3. The account-deletion code doesn't change.
4. Receipts reach phone sign-in buyers through a verified email.
5. Behind a switch that ships off, as the project rule requires.
6. The code email is written in the account's language (English, Hindi or Gujarati).
7. The Verify button is hidden whenever email sending isn't working.
8. The verification email is sent directly, not queued, like the deletion code and receipts.
