-- Security audit deep-dive finding D2 (2026-12-23): listing media must live on Cosora's own hosts,
-- not be hot-linked from a seller-controlled third-party site.
-- Full write-up: documentation/2026-12-23-security-pentest.md (D2).
--
-- THE PROBLEM
-- The URL guards for avatars, logos, banners, review photos and RFQ images already reject outside
-- hosts (admin.own_storage_url, in the image_urls_check / photo_urls_check triggers). But three
-- columns are validated only by CHECK constraints that call public.storage_url_plain(), whose
-- "outside address returns true" escape (there for parked CSV bulk-import links) lets a seller
-- store ANY host:
--   * product_images.url
--   * product_videos.video_url / thumbnail_url
--   * catalogues.file_url / cover_url
-- Proven in the deep-dive: a seller set product_images.url to https://attacker-zone.b-cdn.net/p.jpg
-- and it survived moderation to live; the buyer-app CSP allows *.b-cdn.net, so it loads in buyers'
-- browsers. Failure modes: (1) a seller-controlled host logs every viewing buyer's IP/UA (tracking
-- beacon); (2) bait-and-switch — a moderator approves compliant bytes, the seller swaps them later
-- at their own host, so moderation is meaningless for off-site media; (3) broken listings Cosora
-- can't fix; (4) *.b-cdn.net is Bunny's SHARED domain, so any Bunny customer controls one. Low
-- severity (images/video, not script — no XSS; actor is an authenticated seller on their own
-- listing), but it defeats moderation and breaks the "all media on Cosora" invariant.
--
-- THE FIX — a SECURITY DEFINER BEFORE trigger, mirroring image_urls_check exactly (same pattern,
-- same admin.trusted_caller() bypass so jobs / migrations / service role / product-thumbs / sample
-- seeding are unaffected). A changed media URL must be:
--   * Cosora's own Supabase Storage (admin.own_storage_url — origin-pinned via admin.storage_origin), OR
--   * for product_videos only, a Bunny Stream playback/thumbnail URL
--       https://<zone>.b-cdn.net/<guid>/play_<n>p.mp4  or  .../thumbnail.jpg
--     (the exact shape bunny-upload-url mints; the content at a *.b-cdn.net path is whatever
--      Cosora's own Bunny account holds, so a seller can't put bytes there — this keeps video
--      uploads working across a Bunny re-enable without a config step).
-- The existing CHECK constraints stay (they pin the bucket/format and reject '/..' for Supabase
-- URLs, and their escape is what still lets a legitimate Bunny video URL through). This trigger
-- adds the origin-pinning + outside-host rejection on top.
--
-- SCOPE/SAFETY: triggers are not retroactive — existing rows are untouched; only future writes are
-- checked. Verified read-only on production 2026-12-23: every product_images.url, product_videos
-- video/thumbnail URL and catalogues URL is already own-Supabase (0 Bunny videos; Bunny is off), so
-- nothing legitimate is rejected. Residual (Low, noted in securityflags): a seller with their OWN
-- Bunny account could still mimic the /<guid>/play_<n>p.mp4 shape on their own *.b-cdn.net zone; a
-- strict host allowlist would close that — deferred, since the video surface is small and Bunny is
-- off. When CSV bulk import is un-parked, its outside-host photo links will need their own handling.
--
-- NOT APPLIED when written: prepared for review, then applied with D1 at Mitra's instruction
-- (2026-12-23). Confirm the version against any parallel session before applying.

begin;

-- Is this URL one of Cosora's own? Own Supabase Storage always; a Bunny Stream media URL only for
-- product-videos (p_allow_bunny). SECURITY DEFINER so it can read admin.storage_origin from a
-- trigger that runs as the writing user (authenticated can't read the admin schema).
create or replace function public.cosora_media_url_ok(p_url text, p_allow_bunny boolean)
 returns boolean
 language sql
 stable
 security definer
 set search_path to ''
as $function$
  select p_url is null
      or p_url = ''
      or admin.own_storage_url(p_url)
      or (p_allow_bunny
          and p_url ~ '^https://[a-z0-9][a-z0-9-]*\.b-cdn\.net/[0-9a-fA-F-]{36}/(play_[0-9]{3,4}p\.mp4|thumbnail\.jpg)$');
$function$;

revoke all on function public.cosora_media_url_ok(text, boolean) from public, anon, authenticated;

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

drop trigger if exists listing_media_urls_check on public.product_images;
create trigger listing_media_urls_check
  before insert or update on public.product_images
  for each row execute function public.listing_media_urls_check();

drop trigger if exists listing_media_urls_check on public.catalogues;
create trigger listing_media_urls_check
  before insert or update on public.catalogues
  for each row execute function public.listing_media_urls_check();

drop trigger if exists listing_media_urls_check on public.product_videos;
create trigger listing_media_urls_check
  before insert or update on public.product_videos
  for each row execute function public.listing_media_urls_check();

-- Self-check: the trigger is on all three tables, outside hosts are refused, own-Storage and a
-- Bunny playback URL (videos only) are accepted.
do $check$
declare
  v_guid text := '00000000-0000-4000-8000-000000000000';
begin
  if (select count(*) from pg_trigger
       where tgname = 'listing_media_urls_check' and not tgisinternal
         and tgrelid in ('public.product_images'::regclass, 'public.catalogues'::regclass, 'public.product_videos'::regclass)) <> 3 then
    raise exception 'self-check: listing_media_urls_check is not on all three tables';
  end if;
  if public.cosora_media_url_ok('https://attacker-zone.example/track.gif', true) then
    raise exception 'self-check: an outside media host was accepted';
  end if;
  if not public.cosora_media_url_ok('https://vz-abc.b-cdn.net/' || v_guid || '/play_480p.mp4', true) then
    raise exception 'self-check: a Bunny playback URL was rejected for a video';
  end if;
  if public.cosora_media_url_ok('https://vz-abc.b-cdn.net/' || v_guid || '/play_480p.mp4', false) then
    raise exception 'self-check: a Bunny-host URL was accepted for an image/catalogue';
  end if;
end
$check$;

commit;
