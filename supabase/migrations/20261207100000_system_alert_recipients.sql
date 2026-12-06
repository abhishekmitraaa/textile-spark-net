-- System alerts reach the staff chosen for them, in Cosora-Admin and by email (Mitra, 2026-12-07: "the embedding
-- alerts will come to the admin account i'll create for myself plus the tech team account and me and then tech team on
-- email").
--
-- Before: an embedding-pipeline failure wrote a notice for every active admin, which no screen showed (the 'system'
-- kind is staff-only and Cosora-Admin had no list of a person's own notices), and posted to a webhook address that was
-- never set. Now:
--   * admin.admin_users.system_alerts marks who gets system alerts. A super admin sets it on Cosora-Admin › Admins
--     (admin_system_alerts_set, in the Admin Log through admin_users' audit trigger; admin_system_alerts_list reads it).
--     With nobody marked, every active super admin gets them, so an alert never goes nowhere.
--   * admin.system_alert_send(title, body, dedupe) writes each recipient's notice (Cosora-Admin shows them under the
--     bell) and queues an email through the notification outbox (template system_alert). Email goes out once Resend is
--     set up (RESEND_API_KEY); until then the email waits in the outbox, and the notice is there regardless.
--   * record_embedding_pipeline_health() sends through it, still once per failure (a change from OK). The webhook stays
--     as it was: it does nothing without an address.
-- Guarded on record_embedding_pipeline_health's body as of 2026-12-07.

begin;

do $guard$
begin
  if md5(replace(pg_get_functiondef('public.record_embedding_pipeline_health()'::regprocedure), E'\r', ''))
     <> 'c613b2b925bd47e55fca33404b8afac5' then
    raise exception 'guard: public.record_embedding_pipeline_health is not the 2026-12-07 body';
  end if;
end
$guard$;

alter table admin.admin_users add column if not exists system_alerts boolean not null default false;
comment on column admin.admin_users.system_alerts is
  'Gets system alerts (the embedding pipeline): a notice in Cosora-Admin and an email. Set by a super admin (2026-12-07).';

-- Who is told: the marked active staff, else every active super admin.
create or replace function admin.system_alert_recipients()
 returns setof uuid
 language sql
 stable security definer
 set search_path to ''
as $function$
  with marked as (
    select au.id from admin.admin_users au where au.is_active and au.system_alerts
  )
  select id from marked
  union all
  select au.id from admin.admin_users au
   where au.is_active and au.admin_role = 'super_admin' and not exists (select 1 from marked)
$function$;
revoke all on function admin.system_alert_recipients() from public, anon, authenticated;

insert into admin.notification_templates (key, channel, locale, subject, body, cta_label, cta_path, transactional, email_switch)
select 'system_alert', 'email', 'en', 'Cosora system alert: {{title}}',
       E'{{title}}\n\n{{body}}\n\nOpen Cosora-Admin › System Health to see the pipeline''s history and its jobs.',
       null, null, true, null
 where not exists (select 1 from admin.notification_templates where key = 'system_alert' and channel = 'email' and locale = 'en');

-- One alert to every recipient: the notice, and an email in the outbox (deduplicated per alert and person).
create or replace function admin.system_alert_send(p_title text, p_body text, p_dedupe text)
 returns integer
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  r uuid;
  n integer := 0;
begin
  for r in select admin.system_alert_recipients() loop
    if not exists (select 1 from public.profiles p where p.id = r) then continue; end if;
    insert into public.notifications (profile_id, kind, title, body)
    values (r, 'system', left(p_title, 200), left(p_body, 2000));
    begin
      perform public.notify_deliver(r, 'system_alert',
        jsonb_build_object('title', left(p_title, 200), 'body', left(p_body, 2000)),
        'system_alert:' || p_dedupe || ':' || r, array['email']);
    exception when others then
      -- An email that can't be queued must not cost the notice, or the health check itself.
      raise warning 'system_alert_send: email not queued for %: %', r, sqlerrm;
    end;
    n := n + 1;
  end loop;
  return n;
end
$function$;
revoke all on function admin.system_alert_send(text, text, text) from public, anon, authenticated;

create or replace function public.record_embedding_pipeline_health()
 returns text
 language plpgsql
 security definer
 set search_path to 'public', 'extensions', 'pg_temp'
as $function$
declare
  h          record;
  v_previous text;
  v_log_id   bigint;
begin
  select * into h from public.embedding_pipeline_health();

  select status into v_previous
  from public.embedding_pipeline_health_log
  order by checked_at desc limit 1;

  insert into public.embedding_pipeline_health_log
    (status, reason, queue_depth, products_missing, rfqs_missing, videos_missing, vault_secret_ok)
  values
    (h.status, h.reason, h.queue_depth, h.products_missing, h.rfqs_missing, h.videos_missing, h.vault_secret_ok);

  if h.status <> 'OK' and (v_previous is null or v_previous = 'OK') then
    -- The staff chosen for system alerts (2026-12-07): a notice in Cosora-Admin and an email.
    perform admin.system_alert_send(
      'Embedding pipeline: ' || h.status,
      coalesce(h.reason, 'no reason reported')
        || ' (queue ' || coalesce(h.queue_depth, 0)
        || ', missing: ' || coalesce(h.products_missing, 0) || ' products / '
        || coalesce(h.rfqs_missing, 0) || ' RFQs / '
        || coalesce(h.videos_missing, 0) || ' videos)',
      'embedding:' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISSUS'));

    perform public.notify_embedding_alert_webhook(h.status, h.reason, h.queue_depth);
  end if;

  delete from public.embedding_pipeline_health_log
  where checked_at < now() - interval '90 days';

  return h.status;
end
$function$;

-- Cosora-Admin › Admins: who gets system alerts (super admins only).
create or replace function public.admin_system_alerts_list()
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
begin
  if not (public.is_admin() and public.admin_role() = 'super_admin') then
    raise exception 'not authorized: only a super admin sees who gets system alerts' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', au.id, 'admin_role', au.admin_role, 'system_alerts', au.system_alerts,
                                        'full_name', p.full_name)
                     order by au.system_alerts desc, au.created_at)
      from admin.admin_users au left join public.profiles p on p.id = au.id
     where au.is_active), '[]'::jsonb);
end
$function$;
revoke all on function public.admin_system_alerts_list() from public, anon;
grant execute on function public.admin_system_alerts_list() to authenticated;

create or replace function public.admin_system_alerts_set(p_admin uuid, p_on boolean)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if not (public.is_admin() and public.admin_role() = 'super_admin') then
    raise exception 'not authorized: only a super admin chooses who gets system alerts' using errcode = '42501';
  end if;
  update admin.admin_users set system_alerts = coalesce(p_on, false) where id = p_admin and is_active;
  if not found then
    raise exception 'no active admin %', p_admin using errcode = 'P0002';
  end if;
end
$function$;
revoke all on function public.admin_system_alerts_set(uuid, boolean) from public, anon;
grant execute on function public.admin_system_alerts_set(uuid, boolean) to authenticated;

do $check$
begin
  if has_function_privilege('authenticated', 'admin.system_alert_send(text, text, text)', 'execute') then
    raise exception 'self-check: a browser role can send system alerts';
  end if;
  if pg_get_functiondef('public.record_embedding_pipeline_health()'::regprocedure) !~ 'admin\.system_alert_send\(' then
    raise exception 'self-check: the embedding health check does not send through system_alert_send';
  end if;
  if not exists (select 1 from admin.notification_templates where key = 'system_alert' and channel = 'email' and active) then
    raise exception 'self-check: the system_alert email template is missing or inactive';
  end if;
end
$check$;

commit;
