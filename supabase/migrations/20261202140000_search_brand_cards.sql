-- The facts on a seller's card in the Brands tab of search results (2026-12-02;
-- documentation/buyer-five-fixes-plan-2026-12-02.md section 5).
--
-- The tab groups the matched listings by seller in the browser, which knows only a name, a place and those listings.
-- search_brand_cards() adds what the card shows beside them: the logo, the place, the year the seller joined, how many
-- listings are live, how many buyers follow, the reviews, and the parts the Trust Seal and the plan chip are read from
-- (src/lib/plan.ts). Everything it returns is public already, except the follower rows themselves (follows is own rows
-- only), so only their number leaves the function. Counts are counted here from real rows; the stored totals on
-- vendor_profiles are not read.
--
-- At most 48 sellers a call, one set-based pass over each table. The app calls it with a POST, so no id list is ever
-- put in a URL.

begin;

create or replace function public.search_brand_cards(p_ids uuid[])
returns table (
  vendor_id uuid, brand_name text, logo_url text, city text, state text, country_code text, member_since timestamptz,
  live_count integer, followers integer, review_count integer, review_avg numeric,
  is_verified boolean, plan_id text, plan_expires_at timestamptz, ad_verified_until timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  with ids as (
    select distinct u.id
      from (select x.id from unnest(p_ids) as x(id) limit 48) u
     where u.id is not null
  ),
  sellers as (
    select v.id, v.brand_name, v.logo_url, v.city, v.state, v.country_code, v.onboarding_complete, v.created_at,
           v.is_verified, v.plan_id, v.plan_expires_at, v.ad_verified_until
      from ids i
      join public.vendor_profiles v on v.id = i.id
      join public.profiles pr on pr.id = v.id
     where pr.account_status <> 'deleted'
  ),
  live as (
    select p.vendor_id, count(*)::integer as n
      from public.products p
     where p.status = 'live'
       and p.vendor_id in (select s.id from sellers s)
     group by p.vendor_id
  ),
  fans as (
    -- A seller following their own business isn't a follower (follows_count_sync's rule).
    select f.vendor_id, count(*)::integer as n
      from public.follows f
     where f.vendor_id in (select s.id from sellers s)
       and f.follower_id <> f.vendor_id
     group by f.vendor_id
  ),
  said as (
    select r.vendor_id, count(*)::integer as n, round(avg(r.rating), 1) as average
      from public.reviews r
     where r.vendor_id in (select s.id from sellers s)
     group by r.vendor_id
  )
  select s.id, s.brand_name, s.logo_url, s.city, s.state,
         -- Buyers are told a seller's country only once the seller is registered (registeredCountry()).
         case when s.onboarding_complete then s.country_code end,
         s.created_at,
         coalesce(l.n, 0), coalesce(f.n, 0), coalesce(r.n, 0), r.average,
         coalesce(s.is_verified, false), s.plan_id::text, s.plan_expires_at, s.ad_verified_until
    from sellers s
    left join live l on l.vendor_id = s.id
    left join fans f on f.vendor_id = s.id
    left join said r on r.vendor_id = s.id;
$$;

revoke all on function public.search_brand_cards(uuid[]) from public;
grant execute on function public.search_brand_cards(uuid[]) to anon, authenticated;

comment on function public.search_brand_cards(uuid[]) is
  'Public facts for the seller cards in search results'' Brands tab; at most 48 sellers a call (2026-12-02).';

-- Self-check.
do $check$
declare
  v_src text;
begin
  if exists (select 1 from public.search_brand_cards(array['00000000-0000-0000-0000-000000000000'::uuid])) then
    raise exception 'self-check: search_brand_cards answered for an unknown id';
  end if;
  select p.prosrc into v_src from pg_catalog.pg_proc p
   where p.oid = 'public.search_brand_cards(uuid[])'::regprocedure;
  if v_src ~ 'rating_avg|followers_count' then
    raise exception 'self-check: search_brand_cards reads a stored total';
  end if;
  if not has_function_privilege('anon', 'public.search_brand_cards(uuid[])', 'execute')
     or not has_function_privilege('authenticated', 'public.search_brand_cards(uuid[])', 'execute') then
    raise exception 'self-check: search_brand_cards is not callable by buyers';
  end if;
end
$check$;

commit;

notify pgrst, 'reload schema';
