-- Any buyer can review any seller and any listing (Mitra, 2026-12-03: "any buyer should be able to review any venodr
-- and any product"). The only sellers a buyer couldn't review were the sample sellers, who hold 280 of the 281 live
-- listings, so on almost every page there was no way to write a review.
--
-- What stays: nobody reviews their own business (guard_review_write), one review per buyer per seller and per listing,
-- a suspended or deleted account can't write, and a buyer accepts the Terms first (enforce_buyer_terms).
--
-- Reviews of sample sellers are real buyers' words about invented businesses. They go with the samples:
-- scripts/samples/remove-sample-listings.sql deletes the sellers and listings, and the reviews cascade.
-- admin.refuse_sample_contact() is no longer used by any trigger; it is left in place.

begin;

drop trigger if exists trg_reviews_no_sample on public.reviews;
drop trigger if exists trg_product_reviews_no_sample on public.product_reviews;

comment on table admin.sample_vendors is
  'Sample sellers whose listings show how Cosora looks (2026-11-24). They take chats, requests (2026-12-02) and reviews (2026-12-03) like any seller, and nobody answers. Remove them all with scripts/samples/remove-sample-listings.sql.';

-- Self-check.
do $check$
begin
  if exists (select 1 from pg_trigger where tgname in ('trg_reviews_no_sample', 'trg_product_reviews_no_sample')) then
    raise exception 'sample_sellers_take_reviews: a review guard for samples is still there';
  end if;
  if (select count(*) from pg_trigger
       where tgname = 'trg_guard_review_write'
         and tgrelid in ('public.reviews'::regclass, 'public.product_reviews'::regclass)) <> 2 then
    raise exception 'sample_sellers_take_reviews: the own-business review guard is missing';
  end if;
end
$check$;

commit;
