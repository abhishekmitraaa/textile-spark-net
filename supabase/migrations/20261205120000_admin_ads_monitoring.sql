-- Cosora-Admin › Ads › Monitoring is counted in the database (Cosora-Admin review 2026-12-04, AR2-M3; Mitra,
-- 2026-12-05: "fix the medium ones too").
--
-- The tab downloaded every advertisement and every paid ad order (1,000 rows a request until done) and added them up
-- in the browser. That grows with every campaign ever run. admin_ads_monitoring() returns the same figures:
--   * booked today / this month (India time; status paid; live or free money, or no mode recorded, as before; the
--     clock is paid_at, else created_at, the same as Reports);
--   * all-time impressions, clicks and active campaigns;
--   * the per-seller click-through leaderboard (measured sellers by CTR, then unmeasured ones), its first 100 rows;
--   * live campaigns with both dates, the least-run first, the first 100;
--   * campaigns worth a look (at least 200 impressions and no clicks, or a CTR under 0.1%), the 100 most served;
-- with the full counts of each list, so the page can say when it shows only part of one. The thresholds are the
-- page's (FLAG_MIN_IMPRESSIONS, FLAG_LOW_CTR in Cosora-Admin src/lib/adsAnalytics.ts): change them together.
-- Readable by the roles that read advertisements and ad_orders on the Ads page: super_admin, ads_moderator, support.

create or replace function public.admin_ads_monitoring()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_day_from timestamptz := ((now() at time zone 'Asia/Kolkata')::date::timestamp at time zone 'Asia/Kolkata');
  v_month_from timestamptz := (date_trunc('month', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata');
  v_result jsonb;
begin
  if not coalesce(public.is_admin() and public.admin_role() in ('super_admin', 'ads_moderator', 'support'), false) then
    raise exception 'not authorized: ads monitoring is for super admins, ads moderators and support' using errcode = '42501';
  end if;

  with ads as (
    select a.id, a.title, a.status, a.vendor_id, a.placement, a.daily_budget, a.starts_at, a.ends_at,
           coalesce(a.impressions, 0)::bigint as impressions, coalesce(a.clicks, 0)::bigint as clicks,
           (coalesce(a.impressions, 0) >= 200
             and (coalesce(a.clicks, 0) = 0 or coalesce(a.clicks, 0)::numeric / a.impressions < 0.001)) as flagged
      from public.advertisements a
  ), booked as (
    select coalesce(o.paid_at, o.created_at) as at, o.amount::numeric / 100 as rupees
      from public.ad_orders o
     where o.status = 'paid'
       and (o.payment_mode is null or o.payment_mode in ('live', 'free'))
       and coalesce(o.paid_at, o.created_at) >= v_month_from
  ), by_vendor as (
    select ads.vendor_id, count(*) as campaigns, count(*) filter (where ads.status = 'active') as active_campaigns,
           sum(ads.impressions) as impressions, sum(ads.clicks) as clicks, count(*) filter (where ads.flagged) as flagged
      from ads group by ads.vendor_id
  ), running as (
    select ads.* from ads
     where ads.status = 'active' and ads.starts_at is not null and ads.ends_at is not null and ads.ends_at > ads.starts_at
  )
  select jsonb_build_object(
    'generated_at', now(),
    'booked_today_rupees', (select coalesce(sum(b.rupees), 0) from booked b where b.at >= v_day_from),
    'booked_month_rupees', (select coalesce(sum(b.rupees), 0) from booked b),
    'impressions', (select coalesce(sum(ads.impressions), 0) from ads),
    'clicks', (select coalesce(sum(ads.clicks), 0) from ads),
    'active_campaigns', (select count(*) from ads where ads.status = 'active'),
    'leaderboard_total', (select count(*) from by_vendor),
    'leaderboard', (select coalesce(jsonb_agg(x.j order by x.unmeasured, x.ctr desc nulls last, x.impressions desc), '[]'::jsonb)
                      from (select v.impressions = 0 as unmeasured,
                                   case when v.impressions > 0 then v.clicks::numeric / v.impressions end as ctr,
                                   v.impressions,
                                   jsonb_build_object('vendor_id', v.vendor_id, 'brand_name', vp.brand_name, 'city', vp.city,
                                                      'campaigns', v.campaigns, 'active_campaigns', v.active_campaigns,
                                                      'impressions', v.impressions, 'clicks', v.clicks, 'flagged', v.flagged) as j
                              from by_vendor v left join public.vendor_profiles vp on vp.id = v.vendor_id
                             order by v.impressions = 0, case when v.impressions > 0 then v.clicks::numeric / v.impressions end desc nulls last, v.impressions desc
                             limit 100) x),
    'running_total', (select count(*) from running),
    'running', (select coalesce(jsonb_agg(x.j order by x.fraction), '[]'::jsonb)
                  from (select least(1, greatest(0, extract(epoch from now() - r.starts_at) / extract(epoch from r.ends_at - r.starts_at))) as fraction,
                               jsonb_build_object('id', r.id, 'title', r.title, 'placement', r.placement, 'brand_name', vp.brand_name,
                                                  'daily_budget', r.daily_budget, 'starts_at', r.starts_at, 'ends_at', r.ends_at) as j
                          from running r left join public.vendor_profiles vp on vp.id = r.vendor_id
                         order by 1
                         limit 100) x),
    'flagged_total', (select count(*) from ads where ads.flagged),
    'flagged', (select coalesce(jsonb_agg(x.j order by x.impressions desc), '[]'::jsonb)
                  from (select f.impressions,
                               jsonb_build_object('id', f.id, 'title', f.title, 'status', f.status, 'brand_name', vp.brand_name,
                                                  'impressions', f.impressions, 'clicks', f.clicks) as j
                          from ads f left join public.vendor_profiles vp on vp.id = f.vendor_id
                         where f.flagged
                         order by f.impressions desc
                         limit 100) x)
  ) into v_result;
  return v_result;
end
$$;

revoke all on function public.admin_ads_monitoring() from public, anon;
grant execute on function public.admin_ads_monitoring() to authenticated;

-- Self-check: browsers that aren't staff are refused inside the function, and visitors can't call it at all.
do $check$
begin
  if has_function_privilege('anon', 'public.admin_ads_monitoring()', 'execute') then
    raise exception 'admin_ads_monitoring: visitors must not call it';
  end if;
  if not exists (select 1 from pg_proc where proname = 'admin_ads_monitoring' and prosecdef) then
    raise exception 'admin_ads_monitoring: missing';
  end if;
end
$check$;
