# GST on ad purchases, and Cosora's billing details (plan, 2026-12-06)

Mitra, 2026-12-06: "start the GST work and billing". Decisions given that day:

- GST is **added on top** of ad prices. Cosora is a brand of Fearce Textiles Private Limited, GSTIN 06AAFCF7943P1ZZ.
- Plans and ads share **one invoice number series**. The prefix is **CSR** (CSR/2627/000001).
- Mitra will give the SAC codes (plans and ads). Until then a document shows no SAC.
- Fill Cosora-Admin › Billing details on production with the company's details already on the site.

## Today

- **Plans** already charge 18% on top (`_shared/gst.ts`). They issue a frozen, numbered document in
  `subscription_fulfil()`:
  - CGST + SGST when the place of supply is Haryana, otherwise IGST;
  - a tax invoice when the billing details are set and the money is live;
  - a test or demo document otherwise;
  - a receipt plus a billing incident when live money arrives without billing details.
- A processed refund issues a credit note.
- **Ads** charge the list price with no GST. `ad_orders` keeps one amount. The vendor gets a "Payment receipt" page
  that says it isn't a tax invoice. Production has 0 paid ad orders and no document numbers yet.
- **Billing details** (`admin.billing_entity`) are empty on production. It has one SAC column, used for plans.

## The change

1. **Price.** 18% on every line of an ad order: campaign placements, Direct Broadcast, Trusted Seal, Verified
   Certificate. It is charged on what's left after a discount code and rounded to the rupee. The formula is the plans'
   own, `gstOn()`; `adAmounts()` returns `base`, `gst` and `total`, and the Razorpay amount is `total`.
2. **Order.** `ad_orders` gains `taxable_paise` and `gst_paise`; `amount` stays what was charged. An order with no
   `taxable_paise` was priced before this change: it keeps its receipt and gets no document.
3. **Document.** `ad_order_fulfil()` issues a `public.ad_invoices` row in the same transaction that marks the order
   paid. The rules are the plans':
   - the same supplier and recipient snapshot, place of supply and CGST/SGST/IGST split;
   - the same document types (tax invoice, receipt plus incident, test);
   - the same number series and prefix, so plans and ads are one sequence.

   The SAC is the new `billing_entity.ad_sac_code`. Issued documents are frozen, as plan invoices are.
4. **Refund.** A processed ad refund issues a `public.ad_credit_notes` row: tax reversed in the invoice's proportion,
   numbered in the plans' credit-note series (CN/…).
5. **Browser.**
   - `src/lib/gst.ts` mirrors `_shared/gst.ts`, and `scripts/ad-pricing-check.mjs` holds the two equal.
   - The checkout shows the lines, the discount, GST (18%) and the total.
   - The price list says prices exclude GST.
   - Get verified shows the price with GST.
   - The receipt page becomes the tax invoice when the order has a document, with supplier, recipient, SAC, GST
     split and number. Test documents say they aren't tax invoices.
6. **Cosora-Admin.** Billing details gain "SAC code (advertising)". A migration fills the details from
   `src/lib/company.ts`:
   - Fearce Textiles Private Limited, Innov8 Orchid Center 3rd floor, Orchid Center, Golf Course Road, SEC-53,
     Gurugram, HR 122022;
   - GSTIN 06AAFCF7943P1ZZ, PAN AAFCF7943P, prefix CSR;
   - teamcosora@gmail.com, +91 7904840367.

   The migration writes as the database owner, so the Admin Log names no person: say so in the changelog.

## Not in this change

- **No PDF for ad invoices.** The page prints to PDF, as the receipt did. `invoice-render` draws plan invoices only.
- **Revenue figures in Cosora-Admin now include GST.** This covers Ads monitoring's "revenue booked" and the payments
  ledger, as the plans' totals already do. Showing taxable value instead is a separate decision.
- **A paid order that goes to refund review** (its campaigns refused after payment) gets no document. The refund
  closes it. A live one already opens a billing incident path through refund review.
- **Live payments.** Razorpay is on test keys, so every document is a test document until the live keys go in
  (todo.md).

## Checks

- Local tests, each failing first:
  - the order is charged list + 18% after a discount;
  - the document is issued with the right split for a Haryana seller and for a seller in another state;
  - the numbers are shared with plans;
  - a refund issues a credit note;
  - the checkout shows GST;
  - the receipt page shows the document.
- `scripts/ad-pricing-check.mjs`, `scripts/gst-check.mjs`, `scripts/discount-flow-check.mjs`, tsc, i18n, rls, build;
  Cosora-Admin tsc and build.
- Before applying: production's `ad_order_fulfil`, `ad_order_refund_record`, `admin_billing_entity` and
  `admin_billing_entity_save` bodies are compared with the ones this was written against (md5 guards).

## State and release order (2026-12-06)

**LIVE 2026-12-06** (Mitra: "i'll add the SAC codes later, add that to todo.md and then relaese"): buyer main
`3862b3e`, Cosora-Admin `957a4a8`; the migration applied to Mumbai with the CLI after the md5 guards' bodies were
confirmed, and the three functions deployed. Vercel, Checks and E2E (36 passed, 17 skipped) green. On cosora.in
demo-vendor sees ₹44 + ₹8 GST = ₹52 on the Trusted Seal; nothing was bought. Billing details on production read back
as listed above, SAC codes empty.

1. **Apply** `20261206100000_ad_gst_invoices.sql` to Mumbai. Its guards refuse if `ad_order_fulfil`,
   `ad_order_refund_record` or `admin_billing_entity_save` changed since 2026-12-06. It fills the billing details only
   when none are set.
2. **Deploy** `razorpay-create-order`, `razorpay-verify-payment` and `discount-quote`, the functions that call
   `adAmounts()`.
3. **Push** buyer main and Cosora-Admin main.
4. **Check on cosora.in:** Get verified shows ₹44 + ₹8 GST = ₹52. Cosora-Admin › Billing details shows the company,
   prefix CSR, and both SAC fields.

**Tests:**
- `tests/local/ad-gst.spec.ts` 7/7 and `ad-gst-checkout.spec.ts` 1/1, each failing before the change except the admin
  SAC test.
- The payment, invoice and billing specs: 39 passed, 9 skipped, 0 failed once the old ₹44 / ₹199 / broadcast
  expectations moved to GST on top. A stale #12 approve test was fixed: the confirmation was added 2026-12-05.
- `ad-pricing-check`, `discount-flow-check` (116) and `gst-check` pass; tsc, i18n 8347/8347, rls 0 findings; both
  builds pass.
