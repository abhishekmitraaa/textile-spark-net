-- ─────────────────────────────────────────────────────────────
-- HARNESS for search by brand name (2026-12-17; migration 20261217140000_search_brand_names.sql).
-- Three existing sellers get made-up brand names and listings whose own text never says the brand, then the public
-- door (search_products, as a signed-out visitor) is asked.
-- HOW TO RUN: docker exec -i supabase_db_localstack psql -U postgres -At < scripts/search/brand-search.sql
-- It never commits: it ends with a rollback.
-- ─────────────────────────────────────────────────────────────
begin;
set local session_replication_role = replica;  -- the synthetic rows skip the embedding queue and caps

create temp table _v (k text primary key, id uuid);
insert into _v
select k, id from (
  select id, row_number() over (order by id) as n
  from public.vendor_profiles
  where id not in (select vendor_id from public.products where vendor_id is not null)
  order by id limit 3) s
join (values (1, 'homey'), (2, 'ab'), (3, 'thread')) as t(n, k) using (n);

update public.vendor_profiles set brand_name = 'Qorvathome''s' where id = (select id from _v where k = 'homey');
update public.vendor_profiles set brand_name = 'QZ'             where id = (select id from _v where k = 'ab');
update public.vendor_profiles set brand_name = 'Zentrovik Weaves Studio' where id = (select id from _v where k = 'thread');

-- Listings: none of their own text holds the brand name.
insert into public.products (vendor_id, name, description, status, created_at) values
  ((select id from _v where k = 'homey'),  'Leather strap one',  'Veri unique',      'live',         now() - interval '3 days'),
  ((select id from _v where k = 'homey'),  'Canvas strap two',   'Plain',            'live',         now() - interval '1 day'),
  ((select id from _v where k = 'homey'),  'Hidden draft strap', 'Not public',       'under_review', now()),
  ((select id from _v where k = 'homey'),  'Rejected strap',     'Not public',       'rejected',     now()),
  ((select id from _v where k = 'ab'),     'Plain tee',          'Cotton',           'live',         now()),
  ((select id from _v where k = 'thread'), 'Ikat yardage',       'Handloom',         'live',         now());
-- A listing of another seller that names a word of the phrase, to meet a brand hit in one search.
insert into public.products (vendor_id, name, description, status, created_at)
select id, 'Ochrevault belts sampler', 'Ochrevault', 'live', now()
  from public.vendor_profiles where id not in (select id from _v) order by id limit 1;
analyze public.products;
set local session_replication_role = origin;
create temp table _r (i serial, label text, want text, got text);
grant all on _r, _v to anon;
grant usage on sequence _r_i_seq to anon;
set local role anon;

do $h$
declare
  got text; t0 timestamptz; ms numeric;
  v_homey uuid := (select id from _v where k = 'homey');
begin
  -- The brand alone finds the seller's live listings, and only those.
  select string_agg(p.name, ',' order by s.ord) into got
    from public.search_products('qorvathome', 60) with ordinality s(id, score, fts_rank, vec_rank, boost_tier, embedding_used, ord)
    join public.products p on p.id = s.id;
  insert into _r (label, want, got) values ('brand name alone: its live listings, newer first',
    'Canvas strap two,Leather strap one', got);

  -- Punctuation and case don't matter: "Qorvathome's" and "QORVATHOME'S".
  select count(*)::text into got from public.search_products('QORVATHOME''S', 60) s
    join public.products p on p.id = s.id where p.vendor_id = v_homey;
  insert into _r (label, want, got) values ('brand with an apostrophe, any case', '2', got);

  -- Never a listing that isn't live.
  select count(*)::text into got from public.search_products('qorvathome', 200) s
    join public.products p on p.id = s.id where p.status <> 'live';
  insert into _r (label, want, got) values ('no draft, in-review or rejected listing', '0', got);

  -- A brand-only hit has no word or meaning rank.
  select (bool_and(fts_rank is null and vec_rank is null))::text into got from public.search_products('qorvathome', 60);
  insert into _r (label, want, got) values ('brand-only rows carry null fts_rank and vec_rank', 'true', got);

  -- The brand inside a longer phrase ("qorvathome straps") still finds it.
  select count(*)::text into got from public.search_products('qorvathome straps', 60) s
    join public.products p on p.id = s.id where p.vendor_id = v_homey;
  insert into _r (label, want, got) values ('brand within a phrase', '2', got);
  select count(*)::text into got from public.search_products('Qorvathome’s straps', 60) s
    join public.products p on p.id = s.id where p.vendor_id = v_homey;
  insert into _r (label, want, got) values ('brand with a curly apostrophe within a phrase', '2', got);
  select count(*)::text into got from public.search_products('qorvathomes', 60) s
    join public.products p on p.id = s.id where p.vendor_id = v_homey;
  insert into _r (label, want, got) values ('brand with the apostrophe left out', '2', got);

  -- A phrase that starts a word of the brand finds it ("zentro", "weav"); one inside a word doesn't ("entrovik").
  select count(*)::text into got from public.search_products('zentro', 60) s
    join public.products p on p.id = s.id where p.vendor_id = (select id from _v where k = 'thread');
  insert into _r (label, want, got) values ('start of the brand''s first word', '1', got);
  select count(*)::text into got from public.search_products('weav', 60) s
    join public.products p on p.id = s.id where p.vendor_id = (select id from _v where k = 'thread');
  insert into _r (label, want, got) values ('start of a later word of the brand', '1', got);
  select count(*)::text into got from public.search_products('entrovik', 60) s
    join public.products p on p.id = s.id where p.vendor_id = (select id from _v where k = 'thread');
  insert into _r (label, want, got) values ('the middle of a word is not a brand match', '0', got);

  -- A two-letter brand ("QZ") is not matched as a whole word of a longer phrase, but typed alone it is.
  select count(*)::text into got from public.search_products('qz cotton tee', 60) s
    join public.products p on p.id = s.id where p.vendor_id = (select id from _v where k = 'ab');
  insert into _r (label, want, got) values ('a 2-letter brand inside a phrase is not matched', '0', got);
  select count(*)::text into got from public.search_products('qz', 60) s
    join public.products p on p.id = s.id where p.vendor_id = (select id from _v where k = 'ab');
  insert into _r (label, want, got) values ('a 2-letter brand typed alone is', '1', got);

  -- One letter, or only punctuation, finds no brand.
  select count(*)::text into got from public.search_products('q', 60) s
    join public.products p on p.id = s.id where p.vendor_id in (select id from _v);
  insert into _r (label, want, got) values ('one letter: no brand hits', '0', got);
  select count(*)::text into got from public.search_products('%_%', 60);
  insert into _r (label, want, got) values ('wildcards only: nothing', '0', got);

  -- Word hits are kept: a listing that names the phrase still comes back, with its word rank.
  select count(*)::text into got from public.search_products('ochrevault', 60) where fts_rank is not null;
  insert into _r (label, want, got) values ('word search unchanged where no brand matches', '1', got);
  select (bool_and(fts_rank is not null or vec_rank is not null))::text || '|' || count(*)
    into got from public.search_products('ochrevault belts', 60);
  insert into _r (label, want, got) values ('no brand match: every row is a word or meaning hit', 'true|1', got);

  -- Speed: the brand scan reads every seller's name once per search.
  t0 := clock_timestamp();
  perform count(*) from public.search_products('qorvathome straps', 200);
  ms := extract(epoch from clock_timestamp() - t0) * 1000;
  select count(*)::text into got from public.vendor_profiles;
  insert into _r (label, want, got) values ('timing over ' || got || ' sellers (ms, informational)', '-', round(ms, 1)::text);

end $h$;

-- A whole-brand hit outranks a stray meaning hit (production's "homey" found one unrelated listing by meaning).
-- match_products is closed to anon, so this one is asked as postgres, with the stray listing's own vector as the
-- phrase's, so it is the nearest meaning hit there can be.
reset role;
set local session_replication_role = replica;
update public.products set embedding = array_fill(0.01::real, array[1536])::halfvec
 where name = 'Ochrevault belts sampler';
set local session_replication_role = origin;
insert into _r (label, want, got)
select 'whole brand outranks the nearest meaning hit', 'Canvas strap two,Leather strap one,Ochrevault belts sampler',
       string_agg(p.name, ',' order by m.ord)
  from public.match_products('qorvathome', array_fill(0.01::real, array[1536])::halfvec, 60)
       with ordinality m(id, score, fts_rank, vec_rank, boost_tier, ord)
  join public.products p on p.id = m.id
 where p.vendor_id = (select id from _v where k = 'homey') or p.name = 'Ochrevault belts sampler';

-- The results, then everything is rolled back.
select case when want = '-' or want = got then 'PASS' else 'FAIL' end || ' | ' || label || ' | want ' || want
       || ' | got ' || coalesce(got, 'null')
  from _r order by i;
select 'FAILS: ' || count(*) from _r where want <> '-' and want is distinct from got;

rollback;
