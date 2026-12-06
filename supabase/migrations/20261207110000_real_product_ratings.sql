-- Listing cards show only real ratings (Mitra, 2026-12-07, taking the recommendation "remove them now, and show real
-- review scores where a listing has reviews"; buyer ToDo "what listing cards show instead of invented ratings").
--
-- products.rating_avg / reviews_count are kept by sync_product_rating() from product_reviews whenever a review is
-- written, and browsers can't set them (products_server_columns_guard). But 22 listings still carried the numbers
-- seeded before reviews existed (the Hand-Embroidered Kurta claimed 4.7 from 480 reviews; it has none), and cards
-- showed them as a rating. This sets every listing to what its reviews give: no reviews is 0 / 0, and the card then
-- shows no rating at all (RatingChip). One decimal, as the column (numeric(2,1)) stores what sync_product_rating() writes. Data only; nothing else changes.

update public.products p
   set rating_avg    = coalesce(r.avg, 0),
       reviews_count = coalesce(r.n, 0)
  from public.products p2
  left join (select product_id, round(avg(rating)::numeric, 1) avg, count(*)::integer n
               from public.product_reviews group by product_id) r on r.product_id = p2.id
 where p.id = p2.id
   and (coalesce(p2.rating_avg, 0) <> coalesce(r.avg, 0) or coalesce(p2.reviews_count, 0) <> coalesce(r.n, 0));

do $check$
begin
  if exists (
    select 1 from public.products p
      left join (select product_id, round(avg(rating)::numeric, 1) avg, count(*) n from public.product_reviews group by 1) r
        on r.product_id = p.id
     where coalesce(p.rating_avg, 0) <> coalesce(r.avg, 0) or coalesce(p.reviews_count, 0) <> coalesce(r.n, 0)) then
    raise exception 'self-check: a listing still carries a rating its reviews don''t give';
  end if;
end
$check$;
