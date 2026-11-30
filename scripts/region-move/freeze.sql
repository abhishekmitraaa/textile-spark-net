-- Region move: make the OLD project read-only (run on it; unfreeze.sql reverses it). All or nothing.
-- A statement trigger on every public/admin table, storage.objects (uploads) and auth.users INSERT (new sign-ups)
-- refuses writes from every role, SECURITY DEFINER functions and the service key included. What does NOT work (tried on
-- 2026-11-30): default_transaction_read_only on authenticator (PostgREST opens its write transactions READ WRITE),
-- pgrst.db_pre_request (not picked up), and revoking rights on storage.objects (not ours to revoke; no error is raised).
begin;
set local lock_timeout = '5s';
create or replace function admin.region_move_freeze() returns trigger language plpgsql set search_path to '' as $f$
begin
  raise exception 'Cosora is being moved to a new server. Please refresh the page and try again.' using errcode = '25006';
end
$f$;
revoke all on function admin.region_move_freeze() from public, anon, authenticated;
do $do$
declare r record;
begin
  for r in select n.nspname, c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname in ('public', 'admin') and c.relkind in ('r', 'p')
              and not exists (select 1 from pg_depend d where d.classid = 'pg_class'::regclass and d.objid = c.oid and d.deptype = 'e') loop
    execute format('create trigger aa_region_move_freeze before insert or update or delete on %I.%I for each statement execute function admin.region_move_freeze()', r.nspname, r.relname);
  end loop;
end
$do$;
create trigger aa_region_move_freeze before insert or update or delete on storage.objects for each statement execute function admin.region_move_freeze();
create trigger aa_region_move_freeze before insert on auth.users for each statement execute function admin.region_move_freeze();
-- Prove it inside the same transaction: each write must be refused, or the whole freeze is rolled back.
do $check$
declare s text; refused boolean;
begin
  foreach s in array array['update public.categories set name = name where false', 'update storage.objects set name = name where false', 'delete from admin.web_vitals where false'] loop
    refused := false;
    begin execute s; exception when read_only_sql_transaction then refused := true; end;
    if not refused then raise exception 'freeze check: a write was not refused (%)', s; end if;
  end loop;
end
$check$;
commit;
select (select count(*) from pg_trigger where tgname = 'aa_region_move_freeze') as freeze_triggers, now() as frozen_at;
