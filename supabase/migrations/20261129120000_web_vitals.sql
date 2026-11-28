-- Real visitors' page speed (performance audit 2026-11-29, R-3; speed plan 0.4 / D-4 "own table"; Mitra, 2026-11-29:
-- "start with the big gain, low risk list items").
--
-- Every speed figure so far came from one test machine. The buyer app now measures each page load in the visitor's
-- browser (LCP, INP, CLS, FCP, TTFB, through the web-vitals library, loaded after the page) and sends one row when the
-- tab is hidden, to the site's own /api/web-vitals, which passes it here with the public key.
--
-- What a row holds, and nothing more: the route PATTERN (`/product/:id`, never an id, query or full URL), the UI
-- language, signed in or not, phone/tablet/desktop, a coarse device tier, the connection type, how the page was
-- reached, the build, and the five numbers. No account id, session id, IP or user agent: a row can't be tied to a
-- person. Same spirit as csp_report_ingest().
--
--   admin.web_vitals                        the rows (no browser role can read or write the table)
--   public.web_vitals_ingest(p_rows jsonb)  insert-only, up to 20 rows a call, each row checked; a row that fails a
--                                           check is skipped; at most 2,000 rows a minute site-wide, so a script
--                                           can't fill the table
--   public.admin_web_vitals_summary(days)   p75 per route, form factor and metric, for super_admin and vendor_ops
--                                           (the System Health roles)
--   web-vitals-prune (daily, 03:27 UTC)     deletes rows older than 90 days

begin;

create table if not exists admin.web_vitals (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  route text not null,
  lang text not null,
  side text not null,
  form text not null,
  tier text,
  conn text,
  nav text,
  build text,
  lcp integer,
  inp integer,
  cls numeric(7, 4),
  fcp integer,
  ttfb integer
);
comment on table admin.web_vitals is
  'Real visitors'' page speed, one row per page load (performance audit 2026-11-29 R-3). Written only by public.web_vitals_ingest(); no person is identifiable from a row. Pruned after 90 days by the web-vitals-prune job.';
create index if not exists web_vitals_at_idx on admin.web_vitals (at);
alter table admin.web_vitals enable row level security;
revoke all on admin.web_vitals from public, anon, authenticated;

create or replace function public.web_vitals_ingest(p_rows jsonb)
 returns integer
 language plpgsql
 volatile security definer
 set search_path to ''
as $function$
declare
  r jsonb;
  v_n integer := 0;
  v_recent integer;
  v_lcp integer; v_inp integer; v_fcp integer; v_ttfb integer; v_cls numeric;
  v_ok boolean;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    return 0;
  end if;
  -- Site-wide ceiling: telemetry, so dropping beyond it is the right answer.
  select count(*) into v_recent from admin.web_vitals where at > now() - interval '1 minute';
  if v_recent >= 2000 then
    return 0;
  end if;

  for r in select e from jsonb_array_elements(p_rows) with ordinality as t(e, n) where n <= 20 loop
    begin
      if jsonb_typeof(r) <> 'object' then continue; end if;
      v_ok :=
            coalesce(r->>'route', '') ~ '^(/([a-z_-]+|:[a-zA-Z]+))*/?$|^\(other\)$'  -- no digits: an id never passes
        and length(r->>'route') between 1 and 80
        and coalesce(r->>'lang', '') in ('en', 'hi', 'gu')
        and coalesce(r->>'side', '') in ('anon', 'signed_in')
        and coalesce(r->>'form', '') in ('phone', 'tablet', 'desktop')
        and (r->>'tier' is null or r->>'tier' in ('low', 'mid', 'high'))
        and (r->>'conn' is null or r->>'conn' in ('slow-2g', '2g', '3g', '4g'))
        and (r->>'nav' is null or r->>'nav' in ('navigate', 'reload', 'back-forward', 'back-forward-cache', 'prerender', 'restore'))
        and (r->>'build' is null or r->>'build' ~ '^[A-Za-z0-9_-]{1,40}$');
      if not v_ok then continue; end if;

      v_lcp  := case when jsonb_typeof(r->'lcp')  = 'number' and (r->>'lcp')::numeric  between 0 and 120000 then round((r->>'lcp')::numeric)  end;
      v_inp  := case when jsonb_typeof(r->'inp')  = 'number' and (r->>'inp')::numeric  between 0 and 60000  then round((r->>'inp')::numeric)  end;
      v_fcp  := case when jsonb_typeof(r->'fcp')  = 'number' and (r->>'fcp')::numeric  between 0 and 120000 then round((r->>'fcp')::numeric)  end;
      v_ttfb := case when jsonb_typeof(r->'ttfb') = 'number' and (r->>'ttfb')::numeric between 0 and 120000 then round((r->>'ttfb')::numeric) end;
      v_cls  := case when jsonb_typeof(r->'cls')  = 'number' and (r->>'cls')::numeric  between 0 and 100    then round((r->>'cls')::numeric, 4) end;
      if v_lcp is null and v_inp is null and v_fcp is null and v_ttfb is null and v_cls is null then continue; end if;

      insert into admin.web_vitals (route, lang, side, form, tier, conn, nav, build, lcp, inp, cls, fcp, ttfb)
      values (r->>'route', r->>'lang', r->>'side', r->>'form', r->>'tier', r->>'conn', r->>'nav', r->>'build',
              v_lcp, v_inp, v_cls, v_fcp, v_ttfb);
      v_n := v_n + 1;
    exception when others then
      continue; -- one bad row never fails the rest
    end;
  end loop;
  return v_n;
end
$function$;
revoke all on function public.web_vitals_ingest(jsonb) from public;
grant execute on function public.web_vitals_ingest(jsonb) to anon, authenticated, service_role;

-- p75 per route, form factor and metric over the last p_days (1–90), routes with at least one sample.
create or replace function public.admin_web_vitals_summary(p_days integer default 7)
 returns table (route text, form text, metric text, samples bigint, p75 numeric)
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
begin
  if not coalesce(public.is_admin() and public.admin_role() in ('super_admin', 'vendor_ops'), false) then
    raise exception 'not authorized: page speed requires the super_admin or vendor_ops role' using errcode = '42501';
  end if;
  return query
    select w.route, w.form, m.metric, count(*)::bigint,
           round(percentile_cont(0.75) within group (order by m.v)::numeric, case when m.metric = 'cls' then 3 else 0 end)
      from admin.web_vitals w
      cross join lateral (values ('lcp', w.lcp::numeric), ('inp', w.inp::numeric), ('cls', w.cls),
                                 ('fcp', w.fcp::numeric), ('ttfb', w.ttfb::numeric)) as m(metric, v)
     where w.at > now() - make_interval(days => least(greatest(coalesce(p_days, 7), 1), 90))
       and m.v is not null
     group by w.route, w.form, m.metric
     order by count(*) desc, w.route, w.form, m.metric;
end
$function$;
revoke all on function public.admin_web_vitals_summary(integer) from public, anon;
grant execute on function public.admin_web_vitals_summary(integer) to authenticated;

select cron.unschedule('web-vitals-prune') where exists (select 1 from cron.job where jobname = 'web-vitals-prune');
select cron.schedule('web-vitals-prune', '27 3 * * *',
  $job$delete from admin.web_vitals where at < now() - interval '90 days'$job$);

-- Self-check, rolled back by the savepoint: a good row goes in, bad ones don't, browsers can't read the table or the
-- summary without a role, and the job exists.
do $check$
declare
  v integer;
begin
  if has_table_privilege('anon', 'admin.web_vitals', 'select') or has_table_privilege('authenticated', 'admin.web_vitals', 'select') then
    raise exception 'web vitals: a browser role can read the table';
  end if;
  if has_function_privilege('anon', 'public.admin_web_vitals_summary(integer)', 'execute') then
    raise exception 'web vitals: anon can call the summary';
  end if;
  if not exists (select 1 from cron.job where jobname = 'web-vitals-prune') then
    raise exception 'web vitals: prune job missing';
  end if;
  v := public.web_vitals_ingest(jsonb_build_array(
    jsonb_build_object('route', '/product/:id', 'lang', 'hi', 'side', 'anon', 'form', 'phone', 'tier', 'mid', 'conn', '4g',
                       'nav', 'navigate', 'build', 'index-Abc_12', 'lcp', 3456.7, 'inp', 120, 'cls', 0.0123, 'fcp', 1800, 'ttfb', 420),
    jsonb_build_object('route', '/product/ffe46099-1234', 'lang', 'en', 'side', 'anon', 'form', 'phone', 'lcp', 1),   -- id in route
    jsonb_build_object('route', '/search?q=x', 'lang', 'en', 'side', 'anon', 'form', 'phone', 'lcp', 1),               -- query
    jsonb_build_object('route', '/terms', 'lang', 'fr', 'side', 'anon', 'form', 'phone', 'lcp', 1),                    -- language
    jsonb_build_object('route', '/terms', 'lang', 'en', 'side', 'anon', 'form', 'phone', 'lcp', 'slow'),               -- no number
    jsonb_build_object('route', '/terms', 'lang', 'en', 'side', 'anon', 'form', 'phone', 'lcp', 9999999),              -- out of range
    '"not an object"'::jsonb));
  if v <> 1 then
    raise exception 'web vitals: expected exactly 1 accepted row, got %', v;
  end if;
  delete from admin.web_vitals where build = 'index-Abc_12';
end
$check$;

commit;
