-- ─────────────────────────────────────────────────────────────────────────────
-- HARNESS: vendor subscriptions review 2026-12-05, the database High fixes (migration 20261205150000).
--   1 VS-H1 an upgrade order paid 300 days after it was priced is refused, with a billing incident
--   2 VS-H1 the same order paid 2 hours after it was priced activates
--   3 VS-H2 a busy category (211 paid sellers listing): the VIP seller is told, however low its Standing
--   4 VS-H2 60 Basic (digest only) and 5 Gold sellers: the 5 Gold sellers are told
-- HOW TO RUN (local stack): docker exec -i supabase_db_localstack psql -U postgres -At < this file. It never commits.
-- ─────────────────────────────────────────────────────────────────────────────
begin;
set local client_min_messages = warning;
create temporary table qa_out(i int, line text) on commit drop;

-- 1 and 2 ------------------------------------------------------------------------------------------------------------
do $h1$
declare
  v uuid := '22222222-2222-2222-2222-222222222222';
  sub uuid; q jsonb; f jsonb; age interval; i int := 0; inc int;
begin
  update public.profiles set account_status = 'active' where id = v;
  update admin.billing_settings set live_since = null;
  foreach age in array array[interval '300 days', interval '2 hours'] loop
    i := i + 1;
    delete from public.subscription_mandates where vendor_id = v;
    delete from public.vendor_subscriptions where vendor_id = v;
    update public.subscription_invoices set superseded_at = now() where vendor_id = v;
    insert into public.vendor_subscriptions (vendor_id, plan_id, billing_cycle, status, current_period_start, current_period_end)
    values (v, 'silver', 'yearly', 'active', now() - age - interval '1 day', now() - age - interval '1 day' + interval '1 year') returning id into sub;
    insert into public.subscription_invoices (vendor_id, subscription_id, plan_id, amount, currency, gst_amount, status, invoice_number,
       billing_period_start, billing_period_end, payment_mode, document_type, created_at)
    values (v, sub, 'silver', 14990, 'INR', 2698, 'paid', 'TST/HARNESS/' || i, now() - age - interval '1 day',
       now() - age - interval '1 day' + interval '1 year', 'test', 'test', now() - age - interval '1 day');
    q := admin.subscription_quote(v, 'gold', 'yearly', now() - age);
    insert into public.subscription_payment_orders (order_id, vendor_id, plan_id, billing_cycle, amount, status, payment_mode,
       list_rupees, discount_rupees, change_kind, credit_rupees, created_at)
    values ('order_harness_' || i, v, 'gold', 'yearly', round((q ->> 'charge_rupees')::numeric * 118)::bigint, 'created', 'test',
       (q ->> 'charge_rupees')::int, 0, q ->> 'kind', (q ->> 'credit_rupees')::int, now() - age);
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    set local role service_role;
    f := public.subscription_fulfil('order_harness_' || i, 'pay_harness_' || i, 'verify');
    reset role;
    select count(*) into inc from admin.billing_incidents where order_ref = 'order_harness_' || i and kind = 'activation_failed';
    if i = 1 then
      insert into qa_out values (1, case when f ->> 'detail' = 'price_changed' and inc = 1
        and (select plan_id from public.vendor_subscriptions where vendor_id = v) = 'silver'
        then 'PASS' else 'FAIL ' || f::text end || '  a 300-day-old upgrade order is refused, with an incident');
    else
      insert into qa_out values (2, case when (f ->> 'ok')::boolean and (select plan_id from public.vendor_subscriptions where vendor_id = v) = 'gold'
        then 'PASS' else 'FAIL ' || f::text end || '  a 2-hour-old upgrade order activates');
    end if;
  end loop;
end
$h1$;

-- 3 and 4 ------------------------------------------------------------------------------------------------------------
do $h2$
declare
  cat uuid; buyer uuid; rfq uuid; ids uuid[]; vip uuid; n int; c int;
begin
  select b.id into buyer from public.buyer_profiles b join public.profiles p on p.id = b.id
   where p.account_status = 'active' and not exists (select 1 from public.vendor_profiles v where v.id = b.id) limit 1;
  update public.feature_flags set enabled = true where key = 'lead_alerts';
  update admin.lead_alert_config set max_vendors = 50;
  delete from admin.lead_alert_runs x using public.rfqs q where q.id = x.rfq_id and q.buyer_id = buyer;
  for c in 3..4 loop
    insert into public.categories (name) values ('Harness category ' || c) returning id into cat;
    select array_agg(x.id) into ids from (
      select v.id from public.vendor_profiles v join public.profiles p on p.id = v.id
       where p.account_status = 'active' and v.id <> buyer order by v.id limit case c when 3 then 211 else 65 end) x;
    vip := ids[array_length(ids, 1)];
    update public.vendor_profiles set catalog_embedding = null where id = any (ids);
    insert into public.products (vendor_id, name, status, category_id) select u, 'Harness listing', 'live', cat from unnest(ids) u;
    delete from public.vendor_subscriptions where vendor_id = any (ids);
    insert into public.vendor_subscriptions (vendor_id, plan_id, billing_cycle, status, current_period_start, current_period_end)
    select u, case when c = 3 then (case when u = vip then 'vip' else 'silver' end)
                   else (case when u = any (ids[61:65]) then 'gold' else 'basic' end) end,
           'monthly', 'active', now() - interval '1 day', now() + interval '29 days' from unnest(ids) u;
    update public.vendor_profiles vp set plan_id = s.plan_id, plan_expires_at = now() + interval '36 days'
      from public.vendor_subscriptions s where s.vendor_id = vp.id and vp.id = any (ids);
    insert into admin.vendor_standing (vendor_id, standing, i, r, a, t, p)
    select u, case when (c = 3 and u = vip) or (c = 4 and u = any (ids[61:65])) then 0.1 else 0.9 end, 0, 0, 0, 0, 0 from unnest(ids) u
    on conflict (vendor_id) do update set standing = excluded.standing;
    insert into public.rfqs (buyer_id, title, category_id, quantity) values (buyer, 'Harness requirement ' || c, cat, 100) returning id into rfq;
    if c = 3 then
      select count(*) into n from admin.lead_alerts where rfq_id = rfq and vendor_id = vip;
      insert into qa_out values (3, case when n = 1 then 'PASS' else 'FAIL vip told ' || n end || '  a busy category: the VIP seller is told');
    else
      select count(*) into n from admin.lead_alerts where rfq_id = rfq and vendor_id = any (ids[61:65]);
      insert into qa_out values (4, case when n = 5 then 'PASS' else 'FAIL gold told ' || n end || '  instant sellers before digest-only ones');
    end if;
  end loop;
end
$h2$;

select i || ' ' || line from qa_out order by i;
rollback;
