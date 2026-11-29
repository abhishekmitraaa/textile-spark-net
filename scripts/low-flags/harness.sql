-- Harness for 20261129140000_low_flags.sql. Local stack only, in one transaction that rolls back:
--   docker cp supabase/migrations/20261129140000_low_flags.sql supabase_db_localstack:/tmp/low_flags.sql
--   docker cp scripts/low-flags/harness.sql supabase_db_localstack:/tmp/low_flags_harness.sql
--   docker exec -i supabase_db_localstack psql -U postgres -d postgres -v ON_ERROR_STOP=1 -f /tmp/low_flags_harness.sql
-- Each case prints PASS or raises. Accounts are borrowed from the local stack's own users and given roles inside
-- the transaction.
\set ON_ERROR_STOP on
begin;
\i /tmp/low_flags.sql

create temp table h_ids(k text primary key, id uuid);
grant select on h_ids to authenticated, anon;
insert into h_ids
select k, id from (
  select row_number() over (order by u.id) as n, u.id from auth.users u
   where not exists (select 1 from admin.admin_users a where a.id = u.id)
     and exists (select 1 from public.profiles p where p.id = u.id)
     and u.id::text not like '1111%' and u.id::text not like '2222%' and u.id::text not like '3333%'
   limit 8) x
join (values (1, 'manager'), (2, 'old_super'), (3, 'fresh'), (4, 'old_support'), (5, 'delivery'), (6, 'pmod'),
             (7, 'ads'), (8, 'support')) v(n, k) using (n);
insert into h_ids values ('buyer', '11111111-1111-1111-1111-111111111111'), ('vendor', '22222222-2222-2222-2222-222222222222'),
                         ('super', '33333333-3333-3333-3333-333333333333');
insert into admin.admin_users (id, admin_role, is_active) values
  ((select id from h_ids where k = 'manager'), 'manager', true),
  ((select id from h_ids where k = 'old_super'), 'super_admin', false),
  ((select id from h_ids where k = 'old_support'), 'support', false),
  ((select id from h_ids where k = 'delivery'), 'delivery_team', true),
  ((select id from h_ids where k = 'pmod'), 'product_moderator', true),
  ((select id from h_ids where k = 'ads'), 'ads_moderator', true),
  ((select id from h_ids where k = 'support'), 'support', true),
  ('33333333-3333-3333-3333-333333333333', 'super_admin', true)
on conflict (id) do update set admin_role = excluded.admin_role, is_active = excluded.is_active;

create function pg_temp.act(p_key text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id from h_ids where k = p_key), 'role', 'authenticated')::text, true);
  execute 'set local session authorization authenticator';
  execute 'set local role authenticated';
end $$;
create function pg_temp.expect_error(p_sql text, p_state text, p_label text) returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'FAIL %: no error', p_label;
exception when others then
  if sqlstate <> p_state then raise exception 'FAIL %: % %', p_label, sqlstate, sqlerrm; end if;
  raise notice 'PASS %', p_label;
end $$;

-- 1. A manager grants only team roles, and never to a former super admin.
select pg_temp.act('manager');
select pg_temp.expect_error(format('select * from public.admin_grant(%L, ''support'')', (select id from h_ids where k = 'old_super')), '42501', '1a manager cannot reactivate a former super admin');
select pg_temp.expect_error(format('select * from public.admin_grant(%L, ''manager'')', (select id from h_ids where k = 'fresh')), '42501', '1b manager cannot grant manager');
do $$ begin
  perform public.admin_grant((select id from h_ids where k = 'fresh'), 'support');
  perform public.admin_grant((select id from h_ids where k = 'old_support'), 'vendor_ops');
  raise notice 'PASS 1c manager grants team roles to a new account and a former teammate';
end $$;
reset role; reset session authorization;

-- 2. A like can't be moved.
select pg_temp.act('buyer');
select pg_temp.expect_error('update public.video_likes set created_at = created_at', '42501', '2 browsers cannot update video_likes');
reset role; reset session authorization;

-- 3. A requirement photo is pinned.
do $$
declare v_rfq uuid; v_buyer uuid; v_path text;
begin
  select id, buyer_id into v_rfq, v_buyer from public.rfqs limit 1;
  v_path := v_buyer::text || '/rfq/harness/photo.jpg';
  update public.rfqs set image = (select origin from admin.storage_origin limit 1) || '/storage/v1/object/public/product-images/' || v_path where id = v_rfq;
  if not public.storage_object_in_use('product-images', v_path) then raise exception 'FAIL 3 requirement photo not pinned'; end if;
  if public.storage_object_in_use('product-images', v_buyer::text || '/rfq/harness/other.jpg') then raise exception 'FAIL 3 unrelated path pinned'; end if;
  raise notice 'PASS 3 requirement photo pinned, other paths free';
end $$;

-- 4. ad_category_benchmarks answers no signed-out caller.
do $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
  if public.ad_category_benchmarks('22222222-2222-2222-2222-222222222222') is not null then raise exception 'FAIL 4 anon got a benchmark'; end if;
  raise notice 'PASS 4 anon gets null';
end $$;
reset role; reset session authorization;

-- 5. A carousel pick waits for its start.
do $$
declare v_p uuid;
begin
  select id into v_p from public.products where status = 'live' and id not in (select product_id from public.hero_slides) limit 1;
  delete from public.hero_slides;
  insert into public.hero_slides (product_id, position, starts_at) values (v_p, 1, now() + interval '1 day');
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
  if exists (select 1 from public.hero_slides) then raise exception 'FAIL 5 future slide visible'; end if;
  raise notice 'PASS 5 future slide hidden from visitors';
end $$;
reset role; reset session authorization;

-- 6 + 8. Review photos must be Cosora's; the name is the profile's.
do $$
declare v_p uuid; v_own text;
begin
  select id into v_p from public.products where status = 'live' and vendor_id <> '11111111-1111-1111-1111-111111111111' limit 1;
  delete from public.product_reviews where buyer_id = '11111111-1111-1111-1111-111111111111' and product_id = v_p;
  v_own := (select origin from admin.storage_origin limit 1) || '/storage/v1/object/public/product-images/11111111-1111-1111-1111-111111111111/reviews/a.jpg';
  perform pg_temp.act('buyer');
  begin
    insert into public.product_reviews (product_id, buyer_id, rating, body, reviewer_name, photos)
    values (v_p, '11111111-1111-1111-1111-111111111111', 5, 'harness', 'Fake Name', array['https://evil.example/x.jpg']);
    raise exception 'FAIL 6 outside photo accepted';
  exception when sqlstate '22023' then raise notice 'PASS 6a outside review photo refused';
  end;
  insert into public.product_reviews (product_id, buyer_id, rating, body, reviewer_name, photos)
  values (v_p, '11111111-1111-1111-1111-111111111111', 5, 'harness', 'Fake Name', array[v_own]);
  if (select reviewer_name from public.product_reviews where buyer_id = '11111111-1111-1111-1111-111111111111' and product_id = v_p) <> 'Local Buyer' then
    raise exception 'FAIL 8 reviewer name not from profile';
  end if;
  raise notice 'PASS 6b own photo accepted; PASS 8 name taken from the profile';
end $$;
reset role; reset session authorization;

-- 7 + 11. Message dates are the server's; bodies have a length.
do $$
declare v_c uuid; v_at timestamptz;
begin
  select id into v_c from public.conversations
   where '11111111-1111-1111-1111-111111111111' in (user_a, user_b) and not public.chat_blocked_between(user_a, user_b) limit 1;
  if v_c is null then raise notice 'SKIP 7/11 no conversation'; return; end if;
  update public.conversations set status = 'active' where id = v_c and status::text <> 'active';
  perform pg_temp.act('buyer');
  insert into public.messages (conversation_id, sender_id, body, created_at)
  values (v_c, '11111111-1111-1111-1111-111111111111', 'harness', '2030-01-01') returning created_at into v_at;
  if v_at > now() + interval '1 minute' then raise exception 'FAIL 7 future date kept'; end if;
  raise notice 'PASS 7 message date is the server''s';
  begin
    insert into public.messages (conversation_id, sender_id, body) values (v_c, '11111111-1111-1111-1111-111111111111', repeat('a', 4001));
    raise exception 'FAIL 11 long message accepted';
  exception when check_violation then raise notice 'PASS 11 4,001 characters refused';
  end;
end $$;
reset role; reset session authorization;

-- 9. The Admin Log hides a seller's phone.
do $$
declare v_ch jsonb;
begin
  perform pg_temp.act('super');
  update public.vendor_profiles set phone = '+919812345670', city = coalesce(city, '') || '' where id = '22222222-2222-2222-2222-222222222222';
  execute 'reset role'; execute 'reset session authorization';
  select changes into v_ch from admin.audit_log where target_table = 'public.vendor_profiles' order by at desc, id desc limit 1;
  if v_ch is null then raise exception 'FAIL 9 nothing logged'; end if;
  if v_ch -> 'phone' ->> 'to' is distinct from '[hidden]' then raise exception 'FAIL 9 phone logged: %', v_ch -> 'phone'; end if;
  raise notice 'PASS 9 Admin Log records the phone change as [hidden]';
end $$;

-- 10. Staff reads name their roles.
do $$
declare v_all int; v_n int;
begin
  select count(*) into v_all from public.products where status <> 'live';
  perform pg_temp.act('delivery');
  select count(*) into v_n from public.products where status <> 'live';
  if v_n <> 0 then raise exception 'FAIL 10a delivery team reads % unpublished listings', v_n; end if;
  select count(*) into v_n from public.advertisements;
  if v_n <> 0 then raise exception 'FAIL 10b delivery team reads % ads', v_n; end if;
  select count(*) into v_n from public.rfqs where status::text <> 'active';
  if v_n <> 0 then raise exception 'FAIL 10c delivery team reads % closed requirements', v_n; end if;
  execute 'reset role'; execute 'reset session authorization';
  perform pg_temp.act('pmod');
  select count(*) into v_n from public.products where status <> 'live';
  if v_n <> v_all then raise exception 'FAIL 10d moderator reads % of % unpublished listings', v_n, v_all; end if;
  select count(*) into v_n from public.advertisements;
  if v_n <> 0 then raise exception 'FAIL 10e product moderator reads ads'; end if;
  execute 'reset role'; execute 'reset session authorization';
  perform pg_temp.act('ads');
  select count(*) into v_n from public.advertisements;
  if v_n <> (select count(*) from public.advertisements a where true) then null; end if;
  if v_n = 0 then raise exception 'FAIL 10f ads moderator reads no ads'; end if;
  select count(*) into v_n from public.products where status <> 'live';
  if v_n <> v_all then raise exception 'FAIL 10g ads moderator reads % of % listings', v_n, v_all; end if;
  execute 'reset role'; execute 'reset session authorization';
  perform pg_temp.act('support');
  select count(*) into v_n from public.rfqs where status::text <> 'active';
  if v_n = 0 then raise exception 'FAIL 10h support reads no closed requirements'; end if;
  raise notice 'PASS 10 staff reads follow the sections';
end $$;
reset role; reset session authorization;

-- 12 + 13.
do $$
begin
  if (select allowed_mime_types from storage.buckets where id = 'business-docs') <> array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'] then
    raise exception 'FAIL 12 bucket types';
  end if;
  raise notice 'PASS 12 business-docs limited';
end $$;
select pg_temp.expect_error('set local role anon; select pan from public.buyer_profiles', '42501', '13a visitors cannot select a buyer PAN');
reset role; reset session authorization;
do $$ begin
  execute 'set local role anon';
  perform display_name from public.buyer_profiles limit 1;
  raise notice 'PASS 13b visitors still select public columns (no rows)';
end $$;
reset role; reset session authorization;

rollback;
