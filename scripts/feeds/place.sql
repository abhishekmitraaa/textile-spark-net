-- ─────────────────────────────────────────────────────────────
-- HARNESS for the feed's place and A to Z order (2026-12-22; migration 20261222100000_feed_place.sql).
-- Read as a signed-out visitor, as /services and /freelancers do.
-- HOW TO RUN: docker exec -i supabase_db_localstack psql -U postgres -At < scripts/feeds/place.sql
-- It never commits: the block ends with a rollback.
-- ─────────────────────────────────────────────────────────────
begin;
set local session_replication_role = replica;  -- the synthetic rows skip the embedding queue and caps
create temp table _s as
  select (array_agg(id order by id))[1] as with_city, (array_agg(id order by id))[2] as no_city, gen_random_uuid() as cat
    from (select id from public.vendor_profiles order by id limit 2) v;
update public.vendor_profiles set city = 'Placeton' where id = (select with_city from _s);
update public.vendor_profiles set city = null where id = (select no_city from _s);
insert into public.categories (id, name) select cat, 'placeh category' from _s;
insert into public.products (vendor_id, category_id, name, status, price_value, location, created_at)
select case when x.own then s.with_city else s.no_city end, s.cat, x.name, x.status::public.product_status, 100, x.location, now() - x.age * interval '1 minute'
  from _s s, (values
    (true,  'placeh b own location',      'live',         'Weaverpur, Gujarat, India', 1),
    (true,  'placeh A lower-case place',  'live',         ' weaverpur ',               2),
    (true,  'placeh c seller city',       'live',         null,                        3),
    (true,  'placeh d blank location',    'live',         '  ',                        4),
    (false, 'placeh e no place at all',   'live',         null,                        5),
    (true,  'placeh f under review',      'under_review', 'Weaverpur',                 6),
    (false, 'placeh g longer name',       'live',         'Weaverpur East, Gujarat',   7)
  ) x(own, name, status, location, age);
set local session_replication_role = origin;
select admin.feed_rank_refresh();  -- the feed reads its order from admin.feed_rank, which the skipped triggers keep
grant select on _s to anon;
set local role anon;
create temp table _r (i serial, label text, want text, got text);

do $h$
declare
  c uuid[] := (select array[cat] from _s);
  got text;
begin
  select string_agg(name, ' | ' order by name) into got from public.feed_products(p_category_ids => c, p_place => 'Weaverpur');
  insert into _r (label, want, got) values ('the first part of the location, any case, never under review', 'placeh A lower-case place | placeh b own location', got);
  select string_agg(name, ' | ' order by name) into got from public.feed_products(p_category_ids => c, p_place => '  WEAVERPUR ');
  insert into _r (label, want, got) values ('the place asked for in any case, with spaces', 'placeh A lower-case place | placeh b own location', got);
  select string_agg(name, ' | ' order by name) into got from public.feed_products(p_category_ids => c, p_place => 'Placeton');
  insert into _r (label, want, got) values ('no location of its own: the seller''s city', 'placeh c seller city | placeh d blank location', got);
  select count(*)::text into got from public.feed_products(p_category_ids => c, p_place => '%');
  insert into _r (label, want, got) values ('a "%" is a character, not a wildcard', '0', got);
  select count(*)::text into got from public.feed_products(p_category_ids => c, p_place => '  ');
  insert into _r (label, want, got) values ('a blank place asks for everywhere', '6', got);
  select count(*)::text into got from public.feed_products(p_category_ids => c);
  insert into _r (label, want, got) values ('no place asks for everywhere', '6', got);

  select string_agg(left(name, 8), ' ' order by ordinality) into got from public.feed_products('name', p_category_ids => c) with ordinality;
  insert into _r (label, want, got) values ('A to Z, capitals or not', 'placeh A placeh b placeh c placeh d placeh e placeh g', got);
  select string_agg(left(name, 8), ' ' order by ordinality) into got from public.feed_products('name', 2, 2, p_category_ids => c) with ordinality;
  insert into _r (label, want, got) values ('A to Z, the second page', 'placeh c placeh d', got);
  select (array_agg(name order by ordinality))[1] into got from public.feed_products('newest', p_category_ids => c, p_place => 'Weaverpur') with ordinality;
  insert into _r (label, want, got) values ('newest first inside a place', 'placeh b own location', got);
  select string_agg(name, ' | ') into got from public.feed_products(p_category_ids => c, p_place => 'Weaverpur', p_query => 'lower-case');
  insert into _r (label, want, got) values ('place and words together', 'placeh A lower-case place', got);

  select string_agg(lower(place) || ':' || listings, ' ' order by listings desc, lower(place)) into got from public.listing_places(c);
  insert into _r (label, want, got) values ('the places to pick, with how many', 'placeton:2 weaverpur:2 weaverpur east:1', got);
  select count(*)::text into got from public.listing_places('{}');
  insert into _r (label, want, got) values ('no categories, no places', '0', got);
  select count(*)::text into got from public.listing_places(null);
  insert into _r (label, want, got) values ('null categories, no places', '0', got);
  begin
    perform public.listing_places(array(select gen_random_uuid() from generate_series(1, 301))); got := 'accepted';
  exception when others then got := sqlstate;
  end;
  insert into _r (label, want, got) values ('more than 300 categories refused', '22023', got);
  select count(*)::text into got from pg_proc where proname = 'feed_products' and pronamespace = 'public'::regnamespace;
  insert into _r (label, want, got) values ('one feed_products, or PostgREST can''t choose', '1', got);
end
$h$;

select format('%s %s | want %s | got %s', case when want = got then 'PASS' else 'FAIL' end, label, want, got) from _r order by i;
select format('TALLY: %s of %s passed (rolled back)', count(*) filter (where want = got), count(*)) from _r;
rollback;
