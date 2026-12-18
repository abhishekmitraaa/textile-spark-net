-- Ads take turns, and a buyer gets the ones that match them (Mitra, 2026-12-18; plan:
-- documentation/ad-rotation-personalised-plan-2026-12-18.md, stage 1). Each place took the newest 8 or 12 running
-- campaigns, so once a place was full the rest of the sellers who had paid got no views at all.
--
-- Built for 10,000 people browsing at once. Nothing on a page view grows with the number of campaigns or of views:
--   * once a minute admin.ad_turns_refresh() works out, for every place and group of categories, whose turn it is
--     (admin.ad_turns). A page view reads its few groups by primary key, then checks only the ads it is about to show
--     against the live tables, so a paused or ended campaign is gone at once;
--   * a page's views arrive as one row (admin.ad_view_queue), folded into counts once a minute. They are no longer
--     written one by one to engagement_events, with a rate-limit row per seller that every visitor had to lock;
--   * signed-out visitors read ads_for_place() through the site's edge cache (api/public-data.ts).
--
-- Whose turn: the least shown first, by views in that place today and yesterday per day running, in doubling steps
-- (0, 1–2, 3–6, 7–14 …), random within a step. Doubling keeps the table still: a step changes a few times a day.
--
-- False views: ad ids are public, so someone could report thousands of views of a rival to push it back. The turn
-- counts views by 64 groups of viewers (admin.ad_view_buckets), each held to four times the middle group (at least 3).
-- One caller falls in one group, so it can move a campaign very little. advertisements.impressions still counts every
-- view (Mitra, 2026-11-18); only the turn uses the held count.
--
-- Two switches, both off: ad_rotation (the turns; off = exactly today's active_ads() / search_ads()) and ad_personalised
-- (the buyer's interests and activity; off = everyone is treated as a visitor). A buyer can also turn it off themself
-- (buyer_profiles.personalised_ads).
--
-- Rollback: turn ad_rotation off. Nothing is dropped; active_ads(), search_ads() and the old ad_impressions() stay.

begin;

insert into public.feature_flags (key, description, enabled) values
  ('ad_rotation', 'Ads take turns: each ad place shows its running campaigns least-shown first, and only those that match the page or the buyer. Off: the newest campaigns fill the place (as before 2026-12-18).', false),
  -- On from the start (Mitra, 2026-12-18: "turn the switch on and add this with the right wording to the privacy policy"),
  -- an exception to "a new switch ships off". It acts only once ad_rotation is on.
  ('ad_personalised', 'Ads are chosen by the buyer''s interests and what they viewed, saved and asked for on Cosora, unless the buyer turned personalised ads off. Needs ad_rotation. The Privacy Policy says so (PERSONALISED_ADS in src/data/privacyPolicy.ts): change both together.', true)
on conflict (key) do nothing;

-- ── The places ──────────────────────────────────────────────────────────────────────────────────────────────────────
-- The database's copy of src/lib/adSlots.ts (its live slots, and the product page's rail). scripts/ad-slot-map-check.mjs
-- compares the two. `capped`: the place counts towards the limit of campaigns per place (stage 3).
create table if not exists admin.ad_places (
  id     text primary key,
  types  text[] not null,
  size   integer not null check (size between 1 and 48),
  capped boolean not null default true
);
alter table admin.ad_places enable row level security;
insert into admin.ad_places (id, types, size, capped) values
  ('newArrivalsSponsored',   '{openListing}', 12, true),
  ('newArrivalsBrandPicks',  '{storePromotion,brandAd}', 8, true),
  ('trendsSponsored',        '{featuredProduct,wholesalerPick}', 12, true),
  ('saleSponsored',          '{openListing,featuredProduct}', 12, true),
  ('forYouSponsored',        '{openListing,featuredProduct}', 12, true),
  ('followingBrands',        '{storePromotion,brandAd}', 8, true),
  ('followingPopular',       '{openListing}', 8, true),
  ('searchSponsored',        '{searchListing,openListing}', 12, true),
  ('searchResultsSponsored', '{searchListing,featuredProduct}', 12, true),
  ('productPage',            '{openListing,featuredProduct,wholesalerPick,storePromotion,brandAd}', 10, false)
on conflict (id) do update set types = excluded.types, size = excluded.size, capped = excluded.capped;

-- ── Groups of categories ────────────────────────────────────────────────────────────────────────────────────────────
-- What "matches" means. A group is one of the interests a buyer picks at sign-up (pref_category_map: fabrics,
-- mens-clothing, packaging …). 49 sub-categories belong to no interest (169 of 282 live listings on 2026-12-18): the
-- clothing and footwear ones are placed below, for ads only; the rest are grouped by their main category ('c:<id>').
create table if not exists admin.ad_group_extras (
  category_id uuid not null references public.categories(id) on delete cascade,
  grp         text not null,
  primary key (category_id, grp)
);
alter table admin.ad_group_extras enable row level security;
insert into admin.ad_group_extras (category_id, grp)
select c.id, x.grp
  from (values
    ('Sarees', 'womens-clothing'), ('Lehengas', 'womens-clothing'), ('Petticoats', 'womens-clothing'),
    ('Bras', 'womens-clothing'), ('Briefs & Panties', 'womens-clothing'), ('Lingerie Sets', 'womens-clothing'),
    ('Shapewear', 'womens-clothing'), ('Nightwear & Loungewear', 'womens-clothing'), ('Women''s Footwear', 'womens-clothing'),
    ('Women''s Footwear', 'accessories'), ('Men''s Ethnic Wear', 'mens-clothing'), ('Men''s Innerwear', 'mens-clothing'),
    ('Men''s Footwear', 'mens-clothing'), ('Men''s Footwear', 'accessories'), ('Kids'' Footwear', 'kidswear'),
    ('Kids'' Footwear', 'accessories')) as x(name, grp)
  join public.categories c on c.name = x.name
  join public.categories m on m.id = c.parent_id and m.name = 'Apparel & Home Categories'
on conflict do nothing;

create or replace view admin.ad_category_groups as
  select m.category_id, m.pref_id as grp from public.pref_category_map m
  union
  select e.category_id, e.grp from admin.ad_group_extras e
  union all
  select c.id, 'c:' || coalesce(c.parent_id, c.id)::text
    from public.categories c
   where not exists (select 1 from public.pref_category_map m where m.category_id = c.id)
     and not exists (select 1 from admin.ad_group_extras e where e.category_id = c.id);

-- ── Views ───────────────────────────────────────────────────────────────────────────────────────────────────────────
-- One row per page's batch of views, folded and emptied every minute.
create table if not exists admin.ad_view_queue (
  id     bigint generated always as identity primary key,
  place  text,
  bucket smallint not null,
  ads    uuid[] not null,
  at     timestamptz not null default now()
);
-- Every view, by place and India day (kept 90 days): the seller's and Cosora's numbers.
create table if not exists admin.ad_place_views (
  ad_id uuid not null references public.advertisements(id) on delete cascade,
  place text not null,
  day   date not null,
  views integer not null default 0,
  primary key (ad_id, place, day)
);
-- The same views by group of viewers (kept 2 days): what the turn is counted from.
create table if not exists admin.ad_view_buckets (
  ad_id  uuid not null references public.advertisements(id) on delete cascade,
  place  text not null,
  day    date not null,
  bucket smallint not null,
  views  integer not null default 0,
  primary key (ad_id, place, day, bucket)
) with (fillfactor = 70);
-- Views per minute (kept 2 days): Live Activity's "ad impressions", which used to count engagement_events.
create table if not exists admin.ad_view_minutes (
  minute timestamptz primary key,
  views  integer not null default 0
);
alter table admin.ad_view_queue enable row level security;
alter table admin.ad_place_views enable row level security;
alter table admin.ad_view_buckets enable row level security;
alter table admin.ad_view_minutes enable row level security;
create index if not exists ad_place_views_day_idx on admin.ad_place_views (day);
create index if not exists ad_view_buckets_day_idx on admin.ad_view_buckets (day);

-- Which of the 64 groups of viewers the caller is in: their account, else their network address (Cloudflare's header
-- first; an IPv6 /64 is one caller, as in log_engagement_event()), else the browser session.
create or replace function admin.ad_viewer_bucket(p_session text)
returns smallint
language plpgsql
stable security definer
set search_path to ''
as $function$
declare
  v_key text := (select auth.uid())::text;
  v_ip  text;
  v_net inet;
begin
  if v_key is null then
    begin
      v_ip := coalesce(
        nullif(btrim(current_setting('request.headers', true)::json ->> 'cf-connecting-ip'), ''),
        nullif(btrim(split_part(coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), ',', 1)), ''));
      v_net := v_ip::inet;
      if family(v_net) = 6 and not v_net << '::ffff:0:0/96'::inet then
        v_ip := host(network(set_masklen(v_net, 64)));
      end if;
    exception when others then
      null;  -- no headers (a job), or not an address: keyed as given
    end;
    v_key := coalesce(v_ip, left(p_session, 64), 'none');
  end if;
  return (((hashtextextended(v_key, 0) % 64) + 64) % 64)::smallint;
end
$function$;

create or replace function public.ad_impressions(p_ads uuid[], p_place text, p_session text)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_ads uuid[];
begin
  if p_ads is null or cardinality(p_ads) = 0 then return; end if;
  if cardinality(p_ads) > 48 then
    raise exception 'Too many ads in one call' using errcode = '22023';
  end if;
  -- Every view of a running campaign counts, with no cap (Mitra, 2026-11-18); each campaign once per call.
  select array_agg(a.id) into v_ads from public.advertisements a where a.id = any (p_ads) and a.status = 'active';
  if v_ads is null then return; end if;
  insert into admin.ad_view_queue (place, bucket, ads)
  values ((select p.id from admin.ad_places p where p.id = p_place), admin.ad_viewer_bucket(p_session), v_ads);
end
$function$;

create or replace function admin.ad_impressions_fold()
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_rows integer;
  v_day  date := (now() at time zone 'Asia/Kolkata')::date;
begin
  -- One fold at a time.
  if not pg_try_advisory_xact_lock(hashtext('admin.ad_impressions_fold')) then
    return 0;
  end if;
  with taken as (
    -- From tabs still running the app before 2026-12-18: no place.
    delete from admin.ad_impression_queue q where q.id <= (select max(id) from admin.ad_impression_queue)
    returning q.ad_id
  ), batch as (
    delete from admin.ad_view_queue q where q.id <= (select max(id) from admin.ad_view_queue)
    returning q.place, q.bucket, q.ads, q.at
  ), seen as (
    select u.ad_id, b.place, b.bucket, count(*)::int as n
      from batch b cross join lateral unnest(b.ads) as u(ad_id)
     where exists (select 1 from public.advertisements a where a.id = u.ad_id)
     group by 1, 2, 3
  ), by_place as (
    insert into admin.ad_place_views as v (ad_id, place, day, views)
    select s.ad_id, s.place, v_day, sum(s.n)::int from seen s where s.place is not null group by 1, 2
    on conflict (ad_id, place, day) do update set views = v.views + excluded.views
  ), by_bucket as (
    insert into admin.ad_view_buckets as v (ad_id, place, day, bucket, views)
    select s.ad_id, s.place, v_day, s.bucket, s.n from seen s where s.place is not null
    on conflict (ad_id, place, day, bucket) do update set views = v.views + excluded.views
  ), by_minute as (
    insert into admin.ad_view_minutes as v (minute, views)
    select date_trunc('minute', b.at), sum(cardinality(b.ads))::int from batch b group by 1
    on conflict (minute) do update set views = v.views + excluded.views
  ), counted as (
    select x.ad_id, sum(x.n)::int as n
      from (select t.ad_id, count(*) as n from taken t group by 1
            union all
            select s.ad_id, sum(s.n) from seen s group by 1) x
     group by 1
  )
  update public.advertisements a
     set impressions = a.impressions + c.n
    from counted c
   where a.id = c.ad_id;
  get diagnostics v_rows = row_count;
  return v_rows;
end
$function$;

-- ── Whose turn it is ────────────────────────────────────────────────────────────────────────────────────────────────
-- One row per place, group ('*' = every campaign) and running campaign. The key never changes while a campaign runs and
-- nothing that does is indexed, so a new step is an in-place (HOT) update.
create table if not exists admin.ad_turns (
  place            text not null,
  grp              text not null,
  ad_id            uuid not null references public.advertisements(id) on delete cascade,
  step             smallint not null,
  boost_until      timestamptz,
  ends_at          timestamptz,
  cats             uuid[] not null,
  target_states    text[] not null,
  target_countries text[] not null,
  target_cities    jsonb,
  product_id       uuid,     -- the listing: it is in a row once, whatever its seller bought for it
  primary key (place, grp, ad_id)
) with (fillfactor = 70);
alter table admin.ad_turns add column if not exists product_id uuid;  -- a stack that had the table before 2026-12-18's change
alter table admin.ad_turns enable row level security;

-- The listings' embeddings, in the row itself (a products row keeps its own out of line, 15 times slower to compare):
-- for search, the only place that compares them.
create table if not exists admin.ad_vectors (
  ad_id     uuid primary key references public.advertisements(id) on delete cascade,
  embedding extensions.halfvec(1536) not null
);
alter table admin.ad_vectors alter column embedding set storage plain;
alter table admin.ad_vectors enable row level security;

create or replace function admin.ad_turns_refresh(p_wait boolean default false)
returns integer
language plpgsql
security definer
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_since timestamptz := ((now() at time zone 'Asia/Kolkata')::date - 1)::timestamp at time zone 'Asia/Kolkata';
  v_rows  integer;
begin
  if p_wait then
    perform pg_advisory_xact_lock(hashtext('admin.ad_turns_refresh'));
  elsif not pg_try_advisory_xact_lock(hashtext('admin.ad_turns_refresh')) then
    return 0;
  end if;

  with standing as materialized (
    -- The one rule of who may advertise, asked once per seller.
    select v.vendor_id from (select distinct a.vendor_id from public.advertisements a where a.status = 'active') v
     where public.vendor_account_in_good_standing(v.vendor_id)
  ), live as materialized (
    select a.id, string_to_array(replace(coalesce(a.placement, ''), ' ', ''), ',') as types, a.starts_at, a.ends_at,
           a.target_categories, a.target_states, a.target_countries, a.target_cities, p.category_id, a.product_id,
           case when public.ad_is_bumped(a) then a.starts_at + public.ad_bump_window() end as boost_until
      from public.advertisements a
      join standing s on s.vendor_id = a.vendor_id
      join public.products p on p.id = a.product_id and p.status = 'live'
     where a.status = 'active'
       and (a.starts_at is null or a.starts_at <= now())
       and (a.ends_at is null or a.ends_at > now())
  ), targeted as (
    select l.id, c.id as cat
      from live l
      cross join lateral jsonb_array_elements_text(
        case when jsonb_typeof(l.target_categories) = 'array' then l.target_categories else '[]'::jsonb end) t(x)
      join public.categories c on c.id::text = t.x
  ), cats as (
    -- The categories the seller aimed at (a main category covers its sub-categories), else the listing's own.
    select t.id, c.id as cat from targeted t join public.categories c on c.id = t.cat or c.parent_id = t.cat
    union
    select l.id, l.category_id from live l
     where l.category_id is not null and not exists (select 1 from targeted t where t.id = l.id)
  ), grps as (
    select c.id, g.grp from cats c join admin.ad_category_groups g on g.category_id = c.cat
    union
    select l.id, '*' from live l
  ), cat_list as (
    select c.id, array_agg(c.cat) as cats from cats c group by 1
  ), days as (
    -- Each of the 64 groups of viewers counts up to four times the middle one, and at least 3.
    select b.ad_id, b.place, b.day,
           greatest(3, 4 * coalesce((array_agg(b.views order by b.views desc))[33], 0)) as held,
           array_agg(b.views) as views
      from admin.ad_view_buckets b where b.day >= v_today - 1 group by 1, 2, 3
  ), shown as (
    select d.ad_id, d.place, sum(least(u.v, d.held)) as views
      from days d cross join lateral unnest(d.views) as u(v) group by 1, 2
  ), next as (
    select pl.id as place, g.grp, l.id as ad_id,
           floor(ln(1 + coalesce(s.views, 0)::double precision
                      / greatest(extract(epoch from now() - greatest(l.starts_at, v_since)) / 86400, 0.25)) / ln(2))::smallint as step,
           l.boost_until, l.ends_at, coalesce(cl.cats, '{}') as cats, l.target_states, l.target_countries, l.target_cities,
           l.product_id
      from live l
      join admin.ad_places pl on pl.types && l.types
      join grps g on g.id = l.id
      left join cat_list cl on cl.id = l.id
      left join shown s on s.ad_id = l.id and s.place = pl.id
  ), gone as (
    delete from admin.ad_turns t
     where not exists (select 1 from next n where n.place = t.place and n.grp = t.grp and n.ad_id = t.ad_id)
  )
  insert into admin.ad_turns as t
    (place, grp, ad_id, step, boost_until, ends_at, cats, target_states, target_countries, target_cities, product_id)
  select n.place, n.grp, n.ad_id, n.step, n.boost_until, n.ends_at, n.cats, n.target_states, n.target_countries, n.target_cities,
         n.product_id
    from next n
  on conflict (place, grp, ad_id) do update
    set step = excluded.step, boost_until = excluded.boost_until, ends_at = excluded.ends_at, cats = excluded.cats,
        target_states = excluded.target_states, target_countries = excluded.target_countries, target_cities = excluded.target_cities,
        product_id = excluded.product_id
  where (t.step, t.boost_until, t.ends_at, t.cats, t.target_states, t.target_countries, t.target_cities, t.product_id)
        is distinct from (excluded.step, excluded.boost_until, excluded.ends_at, excluded.cats, excluded.target_states,
                          excluded.target_countries, excluded.target_cities, excluded.product_id);
  get diagnostics v_rows = row_count;

  delete from admin.ad_vectors x where not exists (select 1 from admin.ad_turns t where t.ad_id = x.ad_id);
  insert into admin.ad_vectors as x (ad_id, embedding)
  select a.id, p.embedding
    from (select distinct t.ad_id from admin.ad_turns t) t
    join public.advertisements a on a.id = t.ad_id
    join public.products p on p.id = a.product_id and p.embedding is not null
   where not exists (select 1 from admin.ad_vectors v where v.ad_id = a.id and v.embedding = p.embedding)
  on conflict (ad_id) do update set embedding = excluded.embedding;
  return v_rows;
end
$function$;

-- ── The buyer ───────────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.buyer_profiles add column if not exists personalised_ads boolean not null default true;
comment on column public.buyer_profiles.personalised_ads is
  'Off: ads are chosen by the page only, never by this buyer''s interests or activity (Profile › Interest Preference).';

-- ── "Not interested" ────────────────────────────────────────────────────────────────────────────────────────────────
-- The buyer's own list: that campaign, and any campaign for the same listing, is never shown to them again.
create table if not exists public.ad_hides (
  buyer_id   uuid not null references public.profiles(id) on delete cascade,
  ad_id      uuid not null references public.advertisements(id) on delete cascade,
  product_id uuid,
  created_at timestamptz not null default now(),
  primary key (buyer_id, ad_id)
);
create index if not exists ad_hides_ad_id_fk_idx on public.ad_hides (ad_id);
alter table public.ad_hides enable row level security;
drop policy if exists ad_hides_select on public.ad_hides;
create policy ad_hides_select on public.ad_hides for select to authenticated using (buyer_id = (select auth.uid()));
revoke all on public.ad_hides from anon, authenticated;
grant select on public.ad_hides to authenticated;

-- A deleted account is scrubbed, not removed, so the rows don't go with it (trg_profiles_registration_draft_deleted's way).
create or replace function admin.ad_hides_account_deleted()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if new.account_status = 'deleted' and old.account_status is distinct from 'deleted' then
    delete from public.ad_hides h where h.buyer_id = new.id;
  end if;
  return null;
end
$function$;
revoke all on function admin.ad_hides_account_deleted() from public, anon, authenticated;
drop trigger if exists trg_profiles_ad_hides_deleted on public.profiles;
create trigger trg_profiles_ad_hides_deleted after update of account_status on public.profiles
  for each row execute function admin.ad_hides_account_deleted();

create or replace function public.ad_hide(p_ad uuid, p_hide boolean default true)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not public.account_not_deleted(v_uid) then
    raise exception 'Sign in to hide ads' using errcode = '42501';
  end if;
  if not coalesce(p_hide, true) then
    delete from public.ad_hides h where h.buyer_id = v_uid and h.ad_id = p_ad;
    return;
  end if;
  -- The newest 300 are kept: an ended campaign's row has done its work.
  delete from public.ad_hides h where h.buyer_id = v_uid and h.ad_id in (
    select o.ad_id from public.ad_hides o where o.buyer_id = v_uid order by o.created_at desc offset 299);
  insert into public.ad_hides (buyer_id, ad_id, product_id)
  select v_uid, a.id, a.product_id from public.advertisements a where a.id = p_ad
  on conflict (buyer_id, ad_id) do nothing;
end
$function$;

-- ── The ads for a place ─────────────────────────────────────────────────────────────────────────────────────────────
-- p_context: the page's own subject (a product's or a chosen category), never the buyer's interests: those are read here,
-- from the account that is asking, and only if they allow it. p_tired: ads this browser has already shown 4 times today;
-- they go last. It only reorders the caller's own ads. Why is a word (page, activity, interest): never a distance, and a
-- search match says "page" whether it was by meaning or by category.
create or replace function public.ads_for_place(
  p_place text, p_context uuid[] default null, p_query text default null, p_tired uuid[] default null)
returns table (ad_id uuid, product_id uuid, title text, placement text, product_name text, price_value numeric,
               currency text, image_url text, vendor_id uuid, vendor_name text, category_name text, is_bumped boolean,
               why text, why_category text)
language plpgsql
stable security definer
set search_path to 'public', 'extensions', 'pg_temp'
set plan_cache_mode to 'force_generic_plan'   -- planned once per connection, not once per page view
as $function$
declare
  v_uid     uuid := auth.uid();
  v_place   admin.ad_places%rowtype;
  v_turns   boolean;
  v_person  boolean;
  v_context uuid[] := nullif((array_remove(p_context, null))[1:100], '{}');
  v_tired   uuid[] := coalesce(p_tired[1:100], '{}');
  v_query   text := nullif(btrim(left(p_query, 200)), '');
  v_near    extensions.halfvec(1536);
  v_cutoff  double precision := admin.search_ads_cutoff();
  v_page    text[];
  v_allowed boolean;
  v_prefs   text[];
  v_cats    uuid[] := '{}';
  v_active  text[] := '{}';
  v_groups  text[];
  v_known   text := 'none';   -- what chooses the ads: the page, the buyer, or nothing
  v_city    text;
  v_state   text;
  v_country text;
  v_hidden  uuid[] := '{}';
begin
  select * into v_place from admin.ad_places p where p.id = p_place;
  if not found then return; end if;

  -- admin.feature_on_for()'s rule, both switches in one read.
  select bool_or(f.key = 'ad_rotation' and (f.enabled or coalesce(v_uid = any (f.allow_profile_ids), false))),
         bool_or(f.key = 'ad_personalised' and (f.enabled or coalesce(v_uid = any (f.allow_profile_ids), false)))
    into v_turns, v_person
    from public.feature_flags f where f.key in ('ad_rotation', 'ad_personalised');
  if v_uid is not null then
    -- The buyer's choice and interests, and where they are (ad_viewer_location()'s rule), in one read.
    select b.personalised_ads, b.preferred_categories, lower(nullif(btrim(b.city), '')), nullif(btrim(b.state_code), ''),
           upper(nullif(btrim(b.country_code), ''))
      into v_allowed, v_prefs, v_city, v_state, v_country
      from public.buyer_profiles b where b.id = v_uid;
  end if;

  if not coalesce(v_turns, false) then
    -- As before. For You used to pass the buyer's interests itself; now it doesn't, so they are read here, and only while
    -- personalised ads are on, Cosora's switch and the buyer's own: the Privacy Policy says the buyer's switch works.
    if v_context is null and p_place = 'forYouSponsored' and coalesce(v_person, false) and coalesce(v_allowed, true)
       and cardinality(v_prefs) > 0 then
      select array_agg(distinct m.category_id) into v_context from public.pref_category_map m where m.pref_id = any (v_prefs);
    end if;
    if v_query is not null then
      return query select s.*, null::text, null::text from public.search_ads(v_query, v_place.size, v_place.types, v_context) s;
    else
      return query select s.*, null::text, null::text from public.active_ads(v_place.size, null, v_place.types, v_context) s;
    end if;
    return;
  end if;

  -- 1. What the page is about.
  if v_context is not null then
    select array_agg(distinct g.grp) into v_page
      from public.categories c join admin.ad_category_groups g on g.category_id = c.id
     where c.id = any (v_context) or c.parent_id = any (v_context);
  end if;
  if v_query is not null then
    -- l2_normalize: the same angle, as a fresh value in memory; the stored one would be unpacked again for every ad.
    select l2_normalize(e.embedding) into v_near from public.search_query_embeddings e
     where e.query_norm = public.normalise_search_query(v_query);
  end if;

  if v_page is not null or v_near is not null then
    v_known := 'page';
    v_groups := coalesce(v_page, '{}');
  elsif v_uid is not null and coalesce(v_allowed, true) and coalesce(v_person, false) then
    -- 2. Else, what we know about the buyer. First what they have acted on lately, with For You's weights and fading (view
    -- 1, save 3, requirement 5; half gone every 30 days): a category counts while its total is at least 0.5, so a view
    -- counts for 30 days, a save 78 and a requirement 100.
    with acted as (
      (select r.product_id, null::uuid as cat, 1.0 as w, r.viewed_at as ts from public.recently_viewed r
        where r.buyer_id = v_uid and r.viewed_at > now() - interval '100 days' order by r.viewed_at desc limit 100)
      union all
      (select i.product_id, null, 3.0, i.created_at from public.saved_items i
        where i.buyer_id = v_uid and i.created_at > now() - interval '100 days' order by i.created_at desc limit 100)
      union all
      (select q.product_id, q.category_id, 5.0, q.created_at from public.rfqs q
        where q.buyer_id = v_uid and q.created_at > now() - interval '101 days' order by q.created_at desc limit 50)
    ), faded as (
      select coalesce((select p.category_id from public.products p where p.id = a.product_id), a.cat) as cat
        from acted a
       group by 1
      having sum(a.w * exp(-0.023 * extract(epoch from now() - a.ts) / 86400)) >= 0.5
    )
    select coalesce(array_agg(f.cat) filter (where f.cat is not null), '{}') into v_cats from faded f;
    if cardinality(v_cats) > 0 then
      select coalesce(array_agg(distinct g.grp), '{}') into v_active from admin.ad_category_groups g where g.category_id = any (v_cats);
    end if;
    v_groups := v_active || array_remove(coalesce(v_prefs, '{}'), 'others');
    if cardinality(v_groups) > 0 then v_known := 'buyer'; end if;
  end if;
  if v_known = 'none' then v_groups := '{*}'; end if;

  if v_uid is not null then
    select coalesce(array_agg(x.id), '{}') into v_hidden
      from (select h.ad_id as id from public.ad_hides h where h.buyer_id = v_uid
            union
            select a.id from public.ad_hides h join public.advertisements a on a.product_id = h.product_id
             where h.buyer_id = v_uid and a.status = 'active') x;
  end if;

  return query
  with found as materialized (
    select t.ad_id, t.step, coalesce(t.boost_until > now(), false) as boosted,
           case when v_known <> 'buyer' then 0
                when t.cats && v_cats then 0              -- the very category they acted on
                when t.grp = any (v_active) then 1        -- one like it
                else 2 end as far,                        -- one they said they like
           t.grp, t.target_states, t.target_countries, t.target_cities, t.product_id
      from admin.ad_turns t
     where t.place = p_place and t.grp = any (v_groups) and (t.ends_at is null or t.ends_at > now())
    union all
    -- Search: near the words typed, whatever the category.
    select t.ad_id, t.step, coalesce(t.boost_until > now(), false), 0, t.grp, t.target_states, t.target_countries, t.target_cities,
           t.product_id
      from admin.ad_turns t
      join admin.ad_vectors x on x.ad_id = t.ad_id
     where v_near is not null and t.place = p_place and t.grp = '*' and (t.ends_at is null or t.ends_at > now())
       and (x.embedding <=> v_near) <= v_cutoff
  ), allowed as (
    -- ad_targeting_matches()'s location rule, written out: a call per row doesn't scale. The harness compares them.
    select distinct on (f.ad_id) f.ad_id, f.step, f.boosted, f.far, f.grp, f.product_id
      from found f
     where f.ad_id <> all (v_hidden) and case
             when v_country is not null and v_country <> 'IN' then v_country = any (f.target_countries)
             when cardinality(f.target_states) > 0 then v_state is null or v_state = any (f.target_states)
             when jsonb_typeof(f.target_cities) = 'array' and jsonb_array_length(f.target_cities) > 0
               then v_city is not null and f.target_cities ? v_city
             else true
           end
     order by f.ad_id, f.far, f.grp
  ), one as (
    -- A listing is in a row once (Mitra, 2026-12-18), whatever its seller bought for it: the campaign whose turn it is.
    -- By turn alone, not boost: a boosted Wholesaler Pick would otherwise keep the listing's other campaigns off the page.
    select distinct on (w.product_id) w.*
      from (select x.*, x.ad_id = any (v_tired) as tired, random() as r from allowed x) w
     order by w.product_id, w.tired, w.step, w.far, w.r
  ), ranked as (
    select w.*, row_number() over (partition by w.boosted order by w.tired, w.step, w.far, w.r) as n
      from one w
  ), short as (
    -- A few more than the place holds: some may have stopped since the last refresh. Boosted Wholesaler Picks go first in
    -- at most a third of the place (Mitra, 2026-12-18): 4 of 12, 3 of 10, 2 of 8.
    select k.*, row_number() over (order by (k.boosted and k.n <= v_place.size / 3) desc, k.tired, k.step, k.far, k.r) as pos
      from ranked k
     order by pos
     limit v_place.size + 6
  )
  select a.id, a.product_id, a.title, a.placement, p.name, p.price_value, p.currency,
         coalesce(a.image_url, (select i.url from public.product_images i where i.product_id = p.id order by i.position limit 1)),
         a.vendor_id, vp.brand_name, c.name, s.boosted,
         case when v_known = 'page' then 'page' when v_known = 'buyer' and s.far < 2 then 'activity' when v_known = 'buyer' then 'interest' else 'turn' end,
         case when v_known = 'none' then null when s.grp like 'c:%' or s.grp = '*' then c.name else s.grp end
    from short s
    join public.advertisements a on a.id = s.ad_id and a.status = 'active' and (a.ends_at is null or a.ends_at > now())
    join public.products p on p.id = a.product_id and p.status = 'live'
    left join public.vendor_profiles vp on vp.id = a.vendor_id
    left join public.categories c on c.id = p.category_id
   order by s.pos
   limit v_place.size;
end
$function$;

-- ── What a seller can expect ────────────────────────────────────────────────────────────────────────────────────────
-- Buyers active in the last 30 days, by group of categories and state, counted once an hour: counting them when a seller
-- opens the ad builder would read every buyer's history.
create table if not exists admin.ad_audience_counts (
  grp        text not null,
  state_code text not null,   -- '' = not known: such a buyer sees campaigns for any state
  buyers     integer not null,
  primary key (grp, state_code)
);
alter table admin.ad_audience_counts enable row level security;

create or replace function admin.ad_audience_refresh()
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_rows integer;
begin
  with active as materialized (
    select b.id, b.preferred_categories, coalesce(b.state_code, '') as state_code
      from public.buyer_profiles b
      join public.profiles p on p.id = b.id and p.account_status = 'active'
     where b.personalised_ads and coalesce(b.country_code, 'IN') = 'IN'
       and (exists (select 1 from public.recently_viewed r where r.buyer_id = b.id and r.viewed_at > now() - interval '30 days')
            or exists (select 1 from auth.users u where u.id = b.id and u.last_sign_in_at > now() - interval '30 days'))
  ), liked as (
    select a.id, a.state_code, x.grp from active a cross join lateral unnest(a.preferred_categories) as x(grp) where x.grp <> 'others'
    union
    select a.id, a.state_code, g.grp
      from active a
      join public.recently_viewed r on r.buyer_id = a.id and r.viewed_at > now() - interval '30 days'
      join public.products p on p.id = r.product_id
      join admin.ad_category_groups g on g.category_id = p.category_id
  ), counted as (
    select l.grp, l.state_code, count(distinct l.id)::int as buyers from liked l group by 1, 2
  ), gone as (
    delete from admin.ad_audience_counts c
     where not exists (select 1 from counted n where n.grp = c.grp and n.state_code = c.state_code)
  )
  insert into admin.ad_audience_counts as c (grp, state_code, buyers)
  select n.grp, n.state_code, n.buyers from counted n
  on conflict (grp, state_code) do update set buyers = excluded.buyers where c.buyers <> excluded.buyers;
  get diagnostics v_rows = row_count;
  return v_rows;
end
$function$;

-- Rounded down to tens, and 0 when fewer than 10: a seller learns a size, never that one particular buyer is there.
create or replace function public.ad_audience(p_categories uuid[], p_states text[] default null)
returns integer
language sql
stable security definer
set search_path to ''
as $function$
  select coalesce(max(g.buyers), 0)::int / 10 * 10
    from (select c.grp, sum(c.buyers) as buyers
            from admin.ad_audience_counts c
           where c.grp in (select a.grp from admin.ad_category_groups a where a.category_id = any (p_categories[1:50]))
             and (coalesce(cardinality(p_states), 0) = 0 or c.state_code = '' or c.state_code = any (p_states))
           group by 1) g
$function$;

-- Cosora-Admin › Ads › Places: are the turns fair, and is a place filling up?
create or replace function public.admin_ad_places()
returns table (place text, size integer, capped boolean, grp text, group_name text, running integer,
               least_views bigint, middle_views bigint, most_views bigint)
language plpgsql
stable security definer
set search_path to ''
as $function$
begin
  if not coalesce(public.is_admin() and public.admin_role() in ('super_admin', 'ads_moderator', 'support'), false) then
    raise exception 'not authorized: ad places are for super admins, ads moderators and support' using errcode = '42501';
  end if;
  return query
  with views as (
    select v.ad_id, v.place, sum(v.views) as n from admin.ad_place_views v
     where v.day > (now() at time zone 'Asia/Kolkata')::date - 7 group by 1, 2
  )
  select p.id, p.size, p.capped, t.grp,
         (select c.name from public.categories c where t.grp = 'c:' || c.id::text),
         count(t.ad_id)::int, min(coalesce(v.n, 0))::bigint,
         (percentile_disc(0.5) within group (order by coalesce(v.n, 0)))::bigint, max(coalesce(v.n, 0))::bigint
    from admin.ad_places p
    join admin.ad_turns t on t.place = p.id
    left join views v on v.ad_id = t.ad_id and v.place = t.place
   group by p.id, p.size, p.capped, t.grp
   order by p.id, count(t.ad_id) desc, t.grp;
end
$function$;

-- ── Kept tidy, and still counted in Live Activity ───────────────────────────────────────────────────────────────────
-- Both functions are production's (2026-12-18, compared) with the marked lines added.
CREATE OR REPLACE FUNCTION admin.engagement_retention_run(p_max_batches integer DEFAULT 200)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  -- Featured impressions past Visibility's longest window (90 days) go too (VS-M5, 20261205160000).
  delete from public.featured_impressions f
   where f.id in (select x.id from public.featured_impressions x
                   where x.created_at < now() - interval '91 days' limit 50000);
  -- Notices: read ones after 180 days, any after a year; lead alerts and their runs after 180 days (Mitra, 2026-12-05,
  -- "180 days / 1 year"; VS-S1, 20261205170000). A requirement closes within days, so no alert is sent twice.
  delete from public.notifications n
   where n.id in (select x.id from public.notifications x
                   where x.created_at < now() - interval '1 year'
                      or (x.read and x.created_at < now() - interval '180 days')
                   limit 50000);
  delete from admin.lead_alerts a
   where a.id in (select x.id from admin.lead_alerts x where x.created_at < now() - interval '180 days' limit 50000);
  delete from admin.lead_alert_runs r
   where r.rfq_id in (select x.rfq_id from admin.lead_alert_runs x where x.ran_at < now() - interval '180 days' limit 50000);
  -- Ad views (2026-12-18): by place and day for 90 days; the turn's groups and the per-minute counts for 2.
  delete from admin.ad_place_views v where v.day < v_today - 90;
  delete from admin.ad_view_buckets v where v.day < v_today - 1;
  delete from admin.ad_view_minutes v where v.minute < now() - interval '2 days';
  return jsonb_build_object('rolled_days', v_rolled, 'rolled_through', v_through,
                            'deleted', v_deleted, 'cutoff', v_cutoff);
  -- A failure raises and rolls the whole run back; the job's failed run shows in System Health's job list.
end
$function$;

CREATE OR REPLACE FUNCTION admin.live_activity_compute(p_minutes integer DEFAULT 60)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_minutes int := least(greatest(coalesce(p_minutes, 60), 5), 1440);
  v_since   timestamptz := now() - make_interval(mins => v_minutes);
  v_result  jsonb;
  v_ads     bigint;
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'not authorized: admins only' using errcode = '42501';
  end if;

  with ev as (
    select e.event_type, e.product_id, e.vendor_id, e.query_text, e.created_at,
           e.viewer_id is not null as signed_in,
           coalesce(e.viewer_id::text, 's:' || e.session_id) as visitor
      from public.engagement_events e
     where e.created_at > least(v_since, now() - interval '60 minutes')
  )
  select jsonb_build_object(
    'generated_at',   now(),
    'window_minutes', v_minutes,
    'active_now', (select jsonb_build_object(
        'visitors',  count(distinct ev.visitor),
        'signed_in', count(distinct ev.visitor) filter (where ev.signed_in),
        'guests',    count(distinct ev.visitor) filter (where not ev.signed_in))
        from ev where ev.created_at > now() - interval '5 minutes'),
    'active_window', (select jsonb_build_object(
        'visitors',  count(distinct ev.visitor),
        'signed_in', count(distinct ev.visitor) filter (where ev.signed_in),
        'guests',    count(distinct ev.visitor) filter (where not ev.signed_in),
        'events',    count(*))
        from ev where ev.created_at > v_since),
    'per_minute', (select coalesce(jsonb_agg(jsonb_build_object(
                     'minute', m.minute, 'events', coalesce(c.events, 0), 'visitors', coalesce(c.visitors, 0))
                     order by m.minute), '[]'::jsonb)
                     from generate_series(date_trunc('minute', now()) - interval '59 minutes',
                                          date_trunc('minute', now()), interval '1 minute') as m(minute)
                     left join (select date_trunc('minute', ev.created_at) as minute,
                                       count(*) as events, count(distinct ev.visitor) as visitors
                                  from ev where ev.created_at > now() - interval '60 minutes'
                                 group by 1) c on c.minute = m.minute),
    'by_type', (select coalesce(jsonb_object_agg(t.event_type, t.n), '{}'::jsonb)
                  from (select ev.event_type, count(*) as n from ev where ev.created_at > v_since group by 1) t),
    'top_products', (select coalesce(jsonb_agg(jsonb_build_object(
                       'id', t.product_id, 'name', p.name, 'vendor', v.brand_name, 'views', t.views, 'visitors', t.visitors)
                       order by t.views desc, t.visitors desc), '[]'::jsonb)
                       from (select ev.product_id, count(*) as views, count(distinct ev.visitor) as visitors
                               from ev
                              where ev.created_at > v_since and ev.event_type = 'product_view' and ev.product_id is not null
                              group by 1 order by 2 desc, 3 desc limit 5) t
                       left join public.products p on p.id = t.product_id
                       left join public.vendor_profiles v on v.id = p.vendor_id),
    'top_vendors', (select coalesce(jsonb_agg(jsonb_build_object(
                      'id', t.vendor_id, 'name', v.brand_name, 'actions', t.actions, 'visitors', t.visitors)
                      order by t.actions desc, t.visitors desc), '[]'::jsonb)
                      from (select ev.vendor_id, count(*) as actions, count(distinct ev.visitor) as visitors
                              from ev
                             where ev.created_at > v_since
                               and ev.event_type not in ('ad_impression', 'search_impression')
                             group by 1 order by 2 desc, 3 desc limit 5) t
                      left join public.vendor_profiles v on v.id = t.vendor_id),
    'top_searches', (select coalesce(jsonb_agg(jsonb_build_object('query', left(t.q, 100), 'visitors', t.visitors)
                       order by t.visitors desc, t.q), '[]'::jsonb)
                       from (select regexp_replace(lower(btrim(ev.query_text)), '\s+', ' ', 'g') as q,
                                    count(distinct ev.visitor) as visitors
                               from ev
                              where ev.created_at > v_since and ev.event_type = 'search_impression'
                                and btrim(coalesce(ev.query_text, '')) <> ''
                              group by 1
                             having count(distinct ev.visitor) >= 3
                              order by 2 desc, 1 limit 10) t)
  ) into v_result;
  -- Ad views are counted per minute, not written one by one to the event log (2026-12-18); tabs opened before that
  -- still write events, so the two are added.
  select coalesce(sum(m.views), 0) into v_ads from admin.ad_view_minutes m where m.minute > v_since;
  if v_ads > 0 then
    v_result := jsonb_set(v_result, '{by_type,ad_impression}',
                          to_jsonb(v_ads + coalesce((v_result #>> '{by_type,ad_impression}')::bigint, 0)));
    v_result := jsonb_set(v_result, '{active_window,events}',
                          to_jsonb(v_ads + coalesce((v_result #>> '{active_window,events}')::bigint, 0)));
  end if;
  return v_result;
end
$function$;

-- ── Indexes and jobs ────────────────────────────────────────────────────────────────────────────────────────────────
-- A buyer's latest views, without reading their whole history.
create index if not exists recently_viewed_buyer_viewed_idx on public.recently_viewed (buyer_id, viewed_at desc);

select cron.schedule('ad-turns-refresh', '* * * * *', 'select admin.ad_turns_refresh();');
select cron.schedule('ad-audience-refresh', '17 * * * *', 'select admin.ad_audience_refresh();');

-- ── Who may run what ────────────────────────────────────────────────────────────────────────────────────────────────
revoke all on admin.ad_places, admin.ad_group_extras, admin.ad_category_groups, admin.ad_view_queue, admin.ad_place_views,
  admin.ad_view_buckets, admin.ad_view_minutes, admin.ad_turns, admin.ad_vectors, admin.ad_audience_counts from public, anon, authenticated;
revoke all on function admin.ad_viewer_bucket(text), admin.ad_turns_refresh(boolean), admin.ad_impressions_fold(),
  admin.ad_audience_refresh() from public, anon, authenticated;
revoke all on function public.ads_for_place(text, uuid[], text, uuid[]), public.ad_impressions(uuid[], text, text),
  public.ad_hide(uuid, boolean), public.ad_audience(uuid[], text[]), public.admin_ad_places() from public, anon, authenticated;
grant execute on function public.ads_for_place(text, uuid[], text, uuid[]), public.ad_impressions(uuid[], text, text)
  to anon, authenticated, service_role;
grant execute on function public.ad_hide(uuid, boolean), public.ad_audience(uuid[], text[]), public.admin_ad_places()
  to authenticated, service_role;

select admin.ad_turns_refresh(true);
select admin.ad_audience_refresh();

-- ── Self-check ──────────────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare
  r     record;
  v_new uuid[];
  v_old uuid[];
begin
  -- Switched off, every place returns exactly today's ads, in today's order.
  if not admin.feature_on_for('ad_rotation', null) then
    for r in select * from admin.ad_places loop
      select array_agg(x.ad_id order by x.n) into v_new from (select s.ad_id, row_number() over () as n from public.ads_for_place(r.id) s) x;
      select array_agg(x.ad_id order by x.n) into v_old from (select s.ad_id, row_number() over () as n from public.active_ads(r.size, null, r.types, null) s) x;
      if v_new is distinct from v_old then
        raise exception 'self-check: with ad_rotation off, % is not today''s ads', r.id;
      end if;
    end loop;
  end if;
  -- Every listing's category belongs to a group, or its campaign could never match anyone.
  if exists (select 1 from public.categories c where not exists (select 1 from admin.ad_category_groups g where g.category_id = c.id)) then
    raise exception 'self-check: a category has no ad group';
  end if;
  -- Every running campaign that an in-app place takes has its turn.
  if exists (select 1 from public.active_ads(1000, null, (select array_agg(distinct t) from admin.ad_places p, unnest(p.types) t), null) a
              where not exists (select 1 from admin.ad_turns t where t.ad_id = a.ad_id and t.grp = '*')) then
    raise exception 'self-check: a running campaign has no turn';
  end if;
  if has_table_privilege('anon', 'admin.ad_turns', 'select') or has_table_privilege('authenticated', 'admin.ad_view_buckets', 'select')
     or has_function_privilege('anon', 'public.ad_hide(uuid,boolean)', 'execute') then
    raise exception 'self-check: something private is open to a browser';
  end if;
end $$;

commit;
