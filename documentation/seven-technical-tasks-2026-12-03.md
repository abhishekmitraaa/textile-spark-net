# Seven technical tasks from the todo list (2026-12-03)

Branch `fix/todo-seven-2026-12-03` in `textile-spark-net`, `Cosora-Admin` and `cosora-blogs`. Asked: add the E2E
sign-in secrets and make the specs read them; require a delivery address before selling the printed certificate; fix
the plan comparison (apply the P13 cleanup); the lost social link; the 92 failing local tests; the two old onboarding
specs; the Mumbai cleanup.

**State: LIVE 2026-12-03** (Mitra: "Release it, use 20261203160000, add the secrets"). Buyer main 056fd41, Cosora-Admin e143a91, Journal c65e674. The three migrations are applied to Mumbai, the two payment functions
redeployed and the three GitHub secrets created. Vercel and Checks green; E2E 36 passed, 0 failed, 17 skipped.

## Two bugs found that are on the live site

Both came with the 2026-11-29 low-security release and were found by old local tests.

1. **Video likes are refused.** Migration `20261129140000` took UPDATE on `video_likes` away from browsers; the app
   saved a like with a plain upsert, which needs UPDATE even when nothing is updated (`42501 permission denied`).
   Fix: `likeVideo()` inserts and ignores duplicates. The security change stays.
2. **Excel and CSV catalogues are refused.** The same migration limited the private `business-docs` bucket to PDFs and
   pictures. Registration and `/kyc` also upload Excel and CSV catalogues (`415 invalid_mime_type`), so a registration
   carrying one can't be submitted. Fix: migration `20261203170000` adds the three spreadsheet types.

## What changed

| Task | Change |
|---|---|
| Certificate | Not sold without an address: a building line or area, the city and the PIN code (what registration requires). `razorpay-create-order` and the demo path refuse it before money moves; Get verified shows where it will be posted, or links to Business Profile. `certificate_dispatch()` asked for the optional building line: it now asks the same as the sale (migration `20261203150000`). Cosora-Admin's card follows. |
| Social link | `/add-social-links` drew its boxes before the saved links arrived, then replaced them. The boxes take no text until then. The buyer page `/profile/social-links` seeds the same way and was not changed. |
| 20 "Edit details" tests | The tests were old: since 2026-11-19 the buttons read "Start registration" and "Open the contract". Registration works. |
| Other local failures | Mostly tests behind later changes (admin filters became tabs, confirmations added, marketing consent boxes, buyer redesign, signed-in-only trending, paged feeds). Months of leftover test rows filled the local review queues: `scripts/local-stack/tidy-leftovers.sql` now runs before each local run. |
| Admin dialog | After a note was added or a lead removed, closing the dialog still warned about unsaved changes. It no longer does. |
| Old onboarding specs | `vendor-onboarding-write-path.spec.ts`, `mp4-phase2-callback-onboarding.spec.ts` and `restore-demo-buyer-fixture.mjs` deleted; `tests/local/registration-fixes.spec.ts` covers registration. |
| Mumbai cleanup | Scripts, tests and docs name `fjvwzcvaycjbzazcfpkj`. `gst-check.mjs` #31 now checks that the webhook fulfils through `_shared/fulfil.ts` and works out no GST itself. The Sydney hosts in `vercel.json` and the blog's image config stay until Sydney is paused (about 2026-12-14). |
| E2E sign-ins | The workflow and specs already read secrets; none had been created. CI now leaves out specs that write to the database (`playwright.config.ts`), runs one at a time, and the stale read-only specs are up to date. |

## Local suite results

All on the local stack, apps served from this branch. The suite (about 440 tests besides the overflow sweep) was run
in two long pieces: the first 150 tests, then the other 282. Five tests failed: three in those runs (a feed order read
through a rail, a worklist test that clicked on before its search applied, a call count that depended on timing) and,
on a narrower rerun, two lead tests that relied on requirements left over from earlier runs. Each test was fixed and
its file rerun green. No single uninterrupted run of the whole suite was made on the final files.

The overflow sweep hung twice: once on a dev server that had been running through hours of edits, and once on a fresh
one. Every pass was green when rerun.

Later the same day it was traced (`SWEEP_TRACE=1` prints each page's steps with the worker's memory):

- **When it went wrong:** the worker crashed once (Windows fail-fast, 0xC0000409) after 105 pages. Twice it stopped at
  113 pages, inside a page load whose 30 s timeout never fired. One run finished, but 7 pages failed with "browser has
  been closed". Turning Playwright's trace off didn't help. Windows logged "low on virtual memory" three times
  (event 2004, 10:44 to 10:54 PM), naming Docker's WSL VM (2.7 GB), Docker (2 GB) and Chrome. About 2.8 GB was free.
- **When it worked:** with about 4.8 GB free (Docker's VM had shrunk to 1 GB), the first pass ran clean: 114 pages,
  0 failures, 1.7 min. Then the whole file passed: 14 passed, 1 skipped (no local listing with two photos), 14.6 min.
  Free memory stayed between 1.6 and 4.6 GB (sampled every 20 s).
- **Conclusion:** most likely the machine ran short of memory. The sweep runs 4 phone-sized tabs at 3× pixel density
  next to Docker, two dev servers and VS Code. This is likely, not proven, and nothing points at the app.
- **What to do:** before a sweep, close what you can, or run it with `OVERFLOW_CONCURRENCY=1`.

## Noticed, then fixed the same day

Each has a local test that failed first.

- **`/profile/social-links` (buyer)** took typing before the saved links arrived, then replaced it with them. The boxes
  now wait for the first read, and are seeded once per account (`tests/local/profile-social-links-load.spec.ts`).
- **Cosora-Admin › Subscriptions**: a tab clicked within 300 ms of typing a search jumped back. The search is written to
  the address from a timer, and React Router 6 hands `setSearchParams(prev => …)` the address of the render the setter
  came from, so the timer wrote the old tab back. `useUrlState()` / `useUrlFilters()` now build each change from
  `window.location.search` (the buyer app's hook already did). Test: `subscriptions-p12.spec.ts`, "a tab clicked straight
  after typing a search stays chosen".
- **Seller Home read its whole summary twice** with the live-update hub on: the hub's catch-up event when it joins
  re-read `seller_home_summary`. Hub listeners are now told the cause (`"change"` or `"join"`); on a join the unread
  count is read first and the summary only when the count moved (a review decision arrives as a notice). A notice after
  the join still re-reads it at once. Test: `seller-home-fixes.spec.ts`, "the hub joining doesn't re-read the summary".

## Noticed, not fixed

- The demo certificate order `CERT-2609-003` has no address, so it can't be dispatched under the new rule.
- Featured places only show on category pages reached through a tile: a `?category=` that isn't a tile is a text search
  since L-25.

## Plan comparison (P13)

`20261009170000` can't be applied: it says Free allows 2 listings (10 since 2026-11-16) and its own check refuses it.
It also describes email, WhatsApp and named account managers, none of which is set up (production, 2026-12-03: no
Resend or WhatsApp secret, no account manager, no billing details). `20261203160000` is the wording for what works
today, rehearsed twice on the local database from production's values. P13's fuller wording can go in once those exist.

## E2E secrets: which, and why not the others

| Secret | Set? | Reason |
|---|---|---|
| `DEMO_BUYER_PASSWORD`, `DEMO_VENDOR_PASSWORD`, `MP_VENDOR_PASSWORD` | yes | ordinary test accounts; CI dry run 36 passed, 0 failed, 17 skipped (before: 12 passed, 100 skipped) |
| `DEMO_ADMIN_PASSWORD` | no | `demo-admin` is a live super admin, and its specs also need Cosora-Admin running, which CI doesn't start |
| `FIXTURE_PASSWORD` | no | the `rlstest-*` / `chatfx-*` accounts don't exist |
| `TEST_VENDOR_PASSWORD`, `MP5_LINK_PASSWORD` | no | their specs create accounts, which CI leaves out |

Set the secrets together with the push of this branch, not before: the code on main today would run the writing specs.

## Release order

1. Apply to Mumbai: `20261203150000`, `20261203170000`, and `20261203160000` if its wording is chosen.
2. Deploy `razorpay-create-order` and `razorpay-verify-payment` from this repo.
3. Create the three GitHub secrets, then push buyer main; push Cosora-Admin and the blog.
4. Check on cosora.in: a video like survives a reload; Get verified shows the certificate's address.

Done in that order on 2026-12-03. On cosora.in, Get verified tells demo-vendor (no address on file) to add the
area, city and PIN code first; no page errors. The like couldn't be tried live: production has no live video (one
draft). A repeat like through the API was refused the old way (42501) and passed the permission check the new way.

## Bunny single-address purge (rechecked 2026-12-03)

Through the API, on zone 7102892: the zone's settings are as recorded (Optimizer on, cache slicing on, no vary option,
no Perma-Cache, stale options off, edge rules none). Single-address purges **work now**: 5 purge forms (exact, exact
with `exactPath`, `async=true`, unencoded, `path*`) on old files cleared all three variants (plain, browser WebP, phone)
within 17 s, and the unpurged control stayed cached for 4.7 minutes. The 2026-11-30 conditions repeated (PNGs uploaded
seconds before, cached, purged 15 s later, the same request headers, and one purged at 2 minutes) cleared on the next
request after the purge, all four; the control stayed. So the 2026-11-30 failure can't be reproduced, and the support
question no longer describes a live problem. The 11-30 runs were on edge server MU1-1528, today's on MU1-1550.

The whole-zone purge job stays as it is: it works, and cause 2 (Supabase's minute of edge cache) still needs the
2-minute wait whichever kind of purge is sent. Going back to single-address purges would spare the rest of the cache,
and is a separate decision.
