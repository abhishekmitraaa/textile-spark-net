-- The CDN purge asks Bunny to purge synchronously (2026-11-29, after the production purge test).
--
-- 20261129150000 sent `async=true`, which queues the purge at Bunny: in the real test (a seller replacing a photo,
-- then deleting it) Bunny kept serving the old file for 1.5 to more than 2 minutes. A synchronous purge answers in
-- 0.4-0.9 s once the copies are gone. The call is still pg_net's, sent after the transaction commits, so a delete
-- or an upload never waits for Bunny; the 10 s timeout is unchanged and any error is still swallowed.

begin;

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
    url := 'https://api.bunny.net/purge?async=false&url='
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

do $check$
begin
  if position('async=false' in (select prosrc from pg_proc where oid = 'admin.image_cdn_purge()'::regprocedure)) = 0 then
    raise exception 'image cdn purge: not synchronous';
  end if;
end
$check$;

commit;
