-- Seller registration: several business types, categories and the first product can wait, and the first product
-- keeps its category's answers (Mitra, 2026-12-09; documentation/vendor-onboarding-tweaks-plan-2026-12-09.md).
--
--  · vendor_profiles.business_types: every type the seller picked (the six known values), first = primary_type,
--    the labels joined = business_type (what the store shows). trg_vendor_profiles_business_types keeps the three in
--    step for every writer: an older tab that writes primary_type alone gets business_types = {primary_type}.
--  · submit_vendor_registration():
--      - takes `business_types` (an older app's `primary_type` alone still works);
--      - takes no business categories (up to 20, as before);
--      - no longer needs a first product or a catalogue (missing_document);
--      - a first product carries the columns the listing form writes (fit, gender, pattern, occasion, neck, sleeve,
--        collar, origin, waist sizes, lengths, location) and its other answers in `attributes`, checked by
--        public.attributes_problem('product', …) as the listing form's insert is.
--  · Colour questions: one palette of 30 colours for the multi-select colour questions (bags, caps; belts and
--    sunglasses keep their own words too), and a colour question for garments (apparel common layer).
--
-- Guarded: refuses unless submit_vendor_registration is the body live on 2026-12-09. Patches by anchored text,
-- CRLF normalised, each anchor exactly once.

do $guard$
begin
  if md5(replace(pg_get_functiondef('public.submit_vendor_registration(uuid,jsonb)'::regprocedure), E'\r', ''))
     <> '9f2f175531422c271b8504572d7968a9'
     and position('Neither a first product nor a catalogue' in pg_get_functiondef('public.submit_vendor_registration(uuid,jsonb)'::regprocedure)) = 0 then
    raise exception 'guard: submit_vendor_registration is not the 2026-12-09 body';
  end if;
end
$guard$;

-- ── Several business types ─────────────────────────────────────────────────────────────────────────────────────────
alter table public.vendor_profiles add column if not exists business_types text[] not null default '{}';
alter table public.vendor_profiles drop constraint if exists vendor_profiles_business_types_known;
alter table public.vendor_profiles add constraint vendor_profiles_business_types_known check (
  business_types <@ array['manufacturer', 'trader_wholesaler', 'retailer', 'job_worker', 'service_provider', 'freelancer']
  and cardinality(business_types) <= 6);
comment on column public.vendor_profiles.business_types is
  'Every business type the seller picked (2026-12-09); the first is primary_type, the labels joined are business_type.';
grant select (business_types) on public.vendor_profiles to anon, authenticated;

create or replace function admin.business_type_label(p_type text)
 returns text language sql immutable set search_path to '' as $$
  select case p_type
    when 'manufacturer' then 'Manufacturer' when 'trader_wholesaler' then 'Trader / Wholesaler'
    when 'retailer' then 'Retailer' when 'job_worker' then 'Job worker'
    when 'service_provider' then 'Service provider' when 'freelancer' then 'Freelancer' end
$$;

-- Definer: a browser's write to vendor_profiles runs it, and browsers can't use the admin schema.
create or replace function admin.vendor_profiles_business_types_sync()
 returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if tg_op = 'UPDATE' and new.business_types is not distinct from old.business_types
     and new.primary_type is distinct from old.primary_type then
    -- An older writer changed the one type: the list follows it.
    new.business_types := case when new.primary_type is null then '{}'::text[] else array[new.primary_type] end;
  elsif tg_op = 'INSERT' and cardinality(coalesce(new.business_types, '{}')) = 0 and new.primary_type is not null then
    new.business_types := array[new.primary_type];
  end if;
  new.business_types := coalesce(new.business_types, '{}');
  if cardinality(new.business_types) > 0 then
    new.primary_type := new.business_types[1];
    -- The backfill below keeps each seller's own words in business_type ("Garment Manufacturer").
    if coalesce(current_setting('cosora.keep_business_type', true), '') <> 'on' then
      new.business_type := (select string_agg(admin.business_type_label(t), ', ' order by o)
                              from unnest(new.business_types) with ordinality as u(t, o));
    end if;
  elsif tg_op = 'UPDATE' and old.business_types is distinct from new.business_types then
    new.primary_type := null;
  end if;
  return new;
end
$$;
drop trigger if exists trg_vendor_profiles_business_types on public.vendor_profiles;
create trigger trg_vendor_profiles_business_types
  before insert or update of business_types, primary_type on public.vendor_profiles
  for each row execute function admin.vendor_profiles_business_types_sync();

select set_config('cosora.keep_business_type', 'on', true);
update public.vendor_profiles set business_types = array[primary_type]
 where primary_type is not null and cardinality(business_types) = 0;
select set_config('cosora.keep_business_type', '', true);

-- ── submit_vendor_registration ─────────────────────────────────────────────────────────────────────────────────────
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

select pg_temp.patch_fn('public.submit_vendor_registration(uuid,jsonb)'::regprocedure,
'  v_skip      boolean;
',
'  v_skip      boolean;
  v_types     text[];
  v_attrs     jsonb;
',
'types: declare');

select pg_temp.patch_fn('public.submit_vendor_registration(uuid,jsonb)'::regprocedure,
'  v_type := p ->> ''primary_type'';
  v_type_lbl := case v_type
    when ''manufacturer'' then ''Manufacturer'' when ''trader_wholesaler'' then ''Trader / Wholesaler''
    when ''retailer'' then ''Retailer'' when ''job_worker'' then ''Job worker''
    when ''service_provider'' then ''Service provider'' when ''freelancer'' then ''Freelancer'' end;
  if v_type_lbl is null then
    perform admin.reg_fail(''invalid_primary_type'');
  end if;',
'  -- Several types (2026-12-09): business_types in the order picked, the first is primary_type. An older app sends
  -- primary_type alone.
  if jsonb_typeof(p -> ''business_types'') = ''array'' then
    select coalesce(array_agg(t order by o), ''{}'') into v_types
      from (select t, min(o) as o from jsonb_array_elements_text(p -> ''business_types'') with ordinality as x(t, o)
             group by t) s;
  else
    v_types := array_remove(array[p ->> ''primary_type''], null);
  end if;
  if cardinality(v_types) not between 1 and 6 or exists (select 1 from unnest(v_types) t where admin.business_type_label(t) is null) then
    perform admin.reg_fail(''invalid_primary_type'');
  end if;
  v_type := v_types[1];
  select string_agg(admin.business_type_label(t), '', '' order by o) into v_type_lbl
    from unnest(v_types) with ordinality as u(t, o);',
'types: checks');

select pg_temp.patch_fn('public.submit_vendor_registration(uuid,jsonb)'::regprocedure,
'  if cardinality(v_cats) not between 1 and 20 or',
'  -- Categories can be added later on Business Profile (2026-12-09): none is fine.
  if cardinality(v_cats) not between 0 and 20 or',
'categories: optional');

select pg_temp.patch_fn('public.submit_vendor_registration(uuid,jsonb)'::regprocedure,
'    if exists (select 1 from unnest(v_imgs) u where not admin.reg_public_file_ok(v_uid, ''product-images'', u)) then
      perform admin.reg_fail(''invalid_file'');
    end if;
  else',
'    if exists (select 1 from unnest(v_imgs) u where not admin.reg_public_file_ok(v_uid, ''product-images'', u)) then
      perform admin.reg_fail(''invalid_file'');
    end if;
    -- The category''s answers (2026-12-09): the listing form''s columns, and the rest in attributes, checked as the
    -- listing form''s own insert is.
    v_attrs := coalesce(v_prod -> ''attributes'', ''{}''::jsonb);
    if jsonb_typeof(v_attrs) <> ''object'' or public.attributes_problem(''product'', v_attrs) is not null
       or exists (select 1 from unnest(array[''fit_type'', ''gender'', ''neck_type'', ''sleeve_type'', ''collar_type'',
                                             ''country_of_origin'', ''location'']) k
                   where jsonb_typeof(coalesce(v_prod -> k, ''null''::jsonb)) not in (''null'', ''string'')
                      or char_length(coalesce(v_prod ->> k, '''')) > 80)
       or exists (select 1 from unnest(array[''pattern'', ''occasion'', ''waist_sizes'', ''lengths'']) k
                   where jsonb_typeof(coalesce(v_prod -> k, ''[]''::jsonb)) <> ''array''
                      or jsonb_array_length(coalesce(v_prod -> k, ''[]''::jsonb)) > 40) then
      perform admin.reg_fail(''invalid_product'');
    end if;
  else',
'product: answers');

select pg_temp.patch_fn('public.submit_vendor_registration(uuid,jsonb)'::regprocedure,
'  if v_prod is null and jsonb_array_length(v_cat) = 0 and v_pdf is null then
    perform admin.reg_fail(''missing_document'');
  end if;',
'  -- Neither a first product nor a catalogue is needed to register (2026-12-09): both can be added later.',
'product: optional');

select pg_temp.patch_fn('public.submit_vendor_registration(uuid,jsonb)'::regprocedure,
'category, primary_type, business_type, capabilities)
  values',
'category, primary_type, business_type, capabilities, business_types)
  values',
'types: insert columns');

select pg_temp.patch_fn('public.submit_vendor_registration(uuid,jsonb)'::regprocedure,
'v_cin, v_cats, v_type, v_type_lbl, v_caps)',
'v_cin, v_cats, v_type, v_type_lbl, v_caps, v_types)',
'types: insert values');

select pg_temp.patch_fn('public.submit_vendor_registration(uuid,jsonb)'::regprocedure,
'    primary_type = excluded.primary_type, business_type = excluded.business_type, capabilities = excluded.capabilities;',
'    primary_type = excluded.primary_type, business_type = excluded.business_type, capabilities = excluded.capabilities,
    business_types = excluded.business_types;',
'types: upsert');

select pg_temp.patch_fn('public.submit_vendor_registration(uuid,jsonb)'::regprocedure,
'    insert into public.products (vendor_id, name, price_value, currency, category_id, moq, unit, fabric, gsm, sizes, colour, status)',
'    insert into public.products (vendor_id, name, price_value, currency, category_id, moq, unit, fabric, gsm, sizes, colour,
                                 fit_type, gender, pattern, occasion, neck_type, sleeve_type, collar_type, country_of_origin,
                                 waist_sizes, lengths, location, attributes, status)',
'product: insert columns');

select pg_temp.patch_fn('public.submit_vendor_registration(uuid,jsonb)'::regprocedure,
'            admin.reg_text(v_prod ->> ''colour''), ''under_review'')',
'            admin.reg_text(v_prod ->> ''colour''),
            admin.reg_text(v_prod ->> ''fit_type''), admin.reg_text(v_prod ->> ''gender''),
            nullif(array(select admin.reg_text(s) from jsonb_array_elements_text(coalesce(v_prod -> ''pattern'', ''[]''::jsonb)) s
                          where admin.reg_text(s) is not null), ''{}''),
            nullif(array(select admin.reg_text(s) from jsonb_array_elements_text(coalesce(v_prod -> ''occasion'', ''[]''::jsonb)) s
                          where admin.reg_text(s) is not null), ''{}''),
            admin.reg_text(v_prod ->> ''neck_type''), admin.reg_text(v_prod ->> ''sleeve_type''),
            admin.reg_text(v_prod ->> ''collar_type''), admin.reg_text(v_prod ->> ''country_of_origin''),
            nullif(array(select admin.reg_text(s) from jsonb_array_elements_text(coalesce(v_prod -> ''waist_sizes'', ''[]''::jsonb)) s
                          where admin.reg_text(s) is not null), ''{}''),
            nullif(array(select admin.reg_text(s) from jsonb_array_elements_text(coalesce(v_prod -> ''lengths'', ''[]''::jsonb)) s
                          where admin.reg_text(s) is not null), ''{}''),
            admin.reg_text(v_prod ->> ''location''), coalesce(v_attrs, ''{}''::jsonb), ''under_review'')',
'product: insert values');

-- ── Colours ────────────────────────────────────────────────────────────────────────────────────────────────────────
-- The palette (src/data/sellerCategories.ts COLOUR_PALETTE, the same 30, in the same order).
create or replace function pg_temp.palette() returns text[] language sql immutable as $$
select array['Black', 'White', 'Off-white', 'Cream', 'Beige', 'Brown', 'Tan', 'Khaki', 'Olive', 'Green', 'Mint',
             'Teal', 'Turquoise', 'Sky blue', 'Blue', 'Navy', 'Purple', 'Lavender', 'Maroon', 'Red', 'Pink', 'Peach',
             'Coral', 'Orange', 'Mustard', 'Yellow', 'Gold', 'Silver', 'Grey', 'Multicolour']::text[]
$$;

-- Bags and caps take the palette; belts and sunglasses keep their own words first (Cognac, Burgundy; Tortoise,
-- Transparent) and gain the rest.
update public.attribute_definitions d
   set options = (select coalesce(array_agg(o order by n), '{}') from (
                    select o, min(n) as n from (
                      select o, n from unnest(d.options) with ordinality as a(o, n)
                      union all
                      select o, 100 + n from unnest(pg_temp.palette()) with ordinality as b(o, n)) u
                    group by o) s),
       full_width = true,
       updated_at = now()
 where d.form = 'product' and d.key = 'colors' and d.kind = 'multiselect' and d.active
   and d.category_id = 'fashion-accessories' and d.subcategory_id in ('bags', 'caps-hats', 'belts', 'sunglasses');
update public.attribute_definitions d
   set options = pg_temp.palette(), updated_at = now()
 where d.form = 'product' and d.key = 'colors' and d.kind = 'multiselect' and d.active
   and d.category_id = 'fashion-accessories' and d.subcategory_id in ('bags', 'caps-hats');

-- Garments: a colour question on the apparel common layer. A sub-category that asks its own (footwear, the T-shirts,
-- other ready-made garments) keeps its own: the listing form shows the sub-category's question first.
insert into public.attribute_definitions (form, category_id, subcategory_id, layer, key, label, kind, options, required,
                                         full_width, position, active)
select 'product', 'apparel-home', null, 'common', 'colors', 'Colours', 'multiselect', pg_temp.palette(), false,
       true, coalesce((select max(position) + 1 from public.attribute_definitions
                        where form = 'product' and category_id = 'apparel-home' and layer = 'common'), 100), true
 where not exists (select 1 from public.attribute_definitions
                    where form = 'product' and category_id = 'apparel-home' and layer = 'common' and key = 'colors');

-- ── Self-check ─────────────────────────────────────────────────────────────────────────────────────────────────────
do $check$
declare d text := pg_get_functiondef('public.submit_vendor_registration(uuid,jsonb)'::regprocedure);
begin
  if position('business_types' in d) = 0 or position('attributes_problem' in d) = 0
     or position('Neither a first product nor a catalogue' in d) = 0 then
    raise exception 'self-check: submit_vendor_registration was not patched';
  end if;
  if not has_column_privilege('anon', 'public.vendor_profiles', 'business_types', 'select') then
    raise exception 'self-check: business_types is not readable';
  end if;
  if exists (select 1 from public.vendor_profiles where primary_type is not null and business_types[1] is distinct from primary_type) then
    raise exception 'self-check: business_types and primary_type disagree';
  end if;
end
$check$;
