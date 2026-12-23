-- Checks for 20261223110000_seller_suggestions_hardening.sql on the LOCAL copy (everything rolled back).
-- docker exec -i supabase_db_localstack psql -U postgres -v ON_ERROR_STOP=1 -v seller=<registered seller> -v buyer=<buyer> < this
-- Prints PASS lines; any failure raises.
begin;

create temporary table _t (k text primary key, v text) on commit drop;
grant all on _t to authenticated;

-- A live listing of the seller's, and a requirement of the buyer's to quote on.
insert into _t select 'product', id::text from public.products
 where vendor_id = :'seller' and status = 'live' and price_value is not null order by created_at limit 1;
insert into public.rfqs (buyer_id, title, quantity, status, expires_at)
values (:'buyer', 'Hardening check', 10, 'active', now() + interval '7 days') returning id::text as rfq_id \gset
insert into _t values ('rfq', :'rfq_id');

-- As the Storage API does for a remove (storage.protect_delete).
select set_config('storage.allow_delete_query', 'true', true);
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'seller', 'role', 'authenticated')::text, true);

-- 3. Price with a known unit stays live; a made-up unit, or another currency, goes to review.
update public.products set price_value = price_value + 1, unit = 'piece' where id = (select v::uuid from _t where k = 'product');
do $$ begin
  if (select status::text from public.products where id = (select v::uuid from _t where k = 'product')) <> 'live' then
    raise exception 'FAIL: a price + known unit edit left live';
  end if; raise notice 'PASS price + known unit stays live'; end $$;

savepoint a;
update public.products set price_value = price_value + 1, unit = 'call 9824100231' where id = (select v::uuid from _t where k = 'product');
do $$ begin
  if (select status::text from public.products where id = (select v::uuid from _t where k = 'product')) <> 'under_review' then
    raise exception 'FAIL: a made-up unit stayed live';
  end if; raise notice 'PASS made-up unit goes to review'; end $$;
rollback to savepoint a;

savepoint b;
update public.products set currency = 'see my site' where id = (select v::uuid from _t where k = 'product');
do $$ begin
  if (select status::text from public.products where id = (select v::uuid from _t where k = 'product')) <> 'under_review' then
    raise exception 'FAIL: a made-up currency stayed live';
  end if; raise notice 'PASS made-up currency goes to review'; end $$;
rollback to savepoint b;

-- The same for a listing the seller marked out of stock.
select public.product_set_out_of_stock((select v::uuid from _t where k = 'product'), true);
update public.products set unit = 'whatsapp me' where id = (select v::uuid from _t where k = 'product');
do $$ begin
  if (select paused_from from public.products where id = (select v::uuid from _t where k = 'product')) <> 'under_review' then
    raise exception 'FAIL: out of stock + made-up unit would come back live';
  end if; raise notice 'PASS out of stock + made-up unit comes back for review'; end $$;

-- 1. A quote's file: uploaded first, then named by the quote; then it can't be deleted or replaced.
insert into storage.objects (bucket_id, name, owner_id) values ('quote-files', :'seller' || '/x/a.pdf', :'seller');
insert into public.quotes (rfq_id, vendor_id, price_per_unit, file_path, file_name)
values ((select v::uuid from _t where k = 'rfq'), :'seller', 50, :'seller' || '/x/a.pdf', 'a.pdf') returning id::text as qid \gset
insert into _t values ('quote', :'qid');

-- 2. Changing the file is a revision: updated_at moves (it is null until the first revision) and the buyer is told.
do $$ declare q uuid := (select v::uuid from _t where k = 'quote'); begin
  update public.quotes set file_name = 'renamed.pdf' where id = q;
  if (select updated_at from public.quotes where id = q) is null then
    raise exception 'FAIL: a new file did not move updated_at';
  end if;
  raise notice 'PASS a new file moves updated_at'; end $$;
reset role;
do $$ begin
  if not exists (select 1 from public.notifications n where n.kind = 'quote_revised'
                  and n.created_at = now() and n.profile_id = (select buyer_id from public.rfqs where id = (select v::uuid from _t where k = 'rfq'))) then
    raise exception 'FAIL: the buyer was not told about a new file';
  end if;
  raise notice 'PASS the buyer is told about a new file'; end $$;

-- 2. A change to an accepted quote puts it back to pending, and the buyer is told so, with its own notice: an unread
--    routine revision notice from moments ago (the file test above) neither drops nor overwrites it.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'buyer', 'role', 'authenticated')::text, true);
update public.quotes set status = 'accepted' where id = :'qid';
select set_config('request.jwt.claims', json_build_object('sub', :'seller', 'role', 'authenticated')::text, true);
update public.quotes set comment = 'Changed after you accepted' where id = :'qid';
reset role;
do $$ begin
  if (select status::text from public.quotes where id = (select v::uuid from _t where k = 'quote')) <> 'pending' then
    raise exception 'FAIL: a changed accepted quote stayed accepted';
  end if;
  if not exists (select 1 from public.notifications n where n.kind = 'quote_revised' and not n.read
                  and n.title = 'A seller changed a quote you accepted'
                  and n.profile_id = (select buyer_id from public.rfqs where id = (select v::uuid from _t where k = 'rfq'))) then
    raise exception 'FAIL: the buyer was not told an accepted quote changed';
  end if;
  raise notice 'PASS a change to an accepted quote goes back to pending and the buyer is told'; end $$;

-- A second, routine change leaves that notice as it was.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'seller', 'role', 'authenticated')::text, true);
update public.quotes set comment = 'And again' where id = :'qid';
reset role;
do $$ begin
  if not exists (select 1 from public.notifications n where not n.read and n.title = 'A seller changed a quote you accepted'
                  and n.dedupe_key like 'quote_accepted_changed:%') then
    raise exception 'FAIL: a later revision overwrote the accepted-quote notice';
  end if;
  raise notice 'PASS a later revision leaves the accepted-quote notice'; end $$;

-- A seller taking an accepted quote back to pending without changing a term is told too; the buyer's own decisions aren't.
update public.notifications set read = true
 where profile_id = (select buyer_id from public.rfqs where id = (select v::uuid from _t where k = 'rfq'));
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'buyer', 'role', 'authenticated')::text, true);
update public.quotes set status = 'accepted' where id = :'qid';
reset role;
do $$ begin
  if exists (select 1 from public.notifications n where not n.read and n.kind = 'quote_revised'
              and n.profile_id = (select buyer_id from public.rfqs where id = (select v::uuid from _t where k = 'rfq'))) then
    raise exception 'FAIL: the buyer was told about their own accept';
  end if; end $$;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'seller', 'role', 'authenticated')::text, true);
update public.quotes set status = 'pending' where id = :'qid';
reset role;
do $$ begin
  if not exists (select 1 from public.notifications n where not n.read and n.title = 'A seller changed a quote you accepted'
                  and n.profile_id = (select buyer_id from public.rfqs where id = (select v::uuid from _t where k = 'rfq'))) then
    raise exception 'FAIL: a seller un-accepted a quote silently';
  end if;
  raise notice 'PASS a seller taking an accepted quote back is told; the buyer''s own accept isn''t'; end $$;

-- The 20-a-day cap per seller and buyer doesn't stop that notice: fill it, then change an accepted quote.
update public.notifications set read = true
 where profile_id = (select buyer_id from public.rfqs where id = (select v::uuid from _t where k = 'rfq'));
insert into public.notifications (profile_id, kind, title, actor_id, audience, read)
select (select buyer_id from public.rfqs where id = (select v::uuid from _t where k = 'rfq')), 'chat_message', 'cap filler',
       :'seller', 'buyer', true
  from generate_series(1, 20);
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'buyer', 'role', 'authenticated')::text, true);
update public.quotes set status = 'accepted' where id = :'qid';
select set_config('request.jwt.claims', json_build_object('sub', :'seller', 'role', 'authenticated')::text, true);
update public.quotes set comment = 'Past the cap' where id = :'qid';
reset role;
do $$ begin
  if not exists (select 1 from public.notifications n where not n.read and n.title = 'A seller changed a quote you accepted'
                  and n.profile_id = (select buyer_id from public.rfqs where id = (select v::uuid from _t where k = 'rfq'))) then
    raise exception 'FAIL: the cap dropped the accepted-quote notice';
  end if;
  raise notice 'PASS the accepted-quote notice gets past the daily cap'; end $$;

-- A browser's updated_at alone changes nothing: the accepted quote stays accepted.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'buyer', 'role', 'authenticated')::text, true);
update public.quotes set status = 'accepted' where id = :'qid';
select set_config('request.jwt.claims', json_build_object('sub', :'seller', 'role', 'authenticated')::text, true);
update public.quotes set updated_at = now() - interval '1 day' where id = :'qid';
reset role;
do $$ begin
  if (select status::text from public.quotes where id = (select v::uuid from _t where k = 'quote')) <> 'accepted' then
    raise exception 'FAIL: a browser''s updated_at alone took the quote back';
  end if;
  raise notice 'PASS a browser''s updated_at alone changes nothing'; end $$;

-- 6. The seller can't delete it while it is accepted; changed back to pending it can go (here, rolled back).
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'seller', 'role', 'authenticated')::text, true);
do $$ begin
  begin
    delete from public.quotes where id = (select v::uuid from _t where k = 'quote');
    raise exception 'FAIL: a seller deleted an accepted quote';
  exception when insufficient_privilege then raise notice 'PASS a seller can''t delete an accepted quote';
  end; end $$;
reset role;

-- 4. A seller can't choose a saved quote's id or time.
do $$ declare r uuid; mine uuid := gen_random_uuid(); got record; begin
  insert into public.rfqs (buyer_id, title, quantity, status, expires_at)
  select buyer_id, 'Hardening id check', 5, 'active', now() + interval '7 days' from public.rfqs
   where id = (select v::uuid from _t where k = 'rfq') returning id into r;
  perform set_config('role', 'authenticated', true);
  insert into public.quotes (id, rfq_id, vendor_id, price_per_unit, created_at)
  values (mine, r, (select vendor_id from public.quotes where id = (select v::uuid from _t where k = 'quote')), 5, '2026-01-01')
  returning id, created_at into got;
  perform set_config('role', 'postgres', true);
  if got.id = mine or got.created_at < now() - interval '1 minute' then
    raise exception 'FAIL: a seller chose a quote''s id or time';
  end if;
  raise notice 'PASS a saved quote gets the database''s id and time'; end $$;
set local role authenticated;

do $$ declare n int; begin
  delete from storage.objects where bucket_id = 'quote-files' and name like '%/x/a.pdf';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: a file a quote names was deleted'; end if;
  raise notice 'PASS a quote''s file can''t be deleted'; end $$;

-- Nobody removes, moves or overwrites a file a quote names, the storage service included (a signed upload with upsert).
reset role;
do $$ declare p text := (select file_path from public.quotes where id = (select v::uuid from _t where k = 'quote')); begin
  begin
    delete from storage.objects where bucket_id = 'quote-files' and name = p;
    raise exception 'FAIL: the storage service deleted a quote''s file';
  exception when insufficient_privilege then null; end;
  begin
    update storage.objects set version = gen_random_uuid()::text where bucket_id = 'quote-files' and name = p;
    raise exception 'FAIL: a quote''s file was overwritten';
  exception when insufficient_privilege then null; end;
  begin
    update storage.objects set name = name || '.moved' where bucket_id = 'quote-files' and name = p;
    raise exception 'FAIL: a quote''s file was moved';
  exception when insufficient_privilege then null; end;
  raise notice 'PASS a quote''s file is pinned for every role'; end $$;
set local role authenticated;

-- A quote can't name a file that isn't there yet (a signed upload address could fill it after the buyer accepted).
do $$ begin
  begin
    update public.quotes set file_path = vendor_id::text || '/x/b.pdf' where id = (select v::uuid from _t where k = 'quote');
    raise exception 'FAIL: a quote named a file that does not exist';
  exception when check_violation then raise notice 'PASS a quote names only a file that exists';
  end; end $$;

-- A new file, then the quote moves to it: the old one is no longer named.
insert into storage.objects (bucket_id, name, owner_id) values ('quote-files', :'seller' || '/x/c.pdf', :'seller');
update public.quotes set file_path = vendor_id::text || '/x/c.pdf', file_name = 'c.pdf' where id = :'qid';

-- An orphan (no quote names it) can still be removed: removeQuoteFile() after a failed save.
do $$ declare n int; begin
  delete from storage.objects where bucket_id = 'quote-files' and name like '%/x/a.pdf';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL: an orphan file could not be removed'; end if;
  raise notice 'PASS an orphan file can be removed'; end $$;

rollback;
