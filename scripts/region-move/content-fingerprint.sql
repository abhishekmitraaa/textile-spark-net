-- Region move: the CONTENTS of every table, hashed row by row (fingerprint.sql only counts rows, so it can't see an edit
-- to an existing row). Run the same file on both databases; both refs are normalised. storage.objects compares path,
-- size and type only: the Storage copy gives each file a new version and timestamps.
set timezone = 'UTC';
set datestyle = 'ISO, MDY';
set intervalstyle = 'postgres';
set extra_float_digits = 1;
set bytea_output = 'hex';
set statement_timeout = '300s';
select json_object_agg(t, h order by t) as fp from (
  select c.table_schema || '.' || c.table_name as t,
         (xpath('/row/h/text()', query_to_xml(format(
           $q$select count(*) || ':' || coalesce(sum(hashtextextended(replace(replace(x::text, 'vxdhhgdfubqedfpwfyrb', 'REF'), 'fjvwzcvaycjbzazcfpkj', 'REF'), 0)::numeric), 0) as h from %I.%I x$q$,
           c.table_schema, c.table_name), false, true, '')))[1]::text as h
    from information_schema.tables c
   where c.table_type = 'BASE TABLE' and c.table_name <> 'embed_query_rate_limit' -- temporary counters, not frozen
     and (c.table_schema in ('public', 'admin') or (c.table_schema = 'auth' and c.table_name in ('users', 'identities')))
  union all
  select 'storage.objects (path, size, type)',
         (select count(*) || ':' || coalesce(sum(hashtextextended(bucket_id || '/' || name || '|' || coalesce(metadata->>'size', '') || '|' || coalesce(metadata->>'mimetype', ''), 0)::numeric), 0) from storage.objects)
) s;
