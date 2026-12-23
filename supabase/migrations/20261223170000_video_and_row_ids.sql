-- Security audit 2026-12-23, two results of the deeper pass that its report left out or got wrong.
--
-- 1. A video's Bunny id must be one Cosora issued to that seller (D5).
--    bunny-delete-video takes the owner and the Bunny id from the product_videos row, but a browser writes that id. A
--    seller could save a draft naming another seller's id (readable on every live video) and delete it: the function saw
--    "your own row" and deleted the other seller's file. bunny_upload_slot_claim/_record already keep which id was issued
--    to whom, so the row is now held to it. No Bunny videos exist today, so nothing was reachable.
-- 2. The Bunny host is on the allowlist (20261223150000 left it empty). Uploads return to Bunny by themselves once its
--    account is paid (bunny-upload-url), and every one of them would then have been refused. The value is the project's
--    BUNNY_CDN_HOSTNAME, matched by its digest on 2026-12-23. A new Bunny library needs its host added here too.
-- 3. A row's id never changes from a browser (D6). A review's author could change its id after it was reported: staff
--    then "removed" an id that no longer existed, the report closed as removed and the review stayed up.

begin;

insert into admin.allowed_media_hosts (host, note)
values ('vz-0977f502-156.b-cdn.net', 'Cosora''s Bunny Stream library (BUNNY_CDN_HOSTNAME)')
on conflict (host) do nothing;

create or replace function public.listing_media_urls_check()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_bad boolean := false;
begin
  -- Jobs, migrations, the service role, product-thumbs and sample seeding write directly.
  if admin.trusted_caller() then
    return new;
  end if;

  if tg_table_name = 'product_images' then
    v_bad := (tg_op = 'INSERT' or new.url is distinct from old.url)
             and not public.cosora_media_url_ok(new.url, false);

  elsif tg_table_name = 'catalogues' then
    v_bad := ((tg_op = 'INSERT' or new.file_url  is distinct from old.file_url ) and not public.cosora_media_url_ok(new.file_url,  false))
          or ((tg_op = 'INSERT' or new.cover_url is distinct from old.cover_url) and not public.cosora_media_url_ok(new.cover_url, false));

  elsif tg_table_name = 'product_videos' then
    if new.bunny_video_id is not null
       and (tg_op = 'INSERT' or new.bunny_video_id is distinct from old.bunny_video_id)
       and not exists (select 1 from admin.bunny_upload_slots s
                        where s.vendor_id = new.vendor_id and s.bunny_video_id = new.bunny_video_id) then
      raise exception 'This video wasn''t uploaded from your account. Upload it again.'
        using errcode = '42501', hint = 'bunny_video_id';
    end if;
    v_bad := ((tg_op = 'INSERT' or new.video_url     is distinct from old.video_url    ) and not public.cosora_media_url_ok(new.video_url,     true))
          or ((tg_op = 'INSERT' or new.thumbnail_url is distinct from old.thumbnail_url) and not public.cosora_media_url_ok(new.thumbnail_url, true));
  end if;

  if v_bad then
    raise exception 'Listing media must be uploaded to Cosora, not linked from another site.'
      using errcode = '22023', hint = 'listing_media_url';
  end if;
  return new;
end
$function$;
revoke all on function public.listing_media_urls_check() from public, anon, authenticated;

create or replace function admin.row_id_fixed()
 returns trigger
 language plpgsql
 set search_path to ''
as $function$
begin
  raise exception 'A row''s id can''t be changed.' using errcode = '42501';
end
$function$;
revoke all on function admin.row_id_fixed() from public, anon, authenticated;

do $ids$
declare t text;
begin
  foreach t in array array['reviews', 'product_reviews', 'service_reviews', 'products', 'product_videos', 'catalogues'] loop
    execute format('drop trigger if exists trg_row_id_fixed on public.%I', t);
    execute format('create trigger trg_row_id_fixed before update on public.%I for each row
                    when (old.id is distinct from new.id and current_user = ''authenticated'') execute function admin.row_id_fixed()', t);
  end loop;
end
$ids$;

do $check$
begin
  if (select count(*) from pg_trigger where tgname = 'trg_row_id_fixed' and not tgisinternal) <> 6 then
    raise exception 'self-check: an id guard is missing';
  end if;
  if not public.cosora_media_url_ok('https://vz-0977f502-156.b-cdn.net/00000000-0000-4000-8000-000000000000/play_480p.mp4', true)
     or public.cosora_media_url_ok('https://vz-other.b-cdn.net/00000000-0000-4000-8000-000000000000/play_480p.mp4', true) then
    raise exception 'self-check: the Bunny allowlist doesn''t hold';
  end if;
end
$check$;

commit;
