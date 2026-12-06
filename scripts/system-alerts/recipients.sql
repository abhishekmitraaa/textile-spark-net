-- Embedding-pipeline alerts reach the staff chosen for system alerts, in Cosora-Admin and by email (Mitra, 2026-12-07:
-- "the embedding alerts will come to the admin account i'll create for myself plus the tech team account and me and
-- then tech team on email"; migration 20261207100000_system_alert_recipients.sql). Local stack; rolls back.
--
--   docker exec -i supabase_db_localstack psql -U postgres -v ON_ERROR_STOP=1 < scripts/system-alerts/recipients.sql
--
-- 1. With nobody chosen, every active super admin is told (an alert never goes nowhere).
-- 2. Once someone is chosen, only the chosen staff are told: an in-app notice each, and an email queued each.
-- 3. The embedding health check sends its alert through admin.system_alert_send().
-- 4. Only a super admin can choose; the list function shows who is chosen; browsers can't read the column directly.
begin;

do $t$
declare
  v_a uuid; v_b uuid; v_c uuid;
  v_n int;
  v_list jsonb;
begin
  -- Three active super admins; the pipeline fails on the next check.
  select ids[1], ids[2], ids[3] into v_a, v_b, v_c
    from (select array_agg(id order by created_at) ids
            from (select au.id, au.created_at from admin.admin_users au join public.profiles p on p.id = au.id
                   where au.admin_role = 'super_admin' order by au.is_active desc, au.created_at limit 3) s) x;
  if v_c is null then raise exception 'fixture: need three super admins'; end if;
  update admin.admin_users set is_active = (id in (v_a, v_b, v_c));
  delete from public.notifications where kind = 'system';
  -- Emails are queued only where notification_delivery is on (it is on for everyone on production).
  update public.feature_flags set enabled = true where key = 'notification_delivery';

  -- 1. nobody chosen
  perform admin.system_alert_send('Embedding pipeline: CRITICAL', 'fixture', 'test:1');
  select count(*) into v_n from public.notifications where kind = 'system';
  if v_n <> 3 then raise exception 'FAIL 1: % in-app notices with nobody chosen, want 3 (every super admin)', v_n; end if;
  raise notice 'ok 1: nobody chosen → every super admin';

  -- 4a. choosing needs a super admin
  perform set_config('request.jwt.claims', json_build_object('sub', v_a, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  perform public.admin_system_alerts_set(v_b, true);
  v_list := public.admin_system_alerts_list();
  perform set_config('role', 'postgres', true);
  if not exists (select 1 from jsonb_array_elements(v_list) e where (e->>'id')::uuid = v_b and (e->>'system_alerts')::boolean) then
    raise exception 'FAIL 4: the list does not show the chosen admin: %', v_list;
  end if;
  if has_column_privilege('authenticated', 'admin.admin_users', 'system_alerts', 'select') then
    raise exception 'FAIL 4: browsers can read admin.admin_users.system_alerts';
  end if;
  raise notice 'ok 4: a super admin chooses; the list shows it';

  -- 2. only the chosen admin, in-app and email. Back to OK first so the next failure is a new alert.
  delete from public.notifications where kind = 'system';
  perform admin.system_alert_send('Embedding pipeline: CRITICAL', 'fixture', 'test:2');
  select count(*) into v_n from public.notifications where kind = 'system';
  if v_n <> 1 or not exists (select 1 from public.notifications where kind = 'system' and profile_id = v_b) then
    raise exception 'FAIL 2: % in-app notices, want 1 for the chosen admin', v_n;
  end if;
  if not exists (select 1 from admin.notification_outbox where profile_id = v_b and template_key = 'system_alert' and channel = 'email' and dedupe_key like 'system_alert:test:2:%') then
    raise exception 'FAIL 2: no email queued for the chosen admin';
  end if;
  if exists (select 1 from admin.notification_outbox where profile_id in (v_a, v_c) and template_key = 'system_alert' and dedupe_key like 'system_alert:test:2:%') then
    raise exception 'FAIL 2: an email was queued for an admin who was not chosen';
  end if;
  raise notice 'ok 2: chosen admin told in-app and by email';

  -- 3.
  if pg_get_functiondef('public.record_embedding_pipeline_health()'::regprocedure) !~ 'admin\.system_alert_send\(' then
    raise exception 'FAIL 3: the embedding health check does not send through admin.system_alert_send()';
  end if;
  raise notice 'ok 3: the health check sends through system_alert_send';

  -- 4b. a non-super-admin can't choose
  update admin.admin_users set admin_role = 'support' where id = v_c;
  perform set_config('request.jwt.claims', json_build_object('sub', v_c, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  begin
    perform public.admin_system_alerts_set(v_c, true);
    raise exception 'FAIL 4: a support admin chose system alerts';
  exception when insufficient_privilege then null;
  end;
  perform set_config('role', 'postgres', true);
  raise notice 'ok 4b: only a super admin chooses';
end
$t$;

rollback;
