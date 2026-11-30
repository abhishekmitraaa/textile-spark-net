-- The CDN purge waits for Supabase's own cache (2026-11-30, follow-up to 20261130100000;
-- documentation/image-cdn-purge-fix-2026-11-30.md).
--
-- Live rounds of 20261130100000 failed although Bunny confirmed every whole-zone purge. Measured without Bunny: after a
-- delete or an overwrite, Supabase's public Storage address goes on serving the OLD file from its own edge cache for
-- 53-62 seconds. The job purged 0-60 s after the change, so any view in between made Bunny fetch the old file and keep
-- it for another hour. A change is now sent only once it is 2 minutes old: a deleted picture leaves Bunny 2-3 minutes
-- after it is deleted. Never shorten this without measuring Supabase's cache again.

begin;

create or replace function admin.image_cdn_purge_run()
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  p      record;
  r      record;
  v_key  text;
  v_id   bigint;
  v_req  bigint;
  v_n    integer;
  -- Supabase's own cache serves a deleted or replaced file for about a minute more (53-62 s measured).
  v_due  timestamptz := clock_timestamp() - interval '2 minutes';
begin
  if not pg_try_advisory_xact_lock(hashtextextended('cosora.image_cdn_purge_run', 0)) then
    return;
  end if;

  -- Settle what was sent: 204 is done; anything else, or nothing for 3 minutes, goes back in the queue.
  for p in select * from admin.image_cdn_purges where done_at is null order by id loop
    select x.status_code, x.timed_out, x.error_msg into r from net._http_response x where x.id = p.request_id;
    if found and r.status_code = 204 then
      update admin.image_cdn_purges set status_code = 204, done_at = clock_timestamp() where id = p.id;
      delete from admin.image_cdn_purge_queue where purge_id = p.id;
    elsif found or p.sent_at < clock_timestamp() - interval '3 minutes' then
      update admin.image_cdn_purges set status_code = case when found then r.status_code end, done_at = clock_timestamp()
       where id = p.id;
      update admin.image_cdn_purge_queue set purge_id = null where purge_id = p.id;
      raise warning 'image_cdn_purge_run: purge % was not confirmed; its files are queued again', p.id;
    else
      return; -- still waiting for Bunny's answer
    end if;
  end loop;

  if not exists (select 1 from admin.image_cdn_purge_queue where purge_id is null and queued_at <= v_due) then
    return;
  end if;
  if (select count(*) from admin.image_cdn_purges where sent_at > clock_timestamp() - interval '24 hours') >= 60
     and exists (select 1 from admin.image_cdn_purges where sent_at > clock_timestamp() - interval '10 minutes') then
    return;
  end if;

  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'bunny_account_api_key';
  if v_key is null then
    raise exception 'image-cdn-purge: Vault secret bunny_account_api_key is missing, so deleted pictures stay on Bunny until its copies expire';
  end if;

  -- pg_net sends after this transaction commits, and only committed queue rows are visible here.
  v_req := net.http_post(
    url := 'https://api.bunny.net/pullzone/7102892/purgeCache',
    headers := jsonb_build_object('AccessKey', v_key, 'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000
  );
  insert into admin.image_cdn_purges (files, request_id) values (0, v_req) returning id into v_id;
  update admin.image_cdn_purge_queue set purge_id = v_id where purge_id is null and queued_at <= v_due;
  get diagnostics v_n = row_count;
  update admin.image_cdn_purges set files = v_n where id = v_id;

  delete from admin.image_cdn_purges o
   where o.done_at < clock_timestamp() - interval '30 days'
     and not exists (select 1 from admin.image_cdn_purge_queue q where q.purge_id = o.id);
end
$function$;
revoke all on function admin.image_cdn_purge_run() from public, anon, authenticated, service_role;

do $check$
begin
  if (select count(*) from regexp_matches((select prosrc from pg_proc where oid = 'admin.image_cdn_purge_run()'::regprocedure), 'queued_at <= v_due', 'g')) <> 2 then
    raise exception 'image cdn purge settle: both the check and the claim must wait for v_due';
  end if;
  if has_function_privilege('service_role', 'admin.image_cdn_purge_run()', 'execute') then
    raise exception 'image cdn purge settle: an API role can run the job';
  end if;
end
$check$;

commit;
