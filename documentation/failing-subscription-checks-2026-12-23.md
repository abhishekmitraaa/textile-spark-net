# Subscription checks that fail on the local copy (2026-12-23)

Kept here at Mitra's request, with what each one means. **None of them is a fault in Cosora**, and none is caused by the D4 fix
released the same day: these three files never call the backup payment check. Nothing here has been changed yet.

Seen with `node scripts/subscriptions/run-harnesses.mjs` on the local stack: 14 of the 17 files pass, 3 files have 7 failing
cases between them. These checks run by hand on the local stack. CI doesn't run them, so they don't block a release.

| File | Failing cases | Why | Is the app right? |
|---|---|---|---|
| `p4_lifecycle.sql` | 20 | The test expects a rule that changed on 2026-12-23 | Yes |
| `p6_lead_alerts.sql` | 1, 11, 12, 21, 26 | Old test rows on the local copy are counted | Yes |
| `p10_visibility.sql` | 8 | Old test rows on the local copy are counted | Yes |

## p4, case 20: "a purchase brings them back; one saved while paused goes to review"

- **What it does:** a plan ends, the listings over the limit are paused, the seller saves two of them, then buys Gold. One was
  renamed; the other (`P4-4`) was saved with nothing changed.
- **Expected by the test:** both go to review. **What happens:** the renamed one goes to review, `P4-4` comes back live.
- **Why:** the test dates from 2026-10-09, when any save of a paused listing sent it to review, "its photos may have changed".
  Since `20261223100000` and `20261223110000`, only a real change does: an unchanged save or a new price keeps its place.
- **The photo worry is covered.** Tried as the seller, on a listing paused while live: after an unchanged save it still comes
  back live; after a photo change it comes back through review (`trg_product_images_rereview`).
- **To fix:** in case 20, expect `P4-4` as `live` (both in the list of `paused_from` values and in the list of statuses), and add
  a photo change that must go to review.

## p6, cases 1, 11, 12, 21 and 26: lead alerts

- **Case 1** (each plan is told by its channels) counts every lead alert message in the outbox, not only the ones for its own
  requirement. Other test runs had left 25 there, so it reads 22 emails instead of 2.
- **Cases 11, 12, 21 and 26** (the daily digest) empty the alert history, then run the digest. The digest looks back 48 hours, so
  it also picks up requirements left by other test runs: 138 were open. That adds one to each count ("3 in Activewear" instead
  of 2) and sends 2 digests where the test expects 0.
- **Proof:** with those messages removed and those requirements dated 10 days earlier, inside a transaction that is undone, all
  26 cases pass.
- **To fix:** clear `lead_alert` and `lead_digest` messages from the outbox and move older requirements out of the 48 hours in the
  file's own set-up, which is rolled back like the rest. In case 1, count only this requirement's messages.

## p10, case 8: "spotlight: VIP products only, a seller's best first"

- **What it does:** makes two VIP sellers and expects the spotlight to show their 4 listings and nobody else's.
- **What happens:** 9 listings from 3 sellers. The other 5 belong to "Adt VIP Mills", a VIP test seller left by the ads tests. It is
  a real VIP seller on the local copy, so showing it is correct.
- **Proof:** with that seller's listings set to draft, inside a transaction that is undone, all 13 cases pass.
- **To fix:** set other VIP sellers' live listings to draft in the file's own set-up, as `p6_lead_alerts.sql` already does for its two
  categories.

## Reading a failure here

Before treating one of these as a real fault, compare the counts with what other test runs left behind. A file that fails on a fresh
local copy, or a case not listed above, is new and needs a proper look.
