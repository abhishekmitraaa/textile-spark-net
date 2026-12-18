-- At most 5 × its size of campaigns in one ad place, per group of categories (Mitra, 2026-12-18: per group, and 5 not 3; plan:
-- documentation/ad-rotation-personalised-plan-2026-12-18.md, stage 3). Turns (20261218100000) give every campaign its
-- share; this keeps the share from shrinking without end. The next campaign is approved with a later start, when there is
-- room for its whole run. Switch: ad_place_cap (by seller), off.
--
-- Counted: running and scheduled campaigns, per capped place and group. A paused campaign isn't counted and always
-- resumes (its days were paid for), so a place can be a little over. Types with no place in the app never wait.
-- Rollback: turn the switch off; scheduled campaigns start on their dates.

begin;

insert into public.feature_flags (key, description, enabled) values
  ('ad_place_cap', 'An ad place takes at most 5 times its size of campaigns in one group of categories; the next campaign starts when there is room, with all its days.', false)
on conflict (key) do nothing;

create or replace function admin.ad_cap_multiple()
returns integer language sql immutable set search_path to '' as $$ select 5 $$;

-- A campaign's categories: those its seller aimed at (a main one covers its sub-categories), else its listing's.
-- admin.ad_turns_refresh()'s rule.
create or replace function admin.ad_campaign_cats(p_targets jsonb, p_product uuid)
returns uuid[]
language sql
stable
set search_path to ''
as $function$
  select coalesce(
    (select array_agg(distinct s.id)
       from jsonb_array_elements_text(case when jsonb_typeof(p_targets) = 'array' then p_targets else '[]'::jsonb end) t(x)
       join public.categories c on c.id::text = t.x
       join public.categories s on s.id = c.id or s.parent_id = c.id),
    (select array[p.category_id] from public.products p where p.id = p_product and p.category_id is not null),
    '{}'::uuid[])
$function$;

-- The first moment from p_from on when every capped place of these types has room, in every group of these categories,
-- for the whole of p_for. p_ahead: how many of the same order go before it.
create or replace function admin.ad_next_start(
  p_types text[], p_cats uuid[], p_for interval, p_from timestamptz, p_exclude uuid, p_ahead integer)
returns timestamptz
language plpgsql
stable security definer
set search_path to ''
set plan_cache_mode to 'force_generic_plan'
as $function$
declare
  v_grps  text[];
  v_start timestamptz;
begin
  if not exists (select 1 from admin.ad_places p where p.capped and p.types && p_types) then return p_from; end if;
  select array_agg(distinct g.grp) into v_grps from admin.ad_category_groups g where g.category_id = any (p_cats);
  if v_grps is null then return p_from; end if;

  with near as materialized (   -- every category in those groups
    select o.category_id, o.grp from admin.ad_category_groups o where o.grp = any (v_grps)
  ), running as materialized (
    select a.id, a.target_categories, a.product_id, string_to_array(replace(coalesce(a.placement, ''), ' ', ''), ',') as types,
           greatest(coalesce(a.starts_at, p_from), p_from) as s, coalesce(a.ends_at, 'infinity') as e
      from public.advertisements a
     where a.status in ('active', 'scheduled') and a.id is distinct from p_exclude and (a.ends_at is null or a.ends_at > p_from)
       and exists (select 1 from admin.ad_places pl where pl.capped and pl.types && p_types
                                                     and pl.types && string_to_array(replace(coalesce(a.placement, ''), ' ', ''), ','))
  ), targeted as (
    select r.id, c.id as cat
      from running r
      cross join lateral jsonb_array_elements_text(
        case when jsonb_typeof(r.target_categories) = 'array' then r.target_categories else '[]'::jsonb end) t(x)
      join public.categories m on m.id::text = t.x
      join public.categories c on c.id = m.id or c.parent_id = m.id
  ), cats as (
    select t.id, t.cat from targeted t
    union
    select r.id, p.category_id from running r join public.products p on p.id = r.product_id
     where not exists (select 1 from targeted t where t.id = r.id)
  ), held as (
    -- One row per campaign, place and group it counts in.
    select distinct r.id, pl.id as place, g.grp, pl.size * admin.ad_cap_multiple() as cap, r.s, r.e
      from running r
      join cats c on c.id = r.id
      join near g on g.category_id = c.cat
      join admin.ad_places pl on pl.capped and pl.types && p_types and pl.types && r.types
  ), steps as (
    select h.place, h.grp, h.cap, v.at, sum(v.d) as d
      from held h cross join lateral (values (h.s, 1), (h.e, -1)) as v(at, d) group by 1, 2, 3, 4
  ), counted as (
    select t.*, sum(t.d) over w as n, lead(t.at) over w as until
      from steps t window w as (partition by t.place, t.grp order by t.at)
  ), full_from as (
    select c.at, coalesce(c.until, 'infinity') as until from counted c where c.n + p_ahead >= c.cap
  )
  select min(t.at) into v_start
    from (select p_from as at union select f.until from full_from f where f.until < 'infinity') t
   where not exists (select 1 from full_from f where f.at < t.at + p_for and f.until > t.at);
  return coalesce(v_start, p_from);  -- null only if everything in the way has no end: don't hold it back for ever
end
$function$;

-- Before paying: when each listing's campaign would start, null for "as soon as it is approved". An estimate: places are
-- given at approval. p_targets: the categories chosen in the builder, if any.
create or replace function public.ad_start_estimate(p_types text[], p_products uuid[], p_days integer, p_targets uuid[] default null)
returns table (product_id uuid, starts_at timestamptz)
language plpgsql
stable security definer
set search_path to ''
as $function$
declare
  v_vendor uuid;
begin
  if coalesce(cardinality(p_products), 0) = 0 or coalesce(cardinality(p_types), 0) = 0 then return; end if;
  select p.vendor_id into v_vendor from public.products p where p.id = p_products[1];
  if not coalesce(admin.feature_on_for('ad_place_cap', v_vendor), false) then return; end if;
  return query
  with asked as materialized (
    select x.id, x.n, admin.ad_campaign_cats(to_jsonb(p_targets), x.id) as cats from unnest(p_products[1:50]) with ordinality x(id, n)
  ), each as materialized (
    -- The listings of one order go in turn; those of the same category ask once, for the last of them.
    select a.cats, max(a.n) as n, array_agg(a.id) as ids from asked a group by 1
  )
  select i.id, nullif(e.at, now())
    from (select h.ids, admin.ad_next_start(p_types, h.cats, make_interval(days => least(greatest(coalesce(p_days, 1), 1), 365)),
                                            now(), null, (h.n - 1)::int) as at
            from each h limit 12) e
    cross join lateral unnest(e.ids) as i(id);
end
$function$;

-- Cosora-Admin, before approving: when this campaign would start, and what its seller was told at checkout.
create or replace function public.admin_ad_start(p_ad uuid)
returns table (starts_at timestamptz, told timestamptz)
language plpgsql
stable security definer
set search_path to ''
as $function$
begin
  if not public.ad_moderator() then
    raise exception 'not authorized: this requires the super_admin or ads_moderator role' using errcode = '42501';
  end if;
  return query
  select case when admin.feature_on_for('ad_place_cap', a.vendor_id) and a.starts_at is not null and a.ends_at is not null
              then nullif(admin.ad_next_start(string_to_array(replace(coalesce(a.placement, ''), ' ', ''), ','),
                                              admin.ad_campaign_cats(a.target_categories, a.product_id),
                                              a.ends_at - a.starts_at, greatest(now(), a.starts_at), a.id, 0), greatest(now(), a.starts_at)) end,
         (select (o.spec -> 'startsTold' ->> a.product_id::text)::timestamptz from public.ad_orders o where o.order_id = a.ad_order_id)
    from public.advertisements a where a.id = p_ad;
end
$function$;

-- approve_ad_campaign(): production's (2026-12-18, compared), with the cap added.
CREATE OR REPLACE FUNCTION public.approve_ad_campaign(p_ad_id uuid, p_note text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_cur text; v_target text; v_ad public.advertisements; s text; v_start timestamptz; v_full boolean := false;
begin
  if not public.ad_moderator() then
    raise exception 'not authorized: approving a campaign requires the super_admin or ads_moderator role'
      using errcode = '42501';
  end if;

  select * into v_ad from public.advertisements where id = p_ad_id for update;
  if v_ad.id is null then
    raise exception 'no advertisements row with id %', p_ad_id using errcode = 'P0002';
  end if;
  v_cur := v_ad.status;

  if v_cur <> 'pending_review' then
    raise exception 'campaign % is %, only a pending_review campaign can be approved', p_ad_id, v_cur
      using errcode = 'P0001';
  end if;

  -- The days that were paid for start now, not when the order was paid (SH-088): the time in review, and any time
  -- spent on "changes needed", is not the seller's to lose. A campaign booked to start later keeps its dates.
  if v_ad.starts_at is not null and v_ad.ends_at is not null and v_ad.starts_at <= now() then
    update public.advertisements
       set ends_at = now() + (ends_at - starts_at),
           starts_at = now()
     where id = p_ad_id;
    select * into v_ad from public.advertisements where id = p_ad_id;
  end if;

  -- A place holds so many campaigns per group of categories (2026-12-18, ad_place_cap): the next one starts when there
  -- is room for its whole run, its paid days intact. Decided here, at approval, so nobody is refused after paying. One
  -- approval at a time, or two would take the same last place.
  if admin.feature_on_for('ad_place_cap', v_ad.vendor_id) and v_ad.starts_at is not null and v_ad.ends_at is not null then
    perform pg_advisory_xact_lock(hashtextextended('cosora.ad_places', 0));
    v_start := admin.ad_next_start(string_to_array(replace(coalesce(v_ad.placement, ''), ' ', ''), ','),
                                   admin.ad_campaign_cats(v_ad.target_categories, v_ad.product_id),
                                   v_ad.ends_at - v_ad.starts_at, v_ad.starts_at, p_ad_id, 0);
    if v_start > v_ad.starts_at then
      v_full := true;
      update public.advertisements
         set ends_at = v_start + (ends_at - starts_at),
             starts_at = v_start
       where id = p_ad_id;
      select * into v_ad from public.advertisements where id = p_ad_id;
    end if;
  end if;

  v_target := public.ad_target_live_status(p_ad_id);
  if v_target = 'expired' then
    raise exception 'campaign % has already ended; approving it would publish nothing', p_ad_id
      using errcode = 'P0001';
  end if;

  perform public.ad_apply_decision(
    p_ad_id, v_target, 'approved', null, p_note, auth.uid(),
    case when v_target = 'scheduled'
         then 'Your campaign was approved and is scheduled'
         else 'Your campaign was approved and is now live' end,
    case when v_full
         then 'This place is full in your category for now. Your campaign starts on '
              || to_char(v_ad.starts_at at time zone 'Asia/Kolkata', 'FMDD Mon YYYY') || ', and you still get all your days.'
         else p_note end);

  -- The badge runs to the campaign's end as it now stands, from the day the campaign starts: a campaign booked to
  -- start later gets it from sweep_ad_schedules() when it goes live (AR2-L5, 2026-12-05). It used to be granted at
  -- approval, so the badge showed before the paid days began.
  if v_target = 'active' then
    foreach s in array public.ad_seal_sources(v_ad.placement) loop
      perform public.grant_ad_verification(
        v_ad.vendor_id, s, coalesce(v_ad.ends_at, now() + interval '30 days'));
    end loop;
  end if;

  return v_target;
end $function$;

revoke all on function admin.ad_cap_multiple(), admin.ad_campaign_cats(jsonb, uuid),
  admin.ad_next_start(text[], uuid[], interval, timestamptz, uuid, integer) from public, anon, authenticated;
revoke all on function public.ad_start_estimate(text[], uuid[], integer, uuid[]), public.admin_ad_start(uuid) from public, anon, authenticated;
grant execute on function public.ad_start_estimate(text[], uuid[], integer, uuid[]), public.admin_ad_start(uuid) to authenticated, service_role;

do $$
begin
  if has_function_privilege('anon', 'public.approve_ad_campaign(uuid,text)', 'execute') then
    raise exception 'self-check: a visitor could approve a campaign';
  end if;
  if has_function_privilege('anon', 'public.ad_start_estimate(text[],uuid[],integer,uuid[])', 'execute') then
    raise exception 'self-check: the start estimate is open to visitors';
  end if;
end $$;

commit;
