-- Vendor subscriptions review 2026-12-05: the database half of the Medium items
-- (documentation/subs-review-medium-plan-2026-12-05.md).
--
-- VS-M5 Signed-out callers could add featured impressions without limit (a new session id each call: 2,000 calls,
--       4,000 rows in 3 s), inflating a seller's "seen in Featured places", and nothing deleted old rows. A signed-out
--       caller now has a limit per network address (as log_engagement_event has), callers without Cloudflare's address
--       share one ceiling, and the daily engagement-retention job deletes impressions older than Visibility's longest
--       window (90 days).
-- VS-M7 get_vendor_plan() says when the plan in force is complimentary (a subscription_grants row for that
--       subscription, plan and end, the rule admin_subscription_kpis uses), so /subscription doesn't print a list price
--       the seller never pays.
--
-- Patched bodies were read on production and the local stack on 2026-12-05 and are identical (md5, CR stripped).

do $guard$
declare
  r record;
begin
  for r in
    select * from (values
      ('public.get_vendor_plan(uuid)', '7941f4083123be67f0b92710c7848e28'),
      ('public.log_featured_impressions(jsonb,text)', '48a55981e1f5ca71e8b94292c9f23ff1'),
      ('admin.engagement_retention_run(integer)', '5220d2ea8c50fefe7e522e2cd594fb20')) as t(fn, want)
  loop
    if (select md5(replace(p.prosrc, E'\r', '')) from pg_proc p where p.oid = r.fn::regprocedure) is distinct from r.want then
      raise exception 'subs_review_medium: % changed since 2026-12-05; re-read it before applying', r.fn;
    end if;
  end loop;
end
$guard$;

create or replace function pg_temp.patch(p_fn text, p_old text, p_new text)
returns void
language plpgsql
as $$
declare
  d text := replace(pg_get_functiondef(p_fn::regprocedure), E'\r', '');
begin
  if (length(d) - length(replace(d, p_old, ''))) / length(p_old) <> 1 then
    raise exception 'subs_review_medium: the text to patch in % is not there exactly once', p_fn;
  end if;
  execute replace(d, p_old, p_new);
end
$$;

-- VS-M7 -----------------------------------------------------------------------------------------------------------
select pg_temp.patch('public.get_vendor_plan(uuid)',
  '''scheduled_from'',          case when paid_active then e.scheduled_from end',
  '''scheduled_from'',          case when paid_active then e.scheduled_from end,
    -- A complimentary plan (VS-M7, 20261205160000): the same rule as admin_subscription_kpis.
    ''complimentary'',           paid_active and exists (select 1 from public.subscription_grants g
                                   where g.subscription_id = e.subscription_id and g.plan_id = e.plan_id
                                     and g.ends_at = e.raw_period_end)');

-- VS-M5 -----------------------------------------------------------------------------------------------------------
create or replace function public.log_featured_impressions(p_items jsonb, p_session text default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me      uuid := auth.uid();
  v_ses     text := left(nullif(btrim(coalesce(p_session, '')), ''), 100);
  v_n       integer := 0;
  v_ip      text;
  v_trusted boolean := false;
  v_net     inet;
  r         record;
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 20 then
    raise exception 'Up to 20 items.' using errcode = '22023';
  end if;
  if v_me is null and v_ses is null then
    return 0;
  end if;
  if not admin.feature_on_for('featured_listings', v_me) then
    return 0;
  end if;
  -- A signed-out caller is limited per network address (VS-M5, 20261205160000): a new session id per call used to add
  -- impressions without end. 120 calls (up to 20 items each) per 10 minutes per address is far past a person browsing
  -- category pages. The address is cf-connecting-ip, which Cloudflare sets; callers without it (only a forwarded-for
  -- they can choose) share one ceiling, as in log_engagement_event. Over it, nothing is recorded.
  if v_me is null then
    begin
      v_ip := nullif(btrim(current_setting('request.headers', true)::json ->> 'cf-connecting-ip'), '');
      v_trusted := v_ip is not null;
    exception when others then
      v_ip := null;
    end;
    begin
      v_net := v_ip::inet;
      if family(v_net) = 6 and v_net << '::ffff:0:0/96'::inet then
        v_ip := split_part(host(v_net), ':', 4);
      elsif family(v_net) = 6 then
        v_ip := host(network(set_masklen(v_net, 64))) || '/64';
      end if;
    exception when others then
      null;
    end;
    if not admin.engagement_rate_ok(case when v_trusted then 'feat:ip:' || left(v_ip, 64) else 'feat:untrusted' end,
                                    case when v_trusted then 120 else 2000 end, 600) then
      return 0;
    end if;
  end if;
  for r in
    select distinct (e ->> 'product_id')::uuid as product_id, e ->> 'placement' as placement
      from jsonb_array_elements(p_items) e
     where e ->> 'placement' in ('featured', 'spotlight')
       and (e ->> 'product_id') ~ '^[0-9a-fA-F-]{36}$'
  loop
    insert into public.featured_impressions (vendor_id, product_id, placement, viewer_id, session_id)
    select pr.vendor_id, pr.id, r.placement, v_me, v_ses
      from public.products pr
     where pr.id = r.product_id and pr.status = 'live'
       and admin.vendor_featured_tier(pr.vendor_id) >= case r.placement when 'spotlight' then 3 else 1 end
       and pr.vendor_id is distinct from v_me
       and not exists (select 1 from public.featured_impressions f
                        where f.product_id = r.product_id and f.placement = r.placement
                          and f.created_at > now() - interval '30 minutes'
                          and ((v_me is not null and f.viewer_id = v_me) or (v_me is null and f.session_id = v_ses)));
    if found then
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end
$$;

create index if not exists featured_impressions_created_idx on public.featured_impressions (created_at);

select pg_temp.patch('admin.engagement_retention_run(integer)',
  '  return jsonb_build_object(''rolled_days'', v_rolled, ''rolled_through'', v_through,',
  '  -- Featured impressions past Visibility''s longest window (90 days) go too (VS-M5, 20261205160000).
  delete from public.featured_impressions f
   where f.id in (select x.id from public.featured_impressions x
                   where x.created_at < now() - interval ''91 days'' limit 50000);
  return jsonb_build_object(''rolled_days'', v_rolled, ''rolled_through'', v_through,');

-- Self-check ------------------------------------------------------------------------------------------------------
do $check$
begin
  if position('complimentary' in (select prosrc from pg_proc where oid = 'public.get_vendor_plan(uuid)'::regprocedure)) = 0
     or position('feat:ip:' in (select prosrc from pg_proc where oid = 'public.log_featured_impressions(jsonb,text)'::regprocedure)) = 0
     or position('featured_impressions' in (select prosrc from pg_proc where oid = 'admin.engagement_retention_run(integer)'::regprocedure)) = 0 then
    raise exception 'subs_review_medium: a patch is missing';
  end if;
  if not has_function_privilege('anon', 'public.log_featured_impressions(jsonb,text)', 'execute')
     or has_function_privilege('anon', 'public.get_vendor_plan(uuid)', 'execute') then
    raise exception 'subs_review_medium: grants changed';
  end if;
end
$check$;
