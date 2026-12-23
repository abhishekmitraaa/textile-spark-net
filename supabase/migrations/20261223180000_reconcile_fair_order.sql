-- Security audit 2026-12-23, D4: one seller's unpaid plan orders held back everyone else's backup payment check.
--
-- billing-reconcile runs every 15 minutes and asks Razorpay about 50 unpaid orders, to catch a payment that verify-payment
-- and the webhook both missed. The 50 were simply the oldest. A checkout opened and left costs nothing, so a seller with a
-- hundred of them filled every run, and another seller's paid order could pass its 3 days without being asked about: money
-- taken, no plan, no invoice.
--
-- Now each seller's first waiting order goes before anyone's second, and within that the ones never asked about, then
-- those asked about longest ago. Which orders qualify, the limit and who may call it are unchanged.

begin;

create or replace function public.billing_reconcile_candidates(p_limit integer default 50)
returns table (order_id text, vendor_id uuid, payment_mode text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $function$
#variable_conflict use_column
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'billing_reconcile_candidates is for the reconciler only' using errcode = '42501';
  end if;
  return query
    select w.order_id, w.vendor_id, w.payment_mode, w.created_at
      from (select o.order_id, o.vendor_id, o.payment_mode, o.created_at, o.reconciled_at,
                   row_number() over (partition by o.vendor_id order by o.reconciled_at nulls first, o.created_at, o.order_id) as turn
              from public.subscription_payment_orders o
             where o.status = 'created'
               and o.payment_mode in ('live', 'test')
               and o.created_at < now() - interval '15 minutes'
               and o.created_at > now() - interval '3 days'
               and (o.reconciled_at is null or o.reconciled_at < now() - interval '15 minutes')) w
     order by w.turn, w.reconciled_at nulls first, w.created_at, w.order_id
     limit least(greatest(coalesce(p_limit, 50), 1), 200);
end
$function$;
revoke all on function public.billing_reconcile_candidates(integer) from public, anon, authenticated;
grant execute on function public.billing_reconcile_candidates(integer) to service_role;

do $check$
begin
  if has_function_privilege('anon', 'public.billing_reconcile_candidates(integer)', 'execute')
     or has_function_privilege('authenticated', 'public.billing_reconcile_candidates(integer)', 'execute')
     or not has_function_privilege('service_role', 'public.billing_reconcile_candidates(integer)', 'execute') then
    raise exception 'self-check: the reconciler''s list must be the service role''s only';
  end if;
  if (select count(*) from pg_proc where proname = 'billing_reconcile_candidates') <> 1 then
    raise exception 'self-check: a second version of billing_reconcile_candidates exists';
  end if;
end
$check$;

commit;
