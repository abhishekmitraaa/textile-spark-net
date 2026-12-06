-- A rejected Aadhaar's file is deleted the moment it is rejected (Mitra, 2026-12-06: "delete it the moment it's
-- rejected"; onboarding audit 2026-11-13 #28). Until now a rejected masked Aadhaar stayed in the private business-docs
-- bucket until the seller replaced it.
--
-- How:
--   * admin.vendor_document_decide(), behind set_vendor_document_verified(), rejecting an Aadhaar that has a file:
--     queues the file in admin.kyc_file_deletions, clears the row's file_url (the row keeps the rejection, its reason
--     and who decided, so /kyc still says why and asks for a new copy), and posts to the registration-uploads-sweep
--     function. pg_net sends the post once the decision commits; a refused decision sends nothing.
--   * registration_uploads_sweep_due() lists queued files at once, whatever their age, as long as nothing pins them
--     (public.storage_object_in_use()); every other file still waits 30 days. The edge function is unchanged: it
--     already deletes business-docs/<account>/kyc/<file> through the Storage API (Postgres can't delete a Storage
--     file: storage.protect_objects_delete). If the post is lost, the daily run at 03:53 UTC deletes the file.
--   * vendor_documents_detail_check lets a rejected Aadhaar have no file. Every other document still needs one.
--
-- Only Aadhaar. A PAN, GST, registration or catalogue keeps its file after a rejection, as before.
-- Guarded: refuses if production's vendor_document_decide or registration_uploads_sweep_due changed since 2026-12-06.

begin;

do $guard$
begin
  -- Bodies compared without carriage returns: production's copies of some bodies carry them, the local stack's don't.
  if md5(replace(pg_get_functiondef('admin.vendor_document_decide(uuid,boolean,text,boolean,timestamptz)'::regprocedure), E'', ''))
     <> 'f1f345cdc6be8c495babe57f25912629' then
    raise exception 'guard: admin.vendor_document_decide is not the 2026-12-06 body';
  end if;
  if md5(replace(pg_get_functiondef('public.registration_uploads_sweep_due(integer)'::regprocedure), E'', ''))
     <> '00de361b3e047ff520bb8ecdde4d78eb' then
    raise exception 'guard: public.registration_uploads_sweep_due is not the 2026-12-06 body';
  end if;
end
$guard$;

create table if not exists admin.kyc_file_deletions (
  id bigint generated always as identity primary key,
  vendor_id uuid not null,
  document_id uuid not null,
  doc_type text not null,
  bucket text not null default 'business-docs',
  name text not null,
  queued_at timestamptz not null default now(),
  queued_by uuid
);
comment on table admin.kyc_file_deletions is
  'Identity documents whose file is deleted because the document was rejected (Aadhaar, 2026-12-06). Read by registration_uploads_sweep_due(); the file goes on the next sweep run, posted at the rejection.';
create index if not exists kyc_file_deletions_object_idx on admin.kyc_file_deletions (bucket, name);
alter table admin.kyc_file_deletions enable row level security;
revoke all on admin.kyc_file_deletions from public, anon, authenticated;

-- A rejected Aadhaar may have no file; every other document type that needs a file still does.
alter table public.vendor_documents drop constraint if exists vendor_documents_detail_check;
alter table public.vendor_documents add constraint vendor_documents_detail_check check (
  jsonb_typeof(detail) = 'object'
  and (doc_type <> 'business_registration'
       or coalesce(detail ->> 'kind', '') = any (array['udyam', 'incorporation', 'shop_establishment', 'partnership', 'other', 'foreign_registration']))
  and (doc_type <> 'aadhaar' or coalesce(detail ->> 'masked', '') = 'true')
  and (doc_type <> 'owner_id' or coalesce(detail ->> 'kind', '') = any (array['passport', 'national_id']))
  and (doc_type <> all (array['business_registration', 'aadhaar', 'catalog', 'tax_id', 'owner_id'])
       or file_url is not null
       or (doc_type = 'aadhaar' and verified is false and rejection_reason is not null))
);

create or replace function admin.vendor_document_decide(p_doc_id uuid, p_verified boolean, p_reason text, p_check boolean, p_seen_reviewed_at timestamp with time zone)
 returns void
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_vendor_id uuid;
  v_doc_type  text;
  v_reviewed  timestamptz;
  v_file      text;
  v_key       text;
begin
  -- Authorization INSIDE the function, matching set_account_status(). A client-side UPDATE that RLS denies
  -- matches zero rows and returns success: the silent-denial trap this repo has already been bitten by.
  if not (public.is_admin() and public.admin_role() in ('support', 'super_admin', 'vendor_ops')) then
    raise exception 'not authorized: reviewing KYC documents requires the support, vendor_ops or super_admin role';
  end if;

  -- A rejection without a reason is a dead end for the vendor.
  if not p_verified and (p_reason is null or btrim(p_reason) = '') then
    raise exception 'a rejection reason is required';
  end if;

  select d.reviewed_at, d.doc_type, d.file_url into v_reviewed, v_doc_type, v_file
    from public.vendor_documents d where d.id = p_doc_id for update;
  if not found then
    raise exception 'vendor document % not found', p_doc_id;
  end if;
  if p_check and v_reviewed is distinct from p_seen_reviewed_at then
    raise exception 'Someone else decided this document since you loaded it. It has been refreshed.'
      using errcode = 'P0001', hint = 'changed_since_loaded';
  end if;

  update public.vendor_documents
     set verified         = p_verified,
         -- Approving clears any stale note, mirroring what approve_vendor_content() does for products and videos.
         rejection_reason = case when p_verified then null else btrim(p_reason) end,
         reviewed_at      = now(),
         reviewed_by      = auth.uid(),
         -- A rejected Aadhaar's file is deleted at once (Mitra, 2026-12-06): the row stops naming it here, and the
         -- sweep below removes it from Storage.
         file_url         = case when not p_verified and doc_type = 'aadhaar' then null else file_url end
   where id = p_doc_id
  returning vendor_id, doc_type into v_vendor_id, v_doc_type;

  if not p_verified and v_doc_type = 'aadhaar' and v_file is not null then
    -- file_url holds a business-docs path; an old row may hold a URL ending in one.
    insert into admin.kyc_file_deletions (vendor_id, document_id, doc_type, bucket, name, queued_by)
    values (v_vendor_id, p_doc_id, v_doc_type, 'business-docs',
            regexp_replace(v_file, '^.*/business-docs/', ''), auth.uid());
    select decrypted_secret into v_key from vault.decrypted_secrets where name = 'service_role_key';
    if v_key is not null then
      perform net.http_post(
        url     := coalesce(nullif(current_setting('cosora.functions_origin', true), ''),
                            (select o.origin from admin.storage_origin o limit 1)) || '/functions/v1/registration-uploads-sweep',
        headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key),
        body    := '{}'::jsonb,
        timeout_milliseconds := 120000
      );
    end if;
  end if;

  if p_verified then
    perform public.notify(
      v_vendor_id,
      'kyc_approved',
      'Your ' || upper(v_doc_type) || ' document was verified',
      'Thanks — that document has passed review. You can see its status under KYC in My Business.'
    );
  else
    perform public.notify(
      v_vendor_id,
      'kyc_rejected',
      'Your ' || upper(v_doc_type) || ' document needs attention',
      btrim(p_reason)
    );
  end if;
end;
$function$;

-- What the sweep may delete now: rejected identity documents at once, other unused registration files after 30 days.
create or replace function public.registration_uploads_sweep_due(p_limit integer default 51)
 returns jsonb
 language sql
 stable security definer
 set search_path to ''
as $function$
  with due as (
    select o.bucket_id::text as bucket, o.name::text as name,
           coalesce((o.metadata->>'size')::bigint, 0) as bytes, o.created_at as uploaded_at
      from admin.kyc_file_deletions q
      join storage.objects o on o.bucket_id = q.bucket and o.name = q.name
     where o.bucket_id = 'business-docs'
       and o.name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/kyc/[^/]+$'
       and not public.storage_object_in_use(o.bucket_id, o.name)
    union
    select bucket, name, bytes, uploaded_at
      from admin.registration_upload_orphans(interval '30 days', p_limit)
  ), firsts as (
    select * from due order by uploaded_at limit greatest(1, least(coalesce(p_limit, 100), 1000))
  )
  select coalesce(jsonb_agg(jsonb_build_object('bucket', bucket, 'name', name, 'bytes', bytes, 'uploaded_at', uploaded_at)
                            order by uploaded_at), '[]'::jsonb)
    from firsts
$function$;
revoke all on function public.registration_uploads_sweep_due(integer) from public, anon, authenticated;
grant execute on function public.registration_uploads_sweep_due(integer) to service_role;

do $check$
begin
  if has_table_privilege('authenticated', 'admin.kyc_file_deletions', 'select')
     or has_function_privilege('authenticated', 'public.registration_uploads_sweep_due(integer)', 'execute') then
    raise exception 'self-check: a browser role can read the deletion queue or the sweep list';
  end if;
  if pg_get_functiondef('admin.vendor_document_decide(uuid,boolean,text,boolean,timestamptz)'::regprocedure) !~ 'kyc_file_deletions' then
    raise exception 'self-check: the decision does not queue a rejected Aadhaar';
  end if;
end
$check$;

commit;
