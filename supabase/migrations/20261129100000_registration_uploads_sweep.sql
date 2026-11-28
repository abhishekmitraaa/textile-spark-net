-- Registration uploads that nothing uses are deleted after 30 days (Mitra, 2026-11-29: "yes add a cleanup";
-- documentation/speed-retest-2026-11-29.md §3.1).
--
-- Why. Registration uploads its files when the seller submits (src/lib/queries/vendorOnboarding.ts), then one call,
-- submit_vendor_registration(), saves the registration. A refused submit removes what it uploaded; a submit whose
-- answer was lost, or a tab closed mid-upload, keeps the files, because the registration may have been saved. On
-- 2026-11-29, 22 premises photos (25 MB) from 6 accounts that never became sellers sat in the PUBLIC product-images
-- bucket that way, and were deleted by hand. This is the sweep that stops them piling up again.
--
-- What may be deleted, all of it, or nothing:
--   * only the folders registration writes:
--       product-images  <account>/office/<file>, <account>/onboarding-product/<file>   (public)
--       business-docs   <account>/kyc/<file>,    <account>/contract/<file>             (private)
--       catalogues      <account>/<file>.pdf                                           (public)
--   * uploaded more than 30 days ago (the function refuses an age under 7 days: an upload in flight has no row yet);
--   * not pinned by public.storage_object_in_use(): listing photos, catalogues, KYC rows, ARCHIVED verified KYC and
--     signed agreements keep their files;
--   * and not mentioned anywhere: the file's name doesn't appear in any text, JSON or text-array column of the
--     public, admin or auth schemas (premises photos, logos, registrations under review, the audit log's copies of
--     old rows, …). The same check found the 164 files deleted on 2026-11-29. It is deliberately broad: a file some
--     table still names is kept even when that table isn't one storage_object_in_use() knows. Only this sweep's own
--     log is left out, or a braked run would pin its files forever.
--
-- Who deletes. Postgres can't delete a Storage file (a row deleted from storage.objects strands the file), so the
-- edge function registration-uploads-sweep asks registration_uploads_sweep_due() for the list, deletes through the
-- Storage API, and records the run with registration_uploads_sweep_record(). Both are service role only. The function
-- deletes nothing when more than 50 files are due (a brake: something has gone wrong, a person should look), and the
-- daily job then fails, so System Health shows it.

begin;

create table if not exists admin.registration_upload_sweeps (
  id bigint generated always as identity primary key,
  ran_at timestamptz not null default now(),
  dry_run boolean not null default false,
  status text not null check (status in ('none', 'ok', 'dry_run', 'braked', 'partial', 'error')),
  found integer not null default 0,
  deleted integer not null default 0,
  bytes bigint not null default 0,
  files jsonb not null default '[]'::jsonb,
  detail text
);
comment on table admin.registration_upload_sweeps is
  'One row per run of the registration-uploads-sweep job (2026-11-29): what it found and deleted. Never read by the corpus check in admin.registration_upload_orphans().';
alter table admin.registration_upload_sweeps enable row level security;
revoke all on admin.registration_upload_sweeps from public, anon, authenticated;

create or replace function admin.registration_upload_orphans(p_min_age interval, p_limit integer)
 returns table (bucket text, name text, bytes bigint, uploaded_at timestamptz)
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare
  v_parts text[] := '{}';
  v_corpus text;
  v text;
  r record;
begin
  if p_min_age is null or p_min_age < interval '7 days' then
    raise exception 'registration_upload_orphans: an age under 7 days could take an upload still in flight' using errcode = '22023';
  end if;

  -- Every value that contains an account folder ("<uuid>/"), from every text, JSON and text-array column.
  for r in
    select n.nspname as s, c.relname as t, a.attname as col
      from pg_catalog.pg_attribute a
      join pg_catalog.pg_class c on c.oid = a.attrelid
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
     where n.nspname in ('public', 'admin', 'auth')
       and c.relkind in ('r', 'p')
       and a.attnum > 0 and not a.attisdropped
       and a.atttypid in ('text'::regtype, 'varchar'::regtype, 'jsonb'::regtype, 'json'::regtype,
                          'text[]'::regtype, 'varchar[]'::regtype)
       and not (n.nspname = 'admin' and c.relname = 'registration_upload_sweeps')
  loop
    execute format('select string_agg(%I::text, chr(10)) from %I.%I where %I::text ~ %L',
                   r.col, r.s, r.t, r.col, '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/')
      into v;
    if v is not null then v_parts := v_parts || v; end if;
  end loop;
  v_corpus := array_to_string(v_parts, chr(10));

  return query
    select o.bucket_id::text, o.name::text, coalesce((o.metadata->>'size')::bigint, 0), o.created_at
      from storage.objects o
     where o.created_at < now() - p_min_age
       and (   (o.bucket_id = 'product-images'
                and o.name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/(office|onboarding-product)/[^/]+$')
            or (o.bucket_id = 'business-docs'
                and o.name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/(kyc|contract)/[^/]+$')
            or (o.bucket_id = 'catalogues'
                and o.name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[^/]+\.pdf$'))
       and not public.storage_object_in_use(o.bucket_id, o.name)
       and strpos(v_corpus, o.name) = 0
     order by o.created_at
     limit greatest(1, least(coalesce(p_limit, 100), 1000));
end
$function$;
revoke all on function admin.registration_upload_orphans(interval, integer) from public, anon, authenticated;

-- What the edge function may delete now (service role only).
create or replace function public.registration_uploads_sweep_due(p_limit integer default 51)
 returns jsonb
 language sql
 stable security definer
 set search_path to ''
as $function$
  select coalesce(jsonb_agg(jsonb_build_object('bucket', bucket, 'name', name, 'bytes', bytes, 'uploaded_at', uploaded_at)
                            order by uploaded_at), '[]'::jsonb)
    from admin.registration_upload_orphans(interval '30 days', p_limit)
$function$;
revoke all on function public.registration_uploads_sweep_due(integer) from public, anon, authenticated;
grant execute on function public.registration_uploads_sweep_due(integer) to service_role;

-- One row per run (service role only).
create or replace function public.registration_uploads_sweep_record(
  p_status text, p_dry_run boolean, p_found integer, p_files jsonb, p_detail text default null)
 returns bigint
 language sql
 volatile security definer
 set search_path to ''
as $function$
  insert into admin.registration_upload_sweeps (status, dry_run, found, deleted, bytes, files, detail)
  values (p_status, coalesce(p_dry_run, false), coalesce(p_found, 0),
          case when p_status in ('ok', 'partial') then jsonb_array_length(coalesce(p_files, '[]'::jsonb)) else 0 end,
          case when p_status in ('ok', 'partial')
               then (select coalesce(sum((f->>'bytes')::bigint), 0) from jsonb_array_elements(coalesce(p_files, '[]'::jsonb)) f)
               else 0 end,
          coalesce(p_files, '[]'::jsonb), left(p_detail, 2000))
  returning id
$function$;
revoke all on function public.registration_uploads_sweep_record(text, boolean, integer, jsonb, text) from public, anon, authenticated;
grant execute on function public.registration_uploads_sweep_record(text, boolean, integer, jsonb, text) to service_role;

-- Daily at 03:53 UTC (09:23 India time). It posts to the function, then fails when a run in the last 25 hours braked,
-- failed or deleted only part of what was due, so System Health shows it until someone looks.
select cron.unschedule('registration-uploads-sweep')
 where exists (select 1 from cron.job where jobname = 'registration-uploads-sweep');
select cron.schedule('registration-uploads-sweep', '53 3 * * *', $job$
  do $do$
  declare
    v_key text;
    v_bad record;
  begin
    select decrypted_secret into v_key from vault.decrypted_secrets where name = 'service_role_key';
    if v_key is null then
      raise exception 'registration-uploads-sweep: Vault secret service_role_key is missing, so unused registration uploads are not being removed';
    end if;
    perform net.http_post(
      url     := 'https://vxdhhgdfubqedfpwfyrb.supabase.co/functions/v1/registration-uploads-sweep',
      headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key),
      body    := '{}'::jsonb,
      timeout_milliseconds := 120000
    );
    select status, found, ran_at into v_bad from admin.registration_upload_sweeps
     where ran_at > now() - interval '25 hours' and status in ('braked', 'error', 'partial')
     order by ran_at desc limit 1;
    if found then
      raise exception 'registration-uploads-sweep: the run at % was "%" (% due); see admin.registration_upload_sweeps',
        v_bad.ran_at, v_bad.status, v_bad.found;
    end if;
  end
  $do$;
$job$);

-- Self-check: the functions exist with the right owners' rights, and browsers can't call them.
do $check$
begin
  if has_function_privilege('authenticated', 'public.registration_uploads_sweep_due(integer)', 'execute')
     or has_function_privilege('anon', 'public.registration_uploads_sweep_due(integer)', 'execute')
     or has_function_privilege('authenticated', 'public.registration_uploads_sweep_record(text, boolean, integer, jsonb, text)', 'execute') then
    raise exception 'registration uploads sweep: a browser role can call the sweep functions';
  end if;
  if not exists (select 1 from cron.job where jobname = 'registration-uploads-sweep') then
    raise exception 'registration uploads sweep: job not scheduled';
  end if;
  begin
    perform admin.registration_upload_orphans(interval '1 day', 1);
    raise exception 'registration uploads sweep: an age under 7 days was accepted';
  exception when sqlstate '22023' then null;
  end;
end
$check$;

commit;
