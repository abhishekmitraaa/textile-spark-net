-- /services and /freelancers: their search, category, place and sort act on the real listings too (Mitra, 2026-12-22;
-- buyer check, suggestion 12). They acted on the sample profiles only, and the real listings stood above them unfiltered.
--
-- 1. feed_products() gains
--      p_place          only listings from this place. A listing's place is the first part of its own location ("Surat" of
--                       "Surat, Gujarat"), or its seller's city when it has none: what its card shows.
--      p_sort = 'name'  A to Z.
--    Its parameter list changes, so the old signature is dropped in the same transaction (an added parameter would
--    overload it, and PostgREST would refuse the ambiguous call), as 20261113100400 did. Every call made today means what it
--    meant: both are off unless asked for. The body is today's, patched; the pre-check stops if it isn't that body.
-- 2. listing_places(categories): the places live listings in those categories come from, for the page's Location list.
--    Public facts only (they are printed on the cards), live listings only.
--
-- Tests: scripts/feeds/place.sql. To undo: run section 4 of 20261118160000 (and L-18 of 20261120110000) after dropping both.

begin;

do $patch$
declare
  c_old constant text := 'public.feed_products(text,integer,integer,uuid[],text,uuid[],boolean,text,uuid[],integer,integer,uuid[],text)';
  v_def text;

  v_from text[] := array[
    -- the parameter
    'p_supplier text DEFAULT NULL::text)',
    -- the sort's name
    'not in (''newest'', ''trending'', ''discount'', ''price_asc'', ''price_desc'', ''rating'')',
    -- the place, in the three paths
    'and (not v_sale or p.compare_at_price > p.price_value)',
    -- the sort's key
    'select p.id, p.created_at, p.price_value, p.rating_avg, fr.k_boost,',
    'case when v_sort = ''rating'' then k.rating_avg end desc nulls last,',
    'case when v_sort = ''rating'' then pg.rating_avg end desc nulls last,',
    '  v_like   text;'];
  v_to text[] := array[
    'p_supplier text DEFAULT NULL::text, p_place text DEFAULT NULL::text)',
    'not in (''newest'', ''trending'', ''discount'', ''price_asc'', ''price_desc'', ''rating'', ''name'')',
    'and (not v_sale or p.compare_at_price > p.price_value)
       -- The place is written out here and in listing_places(): change both together.
       and (v_place is null or lower(btrim(split_part(coalesce(nullif(btrim(p.location), ''''),
             (select pv.city from public.vendor_profiles pv where pv.id = p.vendor_id)), '','', 1))) = v_place)',
    'select p.id, p.created_at, p.price_value, p.rating_avg, fr.k_boost,
           case when v_sort = ''name'' then lower(btrim(p.name)) end as k_name,',
    'case when v_sort = ''rating'' then k.rating_avg end desc nulls last,
             case when v_sort = ''name'' then k.k_name end asc nulls last,',
    'case when v_sort = ''rating'' then pg.rating_avg end desc nulls last,
             case when v_sort = ''name'' then pg.k_name end asc nulls last,',
    '  v_like   text;
  v_place  text    := nullif(lower(btrim(left(coalesce(p_place, ''''), 100))), '''');'];
  v_times int[] := array[1, 1, 3, 1, 1, 1, 1];
  v_n int;
begin
  if md5(replace((select p.prosrc from pg_proc p where p.oid = c_old::regprocedure), chr(13), '')) <> '2e4cb49a29f5e5a14d12bc2e24404959' then
    raise exception 'pre-check: feed_products is not the version this migration was written against';
  end if;
  v_def := replace(pg_get_functiondef(c_old::regprocedure), chr(13), '');
  for i in 1 .. array_length(v_from, 1) loop
    v_n := (length(v_def) - length(replace(v_def, v_from[i], ''))) / length(v_from[i]);
    if v_n <> v_times[i] then
      raise exception 'patch: expected % of "%", found %', v_times[i], left(v_from[i], 60), v_n;
    end if;
    v_def := replace(v_def, v_from[i], v_to[i]);
  end loop;
  execute 'drop function ' || c_old;
  execute v_def;
end
$patch$;

revoke all on function public.feed_products(text, integer, integer, uuid[], text, uuid[], boolean, text, uuid[], integer, integer, uuid[], text, text)
  from public;
grant execute on function public.feed_products(text, integer, integer, uuid[], text, uuid[], boolean, text, uuid[], integer, integer, uuid[], text, text)
  to anon, authenticated, service_role;

create or replace function public.listing_places(p_category_ids uuid[])
returns table (place text, listings integer)
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  if coalesce(cardinality(p_category_ids), 0) > 300 then
    raise exception 'Too many ids in one request' using errcode = '22023';
  end if;
  return query
  -- One row per place however sellers capitalise it; the commonest spelling is shown.
  select mode() within group (order by x.shown), count(*)::integer
    from (select btrim(split_part(coalesce(nullif(btrim(p.location), ''), v.city), ',', 1)) as shown
            from public.products p
            join public.vendor_profiles v on v.id = p.vendor_id
           where p.status = 'live' and p.category_id = any (p_category_ids)) x
   where x.shown <> '' and length(x.shown) <= 60
   group by lower(x.shown)
   order by 2 desc, 1
   limit 200;
end
$function$;

comment on function public.listing_places(uuid[]) is
  'Places live listings in these categories come from, most listings first (feed_products p_place filters by one).';
revoke all on function public.listing_places(uuid[]) from public;
grant execute on function public.listing_places(uuid[]) to anon, authenticated, service_role;

do $check$
declare
  v_cats uuid[] := array(select c.id from public.categories c limit 300);
  v_place text;
  v_n int;
  v_f int;
begin
  if (select count(*) from pg_proc where proname = 'feed_products' and pronamespace = 'public'::regnamespace) <> 1 then
    raise exception 'self-check: feed_products must have exactly one signature';
  end if;
  if not (select bool_and(p.prosecdef) from pg_proc p where p.proname in ('feed_products', 'listing_places') and p.pronamespace = 'public'::regnamespace) then
    raise exception 'self-check: feed_products and listing_places must be SECURITY DEFINER';
  end if;
  if not has_function_privilege('anon', 'public.feed_products(text, integer, integer, uuid[], text, uuid[], boolean, text, uuid[], integer, integer, uuid[], text, text)', 'execute')
     or not has_function_privilege('anon', 'public.listing_places(uuid[])', 'execute') then
    raise exception 'self-check: visitors must be able to read the feed and its places';
  end if;
  if exists (select 1 from public.feed_products('newest', 96, 0) f join public.products p on p.id = f.id where p.status <> 'live') then
    raise exception 'self-check: feed_products returned a listing that is not live';
  end if;
  -- The list and the filter agree on what a place is.
  select l.place, l.listings into v_place, v_n from public.listing_places(v_cats) l where l.listings <= 96 limit 1;
  if v_place is not null then
    select count(*) into v_f from public.feed_products(p_limit => 96, p_category_ids => v_cats, p_place => v_place);
    if v_f <> v_n then
      raise exception 'self-check: % has % listings by listing_places and % by feed_products', v_place, v_n, v_f;
    end if;
  end if;
end
$check$;

commit;
