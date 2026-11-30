# Region move: Sydney → Mumbai (speed plan D-2), 2026-11-28

> **Dropped for now (Mitra, 2026-11-28: "drop the mumbai plan for now, drop the local dump").** The rehearsal project
> `cosora-mumbai` and every local dump and key file were deleted the same day; production was not changed. To pick the
> move up again, create a new Mumbai project and redo §2 with `scripts/region-move/`: the steps and gotchas below still
> hold, but the inventory counts and the measured gain (§1, §3) will be out of date.

Mitra's choice (2026-11-28): **prepare the move on the Free plan**, rehearse it on a new Mumbai project, and change
nothing on the live site until a maintenance window is agreed. Plan: `speed-build-plan-2026-11-27.md` §6 (D-2) and §7.

| | Today | After the move |
|---|---|---|
| Project | `vxdhhgdfubqedfpwfyrb` "Cosora", `ap-southeast-2` (Sydney) | `muactehisspwdejvwflr` "cosora-mumbai", `ap-south-1` (Mumbai), created 2026-11-28 for the rehearsal |
| Plan | Free (org `rraqjnqharhtasrvoxtw`) | Free; the org then has 2 active projects (its limit) plus the paused "hybrid-flow" |
| Postgres | 17.6 | 17 (new projects get the current minor) |

The Mumbai project's database password is in `.claude/tmp/region-move/mumbai.env` (git-ignored, this machine only).
The dumps in `.claude/tmp/region-move/` hold real account data: never commit, upload or share them; delete them after
the move.

## 1. Inventory (read from production, 2026-11-28)

- **Database:** 85 MB; 114 sign-in accounts; extensions `pg_cron`, `pg_net`, `pg_stat_statements`, `pg_trgm`,
  `pgcrypto`, `pgmq`, `supabase_vault`, `uuid-ossp`, `vector`.
- **Storage:** 14 buckets, 700 files, 104 MB. Public: avatars, catalogues, faq-snapshots, product-files,
  product-images, product-thumbs, product-videos, site-config, site-content. Private: business-docs,
  chat-attachments, invoices, rfq-attachments, support-attachments.
- **Stored addresses with the old project ref** (rewritten to the new ref, host part only):
  `product_images.url` 293, `vendor_premises_photos.url` 10, `blog_posts.body` 2, `rfq_submissions.image` 2 and
  `.images` 2, `product_videos.video_url` 1 and `.thumbnail_url` 1, `admin.storage_origin.origin` 1.
  (`auth.sessions.user_agent` also matches; sessions don't carry over.)
- **Functions with the ref written in:** `public.faqs_queue_snapshot`, `public.site_config_queue_snapshot`,
  `admin.product_photo_paths`, `admin.queue_product_photo_removal`, `admin.queue_product_thumb_url`,
  `admin.queue_product_thumbs`.
- **Scheduled jobs:** 27 in `cron.job`; 7 call an edge function at the old address: account-deletion-sweep,
  billing-reconcile, embedding-worker, faq-snapshots-refresh, fx-rates-refresh, notification-dispatch (and the
  function bodies above).
- **Vault:** `service_role_key` (becomes the new project's key) and `blog_revalidate_secret` (shared with the blog's
  Vercel project: set a new value in both). Since 2026-11-29 also `bunny_account_api_key` (the CDN purge trigger,
  migrations 20261129150000/160000): the same value as `BUNNY_ACCOUNT_API_KEY` in the buyer `.env`
  (`.claude/tmp/store-bunny-key.sh` against the new project).
- **Edge functions:** 29. Secrets Mitra sets (values can't be read back, so they are entered again in the new
  project): `BUNNY_API_KEY`, `BUNNY_CDN_HOSTNAME`, `BUNNY_LIBRARY_ID`, `OPENAI_API_KEY`, `RAZORPAY_KEY_ID`,
  `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`. The `SUPABASE_*` ones are the platform's own.
- **Outside Supabase:** `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` in the three Vercel projects (buyer, admin,
  blogs) and the repos' GitHub variables (CI); `vercel.json` CSP (`img-src`, `media-src`, `connect-src`) in the buyer
  app and the admin app; the Razorpay webhook URLs (`razorpay-webhook`, `subscription-webhook`); Google sign-in's
  redirect URL; Bunny's settings if they name the project.
- **The image CDN (since 2026-11-29) is tied to this project's Storage address.** The Bunny pull zone `cosora-img`
  (id 7102892) has `https://vxdhhgdfubqedfpwfyrb.supabase.co/storage/v1/object/public` as its origin, and
  `ORIGIN` in `src/lib/imageCdn.ts` is the same address. Change both in the same release (Bunny's API: the zone's
  `OriginUrl`), then purge the zone. Until then the app sends Mumbai's pictures to Supabase directly (the rewrite only
  matches the old address), so nothing breaks, it is only slower. The Stream library (825163) and its secrets don't
  name the project and stay as they are.
- **Code that names the project:** the buyer app's `vercel.json` CSP (one host; the admin app's CSP uses
  `*.supabase.co`), `cosora-blogs/next.config.mjs` (`images.remotePatterns` hostname), and maintenance scripts under
  `scripts/` (not on any page). Everything else reads `VITE_SUPABASE_URL`.

## 2. Rehearsal (2026-11-28, production read only, the Mumbai copy written)

All steps ran from this machine with the Supabase CLI (temporary login role for production, no password) and
`psql` in Docker (`postgres:17`) against the Mumbai session pooler `aws-1-ap-south-1.pooler.supabase.com:5432`.
Scripts are in `.claude/tmp/region-move/` (git-ignored); the ones to keep are copied into `scripts/region-move/`.

| Step | What | Result |
|---|---|---|
| Dump | `supabase db dump --linked`: `--role-only`, schema, `--data-only --use-copy`, `supabase_migrations` (schema + data) | 16 MB; ~15 min |
| Restore | one transaction: roles (minus the `supabase_admin` line, platform-owned), schema, `select pgmq.create('embedding_jobs')`, `session_replication_role = replica`, data (minus the platform's internal storage tables: lifecycle, analytics, vectors, multipart) | ~6 min. Two dropped connections on the first tries: retry |
| Post-restore | `post-restore.sql` (below) | see the next table |
| History | `supabase_migrations` schema + data | 267 migrations |
| Storage | `copy-storage.mjs`: each object downloaded from production with the service key, uploaded to the same bucket and path, same type and cache | 700 / 700 files, 104.1 MB, 0 failures; byte totals equal |
| Addresses | `rewrite-ref.sql` (old → new ref, triggers off, self-checking): 8 columns and 6 functions | 0 left naming the old project |
| Jobs | `cron-apply.sql`: vault `service_role_key` (new project's), `blog_revalidate_secret`, the 27 jobs from production with the ref replaced | 27 jobs, **left switched off** in the rehearsal so the copy sends nothing |
| Edge functions | `supabase functions deploy --project-ref <new>` from this repo (27) and from Cosora-Admin (3) | 30 / 30 active; `razorpay-webhook` and `subscription-webhook` without JWT check, as in production |

**What a plain dump gets wrong, and `post-restore.sql` fixes** (each found by comparing the copy with production):

1. **Too many rights.** A new project's default privileges give `anon` and `authenticated` everything on new tables
   (TRUNCATE included, which ignores row security), and `pg_dump` only adds grants. The copy had 1,232 extra table
   rights and 6,033 extra column rights. Fix: revoke everything from `anon`, `authenticated` and `service_role` on
   the `public` and `admin` tables, sequences and functions, reset the default privileges, then replay production's
   2,281 grant / revoke / default-privilege lines from the dump.
2. **Two functions' grants missing from the dump** (`halfvec_scale`, `match_products` with a `halfvec` argument):
   set explicitly to production's (service role only).
3. **The 45 `storage.objects` policies**, from a `--schema storage` dump.
4. **The sign-up trigger** `on_auth_user_created` on `auth.users`, from a `--schema auth` dump.
5. **The live-updates channel rule** `hub_user_topic` on `realtime.messages`, from a `--schema realtime` dump.

**Checked equal to production after the fixes** (fingerprints of the sorted lists): 204 tables, 779 function bodies,
every right on every table, sequence and function (owner excluded; 1,186 and 1,101), column rights (171), row
security (177 tables), 235 policies, 264 triggers, indexes, views, default privileges, the 6 Realtime tables, the 10
extensions, 114 accounts, 700 files, 267 migrations. Row counts differ only where production kept working after the
dump (today's view ledgers, recomputed trends); the real move dumps during a write freeze.

**Speed from this machine (India):** one data read 0.80 s from Sydney, 0.19 s from Mumbai (new connection each).

## 3. What the move gains now (measured 2026-11-28)

The same build of the app, pointed once at Sydney and once at the Mumbai copy, both served from this machine (India),
phone CPU (4×), the app's files already in the browser cache, the real network, median of 5 (a local test script, `.superpowers/
region-compare2.mjs`):

| Page (signed out) | Sydney | Mumbai |
|---|---:|---:|
| Home feed, first products shown | 2.5 s | 2.4 s |
| Product page, title shown | 1.3 s | 1.8 s (noise) |
| Store page | 2.0 s | 1.8 s |
| Search results | 4.3 s | **2.8 s** |

One search call (`search_products`, same 60 results): ~0.40 s from Sydney, ~0.10 s from Mumbai.

**Since the plan's estimate (2026-11-27) the gain has shrunk.** Phases 1–4.5 made a page's data start at once and in
parallel, and signed-out reads come from Vercel's edge cache in Mumbai, so the distance to Sydney is paid about once
per page instead of three or four times. What still pays it on every call: search, everything signed in (no edge
cache: every seller page, chats, quotes, the profile), and every write (posting a requirement, a message, an
upload). Each such call is ~0.3 s faster from Mumbai; a signed-in page that makes them in two or three rounds gains
~0.5–1 s (estimate: signed-in pages weren't measured, because signing in to production from a test would create an
account there).

On a cold first visit over a slow phone network the difference disappears into the time it takes to download the
app (~8–9 s either way in the throttled test); only search was ~1 s faster.

## 4. Cut-over (not done; needs Mitra's go-ahead and a window)

Before the window:

1. Mitra: pick a 1–2 hour window; announce it (the banner below).
2. Delete the rehearsal project (`cosora-mumbai`) and create the real one in `ap-south-1`, or reuse it after a full
   reset. A fresh project is simpler: the free plan allows two active projects, and production is one of them.
3. Mitra: in the new project's dashboard, enter the 7 function secrets (§1), copy the Auth settings (site URL and
   redirect URLs, Google provider client id and secret, email templates, rate limits, OTP and session settings), and
   set `OTP_DEV_BYPASS` exactly as production has it (unset today: the dummy sign-in code is on).

In the window (about 45 minutes of work, mostly waiting):

4. Banner on (maintenance), then stop writes on production: revoke insert/update/delete from `anon` and
   `authenticated` on `public` (reads keep working), and switch production's 27 jobs off.
5. Dump (§2), restore, `python scripts/region-move/build-post-restore.py <dir>` → run `post-restore.sql`, migration
   history, `copy-storage.mjs`, `rewrite-ref.sql` (`-v old=vxdhhgdfubqedfpwfyrb -v new=<new ref>`).
6. Compare with production (the fingerprint queries in §2 must all match; row counts must match exactly now).
7. Generate the job script from production with the new ref, run `cron-apply.sql` with `-v active=true`; deploy the
   30 edge functions.
8. Switch the apps: `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` in Vercel (buyer, admin, blogs) and the GitHub
   variables (CI); the buyer `vercel.json` CSP host; `cosora-blogs/next.config.mjs` image host; a new
   `blog_revalidate_secret` in both the vault and the blog's Vercel project. Redeploy all three.
9. Mitra: point the two Razorpay webhooks at the new project's functions and Google sign-in's redirect at the new
   project.
10. Smoke test: sign in (mobile + OTP, unchanged), browse, a product, a store, search, an enquiry, a chat message, a
    seller upload, the admin panel, a demo payment. Then banner off.

Afterwards: **everyone is signed out once** (new keys); production stays read-only for 14 days as the fallback, then
is paused; delete the dumps in `.claude/tmp/region-move/`.

Rolling back inside the window: switch the Vercel variables back and give production its writes back; nothing on
production was changed except the revoked writes and the switched-off jobs.

## 4b. Second rehearsal (2026-11-29/30, Mitra: "shift the region"; "Prepare now, freeze later")

Production read only, the copy written: project `cosora-mumbai-rehearsal`, ref `gumtsgzeexlhtakeokaz`, `ap-south-1`
(Postgres 17.12), pooler `aws-1-ap-south-1.pooler.supabase.com:5432`, user `postgres.<ref>`. The password and both
service keys are in `.claude/tmp/region-move/` (`mumbai.env`, `keys.env`, git-ignored); the dumps in
`.claude/tmp/region-move/dump/`.

| Step | Result |
|---|---|
| Dumps (`supabase db dump --linked`: roles, schema, data `--use-copy`, migrations, storage/auth/realtime schemas) | 16 min. The CLI's temporary login failed once between two dumps: a 20 s pause and a retry each |
| Filter | `roles.sql` minus the `supabase_admin` line; `data.sql` minus 7 platform storage tables (lifecycle, analytics, vectors, multipart) |
| Restore (`restore.sql`: roles, schema, `pgmq.create('embedding_jobs')`, replica mode, data, one transaction) | 5 min, no error |
| `post-restore.sql` (2,319 grant lines, 45 storage policies, the sign-up trigger, 1 realtime policy) and history (267) | no error |
| `copy-storage.mjs` | 537 / 537 files, 77.4 MB, 0 failures, 1.5 min |
| `post-storage.sql` (new): Cosora's own storage trigger `trg_image_cdn_purge`, created **after** the copy | ok |
| `rewrite-ref.sql` (now also `rfqs.image` / `images`) | 293 + 10 + 2 + 3 + 3 + 1 + 1 + 1 + 1 + 1 rows, functions rewritten, self-check passed |
| `cron-apply.sql` (29 jobs, `active=false`; Vault `service_role_key`, a throwaway `blog_revalidate_secret`, **no** Bunny key) | 29 jobs, 0 active |
| `fingerprint.sql` + `compare-fingerprints.mjs` (new) | **PASS**: tables 169, function bodies 789, table rights 1,184, function rights 1,109, column rights 311, row security 160, policies 236, triggers 262, indexes 477, views 4, default privileges 6, realtime tables 6, extensions, buckets, 29 jobs, 120 accounts, 537 files, 267 migrations. Row counts 166/169 (the 3 are logs production kept writing) |

New since 2026-11-28, now handled:
- **The CDN purge trigger** on `storage.objects` isn't in the public dump: `build-post-restore.py` writes it to
  `post-storage.sql`, run after the copy. The Bunny Vault key goes in **last** (`cron-apply.sql -v bunny=…`, after the
  copy): with it set, every copied file would purge the live site's CDN copy.
- **`rfqs.image` / `images`** name the project (one row each): added to `rewrite-ref.sql`. The Admin Log keeps one old
  address in one entry: history, left as written.
- **29 jobs** (was 27), generated from production with `--output-format json`.
- `src/lib/imageCdn.ts` reads its origin from `VITE_SUPABASE_URL` (branch `region/mumbai-prep`), so switching the apps'
  address switches the CDN rewrite too; Bunny's `OriginUrl` changes in the same step.

### The window, in order (each step checked before the next)

Before (no effect on the live site):
1. Delete the rehearsal project; create `cosora` in `ap-south-1`; new password and keys into `mumbai.env` / `keys.env`.
2. Mitra, in the new project's dashboard:
   - the 4 secrets only Mitra has: `OPENAI_API_KEY`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`;
   - the Auth settings: site URL and redirect URLs, the Google provider's client id and secret, email templates, rate
     limits, OTP and session settings.
   Claude sets the three `BUNNY_*` secrets (from Bunny's API) and deploys the 31 functions.

Freeze (~45 min):
3. Banner on; revoke `insert, update, delete` from `anon, authenticated` on `public` in production; production's 29
   jobs off.
4. Dumps → filter → `restore.sql` → `post-restore.sql` → `history.sql` → objects list → `copy-storage.mjs` →
   `post-storage.sql` → `rewrite-ref.sql` → jobs from production → `cron-apply.sql -v active=true -v bunny=<key>`.
5. `fingerprint.sql` on both, `compare-fingerprints.mjs --exact-rows`: must PASS.
6. Switch: Bunny `cosora-img` `OriginUrl` → the new project's public Storage, purge the zone; `VITE_SUPABASE_URL` /
   `VITE_SUPABASE_ANON_KEY` in the buyer, admin and blog Vercel projects and the GitHub variables; the buyer
   `vercel.json` CSP host; `cosora-blogs/next.config.mjs` image host; a new `blog_revalidate_secret` in the Vault and
   the blog's Vercel project; redeploy all three.
7. Mitra: the two Razorpay webhooks → the new project's `razorpay-webhook` / `subscription-webhook`; Google sign-in's
   redirect → the new project.
8. Smoke test (sign in with mobile + code, browse, product, store, search, an enquiry, a chat message, a seller upload,
   a deleted photo leaves Bunny, the admin panel, a test payment); banner off.

Rollback inside the window: Vercel variables back, give production its writes and jobs back, Bunny origin back.

## 5. The rehearsal project now

Deleted 2026-11-28 (`supabase projects delete muactehisspwdejvwflr`), together with `.claude/tmp/region-move/` (the
dumps, `mumbai.env`, `keys.env`, the CLI workdir). The org has Cosora and the paused "hybrid-flow" again. A future
rehearsal is a new project with a new ref: every `muactehisspwdejvwflr` above is the old one.

## 6. Done: 2026-11-30

Production is `fjvwzcvaycjbzazcfpkj` (pooler `aws-0-ap-south-1`). What differed from §4b, for another move:
- **Freeze with `scripts/region-move/freeze.sql` BEFORE the dump.** Step 3's revoke doesn't stop definer functions, and
  this time the dump came first, so three tables drifted and had to be synced.
- **Compare contents as well as counts** (`content-fingerprint.sql`, `compare-content.mjs`): counts can't see edits.
  Switch the new project's jobs on only after that comparison passes.
- **Vercel:** `vercel env update NAME production --value …` (a target is required; a shared entry updates everywhere).
  Build from a `git archive` export, never from the working folder (it holds the dumps):
  `vercel deploy --prod --skip-domain`, then `vercel promote`. Then push main.
- **Bunny:** after changing `OriginUrl`, re-read every setting and restore what changed.
- **Straight after the switch:** Razorpay webhooks; relink the CLI in both repos; the local `.env` files; `.mcp.json` and
  `supabase/config.toml`.
- **Rollback is now a data decision.** New data is in Mumbai only, so going back to Sydney would lose it.

## 7. Compared again (2026-11-30, after the switch)

| What | Result |
|---|---|
| Sydney since the freeze | 172/172 checks unchanged: nothing was saved there |
| Sydney's records on Mumbai | 162/172 checks identical. In the 9 changed tables, compared by primary key, 0 of Sydney's records are missing; the 10th is the file list (below). 5 accounts differ, only in `last_sign_in_at`, `updated_at` and `recovery_sent_at` |
| Structure, every statement | `public` / `admin`: only today's purge objects differ, plus 2 checks Postgres prints differently. Storage and auth: 0 differences. Roles and Realtime: only Supabase's own settings, daily partitions and bookkeeping |
| **Event triggers** | **`ensure_rls` lost, restored** (`20261130120000`) |
| **Materialized views** | **`customer_summary` unfilled, repaired**: 117 = 117 |
| Files (checksum, size, type, owner) | 537/537 there. 531 checksums equal; the multi-part video's bytes are identical (SHA-256); the 5 snapshots Mumbai rewrites have the same content apart from their generated time |
| **Files' cache setting** | **Wrong on 532, repaired**: 537/537 equal |
| Schedules | All 29 identical (schedule, command, user), plus `image-cdn-purge`. 0 failed runs; 16 of the 30 had run by then |
| Functions | 31/31, the same sign-in checks. Of 102 files in the functions' own copies, 92 were identical; the other 10 are older committed versions on Sydney. Sydney ran nothing git has never held |
| Secrets | 6 of 7 fingerprints equal; `OPENAI_API_KEY` differs on purpose (Mitra hadn't kept the old one; the new one works). Vault: the same three names |
| Auth | 33/33 public settings, and the Google client id. Redirects tested by cancelling a sign-in: the addresses in use are allowed and an unknown one is refused. The Site URL is now `www.cosora.in` (Sydney: `textile-spark-net.vercel.app`, which answers 404, so its missing callback does nothing) |
| API schemas, Realtime channel access, buckets, queues, publications, network rules, SSL, Postgres config | Equal |
| Role settings, extensions, sequences | Explained: the freeze's read-only setting on Sydney, Supabase's own roles and `supabase_vault` 0.3.1 → 0.3.2, and sequences live Mumbai has moved on |
| Payment messages during the switch | None lost: from 06:30 UTC on 2026-11-30 until about 09:30, when the logs were read, both projects' function logs show only our own three unsigned test calls to the webhooks, and neither database has ever had an order, a paid invoice or a payment event. Mitra repointed both webhooks; no delivery from Razorpay has been seen yet |
| Not compared | Email templates, rate limits, OTP and session settings (only the dashboard shows them; Mitra says they weren't set up on the old project). Payments, chat, enquiries and video uploads weren't exercised |

**Next time**, also run `system-fingerprint.sql` (event triggers, unfilled views, jobs, bucket limits, role settings)
and `file-fingerprint.sql` (checksum, cache setting, owner), and compare secrets' fingerprints, the functions'
deployed source against git, and the allowed redirects. The earlier checks couldn't see any of the three losses.
