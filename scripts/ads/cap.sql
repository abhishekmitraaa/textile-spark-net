-- ─────────────────────────────────────────────────────────────
-- HARNESS: at most 5 × a place's size in one group of categories (Mitra, 2026-12-18); the next campaign starts later
-- (ad-rotation-personalised-plan-2026-12-18.md, stage 3). PASS or FAIL per line, then the tally. Never commits.
-- HOW TO RUN (local stack only): docker exec -i supabase_db_localstack psql -U postgres -At < scripts/ads/cap.sql
-- Two approvals at the same moment: bash scripts/ads/cap-race.sh
-- ─────────────────────────────────────────────────────────────
\set ON_ERROR_STOP 1
begin;
set local client_min_messages = warning;
create temp table _r (i serial, label text, ok boolean, saw text);
create function pg_temp.chk(l text, ok boolean, saw text default '') returns void language sql as
  $$ insert into _r (label, ok, saw) values (l, coalesce(ok, false), saw) $$;
set local session_replication_role = replica;
update public.advertisements set status = 'paused' where status in ('active', 'scheduled', 'pending_review');
create function pg_temp.cat(n text) returns uuid language sql as
  $$ select c.id from public.categories c where c.name = n and c.parent_id is not null order by c.id limit 1 $$;
create function pg_temp.ad(types text, cat text, st text, starts interval, ends interval) returns uuid language plpgsql as $$
declare v_p uuid := gen_random_uuid(); v_a uuid := gen_random_uuid();
begin
  insert into public.products (id, vendor_id, name, status, price_value, category_id)
  values (v_p, '22222222-2222-2222-2222-222222222222', 'AdC', 'live', 100, pg_temp.cat(cat));
  insert into public.advertisements (id, vendor_id, product_id, title, placement, status, starts_at, ends_at)
  values (v_a, '22222222-2222-2222-2222-222222222222', v_p, 'AdC', types, st, now() + starts, now() + ends);
  return v_a;
end $$;
create function pg_temp.clear() returns void language sql as $$ update public.advertisements set status = 'paused' where title = 'AdC' $$;
create function pg_temp.fill(n int, types text, cat text, first_ends interval default '3 days') returns void language sql as $$
  select pg_temp.ad(types, cat, 'active', '-1 day', case when g = 1 then first_ends else '6 days' end) from generate_series(1, n) g $$;
create function pg_temp.day(t timestamptz) returns int language sql as $$ select round(extract(epoch from t - now()) / 86400)::int $$;
select set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}', true);
set local session_replication_role = origin;

update public.feature_flags set enabled = true where key = 'ad_place_cap';
do $$ declare a uuid; r public.advertisements; v text; begin
  perform pg_temp.chk('5 × the place', admin.ad_cap_multiple() = 5);

  perform pg_temp.fill(39, 'brandAd', 'Denim');
  a := pg_temp.ad('brandAd', 'Denim', 'pending_review', '-1 day', '6 days');
  v := public.approve_ad_campaign(a, null);
  perform pg_temp.chk('the 40th in fabrics (5 × 8) starts at once', v = 'active', v);

  a := pg_temp.ad('storePromotion', 'Denim', 'pending_review', '-1 day', '6 days');
  v := public.approve_ad_campaign(a, null); select * into r from public.advertisements where id = a;
  perform pg_temp.chk('the 41st waits for the first to end, with its 7 days whole', v = 'scheduled' and pg_temp.day(r.starts_at) = 3 and r.ends_at - r.starts_at = interval '7 days', v || ' day ' || pg_temp.day(r.starts_at));
  perform pg_temp.chk('the seller is told when', exists (select 1 from public.notifications where profile_id = r.vendor_id and title = 'Your campaign was approved and is scheduled'
    and body = 'This place is full in your category for now. Your campaign starts on ' || to_char(r.starts_at at time zone 'Asia/Kolkata', 'FMDD Mon YYYY') || ', and you still get all your days.'));

  a := pg_temp.ad('brandAd', 'Denim', 'pending_review', '-1 day', '6 days');
  perform public.approve_ad_campaign(a, null); select * into r from public.advertisements where id = a;
  perform pg_temp.chk('the 42nd waits longer: the first gap is taken', pg_temp.day(r.starts_at) = 6, 'day ' || pg_temp.day(r.starts_at));

  a := pg_temp.ad('brandAd', 'Polybags', 'pending_review', '-1 day', '6 days');
  perform pg_temp.chk('packaging isn''t affected', public.approve_ad_campaign(a, null) = 'active');

  a := pg_temp.ad('openListing,brandAd', 'Denim', 'pending_review', '-1 day', '6 days');
  v := public.approve_ad_campaign(a, null); select * into r from public.advertisements where id = a;
  perform pg_temp.chk('two types in one campaign wait until both have room', v = 'scheduled' and pg_temp.day(r.starts_at) = 6, v || ' day ' || pg_temp.day(r.starts_at));

  a := pg_temp.ad('fbInsta', 'Denim', 'pending_review', '-1 day', '6 days');
  perform pg_temp.chk('a type with no place in the app never waits', public.approve_ad_campaign(a, null) = 'active');
  a := pg_temp.ad('brandAd', 'Denim', 'pending_review', '10 days', '17 days');
  v := public.approve_ad_campaign(a, null); select * into r from public.advertisements where id = a;
  perform pg_temp.chk('a campaign booked for later keeps its dates', v = 'scheduled' and pg_temp.day(r.starts_at) = 10, 'day ' || pg_temp.day(r.starts_at));
end $$;

do $$ declare a uuid; r public.advertisements; v text; begin
  perform pg_temp.clear();
  perform pg_temp.fill(40, 'brandAd', 'Denim', interval '2 days');
  a := pg_temp.ad('brandAd', 'Denim', 'paused_by_vendor', '-1 day', '6 days');
  update public.advertisements set paused_at = now() - interval '1 hour' where id = a;
  perform pg_temp.chk('a paused campaign always resumes: its days are paid for', public.resume_ad_campaign(a) = 'active');

  perform pg_temp.clear();
  perform pg_temp.fill(40, 'brandAd', 'Denim', interval '2 days');
  -- What the checkout tells the seller: two listings in one order don't share one gap.
  create temp table est as select * from public.ad_start_estimate('{brandAd}',
    (select array_agg(id) from (select id from public.products where name = 'AdC' limit 2) x), 7);
  perform pg_temp.chk('the estimate: two listings of one order don''t count on one gap (day 2), so both say day 6', (select string_agg(pg_temp.day(starts_at)::text, ',' order by starts_at) from est) = '6,6', (select string_agg(pg_temp.day(starts_at)::text, ',' order by starts_at) from est));
  perform pg_temp.chk('the estimate for a free place is empty', (select count(*) from public.ad_start_estimate('{searchListing}', (select array_agg(id) from (select id from public.products where name = 'AdC' limit 2) x), 7) where starts_at is not null) = 0);

  update public.feature_flags set enabled = false where key = 'ad_place_cap';
  a := pg_temp.ad('brandAd', 'Denim', 'pending_review', '-1 day', '6 days');
  perform pg_temp.chk('switch off: approval as before', public.approve_ad_campaign(a, null) = 'active');
  perform pg_temp.chk('switch off: no estimate', (select count(*) from public.ad_start_estimate('{brandAd}', (select array_agg(id) from (select id from public.products where name = 'AdC' limit 2) x), 7) where starts_at is not null) = 0);
end $$;
select case when ok then 'PASS' else 'FAIL' end || ' | ' || label || case when saw <> '' then ' | ' || left(saw, 200) else '' end from _r order by i;
select 'FAILS: ' || count(*) filter (where not ok) || ' of ' || count(*) from _r;
rollback;
