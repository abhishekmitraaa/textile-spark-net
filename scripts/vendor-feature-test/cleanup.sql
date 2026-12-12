-- Removes every row the seller-side feature test made (documentation/vendor-feature-test-2026-12-12.md).
-- LOCAL STACK ONLY. Finds the test accounts by e-mail (vft-*@cosora.test), so it needs no variables and is safe to
-- run again. Every uuid column in public/admin named after an owner (vendor_id, buyer_id, user_id, profile_id,
-- requester_id, user_a, user_b, sender_id, owner_id, id of the profile tables) is cleared for those accounts with
-- triggers off (guards that refuse a browser's delete would otherwise stop a fixture's removal); rows that hang off a
-- removed listing, requirement or conversation go the same way. The accounts go last with triggers on.
begin;
create temp table vft on commit drop as select id from auth.users where email like 'vft-%@cosora.test';
set local session_replication_role = replica;
do $$
declare r record; n int;
begin
  -- children of the accounts' listings, requirements and conversations first
  for r in select c.table_schema s, c.table_name t, c.column_name col,
                  case c.column_name when 'product_id' then 'products' when 'rfq_id' then 'rfqs' else 'conversations' end parent,
                  case c.column_name when 'product_id' then 'vendor_id' when 'rfq_id' then 'buyer_id' else 'user_a' end owner
             from information_schema.columns c join information_schema.tables tb
               on tb.table_schema = c.table_schema and tb.table_name = c.table_name and tb.table_type = 'BASE TABLE'
            where c.table_schema in ('public', 'admin') and c.data_type = 'uuid'
              and c.column_name in ('product_id', 'rfq_id', 'conversation_id')
  loop
    execute format('delete from %I.%I where %I in (select id from public.%I where %I in (select id from vft)%s)',
                   r.s, r.t, r.col, r.parent, r.owner,
                   case r.parent when 'conversations' then ' or user_b in (select id from vft)'
                                 when 'rfqs' then ' or vendor_id in (select id from vft)' else '' end);
  end loop;
  for r in select c.table_schema s, c.table_name t, c.column_name col
             from information_schema.columns c join information_schema.tables tb
               on tb.table_schema = c.table_schema and tb.table_name = c.table_name and tb.table_type = 'BASE TABLE'
            where c.table_schema in ('public', 'admin') and c.data_type = 'uuid'
              and (c.column_name in ('vendor_id', 'buyer_id', 'user_id', 'profile_id', 'requester_id', 'user_a', 'user_b',
                                     'sender_id', 'owner_id', 'blocker_id', 'blocked_id', 'reviewer_id', 'viewer_id', 'actor_id')
                   or (c.column_name = 'id' and c.table_name in ('profiles', 'vendor_profiles', 'buyer_profiles')))
  loop
    execute format('delete from %I.%I where %I in (select id from vft)', r.s, r.t, r.col);
  end loop;
end $$;
set local session_replication_role = origin;
delete from auth.users where id in (select id from vft);
select 'left: ' || (select count(*) from auth.users where email like 'vft-%@cosora.test') || ' vft accounts';
commit;
