-- A rejected Aadhaar's file is deleted the moment it is rejected (Mitra, 2026-12-06: "delete it the moment it's
-- rejected"; migration 20261206130000_rejected_aadhaar_file_deleted.sql). Run on the local stack; everything rolls back.
--
--   docker exec -i supabase_db_localstack psql -U postgres -v ON_ERROR_STOP=1 < scripts/kyc/rejected-aadhaar.sql
--
-- Checks, as a super admin rejecting a seller's masked Aadhaar:
--   1. the row keeps its rejection and reason, and no longer names the file;
--   2. the file is queued in admin.kyc_file_deletions;
--   3. registration_uploads_sweep_due() lists it at once (not after 30 days);
--   4. the sweep function is called in the same transaction (a pg_net request, sent on commit);
--   5. rejecting a PAN keeps its file, and approving an Aadhaar keeps its file;
--   6. a browser role can't read the queue.
begin;

do $t$
declare
  v_vendor uuid := '22222222-2222-2222-2222-222222222222';
  v_admin  uuid := (select id from admin.admin_users where admin_role = 'super_admin' and is_active order by created_at limit 1);
  v_aad    uuid;
  v_aad2   uuid;
  v_pan    uuid;
  v_path   text := v_vendor || '/kyc/aadhaar-test-' || gen_random_uuid() || '.jpg';
  v_path2  text := v_vendor || '/kyc/aadhaar-test-' || gen_random_uuid() || '.jpg';
  v_ppath  text := v_vendor || '/kyc/pan-test-' || gen_random_uuid() || '.jpg';
  v_due    jsonb;
  v_posts  int;
  v_row    record;
begin
  if v_admin is null then raise exception 'fixture: no active super admin'; end if;

  insert into storage.objects (bucket_id, name, metadata)
  values ('business-docs', v_path,  '{"size": 1234, "mimetype": "image/jpeg"}'),
         ('business-docs', v_path2, '{"size": 1234, "mimetype": "image/jpeg"}'),
         ('business-docs', v_ppath, '{"size": 1234, "mimetype": "image/jpeg"}');
  insert into public.vendor_documents (vendor_id, doc_type, file_url, detail)
  values (v_vendor, 'aadhaar', v_path, '{"masked": true}') returning id into v_aad;
  insert into public.vendor_documents (vendor_id, doc_type, file_url, detail)
  values (v_vendor, 'pan', v_ppath, '{}') returning id into v_pan;

  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);

  select count(*) into v_posts from net.http_request_queue where url like '%/functions/v1/registration-uploads-sweep';

  perform public.set_vendor_document_verified(v_aad, false, 'The photo is blurred', null::timestamptz);
  perform public.set_vendor_document_verified(v_pan, false, 'Wrong document', null::timestamptz);

  -- 6. a browser can't read the queue
  begin
    perform 1 from admin.kyc_file_deletions limit 1;
    raise exception 'FAIL 6: authenticated can read admin.kyc_file_deletions';
  exception when insufficient_privilege or invalid_schema_name or undefined_table then null;
  end;

  perform set_config('role', 'postgres', true);

  -- 1.
  select file_url, verified, rejection_reason into v_row from public.vendor_documents where id = v_aad;
  if v_row.file_url is not null then raise exception 'FAIL 1: the rejected Aadhaar still names its file'; end if;
  if v_row.verified is not false or v_row.rejection_reason <> 'The photo is blurred' then
    raise exception 'FAIL 1: the rejection or its reason was lost';
  end if;
  raise notice 'ok 1: rejected Aadhaar keeps its reason and drops its file';

  -- 2.
  if not exists (select 1 from admin.kyc_file_deletions where bucket = 'business-docs' and name = v_path and document_id = v_aad) then
    raise exception 'FAIL 2: the file was not queued';
  end if;
  raise notice 'ok 2: queued';

  -- 3.
  v_due := public.registration_uploads_sweep_due(51);
  if not exists (select 1 from jsonb_array_elements(v_due) f where f->>'bucket' = 'business-docs' and f->>'name' = v_path) then
    raise exception 'FAIL 3: the sweep does not list the rejected file now: %', v_due;
  end if;
  raise notice 'ok 3: due now';

  -- 4.
  if (select count(*) from net.http_request_queue where url like '%/functions/v1/registration-uploads-sweep') <= v_posts then
    raise exception 'FAIL 4: the sweep was not called';
  end if;
  raise notice 'ok 4: sweep called';

  -- 5.
  if (select file_url from public.vendor_documents where id = v_pan) is distinct from v_ppath then
    raise exception 'FAIL 5: a rejected PAN lost its file';
  end if;
  if exists (select 1 from jsonb_array_elements(v_due) f where f->>'name' = v_ppath) then
    raise exception 'FAIL 5: the rejected PAN is due for deletion';
  end if;
  insert into public.vendor_documents (vendor_id, doc_type, file_url, detail)
  values (v_vendor, 'aadhaar', v_path2, '{"masked": true}') returning id into v_aad2;
  perform set_config('role', 'authenticated', true);
  perform public.set_vendor_document_verified(v_aad2, true, null, null::timestamptz);
  perform set_config('role', 'postgres', true);
  if (select file_url from public.vendor_documents where id = v_aad2) is distinct from v_path2
     or exists (select 1 from admin.kyc_file_deletions where name = v_path2) then
    raise exception 'FAIL 5: an approved Aadhaar lost its file';
  end if;
  raise notice 'ok 5: PAN rejection and Aadhaar approval keep their files';
  raise notice 'ok 6: browsers cannot read the queue';
end
$t$;

rollback;
