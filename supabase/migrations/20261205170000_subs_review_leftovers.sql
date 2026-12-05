-- Vendor subscriptions review 2026-12-05: the leftovers (documentation/subs-review-leftovers-plan-2026-12-05.md).
-- Mitra, 2026-12-05: "fix/resolve/build the tasks which are left"; bulk import "Keep it dormant", retention
-- "180 days / 1 year", unused pieces "Drop them all".
--
-- VS-D1 Bulk import stays parked (stopped 2026-10-22): browsers can no longer call the category lookup (it answered
--       signed-out visitors), and its switch is off. The table, the two functions and the plans' `catalogue` levels stay
--       for when it returns.
-- VS-D2 Dropped, each read on production on 2026-12-05 and referenced by nothing else: the do-nothing lead-cap trigger
--       on quotes and its two functions (leads have no cap since RFQ/leads R2), next_invoice_number(), and the two
--       vendor_subscriptions columns no row has ever set.
-- VS-S1 Kept: read notices 180 days, any notice a year, lead alerts and their runs 180 days. Deleted by the daily
--       engagement-retention job (no new job).
--
-- admin.engagement_retention_run's body was read on production and the local stack on 2026-12-05 and is identical.

do $guard$
begin
  if (select md5(replace(p.prosrc, E'\r', '')) from pg_proc p
       where p.oid = 'admin.engagement_retention_run(integer)'::regprocedure) is distinct from '4193955c3bec14f4d49f11e5259ddba0' then
    raise exception 'subs_review_leftovers: admin.engagement_retention_run changed since 2026-12-05; re-read it before applying';
  end if;
  if exists (select 1 from public.vendor_subscriptions where account_manager_id is not null or real_time_alerts_enabled) then
    raise exception 'subs_review_leftovers: a vendor_subscriptions row now sets account_manager_id or real_time_alerts_enabled';
  end if;
end
$guard$;

-- VS-D1 ------------------------------------------------------------------------------------------------------------
revoke execute on function public.category_for_import(text) from public, anon, authenticated;
revoke execute on function public.import_products(jsonb, text, boolean) from public, anon, authenticated;
select set_config('cosora.audit_reason', 'Bulk import parked: switch off (subscriptions review VS-D1, Mitra 2026-12-05)', true);
update public.feature_flags set enabled = false, updated_at = now() where key = 'bulk_import' and enabled;
comment on table public.product_import_batches is
  'Bulk catalogue imports. Parked since 2026-10-22 (Mitra: "stop the CSV import"), kept dormant 2026-12-05 (VS-D1): '
  'import_products() and category_for_import() are closed to browsers and the bulk_import switch is off.';

-- VS-D2 ------------------------------------------------------------------------------------------------------------
drop trigger if exists trg_quotes_lead_cap on public.quotes;
drop function if exists public.enforce_lead_cap();
drop function if exists public.lead_cap_used(uuid, timestamp with time zone);
drop function if exists public.next_invoice_number();
alter table public.vendor_subscriptions drop column if exists account_manager_id, drop column if exists real_time_alerts_enabled;

-- VS-S1 ------------------------------------------------------------------------------------------------------------
create index if not exists notifications_created_idx on public.notifications (created_at);
create index if not exists lead_alerts_created_idx on admin.lead_alerts (created_at);
create index if not exists lead_alert_runs_ran_idx on admin.lead_alert_runs (ran_at);

create or replace function pg_temp.patch(p_fn text, p_old text, p_new text)
returns void
language plpgsql
as $$
declare
  d text := replace(pg_get_functiondef(p_fn::regprocedure), E'\r', '');
begin
  if (length(d) - length(replace(d, p_old, ''))) / length(p_old) <> 1 then
    raise exception 'subs_review_leftovers: the text to patch in % is not there exactly once', p_fn;
  end if;
  execute replace(d, p_old, p_new);
end
$$;

select pg_temp.patch('admin.engagement_retention_run(integer)',
  '  return jsonb_build_object(''rolled_days'', v_rolled, ''rolled_through'', v_through,',
  '  -- Notices: read ones after 180 days, any after a year; lead alerts and their runs after 180 days (Mitra, 2026-12-05,
  -- "180 days / 1 year"; VS-S1, 20261205170000). A requirement closes within days, so no alert is sent twice.
  delete from public.notifications n
   where n.id in (select x.id from public.notifications x
                   where x.created_at < now() - interval ''1 year''
                      or (x.read and x.created_at < now() - interval ''180 days'')
                   limit 50000);
  delete from admin.lead_alerts a
   where a.id in (select x.id from admin.lead_alerts x where x.created_at < now() - interval ''180 days'' limit 50000);
  delete from admin.lead_alert_runs r
   where r.rfq_id in (select x.rfq_id from admin.lead_alert_runs x where x.ran_at < now() - interval ''180 days'' limit 50000);
  return jsonb_build_object(''rolled_days'', v_rolled, ''rolled_through'', v_through,');

-- Self-check ------------------------------------------------------------------------------------------------------
do $check$
begin
  if has_function_privilege('anon', 'public.category_for_import(text)', 'execute')
     or has_function_privilege('authenticated', 'public.category_for_import(text)', 'execute')
     or has_function_privilege('authenticated', 'public.import_products(jsonb,text,boolean)', 'execute') then
    raise exception 'subs_review_leftovers: bulk import is still open to browsers';
  end if;
  if exists (select 1 from public.feature_flags where key = 'bulk_import' and enabled) then
    raise exception 'subs_review_leftovers: the bulk_import switch is still on';
  end if;
  if exists (select 1 from pg_proc where proname in ('enforce_lead_cap', 'lead_cap_used', 'next_invoice_number'))
     or exists (select 1 from pg_trigger where tgname = 'trg_quotes_lead_cap')
     or exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'vendor_subscriptions'
                 and column_name in ('account_manager_id', 'real_time_alerts_enabled')) then
    raise exception 'subs_review_leftovers: an unused piece is still there';
  end if;
  if position('public.notifications' in (select prosrc from pg_proc where oid = 'admin.engagement_retention_run(integer)'::regprocedure)) = 0
     or position('admin.lead_alerts' in (select prosrc from pg_proc where oid = 'admin.engagement_retention_run(integer)'::regprocedure)) = 0 then
    raise exception 'subs_review_leftovers: the retention patch is missing';
  end if;
end
$check$;
