-- ─────────────────────────────────────────────────────────────
-- HARNESS for the seller suggestions of 2026-12-23 (migration 20261223100000_seller_suggestions.sql).
-- A price change keeps a live listing live; anything else sends it to review; "Out of stock" hides a listing and shows it
-- again without review, and the plan never brings it back by itself; a quote's file is read only by those who may read
-- the quote; Basic allows 15; the category labels are one style.
-- HOW TO RUN (local copy only): docker exec -i supabase_db_localstack psql -U postgres -At < scripts/sellers/seller-suggestions.sql
-- It never commits: the block ends with a rollback.
-- ─────────────────────────────────────────────────────────────
begin;
create temp table _r (i serial, label text, want text, got text);
create temp table _s as
  select v.id as seller, (select u.id from auth.users u join public.profiles p on p.id = u.id
                           where p.active_role = 'buyer' order by u.created_at limit 1) as buyer,
         (select v2.id from public.vendor_profiles v2 where v2.id <> v.id and v2.onboarding_complete order by v2.id limit 1) as other
    from public.vendor_profiles v
   where v.onboarding_complete and not public.registration_held(v.id) and public.seller_registered(v.id)
   order by v.created_at desc limit 1;
set local session_replication_role = replica;  -- the synthetic rows skip queues and caps
insert into public.products (id, vendor_id, name, status, price_value, unit, moq)
select '00000000-0000-4000-8000-0000000000a1', seller, 'Harness georgette', 'live', 145, 'metre', '500' from _s;
insert into public.rfqs (id, buyer_id, title, product_name, quantity, status, expires_at)
select '00000000-0000-4000-8000-0000000000b1', buyer, 'Harness kurta', 'Harness kurta', 100, 'active', now() + interval '3 days' from _s;
set local session_replication_role = origin;
grant select on _s to authenticated;
grant all on _r to authenticated;
grant usage on sequence _r_i_seq to authenticated;

-- ── 1. As the seller ──
select set_config('request.jwt.claims', json_build_object('sub', seller, 'role', 'authenticated')::text, true) from _s;
set local role authenticated;
update public.products set price_value = 140, compare_at_price = 160 where id = '00000000-0000-4000-8000-0000000000a1';
insert into _r (label, want, got) select 'a new price keeps the listing live', 'live', status::text from public.products where id = '00000000-0000-4000-8000-0000000000a1';
update public.products set unit = 'kg' where id = '00000000-0000-4000-8000-0000000000a1';
insert into _r (label, want, got) select 'a new unit keeps it live too', 'live', status::text from public.products where id = '00000000-0000-4000-8000-0000000000a1';

-- ── 9. Out of stock and back ──
select public.product_set_out_of_stock('00000000-0000-4000-8000-0000000000a1', true);
insert into _r (label, want, got) select 'out of stock is paused, by the seller, from live', 'paused|true|live',
  status::text || '|' || paused_by_seller || '|' || paused_from from public.products where id = '00000000-0000-4000-8000-0000000000a1';
reset role;
select admin.apply_product_cap((select seller from _s), false);
insert into _r (label, want, got) select 'the plan doesn''t bring it back', 'paused', status::text from public.products where id = '00000000-0000-4000-8000-0000000000a1';
set local role authenticated;
do $$ begin
  update public.products set paused_by_seller = false where id = '00000000-0000-4000-8000-0000000000a1';
  insert into _r (label, want, got) values ('a browser can''t clear the mark itself', 'refused', 'allowed');
exception when insufficient_privilege then
  insert into _r (label, want, got) values ('a browser can''t clear the mark itself', 'refused', 'refused');
end $$;
update public.products set price_value = 135 where id = '00000000-0000-4000-8000-0000000000a1';
insert into _r (label, want, got) select 'a price change while out of stock still comes back live', 'live', paused_from from public.products where id = '00000000-0000-4000-8000-0000000000a1';
select public.product_set_out_of_stock('00000000-0000-4000-8000-0000000000a1', false);
insert into _r (label, want, got) select 'shown again: live at once, the mark cleared', 'live|false',
  status::text || '|' || paused_by_seller from public.products where id = '00000000-0000-4000-8000-0000000000a1';
update public.products set name = 'Harness georgette 60 GSM' where id = '00000000-0000-4000-8000-0000000000a1';
insert into _r (label, want, got) select 'a new name goes back to review', 'under_review', status::text from public.products where id = '00000000-0000-4000-8000-0000000000a1';
do $$ begin
  perform public.product_set_out_of_stock('00000000-0000-4000-8000-0000000000a1', true);
  insert into _r (label, want, got) values ('only a live listing can be marked out of stock', 'refused', 'allowed');
exception when others then
  insert into _r (label, want, got) values ('only a live listing can be marked out of stock', 'refused', 'refused');
end $$;

-- ── 8. A quote with a file ──
insert into public.quotes (rfq_id, vendor_id, price_per_unit, price_inr, currency, file_path, file_name, status)
select '00000000-0000-4000-8000-0000000000b1', seller, 420, 420, '₹', seller || '/00000000-0000-4000-8000-0000000000b1/q.pdf', 'Shade card.pdf', 'pending' from _s;
insert into _r (label, want, got) select 'the seller reads their quote''s file', 'true',
  public.quote_file_read_allowed(seller || '/00000000-0000-4000-8000-0000000000b1/q.pdf')::text from _s;
do $$ begin
  insert into public.quotes (rfq_id, vendor_id, price_per_unit, price_inr, currency, file_path, status)
  select '00000000-0000-4000-8000-0000000000b1', seller, 1, 1, '₹', other || '/x.pdf', 'pending' from _s
  on conflict (rfq_id, vendor_id) do update set file_path = excluded.file_path;
  insert into _r (label, want, got) values ('a file outside the seller''s folder is refused', 'refused', 'allowed');
exception when check_violation then
  insert into _r (label, want, got) values ('a file outside the seller''s folder is refused', 'refused', 'refused');
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', buyer, 'role', 'authenticated')::text, true) from _s;
set local role authenticated;
insert into _r (label, want, got) select 'the buyer whose requirement it answers reads it', 'true',
  public.quote_file_read_allowed(seller || '/00000000-0000-4000-8000-0000000000b1/q.pdf')::text from _s;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', other, 'role', 'authenticated')::text, true) from _s;
set local role authenticated;
insert into _r (label, want, got) select 'another seller doesn''t', 'false',
  public.quote_file_read_allowed(seller || '/00000000-0000-4000-8000-0000000000b1/q.pdf')::text from _s;
reset role;

-- ── 4 and 10 ──
insert into _r (label, want, got) select 'Basic allows 15, and says so', '15|15', (limits ->> 'product_cap') || '|' || (display ->> 'products')
  from public.subscription_plans where id = 'basic';
insert into _r (label, want, got) select 'no profile keeps an old category label', '0', count(*)::text from public.vendor_profiles
 where category && array['Embroidery manufacturers', 'Printing manufacturers', 'Luxury/premium wear manufacturers', 'Home Textile Manufacturers',
                         'Export-grade manufacturers', 'Recycled fabric manufacturers', 'Sustainable & organic wear manufacturers'];

select i, case when want = got then 'ok  ' else 'FAIL' end, label, case when want = got then '' else 'want ' || want || ', got ' || coalesce(got, 'null') end
  from _r order by i;
select count(*) filter (where want = got) || ' of ' || count(*) || ' passed' from _r;
rollback;
