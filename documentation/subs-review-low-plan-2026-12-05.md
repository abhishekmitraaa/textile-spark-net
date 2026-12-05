# Vendor subscriptions review 2026-12-05: the Low fixes (LIVE 2026-12-05)

Mitra, 2026-12-05: "release and then start with the low items". The list is in `ToDo.md` (VS-L1 … VS-L4). Branch
`fix/subs-review-low-2026-12-05` (buyer repo only). App changes only: no migration, no edge function.

## VS-L1 `/subscription#plans`
TierGate, Leads and Visibility send sellers to `/subscription#plans`, and no element had that id, so they landed at the
top. The plan cards are `id="plans"`, and the page scrolls to them once the plans have loaded (once per visit).

## VS-L2 The yearly saving
"Save ~17%" was worked out from Gold's prices typed into the page. It now comes from the plans' own prices: "Save N%"
when every paid plan saves the same, "Save up to N%" otherwise, and no badge when yearly saves nothing.

## VS-L3 A refused GSTIN
Checked first: production's `subscription_fulfil()` puts only the saved, valid GSTIN on an invoice (audit fix F-06), and
no invoice has an invalid one. So the money and the invoice were never wrong. What was wrong was the page: a GSTIN it had
refused stayed in the field and was sent with the order (stored on the order row, read by nothing). Now a refused GSTIN
stops "Choose" with "Your GSTIN isn't saved" and moves the cursor to the field, and the order carries the saved GSTIN.

## VS-L4 Raw codes in a purchase toast
The last branch printed the server's code (`order_failed`, `intent_failed` …). It now says "Nothing was charged. Please
try again in a minute, or contact Cosora Support."; `bad_signature`, where money may have moved, has its own message.

## Tests
`tests/local/subs-review-low.spec.ts` 2/2; subs-review-medium, p0, p12, p13 and plans-and-refunds specs 16/16;
typecheck, i18n (7 new strings, Hindi and Gujarati) and the full build pass.

## Release (Mitra's yes first)
Push buyer main, then docs (changelog, ToDo VS-L lines removed, this plan marked live).
