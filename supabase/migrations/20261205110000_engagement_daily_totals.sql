-- engagement_events keeps 90 days; older days live on as daily totals, and Seller Analytics reads one summary
-- (Cosora-Admin review 2026-12-04, AR2-H2; Mitra, 2026-12-05: "90 days + daily totals").
--
-- engagement_events had no retention: every view, search impression and click stayed forever (about 520 bytes a row
-- with its 8 indexes). At the 10,000-concurrent-user target that fills the database within hours. Seller Analytics
-- offers 7 / 30 / 90 days / 1 year and used to download the raw rows (vendor_engagement_events, newest 10,000, and the
-- API returns at most 1,000 rows a call) to count them in the browser.
--
-- Now:
--   * admin.engagement_daily: per seller, India day, event type, source, button and search term: events and signed-out
--     events. A search term is kept only when at least 3 different signed-in visitors (not the seller, not Cosora staff)
--     used it that day, else it is "Other searches" (''): the 3-person floor of SH-077, applied per day.
--   * admin.engagement_daily_reach: per seller and day, how many different visitors viewed a listing.
--   * admin.engagement_retention_run(), job `engagement-retention` (21:45 UTC = 03:15 India time): rolls up every
--     finished India day not yet rolled up, then deletes raw events before the 90-day window, 5,000 at a time, and only
--     for days already rolled up.
--   * public.vendor_engagement_summary(p_days): the seller's own figures for the last p_days India days (1-365), counted
--     in the database: inside the 90-day window from raw events (exact, as before), older days from the totals. Past
--     90 days "visitors" adds up each day's visitors (`visitors_include_daily_totals`), and the page says so.
--
-- Other readers stay inside 90 days: Live Activity (24 hours), trending searches (30), the seller's buyer geography
-- (the app asks for at most 90), the ads invalid-traffic queue (7 by default; no page calls it).
-- vendor_engagement_events() is left as it was; the app no longer calls it.

create or replace function admin.engagement_raw_days()
returns integer language sql immutable set search_path = '' as $$ select 90 $$;

create table if not exists admin.engagement_daily (
  vendor_id uuid not null,
  day date not null,
  event_type text not null,
  source text not null default '',
  cta_name text not null default '',
  term text not null default '',
  events integer not null check (events >= 0),
  signed_out_events integer not null default 0 check (signed_out_events >= 0),
  primary key (vendor_id, day, event_type, source, cta_name, term)
);

create table if not exists admin.engagement_daily_reach (
  vendor_id uuid not null,
  day date not null,
  product_view_visitors integer not null check (product_view_visitors >= 0),
  primary key (vendor_id, day)
);

create table if not exists admin.engagement_retention_state (
  id boolean primary key default true check (id),
  rolled_through date,
  last_run_at timestamptz,
  last_deleted bigint not null default 0
);
insert into admin.engagement_retention_state (id) values (true) on conflict (id) do nothing;

alter table admin.engagement_daily enable row level security;
alter table admin.engagement_daily_reach enable row level security;
alter table admin.engagement_retention_state enable row level security;
revoke all on admin.engagement_daily, admin.engagement_daily_reach, admin.engagement_retention_state
  from public, anon, authenticated;

-- One India day's totals, replacing any already there (safe to run again).
create or replace function admin.engagement_rollup_day(p_day date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from timestamptz := (p_day::timestamp at time zone 'Asia/Kolkata');
  v_to   timestamptz := ((p_day + 1)::timestamp at time zone 'Asia/Kolkata');
begin
  delete from admin.engagement_daily d where d.day = p_day;
  delete from admin.engagement_daily_reach r where r.day = p_day;

  insert into admin.engagement_daily (vendor_id, day, event_type, source, cta_name, term, events, signed_out_events)
  with ev as (
    select e.vendor_id, e.event_type, coalesce(e.source, '') as source, coalesce(e.cta_name, '') as cta_name,
           e.viewer_id,
           nullif(lower(btrim(regexp_replace(coalesce(e.query_text, ''), '\s+', ' ', 'g'))), '') as term
      from public.engagement_events e
     where e.created_at >= v_from and e.created_at < v_to and e.vendor_id is not null
  ), shown as (
    select ev.vendor_id, ev.term
      from ev
     where ev.term is not null
       and ev.event_type in ('search_impression', 'search_click')
       and ev.viewer_id is not null
       and ev.viewer_id <> ev.vendor_id
       and not exists (select 1 from admin.admin_users u where u.id = ev.viewer_id and u.is_active)
     group by ev.vendor_id, ev.term
    having count(distinct ev.viewer_id) >= 3
  )
  select ev.vendor_id, p_day, ev.event_type, ev.source, ev.cta_name,
         case when ev.event_type in ('search_impression', 'search_click') and s.term is not null then ev.term else '' end,
         count(*), count(*) filter (where ev.viewer_id is null)
    from ev
    left join shown s on s.vendor_id = ev.vendor_id and s.term = ev.term
   group by 1, 3, 4, 5, 6;

  insert into admin.engagement_daily_reach (vendor_id, day, product_view_visitors)
  select e.vendor_id, p_day,
         count(distinct coalesce('u:' || e.viewer_id::text, 's:' || e.session_id, 'e:' || e.id::text))
    from public.engagement_events e
   where e.created_at >= v_from and e.created_at < v_to
     and e.vendor_id is not null and e.event_type = 'product_view'
   group by e.vendor_id;
end
$$;

-- Roll up every finished day, then trim raw events before the window (only days already rolled up).
create or replace function admin.engagement_retention_run(p_max_batches integer default 200)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_raw_from date := (now() at time zone 'Asia/Kolkata')::date - (admin.engagement_raw_days() - 1);
  v_through date;
  v_day date;
  v_cutoff timestamptz;
  v_rolled integer := 0;
  v_n bigint;
  v_deleted bigint := 0;
  v_batches integer := 0;
begin
  if not pg_try_advisory_xact_lock(hashtext('admin.engagement_retention_run')) then
    return jsonb_build_object('skipped', 'already running');
  end if;

  select s.rolled_through into v_through from admin.engagement_retention_state s where s.id;
  v_day := coalesce(v_through + 1,
                    (select (min(e.created_at) at time zone 'Asia/Kolkata')::date from public.engagement_events e));
  while v_day is not null and v_day < v_today loop
    perform admin.engagement_rollup_day(v_day);
    v_through := v_day;
    v_rolled := v_rolled + 1;
    v_day := v_day + 1;
  end loop;
  update admin.engagement_retention_state s set rolled_through = v_through where s.id;

  -- Raw rows go only when their day is before the window AND already rolled up.
  v_cutoff := (least(v_raw_from, coalesce(v_through + 1, v_raw_from))::timestamp at time zone 'Asia/Kolkata');
  while v_batches < greatest(coalesce(p_max_batches, 0), 0) loop
    delete from public.engagement_events e
     where e.id in (select x.id from public.engagement_events x
                     where x.created_at < v_cutoff
                     order by x.created_at
                     limit 5000);
    get diagnostics v_n = row_count;
    v_deleted := v_deleted + v_n;
    v_batches := v_batches + 1;
    exit when v_n < 5000;
  end loop;

  update admin.engagement_retention_state s
     set last_run_at = now(), last_deleted = v_deleted
   where s.id;
  return jsonb_build_object('rolled_days', v_rolled, 'rolled_through', v_through,
                            'deleted', v_deleted, 'cutoff', v_cutoff);
  -- A failure raises and rolls the whole run back; the job's failed run shows in System Health's job list.
end
$$;

revoke all on function admin.engagement_rollup_day(date) from public, anon, authenticated;
revoke all on function admin.engagement_retention_run(integer) from public, anon, authenticated;

-- The signed-in seller's own figures for the last p_days India days, counted here.
create or replace function public.vendor_engagement_summary(p_days integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_days integer := least(greatest(coalesce(p_days, 30), 1), 365);
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_since date;
  v_raw_from date;
  v_raw_start timestamptz;
  v_result jsonb;
begin
  if v_uid is null then
    raise exception 'Sign in to see your analytics.' using errcode = '42501';
  end if;
  v_since := v_today - (v_days - 1);
  v_raw_from := greatest(v_since, v_today - (admin.engagement_raw_days() - 1));
  v_raw_start := (v_raw_from::timestamp at time zone 'Asia/Kolkata');

  with raw as (
    select e.id, e.event_type, coalesce(e.source, '') as source, coalesce(e.cta_name, '') as cta_name,
           e.viewer_id, e.session_id,
           (e.created_at at time zone 'Asia/Kolkata')::date as day,
           nullif(lower(btrim(regexp_replace(coalesce(e.query_text, ''), '\s+', ' ', 'g'))), '') as term
      from public.engagement_events e
     where e.vendor_id = v_uid and e.created_at >= v_raw_start
  ), shown as (
    -- SH-077: a typed term shows only once 3 different signed-in visitors (not the seller, not staff) used it.
    select r.term
      from raw r
     where r.term is not null
       and r.event_type in ('search_impression', 'search_click')
       and r.viewer_id is not null
       and r.viewer_id <> v_uid
       and not exists (select 1 from admin.admin_users u where u.id = r.viewer_id and u.is_active)
     group by r.term
    having count(distinct r.viewer_id) >= 3
  ), rows_all as (
    select r.day, r.event_type, r.source, r.cta_name,
           case when r.event_type in ('search_impression', 'search_click') and r.term in (select term from shown)
                then r.term else '' end as term,
           count(*)::bigint as events,
           (count(*) filter (where r.viewer_id is null))::bigint as signed_out
      from raw r
     group by 1, 2, 3, 4, 5
    union all
    select d.day, d.event_type, d.source, d.cta_name, d.term, d.events::bigint, d.signed_out_events::bigint
      from admin.engagement_daily d
     where d.vendor_id = v_uid and d.day >= v_since and d.day < v_raw_from
  )
  select jsonb_build_object(
    'days', v_days,
    'since', v_since,
    'raw_from', v_raw_from,
    'visitors_include_daily_totals', v_since < v_raw_from,
    'daily', (select coalesce(jsonb_agg(jsonb_build_object('date', x.day, 'views', x.views, 'ad_clicks', x.clicks)
                                        order by x.day), '[]'::jsonb)
                from (select a.day,
                             coalesce(sum(a.events) filter (where a.event_type in ('product_view', 'profile_view')), 0) as views,
                             coalesce(sum(a.events) filter (where a.event_type = 'ad_click'), 0) as clicks
                        from rows_all a group by a.day) x),
    'sources', (select coalesce(jsonb_agg(jsonb_build_object('source', nullif(x.source, ''), 'count', x.n)
                                          order by x.n desc), '[]'::jsonb)
                  from (select a.source, sum(a.events) as n from rows_all a
                         where a.event_type in ('product_view', 'profile_view') group by a.source) x),
    'product_views', (select coalesce(sum(a.events), 0) from rows_all a where a.event_type = 'product_view'),
    'signed_out_views', (select coalesce(sum(a.signed_out), 0) from rows_all a where a.event_type = 'product_view'),
    'visitors', (select count(distinct coalesce('u:' || r.viewer_id::text, 's:' || r.session_id, 'e:' || r.id::text))
                   from raw r where r.event_type = 'product_view')
                + (select coalesce(sum(t.product_view_visitors), 0) from admin.engagement_daily_reach t
                    where t.vendor_id = v_uid and t.day >= v_since and t.day < v_raw_from),
    'queries', (select coalesce(jsonb_agg(jsonb_build_object('term', nullif(x.term, ''), 'impressions', x.imp,
                                                             'clicks', x.clk)), '[]'::jsonb)
                  from (select a.term,
                               coalesce(sum(a.events) filter (where a.event_type = 'search_impression'), 0) as imp,
                               coalesce(sum(a.events) filter (where a.event_type = 'search_click'), 0) as clk
                          from rows_all a where a.event_type in ('search_impression', 'search_click')
                         group by a.term) x),
    'ad', jsonb_build_object(
      'profile_views', (select coalesce(sum(a.events), 0) from rows_all a where a.source = 'ad' and a.event_type = 'profile_view'),
      'product_views', (select coalesce(sum(a.events), 0) from rows_all a where a.source = 'ad' and a.event_type = 'product_view')),
    'ctas', (select coalesce(jsonb_agg(jsonb_build_object('name', x.cta_name, 'count', x.n) order by x.n desc), '[]'::jsonb)
               from (select a.cta_name, sum(a.events) as n from rows_all a
                      where a.event_type = 'cta_click' and a.cta_name <> '' group by a.cta_name) x)
  ) into v_result;
  return v_result;
end
$$;

revoke all on function public.vendor_engagement_summary(integer) from public, anon;
grant execute on function public.vendor_engagement_summary(integer) to authenticated;

-- The nightly job. 21:45 UTC is 03:15 India time, after the India day it rolls up has ended.
select cron.unschedule(j.jobid) from cron.job j where j.jobname = 'engagement-retention';
select cron.schedule('engagement-retention', '45 21 * * *', $job$ select admin.engagement_retention_run(); $job$);

-- Totals for every finished day now (nothing is deleted here; the job trims from its first run).
select admin.engagement_retention_run(0);

-- Self-check: every finished day's raw events are in the totals, event for event and visitor for visitor.
do $check$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_raw bigint;
  v_tot bigint;
  v_raw_vis bigint;
  v_tot_vis bigint;
begin
  select count(*) into v_raw from public.engagement_events e
   where e.vendor_id is not null and e.created_at < (v_today::timestamp at time zone 'Asia/Kolkata');
  select coalesce(sum(d.events), 0) into v_tot from admin.engagement_daily d where d.day < v_today;
  if v_raw <> v_tot then
    raise exception 'engagement totals: % raw events before today, % in the totals', v_raw, v_tot;
  end if;
  select coalesce(sum(n), 0) into v_raw_vis from (
    select count(distinct coalesce('u:' || e.viewer_id::text, 's:' || e.session_id, 'e:' || e.id::text)) as n
      from public.engagement_events e
     where e.vendor_id is not null and e.event_type = 'product_view'
       and e.created_at < (v_today::timestamp at time zone 'Asia/Kolkata')
     group by e.vendor_id, (e.created_at at time zone 'Asia/Kolkata')::date) x;
  select coalesce(sum(t.product_view_visitors), 0) into v_tot_vis from admin.engagement_daily_reach t where t.day < v_today;
  if v_raw_vis <> v_tot_vis then
    raise exception 'engagement totals: % daily visitors in raw events, % in the totals', v_raw_vis, v_tot_vis;
  end if;
  if has_function_privilege('anon', 'public.vendor_engagement_summary(integer)', 'execute') then
    raise exception 'engagement totals: visitors must not call vendor_engagement_summary';
  end if;
  if not exists (select 1 from cron.job where jobname = 'engagement-retention') then
    raise exception 'engagement totals: the job is missing';
  end if;
end
$check$;
