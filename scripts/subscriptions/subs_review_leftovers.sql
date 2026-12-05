-- ─────────────────────────────────────────────────────────────────────────────
-- HARNESS: vendor subscriptions review 2026-12-05, the leftovers (migration 20261205170000).
--   1 VS-S1 the daily retention run: read notices 180 days, any notice a year; lead alerts and runs 180 days
--   2 VS-D1 bulk import parked: closed to browsers, switch off, a Silver seller isn't entitled to it
--   3 VS-D2 the unused pieces are gone, and a seller's quote still goes in
-- HOW TO RUN (local stack): docker exec -i supabase_db_localstack psql -U postgres -At < this file. It never commits.
-- Or: node scripts/subscriptions/run-harnesses.mjs subs_review_leftovers
-- ─────────────────────────────────────────────────────────────────────────────
begin;
set local client_min_messages = warning;
create temporary table qa_out(i int, line text) on commit drop;

do $s1$
declare
  who uuid; rfq_old uuid; rfq_new uuid; v uuid; got text;
begin
  select p.id into who from public.profiles p order by p.created_at limit 1;
  select v.id into v from public.vendor_profiles v order by v.id limit 1;
  select q.id into rfq_old from public.rfqs q order by q.created_at limit 1;
  select q.id into rfq_new from public.rfqs q where q.id <> rfq_old order by q.created_at desc limit 1;
  delete from admin.lead_alerts where rfq_id in (rfq_old, rfq_new);
  delete from admin.lead_alert_runs where rfq_id in (rfq_old, rfq_new);
  insert into public.notifications (profile_id, kind, title, audience, read, created_at) values
    (who, 'qa_keep', 'QA read 10 days', 'account', true, now() - interval '10 days'),
    (who, 'qa_drop', 'QA read 200 days', 'account', true, now() - interval '200 days'),
    (who, 'qa_keep', 'QA unread 200 days', 'account', false, now() - interval '200 days'),
    (who, 'qa_drop', 'QA unread 400 days', 'account', false, now() - interval '400 days');
  insert into admin.lead_alerts (rfq_id, vendor_id, plan_id, created_at) values
    (rfq_old, v, 'gold', now() - interval '200 days'), (rfq_new, v, 'gold', now() - interval '10 days');
  insert into admin.lead_alert_runs (rfq_id, ran_at) values (rfq_old, now() - interval '200 days'), (rfq_new, now() - interval '10 days');
  perform admin.engagement_retention_run(1);
  got := (select string_agg(title, ',' order by title) from public.notifications where kind in ('qa_keep', 'qa_drop'))
         || ' alerts=' || (select count(*) from admin.lead_alerts where rfq_id = rfq_old) || '/' || (select count(*) from admin.lead_alerts where rfq_id = rfq_new)
         || ' runs=' || (select count(*) from admin.lead_alert_runs where rfq_id = rfq_old) || '/' || (select count(*) from admin.lead_alert_runs where rfq_id = rfq_new);
  insert into qa_out values (1, case when got = 'QA read 10 days,QA unread 200 days alerts=0/1 runs=0/1' then 'PASS' else 'FAIL ' || got end
    || '  retention: read 180 days, any a year; alerts and runs 180 days');
end
$s1$;

do $d1$
declare
  silver uuid; j jsonb;
begin
  select s.vendor_id into silver from public.vendor_subscriptions s order by s.vendor_id limit 1;
  delete from public.subscription_mandates where vendor_id = silver;
  update public.vendor_subscriptions set plan_id = 'silver', status = 'active', current_period_end = now() + interval '20 days',
    scheduled_plan_id = null, scheduled_billing_cycle = null, scheduled_from = null where vendor_id = silver;
  perform set_config('request.jwt.claims', json_build_object('sub', silver, 'role', 'authenticated')::text, true);
  j := public.vendor_entitlements(silver) -> 'features';
  perform set_config('request.jwt.claims', '', true);
  insert into qa_out values (2, case when not has_function_privilege('anon', 'public.category_for_import(text)', 'execute')
      and not has_function_privilege('authenticated', 'public.category_for_import(text)', 'execute')
      and not has_function_privilege('authenticated', 'public.import_products(jsonb,text,boolean)', 'execute')
      and not (select enabled from public.feature_flags where key = 'bulk_import')
      and coalesce((j ->> 'bulk_import')::boolean, false) is false
    then 'PASS' else 'FAIL ' || coalesce(j::text, 'null') end || '  bulk import parked: closed, off, not entitled');
end
$d1$;

do $d2$
declare
  v uuid; q uuid; ok boolean := false; err text;
begin
  select r.id into q from public.rfqs r where r.status = 'active' and r.vendor_id is null order by r.created_at desc limit 1;
  select vp.id into v from public.vendor_profiles vp join public.profiles p on p.id = vp.id
   where p.account_status = 'active' and vp.onboarding_complete and vp.id <> (select buyer_id from public.rfqs where id = q)
     and not exists (select 1 from public.quotes x where x.rfq_id = q and x.vendor_id = vp.id)
   order by vp.id limit 1;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated')::text, true);
    set local role authenticated;
    insert into public.quotes (rfq_id, vendor_id, price_per_unit, comment) values (q, v, 100, 'QA leftovers');
    ok := true;
    reset role;
  exception when others then
    reset role;
    err := sqlerrm;
  end;
  perform set_config('request.jwt.claims', '', true);
  insert into qa_out values (3, case when not exists (select 1 from pg_proc where proname in ('enforce_lead_cap', 'lead_cap_used', 'next_invoice_number'))
      and not exists (select 1 from pg_trigger where tgname = 'trg_quotes_lead_cap')
      and not exists (select 1 from information_schema.columns where table_name = 'vendor_subscriptions'
                       and column_name in ('account_manager_id', 'real_time_alerts_enabled'))
      and ok
    then 'PASS' else 'FAIL quote=' || coalesce(err, 'ok') end || '  unused pieces gone; a quote still goes in');
end
$d2$;

select line from qa_out order by i;
rollback;
