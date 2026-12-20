-- A Bunny slot that never became a video no longer counts as "waiting to finish" (2026-12-20).
--
-- bunny-upload-url reserves a slot before it asks Bunny for the video. When Bunny refuses (its account ran out of
-- credit on 2026-12-06 and answers 401), the function now sends the seller's clip to Supabase Storage instead and
-- records the slot as 'not-created'. Without this, three such uploads in six hours would hit the open limit and tell
-- the seller "You have 3 video uploads waiting to finish". The slot still counts towards the 10 a day, so the limit on
-- what one account can send (security audit run-2 F-02) holds on the Storage path too.
--
-- Production's body (20261125100000) with one condition added.
begin;

create or replace function public.bunny_upload_slot_claim(p_vendor uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  c_daily constant int := 10;          -- BUNNY_DAILY_SLOTS: slots per seller per 24 hours
  c_open  constant int := 3;           -- BUNNY_OPEN_SLOTS: slots in the last 6 hours no video uses yet
  v_daily int;
  v_open  int;
  v_id    uuid;
begin
  if p_vendor is null then
    return jsonb_build_object('reason', 'not_vendor');
  end if;
  if not coalesce(public.seller_registered(p_vendor), false) then
    return jsonb_build_object('reason', 'registration_required');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('cosora.bunny_slot:' || p_vendor::text, 0));
  select count(*) into v_daily from admin.bunny_upload_slots s
   where s.vendor_id = p_vendor and s.created_at > now() - interval '24 hours';
  if v_daily >= c_daily then
    return jsonb_build_object('reason', 'daily_limit', 'limit', c_daily);
  end if;
  -- Six hours = bunny-upload-url's UPLOAD_WINDOW_SECONDS: after that a slot's signature has expired.
  -- 'not-created': Bunny refused the video, so there is nothing to finish.
  select count(*) into v_open from admin.bunny_upload_slots s
   where s.vendor_id = p_vendor and s.created_at > now() - interval '6 hours'
     and s.bunny_video_id is distinct from 'not-created'
     and not exists (select 1 from public.product_videos v
                      where v.vendor_id = p_vendor and v.bunny_video_id = s.bunny_video_id);
  if v_open >= c_open then
    return jsonb_build_object('reason', 'open_limit', 'limit', c_open);
  end if;
  insert into admin.bunny_upload_slots (vendor_id) values (p_vendor) returning id into v_id;
  return jsonb_build_object('slot_id', v_id);
end
$function$;

-- Self-check: still closed to browsers, and the new condition is in.
do $check$
begin
  if has_function_privilege('authenticated', 'public.bunny_upload_slot_claim(uuid)', 'EXECUTE')
     or has_function_privilege('anon', 'public.bunny_upload_slot_claim(uuid)', 'EXECUTE') then
    raise exception 'self-check: browsers can claim Bunny slots';
  end if;
  if position('not-created' in pg_get_functiondef('public.bunny_upload_slot_claim(uuid)'::regprocedure)) = 0 then
    raise exception 'self-check: a refused slot still counts as open';
  end if;
end
$check$;

commit;
