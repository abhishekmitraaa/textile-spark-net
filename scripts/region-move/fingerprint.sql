-- Region move: one JSON object that must match between production and the copy (runbook §2, step 6).
-- __REF__ is replaced with the database's own project ref before running, so stored addresses compare equal.
-- Counts per table are exact; during a rehearsal production keeps working, so a few log tables may differ.
select json_build_object(
  'tables', (select json_build_object('n', count(*), 'md5', md5(string_agg(t, '|' order by t))) from (
    select n.nspname || '.' || c.relname as t from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname in ('public', 'admin') and c.relkind in ('r', 'p')) s),
  'functions', (select json_build_object('n', count(*), 'md5', md5(string_agg(d, '|' order by k))) from (
    select p.oid::regprocedure::text as k, replace(pg_get_functiondef(p.oid), '__REF__', 'REF') as d
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'admin') and p.prokind in ('f', 'p')
       and not exists (select 1 from pg_depend dd where dd.classid = 'pg_proc'::regclass and dd.objid = p.oid and dd.deptype = 'e')) s),
  'table_rights', (select json_build_object('n', count(*), 'md5', md5(string_agg(x, '|' order by x))) from (
    select c.oid::regclass::text || ':' || case when a.grantee = 0 then 'public' else pg_get_userbyid(a.grantee) end || ':' || a.privilege_type as x
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      cross join lateral aclexplode(coalesce(c.relacl, acldefault('r'::"char", c.relowner))) a
     where n.nspname in ('public', 'admin') and c.relkind in ('r', 'p', 'v', 'm', 'S') and a.grantee <> c.relowner) s),
  'function_rights', (select json_build_object('n', count(*), 'md5', md5(string_agg(x, '|' order by x))) from (
    select p.oid::regprocedure::text || ':' || case when a.grantee = 0 then 'public' else pg_get_userbyid(a.grantee) end || ':' || a.privilege_type as x
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      cross join lateral aclexplode(coalesce(p.proacl, acldefault('f'::"char", p.proowner))) a
     where n.nspname in ('public', 'admin') and a.grantee <> p.proowner
       and not exists (select 1 from pg_depend dd where dd.classid = 'pg_proc'::regclass and dd.objid = p.oid and dd.deptype = 'e')) s),
  'column_rights', (select json_build_object('n', count(*), 'md5', md5(string_agg(x, '|' order by x))) from (
    select c.oid::regclass::text || '.' || att.attname || ':' || pg_get_userbyid(a.grantee) || ':' || a.privilege_type as x
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      join pg_attribute att on att.attrelid = c.oid and att.attacl is not null
      cross join lateral aclexplode(att.attacl) a
     where n.nspname in ('public', 'admin') and a.grantee <> c.relowner) s),
  'row_security', (select json_build_object('n', count(*), 'md5', md5(string_agg(x, '|' order by x))) from (
    select n.nspname || '.' || c.relname || ':' || c.relrowsecurity || ':' || c.relforcerowsecurity as x
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname in ('public', 'admin', 'storage') and c.relkind in ('r', 'p') and c.relrowsecurity) s),
  'policies', (select json_build_object('n', count(*), 'md5', md5(string_agg(x, '|' order by x))) from (
    select schemaname || '.' || tablename || '.' || policyname || ':' || permissive || ':' || array_to_string(roles, ',') || ':' || cmd || ':' ||
           coalesce(qual, '') || ':' || coalesce(with_check, '') as x
      from pg_policies where schemaname in ('public', 'admin', 'storage', 'realtime')) s),
  'triggers', (select json_build_object('n', count(*), 'md5', md5(string_agg(x, '|' order by x))) from (
    select pg_get_triggerdef(t.oid) as x from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
     where not t.tgisinternal and (n.nspname in ('public', 'admin') or t.tgname in ('on_auth_user_created', 'trg_image_cdn_purge'))) s),
  'indexes', (select json_build_object('n', count(*), 'md5', md5(string_agg(indexdef, '|' order by indexdef))) from pg_indexes where schemaname in ('public', 'admin')),
  'views', (select json_build_object('n', count(*), 'md5', md5(string_agg(schemaname || '.' || viewname || ':' || definition, '|' order by viewname))) from pg_views where schemaname in ('public', 'admin')),
  'default_privileges', (select json_build_object('n', count(*), 'md5', md5(string_agg(x, '|' order by x))) from (
    select pg_get_userbyid(d.defaclrole) || ':' || coalesce(n.nspname, '') || ':' || d.defaclobjtype::text || ':' || d.defaclacl::text as x
      from pg_default_acl d left join pg_namespace n on n.oid = d.defaclnamespace
     where coalesce(n.nspname, '') in ('', 'public', 'admin')) s),
  'realtime_tables', (select json_build_object('n', count(*), 'md5', md5(string_agg(schemaname || '.' || tablename, '|' order by schemaname, tablename))) from pg_publication_tables where pubname = 'supabase_realtime'),
  'extensions', (select string_agg(extname, ',' order by extname) from pg_extension),
  'accounts', (select count(*) from auth.users),
  'files', (select count(*) from storage.objects),
  'buckets', (select string_agg(id || ':' || public, ',' order by id) from storage.buckets),
  'migrations', (select count(*) from supabase_migrations.schema_migrations),
  'jobs', (select string_agg(jobname, ',' order by jobname) from cron.job),
  'row_counts', (select json_object_agg(t, n) from (
    select c.table_schema || '.' || c.table_name as t,
           (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from %I.%I', c.table_schema, c.table_name), false, true, '')))[1]::text::bigint as n
      from information_schema.tables c where c.table_schema in ('public', 'admin') and c.table_type = 'BASE TABLE') s)
) as fp;
