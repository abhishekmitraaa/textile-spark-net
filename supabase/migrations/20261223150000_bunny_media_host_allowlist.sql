-- Security audit D2 — close the residual (automated commit-review finding 1, 2026-12-23).
-- Full write-up: documentation/2026-12-23-security-pentest.md (D2).
--
-- 20261223140000 locked listing media to Cosora's own Supabase Storage, except for product_videos,
-- where it accepted ANY https://<zone>.b-cdn.net/<guid>/(play_<n>p.mp4|thumbnail.jpg) — the Bunny
-- playback/thumbnail SHAPE on any b-cdn.net host. Residual: a seller with their own Bunny Stream
-- account could mimic that path on their own zone, so buyer browsers would still fetch video/poster
-- from a seller-controlled host (tracking / bait-and-switch). This pins the host instead.
--
-- admin.allowed_media_hosts is a fail-closed allowlist (empty today → video URLs are own-Supabase
-- only, which is correct: Bunny is off and there are 0 Bunny videos on production). When Bunny is
-- re-enabled, the operator adds the exact BUNNY_CDN_HOSTNAME value (one row) alongside setting the
-- secret — the host is pinned, so a seller's own b-cdn zone no longer passes. The Bunny path shape
-- is still required on top of the host match (defence in depth; no host in the regex, so a custom
-- Bunny CNAME also works).
--
-- NOT APPLIED when written: applied right after, at Mitra's instruction ("fix what's left of D1/D2").

begin;

create table if not exists admin.allowed_media_hosts (
  host       text primary key,
  note       text,
  created_at timestamptz not null default now()
);
-- Config table: no client access (admin schema has no usage grant to anon/authenticated).
revoke all on table admin.allowed_media_hosts from public;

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
          -- host must be an exact, configured Cosora media host (fail-closed: empty allowlist => none)
          and exists (select 1 from admin.allowed_media_hosts h
                       where h.host = lower(substring(p_url from '^https?://([^/]+)')))
          -- and the URL must still be a Bunny playback/thumbnail path (no host pinned here, so a
          -- custom Bunny CNAME in the allowlist also works)
          and p_url ~ '^https?://[^/]+/[0-9a-fA-F-]{36}/(play_[0-9]{3,4}p\.mp4|thumbnail\.jpg)$');
$function$;

revoke all on function public.cosora_media_url_ok(text, boolean) from public, anon, authenticated;

-- Self-check: empty allowlist refuses a Bunny URL (fail-closed); a configured host accepts it; own
-- Storage always accepted; an outside host always refused; images/catalogues never accept Bunny.
do $check$
declare
  v_guid text := '00000000-0000-4000-8000-000000000000';
  v_bunny text := 'https://vz-selftest.b-cdn.net/' || v_guid || '/play_480p.mp4';
begin
  if public.cosora_media_url_ok(v_bunny, true) then
    raise exception 'self-check: a Bunny URL passed with an empty allowlist (should fail closed)';
  end if;
  insert into admin.allowed_media_hosts (host, note) values ('vz-selftest.b-cdn.net', 'self-check, removed below');
  if not public.cosora_media_url_ok(v_bunny, true) then
    raise exception 'self-check: a Bunny URL on a configured host was refused';
  end if;
  if public.cosora_media_url_ok('https://vz-selftest.b-cdn.net/' || v_guid || '/play_480p.mp4', false) then
    raise exception 'self-check: a Bunny-host URL was accepted for an image/catalogue';
  end if;
  delete from admin.allowed_media_hosts where host = 'vz-selftest.b-cdn.net';
  if public.cosora_media_url_ok('https://attacker-zone.b-cdn.net/' || v_guid || '/play_480p.mp4', true) then
    raise exception 'self-check: a non-allowlisted b-cdn host was accepted';
  end if;
  if not public.cosora_media_url_ok((select origin from admin.storage_origin limit 1) || '/storage/v1/object/public/product-videos/x/y.mp4', true) then
    raise exception 'self-check: an own-Storage URL was refused';
  end if;
end
$check$;

commit;
