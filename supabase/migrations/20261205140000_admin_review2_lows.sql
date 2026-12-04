-- Cosora-Admin review 2026-12-04, second pass: the database Low items (AR2-L2, L3, L5, L7; Mitra, 2026-12-05:
-- "continue to the lows").
--
-- L2  Seven older versions of admin functions were still callable by browsers. Five skip the "changed since you
--     loaded it" check (they pass null where the newer version checks), two return every row unpaged. Cosora-Admin calls
--     only the newer versions. They are not dropped: admin_feature_flag_set(5 arguments) calls the 4-argument one
--     inside, and each old one only wraps a newer one. Browsers lose EXECUTE on them; the owner keeps it.
-- L3  public.csp_violations (written by anyone through csp_report_ingest) had no retention: rows not seen for 90 days
--     are deleted daily (job csp-violations-prune, 03:33 UTC).
-- L5  approve_ad_campaign() granted a Trusted Seal or certificate badge at approval even when the campaign was booked
--     to start later, so the badge showed before the paid days. A scheduled campaign now gets it from
--     sweep_ad_schedules() when it goes live. Patched from the live text (identical on production and the local stack,
--     CR stripped, 2026-12-05).
-- L7  Indexes for two foreign keys without one, and a key for the two admin logs without a primary key.

-- L2 -------------------------------------------------------------------------------------------------------------
do $l2$
declare
  f text;
begin
  foreach f in array array[
    'public.admin_premises_photo_review(uuid,boolean,text)',
    'public.set_vendor_document_verified(uuid,boolean,text)',
    'public.admin_review_report_decide(text,uuid,text,text)',
    'public.admin_support_claim(uuid)',
    'public.admin_feature_flag_set(text,boolean,uuid[],text)',
    'public.admin_billing_incidents(boolean)',
    'public.admin_review_reports_list(text)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('comment on function %s is %L', f,
      'Superseded (Cosora-Admin review 2026-12-04, AR2-L2): browsers call the newer version with the same name. Kept for '
      || 'callers inside the database; not executable by anon or authenticated.');
  end loop;
end
$l2$;

-- L3 -------------------------------------------------------------------------------------------------------------
create or replace function admin.csp_violations_prune()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  delete from public.csp_violations v where v.last_seen < now() - interval '90 days';
  get diagnostics v_n = row_count;
  return v_n;
end
$$;
revoke all on function admin.csp_violations_prune() from public, anon, authenticated;

select cron.unschedule(j.jobid) from cron.job j where j.jobname = 'csp-violations-prune';
select cron.schedule('csp-violations-prune', '33 3 * * *', $job$ select admin.csp_violations_prune(); $job$);

-- L5 -------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.approve_ad_campaign(p_ad_id uuid, p_note text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_cur text; v_target text; v_ad public.advertisements; s text;
begin
  if not public.ad_moderator() then
    raise exception 'not authorized: approving a campaign requires the super_admin or ads_moderator role'
      using errcode = '42501';
  end if;

  select * into v_ad from public.advertisements where id = p_ad_id for update;
  if v_ad.id is null then
    raise exception 'no advertisements row with id %', p_ad_id using errcode = 'P0002';
  end if;
  v_cur := v_ad.status;

  if v_cur <> 'pending_review' then
    raise exception 'campaign % is %, only a pending_review campaign can be approved', p_ad_id, v_cur
      using errcode = 'P0001';
  end if;

  -- The days that were paid for start now, not when the order was paid (SH-088): the time in review, and any time
  -- spent on "changes needed", is not the seller's to lose. A campaign booked to start later keeps its dates.
  if v_ad.starts_at is not null and v_ad.ends_at is not null and v_ad.starts_at <= now() then
    update public.advertisements
       set ends_at = now() + (ends_at - starts_at),
           starts_at = now()
     where id = p_ad_id;
    select * into v_ad from public.advertisements where id = p_ad_id;
  end if;

  v_target := public.ad_target_live_status(p_ad_id);
  if v_target = 'expired' then
    raise exception 'campaign % has already ended; approving it would publish nothing', p_ad_id
      using errcode = 'P0001';
  end if;

  perform public.ad_apply_decision(
    p_ad_id, v_target, 'approved', null, p_note, auth.uid(),
    case when v_target = 'scheduled'
         then 'Your campaign was approved and is scheduled'
         else 'Your campaign was approved and is now live' end,
    p_note);

  -- The badge runs to the campaign's end as it now stands, from the day the campaign starts: a campaign booked to
  -- start later gets it from sweep_ad_schedules() when it goes live (AR2-L5, 2026-12-05). It used to be granted at
  -- approval, so the badge showed before the paid days began.
  if v_target = 'active' then
    foreach s in array public.ad_seal_sources(v_ad.placement) loop
      perform public.grant_ad_verification(
        v_ad.vendor_id, s, coalesce(v_ad.ends_at, now() + interval '30 days'));
    end loop;
  end if;

  return v_target;
end $function$;

CREATE OR REPLACE FUNCTION public.sweep_ad_schedules()
 RETURNS TABLE(promoted integer, expired integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare r record; v_promoted int := 0; v_expired int := 0; v_ad public.advertisements; s text;
begin
  for r in
    select id from public.advertisements
     where status = 'scheduled'
       and starts_at is not null and starts_at <= now()
       and (ends_at is null or ends_at > now())
     order by starts_at
  loop
    perform public.ad_apply_decision(
      r.id, 'active', 'promoted', null, null, null,
      'Your campaign has started', null);
    -- A campaign approved before its start date gets its badge now, when its paid days begin (AR2-L5).
    select * into v_ad from public.advertisements where id = r.id;
    foreach s in array public.ad_seal_sources(v_ad.placement) loop
      perform public.grant_ad_verification(
        v_ad.vendor_id, s, coalesce(v_ad.ends_at, now() + interval '30 days'));
    end loop;
    v_promoted := v_promoted + 1;
  end loop;

  for r in
    select id from public.advertisements a
     where a.ends_at is not null and a.ends_at <= now()
       and (a.status in ('active', 'scheduled')
            -- Paused: only when it holds no days. It holds them when the pause began before the end date and the
            -- campaign isn't a seal (resume_ad_campaign gives exactly that time back).
            or (a.status in ('paused_by_vendor', 'paused_by_admin', 'paused')
                and (a.paused_at is null
                     or a.paused_at >= a.ends_at
                     or cardinality(public.ad_seal_sources(a.placement)) > 0)))
     order by a.ends_at
  loop
    perform public.ad_apply_decision(
      r.id, 'expired', 'expired', null, null, null,
      'Your campaign has finished its run', null);
    v_expired := v_expired + 1;
  end loop;

  return query select v_promoted, v_expired;
end $function$;

-- L7 -------------------------------------------------------------------------------------------------------------
create index if not exists followed_digest_log_vendor_id_idx on admin.followed_digest_log (vendor_id);
create index if not exists product_first_live_vendor_id_idx on admin.product_first_live (vendor_id);

do $l7$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'admin.buyer_contact_reveals'::regclass and contype = 'p') then
    alter table admin.buyer_contact_reveals add column id bigint generated always as identity primary key;
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'admin.support_purge_log'::regclass and contype = 'p') then
    alter table admin.support_purge_log add column id bigint generated always as identity primary key;
  end if;
end
$l7$;

-- Self-check ------------------------------------------------------------------------------------------------------
do $check$
declare
  f text;
begin
  foreach f in array array[
    'public.admin_premises_photo_review(uuid,boolean,text)',
    'public.set_vendor_document_verified(uuid,boolean,text)',
    'public.admin_review_report_decide(text,uuid,text,text)',
    'public.admin_support_claim(uuid)',
    'public.admin_feature_flag_set(text,boolean,uuid[],text)',
    'public.admin_billing_incidents(boolean)',
    'public.admin_review_reports_list(text)'
  ] loop
    if has_function_privilege('authenticated', f, 'execute') or has_function_privilege('anon', f, 'execute') then
      raise exception 'AR2-L2: % is still executable by a browser role', f;
    end if;
  end loop;
  -- The newer versions stay callable.
  if not has_function_privilege('authenticated', 'public.admin_feature_flag_set(text,boolean,uuid[],text,timestamp with time zone)', 'execute')
     or not has_function_privilege('authenticated', 'public.set_vendor_document_verified(uuid,boolean,text,timestamp with time zone)', 'execute') then
    raise exception 'AR2-L2: a newer version lost EXECUTE';
  end if;
  if not exists (select 1 from cron.job where jobname = 'csp-violations-prune') then
    raise exception 'AR2-L3: the prune job is missing';
  end if;
  if position('v_target = ''active''' in pg_get_functiondef('public.approve_ad_campaign(uuid,text)'::regprocedure)) = 0
     or position('grant_ad_verification' in pg_get_functiondef('public.sweep_ad_schedules()'::regprocedure)) = 0 then
    raise exception 'AR2-L5: the badge grant did not move';
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'admin.buyer_contact_reveals'::regclass and contype = 'p')
     or not exists (select 1 from pg_constraint where conrelid = 'admin.support_purge_log'::regclass and contype = 'p') then
    raise exception 'AR2-L7: a primary key is missing';
  end if;
end
$check$;
