-- Upload QA M10 (2026-12-16): Fit reads what listings store. A buyer's Fit, a single colour, a fabric's fibres and
-- certifications used to count for nothing, because the listing keeps them in a column or under another key. Both
-- admin.rfq_fit() and admin.rfq_fit_set() are checked. Everything rolls back. Every line prints PASS or FAIL.
--   docker exec -i supabase_db_localstack psql -U postgres -At < scripts/upload-qa/fit_columns.sql
begin;
set local session_replication_role = replica;
do $$
declare
  vendor uuid := '22222222-2222-2222-2222-222222222222';
  buyer  uuid := '11111111-1111-1111-1111-111111111111';
  shirts uuid;
  r1 uuid := gen_random_uuid();
  p1 uuid := gen_random_uuid();
  got double precision; got_set double precision;
  cases text[][] := array[
    -- requirement answers                                          expected attr share
    array['{"fit": "Slim"}',                                         '1'],
    array['{"fit": "Oversized"}',                                    '0'],
    array['{"colors": ["Red"]}',                                     '1'],
    array['{"fabric": "Cotton"}',                                    '1'],
    array['{"certifications": ["GOTS (Organic)"]}',                  '1'],
    array['{"fit": "Slim", "colors": ["Green"]}',                    '0.5']
  ];
  labels text[] := array[
    'fit: the listing''s fit_type counts', 'fit: a different fit is a miss',
    'colour: a single colour (the colour column) counts', 'fabric: a fabric''s fibres count',
    'certifications: the listing''s productCertifications count', 'weighted share over two answers'];
  i int;
begin
  select c.id into shirts from public.categories c join public.categories p on p.id = c.parent_id
   where c.name = 'Men''s Shirts' and p.name = 'Apparel & Home Categories';
  delete from public.products where vendor_id = vendor;
  insert into public.products (id, vendor_id, name, status, category_id, fit_type, colour, attributes)
    values (p1, vendor, 'FIT columns listing', 'live', shirts, 'Slim', 'Red',
            '{"fibres": ["Cotton", "Linen"], "productCertifications": ["GOTS (Organic)"]}');
  insert into public.rfqs (id, buyer_id, title, status, category_id, quantity)
    values (r1, buyer, 'FIT columns', 'active', shirts, 100);
  for i in 1..array_length(labels, 1) loop
    update public.rfqs set attributes = cases[i][1]::jsonb where id = r1;
    select f.attr_part into got from admin.rfq_fit(vendor, r1) f;
    select f.attr_part into got_set from admin.rfq_fit_set(vendor, array[r1]) f;
    raise notice '%', case when got = cases[i][2]::double precision and got_set = got
                           then 'PASS ' else 'FAIL ' end || labels[i] || ' (' || got || ' / ' || got_set || ')';
  end loop;
end $$;
rollback;
