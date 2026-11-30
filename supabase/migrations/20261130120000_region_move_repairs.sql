-- Two things the move to Mumbai lost, found by comparing the two projects again (2026-11-30).
--
-- 1. The event trigger ensure_rls. public.rls_auto_enable() came across, but event triggers belong to the database, not
--    to a schema, so the dump leaves them out. It turns row level security on for every new table in public: without it,
--    a new table would be open to whatever its grants allow. Nothing was exposed; every public table still has it on.
-- 2. admin.customer_summary was restored unfilled (a dump never fills a materialized view). Its job refreshes
--    CONCURRENTLY, which Postgres refuses on a view that was never filled, and it keeps the error in
--    admin.customer_summary_meta.last_error while the job itself reports success. One ordinary refresh repairs it.
--
-- Safe to run where neither is missing (the local stack).

begin;

do $do$
begin
  if not exists (select 1 from pg_event_trigger where evtname = 'ensure_rls') then
    create event trigger ensure_rls on ddl_command_end
      when tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      execute function public.rls_auto_enable();
  end if;
  if not (select ispopulated from pg_matviews where schemaname = 'admin' and matviewname = 'customer_summary') then
    refresh materialized view admin.customer_summary;
  end if;
end
$do$;

-- Prove both: a new table gets row security (undone by the raise), and the job's own rebuild now works.
do $check$
declare
  v_on    boolean;
  v_error text;
begin
  begin
    create table public.zz_rls_probe (id integer);
    select relrowsecurity into v_on from pg_class where oid = 'public.zz_rls_probe'::regclass;
    raise exception 'undo the probe' using errcode = 'P0999';
  exception when sqlstate 'P0999' then null;
  end;
  if v_on is not true then
    raise exception 'region move repairs: a new public table did not get row level security';
  end if;
  if to_regclass('public.zz_rls_probe') is not null then
    raise exception 'region move repairs: the probe table was left behind';
  end if;
  perform admin.customer_summary_rebuild();
  select last_error into v_error from admin.customer_summary_meta;
  if v_error is not null or not (select ispopulated from pg_matviews where matviewname = 'customer_summary') then
    raise exception 'region move repairs: customer_summary still does not rebuild (%)', v_error;
  end if;
end
$check$;

commit;
