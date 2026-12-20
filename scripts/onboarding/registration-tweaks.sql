-- ─────────────────────────────────────────────────────────────────────────────
-- REGISTRATION TWEAKS HARNESS (2026-12-09; migration 20261209100000, plan vendor-onboarding-tweaks-plan-2026-12-09.md).
-- Several business types; no categories; no product and no catalogue; a first product with its category's answers.
-- Each case in its own savepoint; the whole file rolls back. Helpers copied from scripts/onboarding/registration.sql.
--   docker exec -i supabase_db_localstack psql -U postgres -d postgres -q < scripts/onboarding/registration-tweaks.sql 2>&1 | grep -E "PASS|FAIL"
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

update public.feature_flags set enabled = true where key = 'seller_registration_required';

-- A product category that asks garment questions, and one that asks machine questions.
create function pg_temp.cat(sub text) returns uuid language sql as $$
  select c.id from public.categories c where lower(c.name) = lower(sub) limit 1 $$;

savepoint c;
do $c$
declare u uuid := pg_temp.new_user('tw-types'); r text; v record;
begin
  r := pg_temp.submit(u, gen_random_uuid(), (pg_temp.india_payload(u) - 'primary_type')
         || jsonb_build_object('business_types', jsonb_build_array('job_worker', 'manufacturer', 'job_worker')));
  select primary_type, business_type, business_types into v from public.vendor_profiles where id = u;
  perform pg_temp.ok('several business types saved in order, first is primary',
    r = 'registered' and v.business_types = array['job_worker', 'manufacturer'] and v.primary_type = 'job_worker'
    and v.business_type = 'Job worker, Manufacturer', r || ' ' || coalesce(v.business_types::text, '') || ' ' || coalesce(v.business_type, ''));
end $c$;
rollback to savepoint c;

savepoint c;
do $c$
declare u uuid := pg_temp.new_user('tw-old'); r text; v record;
begin
  r := pg_temp.submit(u, gen_random_uuid(), pg_temp.india_payload(u));
  select primary_type, business_types into v from public.vendor_profiles where id = u;
  perform pg_temp.ok('an older app''s primary_type alone still registers', r = 'registered'
    and v.business_types = array['manufacturer'], r || ' ' || coalesce(v.business_types::text, ''));
end $c$;
rollback to savepoint c;

savepoint c;
do $c$
declare u uuid := pg_temp.new_user('tw-badtype'); r text;
begin
  r := pg_temp.submit(u, gen_random_uuid(), (pg_temp.india_payload(u) - 'primary_type')
         || jsonb_build_object('business_types', jsonb_build_array('manufacturer', 'astronaut')));
  perform pg_temp.ok('an unknown business type is refused', r like 'ERR%invalid_primary_type%', r);
  r := pg_temp.submit(u, gen_random_uuid(), (pg_temp.india_payload(u) - 'primary_type')
         || jsonb_build_object('business_types', jsonb_build_array()));
  perform pg_temp.ok('no business type is refused', r like 'ERR%invalid_primary_type%', r);
end $c$;
rollback to savepoint c;

savepoint c;
do $c$
declare u uuid := pg_temp.new_user('tw-nocat'); r text;
begin
  r := pg_temp.submit(u, gen_random_uuid(), pg_temp.india_payload(u) || jsonb_build_object('categories', jsonb_build_array()));
  perform pg_temp.ok('no business categories registers', r = 'registered', r);
end $c$;
rollback to savepoint c;

savepoint c;
do $c$
declare u uuid := pg_temp.new_user('tw-noprod'); r text;
begin
  r := pg_temp.submit(u, gen_random_uuid(), pg_temp.india_payload(u) || jsonb_build_object('product', null));
  perform pg_temp.ok('no product and no catalogue registers', r = 'registered'
    and not exists (select 1 from public.products where vendor_id = u), r);
end $c$;
rollback to savepoint c;

savepoint c;
do $c$
declare u uuid := pg_temp.new_user('tw-answers'); r text; p record; cat uuid := pg_temp.cat('Women''s Dresses');
begin
  r := pg_temp.submit(u, gen_random_uuid(), pg_temp.india_payload(u) || jsonb_build_object('product',
         (pg_temp.india_payload(u) -> 'product') || jsonb_build_object(
           'category_id', cat, 'fit_type', 'Regular', 'gender', 'women', 'pattern', jsonb_build_array('Solid'),
           'occasion', jsonb_build_array('Casual'), 'neck_type', 'Round', 'sleeve_type', null, 'collar_type', null,
           'country_of_origin', 'India', 'waist_sizes', jsonb_build_array(), 'lengths', jsonb_build_array(),
           'location', 'Surat', 'attributes', jsonb_build_object('colours', jsonb_build_array('Blue', 'Teal')))));
  select fit_type, gender, pattern, neck_type, country_of_origin, location, attributes, category_id into p
    from public.products where vendor_id = u;
  perform pg_temp.ok('first product keeps its category and answers', r = 'registered'
    and p.category_id = cat and p.fit_type = 'Regular' and p.gender = 'women' and p.pattern = array['Solid']
    and p.neck_type = 'Round' and p.country_of_origin = 'India' and p.location = 'Surat'
    and p.attributes -> 'colours' = '["Blue","Teal"]'::jsonb, r || ' ' || coalesce(row_to_json(p)::text, 'no row'));
end $c$;
rollback to savepoint c;

savepoint c;
do $c$
declare u uuid := pg_temp.new_user('tw-badattr'); r text;
begin
  r := pg_temp.submit(u, gen_random_uuid(), pg_temp.india_payload(u) || jsonb_build_object('product',
         (pg_temp.india_payload(u) -> 'product') || jsonb_build_object('attributes', jsonb_build_array('x'))));
  perform pg_temp.ok('attributes that aren''t an object are refused', r like 'ERR%invalid_product%', r);
  u := pg_temp.new_user('tw-badattr2');
  r := pg_temp.submit(u, gen_random_uuid(), pg_temp.india_payload(u) || jsonb_build_object('product',
         (pg_temp.india_payload(u) -> 'product') || jsonb_build_object('neck_type', repeat('x', 81))));
  perform pg_temp.ok('an over-long answer is refused', r like 'ERR%invalid_product%', r);
end $c$;
rollback to savepoint c;

-- 2026-12-20 (migration 20261220150000): a first product needs a name and a photo, and every unit the form offers is taken.
savepoint c;
do $c$
declare u uuid := pg_temp.new_user('tw-namephoto'); r text; row_ record; base jsonb; un text; bad text[] := '{}';
begin
  base := pg_temp.india_payload(u) -> 'product';
  r := pg_temp.submit(u, gen_random_uuid(), pg_temp.india_payload(u) || jsonb_build_object('product',
         jsonb_build_object('name', 'Only a name', 'price', null, 'unit', 'piece', 'moq', null, 'category_id', null,
                            'fabric', null, 'gsm', null, 'sizes', '[]'::jsonb, 'colour', null, 'images', base -> 'images')));
  select status::text as status, price_value, category_id, unit into row_ from public.products where vendor_id = u;
  perform pg_temp.ok('a name and a photo are enough', r = 'registered' and row_.status = 'under_review'
    and row_.price_value is null and row_.category_id is null and row_.unit = 'piece', r || ' ' || coalesce(row_to_json(row_)::text, 'no row'));
  u := pg_temp.new_user('tw-price0');
  r := pg_temp.submit(u, gen_random_uuid(), pg_temp.india_payload(u) || jsonb_build_object('product',
         (pg_temp.india_payload(u) -> 'product') || jsonb_build_object('price', 0)));
  perform pg_temp.ok('a price of 0 is refused', r like 'ERR%invalid_product%', r);
  r := pg_temp.submit(u, gen_random_uuid(), pg_temp.india_payload(u) || jsonb_build_object('product',
         (pg_temp.india_payload(u) -> 'product') || jsonb_build_object('price', '450')));
  perform pg_temp.ok('a price as text is refused', r like 'ERR%invalid_product%', r);
  r := pg_temp.submit(u, gen_random_uuid(), pg_temp.india_payload(u) || jsonb_build_object('product',
         (pg_temp.india_payload(u) -> 'product') || jsonb_build_object('unit', 'bananas')));
  perform pg_temp.ok('an unknown unit is refused', r like 'ERR%invalid_product%', r);
  -- unitOptionsFor()'s words (src/lib/uploadForm.ts), and the ones an older app sends.
  foreach un in array array['yard','meter','kg','piece','dozen','set','pair','litre','cone','roll','carton','pack',
                            'project','hour','day','month','pieces','meters','sets','pairs'] loop
    u := pg_temp.new_user('tw-u-' || un);
    r := pg_temp.submit(u, gen_random_uuid(), pg_temp.india_payload(u) || jsonb_build_object('product',
           (pg_temp.india_payload(u) -> 'product') || jsonb_build_object('unit', un)));
    if r <> 'registered' then bad := bad || (un || ': ' || r); end if;
  end loop;
  perform pg_temp.ok('every unit the form offers is accepted', cardinality(bad) = 0, array_to_string(bad, '; '));
end $c$;
rollback to savepoint c;

savepoint c;
do $c$
declare u uuid := pg_temp.new_user('tw-sync');
begin
  insert into public.vendor_profiles (id, brand_name, primary_type) values (u, 'Sync', 'retailer');
  perform pg_temp.ok('a row written with primary_type gets business_types',
    (select business_types = array['retailer'] from public.vendor_profiles where id = u));
  update public.vendor_profiles set business_types = array['freelancer', 'service_provider'] where id = u;
  perform pg_temp.ok('business_types moves primary_type and the label',
    (select primary_type = 'freelancer' and business_type = 'Freelancer, Service provider' from public.vendor_profiles where id = u));
  update public.vendor_profiles set primary_type = 'manufacturer' where id = u;
  perform pg_temp.ok('an older writer''s primary_type moves business_types',
    (select business_types = array['manufacturer'] from public.vendor_profiles where id = u));
  begin
    update public.vendor_profiles set business_types = array['astronaut'] where id = u;
    perform pg_temp.ok('an unknown type in business_types is refused', false);
  exception when check_violation then perform pg_temp.ok('an unknown type in business_types is refused', true);
  end;
exception when others then perform pg_temp.ok('business_types sync', false, sqlstate || ' ' || sqlerrm);
end $c$;
rollback to savepoint c;

savepoint c;
do $c$
begin
  perform pg_temp.ok('garments have a colour question with the palette',
    exists (select 1 from public.attribute_definitions where form = 'product' and category_id = 'apparel-home'
             and layer = 'common' and key = 'colors' and kind = 'multiselect' and cardinality(options) = 30));
  perform pg_temp.ok('bags take the palette, belts keep Cognac and gain the rest',
    (select cardinality(options) = 30 from public.attribute_definitions where form = 'product' and subcategory_id = 'bags' and key = 'colors')
    and (select options[4] = 'Cognac' and 'Teal' = any(options) from public.attribute_definitions where form = 'product' and subcategory_id = 'belts' and key = 'colors'));
end $c$;
rollback to savepoint c;

rollback;
