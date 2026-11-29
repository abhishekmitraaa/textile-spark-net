# Low-priority security fixes — plan (2026-11-29)

Mitra, 2026-11-29: "fix the task with lo proirity, as for the manager making the roles: the managers should onyl be able
to assign whihc are lower to them/team roles. as fot the other fixes, plan on you own for the obvious fixes and ask me
for the fixes whihc need my direction". Decisions the same day: a seller's plan is public and shown on the store page;
the Microsoft Clarity clause goes in the Privacy Policy. Asked and answered: Admin Log "Mask them", plan label "Paid
plans only", Clarity "Always shown, 'may use'", staff reads "Narrow them now".

Source: the Low rows of `documentation/securityflags.md` after the 2026-11-28 prune. Not in scope: rows that close
only with real SMS sign-in, the High and Medium rows, and decisions not asked (WhatsApp template wording, the Bunny key).

| # | Flag | Fix | Where |
|---|---|---|---|
| 1 | Manager can reactivate a former super admin / manager (run-1 F10) | A manager grants only to an account with no admin row or a team-role row; search hides the rest from a manager | `admin_grant`, `admin_search_candidates` |
| 2 | One account can raise any video's like count (F13) | No UPDATE on `video_likes` for browsers (the app inserts and deletes) | grants |
| 3 | Buyer can overwrite a reviewed requirement photo (F17) | `storage_object_in_use()` pins product-images objects a requirement or submission of the same buyer points at | storage policies |
| 4 | `ad_category_benchmarks` answers signed-out callers (F11) | Guard coalesced | function |
| 5 | Carousel public read ignores `starts_at` | Policy honours it (the app already filtered) | `hero_slides_public_read` |
| 6 | Review photos and requirement pictures accept any URL | `admin.photo_urls_check` for a browser's new or changed value | rfqs, rfq_submissions, product_reviews |
| 7 | Browser-set `created_at` (F15) | `created_at_guard` | messages, profiles, buyer_profiles, vendor_documents |
| 8 | Client-supplied reviewer name | `admin.review_author_fill`: display name, else the account's name, else "Cosora Buyer" | three review tables |
| 9 | Admin Log shows a seller's private fields to managers (F09) | Masked as `[hidden]`, the change still recorded | `admin.audit_row_change` |
| 10 | Every staff role reads quotes, requirements, calls, listings, ads | Read arms name the roles of the Cosora-Admin sections that show them | 8 SELECT policies |
| 11 | No chat message length | 4,000 characters (DB check and both composers) | `messages_body_len` |
| 12 | `business-docs` takes any file | PDF, JPEG, PNG, WebP, 10 MB | bucket |
| 13 | Visitors hold SELECT on a buyer's PAN | Column grants without PAN, GSTIN, street, pincode | `buyer_profiles` |
| 14 | Local stack's snapshot triggers call production | `cosora.functions_origin` if set, else `admin.storage_origin` | two trigger functions |
| 15 | verify-payment answers "already" to anyone | The caller must own the order | `subscription-verify-payment` |
| 16 | Search functions return the provider's error text | Logged, not returned | `image-search`, `embed-query` |
| 17 | embed-query's per-IP key never probed | Probed on release: no forged value reaches the function (same as image-search) | `embed-query` |
| 18 | Seller's plan public (F-07) | Decided public; store header shows a paid plan's name | `VendorProfile.tsx`, `vendor.ts` |
| 19 | Clarity clause | Always in the Privacy Policy, "may use"; Microsoft in the provider list | `privacyPolicy.ts`, `PrivacyPolicy.tsx` |

Staff read roles (from Cosora-Admin `SECTION_READ`, 2026-11-29): products and product_images super_admin,
product_moderator, manager, support, ads_moderator (the ad queue shows the listing); product_videos super_admin,
product_moderator, manager, support; catalogues super_admin, product_moderator, support; advertisements super_admin,
ads_moderator, support; rfqs and quotes super_admin, support, product_moderator, manager, vendor_ops; calls super_admin,
support. Cosora-Admin reads requirements, quotes and calls only through definer functions.

Release order: apply the migration with the CLI; deploy `subscription-verify-payment`, `image-search`, `embed-query`
(embed-query first as the probe build, then the real one); push the buyer app; check production read-only (self-check,
`scripts/rls-policy-check.sql`, a signed-out read of the carousel and a buyer's PAN); remove the fixed rows from
`securityflags.md` with a Log entry.
