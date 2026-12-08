-- Seller registration: the documents step can be skipped (Mitra, 2026-12-08).
--
-- "add a skip option during the document uploads that the vendor can skip the document upload for now", and Seller
-- Home alerts a seller whose documents aren't on file. Mitra's answers the same day: a seller who skips keeps every
-- right a registered seller has ("Everything allowed"), and sellers outside India may skip too ("Overseas too").
--
--  · submit_vendor_registration(): `documents.skipped = true` sends no identity documents (India: PAN, GST, business
--    registration, masked Aadhaar; overseas: business registration, tax ID, owner's ID). A skipped submit that still
--    carries one is refused (invalid_registration), so a half-filled step can't slip through unchecked. The catalogue
--    files and the store's PDF are unchanged. Nothing already on file is deleted or overwritten: the profile keeps its
--    PAN / GSTIN / CIN, and only the catalogue's rows are replaced, as before. The submission's result records
--    `documents_skipped`, which Cosora-Admin's Registrations page can read.
--    An Indian seller is registered at once, as before. The paid-ad gate (ad_campaign_kyc_ok: an approved PAN, or the
--    owner's ID outside India) is untouched, so a seller who skipped can't buy ad campaigns until it is approved.
--  · admin_vendor_registration_decide(): an overseas registration is approved only with its business registration
--    and the owner's ID on file and not rejected (documents_missing). Before this, a registration with no documents
--    at all passed AR-L03's "every submitted document reviewed" check, which is true of nothing.
--  · seller_home_summary(): review.documents_missing, the number of required documents a registered or waiting seller
--    has no row for (India: PAN, business registration, masked Aadhaar; overseas: business registration, owner's ID).
--    GST is optional and never counted. Seller Home shows it as an alert linking to /kyc, where each one is added.
--    Counted inline: the function is SECURITY INVOKER and browsers can't call admin.* functions.
--
-- Patches by anchored text normalise CRLF first (claude.md, 2026-11-20), each anchor exactly once, re-runnable.

-- One helper: replace `old` with `new` in a function's definition, exactly once, or fail.
create or replace function pg_temp.patch_fn(p_fn regprocedure, p_old text, p_new text, p_tag text)
returns void language plpgsql as $$
declare d text := replace(pg_get_functiondef(p_fn), E'\r\n', E'\n');
begin
  if position(p_new in d) > 0 then return; end if;  -- already applied
  if (length(d) - length(replace(d, p_old, ''))) / length(p_old) <> 1 then
    raise exception '%: anchor not found exactly once in %', p_tag, p_fn;
  end if;
  execute replace(d, p_old, p_new);
end $$;

-- ── submit_vendor_registration: the skip ─────────────────────────────────────────────────────────────────────────
select pg_temp.patch_fn('public.submit_vendor_registration(uuid,jsonb)'::regprocedure,
'  v_doc_types text[];
',
'  v_doc_types text[];
  v_skip      boolean;
',
'skip: declare');

select pg_temp.patch_fn('public.submit_vendor_registration(uuid,jsonb)'::regprocedure,
'  v_docs := coalesce(p -> ''documents'', ''{}''::jsonb);
  if v_india then
    if jsonb_typeof(v_docs -> ''tax_id'') = ''object''',
'  v_docs := coalesce(p -> ''documents'', ''{}''::jsonb);
  -- Skipped (Mitra, 2026-12-08): no identity document is sent, and none may be. They are added later on /kyc.
  v_skip := coalesce(jsonb_typeof(v_docs -> ''skipped'') = ''boolean'' and (v_docs ->> ''skipped'')::boolean, false);
  if v_skip then
    if jsonb_typeof(v_docs -> ''pan'') = ''object'' or jsonb_typeof(v_docs -> ''gst'') = ''object''
       or jsonb_typeof(v_docs -> ''registration'') = ''object'' or jsonb_typeof(v_docs -> ''aadhaar'') = ''object''
       or jsonb_typeof(v_docs -> ''tax_id'') = ''object'' or jsonb_typeof(v_docs -> ''owner_id'') = ''object'' then
      perform admin.reg_fail(''invalid_registration'');
    end if;
  elsif v_india then
    if jsonb_typeof(v_docs -> ''tax_id'') = ''object''',
'skip: checks');

-- A skipped submit keeps the tax ids already on the profile (it computed none).
select pg_temp.patch_fn('public.submit_vendor_registration(uuid,jsonb)'::regprocedure,
'    pan = excluded.pan, gstin = excluded.gstin, cin = excluded.cin, category = excluded.category,',
'    pan = case when v_skip then v.pan else excluded.pan end,
    gstin = case when v_skip then v.gstin else excluded.gstin end,
    cin = case when v_skip then v.cin else excluded.cin end, category = excluded.category,',
'skip: profile');

-- Only the catalogue's rows are replaced when the identity documents were skipped.
select pg_temp.patch_fn('public.submit_vendor_registration(uuid,jsonb)'::regprocedure,
'  v_doc_types := case when v_india then array[',
'  v_doc_types := case when v_skip then array[''catalog'']
                      when v_india then array[',
'skip: doc types');

select pg_temp.patch_fn('public.submit_vendor_registration(uuid,jsonb)'::regprocedure,
'  if v_india then
    insert into public.vendor_documents (vendor_id, doc_type, file_url, detail) values
      (v_uid, ''pan'',',
'  if v_skip then
    null;  -- documents skipped: nothing to write
  elsif v_india then
    insert into public.vendor_documents (vendor_id, doc_type, file_url, detail) values
      (v_uid, ''pan'',',
'skip: inserts');

select pg_temp.patch_fn('public.submit_vendor_registration(uuid,jsonb)'::regprocedure,
'    ''product_id'', v_product, ''catalogue_id'', v_catalogue);',
'    ''product_id'', v_product, ''catalogue_id'', v_catalogue, ''documents_skipped'', v_skip);',
'skip: result');

-- ── admin_vendor_registration_decide: an overseas approval needs the documents on file ───────────────────────────
select pg_temp.patch_fn('public.admin_vendor_registration_decide(uuid,uuid,boolean,text)'::regprocedure,
'      raise exception ''documents_unreviewed'' using errcode = ''P0001'';
    end if;
',
'      raise exception ''documents_unreviewed'' using errcode = ''P0001'';
    end if;
    -- 2026-12-08: a seller may skip the documents step, so "every submitted document reviewed" can be true of none.
    if (select r.country_code from public.vendor_registrations r where r.id = v_reg.id) is distinct from ''IN''
       and (select count(distinct d.doc_type) from public.vendor_documents d
             where d.vendor_id = p_vendor and d.doc_type in (''business_registration'', ''owner_id'')
               and d.rejection_reason is null) < 2 then
      raise exception ''documents_missing'' using errcode = ''P0001'';
    end if;
',
'decide: documents_missing');

-- ── seller_home_summary: review.documents_missing ────────────────────────────────────────────────────────────────
select pg_temp.patch_fn('public.seller_home_summary()'::regprocedure,
'      ''documents_rejected'',  (select count(*) from public.vendor_documents d
                               where d.vendor_id = me and not d.verified and d.rejection_reason is not null),
',
'      ''documents_rejected'',  (select count(*) from public.vendor_documents d
                               where d.vendor_id = me and not d.verified and d.rejection_reason is not null),
      -- Required documents with no row at all (skipped at registration, or registered before they were asked for).
      ''documents_missing'',   case when reg ->> ''status'' in (''registered'', ''pending'') then
                               (select count(*) from unnest(
                                  case when coalesce((select v.country_code from public.vendor_profiles v where v.id = me), ''IN'') = ''IN''
                                       then array[''pan'', ''business_registration'', ''aadhaar'']
                                       else array[''business_registration'', ''owner_id''] end) as t(doc_type)
                                 where not exists (select 1 from public.vendor_documents d
                                                    where d.vendor_id = me and d.doc_type = t.doc_type))
                             else 0 end,
',
'home: documents_missing');

-- ── Self-check ───────────────────────────────────────────────────────────────────────────────────────────────────
do $check$
declare
  v_submit text := pg_get_functiondef('public.submit_vendor_registration(uuid,jsonb)'::regprocedure);
  v_decide text := pg_get_functiondef('public.admin_vendor_registration_decide(uuid,uuid,boolean,text)'::regprocedure);
  v_home   text := pg_get_functiondef('public.seller_home_summary()'::regprocedure);
begin
  if position('v_skip := coalesce(' in v_submit) = 0 or position('''documents_skipped'', v_skip' in v_submit) = 0
     or position('when v_skip then array[''catalog'']' in v_submit) = 0 then
    raise exception 'registration_documents_skippable: submit_vendor_registration not patched';
  end if;
  if position('documents_missing' in v_decide) = 0 then
    raise exception 'registration_documents_skippable: admin_vendor_registration_decide not patched';
  end if;
  if position('''documents_missing''' in v_home) = 0 then
    raise exception 'registration_documents_skippable: seller_home_summary not patched';
  end if;
  -- The patches must not change who runs what (create or replace keeps the ACL; checked anyway).
  if not (select prosecdef from pg_proc where oid = 'public.submit_vendor_registration(uuid,jsonb)'::regprocedure)
     or not (select prosecdef from pg_proc where oid = 'public.admin_vendor_registration_decide(uuid,uuid,boolean,text)'::regprocedure) then
    raise exception 'registration_documents_skippable: a definer function lost SECURITY DEFINER';
  end if;
  if (select prosecdef from pg_proc where oid = 'public.seller_home_summary()'::regprocedure) then
    raise exception 'registration_documents_skippable: seller_home_summary must stay security invoker';
  end if;
  if has_function_privilege('anon', 'public.submit_vendor_registration(uuid,jsonb)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.submit_vendor_registration(uuid,jsonb)', 'EXECUTE') then
    raise exception 'registration_documents_skippable: submit_vendor_registration grants changed';
  end if;
end
$check$;
