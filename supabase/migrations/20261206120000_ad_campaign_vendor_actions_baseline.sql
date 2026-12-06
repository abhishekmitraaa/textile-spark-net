-- ─────────────────────────────────────────────────────────────────────────────
-- The vendor campaign actions, as production has them (2026-12-06)
--
-- pause_ad_campaign_by_vendor, resume_ad_campaign and resubmit_ad_campaign have no creating migration in this repo
-- (found by the 2026-10-18 migration audit); later migrations patched them in place. This file records production's
-- definitions and grants as they stand on 2026-12-06, so the repo holds every function the app calls. It was recorded
-- in the ledger without being run: running it on production changes nothing (pg_get_functiondef's own text).
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.pause_ad_campaign_by_vendor(p_ad_id uuid, p_reason_code text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_cur text;
begin
  if not public.ad_owner(p_ad_id) then
    raise exception 'not authorized: only the campaign owner can pause it' using errcode = '42501';
  end if;
  select status into v_cur from public.advertisements where id = p_ad_id;
  if v_cur is null then
    raise exception 'no advertisements row with id %', p_ad_id using errcode = 'P0002';
  end if;
  if v_cur not in ('active', 'scheduled') then
    raise exception 'campaign % is %, only a running or scheduled campaign can be paused', p_ad_id, v_cur
      using errcode = 'P0001';
  end if;
  perform public.ad_apply_decision(p_ad_id, 'paused_by_vendor', 'paused', p_reason_code, null, null, null, null);
end $function$;

CREATE OR REPLACE FUNCTION public.resubmit_ad_campaign(p_ad_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_cur text;
begin
  if not (public.ad_owner(p_ad_id) or public.ad_moderator()) then
    raise exception 'not authorized: only the campaign owner can resubmit it' using errcode = '42501';
  end if;

  select status into v_cur from public.advertisements where id = p_ad_id;
  if v_cur is null then
    raise exception 'no advertisements row with id %', p_ad_id using errcode = 'P0002';
  end if;
  if v_cur <> 'changes_requested' then
    raise exception 'campaign % is %, only a changes_requested campaign can be resubmitted', p_ad_id, v_cur
      using errcode = 'P0001';
  end if;

  perform public.ad_apply_decision(
    p_ad_id, 'pending_review', 'resubmitted', null, null, null, null, null);
end $function$;

CREATE OR REPLACE FUNCTION public.resume_ad_campaign(p_ad_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_cur text; v_target text; v_is_admin boolean := public.ad_moderator();
begin
  select status into v_cur from public.advertisements where id = p_ad_id for update;
  if v_cur is null then
    raise exception 'no advertisements row with id %', p_ad_id using errcode = 'P0002';
  end if;

  if v_cur = 'paused_by_admin' then
    if not v_is_admin then
      raise exception 'not authorized: this campaign was paused by Cosora and only an admin can resume it'
        using errcode = '42501';
    end if;
  elsif v_cur in ('paused_by_vendor', 'paused') then
    if not (public.ad_owner(p_ad_id) or v_is_admin) then
      raise exception 'not authorized: only the campaign owner or an admin can resume it' using errcode = '42501';
    end if;
  else
    raise exception 'campaign % is %, only a paused campaign can be resumed', p_ad_id, v_cur
      using errcode = 'P0001';
  end if;

  -- The paused time goes back on the end date (SH-088): the time since the later of the pause and the start date, so
  -- a pause that was over before the campaign started adds nothing. Seal placements keep running while paused (the
  -- badge stays on the profile), so they get nothing back. A refusal below undoes this with the rest of the call.
  update public.advertisements a
     set ends_at = a.ends_at + greatest(interval '0', now() - greatest(a.paused_at, a.starts_at))
   where a.id = p_ad_id
     and a.paused_at is not null
     and a.ends_at is not null
     and cardinality(public.ad_seal_sources(a.placement)) = 0;

  v_target := public.ad_target_live_status(p_ad_id);
  if v_target = 'expired' then
    raise exception 'campaign % ended while it was paused; it cannot be resumed', p_ad_id
      using errcode = 'P0001';
  end if;

  perform public.ad_apply_decision(
    p_ad_id, v_target, 'resumed', null, null,
    case when v_is_admin then auth.uid() else null end, null, null);
  -- AR-L14: Cosora paused it, so Cosora tells the seller it runs again (a seller resuming their own needs no notice).
  if v_cur = 'paused_by_admin' then
    perform public.notify((select a.vendor_id from public.advertisements a where a.id = p_ad_id), 'ad_resumed',
      'Your campaign is running again',
      'Cosora has resumed your campaign. The time it was paused has been added to its end date.');
  end if;
  return v_target;
end $function$;

revoke all on function public.pause_ad_campaign_by_vendor(uuid, text) from public, anon;
revoke all on function public.resume_ad_campaign(uuid) from public, anon;
revoke all on function public.resubmit_ad_campaign(uuid) from public, anon;
grant execute on function public.pause_ad_campaign_by_vendor(uuid, text) to authenticated, service_role;
grant execute on function public.resume_ad_campaign(uuid) to authenticated, service_role;
grant execute on function public.resubmit_ad_campaign(uuid) to authenticated, service_role;
