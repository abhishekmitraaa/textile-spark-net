# Deleted pictures stayed on Bunny: causes and fix (2026-11-30)

Mitra: "fix the problems that you found". A picture a seller deletes must stop being served.

## Two separate causes

**1. Bunny accepts a purge of one address and doesn't act on it** (pull zone `cosora-img`). Files stayed in place and
`CDN-CachedAt` was watched for 6 minutes, one file per purge form plus an unpurged control, all from server `MU1-1528`:

| Purge | Answer | PNG / WebP / `?width=96` |
|---|---|---|
| none (control) | – | not cleared |
| `path*` (what the old trigger sent) | 200 | not cleared |
| exact address | 200 | not cleared |
| exact address, and again with `?width=96` | 200, 200 | not cleared |
| **whole zone** (3 rounds) | 204 | **cleared in 2.5-3.4 s, 3 of 3** |

Why Bunny does this isn't known. None of its documented restrictions (country, hostname or request-header vary,
Perma-Cache) is on, and turning off cache slicing and the serve-stale options changed nothing.

**2. Supabase's own edge cache serves the old file for about a minute more.** Measured without Bunny, from one
Cloudflare location (MAA): right 59 s and 62 s after two deletes, and 53 s after an overwrite. A purge before that lets
the next view fetch the old file back, and Bunny keeps it for another hour. The first zone-purge version sent 0-60 s
after the change and failed 3 of 4 live rounds although Bunny confirmed each purge.

## The fix

- `20261130100000`: the trigger only queues. `admin.image_cdn_purge_run()` (job `image-cdn-purge`, every minute) sends
  one whole-zone purge for everything waiting. Queue rows go only on Bunny's 204; anything else, or no answer in 3
  minutes, queues them again. After 60 purges in 24 hours they are at least 10 minutes apart. `site-config` and
  `faq-snapshots` (rewritten hourly, never read through Bunny) don't queue.
- `20261130110000`: a change is sent only once it is 2 minutes old.

Expect a deleted or replaced picture to leave Bunny **2-3 minutes** later, or longer once the 60-a-day limit is
reached. Bunny's one-hour limit on any copy stays as the backstop (set on 2026-11-30, not watched expiring). A browser
that already showed the picture may keep it for up to an hour; nothing can purge that.

## Tests

- `scripts/image-cdn-purge-harness.sql` (local stack, rolled back): 17 of 17. Without `20261130110000` the run stops
  at the 2-minute check, because the job tries to send at once.
- Two overlapping sessions: the job doesn't see an uncommitted delete, picks it up once committed, and a second delete
  doesn't wait for the first.
- Live, strict: one round at a time so only its own purge could help, viewed every 3 seconds, comparing the answer
  itself in all three variants, watched for 4 min 45 s: delete 167-168 s, replace 180-182 s, delete 139-140 s. The old
  picture never came back. (Six overlapping rounds passed too, but their purges helped each other, so they prove less.)
- 511 files replaced in one go: 2 purges, both confirmed.

## Corrections

"A deleted photo leaves Bunny in 8 s" (2026-11-29) was wrong to rely on. "Bunny re-fetches through Supabase's CDN" was
a guess then. Cause 2 measures Supabase's part of it, but single-address purges fail on their own as well.

## Rechecked 2026-12-03

Single-address purges work again. The same conditions as cause 1's test (fresh PNGs, cached, purged 15 s later, plus an
unpurged control), and five purge forms on older files, all cleared on the next request after the purge; the control
stayed cached. Zone settings unchanged. Why it failed on 2026-11-30 is still unknown (edge MU1-1528 then, MU1-1550 now).
The zone-purge job stays; cause 2 is unaffected. Details: `seven-technical-tasks-2026-12-03.md`.
