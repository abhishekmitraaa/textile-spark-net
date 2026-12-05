-- Search filters: choices for the questions buyers filter on (2026-12-05; Mitra: "go ahead and fix the 2nd and the 3rd").
-- documentation/search-filters-analysis-2026-12-05.md, F3.
--
-- A typed answer can't be a filter option. Composition, label and bag sizes, tape widths, yarn count, chemical pack
-- sizes, cosmetic volumes and the like were typed. The listing form's rule (20261031100000) is that a question's key and
-- kind never change, so stored answers keep their meaning: each keeps its text question as the detail, and gets a new
-- choice question beside it (37 rows in 31 sub-categories, the same list as src/data/sellerCategories.ts):
--   fibres (Fibres), labelSize, tagSize, bagSize, sheetSize, sizeClass, sizeSystem, readDistance, tapeWidth,
--   yarnCount, packRange, volumeRange, insertMaterial.
-- Each is placed right after the text question it goes with. Listings that already answered the text question get the
-- choice it means when the text says it clearly ("50 × 90 mm" → "70–100 mm"; "Linen cotton" → Linen, Cotton); nothing
-- is guessed where it doesn't (a "Custom sizes on request" label gets no size, a bag "Made to order").

do $pin$
begin
  if to_regclass('public.attribute_definitions') is null or to_regprocedure('public.attributes_problem(text,jsonb)') is null then
    raise exception 'search_filter_choices: attribute_definitions or attributes_problem() is missing';
  end if;
end
$pin$;

create temp table f3_spec (category_id text, subcategory_id text, after_key text, key text, label text, kind text,
                         options text[], required boolean, sub_name text) on commit drop;
insert into f3_spec values
  ('raw-materials', 'knitted-fabrics', 'composition', 'fibres', 'Fibres', 'multiselect', array['Cotton', 'Organic Cotton', 'Polyester', 'Recycled Polyester', 'Viscose / Rayon', 'Modal', 'Lyocell / Tencel', 'Linen', 'Hemp', 'Bamboo', 'Silk', 'Wool', 'Acrylic', 'Nylon', 'Spandex / Elastane', 'Other']::text[], true, 'Knitted Fabrics'),
  ('raw-materials', 'woven-fabrics', 'composition', 'fibres', 'Fibres', 'multiselect', array['Cotton', 'Organic Cotton', 'Polyester', 'Recycled Polyester', 'Viscose / Rayon', 'Modal', 'Lyocell / Tencel', 'Linen', 'Hemp', 'Bamboo', 'Silk', 'Wool', 'Acrylic', 'Nylon', 'Spandex / Elastane', 'Other']::text[], true, 'Woven Fabrics'),
  ('raw-materials', 'denim', 'composition', 'fibres', 'Fibres', 'multiselect', array['Cotton', 'Organic Cotton', 'Polyester', 'Recycled Polyester', 'Viscose / Rayon', 'Modal', 'Lyocell / Tencel', 'Linen', 'Hemp', 'Bamboo', 'Silk', 'Wool', 'Acrylic', 'Nylon', 'Spandex / Elastane', 'Other']::text[], false, 'Denim'),
  ('raw-materials', 'terry-fleece', 'composition', 'fibres', 'Fibres', 'multiselect', array['Cotton', 'Organic Cotton', 'Polyester', 'Recycled Polyester', 'Viscose / Rayon', 'Modal', 'Lyocell / Tencel', 'Linen', 'Hemp', 'Bamboo', 'Silk', 'Wool', 'Acrylic', 'Nylon', 'Spandex / Elastane', 'Other']::text[], false, 'Terry & Fleece'),
  ('raw-materials', 'sustainable-fabrics', 'composition', 'fibres', 'Fibres', 'multiselect', array['Cotton', 'Organic Cotton', 'Polyester', 'Recycled Polyester', 'Viscose / Rayon', 'Modal', 'Lyocell / Tencel', 'Linen', 'Hemp', 'Bamboo', 'Silk', 'Wool', 'Acrylic', 'Nylon', 'Spandex / Elastane', 'Other']::text[], false, 'Sustainable Fabrics'),
  ('raw-materials', 'yarns', 'composition', 'fibres', 'Fibres', 'multiselect', array['Cotton', 'Organic Cotton', 'Polyester', 'Recycled Polyester', 'Viscose / Rayon', 'Modal', 'Lyocell / Tencel', 'Linen', 'Hemp', 'Bamboo', 'Silk', 'Wool', 'Acrylic', 'Nylon', 'Spandex / Elastane', 'Other']::text[], false, 'Yarns'),
  ('apparel-home', 'mens-jeans', 'composition', 'fibres', 'Fibres', 'multiselect', array['Cotton', 'Organic Cotton', 'Polyester', 'Recycled Polyester', 'Viscose / Rayon', 'Modal', 'Lyocell / Tencel', 'Linen', 'Hemp', 'Bamboo', 'Silk', 'Wool', 'Acrylic', 'Nylon', 'Spandex / Elastane', 'Other']::text[], true, 'Men''s Jeans'),
  ('labels-tags', 'woven-labels', 'size', 'labelSize', 'Label size (longer side)', 'select', array['Up to 30 mm', '30–50 mm', '50–70 mm', '70–100 mm', 'Over 100 mm']::text[], true, 'Woven Labels'),
  ('labels-tags', 'printed-labels', 'size', 'labelSize', 'Label size (longer side)', 'select', array['Up to 30 mm', '30–50 mm', '50–70 mm', '70–100 mm', 'Over 100 mm']::text[], false, 'Printed Labels'),
  ('trims-accessories', 'labels', 'size', 'labelSize', 'Label size (longer side)', 'select', array['Up to 30 mm', '30–50 mm', '50–70 mm', '70–100 mm', 'Over 100 mm']::text[], false, 'Labels'),
  ('labels-tags', 'hang-tags', 'size', 'tagSize', 'Tag size (longer side)', 'select', array['Up to 50 mm', '50–75 mm', '75–100 mm', '100–150 mm', 'Over 150 mm']::text[], false, 'Hang Tags'),
  ('packaging', 'polybags', 'size', 'bagSize', 'Bag size (longer side)', 'select', array['Up to 25 cm', '25–35 cm', '35–50 cm', 'Over 50 cm', 'Made to order']::text[], false, 'Polybags'),
  ('packaging', 'tissue-paper', 'size', 'sheetSize', 'Sheet size', 'select', array['15 × 20 in', '20 × 26 in', '20 × 30 in', 'Made to order']::text[], false, 'Tissue Paper'),
  ('apparel-home', 'home-textiles', 'size', 'sizeClass', 'Size class', 'select', array['Single', 'Double', 'Queen', 'King', 'Super King', 'Standard', 'Made to order']::text[], true, 'Home Textiles'),
  ('labels-tags', 'size-tags', 'sizeRange', 'sizeSystem', 'Size system', 'multiselect', array['Letter (XS–XXXL)', 'Numeric (28–44)', 'Kids (by age)', 'Shoe sizes', 'Custom']::text[], false, 'Size Tags'),
  ('labels-tags', 'rfid-qr-labels', 'readRange', 'readDistance', 'Read distance', 'select', array['Contact / NFC (up to 10 cm)', 'Up to 1 m', '1–5 m', 'Over 5 m']::text[], false, 'RFID / QR Code Labels'),
  ('trims-accessories', 'lace-tapes', 'width', 'tapeWidth', 'Width range', 'select', array['Up to 10 mm', '10–25 mm', '25–50 mm', 'Over 50 mm']::text[], false, 'Lace & Tapes'),
  ('raw-materials', 'tapes-cords', 'width', 'tapeWidth', 'Width range', 'select', array['Up to 10 mm', '10–25 mm', '25–50 mm', 'Over 50 mm']::text[], false, 'Tapes & Cords'),
  ('raw-materials', 'laces-nets', 'width', 'tapeWidth', 'Width range', 'select', array['Up to 10 mm', '10–25 mm', '25–50 mm', 'Over 50 mm']::text[], false, 'Laces & Nets'),
  ('raw-materials', 'yarns', 'count', 'yarnCount', 'Yarn count (Ne)', 'select', array['Up to 20s', '21s–30s', '31s–40s', '41s–60s', 'Over 60s']::text[], true, 'Yarns'),
  ('chemicals-dyes', 'dyes', 'packSize', 'packRange', 'Pack size range', 'select', array['Up to 1 kg / L', '1–5 kg / L', '5–25 kg / L', '25–50 kg / L', 'Over 50 kg / L']::text[], false, 'Dyes'),
  ('chemicals-dyes', 'textile-chemicals', 'packSize', 'packRange', 'Pack size range', 'select', array['Up to 1 kg / L', '1–5 kg / L', '5–25 kg / L', '25–50 kg / L', 'Over 50 kg / L']::text[], false, 'Textile Chemicals'),
  ('chemicals-dyes', 'washing-finishing-chemicals', 'packSize', 'packRange', 'Pack size range', 'select', array['Up to 1 kg / L', '1–5 kg / L', '5–25 kg / L', '25–50 kg / L', 'Over 50 kg / L']::text[], false, 'Washing & Finishing Chemicals'),
  ('packaging', 'packaging-inserts', 'material', 'insertMaterial', 'Material type', 'select', array['Art Card', 'Kraft Paper', 'Paperboard', 'Corrugated', 'Foam', 'Plastic', 'Other']::text[], false, 'Packaging Inserts & Accessories'),
  ('cosmetics-beauty', 'baby-kids-care', 'volume', 'volumeRange', 'Pack size range', 'select', array['Up to 15 ml / g', '15–50 ml / g', '50–100 ml / g', '100–250 ml / g', 'Over 250 ml / g']::text[], true, 'Baby & Kids Care'),
  ('cosmetics-beauty', 'bath-body', 'volume', 'volumeRange', 'Pack size range', 'select', array['Up to 15 ml / g', '15–50 ml / g', '50–100 ml / g', '100–250 ml / g', 'Over 250 ml / g']::text[], true, 'Bath & Body'),
  ('cosmetics-beauty', 'essential-oils-aromatherapy', 'volume', 'volumeRange', 'Pack size range', 'select', array['Up to 15 ml / g', '15–50 ml / g', '50–100 ml / g', '100–250 ml / g', 'Over 250 ml / g']::text[], true, 'Essential Oils & Aromatherapy'),
  ('cosmetics-beauty', 'eye-products', 'volume', 'volumeRange', 'Pack size range', 'select', array['Up to 15 ml / g', '15–50 ml / g', '50–100 ml / g', '100–250 ml / g', 'Over 250 ml / g']::text[], false, 'Eye Makeup'),
  ('cosmetics-beauty', 'fragrances', 'volume', 'volumeRange', 'Pack size range', 'select', array['Up to 15 ml / g', '15–50 ml / g', '50–100 ml / g', '100–250 ml / g', 'Over 250 ml / g']::text[], true, 'Fragrances'),
  ('cosmetics-beauty', 'haircare', 'volume', 'volumeRange', 'Pack size range', 'select', array['Up to 15 ml / g', '15–50 ml / g', '50–100 ml / g', '100–250 ml / g', 'Over 250 ml / g']::text[], true, 'Haircare'),
  ('cosmetics-beauty', 'lip-products', 'volume', 'volumeRange', 'Pack size range', 'select', array['Up to 15 ml / g', '15–50 ml / g', '50–100 ml / g', '100–250 ml / g', 'Over 250 ml / g']::text[], false, 'Lip Products'),
  ('cosmetics-beauty', 'makeup-face', 'volume', 'volumeRange', 'Pack size range', 'select', array['Up to 15 ml / g', '15–50 ml / g', '50–100 ml / g', '100–250 ml / g', 'Over 250 ml / g']::text[], false, 'Face Makeup'),
  ('cosmetics-beauty', 'mens-grooming', 'volume', 'volumeRange', 'Pack size range', 'select', array['Up to 15 ml / g', '15–50 ml / g', '50–100 ml / g', '100–250 ml / g', 'Over 250 ml / g']::text[], false, 'Men''s Grooming'),
  ('cosmetics-beauty', 'nail-products', 'volume', 'volumeRange', 'Pack size range', 'select', array['Up to 15 ml / g', '15–50 ml / g', '50–100 ml / g', '100–250 ml / g', 'Over 250 ml / g']::text[], false, 'Nail Products'),
  ('cosmetics-beauty', 'oral-care', 'volume', 'volumeRange', 'Pack size range', 'select', array['Up to 15 ml / g', '15–50 ml / g', '50–100 ml / g', '100–250 ml / g', 'Over 250 ml / g']::text[], true, 'Oral Care'),
  ('cosmetics-beauty', 'skincare', 'volume', 'volumeRange', 'Pack size range', 'select', array['Up to 15 ml / g', '15–50 ml / g', '50–100 ml / g', '100–250 ml / g', 'Over 250 ml / g']::text[], true, 'Skincare'),
  ('cosmetics-beauty', 'sun-care', 'volume', 'volumeRange', 'Pack size range', 'select', array['Up to 15 ml / g', '15–50 ml / g', '50–100 ml / g', '100–250 ml / g', 'Over 250 ml / g']::text[], true, 'Sun Care');


do $pre$
declare
  r record;
begin
  for r in select * from f3_spec loop
    if not exists (select 1 from public.attribute_definitions d
                    where d.form = 'product' and d.layer = 'sub' and d.category_id = r.category_id
                      and d.subcategory_id = r.subcategory_id and d.key = r.after_key) then
      raise exception 'search_filter_choices: % › % has no "%" question', r.category_id, r.subcategory_id, r.after_key;
    end if;
    if exists (select 1 from public.attribute_definitions d
                where d.form = 'product' and d.layer = 'sub' and d.category_id = r.category_id
                  and d.subcategory_id = r.subcategory_id and d.key = r.key) then
      raise exception 'search_filter_choices: % › % already has "%"', r.category_id, r.subcategory_id, r.key;
    end if;
  end loop;
end
$pre$;

select set_config('cosora.audit_reason',
  'Search filters: a choice beside typed questions (analysis F3, Mitra 2026-12-05)', true);

-- The questions, one at a time: the ones after the text question move down one place.
do $add$
declare
  r record;
  p int;
begin
  for r in select * from f3_spec loop
    select d.position into p from public.attribute_definitions d
     where d.form = 'product' and d.layer = 'sub' and d.category_id = r.category_id
       and d.subcategory_id = r.subcategory_id and d.key = r.after_key;
    update public.attribute_definitions d set position = d.position + 1, updated_at = now()
     where d.form = 'product' and d.layer = 'sub' and d.category_id = r.category_id
       and d.subcategory_id = r.subcategory_id and d.position > p;
    insert into public.attribute_definitions (form, category_id, subcategory_id, layer, key, label, kind, options,
                                              required, full_width, position)
    values ('product', r.category_id, r.subcategory_id, 'sub', r.key, r.label, r.kind, r.options,
            r.required, r.kind = 'multiselect', p + 1);
  end loop;
end
$add$;

-- ── Reading a stored typed answer ───────────────────────────────────────────────────────────────────────────────
create function pg_temp.nums(t text) returns numeric[] language sql immutable as $$
  select coalesce(array_agg(m[1]::numeric order by o), '{}')
    from regexp_matches(coalesce(t, ''), '(\d+(?:\.\d+)?)', 'g') with ordinality as x(m, o)
$$;
-- The first value of bounds it is at or under picks that label; above them all, the last label.
create function pg_temp.band(v numeric, bounds numeric[], labels text[]) returns text language sql immutable as $$
  select case when v is null then null
              else coalesce((select labels[i] from generate_subscripts(bounds, 1) i where v <= bounds[i] order by i limit 1),
                            labels[array_length(labels, 1)]) end
$$;
-- A size's longer side in mm ("50 × 90 mm" → 90); null when no unit says what the numbers are.
create function pg_temp.longer_mm(t text) returns numeric language sql immutable as $$
  select case when cardinality(n) = 0 then null
              when t ~* '\d\s*mm' then greatest(n[1], coalesce(n[2], n[1]))
              when t ~* '\d\s*cm' then greatest(n[1], coalesce(n[2], n[1])) * 10
              when t ~* '\d\s*(in\M|inch|")' then greatest(n[1], coalesce(n[2], n[1])) * 25.4
         end
    from (select pg_temp.nums(t) n) s
$$;
-- A quantity in the base unit: kg or L for packs, ml or g for cosmetics (factor for the smaller unit).
create function pg_temp.amount(t text, small_factor numeric, large_factor numeric) returns numeric language sql immutable as $$
  select case when cardinality(n) = 0 then null
              when t ~* '\d\s*(kg|kgs|l|ltr|litre|liter|litres|liters)\M' then n[1] * large_factor
              when t ~* '\d\s*(g|gm|gms|grams?|ml)\M' then n[1] * small_factor
         end
    from (select pg_temp.nums(t) n) s
$$;
create function pg_temp.fibres(t text) returns jsonb language sql immutable as $$
  with s as (select lower(coalesce(t, '')) a,
                    regexp_replace(regexp_replace(lower(coalesce(t, '')), 'organic\s*cotton', '', 'g'),
                                   'recycled\s*poly(ester)?|\mrpet\M', '', 'g') b)
  select nullif(jsonb_agg(f order by o) filter (where hit), '[]'::jsonb)
    from s, lateral (values
      (1,  'Cotton',             b ~ 'cotton'),
      (2,  'Organic Cotton',     a ~ 'organic\s*cotton'),
      (3,  'Polyester',          b ~ '\mpoly(ester)?\M|polyester'),
      (4,  'Recycled Polyester', a ~ 'recycled\s*poly|\mrpet\M'),
      (5,  'Viscose / Rayon',    a ~ 'viscose|rayon'),
      (6,  'Modal',              a ~ '\mmodal\M'),
      (7,  'Lyocell / Tencel',   a ~ 'lyocell|tencel'),
      (8,  'Linen',              a ~ 'linen|\mflax'),
      (9,  'Hemp',               a ~ 'hemp'),
      (10, 'Bamboo',             a ~ 'bamboo'),
      (11, 'Silk',               a ~ '\msilk'),
      (12, 'Wool',               a ~ 'wool|merino'),
      (13, 'Acrylic',            a ~ 'acrylic'),
      (14, 'Nylon',              a ~ 'nylon|polyamide'),
      (15, 'Spandex / Elastane', a ~ 'spandex|elastane|lycra')) v(o, f, hit)
$$;

-- What each new question's answer is, from its text question's answer (null: the text doesn't say).
create function pg_temp.choice(k text, t text) returns jsonb language plpgsql immutable as $$
declare
  v text;
  lo text := lower(coalesce(t, ''));
  ord boolean := lo ~ 'custom|request|made to order';
begin
  if k = 'fibres' then
    return pg_temp.fibres(t);
  elsif k = 'labelSize' then
    v := pg_temp.band(pg_temp.longer_mm(t), array[30, 50, 70, 100],
                      array['Up to 30 mm', '30–50 mm', '50–70 mm', '70–100 mm', 'Over 100 mm']);
  elsif k = 'tagSize' then
    v := pg_temp.band(pg_temp.longer_mm(t), array[50, 75, 100, 150],
                      array['Up to 50 mm', '50–75 mm', '75–100 mm', '100–150 mm', 'Over 150 mm']);
  elsif k = 'bagSize' then
    v := coalesce(pg_temp.band(pg_temp.longer_mm(t) / 10, array[25, 35, 50],
                               array['Up to 25 cm', '25–35 cm', '35–50 cm', 'Over 50 cm']),
                  case when ord then 'Made to order' end);
  elsif k = 'sheetSize' then
    v := case when lo ~ '15\s*[x×]\s*20|20\s*[x×]\s*15' then '15 × 20 in'
              when lo ~ '20\s*[x×]\s*26|26\s*[x×]\s*20' then '20 × 26 in'
              when lo ~ '20\s*[x×]\s*30|30\s*[x×]\s*20' then '20 × 30 in'
              when ord then 'Made to order' end;
  elsif k = 'sizeClass' then
    v := case when lo ~ 'super\s*king' then 'Super King' when lo ~ '\mking' then 'King' when lo ~ 'queen' then 'Queen'
              when lo ~ 'double' then 'Double' when lo ~ 'single' then 'Single' when lo ~ 'standard' then 'Standard'
              when ord then 'Made to order' end;
  elsif k = 'sizeSystem' then
    return (select jsonb_agg(x) from unnest(array[
      case when lo ~ '\m(xxs|xs|s|m|l|xl|xxl|xxxl|[2-5]xl)\M' then 'Letter (XS–XXXL)' end,
      case when lo ~ '\m(2[4-9]|3\d|4\d|5[0-2])\M' then 'Numeric (28–44)' end,
      case when lo ~ '\m(age|ages|yrs?|years?|months?)\M' then 'Kids (by age)' end,
      case when lo ~ 'shoe|\muk\s*\d' then 'Shoe sizes' end]) x where x is not null);
  elsif k = 'readDistance' then
    v := case when lo ~ 'nfc|contact|\mtap\M' then 'Contact / NFC (up to 10 cm)'
              else pg_temp.band(case when lo ~ '\d\s*cm' then (pg_temp.nums(t))[1]
                                     when lo ~ '\d\s*m\M|\d\s*metre|\d\s*meter' then (pg_temp.nums(t))[1] * 100 end,
                                array[10, 100, 500],
                                array['Contact / NFC (up to 10 cm)', 'Up to 1 m', '1–5 m', 'Over 5 m']) end;
  elsif k = 'tapeWidth' then
    v := pg_temp.band(pg_temp.longer_mm(t), array[10, 25, 50], array['Up to 10 mm', '10–25 mm', '25–50 mm', 'Over 50 mm']);
  elsif k = 'yarnCount' then
    v := pg_temp.band((pg_temp.nums(t))[1], array[20, 30, 40, 60],
                      array['Up to 20s', '21s–30s', '31s–40s', '41s–60s', 'Over 60s']);
  elsif k = 'packRange' then
    v := pg_temp.band(pg_temp.amount(t, 0.001, 1), array[1, 5, 25, 50],
                      array['Up to 1 kg / L', '1–5 kg / L', '5–25 kg / L', '25–50 kg / L', 'Over 50 kg / L']);
  elsif k = 'volumeRange' then
    v := pg_temp.band(pg_temp.amount(t, 1, 1000), array[15, 50, 100, 250],
                      array['Up to 15 ml / g', '15–50 ml / g', '50–100 ml / g', '100–250 ml / g', 'Over 250 ml / g']);
  elsif k = 'insertMaterial' then
    v := case when lo ~ 'art\s*card' then 'Art Card' when lo ~ 'kraft' then 'Kraft Paper' when lo ~ 'corrugat' then 'Corrugated'
              when lo ~ 'foam' then 'Foam' when lo ~ 'plastic|pvc|\mpet\M|\mpp\M' then 'Plastic'
              when lo ~ 'board|\mcard' then 'Paperboard' end;
  end if;
  return case when v is null then null else to_jsonb(v) end;
end
$$;

-- ── Listings that answered the text question get the choice it means ──────────────────────────────────────────
-- Answers that already fail the check (none on production when written; a test row can) are counted, not blamed on this.
create temp table f3_failing_before on commit drop as
  select id from public.products where public.attributes_problem('product', attributes) is not null;

with todo as (
  select p.id, s.key, pg_temp.choice(s.key, p.attributes ->> s.after_key) as val
    from public.products p
    join public.categories c on c.id = p.category_id
    join f3_spec s on lower(c.name) = lower(s.sub_name)
   where p.attributes ? s.after_key and not p.attributes ? s.key
),
merged as (
  select id, jsonb_object_agg(key, val) as add from todo where val is not null group by id
)
update public.products p set attributes = p.attributes || m.add
  from merged m where p.id = m.id;

-- ── Self-checks ─────────────────────────────────────────────────────────────────────────────────────────────────
do $check$
declare
  n int;
begin
  select count(*) into n from public.attribute_definitions d join f3_spec s
      on d.form = 'product' and d.layer = 'sub' and d.category_id = s.category_id
     and d.subcategory_id = s.subcategory_id and d.key = s.key and d.kind = s.kind and d.active;
  if n <> (select count(*) from f3_spec) then
    raise exception 'search_filter_choices: % of % questions in place', n, (select count(*) from f3_spec);
  end if;
  -- The new question sits right after its text question.
  if exists (select 1 from f3_spec s
               join public.attribute_definitions a on a.form = 'product' and a.layer = 'sub' and a.category_id = s.category_id
                and a.subcategory_id = s.subcategory_id and a.key = s.after_key
               join public.attribute_definitions b on b.form = 'product' and b.layer = 'sub' and b.category_id = s.category_id
                and b.subcategory_id = s.subcategory_id and b.key = s.key
              where b.position <> a.position + 1) then
    raise exception 'search_filter_choices: a new question is not right after its text question';
  end if;
  -- No other question shares a new question's place.
  if exists (select 1 from f3_spec s
               join public.attribute_definitions b on b.form = 'product' and b.layer = 'sub' and b.category_id = s.category_id
                and b.subcategory_id = s.subcategory_id and b.key = s.key
               join public.attribute_definitions o on o.form = 'product' and o.layer = 'sub' and o.category_id = s.category_id
                and o.subcategory_id = s.subcategory_id and o.position = b.position and o.id <> b.id) then
    raise exception 'search_filter_choices: a new question shares its place';
  end if;
  if exists (select 1 from public.products p where public.attributes_problem('product', p.attributes) is not null
                and not exists (select 1 from f3_failing_before f where f.id = p.id)) then
    raise exception 'search_filter_choices: a stored answer fails the attribute check';
  end if;
  -- Every choice stored is one of its question's options.
  if exists (select 1 from public.products p
               join public.categories c on c.id = p.category_id
               join f3_spec s on lower(c.name) = lower(s.sub_name)
              where p.attributes ? s.key
                and exists (select 1 from jsonb_array_elements_text(case jsonb_typeof(p.attributes -> s.key)
                                                                    when 'array' then p.attributes -> s.key
                                                                    else jsonb_build_array(p.attributes -> s.key) end) x(v)
                             where not x.v = any (s.options))) then
    raise exception 'search_filter_choices: a backfilled answer is not one of its options';
  end if;
end
$check$;
