-- ─────────────────────────────────────────────────────────────
-- HARNESS: ads_for_place() — turns, relevance, boosts, views per place (ad-rotation-personalised-plan-2026-12-18.md).
-- Every line prints PASS or FAIL with what it saw; the last line is the tally.
-- HOW TO RUN (local stack only): docker exec -i supabase_db_localstack psql -U postgres -At < scripts/ads/serving.sql
-- It never commits. Campaigns already in the database are set aside inside the transaction, so it sees only its own.
-- ─────────────────────────────────────────────────────────────
\set ON_ERROR_STOP 1
begin;
set local client_min_messages = warning;
create temp table _r (i serial, label text, ok boolean, saw text);
create function pg_temp.chk(l text, ok boolean, saw text default '') returns void language sql as
  $$ insert into _r (label, ok, saw) values (l, coalesce(ok, false), saw) $$;

-- ── fixtures ──
set local session_replication_role = replica;
update public.advertisements set status = 'paused' where status = 'active';
truncate admin.ad_impression_queue, admin.ad_view_queue;
create temp table _a (k text primary key, id uuid);
grant select on _a to public;
create function pg_temp.cat(n text) returns uuid language sql as
  $$ select c.id from public.categories c where c.name = n and c.parent_id is not null order by c.id limit 1 $$;
-- A running campaign on a new live listing.
create function pg_temp.ad(k text, types text, cat text, age interval default '1 day', targets jsonb default null,
                           states text[] default '{}') returns uuid language plpgsql as $$
declare v_p uuid := gen_random_uuid(); v_a uuid := gen_random_uuid();
begin
  insert into public.products (id, vendor_id, name, status, price_value, category_id, created_at)
  values (v_p, '22222222-2222-2222-2222-222222222222', 'AdH '||k, 'live', 100, pg_temp.cat(cat), now());
  insert into public.advertisements (id, vendor_id, product_id, title, placement, status, starts_at, ends_at, target_categories, target_states)
  values (v_a, '22222222-2222-2222-2222-222222222222', v_p, 'AdH '||k, types, 'active', now() - age, now() + interval '6 days', targets, states);
  insert into _a values (k, v_a);
  return v_a;
end $$;
create function pg_temp.clear() returns void language sql as $$
  update public.advertisements set status = 'paused' where id in (select id from _a);
  delete from _a; delete from admin.ad_view_buckets where true; delete from admin.ad_place_views where true $$;
-- A buyer with these interests, viewed and saved listings ('category:days ago').
create function pg_temp.buyer(interests text[], viewed text[] default '{}', saved text[] default '{}', st text default null)
returns uuid language plpgsql as $$
declare v uuid := gen_random_uuid(); x text; p uuid;
begin
  insert into public.buyer_profiles (id, preferred_categories, state_code) values (v, interests, st);
  foreach x in array viewed || saved loop
    p := gen_random_uuid();
    insert into public.products (id, vendor_id, name, status, category_id)
      values (p, '22222222-2222-2222-2222-222222222222', 'AdH seen', 'draft', pg_temp.cat(split_part(x, ':', 1)));
    if x = any (viewed) then
      insert into public.recently_viewed (buyer_id, product_id, viewed_at) values (v, p, now() - split_part(x, ':', 2)::int * interval '1 day');
    else
      insert into public.saved_items (buyer_id, product_id, created_at) values (v, p, now() - split_part(x, ':', 2)::int * interval '1 day');
    end if;
  end loop;
  return v;
end $$;
create function pg_temp.login(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims', case when u is null then '' else json_build_object('sub', u, 'role', 'authenticated')::text end, true) $$;
-- The keys shown, in order, with why.
create function pg_temp.shown(place text, ctx text default null, q text default null, tired uuid[] default null)
returns text language sql as $$
  select coalesce(string_agg(a.k || coalesce('/' || s.why, ''), ',' order by s.ord), '')
    from public.ads_for_place(place, case when ctx is null then null else array[pg_temp.cat(ctx)] end, q, tired)
         with ordinality s(ad_id, product_id, title, placement, product_name, price_value, currency, image_url, vendor_id,
                           vendor_name, category_name, is_bumped, why, why_category, ord)
    join _a a on a.id = s.ad_id $$;
create function pg_temp.sorted(t text) returns text language sql as
  $$ select coalesce(string_agg(x, ',' order by x), '') from unnest(string_to_array(nullif(t, ''), ',')) x $$;
update public.feature_flags set enabled = false, allow_profile_ids = '{}' where key in ('ad_rotation', 'ad_personalised');
insert into public.feature_flags (key, description, enabled) values ('ad_rotation', 'x', false), ('ad_personalised', 'x', false) on conflict do nothing;

-- ── 1. views per place ──
do $$ declare a uuid; b uuid; begin
  a := pg_temp.ad('v1', 'openListing,searchListing', 'Denim'); b := pg_temp.ad('v2', 'openListing', 'Denim');
  for i in 1..3 loop perform public.ad_impressions(array[a], 'searchSponsored', 's' || i); end loop;
  for i in 1..2 loop perform public.ad_impressions(array[a, b, a], 'saleSponsored', 's' || i); end loop;
  perform public.ad_impressions(array[a], 'nowhere', 's1');
  perform public.ad_impressions(array[b], 's1');  -- the old call, from a tab that hasn't been refreshed
  perform admin.ad_impressions_fold();
  perform pg_temp.chk('views counted per place', (select string_agg(place || ':' || views, ',' order by place) from admin.ad_place_views where ad_id = a) = 'saleSponsored:2,searchSponsored:3',
    (select string_agg(place || ':' || views, ',' order by place) from admin.ad_place_views where ad_id = a));
  perform pg_temp.chk('every view still counts on the campaign', (select impressions from public.advertisements where id = a) = 6
    and (select impressions from public.advertisements where id = b) = 3, (select string_agg(impressions::text, ',') from public.advertisements where id in (a, b)));
  perform pg_temp.chk('the queues are emptied', not exists (select 1 from admin.ad_view_queue) and not exists (select 1 from admin.ad_impression_queue));
end $$;

-- ── 2. switch off = today ──
do $$ declare p record; v_new text; v_old text; v_bad text := ''; begin
  perform pg_temp.clear();
  for i in 1..15 loop
    perform pg_temp.ad('o' || i, (array['openListing','searchListing','featuredProduct','storePromotion','wholesalerPick','brandAd'])[1 + i % 6],
                       (array['Denim','Polybags','Men''s Shirts'])[1 + i % 3], i * interval '5 hours');
  end loop;
  perform admin.ad_turns_refresh(true);
  for p in select * from admin.ad_places loop
    select string_agg(ad_id::text, ',' order by o) into v_new from public.ads_for_place(p.id, array[pg_temp.cat('Denim')]) with ordinality x(ad_id,b,c,d,e,f,g,h,i,j,k,l,m,n,o);
    select string_agg(ad_id::text, ',' order by o) into v_old from public.active_ads(p.size, null, p.types, array[pg_temp.cat('Denim')]) with ordinality x(ad_id,b,c,d,e,f,g,h,i,j,k,l,o);
    if v_new is distinct from v_old then v_bad := v_bad || p.id || ' '; end if;
    select string_agg(ad_id::text, ',' order by o) into v_new from public.ads_for_place(p.id, null, 'denim jeans') with ordinality x(ad_id,b,c,d,e,f,g,h,i,j,k,l,m,n,o);
    select string_agg(ad_id::text, ',' order by o) into v_old from public.search_ads('denim jeans', p.size, p.types, null) with ordinality x(ad_id,b,c,d,e,f,g,h,i,j,k,l,o);
    if v_new is distinct from v_old then v_bad := v_bad || p.id || '(search) '; end if;
  end loop;
  perform pg_temp.chk('switch off: the same ads in the same order as today, in every place', v_bad = '', v_bad);
end $$;
update public.feature_flags set enabled = true where key in ('ad_rotation', 'ad_personalised');

-- ── 3. everyone gets a turn ──
do $$ declare v_min int; v_max int; v_first int; v_pos text; begin
  perform pg_temp.clear();
  for i in 1..20 loop perform pg_temp.ad('t' || i, (array['storePromotion','brandAd'])[1 + i % 2], 'Denim', i * interval '1 hour' + interval '2 days'); end loop;
  for m in 1..40 loop
    perform admin.ad_turns_refresh(true);
    -- 25 page views in the minute, each by someone else
    for c in 1..25 loop
      perform public.ad_impressions((select array_agg(ad_id) from public.ads_for_place('newArrivalsBrandPicks')), 'newArrivalsBrandPicks', 'm' || m || 'c' || c);
    end loop;
    if m = 20 then perform pg_temp.ad('late', 'brandAd', 'Denim', interval '0'); end if;
    perform admin.ad_impressions_fold();
    if m = 21 then
      select coalesce(sum(views), 0) into v_first from admin.ad_place_views where ad_id = (select id from _a where k = 'late');
    end if;
  end loop;
  select min(v), max(v) into v_min, v_max from (select a.k, coalesce(sum(p.views), 0) v from _a a left join admin.ad_place_views p on p.ad_id = a.id where a.k <> 'late' group by 1) x;
  perform pg_temp.chk('20 campaigns, 8 places, 1,000 page views: nobody at 0, most at most 2.5 x least', v_min > 0 and v_max <= 2.5 * v_min, v_min || '..' || v_max);
  perform pg_temp.chk('a new campaign is in the next minute''s views', v_first >= 20, v_first::text);
end $$;
-- The edge cache gives every visitor in a minute the same set: 60 sets of 500 views each.
do $$ declare v_min int; v_max int; begin
  perform pg_temp.clear();
  for i in 1..30 loop perform pg_temp.ad('e' || i, 'openListing', 'Denim', interval '3 days'); end loop;
  for m in 1..60 loop
    perform admin.ad_turns_refresh(true);
    insert into admin.ad_view_queue (place, bucket, ads)
      select 'newArrivalsSponsored', g % 64, (select array_agg(s.ad_id) from public.ads_for_place('newArrivalsSponsored') s) from generate_series(1, 500) g;
    perform admin.ad_impressions_fold();
  end loop;
  select min(v), max(v) into v_min, v_max from (select a.k, coalesce(sum(p.views), 0) v from _a a left join admin.ad_place_views p on p.ad_id = a.id group by 1) x;
  perform pg_temp.chk('one shared set a minute (edge cache): still fair over an hour', v_min > 0 and v_max <= 2.5 * v_min, v_min || '..' || v_max);
end $$;
do $$ declare v_quiet int; v_top int; v_mid int; begin
  perform pg_temp.clear();
  for i in 1..20 loop perform pg_temp.ad('q' || i, 'openListing', 'Denim', interval '10 days'); end loop;
  insert into admin.ad_place_views (ad_id, place, day, views) select id, 'followingPopular', (now() at time zone 'Asia/Kolkata')::date - d, 400 from _a, generate_series(0, 1) d where k <> 'q1';
  insert into admin.ad_view_buckets (ad_id, place, day, bucket, views) select id, 'followingPopular', (now() at time zone 'Asia/Kolkata')::date - d, b, 6 from _a, generate_series(0, 1) d, generate_series(0, 63) b where k <> 'q1';
  perform admin.ad_turns_refresh(true);
  select count(*) filter (where k = 'q1'), count(*) into v_quiet, v_top from public.ads_for_place('followingPopular') s join _a a on a.id = s.ad_id;
  perform pg_temp.chk('a campaign with no views for two days goes first, in one place of 8', v_quiet = 1 and v_top = 8 and pg_temp.shown('followingPopular') like 'q1,%', v_quiet || ' of ' || v_top);
end $$;
-- Someone reporting false views of a rival can't take its turn away.
do $$ declare v_rival uuid; v_seen int := 0; begin
  perform pg_temp.clear();
  for i in 1..20 loop perform pg_temp.ad('f' || i, 'openListing', 'Denim', interval '3 days'); end loop;
  select id into v_rival from _a where k = 'f1';
  for i in 1..3000 loop perform public.ad_impressions(array[v_rival], 'followingPopular', 'attacker'); end loop;
  insert into admin.ad_view_queue (place, bucket, ads) select 'followingPopular', g % 64, array[a.id] from _a a, generate_series(1, 10) g where a.k <> 'f1';
  perform admin.ad_impressions_fold(); perform admin.ad_turns_refresh(true);
  for i in 1..40 loop if pg_temp.shown('followingPopular') ~ '(^|,)f1(,|$)' then v_seen := v_seen + 1; end if; end loop;
  perform pg_temp.chk('3,000 false views from one caller don''t cost a rival its turn', v_seen >= 8, v_seen || ' of 40 (a fair share is 16)');
end $$;

-- ── 4. relevance ──
do $$ declare b uuid; f uuid; begin
  perform pg_temp.clear();
  perform pg_temp.ad('denim', 'openListing', 'Denim'); perform pg_temp.ad('poly', 'openListing', 'Polybags');
  perform pg_temp.ad('shirt', 'openListing', 'Men''s Shirts'); perform pg_temp.ad('belt', 'openListing', 'Belts');
  perform pg_temp.ad('sew', 'openListing', 'Sewing Machines'); perform pg_temp.ad('saree', 'openListing', 'Sarees');
  perform pg_temp.ad('aimed', 'openListing', 'Polybags', interval '1 day', jsonb_build_array(pg_temp.cat('Denim')::text));
  perform admin.ad_turns_refresh(true);
  perform pg_temp.chk('a visitor sees every campaign', pg_temp.sorted(pg_temp.shown('newArrivalsSponsored')) = 'aimed,belt,denim,poly,saree,sew,shirt', pg_temp.shown('newArrivalsSponsored'));
  b := pg_temp.buyer('{fabrics}', '{}', '{Belts:3}'); perform pg_temp.login(b);
  perform pg_temp.chk('only their interests and what they saved; a seller''s own target counts', pg_temp.sorted(pg_temp.shown('newArrivalsSponsored')) = 'aimed/interest,belt/activity,denim/interest', pg_temp.shown('newArrivalsSponsored'));
  perform pg_temp.chk('why names the interest', (select string_agg(distinct why_category, ',' order by why_category) from public.ads_for_place('newArrivalsSponsored')) = 'accessories,fabrics',
    (select string_agg(distinct why_category, ',') from public.ads_for_place('newArrivalsSponsored')));
  perform pg_temp.login(pg_temp.buyer('{womens-clothing}'));
  perform pg_temp.chk('women''s clothing covers sarees', pg_temp.shown('newArrivalsSponsored') = 'saree/interest', pg_temp.shown('newArrivalsSponsored'));
  perform pg_temp.login(pg_temp.buyer('{cosmetics}'));
  perform pg_temp.chk('nothing matches: no ad', pg_temp.shown('newArrivalsSponsored') = '', pg_temp.shown('newArrivalsSponsored'));
  perform pg_temp.login(pg_temp.buyer('{}'));
  perform pg_temp.chk('nothing known about the buyer: every campaign', pg_temp.sorted(pg_temp.shown('newArrivalsSponsored')) = 'aimed,belt,denim,poly,saree,sew,shirt', pg_temp.shown('newArrivalsSponsored'));
  perform pg_temp.login(pg_temp.buyer('{others}'));
  perform pg_temp.chk('only "Others" picked: as if nothing is known', pg_temp.shown('newArrivalsSponsored') like '%poly%', pg_temp.shown('newArrivalsSponsored'));
  perform pg_temp.login(pg_temp.buyer('{}', '{Sewing Machines:29}'));
  perform pg_temp.chk('one view 29 days ago counts', pg_temp.shown('newArrivalsSponsored') = 'sew/activity', pg_temp.shown('newArrivalsSponsored'));
  perform pg_temp.login(pg_temp.buyer('{cosmetics}', '{Sewing Machines:31}'));
  perform pg_temp.chk('one view 31 days ago doesn''t', pg_temp.shown('newArrivalsSponsored') = '', pg_temp.shown('newArrivalsSponsored'));
  perform pg_temp.login(b);
  perform pg_temp.chk('the page wins over the buyer', pg_temp.sorted(pg_temp.shown('newArrivalsSponsored', 'Polybags')) = 'poly/page', pg_temp.shown('newArrivalsSponsored', 'Polybags'));
  perform pg_temp.chk('a main category covers its sub-categories', (select count(*) from public.ads_for_place('newArrivalsSponsored', array[(select parent_id from public.categories where id = pg_temp.cat('Denim'))]) s join _a a on a.id = s.ad_id and a.k in ('denim', 'aimed')) = 2);
  update public.buyer_profiles set personalised_ads = false where id = b;
  perform pg_temp.chk('switched off by the buyer: as a visitor, no reason given', pg_temp.sorted(pg_temp.shown('newArrivalsSponsored')) = 'aimed,belt,denim,poly,saree,sew,shirt', pg_temp.shown('newArrivalsSponsored'));
  update public.buyer_profiles set personalised_ads = true where id = b;
  update public.feature_flags set enabled = false where key = 'ad_personalised';
  perform pg_temp.chk('switched off by Cosora: as a visitor', pg_temp.shown('newArrivalsSponsored') like '%poly%' and pg_temp.shown('newArrivalsSponsored') not like '%/%', pg_temp.shown('newArrivalsSponsored'));
  update public.feature_flags set enabled = true where key = 'ad_personalised';
end $$;

-- ── 5. states, tired, boosts, what changes between refreshes ──
do $$ declare v text; v_ids uuid[]; begin
  perform pg_temp.clear();
  perform pg_temp.ad('gj', 'openListing', 'Denim', interval '1 day', null, '{GJ}'); perform pg_temp.ad('any', 'openListing', 'Denim');
  perform admin.ad_turns_refresh(true);
  perform pg_temp.login(pg_temp.buyer('{fabrics}', '{}', '{}', 'KL'));
  perform pg_temp.chk('a buyer in another state never gets a state campaign', pg_temp.shown('newArrivalsSponsored') = 'any/interest', pg_temp.shown('newArrivalsSponsored'));
  perform pg_temp.login(pg_temp.buyer('{fabrics}', '{}', '{}', 'GJ'));
  perform pg_temp.chk('a buyer in the state does', pg_temp.sorted(pg_temp.shown('newArrivalsSponsored')) = 'any/interest,gj/interest', pg_temp.shown('newArrivalsSponsored'));

  perform pg_temp.clear(); perform pg_temp.login(null);
  for i in 1..10 loop perform pg_temp.ad('n' || i, 'openListing', 'Denim'); end loop;
  perform admin.ad_turns_refresh(true);
  select array_agg(id) into v_ids from _a where k in ('n1', 'n2', 'n3');
  v := pg_temp.shown('newArrivalsSponsored', null, null, v_ids);
  perform pg_temp.chk('ads seen often today come last, and aren''t dropped', pg_temp.sorted(array_to_string((string_to_array(v, ','))[8:10], ',')) = 'n1,n2,n3', v);

  perform pg_temp.clear();
  for i in 1..10 loop perform pg_temp.ad('b' || i, 'wholesalerPick', 'Denim', interval '1 hour'); perform pg_temp.ad('p' || i, 'featuredProduct', 'Denim', interval '5 days'); end loop;
  insert into admin.ad_view_buckets (ad_id, place, day, bucket, views) select id, 'productPage', (now() at time zone 'Asia/Kolkata')::date, b, 50 from _a, generate_series(0, 63) b where k like 'b%';
  perform admin.ad_turns_refresh(true);
  v := pg_temp.shown('productPage', 'Denim');
  perform pg_temp.chk('boosted ads take the first half of a place, no more', v ~ '^(b\d+/page,){5}(p\d+/page,){4}p\d+/page$', v);

  perform pg_temp.clear();
  perform pg_temp.ad('run', 'openListing', 'Denim'); perform pg_temp.ad('stop', 'openListing', 'Denim'); perform pg_temp.ad('gone', 'openListing', 'Denim'); perform pg_temp.ad('end', 'openListing', 'Denim');
  perform admin.ad_turns_refresh(true);
  update public.advertisements set status = 'paused_by_vendor' where id = (select id from _a where k = 'stop');
  update public.products set status = 'rejected' where id = (select product_id from public.advertisements where id = (select id from _a where k = 'gone'));
  update public.advertisements set ends_at = now() - interval '1 second' where id = (select id from _a where k = 'end');
  perform pg_temp.chk('paused, taken down or ended: gone at once, before the next refresh', pg_temp.shown('newArrivalsSponsored') = 'run', pg_temp.shown('newArrivalsSponsored'));
  perform admin.ad_turns_refresh(true);
  perform pg_temp.chk('and out of the turns after it', (select count(distinct ad_id) from admin.ad_turns) = 1);
  perform pg_temp.chk('an unknown place gets nothing', pg_temp.shown('nowhere') = '');
end $$;

-- ── 6. search ──
do $$ declare q text := 'zzqx denim'; begin
  perform pg_temp.clear(); perform pg_temp.login(null);
  perform pg_temp.ad('near', 'searchListing', 'Polybags'); perform pg_temp.ad('far', 'searchListing', 'Polybags'); perform pg_temp.ad('cat', 'searchListing', 'Denim');
  update public.products set embedding = ('[1' || repeat(',0', 1535) || ']')::extensions.halfvec where id = (select product_id from public.advertisements where id = (select id from _a where k = 'near'));
  update public.products set embedding = ('[0,1' || repeat(',0', 1534) || ']')::extensions.halfvec where id = (select product_id from public.advertisements where id = (select id from _a where k = 'far'));
  insert into public.search_query_embeddings (query_norm, embedding) values (public.normalise_search_query(q), ('[1' || repeat(',0', 1535) || ']')::extensions.halfvec);
  perform admin.ad_turns_refresh(true);
  perform pg_temp.chk('search: near in meaning, or in the searched category, and nothing else', pg_temp.sorted(pg_temp.shown('searchResultsSponsored', 'Denim', q)) = 'cat/page,near/page', pg_temp.shown('searchResultsSponsored', 'Denim', q));
  perform pg_temp.chk('search with no category: only what is near', pg_temp.shown('searchResultsSponsored', null, q) = 'near/page', pg_temp.shown('searchResultsSponsored', null, q));
end $$;

-- ── 7. who may do what ──
select pg_temp.chk('browsers can''t read the turns or the counts',
  not has_schema_privilege('anon', 'admin', 'usage') or not (has_table_privilege('anon', 'admin.ad_turns', 'select') or has_table_privilege('authenticated', 'admin.ad_view_buckets', 'select')));
select pg_temp.chk('visitors and buyers can ask for a place', has_function_privilege('anon', 'public.ads_for_place(text,uuid[],text,uuid[])', 'execute')
  and has_function_privilege('authenticated', 'public.ad_impressions(uuid[],text,text)', 'execute'));

select case when ok then 'PASS' else 'FAIL' end || ' | ' || label || case when saw <> '' then ' | ' || left(saw, 200) else '' end from _r order by i;
select 'FAILS: ' || count(*) filter (where not ok) || ' of ' || count(*) from _r;
rollback;
