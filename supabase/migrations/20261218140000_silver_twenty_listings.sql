-- Silver allows 20 listings (Mitra, 2026-12-18: "it should 20 listings"; subscription pass Q-1,
-- documentation/subscription-pass-2026-12-18.md). It allowed 19, which read as a typo beside Basic's 10 and Gold's 200.
-- The plans page copy (display.products) moves with the limit; scripts/subscriptions/p13_truth_pass.sql checks the two.
--
-- A Silver seller with a listing paused under the old limit gets one back now, through admin.apply_product_cap(vendor,
-- false), the one place that pauses and resumes (claude.md). A seller whose registration waits or was sent back is
-- skipped, as in 20261116100200: nothing of theirs may go live (trg_hold_until_registered).

update public.subscription_plans
   set limits  = jsonb_set(limits, '{product_cap}', '20'::jsonb),
       display = jsonb_set(display, '{products}', '"20"'::jsonb)
 where id = 'silver';

do $$
declare
  v uuid;
begin
  for v in
    select distinct p.vendor_id
      from public.products p
     where p.status = 'paused'
       and (select e.plan_id from admin.vendor_effective_plan(p.vendor_id, now()) e) = 'silver'
       and not public.registration_held(p.vendor_id)
  loop
    perform admin.apply_product_cap(v, false);
  end loop;
end $$;

do $$
begin
  if (select limits ->> 'product_cap' from public.subscription_plans where id = 'silver') <> '20'
     or (select display ->> 'products' from public.subscription_plans where id = 'silver') <> '20' then
    raise exception 'silver plan self-check: product_cap and display.products must both be 20';
  end if;
end $$;
