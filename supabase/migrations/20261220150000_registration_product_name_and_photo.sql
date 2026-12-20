-- Registration's first product needs a name and a photo; everything else can wait (Mitra, 2026-12-20: "product mein sirf
-- product picture important hai aur naam").
--
-- 1. The price may be left out (null): the listing is stored without one, as the column always allowed, and buyers read
--    "Price on request". A price that is given is still checked (above zero, at most 1,00,00,000).
-- 2. The units the form offers are accepted. Since 2026-12-16 the form sends "piece", "meter", "litre"… (unitOptionsFor in
--    src/lib/uploadForm.ts), and this function still took only 'pieces', 'kg', 'meters', 'sets' and 'pairs', so every
--    registration with a first product was refused as invalid_product. The old words stay for an app not yet reloaded.
--
-- Only those lines change: the function is rebuilt from the body the database has, checked first by its md5.
begin;

do $do$
declare
  f   constant regprocedure := 'public.submit_vendor_registration(uuid,jsonb)'::regprocedure;
  def text := pg_get_functiondef(f);
  out text;
  old_price constant text := $q$or jsonb_typeof(v_prod -> 'price') is distinct from 'number'$q$;
  new_price constant text := $q$or jsonb_typeof(coalesce(v_prod -> 'price', 'null'::jsonb)) not in ('number', 'null')$q$;
  old_unit  constant text := $q$not in ('pieces', 'kg', 'meters', 'sets', 'pairs')$q$;
  new_unit  constant text := $q$not in ('pieces', 'kg', 'meters', 'sets', 'pairs', 'piece', 'meter', 'set', 'pair', 'yard', 'dozen', 'litre', 'cone', 'roll', 'carton', 'pack', 'project', 'hour', 'day', 'month')$q$;
begin
  if md5(replace((select prosrc from pg_proc where oid = f), E'\r', '')) <> 'aa7deb35e3c6946e4904bdbd8338edc7' then
    raise exception 'submit_vendor_registration() is not the version this migration was written for';
  end if;
  if (length(def) - length(replace(def, old_price, ''))) / length(old_price) <> 1
     or (length(def) - length(replace(def, old_unit, ''))) / length(old_unit) <> 1 then
    raise exception 'self-check: a line to change was not found exactly once';
  end if;
  out := replace(replace(def, old_price, new_price), old_unit, new_unit);
  execute out;
  def := pg_get_functiondef(f);
  if position(new_price in def) = 0 or position(new_unit in def) = 0 then
    raise exception 'self-check: the function was not changed';
  end if;
end
$do$;

commit;
