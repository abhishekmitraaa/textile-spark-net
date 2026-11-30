-- Region move: what the schema dump, fingerprint.sql and content-fingerprint.sql don't compare: scheduled jobs' commands,
-- Vault names, bucket limits, queues, event triggers, role settings, publications, whether materialized views are
-- filled, sequences and extensions. Run on both projects; explain every difference (2026-11-30: ensure_rls and an
-- unfilled customer_summary were only found here).
select json_build_object(
 'cron', (select json_object_agg(jobname, json_build_object('schedule', schedule, 'db', database, 'user', username, 'cmd', md5(replace(replace(command,'vxdhhgdfubqedfpwfyrb','REF'),'fjvwzcvaycjbzazcfpkj','REF')))) from cron.job),
 'vault', (select json_agg(name || ' | ' || coalesce(description,'') order by name) from vault.secrets),
 'buckets', (select json_object_agg(id, json_build_object('public', public, 'limit', file_size_limit, 'mime', allowed_mime_types, 'owner', owner_id)) from storage.buckets),
 'queues', (select json_object_agg(q.queue_name, q.is_partitioned::text || q.is_unlogged::text) from pgmq.list_queues() q),
 'queue_rows', (select json_build_object('waiting', (select count(*) from pgmq.q_embedding_jobs), 'archived', (select count(*) from pgmq.a_embedding_jobs))),
 'auth_counts', (select json_object_agg(t, n) from (select c.table_name t, (xpath('/row/n/text()', query_to_xml(format('select count(*) n from auth.%I', c.table_name), false, true, '')))[1]::text::bigint n from information_schema.tables c where table_schema='auth' and table_type='BASE TABLE') s),
 'auth_contents', (select json_object_agg(t, h) from (select c.table_name t, (xpath('/row/h/text()', query_to_xml(format('select coalesce(sum(hashtextextended(x::text,0)::numeric),0) h from auth.%I x', c.table_name), false, true, '')))[1]::text h from information_schema.tables c where table_schema='auth' and table_type='BASE TABLE' and table_name in ('identities','mfa_factors','sso_providers','custom_oauth_providers','oauth_clients','saml_providers','sso_domains')) s),
 'migrations', (select json_build_object('n', count(*), 'md5', md5(string_agg(version || coalesce(name,''), ',' order by version))) from supabase_migrations.schema_migrations),
 'role_settings', (select json_object_agg(coalesce(r.rolname,'ALL') || '@' || coalesce(d.datname,'*'), s.setconfig) from pg_db_role_setting s left join pg_roles r on r.oid=s.setrole left join pg_database d on d.oid=s.setdatabase),
 'publications', (select json_object_agg(pubname, json_build_object('all', puballtables, 'i', pubinsert, 'u', pubupdate, 'd', pubdelete, 't', pubtruncate)) from pg_publication),
 'replica_identity', (select json_object_agg(c.oid::regclass::text, c.relreplident::text) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','admin') and c.relkind='r' and c.relreplident <> 'd'),
 'event_triggers', (select json_agg(evtname || ':' || evtenabled::text order by evtname) from pg_event_trigger),
 'disabled_triggers', (select json_agg(tgrelid::regclass::text || '.' || tgname) from pg_trigger t where not tgisinternal and tgenabled <> 'O'),
 'matviews', (select json_object_agg(schemaname || '.' || matviewname, ispopulated) from pg_matviews),
 'not_valid_constraints', (select json_agg(conrelid::regclass::text || '.' || conname order by 1) from (select conrelid, conname from pg_constraint where not convalidated and connamespace in ('public'::regnamespace,'admin'::regnamespace)) x),
 'invalid_indexes', (select count(*) from pg_index where not indisvalid),
 'sequences', (select json_object_agg(schemaname || '.' || sequencename, coalesce(last_value, 0)) from pg_sequences where schemaname in ('public','admin','pgmq')),
 'extensions', (select json_object_agg(extname, extversion || ' in ' || extnamespace::regnamespace::text) from pg_extension),
 'schemas', (select json_agg(nspname order by nspname) from pg_namespace where nspname !~ '^pg_(toast|temp)'),
 'foreign_owned', (select json_agg(c.oid::regclass::text || ' ' || pg_get_userbyid(c.relowner) order by 1) from pg_class c where c.relnamespace in ('public'::regnamespace,'admin'::regnamespace) and c.relkind in ('r','v','m') and pg_get_userbyid(c.relowner) <> 'postgres')
) as fp;
