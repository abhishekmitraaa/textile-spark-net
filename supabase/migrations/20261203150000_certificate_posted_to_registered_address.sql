-- The printed certificate is posted to the seller's registered address (Mitra, 2026-12-03). Registration requires the
-- area, the city and the PIN code; the shop or building line is optional. certificate_dispatch() refused every order
-- without that optional line, so a certificate sold to a seller who left it blank could never be posted.
--
-- It now asks what the sale asks (hasDeliveryAddress in supabase/functions/_shared/adOrderChecks.ts): a line or an
-- area, the city, and the PIN code. Nothing else changes: same role gate, same courier and tracking rule, same grants.

begin;

do $guard$
begin
  -- Replace only the body this was written against (read from production on 2026-12-03), or its own.
  if (select md5(replace(prosrc, chr(13), '')) from pg_proc
       where oid = 'public.certificate_dispatch(uuid, text, text)'::regprocedure) <> '0980cd72ef667239386a7f27cd36aa18'
     and (select position('c.area' in prosrc) = 0 from pg_proc
           where oid = 'public.certificate_dispatch(uuid, text, text)'::regprocedure) then
    raise exception 'certificate_dispatch has changed since this migration was written';
  end if;
end
$guard$;

create or replace function public.certificate_dispatch(p_ad_certificate_id uuid, p_courier text, p_tracking text)
returns text
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare c public.certificate_orders;
begin
  -- Role first: an unauthorised caller learns nothing about the order.
  if not public.certificate_fulfiller() then
    raise exception 'not authorized: certificate fulfilment requires the super_admin or finance_admin role'
      using errcode = '42501';
  end if;
  if coalesce(btrim(p_courier), '') = '' or coalesce(btrim(p_tracking), '') = '' then
    raise exception 'a dispatched parcel needs both a courier and a tracking number'
      using errcode = '22023';
  end if;
  select * into c from public.certificate_orders where id = p_ad_certificate_id;
  if found and (coalesce(nullif(btrim(c.address_line), ''), btrim(c.area), '') = ''
                or coalesce(btrim(c.city), '') = '' or coalesce(btrim(c.postal_code), '') = '') then
    raise exception 'this vendor had no delivery address on file when they ordered - collect one before dispatch'
      using errcode = '22023';
  end if;
  return public.certificate_apply(
    p_ad_certificate_id, 'dispatched', array['printed'],
    btrim(p_courier), btrim(p_tracking), null,
    'Your certificate is on its way',
    'Courier: ' || btrim(p_courier) || ' - Tracking: ' || btrim(p_tracking));
end
$function$;

do $check$
begin
  if (select position('c.area' in prosrc) = 0 from pg_proc where oid = 'public.certificate_dispatch(uuid, text, text)'::regprocedure) then
    raise exception 'self-check: certificate_dispatch still asks for the building line';
  end if;
  if has_function_privilege('anon', 'public.certificate_dispatch(uuid, text, text)', 'execute') then
    raise exception 'self-check: anon can run certificate_dispatch';
  end if;
end
$check$;

commit;
