-- Deleted pictures really leave Bunny: one whole-zone purge a minute, confirmed, instead of one ignored purge per file
-- (2026-11-30, replaces the purge in 20261129150000 / 20261129160000; documentation/image-cdn-purge-fix-2026-11-30.md).
--
-- Bunny answers 200 to a purge of one address on the pull zone cosora-img and doesn't act on it: the wildcard, the
-- exact address and the address with ?width= were all still served from cache six minutes later. A purge of the whole
-- zone cleared every variant (PNG, WebP, ?width=96) in 2.5-3.4 s, three times out of three.
--
--   * The trigger only writes a queue row, in the same transaction as the delete or replacement. A row is therefore
--     visible to the job only once its delete is committed, so a purge can't run too early and miss it. (A single
--     "something changed at" time would have that race, and would make every upload and delete wait for one row.)
--   * admin.image_cdn_purge_run(), every minute, sends one purge for everything waiting, whatever the number of files.
--     Queue rows go only when Bunny answers 204. Any other answer, a timeout or no answer puts them back.
--   * Emptying the zone makes the next views fetch from Supabase, so nobody may do it endlessly by deleting files: after
--     60 purges in 24 hours they are at least 10 minutes apart.
--   * Not queued: site-config and faq-snapshots. Cosora's functions rewrite them every hour and on every edit, and the
--     site never reads them through Bunny. Private buckets can't be fetched through the zone at all.
--
-- Bunny also keeps any copy for an hour at most (the zone's own setting), whatever happens here.

begin;

create table admin.image_cdn_purges (
  id          bigint generated always as identity primary key,
  sent_at     timestamptz not null default clock_timestamp(),
  files       integer not null,
  request_id  bigint not null,
  status_code integer,       -- null: no answer (or not yet, while done_at is null)
  done_at     timestamptz
);
create index image_cdn_purges_open_idx on admin.image_cdn_purges (id) where done_at is null;
create index image_cdn_purges_sent_idx on admin.image_cdn_purges (sent_at);

create table admin.image_cdn_purge_queue (
  id        bigint generated always as identity primary key,
  queued_at timestamptz not null default clock_timestamp(),
  purge_id  bigint references admin.image_cdn_purges (id) -- the purge it went out with; null: waiting
);
create index image_cdn_purge_queue_purge_idx on admin.image_cdn_purge_queue (purge_id);

alter table admin.image_cdn_purges enable row level security;
alter table admin.image_cdn_purge_queue enable row level security;
revoke all on admin.image_cdn_purges, admin.image_cdn_purge_queue from public, anon, authenticated, service_role;

-- Same trigger (trg_image_cdn_purge on storage.objects), new body.
create or replace function admin.image_cdn_purge()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if tg_op = 'UPDATE' and old.version is not distinct from new.version then
    return null;
  end if;
  if old.bucket_id in ('site-config', 'faq-snapshots')
     or not exists (select 1 from storage.buckets b where b.id = old.bucket_id and b.public) then
    return null;
  end if;
  insert into admin.image_cdn_purge_queue default values;
  return null;
exception when others then
  raise warning 'image_cdn_purge: could not queue a purge: %', sqlerrm;
  return null; -- must never fail a delete or an upload; the zone's one-hour limit still applies
end
$function$;
revoke all on function admin.image_cdn_purge() from public, anon, authenticated, service_role;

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

  if not exists (select 1 from admin.image_cdn_purge_queue where purge_id is null) then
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
  update admin.image_cdn_purge_queue set purge_id = v_id where purge_id is null;
  get diagnostics v_n = row_count;
  update admin.image_cdn_purges set files = v_n where id = v_id;

  delete from admin.image_cdn_purges o
   where o.done_at < clock_timestamp() - interval '30 days'
     and not exists (select 1 from admin.image_cdn_purge_queue q where q.purge_id = o.id);
end
$function$;
revoke all on function admin.image_cdn_purge_run() from public, anon, authenticated, service_role;

do $job$
begin
  perform cron.schedule('image-cdn-purge', '* * * * *', 'select admin.image_cdn_purge_run();');
end
$job$;

do $check$
begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_image_cdn_purge' and tgrelid = 'storage.objects'::regclass) then
    raise exception 'image cdn zone purge: the storage.objects trigger is missing';
  end if;
  if (select prosrc from pg_proc where oid = 'admin.image_cdn_purge()'::regprocedure) like '%http_post%' then
    raise exception 'image cdn zone purge: the trigger still calls Bunny itself';
  end if;
  if has_table_privilege('authenticated', 'admin.image_cdn_purge_queue', 'insert')
     or has_table_privilege('service_role', 'admin.image_cdn_purges', 'select')
     or has_function_privilege('authenticated', 'admin.image_cdn_purge_run()', 'execute')
     or has_function_privilege('service_role', 'admin.image_cdn_purge_run()', 'execute') then
    raise exception 'image cdn zone purge: an API role can reach the purge tables or function';
  end if;
  if not exists (select 1 from cron.job where jobname = 'image-cdn-purge' and active) then
    raise exception 'image cdn zone purge: the job is missing';
  end if;
end
$check$;

commit;
