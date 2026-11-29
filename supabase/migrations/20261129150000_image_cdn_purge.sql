-- A picture deleted or replaced in Storage is purged from Bunny's CDN (performance audit 2026-11-29, R-1 step 2;
-- Mitra: "yes build that also turn on the optimizer"; documentation/image-cdn-pilot-2026-11-29.md).
--
-- The app shows public listing photos, thumbnails and site pictures through the pull zone cosora-img
-- (https://cosora-img.b-cdn.net, origin = this project's public Storage; src/lib/imageCdn.ts). Bunny keeps a copy, and
-- Optimizer keeps WebP and resized ones (?width=…). Without a purge, a photo a seller deleted, an account deletion
-- removed or a takedown cleanup deleted would still be served from Bunny until its cache expired (thumbnails say a year).
--
-- One place catches every way a file goes: Storage writes storage.objects for each delete and each overwrite, from the
-- browser, an edge function, the registration sweep or the CLI. After a delete, or an update that changes the file's
-- version, of a file in any public bucket (the zone can serve any of them, not only what the app rewrites; security
-- review 2026-11-29), admin.image_cdn_purge() asks Bunny to purge
-- https://cosora-img.b-cdn.net/<bucket>/<path>* (the wildcard takes the WebP and resized copies too) through pg_net:
-- asynchronous, after the transaction commits, so the delete never waits for Bunny.
--
-- The Bunny account API key is the Vault secret `bunny_account_api_key`, set outside this file (never in the repo).
-- Without it the trigger does nothing. Any error is swallowed: a purge must never fail a delete.

begin;

-- RFC 3986 percent-encoding, for the purge URL's query parameter.
create or replace function admin.url_encode(p text)
 returns text
 language sql
 immutable strict
 set search_path to ''
as $function$
  select coalesce(string_agg(
           case when b between 48 and 57 or b between 65 and 90 or b between 97 and 122 or b in (45, 46, 95, 126)
                then chr(b) else '%' || upper(lpad(to_hex(b), 2, '0')) end,
           '' order by i), '')
    from (select get_byte(convert_to(p, 'UTF8'), i) as b, i
            from generate_series(0, octet_length(convert_to(p, 'UTF8')) - 1) as i) x
$function$;
revoke all on function admin.url_encode(text) from public, anon, authenticated;

create or replace function admin.image_cdn_purge()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_key text;
begin
  if tg_op = 'UPDATE' and old.version is not distinct from new.version then
    return null;
  end if;
  -- Every PUBLIC bucket, whatever the path: the app rewrites only an allow-list (src/lib/imageCdn.ts), but the pull
  -- zone's origin is the whole public path, so anyone can fetch any public file through it by typing the address
  -- (a catalogue, an avatar, a premises photo). Its copy must go when the file goes. A private bucket can't be
  -- fetched through the zone at all (Supabase answers 400), so it has nothing to purge.
  if not exists (select 1 from storage.buckets b where b.id = old.bucket_id and b.public) then
    return null;
  end if;
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'bunny_account_api_key';
  if v_key is null then
    return null;
  end if;
  perform net.http_post(
    url := 'https://api.bunny.net/purge?async=true&url='
           || admin.url_encode('https://cosora-img.b-cdn.net/' || old.bucket_id || '/' || old.name || '*'),
    headers := jsonb_build_object('AccessKey', v_key, 'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000
  );
  return null;
exception when others then
  return null; -- a purge must never fail a delete or an upload
end
$function$;
revoke all on function admin.image_cdn_purge() from public, anon, authenticated;

drop trigger if exists trg_image_cdn_purge on storage.objects;
create trigger trg_image_cdn_purge
  after delete or update of version on storage.objects
  for each row execute function admin.image_cdn_purge();

do $check$
begin
  if admin.url_encode('a b/é*') <> 'a%20b%2F%C3%A9%2A' then
    raise exception 'image cdn purge: url_encode is wrong (%)', admin.url_encode('a b/é*');
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_image_cdn_purge' and tgrelid = 'storage.objects'::regclass) then
    raise exception 'image cdn purge: trigger missing';
  end if;
end
$check$;

commit;
