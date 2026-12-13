# Seller registration: continue where you left off (plan, 2026-12-13)

Mitra: "if I am a seller and I leave the registration mid way and then come back to cosora.in, if I click on Join as a
seller I should be taken to the seller home page, and if I try to register again I should be able to continue where I
left it; the vendor can only become the vendor and go to the dashboard once the registration is complete."

Decisions (Mitra, 2026-12-13, asked as three questions):
- **The draft is kept on the account**, so it continues on any device after signing in. Typed answers are saved;
  documents and photos are still picked again at Submit (rule: an identity document is uploaded when it is submitted).
- **Until the registration is submitted only Seller Home opens** on the seller side; it shows the registration card.
  Every other seller page sends the seller there. Help & Support, Settings and Notifications stay open.
- **Signed out, "Join as a seller" still opens /seller**; signed in it opens Seller Home.

## Database (migration `20261213100000_seller_registration_drafts.sql`)
- `public.seller_registration_drafts`: `vendor_id` (the account, primary key, cascades with `profiles`), `step` (1–9),
  `answers` (jsonb object, at most 32 KB), `updated_at`. RLS: the owner reads, inserts, updates and deletes their own
  row, `(select auth.uid())` once per query, `account_not_deleted`. No staff read: nobody needs it.
- Removed by the database: when the seller becomes registered (`vendor_profiles.onboarding_complete` true), when the
  account is deleted (`profiles.account_status` 'deleted'), and after 180 days untouched (daily job
  `seller-registration-drafts-prune`).

## App
- `src/lib/queries/registrationDraft.ts`: read, save (upsert), delete.
- `Onboarding.tsx`: for a registration never submitted (status `none`), the saved answers are put back once and the form
  opens at the step reached, but never past the premises photos (step 6), whose files aren't kept, so the photos,
  documents and product pictures are attached again with every typed answer already there. A note says so. Answers are
  saved a second after each change, and at once on leaving; the draft is deleted after a successful Submit.
- `SellerHome.tsx`: status `none` (signed in) shows the registration card: "Continue your registration" with the step
  reached and the date saved, or "Start selling on Cosora" without a draft. Never the dashboard.
- `DashboardLayout`: for status `none`, a seller page other than Seller Home, Help, Settings and Notifications redirects
  to Seller Home.
- `Landing.tsx`: "Join as a seller" signed in goes to `/seller-home`.
- Sign-in is not changed (rule: sign-in stays as it is).

## Tests
`tests/local/registration-resume.spec.ts`: answers saved and restored on another browser (same account), the resume step
capped at 6, the draft gone after Submit, the gate on seller pages, Seller Home's card, Join as a seller; RLS: another
account can't read or write the draft.
