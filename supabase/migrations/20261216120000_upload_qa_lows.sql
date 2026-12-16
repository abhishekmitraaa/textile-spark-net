-- Upload QA fixes, Low (2026-12-16; documentation/upload-route-qa-2026-12-16.md UQ-L1 to L7, plan
-- documentation/upload-qa-lows-plan-2026-12-16.md). Mitra: "start working on the lows now".
--
-- The listing form's questions (attribute_definitions) follow src/data/sellerCategories.ts again, and the listings
-- already saved follow them: a free-text "Available Colors" becomes the colour range, with the real colour words as the
-- listing's colours (L6); Women's Dresses' Mini / Midi / Maxi move from Dress Type to Length, and CRM & Automation's own
-- Pricing Model takes the general one's key (L1). Plain updates as postgres, so no listing goes back to review.

begin;

-- ── The questions ──────────────────────────────────────────────────────────────────────────────────────────────────
-- L7 "Location / Origin" is where the seller ships from.
update public.attribute_definitions set label = 'Dispatch location', placeholder = 'e.g., Surat, Gujarat', updated_at = now()
 where form = 'product' and layer = 'base' and seller_type = 'product' and key = 'location';

-- L4 Per hour / per project are the Pricing step's unit; freelancers' hourly rate is the price.
update public.attribute_definitions set options = array['Fixed Price', 'Retainer', 'Custom Quote'], updated_at = now()
 where form = 'product' and layer = 'base' and seller_type = 'service' and key = 'priceModel';
update public.attribute_definitions set active = false, updated_at = now()
 where form = 'product' and layer = 'base' and seller_type = 'freelancer' and key = 'hourlyRate';

-- L6 A typed colour answer is a colour range, kept in attributes; the garments get the colour picker (the category's).
update public.attribute_definitions
   set key = 'colorRange', label = 'Colour range', placeholder = 'e.g., 50+ colours, any Pantone shade', updated_at = now()
 where form = 'product' and key = 'colors' and kind = 'text';

-- L1 Where a range asks the same fact for the filters, the typed answer is optional.
update public.attribute_definitions set label = 'Exact yarn counts', required = false, updated_at = now()
 where form = 'product' and layer = 'sub' and category_id = 'raw-materials' and subcategory_id = 'yarns' and key = 'count';
update public.attribute_definitions set required = false, updated_at = now()
 where form = 'product' and layer = 'sub' and key = 'size' and kind = 'text'
   and ((category_id = 'labels-tags' and subcategory_id = 'woven-labels') or (category_id = 'apparel-home' and subcategory_id = 'home-textiles'));
update public.attribute_definitions set required = false, updated_at = now()
 where form = 'product' and layer = 'sub' and category_id = 'cosmetics-beauty' and key = 'volume' and kind = 'text';
update public.attribute_definitions
   set options = array['A-Line', 'Bodycon', 'Wrap', 'Shirt Dress', 'Gown', 'Sheath', 'Fit & Flare', 'Slip'], updated_at = now()
 where form = 'product' and layer = 'sub' and category_id = 'apparel-home' and subcategory_id = 'womens-dresses' and key = 'dressType';
update public.attribute_definitions set key = 'priceModel', updated_at = now()
 where form = 'product' and layer = 'sub' and category_id = 'it-software-saas' and subcategory_id = 'crm-automation' and key = 'pricing';

-- L2 Packaging's customisation question is what can be customised, not whether.
update public.attribute_definitions set label = 'What can be customised', updated_at = now()
 where form = 'product' and layer = 'common' and category_id = 'packaging' and key = 'customization';

-- L3 Garment fallbacks only where they fit; footwear's own closure.
update public.attribute_definitions set applies_to_subcategories = array['mens-shirts', 'womens-tops', 'womens-dresses',
       'womens-ethnic', 'kids-wear', 'ready-made-garments'], updated_at = now()
 where form = 'product' and layer = 'common' and category_id = 'apparel-home' and key = 'collarType';
update public.attribute_definitions set applies_to_subcategories = array['womens-dresses', 'womens-ethnic', 'ready-made-garments'],
       updated_at = now()
 where form = 'product' and layer = 'common' and category_id = 'apparel-home' and key = 'length';
update public.attribute_definitions set applies_to_subcategories = array['womens-ethnic', 'kids-wear', 'ready-made-garments'],
       updated_at = now()
 where form = 'product' and layer = 'common' and category_id = 'apparel-home' and key = 'apparelBottomType';
update public.attribute_definitions set applies_to_subcategories = array['mens-shirts', 'womens-tops', 'womens-dresses',
       'womens-ethnic', 'kids-wear', 'ready-made-garments', 'mens-pants', 'mens-jeans'], updated_at = now()
 where form = 'product' and layer = 'common' and category_id = 'apparel-home' and key = 'closure';
insert into public.attribute_definitions (form, category_id, subcategory_id, layer, key, label, kind, options, position)
select 'product', 'apparel-home', s.sub, 'sub', 'closure', 'Closure', 'select',
       array['Lace-up', 'Slip-on', 'Velcro', 'Buckle', 'Zip', 'Elastic'],
       coalesce((select max(d.position) + 1 from public.attribute_definitions d
                  where d.form = 'product' and d.layer = 'sub' and d.category_id = 'apparel-home' and d.subcategory_id = s.sub), 0)
  from unnest(array['footwear', 'mens-footwear', 'womens-footwear', 'kids-footwear']) as s(sub)
 where not exists (select 1 from public.attribute_definitions d
                    where d.form = 'product' and d.layer = 'sub' and d.category_id = 'apparel-home'
                      and d.subcategory_id = s.sub and d.key = 'closure');

-- ── The listings ───────────────────────────────────────────────────────────────────────────────────────────────────
create temp table qa_cat on commit drop as
select c.id, c.name, p.name as parent
  from public.categories c join public.categories p on p.id = c.parent_id;

-- L6 A typed colour answer ("50+ colors", "White, black, navy") was saved as the listing's colour. It stays as the colour
-- range; the words that are colours (the form's 30, src/data/sellerCategories.ts COLOUR_PALETTE) become the colours.
with pal(w) as (
  select unnest(array['Black', 'White', 'Off-white', 'Cream', 'Beige', 'Brown', 'Tan', 'Khaki', 'Olive', 'Green', 'Mint',
    'Teal', 'Turquoise', 'Sky blue', 'Blue', 'Navy', 'Purple', 'Lavender', 'Maroon', 'Red', 'Pink', 'Peach', 'Coral',
    'Orange', 'Mustard', 'Yellow', 'Gold', 'Silver', 'Grey', 'Multicolour'])
),
src as (
  select p.id, p.colour
    from public.products p
   where p.colour is not null and btrim(p.colour) <> ''
     and not p.attributes ? 'colours' and not p.attributes ? 'colorRange'
     and p.category_id in (select id from qa_cat
                            where parent = 'Trims & Accessories'
                               or (parent, name) in (('Raw Materials – Fabrics & Inputs', 'Knitted Fabrics'),
                                                     ('Apparel & Home Categories', 'Men''s T-Shirts'),
                                                     ('Apparel & Home Categories', 'Unisex T-Shirts'),
                                                     ('Apparel & Home Categories', 'Footwear'),
                                                     ('Apparel & Home Categories', 'Other Ready-made Garments')))
),
words as (
  select s.id, s.colour,
         coalesce((select array_agg(pal.w order by t.o)
                     from regexp_split_to_table(s.colour, '\s*(,|/|&|\+|\mand\M)\s*') with ordinality as t(x, o)
                     join pal on lower(btrim(t.x)) = lower(pal.w)), '{}') as cols
    from src s
)
update public.products p
   set attributes = p.attributes || jsonb_build_object('colorRange', btrim(w.colour))
                    || case when cardinality(w.cols) > 1 then jsonb_build_object('colours', to_jsonb(w.cols)) else '{}'::jsonb end,
       colour = w.cols[1]
  from words w
 where w.id = p.id;

-- L1 Women's Dresses: a Mini / Midi / Maxi dress type is its length.
update public.products pr
   set attributes = (pr.attributes - 'dressType')
       || case when pr.attributes ? 'length' then '{}'::jsonb
               else jsonb_build_object('length', case pr.attributes ->> 'dressType'
                                                   when 'Maxi' then 'Maxi (Floor Length)'
                                                   when 'Midi' then 'Midi (Below Knee)'
                                                   else 'Mini (Above Knee)' end) end
 where pr.attributes ->> 'dressType' in ('Maxi', 'Midi', 'Mini')
   and pr.category_id = (select id from qa_cat where (parent, name) = ('Apparel & Home Categories', 'Women''s Dresses'));

-- L1 CRM & Automation's pricing answer under the one key.
update public.products pr
   set attributes = (pr.attributes - 'pricing') || jsonb_build_object('priceModel', pr.attributes -> 'pricing')
 where pr.attributes ? 'pricing'
   and pr.category_id = (select id from qa_cat where (parent, name) = ('IT, Software & SaaS', 'CRM & Automation'));

-- ── Self-checks ─────────────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare n int;
begin
  select count(*) into n from public.attribute_definitions where form = 'product' and active and key = 'colors' and kind = 'text';
  if n > 0 then raise exception '% typed colour questions left', n; end if;
  select count(*) into n from public.attribute_definitions
   where form = 'product' and active and subcategory_id = 'crm-automation' and key = 'pricing';
  if n > 0 then raise exception 'CRM still asks pricing under its own key'; end if;
  select count(*) into n from public.attribute_definitions
   where form = 'product' and layer = 'sub' and active and key = 'closure' and subcategory_id in ('footwear', 'mens-footwear', 'womens-footwear', 'kids-footwear');
  if n <> 4 then raise exception 'footwear closure on % of 4 types', n; end if;
  select count(*) into n from public.products p
    join public.categories c on c.id = p.category_id join public.categories pa on pa.id = c.parent_id
   where pa.name = 'Trims & Accessories' and p.colour is not null
     and p.colour not in ('Black', 'White', 'Off-white', 'Cream', 'Beige', 'Brown', 'Tan', 'Khaki', 'Olive', 'Green', 'Mint',
       'Teal', 'Turquoise', 'Sky blue', 'Blue', 'Navy', 'Purple', 'Lavender', 'Maroon', 'Red', 'Pink', 'Peach', 'Coral',
       'Orange', 'Mustard', 'Yellow', 'Gold', 'Silver', 'Grey', 'Multicolour');
  if n > 0 then raise exception '% trims listings still carry typed text as their colour', n; end if;
  select count(*) into n from public.products where attributes ->> 'dressType' in ('Maxi', 'Midi', 'Mini');
  if n > 0 then raise exception '% dresses still give a length as their dress type', n; end if;
end $$;

commit;
