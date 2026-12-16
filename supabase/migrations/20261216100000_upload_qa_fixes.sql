-- Upload QA fixes, High and Medium (2026-12-16; documentation/upload-route-qa-2026-12-16.md and
-- documentation/upload-qa-fixes-plan-2026-12-16.md). Mitra: "fix all the high and medium ones".
--
--  1. products.parent_category_name, kept by the category triggers like category_name (the top-level category).
--  2. search_text and fts become labelled text with every answer a buyer searches by (M11); every listing is queued
--     for a new embedding at the end.
--  3. The listing form's questions (attribute_definitions) follow src/data/sellerCategories.ts: paper GSM and colour
--     stations get their own keys (M1, M2), certifications per category (M4), 28 countries of origin (M5), gender asked
--     on Activewear / Winter Wear / Nightwear and Mannequins in the filter's words (M7), one home per sub-category (M12).
--  4. Existing listings move with them (keys, gender, categories).
--  5. Fit reads fit_type, the colour column and fibres (M10); requirements' certifications point at the listing key.
--  6. moq_text() knows litre, cone, carton and pack (M6), as src/lib/moq.ts does.
--
-- Plain updates as postgres: the browser guards (attributes, moderation, re-review, plan limit) act only for
-- `authenticated`, so moving a listing's answers doesn't send it back to review.

begin;

-- ── 1. The top-level category on the listing ────────────────────────────────────────────────────────────────────────
alter table public.products add column if not exists parent_category_name text;
comment on column public.products.parent_category_name is
  'The top-level category''s name, kept by sync_product_category_name() and products_server_columns_guard() (2026-12-16).';

create or replace function public.sync_product_category_name()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
begin
  if new.category_id is null then
    new.category_name := null;
    new.parent_category_name := null;
  else
    select c.name, p.name into new.category_name, new.parent_category_name
      from public.categories c left join public.categories p on p.id = c.parent_id
     where c.id = new.category_id;
  end if;
  return new;
end $function$;

create or replace function public.products_server_columns_guard()
 returns trigger
 language plpgsql
 set search_path to ''
as $function$
begin
  if current_user <> 'authenticated' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.views_count     := 0;
    new.enquiries_count := 0;
    new.sold_count      := 0;
    new.rating_avg      := 0;
    new.reviews_count   := 0;
    new.created_at      := now();
    new.embedding       := null;
  else
    new.views_count     := old.views_count;
    new.enquiries_count := old.enquiries_count;
    new.sold_count      := old.sold_count;
    new.rating_avg      := old.rating_avg;
    new.reviews_count   := old.reviews_count;
    new.created_at      := old.created_at;
    new.embedding       := old.embedding;
  end if;
  -- The category's names, never ones of the seller's choosing (trg_products_sync_category_name only runs when
  -- category_id is written).
  new.category_name := (select c.name from public.categories c where c.id = new.category_id);
  new.parent_category_name := (select p.name from public.categories c join public.categories p on p.id = c.parent_id
                                where c.id = new.category_id);
  return new;
end
$function$;

create or replace trigger trg_products_server_columns
  before insert or update of views_count, enquiries_count, sold_count, rating_avg, reviews_count, created_at, embedding,
    category_name, parent_category_name
  on public.products for each row execute function public.products_server_columns_guard();

-- ── 2. Labelled search text (the embedding's input) ────────────────────────────────────────────────────────────────
-- "bagType" -> "Bag type: Tote"; lists joined with ", "; a ticked box reads "yes". The seller's SKU is left out.
create or replace function public.attributes_labelled_text(p jsonb)
 returns text
 language sql
 immutable parallel safe
 set search_path to ''
as $function$
  select string_agg(
           upper(left(h.label, 1)) || lower(substr(h.label, 2)) || ': ' || h.val, '. ' order by h.key)
    from (
      select e.key,
             regexp_replace(regexp_replace(e.key, '([a-z0-9])([A-Z])', '\1 \2', 'g'), '[_-]+', ' ', 'g') as label,
             case jsonb_typeof(e.value)
               when 'array' then (select string_agg(btrim(x #>> '{}'), ', ' order by o)
                                    from jsonb_array_elements(e.value) with ordinality as a(x, o)
                                   where jsonb_typeof(x) in ('string', 'number') and btrim(x #>> '{}') <> '')
               when 'boolean' then case when e.value = 'true'::jsonb then 'yes' end
               else nullif(btrim(e.value #>> '{}'), '')
             end as val
        from jsonb_each(case when jsonb_typeof(p) = 'object' then p else '{}'::jsonb end) e
       where e.key not in ('sku')
    ) h
   where h.val is not null;
$function$;

create or replace function public.product_search_text(
  p_name text, p_description text, p_parent text, p_category text, p_fabric text, p_gsm text, p_fit text,
  p_colour text, p_pattern text[], p_occasion text[], p_neck text, p_sleeve text, p_collar text, p_sizes text[],
  p_waist text[], p_lengths text[], p_gender text, p_origin text, p_location text, p_moq text, p_unit text,
  p_custom boolean, p_attributes jsonb)
 returns text
 language sql
 immutable parallel safe
 set search_path to ''
as $function$
  -- A name or description's own closing full stop is dropped, so the join doesn't write "..".
  select concat_ws('. ',
    nullif(rtrim(btrim(p_name), '.'), ''),
    nullif(rtrim(btrim(p_description), '.'), ''),
    'Category: ' || nullif(concat_ws(' › ', nullif(p_parent, ''), nullif(p_category, '')), ''),
    'Fabric: ' || nullif(btrim(p_fabric), ''),
    'GSM: ' || nullif(btrim(p_gsm), ''),
    'Fit: ' || nullif(btrim(p_fit), ''),
    'Colour: ' || nullif(btrim(p_colour), ''),
    'Pattern: ' || nullif(public.immutable_array_to_string(p_pattern, ', '), ''),
    'Occasion: ' || nullif(public.immutable_array_to_string(p_occasion, ', '), ''),
    'Neck: ' || nullif(btrim(p_neck), ''),
    'Sleeve: ' || nullif(btrim(p_sleeve), ''),
    'Collar: ' || nullif(btrim(p_collar), ''),
    'Sizes: ' || nullif(public.immutable_array_to_string(p_sizes, ', '), ''),
    'Waist sizes: ' || nullif(public.immutable_array_to_string(p_waist, ', '), ''),
    'Lengths: ' || nullif(public.immutable_array_to_string(p_lengths, ', '), ''),
    'Gender: ' || nullif(btrim(p_gender), ''),
    'Made in: ' || nullif(btrim(p_origin), ''),
    'Location: ' || nullif(btrim(p_location), ''),
    -- Written here, not through moq_text(): the column is computed with the writer's rights, and sellers can't run it.
    'MOQ: ' || nullif(btrim(p_moq), '') || coalesce(' ' || nullif(btrim(p_unit), ''), ''),
    case when p_custom then 'Customisation available' end,
    public.attributes_labelled_text(p_attributes));
$function$;

-- The column is computed with the writer's rights: anyone who writes a listing runs these two (pure text, no reads).
grant execute on function public.attributes_labelled_text(jsonb) to anon, authenticated, service_role;
grant execute on function public.product_search_text(text, text, text, text, text, text, text, text, text[], text[], text,
  text, text, text[], text[], text[], text, text, text, text, text, boolean, jsonb) to anon, authenticated, service_role;

-- moq_text() gains the new units (src/lib/moq.ts has the same list).
create or replace function public.moq_text(p_moq text, p_unit text)
 returns text
 language sql
 immutable
 set search_path to ''
as $function$
  select case
    when btrim(coalesce(p_moq, '')) !~ '^[0-9]+$' or btrim(coalesce(p_unit, '')) = '' then p_moq
    else btrim(p_moq) || ' ' || u.unit
      || case when btrim(p_moq) <> '1' and u.unit in
                ('piece', 'set', 'metre', 'dozen', 'yard', 'roll', 'pair', 'project', 'hour', 'day', 'month',
                 'litre', 'cone', 'carton', 'pack')
              then 's' else '' end
  end
  from (select case lower(btrim(coalesce(p_unit, '')))
                 when 'pieces' then 'piece' when 'pcs' then 'piece' when 'pc' then 'piece'
                 when 'sets' then 'set' when 'metres' then 'metre' when 'meters' then 'metre' when 'meter' then 'metre'
                 when 'kgs' then 'kg' when 'dozens' then 'dozen' when 'yards' then 'yard' when 'rolls' then 'roll'
                 when 'pairs' then 'pair' when 'projects' then 'project' when 'hours' then 'hour' when 'days' then 'day'
                 when 'months' then 'month'
                 when 'litres' then 'litre' when 'liters' then 'litre' when 'liter' then 'litre'
                 when 'cones' then 'cone' when 'cartons' then 'carton' when 'packs' then 'pack'
                 else lower(btrim(coalesce(p_unit, ''))) end as unit) u
$function$;

alter table public.products alter column search_text set expression as (
  public.product_search_text(name, description, parent_category_name, category_name, fabric, gsm, fit_type, colour,
    pattern, occasion, neck_type, sleeve_type, collar_type, sizes, waist_sizes, lengths, gender, country_of_origin,
    location, moq, unit, customization_available, attributes));
alter table public.products alter column fts set expression as (
  to_tsvector('english'::regconfig, public.product_search_text(name, description, parent_category_name, category_name,
    fabric, gsm, fit_type, colour, pattern, occasion, neck_type, sleeve_type, collar_type, sizes, waist_sizes, lengths,
    gender, country_of_origin, location, moq, unit, customization_available, attributes)));

-- A change to any input of the text queues the listing for a new embedding.
create or replace trigger trg_products_enqueue_embedding
  after insert or update of name, description, fabric, gsm, fit_type, colour, pattern, occasion, neck_type, sleeve_type,
    collar_type, category_id, attributes, sizes, waist_sizes, lengths, gender, country_of_origin, location, moq, unit,
    customization_available, parent_category_name
  on public.products for each row execute function public.enqueue_product_embedding();

-- ── 3. The listing form's questions ────────────────────────────────────────────────────────────────────────────────
-- M5 Country of Origin.
update public.attribute_definitions
   set options = array['India', 'Bangladesh', 'China', 'Vietnam', 'Turkey', 'Pakistan', 'Indonesia', 'Sri Lanka',
                       'Cambodia', 'Nepal', 'Thailand', 'Malaysia', 'Taiwan', 'Hong Kong', 'South Korea', 'Japan',
                       'Germany', 'Italy', 'France', 'Switzerland', 'Spain', 'Portugal', 'United Kingdom',
                       'Netherlands', 'Belgium', 'United States', 'Egypt', 'Other'],
       updated_at = now()
 where form = 'product' and layer = 'base' and seller_type = 'product' and key = 'originCountry';

-- M2 Fabric weight is always gsm; paper weight is paperGsm.
update public.attribute_definitions set key = 'gsm', updated_at = now()
 where form = 'product' and layer = 'sub' and category_id = 'raw-materials'
   and subcategory_id in ('woven-fabrics', 'linings-interlinings') and key = 'weight';
update public.attribute_definitions set key = 'paperGsm', label = 'Paper GSM', updated_at = now()
 where form = 'product' and layer = 'sub' and key = 'gsm'
   and ((category_id = 'labels-tags' and subcategory_id = 'hang-tags')
     or (category_id = 'packaging' and subcategory_id in ('paper-bags', 'tissue-paper')));

-- M1 Printing Machines' colour stations.
update public.attribute_definitions set key = 'colorStations', updated_at = now()
 where form = 'product' and layer = 'sub' and category_id = 'machinery-equipment' and subcategory_id = 'printing-machines'
   and key = 'colors';

-- M7 Gender: asked on three more apparel types; Mannequins in the filter's words.
update public.attribute_definitions
   set applies_to_subcategories = array['mens-tshirts', 'mens-shirts', 'mens-pants', 'mens-jeans', 'womens-tops',
                                        'womens-dresses', 'womens-ethnic', 'activewear', 'winter-wear', 'nightwear-loungewear'],
       updated_at = now()
 where form = 'product' and layer = 'common' and category_id = 'apparel-home' and key = 'apparelGender';
update public.attribute_definitions set options = array['Men', 'Women', 'Kids', 'Unisex'], updated_at = now()
 where form = 'product' and layer = 'sub' and category_id = 'machinery-equipment' and subcategory_id = 'mannequins'
   and key = 'gender';

-- M4 Certifications per category: a category-level question with the base key replaces the base question.
update public.attribute_definitions set key = 'productCertifications', updated_at = now()
 where form = 'product' and layer = 'common' and category_id = 'cosmetics-beauty' and key = 'certification';
update public.attribute_definitions set key = 'productCertifications', updated_at = now()
 where form = 'product' and layer = 'sub' and category_id = 'raw-materials' and subcategory_id = 'sustainable-fabrics'
   and key = 'certification';
insert into public.attribute_definitions (form, category_id, layer, key, label, kind, options, full_width, position)
select 'product', v.cat, 'common', 'productCertifications', 'Certifications', 'multiselect', v.opts, true,
       coalesce((select max(d.position) + 1 from public.attribute_definitions d
                  where d.form = 'product' and d.layer = 'common' and d.category_id = v.cat), 0)
  from (values
    ('machinery-equipment', array['CE', 'BIS', 'ISO 9001', 'ISO 14001', 'UL', 'RoHS', 'None']),
    ('chemicals-dyes', array['ZDHC MRSL', 'REACH', 'bluesign', 'GOTS Approved Input', 'OEKO-TEX ECO PASSPORT', 'ISO 9001', 'ISO 14001', 'None']),
    ('packaging', array['FSC', 'Recyclable', 'Compostable', 'Biodegradable', 'GRS (Recycled)', 'ISO 9001', 'None'])
  ) as v(cat, opts)
 where not exists (select 1 from public.attribute_definitions d
                    where d.form = 'product' and d.layer = 'common' and d.category_id = v.cat and d.key = 'productCertifications');

-- M12 One home per sub-category: the duplicates are no longer offered.
update public.attribute_definitions set active = false, updated_at = now()
 where form = 'product' and layer = 'sub'
   and ((category_id = 'raw-materials' and subcategory_id in ('dyes', 'chemicals', 'finishes', 'elastics', 'tapes-cords'))
     or (category_id = 'trims-accessories' and subcategory_id in ('interlining', 'labels')));

-- M10 A requirement's certifications are compared with the listing's.
update public.attribute_definitions set match_key = 'productCertifications', updated_at = now()
 where form = 'requirement' and match_key = 'certifications';

-- ── 4. Existing listings follow ────────────────────────────────────────────────────────────────────────────────────
create temp table qa_cat on commit drop as
select c.id, c.name, p.name as parent
  from public.categories c join public.categories p on p.id = c.parent_id;

-- M12 moves, with the answers renamed to the new home's questions.
update public.products pr set category_id = (select id from qa_cat where parent = 'Chemicals & Dyes' and name = 'Dyes'),
       attributes = case when pr.attributes ? 'shade'
                         then (pr.attributes - 'shade') || jsonb_build_object('shadeRange', pr.attributes -> 'shade')
                         else pr.attributes end
 where pr.category_id = (select id from qa_cat where parent = 'Raw Materials – Fabrics & Inputs' and name = 'Dyes');
update public.products set category_id = (select id from qa_cat where parent = 'Chemicals & Dyes' and name = 'Textile Chemicals')
 where category_id = (select id from qa_cat where parent = 'Raw Materials – Fabrics & Inputs' and name = 'Chemicals');
update public.products pr set category_id = (select id from qa_cat where parent = 'Chemicals & Dyes' and name = 'Washing & Finishing Chemicals'),
       attributes = case when pr.attributes ? 'finishType'
                         then (pr.attributes - 'finishType') || jsonb_build_object('finish', pr.attributes -> 'finishType')
                         else pr.attributes end
 where pr.category_id = (select id from qa_cat where parent = 'Raw Materials – Fabrics & Inputs' and name = 'Finishes');
update public.products pr set category_id = (select id from qa_cat where parent = 'Trims & Accessories' and name = 'Elastic'),
       attributes = case when pr.attributes ? 'elasticType'
                         then (pr.attributes - 'elasticType') || jsonb_build_object('type', pr.attributes -> 'elasticType')
                         else pr.attributes end
 where pr.category_id = (select id from qa_cat where parent = 'Raw Materials – Fabrics & Inputs' and name = 'Elastics');
update public.products set category_id = (select id from qa_cat where parent = 'Trims & Accessories' and name = 'Lace & Tapes')
 where category_id = (select id from qa_cat where parent = 'Raw Materials – Fabrics & Inputs' and name = 'Tapes & Cords');
update public.products set category_id = (select id from qa_cat where parent = 'Raw Materials – Fabrics & Inputs' and name = 'Linings & Interlinings')
 where category_id = (select id from qa_cat where parent = 'Trims & Accessories' and name = 'Interlining');
update public.products pr
   set category_id = (select id from qa_cat where parent = 'Labels & Tags'
                         and name = case when coalesce(pr.attributes ->> 'labelType', 'Woven') = 'Woven' then 'Woven Labels' else 'Printed Labels' end)
 where pr.category_id = (select id from qa_cat where parent = 'Trims & Accessories' and name = 'Labels');

-- M1 colour stations out of the colour column.
update public.products pr
   set attributes = pr.attributes || jsonb_build_object('colorStations', pr.colour), colour = null
 where pr.category_id = (select id from qa_cat where parent = 'Machinery & Equipment' and name = 'Printing Machines')
   and pr.colour ~ '^\s*[0-9]+\s*$';

-- M2 paper weight out of gsm; woven / lining weight into gsm.
update public.products pr
   set attributes = pr.attributes || jsonb_build_object('paperGsm', pr.gsm), gsm = null
 where pr.gsm is not null
   and pr.category_id in (select id from qa_cat where (parent, name) in
         (('Labels & Tags', 'Hang Tags'), ('Packaging', 'Paper Bags'), ('Packaging', 'Tissue Paper')));
update public.products pr
   set gsm = coalesce(nullif(btrim(pr.gsm), ''), pr.attributes ->> 'weight'), attributes = pr.attributes - 'weight'
 where pr.attributes ? 'weight'
   and pr.category_id in (select id from qa_cat where (parent, name) in
         (('Raw Materials – Fabrics & Inputs', 'Woven Fabrics'), ('Raw Materials – Fabrics & Inputs', 'Linings & Interlinings')));

-- M4 the old certification answers under the one key.
update public.products pr
   set attributes = (pr.attributes - 'certification')
       || jsonb_build_object('productCertifications', pr.attributes -> 'certification')
 where pr.attributes ? 'certification'
   and pr.category_id in (select id from qa_cat where parent = 'Cosmetics & Beauty'
                           or (parent, name) = ('Raw Materials – Fabrics & Inputs', 'Sustainable Fabrics'));

-- M7 gender in the filter's words (src/lib/apparelGender.ts: genderFromApparel and impliedGender, the same lists).
update public.products
   set attributes = attributes || jsonb_build_object('gender', gender),
       gender = case gender when 'Male' then 'Men' when 'Female' then 'Women' when 'Abstract' then 'Unisex' else 'Kids' end
 where gender in ('Male', 'Female', 'Abstract', 'Child', 'Boys', 'Girls', 'Baby');
-- The seller's own words are kept only where they say more than the filter's (Boys / Girls / Baby).
update public.products set attributes = attributes - 'gender'
 where attributes ->> 'gender' in ('Male', 'Female', 'Abstract', 'Child');
update public.products pr
   set attributes = case when pr.gender is not null and pr.gender <> 'Kids' and not pr.attributes ? 'gender'
                         then pr.attributes || jsonb_build_object('gender', pr.gender) else pr.attributes end,
       gender = 'Kids'
 where pr.gender is distinct from 'Kids'
   and pr.category_id in (select id from qa_cat where parent = 'Apparel & Home Categories' and name in ('Kids Wear', 'Kids'' Footwear'));
update public.products pr
   set gender = v.g
  from (values
    ('Men''s T-Shirts', 'Men'), ('Men''s Shirts', 'Men'), ('Men''s Pants/Trousers', 'Men'), ('Men''s Jeans', 'Men'),
    ('Men''s Innerwear', 'Men'), ('Men''s Ethnic Wear', 'Men'), ('Men''s Footwear', 'Men'),
    ('Women''s Tops', 'Women'), ('Women''s Pants/Trousers', 'Women'), ('Women''s Dresses', 'Women'),
    ('Women''s Ethnic Wear', 'Women'), ('Women''s Footwear', 'Women'), ('Bras', 'Women'), ('Briefs & Panties', 'Women'),
    ('Lingerie Sets', 'Women'), ('Shapewear', 'Women'), ('Sarees', 'Women'), ('Lehengas', 'Women'), ('Petticoats', 'Women'),
    ('Unisex T-Shirts', 'Unisex')
  ) as v(sub, g)
 where pr.gender is null
   and pr.category_id = (select id from qa_cat where parent = 'Apparel & Home Categories' and name = v.sub);

-- Every listing's top-level category.
update public.products pr set parent_category_name = c.parent
  from qa_cat c where c.id = pr.category_id and pr.parent_category_name is distinct from c.parent;

-- ── 5. Fit reads what listings store ───────────────────────────────────────────────────────────────────────────────
create or replace function admin.rfq_fit(p_vendor uuid, p_rfq uuid)
 returns table(attr_part double precision, loc_part double precision, scale_part double precision)
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare
  r          record;
  a          record;
  v_state    text;
  v_served   text[];
  v_caps     text[];
  v_buyer    text;
  v_root     text;
  v_unit     text;
  v_cap      numeric;
  v_cap_unit text;
  v_mine     text[];
  v_theirs   text[];
  v_num      double precision := 0;
  v_den      double precision := 0;
begin
  select rq.attributes, rq.overseas, rq.buyer_id, rq.category_id, rq.quantity, rq.created_at into r
    from public.rfqs rq where rq.id = p_rfq;
  if not found then
    return;
  end if;
  select vp.capabilities into v_caps from public.vendor_profiles vp where vp.id = p_vendor;
  -- Where the vendor was when the lead was posted (see admin.vendor_location_history).
  select h.state_code, h.served_states into v_state, v_served
    from admin.vendor_location_history h
   where h.vendor_id = p_vendor and h.valid_from <= r.created_at
   order by h.valid_from desc, h.id desc
   limit 1;
  v_served := coalesce(v_served, '{}');
  v_caps := coalesce(v_caps, '{}');

  -- Category answers: the buyer's answers to questions that mean a listing question, against that question's
  -- answers on the vendor's live listings. A question the vendor's listings don't answer is skipped.
  -- Columns count under their question (2026-12-16, upload QA M10): fit_type for fit, the colour column for colours,
  -- and a fabric's fibres for fabric.
  for a in
    select j.value, d.match_key, d.w
      from jsonb_each(coalesce(r.attributes, '{}'::jsonb)) j
      cross join lateral (select max(ad.match_key) as match_key, max(ad.match_weight)::double precision as w
                            from public.attribute_definitions ad
                           where ad.form = 'requirement' and ad.key = j.key
                             and ad.match_weight > 0 and ad.match_key is not null) d
     where d.w is not null
  loop
    v_theirs := admin.fit_values(a.value);
    continue when cardinality(v_theirs) = 0;
    select coalesce(array_agg(distinct s.x), '{}') into v_mine
      from public.products p
      cross join lateral (
        select unnest(admin.fit_values(p.attributes -> a.match_key)) as x
        union all select unnest(admin.fit_values(p.attributes -> 'colours')) where a.match_key = 'colors'
        union all select lower(btrim(p.colour)) where a.match_key = 'colors'
        union all select lower(btrim(p.fabric)) where a.match_key = 'fabric'
        union all select unnest(admin.fit_values(p.attributes -> 'fibres')) where a.match_key = 'fabric'
        union all select lower(btrim(p.gsm)) where a.match_key = 'gsm'
        union all select lower(btrim(p.fit_type)) where a.match_key = 'fit'
        union all select lower(btrim(unnest(p.pattern))) where a.match_key = 'pattern'
        union all select lower(btrim(unnest(p.sizes))) where a.match_key = 'sizes'
      ) s
     where p.vendor_id = p_vendor and p.status = 'live' and coalesce(s.x, '') <> '';
    continue when cardinality(v_mine) = 0;
    v_den := v_den + a.w;
    if v_mine && v_theirs then
      v_num := v_num + a.w;
    end if;
  end loop;
  attr_part := case when v_den > 0 then v_num / v_den else 0.5 end;

  -- Location: the buyer's profile state against the vendor's base state and the states it serves.
  if r.overseas then
    loc_part := case when 'export_ready' = any(v_caps) then 1 else 0.5 end;
  else
    select bp.state_code into v_buyer from public.buyer_profiles bp where bp.id = r.buyer_id;
    loc_part := case
      when v_buyer is null or (v_state is null and cardinality(v_served) = 0) then 0.5
      when v_buyer = v_state then 1
      when v_buyer = any(v_served) then 0.8
      when cardinality(v_served) > 0 then 0
      else 0.25
    end;
  end if;

  -- Scale: monthly capacity for the requirement's family against the quantity, in the family's usual unit.
  v_root := public.category_root_of(r.category_id);
  v_unit := admin.category_root_unit(v_root);
  select vc.monthly_capacity, vc.unit into v_cap, v_cap_unit
    from public.vendor_capacity vc where vc.vendor_id = p_vendor and vc.category_root = v_root;
  scale_part := case
    when v_unit is not null and v_cap is not null and v_cap_unit = v_unit and coalesce(r.quantity, 0) > 0
      then least(1, v_cap / r.quantity)::double precision
    else 0.5
  end;
  return next;
end
$function$;

create or replace function admin.rfq_fit_set(p_vendor uuid, p_rfqs uuid[])
 returns table(rfq_id uuid, attr_part double precision, loc_part double precision, scale_part double precision)
 language sql
 stable security definer
 set search_path to ''
as $function$
  with r as materialized (
    select rq.id, rq.attributes, rq.overseas, rq.buyer_id, rq.category_id, rq.quantity, rq.created_at
      from public.rfqs rq
     where rq.id = any (p_rfqs)
  ),
  caps as materialized (
    select coalesce((select vp.capabilities from public.vendor_profiles vp where vp.id = p_vendor), '{}'::text[]) as caps
  ),
  hist as materialized (
    select h.id, h.state_code, h.served_states, h.valid_from
      from admin.vendor_location_history h
     where h.vendor_id = p_vendor
  ),
  -- A requirement question that means a listing question, and what it weighs.
  defs as materialized (
    select ad.key, max(ad.match_key) as match_key, max(ad.match_weight)::double precision as w
      from public.attribute_definitions ad
     where ad.form = 'requirement' and ad.match_weight > 0 and ad.match_key is not null
     group by ad.key
  ),
  -- What the seller's live listings say under each of those listing questions: every listing read once, its answers
  -- spread out by question (a listing's "colours" also counts under "colors", its "fibres" under "fabric"), plus the
  -- listing's own columns (fit_type and colour too since 2026-12-16, upload QA M10).
  -- admin.fit_values()'s rule is written inline here and below (text and numbers, trimmed, lower case, blanks
  -- dropped): as a function it can't be inlined, and one call per answer was most of this function's time.
  mine as materialized (
    select s.match_key, array_agg(distinct s.x) as vals
      from public.products p
      cross join lateral (
        select mk.match_key, lower(btrim(e.x)) as x
          from jsonb_each(case when jsonb_typeof(p.attributes) = 'object' then p.attributes else '{}'::jsonb end) at
          cross join lateral (values (at.key), (case at.key when 'colours' then 'colors' when 'fibres' then 'fabric' end)) mk(match_key)
          cross join lateral (
            select at.value #>> '{}' as x where jsonb_typeof(at.value) in ('string', 'number')
            union all
            select el #>> '{}'
              from jsonb_array_elements(case when jsonb_typeof(at.value) = 'array' then at.value else '[]'::jsonb end) el
             where jsonb_typeof(el) in ('string', 'number')
          ) e
         where mk.match_key is not null
        union all select 'fabric', lower(btrim(p.fabric))
        union all select 'gsm', lower(btrim(p.gsm))
        union all select 'fit', lower(btrim(p.fit_type))
        union all select 'colors', lower(btrim(p.colour))
        union all select 'pattern', lower(btrim(u)) from unnest(p.pattern) u
        union all select 'sizes', lower(btrim(u)) from unnest(p.sizes) u
      ) s
     where p.vendor_id = p_vendor and p.status = 'live'
       and coalesce(s.x, '') <> ''
       and s.match_key in (select d.match_key from defs d)
     group by s.match_key
  ),
  -- A buyer's answer counts when it holds a value and the seller's listings answer that question at all; it is a hit
  -- when they share a value.
  ans as (
    select r.id, j.ord, d.w, t.hit
      from r
      cross join lateral jsonb_each(coalesce(r.attributes, '{}'::jsonb)) with ordinality as j(key, value, ord)
      join defs d on d.key = j.key
      join mine m on m.match_key = d.match_key
      cross join lateral (
        select count(*) > 0 as has, coalesce(bool_or(lower(btrim(e.x)) = any (m.vals)), false) as hit
          from (select j.value #>> '{}' as x where jsonb_typeof(j.value) in ('string', 'number')
                union all
                select el #>> '{}'
                  from jsonb_array_elements(case when jsonb_typeof(j.value) = 'array' then j.value else '[]'::jsonb end) el
                 where jsonb_typeof(el) in ('string', 'number')) e
         where btrim(e.x) <> ''
      ) t
     where t.has
  ),
  attr as (
    select a.id,
           sum(a.w order by a.ord) as den,
           coalesce(sum(a.w order by a.ord) filter (where a.hit), 0) as num
      from ans a
     group by a.id
  ),
  -- A category's family and its unit: once per category, not once per requirement.
  roots as materialized (
    select c.category_id, c.root, admin.category_root_unit(c.root) as unit
      from (select d.category_id, public.category_root_of(d.category_id) as root
              from (select distinct r.category_id from r where r.category_id is not null) d) c
  )
  select
    r.id,
    (case when a.den > 0 then a.num / a.den else 0.5 end)::double precision,
    (case
       when r.overseas then case when 'export_ready' = any (c.caps) then 1 else 0.5 end
       else case
         when bp.state_code is null
              or (h.state_code is null and cardinality(coalesce(h.served_states, '{}'::text[])) = 0) then 0.5
         when bp.state_code = h.state_code then 1
         when bp.state_code = any (coalesce(h.served_states, '{}'::text[])) then 0.8
         when cardinality(coalesce(h.served_states, '{}'::text[])) > 0 then 0
         else 0.25
       end
     end)::double precision,
    (case
       when ro.unit is not null and vc.monthly_capacity is not null and vc.unit = ro.unit and coalesce(r.quantity, 0) > 0
         then least(1, vc.monthly_capacity / r.quantity)::double precision
       else 0.5
     end)::double precision
  from r
  cross join caps c
  left join attr a on a.id = r.id
  left join public.buyer_profiles bp on bp.id = r.buyer_id
  -- Where the seller was when the requirement was posted.
  left join lateral (
    select hh.state_code, hh.served_states
      from hist hh
     where hh.valid_from <= r.created_at
     order by hh.valid_from desc, hh.id desc
     limit 1
  ) h on true
  left join roots ro on ro.category_id = r.category_id
  left join public.vendor_capacity vc on vc.vendor_id = p_vendor and vc.category_root = ro.root
$function$;

-- ── 6. Every listing gets a new embedding from the labelled text ───────────────────────────────────────────────────
do $$
begin
  perform pgmq.send('embedding_jobs', jsonb_build_object('table', 'products', 'id', p.id, 'text', p.search_text))
     from public.products p
    where p.search_text is not null and length(btrim(p.search_text)) > 0;
end $$;

-- ── Self-checks ─────────────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare
  n int;
  t text;
begin
  -- The labelled text names its questions and leaves out the SKU.
  t := public.product_search_text('Tote', null, 'Fashion Accessories (Unisex)', 'Bags', null, null, null, 'Black',
         null, null, null, null, null, array['S', 'M'], null, null, 'Women', 'India', 'Surat', '500', 'piece', true,
         '{"bagType": "Tote", "sku": "X-1", "colours": ["Black", "White"], "compartments": "3"}'::jsonb);
  if t is distinct from 'Tote. Category: Fashion Accessories (Unisex) › Bags. Colour: Black. Sizes: S, M. Gender: Women. '
       || 'Made in: India. Location: Surat. MOQ: 500 piece. Customisation available. Bag type: Tote. Colours: Black, White. '
       || 'Compartments: 3' then
    raise exception 'product_search_text: unexpected text %', t;
  end if;
  if public.moq_text('20', 'litres') <> '20 litres' or public.moq_text('1', 'cone') <> '1 cone' then
    raise exception 'moq_text: new units';
  end if;
  select count(*) into n from public.products where parent_category_name is null and category_id is not null
     and exists (select 1 from public.categories c where c.id = category_id and c.parent_id is not null);
  if n > 0 then raise exception 'parent_category_name missing on % listings', n; end if;
  select count(*) into n from public.products p
   where p.category_id in (select c.id from public.categories c join public.categories pa on pa.id = c.parent_id
                            where (pa.name = 'Raw Materials – Fabrics & Inputs' and c.name in ('Dyes', 'Chemicals', 'Finishes', 'Elastics', 'Tapes & Cords'))
                               or (pa.name = 'Trims & Accessories' and c.name in ('Interlining', 'Labels')));
  if n > 0 then raise exception '% listings left in a retired sub-category', n; end if;
  select count(*) into n from public.products where gender in ('Male', 'Female', 'Abstract', 'Child', 'Boys', 'Girls', 'Baby');
  if n > 0 then raise exception '% listings with a gender the filters don''t use', n; end if;
  select count(*) into n from public.attribute_definitions where form = 'requirement' and match_key = 'certifications';
  if n > 0 then raise exception 'requirement certifications still point at a key no listing has'; end if;
  select count(*) into n from public.attribute_definitions
   where form = 'product' and active and key in ('weight', 'certification');
  if n > 0 then raise exception 'old question keys still asked: %', n; end if;
end $$;

commit;
