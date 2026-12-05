-- ─────────────────────────────────────────────────────────────────────────────
-- HARNESS: vendor subscriptions review 2026-12-05, the database Medium fixes (migration 20261205160000).
--   1 VS-M5 signed out, one network address: 120 calls record, the 121st (a new session id) records nothing
--   2 VS-M5 a second address still records
--   3 VS-M5 a signed-in viewer behind the spent address still records
--   4 VS-M5 a caller without Cloudflare's address records (shared ceiling, not spent)
--   5 VS-M5 the retention run deletes impressions older than 91 days and keeps a 10-day-old one
--   6 VS-M7 a plan given by Cosora (a matching subscription_grants row) is complimentary
--   7 VS-M7 the same plan paid for is not
-- HOW TO RUN (local stack): docker exec -i supabase_db_localstack psql -U postgres -At < this file. It never commits.
-- ─────────────────────────────────────────────────────────────────────────────
begin;
set local client_min_messages = warning;
create temporary table qa_out(i int, line text) on commit drop;

-- 1 to 5 -------------------------------------------------------------------------------------------------------------
do $m5$
declare
  pv uuid; pid uuid; viewer uuid; n int; k int; tier int; items jsonb; old_id bigint; new_id bigint;
begin
  update public.feature_flags set enabled = true where key = 'featured_listings';
  select p.id, p.vendor_id into pid, pv from public.products p join public.profiles a on a.id = p.vendor_id
   where p.status = 'live' and a.account_status = 'active' order by p.id limit 1;
  delete from public.subscription_mandates where vendor_id = pv;
  delete from public.vendor_subscriptions where vendor_id = pv;
  insert into public.vendor_subscriptions (vendor_id, plan_id, billing_cycle, status, current_period_start, current_period_end)
  values (pv, 'gold', 'yearly', 'active', now() - interval '1 day', now() + interval '1 year');
  update public.vendor_profiles set plan_id = 'gold', plan_expires_at = now() + interval '1 year' where id = pv;
  tier := admin.vendor_featured_tier(pv);
  if tier < 1 then
    raise exception 'harness setup: vendor % has featured tier %', pv, tier;
  end if;
  delete from public.featured_impressions where product_id = pid;
  items := jsonb_build_array(jsonb_build_object('product_id', pid, 'placement', 'featured'));

  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('request.headers', '{"cf-connecting-ip":"203.0.113.7"}', true);
  n := 0;
  for k in 1..120 loop
    n := n + public.log_featured_impressions(items, 'qa-ses-a-' || k);
  end loop;
  k := public.log_featured_impressions(items, 'qa-ses-a-121');
  insert into qa_out values (1, case when n = 120 and k = 0 then 'PASS' else 'FAIL n=' || n || ' k=' || k end
    || '  one address: 120 calls record, the 121st records nothing');

  perform set_config('request.headers', '{"cf-connecting-ip":"198.51.100.9"}', true);
  k := public.log_featured_impressions(items, 'qa-ses-b-1');
  insert into qa_out values (2, case when k = 1 then 'PASS' else 'FAIL k=' || k end || '  a second address still records');

  select b.id into viewer from public.buyer_profiles b join public.profiles a on a.id = b.id
   where a.account_status = 'active' and b.id <> pv limit 1;
  perform set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', viewer)::text, true);
  perform set_config('request.headers', '{"cf-connecting-ip":"203.0.113.7"}', true);
  k := public.log_featured_impressions(items, 'qa-ses-c-1');
  insert into qa_out values (3, case when k = 1 then 'PASS' else 'FAIL k=' || k end
    || '  a signed-in viewer behind the spent address still records');

  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('request.headers', '{}', true);
  k := public.log_featured_impressions(items, 'qa-ses-d-1');
  insert into qa_out values (4, case when k = 1 then 'PASS' else 'FAIL k=' || k end
    || '  a caller without Cloudflare''s address records');
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.headers', '', true);

  insert into public.featured_impressions (vendor_id, product_id, placement, session_id, created_at)
  values (pv, pid, 'featured', 'qa-old', now() - interval '100 days') returning id into old_id;
  insert into public.featured_impressions (vendor_id, product_id, placement, session_id, created_at)
  values (pv, pid, 'featured', 'qa-recent', now() - interval '10 days') returning id into new_id;
  perform admin.engagement_retention_run(1);
  insert into qa_out values (5, case when not exists (select 1 from public.featured_impressions where id = old_id)
      and exists (select 1 from public.featured_impressions where id = new_id) then 'PASS' else 'FAIL' end
    || '  retention deletes a 100-day-old impression and keeps a 10-day-old one');
end
$m5$;

-- 6 and 7 ------------------------------------------------------------------------------------------------------------
do $m7$
declare
  v uuid := '22222222-2222-2222-2222-222222222222';
  sub uuid; ends timestamptz := date_trunc('second', now()) + interval '30 days'; j jsonb;
begin
  update public.profiles set account_status = 'active' where id = v;
  delete from public.subscription_mandates where vendor_id = v;
  delete from public.vendor_subscriptions where vendor_id = v;
  insert into public.vendor_subscriptions (vendor_id, plan_id, billing_cycle, status, current_period_start, current_period_end)
  values (v, 'silver', 'monthly', 'active', now() - interval '1 day', ends) returning id into sub;
  insert into public.subscription_grants (vendor_id, subscription_id, plan_id, starts_at, ends_at, reason)
  values (v, sub, 'silver', now() - interval '1 day', ends, 'harness');
  perform set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', v)::text, true);
  j := public.get_vendor_plan(v);
  insert into qa_out values (6, case when (j ->> 'complimentary')::boolean then 'PASS' else 'FAIL ' || j::text end
    || '  a plan given by Cosora is complimentary');

  update public.vendor_subscriptions set current_period_end = ends + interval '30 days' where id = sub;
  j := public.get_vendor_plan(v);
  insert into qa_out values (7, case when (j ->> 'complimentary')::boolean is false then 'PASS' else 'FAIL ' || j::text end
    || '  once paid on (a later end), it is not');
  perform set_config('request.jwt.claims', '', true);
end
$m7$;

select line from qa_out order by i;
rollback;
