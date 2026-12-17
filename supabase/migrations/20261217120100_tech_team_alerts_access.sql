-- What the tech team role does (Mitra, 2026-12-17: "make a seperate alerts option and all the alerts should come there
-- and the tech team should have access to that"). Cosora-Admin now lists alerts on their own page (Alerts) instead of
-- above every page.
--
--   * Every active tech team member gets the system alerts (the embedding pipeline), on Cosora-Admin's Alerts page and
--     by email once Resend is set up, on top of the people ticked on Admins › System alerts (every super admin while
--     nobody is ticked, as before). Nobody who got them before stops getting them.
--   * The tech team reads System Health: the seven functions behind it admitted super admins and vendor ops; they now
--     admit the tech team too. Each body is taken from the database and only its role list changes.
--   * A manager may give the role (admin.is_team_role); Cosora-Admin's roles.ts, admin-invite and admin-staff list it.
--
-- Cosora-Admin mirrors this in src/lib/roles.ts (SECTION_READ alerts and system-health, TEAM_ROLES).

begin;

create or replace function admin.is_team_role(p_role public.admin_role_type)
returns boolean
language sql
immutable
set search_path = ''
as $function$
  select p_role in ('product_moderator', 'vendor_ops', 'ads_moderator', 'finance_admin', 'support', 'account_manager',
                    'delivery_team', 'tech_team')
$function$;

-- Who is told: the ticked staff (else every active super admin), and every active tech team member.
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
  union
  select au.id from admin.admin_users au
   where au.is_active and au.admin_role = 'super_admin' and not exists (select 1 from marked)
  union
  select au.id from admin.admin_users au
   where au.is_active and au.admin_role = 'tech_team'
$function$;
revoke all on function admin.system_alert_recipients() from public, anon, authenticated;

-- System Health's readers: the same body with the tech team added to its role list.
do $widen$
declare
  f   regprocedure;
  def text;
  out text;
begin
  foreach f in array array[
    'public.admin_embedding_pipeline_health(integer)'::regprocedure,
    'public.admin_engagement_event_failures(integer)'::regprocedure,
    'public.admin_cron_status()'::regprocedure,
    'public.admin_embedding_usage(integer)'::regprocedure,
    'public.admin_csp_violations(integer)'::regprocedure,
    'public.admin_web_vitals_summary(integer)'::regprocedure,
    'public.admin_notification_health()'::regprocedure
  ] loop
    def := pg_get_functiondef(f);
    if position('tech_team' in def) > 0 then continue; end if;
    out := replace(def, $q$('super_admin', 'vendor_ops')$q$, $q$('super_admin', 'vendor_ops', 'tech_team')$q$);
    out := replace(out, $q$array['super_admin', 'vendor_ops']$q$, $q$array['super_admin', 'vendor_ops', 'tech_team']$q$);
    if out = def then
      raise exception 'tech team: % has no role list to widen', f;
    end if;
    execute out;
  end loop;
end
$widen$;

-- Self-check.
do $check$
declare
  f regprocedure;
begin
  if not admin.is_team_role('tech_team') or admin.is_team_role('super_admin') or admin.is_team_role('manager') then
    raise exception 'self-check: admin.is_team_role() is wrong';
  end if;
  if position('tech_team' in pg_get_functiondef('admin.system_alert_recipients()'::regprocedure)) = 0 then
    raise exception 'self-check: system alerts do not reach the tech team';
  end if;
  foreach f in array array[
    'public.admin_embedding_pipeline_health(integer)'::regprocedure,
    'public.admin_engagement_event_failures(integer)'::regprocedure,
    'public.admin_cron_status()'::regprocedure,
    'public.admin_embedding_usage(integer)'::regprocedure,
    'public.admin_csp_violations(integer)'::regprocedure,
    'public.admin_web_vitals_summary(integer)'::regprocedure,
    'public.admin_notification_health()'::regprocedure
  ] loop
    if position('tech_team' in pg_get_functiondef(f)) = 0 then
      raise exception 'self-check: % does not admit the tech team', f;
    end if;
    if not (select prosecdef from pg_proc where oid = f) then
      raise exception 'self-check: % is no longer SECURITY DEFINER', f;
    end if;
    if has_function_privilege('anon', f, 'EXECUTE') then
      raise exception 'self-check: anon can call %', f;
    end if;
  end loop;
  if has_function_privilege('authenticated', 'admin.system_alert_recipients()', 'EXECUTE') then
    raise exception 'self-check: a browser role can list system alert recipients';
  end if;
end
$check$;

commit;
