-- Local stack only: docker exec -i supabase_db_localstack psql -U postgres -qAt -v ON_ERROR_STOP=1 < scripts/image-cdn-purge-harness.sql
-- The CDN purge queue (migrations 20261130100000 and 20261130110000). Bunny's answers are written into net._http_response by hand, and
-- everything is rolled back, so no request leaves the machine.
begin;
set local storage.allow_delete_query = 'true';
set local client_min_messages = error;
delete from admin.image_cdn_purge_queue where true;
delete from admin.image_cdn_purges where true;
delete from vault.secrets where name = 'bunny_account_api_key';
create temp table t (n serial, name text, ok boolean);
create function pg_temp.waiting() returns bigint language sql as 'select count(*) from admin.image_cdn_purge_queue where purge_id is null';
create function pg_temp.sent() returns bigint language sql as 'select count(*) from admin.image_cdn_purges';
create function pg_temp.age() returns void language sql as
  'update admin.image_cdn_purge_queue set queued_at = queued_at - interval ''3 minutes'' where purge_id is null';
create function pg_temp.answer(code integer) returns void language sql as
  'insert into net._http_response (id, status_code, timed_out, created) select request_id, code, false, now() from admin.image_cdn_purges where done_at is null';
insert into storage.objects (bucket_id, name, version) values
  ('product-images', 'h/a.jpg', 'v1'), ('product-images', 'h/b.jpg', 'v1'), ('product-images', 'h/office/c.jpg', 'v1'),
  ('product-thumbs', 'h/d.jpg', 'v1'), ('avatars', 'h/e.jpg', 'v1'), ('business-docs', 'h/kyc/p.jpg', 'v1'),
  ('faq-snapshots', 'h.json', 'v1'), ('site-config', 'h.json', 'v1'), ('product-images', 'h/late.jpg', 'v1');

-- What queues a purge
select admin.image_cdn_purge_run();
insert into t (name, ok) values ('uploads queue nothing, and an empty run needs no key', pg_temp.waiting() = 0 and pg_temp.sent() = 0);
update storage.objects set metadata = '{"x":1}' where name = 'h/a.jpg';
delete from storage.objects where name in ('h/kyc/p.jpg', 'h.json');
insert into t (name, ok) values ('metadata edit, private file, faq and site-config files: not queued', pg_temp.waiting() = 0);
update storage.objects set version = 'v2' where name = 'h/a.jpg';
insert into t (name, ok) values ('replaced file: queued', pg_temp.waiting() = 1);
delete from storage.objects where name in ('h/office/c.jpg', 'h/d.jpg', 'h/e.jpg');
insert into t (name, ok) values ('deleted public files (premises photo and avatar too): queued', pg_temp.waiting() = 4);
savepoint s; delete from storage.objects where name = 'h/b.jpg'; rollback to s;
insert into t (name, ok) values ('a delete that is rolled back: not queued', pg_temp.waiting() = 4);

-- Too early: Supabase's own cache still serves the old file for about a minute, and Bunny would fetch it back
select admin.image_cdn_purge_run();
insert into t (name, ok) values ('a change under 2 minutes old is not sent yet (even with no key)', pg_temp.sent() = 0 and pg_temp.waiting() = 4);
select pg_temp.age();

-- Missing key: the job fails visibly, and the queue is kept
do $$ declare v text := 'no error'; begin
  begin perform admin.image_cdn_purge_run(); exception when others then v := sqlerrm; end;
  insert into t (name, ok) values ('no Vault key: the job fails by name and keeps the queue', v like '%bunny_account_api_key is missing%' and pg_temp.waiting() = 4);
end $$;
select vault.create_secret('local-fake-key', 'bunny_account_api_key') is not null \g /dev/null

-- One purge for many files; nothing more until it is answered
select admin.image_cdn_purge_run();
insert into t (name, ok) select 'one whole-zone request for four files, with the key',
  pg_temp.sent() = 1 and pg_temp.waiting() = 0 and (select files = 4 from admin.image_cdn_purges)
  and (select count(*) = 1 and bool_and(q.url = 'https://api.bunny.net/pullzone/7102892/purgeCache' and q.method = 'POST' and q.headers ->> 'AccessKey' = 'local-fake-key')
         from net.http_request_queue q where q.id in (select request_id from admin.image_cdn_purges));
select admin.image_cdn_purge_run();
insert into t (name, ok) values ('no second request while waiting for the answer', pg_temp.sent() = 1);

-- A delete while a purge is in flight gets its own purge
delete from storage.objects where name = 'h/late.jpg';
select pg_temp.answer(204);
select admin.image_cdn_purge_run();
insert into t (name, ok) values ('the later, too-recent delete waits although the first purge is confirmed', pg_temp.sent() = 1 and pg_temp.waiting() = 1);
select pg_temp.age();
select admin.image_cdn_purge_run();
insert into t (name, ok) select '204: that batch is done, and the later delete goes out in a new purge',
  pg_temp.sent() = 2 and (select count(*) = 1 from admin.image_cdn_purge_queue)
  and (select count(*) = 1 from admin.image_cdn_purges where status_code = 204 and done_at is not null);

-- Refused, or no answer: queued again, never dropped
select pg_temp.answer(200);
select admin.image_cdn_purge_run();
insert into t (name, ok) select 'any answer but 204 (even 200): sent again', pg_temp.sent() = 3 and (select count(*) = 1 from admin.image_cdn_purge_queue);
select pg_temp.answer(401);
select admin.image_cdn_purge_run();
insert into t (name, ok) select '401: sent again', pg_temp.sent() = 4 and (select count(*) = 1 from admin.image_cdn_purge_queue);
update admin.image_cdn_purges set sent_at = clock_timestamp() - interval '4 minutes' where done_at is null;
select admin.image_cdn_purge_run();
insert into t (name, ok) select 'no answer for 3 minutes: sent again', pg_temp.sent() = 5 and (select count(*) = 1 from admin.image_cdn_purges where done_at is null);
select pg_temp.answer(204);
select admin.image_cdn_purge_run();
insert into t (name, ok) values ('confirmed at last: the queue is empty', (select count(*) from admin.image_cdn_purge_queue) = 0 and pg_temp.sent() = 5);

-- The limit on emptying the cache
insert into admin.image_cdn_purges (files, request_id, sent_at, done_at, status_code)
  select 1, -g, clock_timestamp() - interval '1 hour', clock_timestamp(), 204 from generate_series(1, 60) g;
insert into storage.objects (bucket_id, name, version) values ('product-images', 'h/f.jpg', 'v1'); delete from storage.objects where name = 'h/f.jpg';
select pg_temp.age();
select admin.image_cdn_purge_run();
insert into t (name, ok) values ('over 60 a day and one under 10 minutes ago: waits, still queued', pg_temp.sent() = 65 and pg_temp.waiting() = 1);
update admin.image_cdn_purges set sent_at = clock_timestamp() - interval '11 minutes' where sent_at > clock_timestamp() - interval '10 minutes';
select admin.image_cdn_purge_run();
insert into t (name, ok) values ('10 minutes later it goes out', pg_temp.sent() = 66 and pg_temp.waiting() = 0);

select case when ok then 'ok   ' else 'FAIL ' end || name from t order by n;
select case when bool_and(coalesce(ok, false)) then 'all ' || count(*) || ' passed' else 'FAILED: ' || count(*) filter (where ok is not true) end from t;
rollback;
