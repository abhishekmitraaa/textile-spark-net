-- Region move rollback: the old project takes writes again (reverses freeze.sql) and its scheduled jobs run.
-- Never run this once the apps use the new project: the two databases would drift apart.
begin;
do $do$
declare r record;
begin
  for r in select t.tgrelid::regclass as rel from pg_trigger t where t.tgname = 'aa_region_move_freeze' loop
    execute format('drop trigger aa_region_move_freeze on %s', r.rel);
  end loop;
end
$do$;
drop function if exists admin.region_move_freeze();
alter role authenticator reset default_transaction_read_only;
select count(*) filter (where cron.alter_job(jobid, active := true) is null) from cron.job;
commit;
