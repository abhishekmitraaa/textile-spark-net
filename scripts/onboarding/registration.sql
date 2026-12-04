-- ─────────────────────────────────────────────────────────────────────────────
-- REGISTRATION HARNESS (vendor registration fixes, 2026-11-13).
-- Every case runs in its own savepoint (no case sees another's writes) and prints "PASS: <label>" or "FAIL: <label> <detail>". The whole file runs in one
-- transaction and ROLLS BACK: it never changes the database it runs against.
-- HOW TO RUN (local stack):
--   docker exec -i supabase_db_localstack psql -U postgres -d postgres -q < scripts/onboarding/registration.sql 2>&1 | grep -E "PASS|FAIL"
-- ─────────────────────────────────────────────────────────────────────────────
\set ON_ERROR_STOP off
begin;

create function pg_temp.ok(label text, pass boolean, detail text default '') returns void
language plpgsql as $$
begin
  raise notice '%: % %', case when pass then 'PASS' else 'FAIL' end, label, coalesce(detail, '');
end $$;

-- A throwaway account (its profiles row comes from on_auth_user_created).
create function pg_temp.new_user(tag text) returns uuid
language plpgsql as $$
declare u uuid := gen_random_uuid();
begin
  insert into auth.users (id, email, aud, role, raw_user_meta_data, is_sso_user, is_anonymous, created_at, updated_at,
                          confirmation_token, recovery_token, email_change_token_new, email_change)
  values (u, tag || '-' || left(u::text, 8) || '@harness.test', 'authenticated', 'authenticated',
          jsonb_build_object('full_name', 'Harness ' || tag, 'active_role', 'buyer'), false, false, now(), now(), '', '', '', '');
  return u;
end $$;

-- Claims for a signed-in caller; the DO block then runs `set local role authenticated`.
create function pg_temp.claims(u uuid) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u::text, true);
end $$;

-- ═════════════════════════════ Task 1: state, exemptions, switches, read model ═════════════
savepoint c;
do $c$
begin
  perform pg_temp.ok('country_code backfilled IN for India rows',
    (select count(*) from public.vendor_profiles where (country ilike 'india' or country is null) and country_code is distinct from 'IN') = 0);
exception when others then perform pg_temp.ok('country_code backfilled IN for India rows', false, sqlstate || ' ' || sqlerrm);
end $c$;
rollback to savepoint c;

savepoint c;
do $c$
declare a uuid := pg_temp.new_user('reg-a'); b uuid := pg_temp.new_user('reg-b'); n int;
begin
  insert into public.vendor_registrations (id, vendor_id, country_code, status) values (gen_random_uuid(), a, 'IN', 'registered');
  begin
    perform pg_temp.claims(b);
    set local role authenticated;
    select count(*) into n from public.vendor_registrations where vendor_id = a;
    reset role;
    perform pg_temp.ok('vendor_registrations unreadable by another seller (0 rows)', n = 0, 'rows=' || n);
  exception when others then
    perform pg_temp.ok('vendor_registrations unreadable by another seller (0 rows)', false, sqlstate || ' ' || sqlerrm);
  end;
  begin
    perform pg_temp.claims(a);
    set local role authenticated;
    select count(*) into n from public.vendor_registrations where vendor_id = a;
    reset role;
    perform pg_temp.ok('vendor_registrations readable by its seller', n = 1, 'rows=' || n);
  exception when others then
    perform pg_temp.ok('vendor_registrations readable by its seller', false, sqlstate || ' ' || sqlerrm);
  end;
exception when others then perform pg_temp.ok('vendor_registrations fixtures', false, sqlstate || ' ' || sqlerrm);
end $c$;
rollback to savepoint c;

savepoint c;
do $c$
declare n int;
begin
  begin
    perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    set local role anon;
    select count(*) into n from public.vendor_registrations;
    reset role;
    perform pg_temp.ok('anon cannot read vendor_registrations', false, 'read ' || n || ' rows');
  exception when others then
    perform pg_temp.ok('anon cannot read vendor_registrations', sqlstate = '42501', sqlstate);
  end;
end $c$;
rollback to savepoint c;

savepoint c;
do $c$
declare u uuid := pg_temp.new_user('reg-off');
begin
  insert into public.vendor_profiles (id, brand_name) values (u, 'Harness Off');
  update public.feature_flags set enabled = false, allow_profile_ids = '{}' where key = 'seller_registration_required';
  perform pg_temp.ok('seller_registered true when switch off', public.seller_registered(u));
exception when others then perform pg_temp.ok('seller_registered true when switch off', false, sqlstate || ' ' || sqlerrm);
end $c$;
rollback to savepoint c;

savepoint c;
do $c$
declare u uuid := pg_temp.new_user('reg-on'); w uuid := pg_temp.new_user('reg-nocontract');
begin
  update public.feature_flags set enabled = true where key = 'seller_registration_required';
  insert into public.vendor_profiles (id, brand_name) values (u, 'Harness Unregistered');
  perform pg_temp.ok('seller_registered false for unregistered seller with switch on', not public.seller_registered(u));
  perform pg_temp.ok('seller_registered true for exempt 22222222-… with switch on',
    public.seller_registered('22222222-2222-2222-2222-222222222222'));
  insert into public.vendor_profiles (id, brand_name, onboarding_complete) values (w, 'Harness No Contract', true);
  perform pg_temp.ok('seller_registered false for flag-true seller without contract, switch on', not public.seller_registered(w));
  insert into public.vendor_contracts (vendor_id, signed_name, agreement_version) values (w, 'Harness', '2026-09-v1');
  perform pg_temp.ok('seller_registered true for flag-true seller with contract, switch on', public.seller_registered(w));
exception when others then perform pg_temp.ok('seller_registered with switch on', false, sqlstate || ' ' || sqlerrm);
end $c$;
rollback to savepoint c;

savepoint c;
do $c$
declare r jsonb; u uuid := pg_temp.new_user('reg-none');
begin
  begin
    perform pg_temp.claims('22222222-2222-2222-2222-222222222222');
    set local role authenticated;
    r := public.my_seller_registration();
    reset role;
    perform pg_temp.ok('my_seller_registration returns exempt for 22222222-…', r ->> 'status' = 'exempt', coalesce(r::text, 'null'));
  exception when others then perform pg_temp.ok('my_seller_registration returns exempt for 22222222-…', false, sqlstate || ' ' || sqlerrm);
  end;
  begin
    perform pg_temp.claims(u);
    set local role authenticated;
    r := public.my_seller_registration();
    reset role;
    perform pg_temp.ok('my_seller_registration returns none for a new account', r ->> 'status' = 'none', coalesce(r::text, 'null'));
  exception when others then perform pg_temp.ok('my_seller_registration returns none for a new account', false, sqlstate || ' ' || sqlerrm);
  end;
end $c$;
rollback to savepoint c;

savepoint c;
do $c$
begin
  perform pg_temp.ok('anon has no EXECUTE on seller_registered',
    not has_function_privilege('anon', 'public.seller_registered(uuid)', 'EXECUTE'));
  perform pg_temp.ok('anon has no EXECUTE on my_seller_registration',
    not has_function_privilege('anon', 'public.my_seller_registration()', 'EXECUTE'));
exception when others then perform pg_temp.ok('function grants', false, sqlstate || ' ' || sqlerrm);
end $c$;
rollback to savepoint c;

savepoint c;
do $c$
begin
  perform pg_temp.ok('switches exist and start off',
    (select count(*) from public.feature_flags
      where key in ('seller_registration_required', 'overseas_seller_registration') and not enabled) = 2);
  perform pg_temp.ok('free plan allows 1 catalogue, paid unlimited',
    (select (limits ->> 'catalogues_max')::int from public.subscription_plans where id = 'free') = 1
    and (select (limits ->> 'catalogues_max')::int from public.subscription_plans where id = 'basic') = -1);
exception when others then perform pg_temp.ok('switches and catalogue limits', false, sqlstate || ' ' || sqlerrm);
end $c$;
rollback to savepoint c;

-- ═════════════════════════════ Task 2: one all-or-nothing submit ═══════════════════════════════
-- A storage object the payload can point at (the RPC checks storage.objects).
create function pg_temp.obj(bucket text, path text) returns void
language plpgsql as $$
begin
  insert into storage.objects (bucket_id, name, metadata) values (bucket, path, '{}'::jsonb)
  on conflict do nothing;
end $$;

-- Cosora's own Storage address on this stack, for the run (the migration seeds production's; review #1).
update admin.storage_origin set origin = 'http://127.0.0.1:54321';

-- The submission an admin would see in the queue: the seller's latest.
create function pg_temp.latest_sub(u uuid) returns uuid
language sql as $$ select r.id from public.vendor_registrations r where r.vendor_id = u order by r.created_at desc limit 1 $$;

create function pg_temp.pub(path text) returns text
language sql as $$ select 'http://127.0.0.1:54321/storage/v1/object/public/product-images/' || path $$;

create function pg_temp.india_payload(u uuid) returns jsonb
language plpgsql as $$
begin
  perform pg_temp.obj('business-docs', u || '/kyc/pan.png');
  perform pg_temp.obj('business-docs', u || '/kyc/reg.pdf');
  perform pg_temp.obj('business-docs', u || '/kyc/aadhaar.png');
  perform pg_temp.obj('business-docs', u || '/kyc/cat.pdf');
  perform pg_temp.obj('business-docs', u || '/contract/sig.png');
  perform pg_temp.obj('product-images', u || '/office/o1.jpg');
  perform pg_temp.obj('product-images', u || '/onboarding-product/p1.jpg');
  return jsonb_build_object(
    'business_name', 'Harness Mills', 'country_code', 'IN',
    'business_phone', '+912612345678', 'whatsapp', '+919876543210', 'website', 'https://harness.example',
    'whatsapp_updates', false,
    'address', jsonb_build_object('line', '12', 'area', 'Udhna', 'city', 'Surat', 'state', 'Gujarat',
                                  'postal_code', '394210', 'landmark', null),
    'owner', jsonb_build_object('name', 'Harness Owner', 'email', 'owner@harness.example'),
    'primary_type', 'manufacturer', 'capabilities', jsonb_build_array('private_label'),
    'categories', jsonb_build_array('Garment Manufacturer'),
    'premises_photos', jsonb_build_array(pg_temp.pub(u || '/office/o1.jpg')),
    'documents', jsonb_build_object(
      'pan', jsonb_build_object('number', 'ABCPE1234F', 'holder_name', 'Harness Owner', 'address', '12 Udhna, Surat',
                                'path', u || '/kyc/pan.png'),
      'gst', null,
      'registration', jsonb_build_object('kind', 'shop_establishment', 'number', null, 'path', u || '/kyc/reg.pdf'),
      'aadhaar', jsonb_build_object('path', u || '/kyc/aadhaar.png'),
      'catalogue', jsonb_build_array(),
      'catalogue_pdf', null),
    'product', jsonb_build_object('name', 'Harness Kurta', 'price', 450, 'unit', 'pieces', 'moq', 50,
                                  'category_id', null, 'fabric', 'Cotton', 'gsm', null,
                                  'sizes', jsonb_build_array('M'), 'colour', 'Blue',
                                  'images', jsonb_build_array(pg_temp.pub(u || '/onboarding-product/p1.jpg'))),
    'contract', jsonb_build_object('signed_name', 'Harness Owner', 'signature_path', u || '/contract/sig.png',
                                   'agreement_version', '2026-09-v1'));
end $$;

create function pg_temp.overseas_payload(u uuid) returns jsonb
language plpgsql as $$
declare p jsonb := pg_temp.india_payload(u);
begin
  perform pg_temp.obj('business-docs', u || '/kyc/licence.pdf');
  perform pg_temp.obj('business-docs', u || '/kyc/trn.pdf');
  perform pg_temp.obj('business-docs', u || '/kyc/passport.png');
  return p || jsonb_build_object(
    'country_code', 'AE', 'business_phone', '+971501234567', 'whatsapp', '+971501234567',
    'address', jsonb_build_object('line', 'Office 4', 'area', 'Al Quoz', 'city', 'Dubai', 'state', 'Dubai',
                                  'postal_code', '00000', 'landmark', null),
    'documents', jsonb_build_object(
      'registration', jsonb_build_object('kind', 'foreign_registration', 'number', 'TL-12345', 'path', u || '/kyc/licence.pdf'),
      'tax_id', jsonb_build_object('number', '100123456700003', 'path', u || '/kyc/trn.pdf'),
      'owner_id', jsonb_build_object('kind', 'passport', 'path', u || '/kyc/passport.png'),
      'catalogue', jsonb_build_array(), 'catalogue_pdf', null));
end $$;

-- Submit as the account; returns the status, or "ERR <sqlstate> <message>".
create function pg_temp.submit(u uuid, sid uuid, payload jsonb) returns text
language plpgsql as $$
declare r jsonb;
begin
  perform pg_temp.claims(u);
  begin
    set local role authenticated;
    r := public.submit_vendor_registration(sid, payload);
    reset role;
    return coalesce(r ->> 'status', 'null');
  exception when others then
    return 'ERR ' || sqlstate || ' ' || sqlerrm;
  end;
end $$;

savepoint c;
do $c$
declare u uuid := pg_temp.new_user('t2-ok'); r text; d text; v record;
begin
  r := pg_temp.submit(u, gen_random_uuid(), pg_temp.india_payload(u));
  select onboarding_complete, phone, whatsapp, business_type, primary_type, country_code into v from public.vendor_profiles where id = u;
  select string_agg(doc_type, ',' order by doc_type) into d from public.vendor_documents where vendor_id = u;
  perform pg_temp.ok('valid India payload → registered, flag true',
    r = 'registered' and v.onboarding_complete, r);
  perform pg_temp.ok('one contract written', (select count(*) from public.vendor_contracts where vendor_id = u) = 1);
  perform pg_temp.ok('docs pan/gst-less/business_registration/aadhaar', d = 'aadhaar,business_registration,pan', d);
  perform pg_temp.ok('pan detail has holder_name and address',
    (select detail ->> 'holder_name' = 'Harness Owner' and detail ->> 'address' = '12 Udhna, Surat'
       from public.vendor_documents where vendor_id = u and doc_type = 'pan'));
  perform pg_temp.ok('phone = business number, whatsapp = mobile',
    v.phone = '+912612345678' and v.whatsapp = '+919876543210', v.phone || ' / ' || v.whatsapp);
  perform pg_temp.ok('primary_type manufacturer → business_type Manufacturer',
    v.primary_type = 'manufacturer' and v.business_type = 'Manufacturer', v.business_type);
  perform pg_temp.ok('country_code IN', v.country_code = 'IN', v.country_code);
  perform pg_temp.ok('product under_review with its image, moq 50',
    (select count(*) from public.products p join public.product_images i on i.product_id = p.id
      where p.vendor_id = u and p.status = 'under_review' and p.moq = '50') = 1);
  perform pg_temp.ok('premises photo waits for review',
    (select count(*) from public.vendor_premises_photos where vendor_id = u and status = 'under_review') = 1);
  perform pg_temp.ok('profiles.active_role seller, onboarded',
    (select active_role::text = 'seller' and onboarded from public.profiles where id = u));
  perform pg_temp.ok('vendor_registrations row registered',
    (select count(*) from public.vendor_registrations where vendor_id = u and status = 'registered') = 1);
exception when others then perform pg_temp.ok('valid India payload', false, sqlstate || ' ' || sqlerrm);
end $c$;
rollback to savepoint c;

savepoint c;
do $c$
declare u uuid := pg_temp.new_user('t2-idem'); s uuid := gen_random_uuid(); p jsonb; r1 text; r2 text; r3 text;
begin
  p := pg_temp.india_payload(u);
  r1 := pg_temp.submit(u, s, p);
  r2 := pg_temp.submit(u, s, p);
  perform pg_temp.ok('same submission id twice → same result, 1 product, 1 contract',
    r1 = 'registered' and r2 = 'registered'
    and (select count(*) from public.products where vendor_id = u) = 1
    and (select count(*) from public.vendor_contracts where vendor_id = u) = 1, r1 || ' / ' || r2);
  r3 := pg_temp.submit(u, gen_random_uuid(), p);
  perform pg_temp.ok('second submission after registered → already_registered', r3 like 'ERR P0001 already_registered%', r3);
exception when others then perform pg_temp.ok('idempotency', false, sqlstate || ' ' || sqlerrm);
end $c$;
rollback to savepoint c;

savepoint c;
do $c$
declare u uuid := pg_temp.new_user('t2-atomic'); p jsonb; r text;
begin
  p := pg_temp.india_payload(u);
  p := jsonb_set(p, '{contract,agreement_version}', '"1999-01-v0"');
  r := pg_temp.submit(u, gen_random_uuid(), p);
  perform pg_temp.ok('failure on the contract step → nothing written',
    r like 'ERR 22023 invalid_contract%'
    and not exists (select 1 from public.vendor_documents where vendor_id = u)
    and not exists (select 1 from public.products where vendor_id = u)
    and not exists (select 1 from public.vendor_profiles where id = u and onboarding_complete)
    and not exists (select 1 from public.vendor_registrations where vendor_id = u), r);
exception when others then perform pg_temp.ok('atomicity', false, sqlstate || ' ' || sqlerrm);
end $c$;
rollback to savepoint c;

savepoint c;
do $c$
declare u uuid := pg_temp.new_user('t2-val'); p jsonb; r text;
begin
  p := pg_temp.india_payload(u);
  r := pg_temp.submit(u, gen_random_uuid(), jsonb_set(p, '{owner,email}', '"a"'));
  perform pg_temp.ok('invalid email "a" → invalid_email', r like 'ERR 22023 invalid_email%', r);
  r := pg_temp.submit(u, gen_random_uuid(), jsonb_set(p, '{website}', '"not a url"'));
  perform pg_temp.ok('website "not a url" → invalid_website', r like 'ERR 22023 invalid_website%', r);
  r := pg_temp.submit(u, gen_random_uuid(), jsonb_set(p, '{address,state}', '"Gujarat State"'));
  perform pg_temp.ok('state "Gujarat State" → invalid_state', r like 'ERR 22023 invalid_state%', r);
  r := pg_temp.submit(u, gen_random_uuid(), jsonb_set(p, '{address,city}', '"  "'));
  perform pg_temp.ok('blank city → invalid_city', r like 'ERR 22023 invalid_city%', r);
  r := pg_temp.submit(u, gen_random_uuid(), jsonb_set(p, '{business_phone}', '"9198765"'));
  perform pg_temp.ok('phone 9198765 → invalid_phone', r like 'ERR 22023 invalid_phone%', r);
  r := pg_temp.submit(u, gen_random_uuid(), jsonb_set(p, '{product,price}', '-50'));
  perform pg_temp.ok('price -50 → invalid_product', r like 'ERR 22023 invalid_product%', r);
  r := pg_temp.submit(u, gen_random_uuid(), jsonb_set(p, '{product,images}', '[]'));
  perform pg_temp.ok('product without images → invalid_product', r like 'ERR 22023 invalid_product%', r);
  r := pg_temp.submit(u, gen_random_uuid(), jsonb_set(p, '{capabilities}', '["abc"]'));
  perform pg_temp.ok('capability "abc" → invalid_capability', r like 'ERR 22023 invalid_capability%', r);
  r := pg_temp.submit(u, gen_random_uuid(), jsonb_set(p, '{documents,pan,number}', '"ABCDE12345"'));
  perform pg_temp.ok('bad PAN → invalid_pan', r like 'ERR 22023 invalid_pan%', r);
  r := pg_temp.submit(u, gen_random_uuid(), jsonb_set(p, '{documents,pan,path}', to_jsonb(gen_random_uuid() || '/kyc/pan.png')));
  perform pg_temp.ok('path of another user → invalid_file', r like 'ERR 22023 invalid_file%', r);
  r := pg_temp.submit(u, gen_random_uuid(), jsonb_set(p, '{documents,pan,path}', to_jsonb(u || '/kyc/missing.png')));
  perform pg_temp.ok('path not in storage.objects → invalid_file', r like 'ERR 22023 invalid_file%', r);
  r := pg_temp.submit(u, gen_random_uuid(), p || jsonb_build_object('padding', repeat('x', 70000)));
  perform pg_temp.ok('payload over 64 KB → payload_too_large', r like 'ERR 22023 payload_too_large%', r);
  r := pg_temp.submit(u, gen_random_uuid(), jsonb_set(p, '{documents,aadhaar}', 'null'));
  perform pg_temp.ok('India without masked Aadhaar → missing_document', r like 'ERR 22023 missing_document%', r);
exception when others then perform pg_temp.ok('validation', false, sqlstate || ' ' || sqlerrm);
end $c$;
rollback to savepoint c;

savepoint c;
do $c$
declare u uuid := pg_temp.new_user('t2-moq'); p jsonb; r text;
begin
  p := jsonb_set(pg_temp.india_payload(u), '{product,moq}', 'null');
  r := pg_temp.submit(u, gen_random_uuid(), p);
  perform pg_temp.ok('moq blank stored as NULL (no "2")',
    r = 'registered' and (select moq is null from public.products where vendor_id = u), r);
exception when others then perform pg_temp.ok('moq blank', false, sqlstate || ' ' || sqlerrm);
end $c$;
rollback to savepoint c;

savepoint c;
do $c$
declare u uuid := pg_temp.new_user('t2-os'); r text; d text;
begin
  update public.feature_flags set enabled = false where key = 'overseas_seller_registration';
  r := pg_temp.submit(u, gen_random_uuid(), pg_temp.overseas_payload(u));
  perform pg_temp.ok('overseas with switch off → invalid_country', r like 'ERR 22023 invalid_country%', r);
  update public.feature_flags set enabled = true where key = 'overseas_seller_registration';
  r := pg_temp.submit(u, gen_random_uuid(),
         pg_temp.overseas_payload(u) || jsonb_build_object('documents',
           pg_temp.overseas_payload(u) -> 'documents' || jsonb_build_object('pan', pg_temp.india_payload(u) #> '{documents,pan}')));
  perform pg_temp.ok('overseas payload with PAN keys → invalid_registration', r like 'ERR 22023 invalid_registration%', r);
  r := pg_temp.submit(u, gen_random_uuid(), pg_temp.overseas_payload(u));
  select string_agg(doc_type, ',' order by doc_type) into d from public.vendor_documents where vendor_id = u;
  perform pg_temp.ok('overseas valid → pending_review, flag false',
    r = 'pending_review' and not (select onboarding_complete from public.vendor_profiles where id = u), r);
  perform pg_temp.ok('overseas docs business_registration/owner_id/tax_id',
    d = 'business_registration,owner_id,tax_id', d);
  perform pg_temp.ok('overseas country_code AE', (select country_code from public.vendor_profiles where id = u) = 'AE');
  r := pg_temp.submit(u, gen_random_uuid(), pg_temp.overseas_payload(u));
  perform pg_temp.ok('second submit while pending → awaiting_approval', r like 'ERR P0001 awaiting_approval%', r);
exception when others then perform pg_temp.ok('overseas', false, sqlstate || ' ' || sqlerrm);
end $c$;
rollback to savepoint c;

savepoint c;
do $c$
declare u uuid := pg_temp.new_user('t2-wa'); r text;
begin
  r := pg_temp.submit(u, gen_random_uuid(), jsonb_set(pg_temp.india_payload(u), '{whatsapp_updates}', 'true'));
  perform pg_temp.ok('whatsapp_updates true → consent row, source onboarding',
    (select opted_in and source = 'onboarding' from public.contact_consent where profile_id = u and channel = 'whatsapp'), r);
exception when others then perform pg_temp.ok('whatsapp consent', false, sqlstate || ' ' || sqlerrm);
end $c$;
rollback to savepoint c;

savepoint c;
do $c$
declare u uuid := pg_temp.new_user('t2-cat'); p jsonb; r text;
begin
  perform pg_temp.obj('catalogues', u || '/onboarding.pdf');
  p := jsonb_set(pg_temp.india_payload(u), '{documents,catalogue_pdf}',
         jsonb_build_object('url', 'http://127.0.0.1:54321/storage/v1/object/public/catalogues/' || u || '/onboarding.pdf',
                            'title', 'Our range'));
  r := pg_temp.submit(u, gen_random_uuid(), p);
  perform pg_temp.ok('catalogue_pdf on Free → one catalogues row under_review',
    (select count(*) from public.catalogues where vendor_id = u and status = 'under_review') = 1, r);
exception when others then perform pg_temp.ok('catalogue pdf', false, sqlstate || ' ' || sqlerrm);
end $c$;
rollback to savepoint c;

savepoint c;
do $c$
declare u uuid := pg_temp.new_user('t2-sign'); n int;
begin
  insert into public.vendor_profiles (id, brand_name, onboarding_complete) values (u, 'Harness Legacy', true);
  perform pg_temp.obj('business-docs', u || '/contract/legacy.png');
  perform pg_temp.claims(u);
  begin
    set local role authenticated;
    perform public.sign_supplier_agreement('Legacy Owner', u || '/contract/legacy.png');
    perform public.sign_supplier_agreement('Legacy Owner', null);
    reset role;
  exception when others then
    perform pg_temp.ok('sign_supplier_agreement adds one contract once', false, sqlstate || ' ' || sqlerrm);
  end;
  select count(*) into n from public.vendor_contracts where vendor_id = u;
  perform pg_temp.ok('sign_supplier_agreement adds one contract once', n = 1, 'contracts=' || n);
exception when others then perform pg_temp.ok('sign agreement', false, sqlstate || ' ' || sqlerrm);
end $c$;
rollback to savepoint c;

savepoint c;
do $c$
declare r text;
begin
  begin
    perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    set local role anon;
    perform public.submit_vendor_registration(gen_random_uuid(), '{}'::jsonb);
    reset role;
    r := 'accepted';
  exception when others then r := sqlstate;
  end;
  perform pg_temp.ok('anon cannot submit a registration', r = '42501', r);
end $c$;
rollback to savepoint c;

-- ═════════════════════════════ Task 3: the flag and the photo cache are server-owned ══════════
-- Run one statement as the account; returns 'ok' or the SQLSTATE.
create function pg_temp.as_seller(u uuid, stmt text) returns text
language plpgsql as $$
begin
  perform pg_temp.claims(u);
  begin
    set local role authenticated;
    execute stmt;
    reset role;
    return 'ok';
  exception when others then
    return sqlstate;
  end;
end $$;

savepoint c;
do $c$
declare u uuid := pg_temp.new_user('t3-ins'); r text;
begin
  r := pg_temp.as_seller(u, format('insert into public.vendor_profiles (id, brand_name, onboarding_complete) values (%L, %L, true)', u, 'Bypass Co'));
  perform pg_temp.ok('browser insert onboarding_complete=true → 42501 (the audit''s bypass POST)', r = '42501', r);
  r := pg_temp.as_seller(u, format('insert into public.vendor_profiles (id, brand_name, office_photos) values (%L, %L, %L)',
                                   u, 'Photo Co', array[pg_temp.pub(u || '/office/x.jpg')]));
  perform pg_temp.ok('browser insert with office_photos → 42501', r = '42501', r);
end $c$;
rollback to savepoint c;

savepoint c;
do $c$
declare u uuid := pg_temp.new_user('t3-upd'); r text;
begin
  insert into public.vendor_profiles (id, brand_name) values (u, 'Plain Co');
  r := pg_temp.as_seller(u, format('update public.vendor_profiles set onboarding_complete = true where id = %L', u));
  perform pg_temp.ok('browser update onboarding_complete → 42501', r = '42501', r);
  r := pg_temp.as_seller(u, format('update public.vendor_profiles set office_photos = %L where id = %L',
                                   array[pg_temp.pub(u || '/office/x.jpg')], u));
  perform pg_temp.ok('browser update office_photos → 42501', r = '42501', r);
  r := pg_temp.as_seller(u, format('update public.vendor_profiles set brand_name = %L where id = %L', 'Renamed Co', u));
  perform pg_temp.ok('browser update brand_name still works',
    r = 'ok' and (select brand_name from public.vendor_profiles where id = u) = 'Renamed Co', r);
end $c$;
rollback to savepoint c;

savepoint c;
do $c$
declare u uuid := pg_temp.new_user('t3-rpc'); r text;
begin
  r := pg_temp.submit(u, gen_random_uuid(), pg_temp.india_payload(u));
  perform pg_temp.ok('submit RPC still sets the flag',
    r = 'registered' and (select onboarding_complete from public.vendor_profiles where id = u), r);
end $c$;
rollback to savepoint c;

-- ═════════════════════════════ Task 4: publishing needs a registered seller ══════════════════
-- Like as_seller, but returns "<sqlstate>:<message>" so the registration message can be checked.
create function pg_temp.as_seller_msg(u uuid, stmt text) returns text
language plpgsql as $$
begin
  perform pg_temp.claims(u);
  begin
    set local role authenticated;
    execute stmt;
    reset role;
    return 'ok';
  exception when others then
    return sqlstate || ':' || sqlerrm;
  end;
end $$;

savepoint c;
do $c$
declare u uuid := pg_temp.new_user('t4-off'); r text;
begin
  update public.feature_flags set enabled = false, allow_profile_ids = '{}' where key = 'seller_registration_required';
  insert into public.vendor_profiles (id, brand_name) values (u, 'Unregistered Off');
  r := pg_temp.as_seller_msg(u, format('insert into public.products (vendor_id, name) values (%L, %L)', u, 'Off listing'));
  perform pg_temp.ok('switch off: unregistered seller inserts a product', r = 'ok', r);
end $c$;
rollback to savepoint c;

savepoint c;
do $c$
declare u uuid := pg_temp.new_user('t4-on'); r text; rfq uuid;
begin
  update public.feature_flags set enabled = true where key = 'seller_registration_required';
  insert into public.vendor_profiles (id, brand_name) values (u, 'Unregistered On');
  r := pg_temp.as_seller_msg(u, format('insert into public.products (vendor_id, name) values (%L, %L)', u, 'On listing'));
  perform pg_temp.ok('switch on: unregistered seller product → 42501 registration', r like '42501:Finish your seller registration first%', r);
  r := pg_temp.as_seller_msg(u, format('insert into public.product_videos (vendor_id) values (%L)', u));
  perform pg_temp.ok('switch on: unregistered seller video → 42501 registration', r like '42501:Finish your seller registration first%', r);
  r := pg_temp.as_seller_msg(u, format('insert into public.catalogues (vendor_id, title) values (%L, %L)', u, 'Range'));
  perform pg_temp.ok('switch on: unregistered seller catalogue → 42501 registration', r like '42501:Finish your seller registration first%', r);
  r := pg_temp.as_seller_msg(u, format('insert into public.advertisements (vendor_id, title) values (%L, %L)', u, 'Ad'));
  perform pg_temp.ok('switch on: unregistered seller ad → 42501 registration', r like '42501:Finish your seller registration first%', r);
  select id into rfq from public.rfqs limit 1;
  r := pg_temp.as_seller_msg(u, format('insert into public.quotes (rfq_id, vendor_id) values (%L, %L)', rfq, u));
  perform pg_temp.ok('switch on: unregistered seller quote → 42501 registration', r like '42501:Finish your seller registration first%', r);
end $c$;
rollback to savepoint c;

savepoint c;
do $c$
declare u uuid := pg_temp.new_user('t4-reg'); r text;
begin
  update public.feature_flags set enabled = true where key = 'seller_registration_required';
  r := pg_temp.as_seller_msg('22222222-2222-2222-2222-222222222222',
         'insert into public.products (vendor_id, name, status) values (''22222222-2222-2222-2222-222222222222'', ''Exempt listing'', ''draft'')');
  perform pg_temp.ok('switch on: exempt 22222222-… inserts a product', r = 'ok', r);
  r := pg_temp.submit(u, gen_random_uuid(), jsonb_set(pg_temp.india_payload(u), '{product}', 'null')
                       || jsonb_build_object('documents', pg_temp.india_payload(u) -> 'documents'
                            || jsonb_build_object('catalogue', jsonb_build_array(jsonb_build_object('path', u || '/kyc/cat.pdf', 'name', 'cat.pdf', 'mime', 'application/pdf')))));
  r := pg_temp.as_seller_msg(u, format('insert into public.products (vendor_id, name) values (%L, %L)', u, 'Registered listing'));
  perform pg_temp.ok('switch on: registered seller with contract inserts a product', r = 'ok', r);
end $c$;
rollback to savepoint c;

savepoint c;
do $c$
declare u uuid := pg_temp.new_user('t4-edit'); pid uuid; r text;
begin
  insert into public.vendor_profiles (id, brand_name) values (u, 'Has Listing');
  insert into public.products (vendor_id, name) values (u, 'Old listing') returning id into pid;
  update public.feature_flags set enabled = true where key = 'seller_registration_required';
  r := pg_temp.as_seller_msg(u, format('update public.products set name = %L where id = %L', 'Old listing, edited', pid));
  perform pg_temp.ok('switch on: existing listing still editable', r = 'ok', r);
end $c$;
rollback to savepoint c;

savepoint c;
do $c$
declare u uuid := pg_temp.new_user('t4-admin'); r text;
begin
  update public.feature_flags set enabled = true where key = 'seller_registration_required';
  insert into public.vendor_profiles (id, brand_name) values (u, 'Moderated');
  insert into admin.admin_users (id, admin_role, is_active) values ('33333333-3333-3333-3333-333333333333', 'product_moderator', true)
    on conflict (id) do update set admin_role = 'product_moderator', is_active = true;
  r := pg_temp.as_seller_msg('33333333-3333-3333-3333-333333333333',
         format('insert into public.products (vendor_id, name) values (%L, %L)', u, 'Moderator listing'));
  perform pg_temp.ok('switch on: product_moderator insert unaffected', r = 'ok', r);
end $c$;
rollback to savepoint c;

-- ═════════════════════════════ Task 5: photo review, registration queue, decisions ═══════════
create function pg_temp.as_admin(role text) returns uuid
language plpgsql as $$
begin
  insert into admin.admin_users (id, admin_role, is_active)
  values ('33333333-3333-3333-3333-333333333333', role::public.admin_role_type, true)
  on conflict (id) do update set admin_role = excluded.admin_role, is_active = true;
  return '33333333-3333-3333-3333-333333333333'::uuid;
end $$;

savepoint c;
do $c$
declare u uuid := pg_temp.new_user('t5-photo'); pid uuid; r text; mod uuid; n int;
begin
  insert into public.vendor_profiles (id, brand_name) values (u, 'Photo Seller');
  perform pg_temp.obj('product-images', u || '/office/front.jpg');  -- the file exists, as after a real upload
  r := pg_temp.as_seller_msg(u, format('insert into public.vendor_premises_photos (vendor_id, url, position) values (%L, %L, 0)',
                                       u, pg_temp.pub(u || '/office/front.jpg')));
  select id into pid from public.vendor_premises_photos where vendor_id = u;
  perform pg_temp.ok('seller inserts photo → under_review, not in office_photos',
    r = 'ok' and (select status::text from public.vendor_premises_photos where id = pid) = 'under_review'
    and (select cardinality(office_photos) from public.vendor_profiles where id = u) = 0, r);
  r := pg_temp.as_seller_msg(u, format('insert into public.vendor_premises_photos (vendor_id, url) values (%L, %L)',
                                       u, pg_temp.pub(gen_random_uuid() || '/office/theirs.jpg')));
  perform pg_temp.ok('seller cannot add a photo from another account''s folder', r like '22023:invalid_file%', r);

  mod := pg_temp.as_admin('support');
  r := pg_temp.as_seller_msg(mod, format('select public.admin_premises_photo_review(%L, true, null, (select status::text from public.vendor_premises_photos where id = %L))', pid, pid));
  perform pg_temp.ok('support cannot review photos (42501)', r like '42501%', r);

  mod := pg_temp.as_admin('product_moderator');
  r := pg_temp.as_seller_msg(mod, format('select public.admin_premises_photo_review(%L, false, null, (select status::text from public.vendor_premises_photos where id = %L))', pid, pid));
  perform pg_temp.ok('reject without reason → 22023', r like '22023%', r);
  r := pg_temp.as_seller_msg(mod, format('select public.admin_premises_photo_review(%L, true, null, (select status::text from public.vendor_premises_photos where id = %L))', pid, pid));
  perform pg_temp.ok('moderator approves → in office_photos',
    r = 'ok' and (select office_photos from public.vendor_profiles where id = u) = array[pg_temp.pub(u || '/office/front.jpg')], r);
  r := pg_temp.as_seller_msg(mod, format('select public.admin_premises_photo_review(%L, false, %L, (select status::text from public.vendor_premises_photos where id = %L))', pid, 'Shutter is closed', pid));
  select count(*) into n from public.notifications where profile_id = u and kind = 'premises_photo_rejected';
  perform pg_temp.ok('reject → notification row, photo leaves office_photos',
    r = 'ok' and n = 1 and (select cardinality(office_photos) from public.vendor_profiles where id = u) = 0, r || ' n=' || n);
end $c$;
rollback to savepoint c;

savepoint c;
do $c$
declare u uuid := pg_temp.new_user('t5-cap'); r text; i int;
begin
  insert into public.vendor_profiles (id, brand_name) values (u, 'Twelve Photos');
  for i in 1..12 loop
    insert into public.vendor_premises_photos (vendor_id, url, position) values (u, pg_temp.pub(u || '/office/p' || i || '.jpg'), i);
  end loop;
  r := pg_temp.as_seller_msg(u, format('insert into public.vendor_premises_photos (vendor_id, url) values (%L, %L)',
                                       u, pg_temp.pub(u || '/office/p13.jpg')));
  perform pg_temp.ok('13th photo refused', r like '22023:premises_photo_limit%', r);
end $c$;
rollback to savepoint c;

savepoint c;
do $c$
declare a uuid := pg_temp.new_user('t5-qa'); b uuid := pg_temp.new_user('t5-qb'); adm uuid; first record; nxt record;
        r text; c jsonb;
begin
  update public.feature_flags set enabled = true where key = 'overseas_seller_registration';
  -- The queue is global: other registrations waiting on this stack (spec runs) would fill its first page. This case
  -- is rolled back, so they come back afterwards.
  delete from public.vendor_registrations where status = 'pending_review';
  perform pg_temp.submit(a, gen_random_uuid(), pg_temp.overseas_payload(a));
  perform pg_temp.submit(b, gen_random_uuid(), pg_temp.overseas_payload(b));
  update public.vendor_registrations set created_at = now() - interval '6 days' where vendor_id = a;
  adm := pg_temp.as_admin('vendor_ops');
  perform pg_temp.claims(adm);
  set local role authenticated;
  select * into first from public.admin_registration_queue('approval', 1) q
   where q.vendor_id in (a, b) order by q.waiting_since limit 1;
  select * into nxt from public.admin_registration_queue('approval', 50, first.waiting_since, first.submission_id) q
   where q.vendor_id in (a, b) limit 1;
  c := public.admin_registration_queue_counts();
  reset role;
  perform pg_temp.ok('approval queue: oldest first, keyset continues',
    first.vendor_id = a and first.days_waiting >= 5 and nxt.vendor_id = b,
    coalesce(first.vendor_id::text, 'null') || ' then ' || coalesce(nxt.vendor_id::text, 'null'));
  perform pg_temp.ok('counts.overdue counts a registration waiting > 5 days', (c ->> 'overdue')::int >= 1, c::text);
end $c$;
rollback to savepoint c;

savepoint c;
do $c$
declare u uuid := pg_temp.new_user('t5-docs'); adm uuid; n int;
begin
  -- As above: other sellers' unreviewed documents (rolled back with the case) would fill the oldest-first page.
  delete from public.vendor_documents where not verified and reviewed_at is null;
  perform pg_temp.submit(u, gen_random_uuid(), pg_temp.india_payload(u));
  adm := pg_temp.as_admin('support');
  perform pg_temp.claims(adm);
  set local role authenticated;
  select count(*) into n from public.admin_registration_queue('documents', 100) q where q.vendor_id = u and q.pending_docs = 3;
  reset role;
  perform pg_temp.ok('documents queue lists a seller with 3 unreviewed documents', n = 1, 'rows=' || n);
end $c$;
rollback to savepoint c;

savepoint c;
do $c$
declare u uuid := pg_temp.new_user('t5-dec'); w uuid := pg_temp.new_user('t5-dec2'); adm uuid; r text; s jsonb;
begin
  update public.feature_flags set enabled = true where key = 'overseas_seller_registration';
  perform pg_temp.submit(u, gen_random_uuid(), pg_temp.overseas_payload(u));
  perform pg_temp.submit(w, gen_random_uuid(), pg_temp.overseas_payload(w));

  adm := pg_temp.as_admin('product_moderator');
  r := pg_temp.as_seller_msg(adm, format('select public.admin_vendor_registration_decide(%L, %L, true, null)', u, pg_temp.latest_sub(u)));
  perform pg_temp.ok('product_moderator cannot decide registrations (42501)', r like '42501%', r);

  adm := pg_temp.as_admin('vendor_ops');
  delete from public.vendor_contracts where vendor_id = w;
  r := pg_temp.as_seller_msg(adm, format('select public.admin_vendor_registration_decide(%L, %L, true, null)', w, pg_temp.latest_sub(w)));
  perform pg_temp.ok('approve overseas without contract refused', r like 'P0001:no_contract%', r);

  r := pg_temp.as_seller_msg(adm, format('select public.admin_vendor_registration_decide(%L, %L, true, null)', u, pg_temp.latest_sub(u)));
  perform pg_temp.ok('approve overseas → flag true, status registered, seller told',
    r = 'ok' and (select onboarding_complete from public.vendor_profiles where id = u)
    and (select status from public.vendor_registrations where vendor_id = u) = 'registered'
    and exists (select 1 from public.notifications where profile_id = u and kind = 'registration_approved'), r);
end $c$;
rollback to savepoint c;

savepoint c;
do $c$
declare u uuid := pg_temp.new_user('t5-rej'); adm uuid; r text; s jsonb;
begin
  update public.feature_flags set enabled = true where key = 'overseas_seller_registration';
  perform pg_temp.submit(u, gen_random_uuid(), pg_temp.overseas_payload(u));
  adm := pg_temp.as_admin('vendor_ops');
  r := pg_temp.as_seller_msg(adm, format('select public.admin_vendor_registration_decide(%L, %L, false, null)', u, pg_temp.latest_sub(u)));
  perform pg_temp.ok('reject without a reason → 22023', r like '22023%', r);
  r := pg_temp.as_seller_msg(adm, format('select public.admin_vendor_registration_decide(%L, %L, false, %L)', u, pg_temp.latest_sub(u), 'Licence is expired'));
  perform pg_temp.claims(u);
  set local role authenticated;
  s := public.my_seller_registration();
  reset role;
  perform pg_temp.ok('reject overseas → status rejected with reason, my_seller_registration shows it',
    r = 'ok' and s ->> 'status' = 'rejected' and s ->> 'reason' = 'Licence is expired'
    and not (select onboarding_complete from public.vendor_profiles where id = u), r || ' ' || s::text);
  r := pg_temp.submit(u, gen_random_uuid(), pg_temp.overseas_payload(u));
  perform pg_temp.ok('a rejected overseas seller can resubmit (pending again)', r = 'pending_review', r);
end $c$;
rollback to savepoint c;

-- ═════════════════════════════ The final review's fixes (2026-11-13) ═════════════════════════════

-- #1 a premises photo is a file in Cosora's own Storage, and its file can't be swapped once a row points at it
savepoint c;
do $c$
declare u uuid := pg_temp.new_user('r1-host'); r text; adm uuid; ph uuid;
begin
  insert into public.vendor_profiles (id, brand_name, onboarding_complete) values (u, 'Host Co', true);
  perform pg_temp.obj('product-images', u || '/office/x.jpg');
  r := pg_temp.as_seller_msg(u, format('insert into public.vendor_premises_photos (vendor_id, url) values (%L, %L)',
         u, 'https://evil.example/storage/v1/object/public/product-images/' || u || '/office/x.jpg'));
  perform pg_temp.ok('#1 a photo on another host is refused', r like '22023:invalid_file%', r);
  r := pg_temp.as_seller_msg(u, format('insert into public.vendor_premises_photos (vendor_id, url) values (%L, %L)',
         u, pg_temp.pub(u || '/office/missing.jpg')));
  perform pg_temp.ok('#1 a photo whose file does not exist is refused', r like '22023:invalid_file%', r);
  r := pg_temp.as_seller_msg(u, format('insert into public.vendor_premises_photos (vendor_id, url) values (%L, %L)',
         u, pg_temp.pub(u || '/office/x.jpg')));
  perform pg_temp.ok('#1 a photo in Cosora''s Storage is accepted', r = 'ok', r);
  perform pg_temp.ok('#1 its file counts as in use', public.premises_photo_file_in_use('product-images', u || '/office/x.jpg'), '');
  r := pg_temp.as_seller_msg(u, format('update storage.objects set metadata = %L::jsonb where bucket_id = %L and name = %L',
         '{"swapped": true}', 'product-images', u || '/office/x.jpg'));
  perform pg_temp.ok('#1 the seller can''t overwrite the file behind the photo',
    coalesce((select metadata ->> 'swapped' from storage.objects where bucket_id = 'product-images' and name = u || '/office/x.jpg'), '') = '', r);

  insert into public.vendor_premises_photos (vendor_id, url, position)
  values (u, 'https://evil.example/storage/v1/object/public/product-images/' || u || '/office/x.jpg', 5) returning id into ph;
  adm := pg_temp.as_admin('product_moderator');
  r := pg_temp.as_seller_msg(adm, format('select public.admin_premises_photo_review(%L, true, null, (select status::text from public.vendor_premises_photos where id = %L))', ph, ph));
  perform pg_temp.ok('#1 staff can''t approve a photo stored elsewhere', r like '22023%', r);
end $c$;
rollback to savepoint c;

savepoint c;
do $c$
declare u uuid := pg_temp.new_user('r1-submit'); p jsonb; r text;
begin
  p := pg_temp.india_payload(u);
  p := jsonb_set(p, '{premises_photos}', jsonb_build_array(
         'https://evil.example/storage/v1/object/public/product-images/' || u || '/office/o1.jpg'));
  r := pg_temp.submit(u, gen_random_uuid(), p);
  perform pg_temp.ok('#1 the submit refuses a photo on another host', r like 'ERR 22023 invalid_file%', r);
end $c$;
rollback to savepoint c;

-- #2 a browser can't move its registered country
savepoint c;
do $c$
declare u uuid := pg_temp.new_user('r2-cc'); w uuid := pg_temp.new_user('r2-new'); x uuid := pg_temp.new_user('r2-null');
        r text; adm uuid;
begin
  insert into public.vendor_profiles (id, brand_name, country, onboarding_complete) values (u, 'India Co', 'India', true);
  r := pg_temp.as_seller(u, format('update public.vendor_profiles set country_code = %L where id = %L', 'AE', u));
  perform pg_temp.ok('#2 country_code → AE refused', r = '42501', r);
  r := pg_temp.as_seller(u, format('update public.vendor_profiles set country = %L where id = %L', 'United Arab Emirates', u));
  perform pg_temp.ok('#2 country → United Arab Emirates refused', r = '42501', r);
  r := pg_temp.as_seller(u, format('update public.vendor_profiles set city = %L where id = %L', 'Surat', u));
  perform pg_temp.ok('#2 other edits still save', r = 'ok', r);
  r := pg_temp.as_seller(w, format('insert into public.vendor_profiles (id, brand_name, country) values (%L, %L, %L)', w, 'Gulf Co', 'United Arab Emirates'));
  perform pg_temp.ok('#2 a new row outside India refused', r = '42501', r);
  r := pg_temp.as_seller(w, format('insert into public.vendor_profiles (id, brand_name, country) values (%L, %L, %L)', w, 'Desi Co', 'India'));
  perform pg_temp.ok('#2 a new row in India accepted', r = 'ok', r);
  insert into public.vendor_profiles (id, brand_name, country, country_code) values (x, 'Unknown Co', 'Narnia', null);
  r := pg_temp.as_seller(x, format('update public.vendor_profiles set country = %L where id = %L', 'India', x));
  perform pg_temp.ok('#2 an unknown country may become India', r = 'ok' and (select country_code from public.vendor_profiles where id = x) = 'IN', r);
  adm := pg_temp.as_admin('super_admin');
  r := pg_temp.as_seller(adm, format('update public.vendor_profiles set country = %L where id = %L', 'United Arab Emirates', u));
  perform pg_temp.ok('#2 staff may correct it', r = 'ok', r);
end $c$;
rollback to savepoint c;

-- #3 nothing goes live while a registration waits or was sent back
savepoint c;
do $c$
declare u uuid := pg_temp.new_user('r3-hold'); r text; adm uuid;
begin
  update public.feature_flags set enabled = true where key = 'overseas_seller_registration';
  perform pg_temp.submit(u, gen_random_uuid(), pg_temp.overseas_payload(u));
  begin
    update public.products set status = 'live' where vendor_id = u;
    r := 'went live';
  exception when others then
    r := sqlstate || ':' || sqlerrm;
  end;
  perform pg_temp.ok('#3 a pending overseas seller''s first product can''t be approved', r like 'P0001:%waiting for Cosora%', r);
  adm := pg_temp.as_admin('vendor_ops');
  r := pg_temp.as_seller_msg(adm, format('select public.admin_vendor_registration_decide(%L, %L, true, null)', u, pg_temp.latest_sub(u)));
  update public.products set status = 'live' where vendor_id = u;
  perform pg_temp.ok('#3 after approval it can',
    r = 'ok' and (select status::text from public.products where vendor_id = u) = 'live', r);
end $c$;
rollback to savepoint c;

-- #4 a resubmission replaces what the sent-back one left in review; the 12 count approved photos
savepoint c;
do $c$
declare u uuid := pg_temp.new_user('r4-resub'); adm uuid; r text; s jsonb; i int;
begin
  update public.feature_flags set enabled = true where key = 'overseas_seller_registration';
  perform pg_temp.obj('catalogues', u || '/range.pdf');
  r := pg_temp.submit(u, gen_random_uuid(), jsonb_set(pg_temp.overseas_payload(u), '{documents,catalogue_pdf}',
         jsonb_build_object('title', 'Range', 'url', 'http://127.0.0.1:54321/storage/v1/object/public/catalogues/' || u || '/range.pdf')));
  adm := pg_temp.as_admin('vendor_ops');
  r := pg_temp.as_seller_msg(adm, format('select public.admin_vendor_registration_decide(%L, %L, false, %L)', u, pg_temp.latest_sub(u), 'Wrong licence'));
  -- The payload (and its files) is made as the harness, then sent as the seller.
  s := jsonb_set(pg_temp.overseas_payload(u), '{documents,catalogue_pdf}', jsonb_build_object('title', 'Range',
         'url', 'http://127.0.0.1:54321/storage/v1/object/public/catalogues/' || u || '/range.pdf'));
  perform pg_temp.claims(u);
  set local role authenticated;
  s := public.submit_vendor_registration(gen_random_uuid(), s);
  reset role;
  perform pg_temp.ok('#4 resubmitting keeps one first product and one catalogue (no catalogue_limit)',
    s ->> 'status' = 'pending_review'
    and (select count(*) from public.products where vendor_id = u) = 1
    and (select count(*) from public.catalogues where vendor_id = u) = 1, s::text);
  perform pg_temp.ok('#4 the first submission''s product and catalogue are gone, and a file sent again isn''t handed back',
    (s ->> 'catalogue_id') is not null
    and not exists (select 1 from jsonb_array_elements(s -> 'superseded_public') sp(f) where sp.f ->> 'path' like '%/range.pdf')
    and not exists (select 1 from jsonb_array_elements_text(s -> 'superseded_files') o(f) where o.f like '%/licence.pdf'), s::text);

  update public.vendor_registrations set status = 'registered' where vendor_id = u;
  update public.vendor_profiles set onboarding_complete = false where id = u;
  delete from public.vendor_registrations where vendor_id = u;
  for i in 1..11 loop
    perform pg_temp.obj('product-images', u || '/office/live' || i || '.jpg');
    insert into public.vendor_premises_photos (vendor_id, url, position, status)
    values (u, pg_temp.pub(u || '/office/live' || i || '.jpg'), i, 'live');
  end loop;
  perform pg_temp.obj('product-images', u || '/office/o2.jpg');
  r := pg_temp.submit(u, gen_random_uuid(), jsonb_set(pg_temp.overseas_payload(u), '{premises_photos}',
         jsonb_build_array(pg_temp.pub(u || '/office/o1.jpg'), pg_temp.pub(u || '/office/o2.jpg'))));
  perform pg_temp.ok('#4 11 approved + 2 new photos → premises_photo_limit', r like 'ERR 22023 premises_photo_limit%', r);
end $c$;
rollback to savepoint c;

-- #7 a decided submission can't be replayed into a false success
savepoint c;
do $c$
declare u uuid := pg_temp.new_user('r7-replay'); sid uuid := gen_random_uuid(); adm uuid; r text;
begin
  update public.feature_flags set enabled = true where key = 'overseas_seller_registration';
  perform pg_temp.submit(u, sid, pg_temp.overseas_payload(u));
  adm := pg_temp.as_admin('vendor_ops');
  r := pg_temp.as_seller_msg(adm, format('select public.admin_vendor_registration_decide(%L, %L, false, %L)', u, sid, 'Unreadable passport'));
  r := pg_temp.submit(u, sid, pg_temp.overseas_payload(u));
  perform pg_temp.ok('#7 replaying a sent-back submission → submission_closed', r like 'ERR P0001 submission_closed%', r);
end $c$;
rollback to savepoint c;

-- #8 a decision names the submission the admin reviewed
savepoint c;
do $c$
declare u uuid := pg_temp.new_user('r8-stale'); old_sid uuid := gen_random_uuid(); adm uuid; r text;
begin
  update public.feature_flags set enabled = true where key = 'overseas_seller_registration';
  perform pg_temp.submit(u, old_sid, pg_temp.overseas_payload(u));
  adm := pg_temp.as_admin('vendor_ops');
  r := pg_temp.as_seller_msg(adm, format('select public.admin_vendor_registration_decide(%L, %L, false, %L)', u, old_sid, 'Fix the licence'));
  perform pg_temp.submit(u, gen_random_uuid(), pg_temp.overseas_payload(u));
  r := pg_temp.as_seller_msg(adm, format('select public.admin_vendor_registration_decide(%L, %L, true, null)', u, old_sid));
  perform pg_temp.ok('#8 approving with the old submission id → not_pending', r like 'P0001:not_pending%', r);
end $c$;
rollback to savepoint c;

-- #9 crafted payloads get refusal keys, not raw errors
savepoint c;
do $c$
declare u uuid := pg_temp.new_user('r9-a'); w uuid := pg_temp.new_user('r9-b'); x uuid := pg_temp.new_user('r9-c'); r text;
begin
  r := pg_temp.submit(u, gen_random_uuid(), jsonb_set(pg_temp.india_payload(u), '{documents,registration,kind}', 'null'::jsonb));
  perform pg_temp.ok('#9 a missing registration kind → invalid_registration', r like 'ERR 22023 invalid_registration%', r);
  r := pg_temp.submit(w, gen_random_uuid(), jsonb_set(pg_temp.india_payload(w), '{product,moq}', '1e30'::jsonb));
  perform pg_temp.ok('#9 a huge MOQ → invalid_product', r like 'ERR 22023 invalid_product%', r);
  r := pg_temp.submit(x, gen_random_uuid(), jsonb_set(pg_temp.india_payload(x), '{whatsapp_updates}', '"yes"'::jsonb));
  perform pg_temp.ok('#9 a non-boolean whatsapp_updates is ignored, not a crash', r = 'registered', r);
end $c$;
rollback to savepoint c;

-- #11 staff ids aren't readable; a seller asks only about themselves
savepoint c;
do $c$
declare u uuid := pg_temp.new_user('r11-a'); w uuid := pg_temp.new_user('r11-b'); r text;
begin
  insert into public.vendor_profiles (id, brand_name) values (u, 'A Co'), (w, 'B Co');
  r := pg_temp.as_seller(u, 'select reviewed_by from public.vendor_premises_photos limit 1');
  perform pg_temp.ok('#11 reviewed_by not readable', r = '42501', r);
  r := pg_temp.as_seller(u, 'select decided_by from public.vendor_registrations limit 1');
  perform pg_temp.ok('#11 decided_by not readable', r = '42501', r);
  perform pg_temp.claims(u);
  set local role authenticated;
  r := coalesce(public.seller_registered(w)::text, 'null');
  reset role;
  perform pg_temp.ok('#11 seller_registered about someone else → null', r = 'null', r);
end $c$;
rollback to savepoint c;

-- #12 a photo added for review doesn't rewrite the profile
savepoint c;
do $c$
declare u uuid := pg_temp.new_user('r12-cache'); before xid; after xid;
begin
  insert into public.vendor_profiles (id, brand_name) values (u, 'Cache Co');
  perform pg_temp.obj('product-images', u || '/office/c.jpg');
  select xmin into before from public.vendor_profiles where id = u;
  insert into public.vendor_premises_photos (vendor_id, url) values (u, pg_temp.pub(u || '/office/c.jpg'));
  select xmin into after from public.vendor_profiles where id = u;
  perform pg_temp.ok('#12 an under-review photo leaves vendor_profiles untouched', before = after, before || ' ' || after);
end $c$;
rollback to savepoint c;

-- @@TASK6@@

rollback;
