-- Listing cards show only real ratings (Mitra, 2026-12-07, taking the recommendation "remove them now, and show real
-- review scores where a listing has reviews"; migration 20261207110000_real_product_ratings.sql).
-- Read-only: lists every product whose stored rating or review count isn't what its product_reviews rows say.
--   docker exec -i supabase_db_localstack psql -U postgres -v ON_ERROR_STOP=1 < scripts/ratings/real-ratings.sql
do $t$
declare v_bad int;
begin
  select count(*) into v_bad
    from public.products p
    left join (select product_id, round(avg(rating)::numeric, 1) avg, count(*) n from public.product_reviews group by 1) r
      on r.product_id = p.id
   where coalesce(p.rating_avg, 0) <> coalesce(r.avg, 0) or coalesce(p.reviews_count, 0) <> coalesce(r.n, 0);
  if v_bad > 0 then raise exception 'FAIL: % products carry a rating or review count their reviews don''t give', v_bad; end if;
  raise notice 'ok: every product''s rating and review count come from its reviews';
end
$t$;
