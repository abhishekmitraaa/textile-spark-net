-- One period paid ahead at most (Subscription FAQ; claude.md "Plan changes": "one period paid ahead at most. One rule,
-- in admin.subscription_quote"). Found in the 2026-12-18 subscription code review: a downgrade was held to it
-- (already_scheduled), a renewal was not. Each "Renew" moved the period end one more period on, so a seller could pay
-- for any number of periods ahead (checked on the local stack: three renewals in a row ran three periods out).
--
-- A renewal or a downgrade is refused with the same answer as a scheduled change ('already_scheduled', which every
-- page and payment function already handles: "You've already paid for your next plan period") while the period end
-- is more than one of the current plan's periods away. An autopay renewal is charged when the period ends, so it is
-- never refused by this. Upgrades are unchanged: they start now and credit what's unused.
--
-- The function is otherwise the production body as of 2026-12-18 (md5 b80cc0008a6e3d810e5e766bf42ddbca).

CREATE OR REPLACE FUNCTION admin.subscription_quote(p_vendor uuid, p_plan text, p_cycle text, p_at timestamp with time zone DEFAULT now())
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  v_plan     public.subscription_plans;
  v_cur      public.vendor_subscriptions;
  v_cur_plan public.subscription_plans;
  v_list     integer;
  v_step     interval;
  v_cur_step interval;
  v_active   boolean := false;
  v_grace    boolean := false;
  v_kind     text;
  v_start    timestamptz;
  v_end      timestamptz;
  v_credit   numeric := 0;
  v_live     boolean := (select s.live_since is not null from admin.billing_settings s);
begin
  if p_cycle is null or p_cycle not in ('monthly', 'yearly') then
    return jsonb_build_object('ok', false, 'reason', 'bad_cycle');
  end if;
  select * into v_plan from public.subscription_plans where id = p_plan;
  if not found then return jsonb_build_object('ok', false, 'reason', 'unknown_plan'); end if;
  if v_plan.id = 'free' then return jsonb_build_object('ok', false, 'reason', 'bad_plan'); end if;
  if v_plan.is_invite_only then return jsonb_build_object('ok', false, 'reason', 'invite_only'); end if;
  v_list := case p_cycle when 'yearly' then v_plan.yearly_price else v_plan.monthly_price end;
  if coalesce(v_list, 0) <= 0 then return jsonb_build_object('ok', false, 'reason', 'zero_amount'); end if;
  v_step := case p_cycle when 'yearly' then interval '1 year' else interval '1 month' end;

  select * into v_cur from public.vendor_subscriptions where vendor_id = p_vendor;
  v_active := found and v_cur.status = 'active' and v_cur.plan_id <> 'free'
              and v_cur.current_period_end is not null and v_cur.current_period_end > p_at;
  -- The grace days (P4): the period is over, the plan is still in force.
  v_grace := found and not v_active and v_cur.status = 'active' and v_cur.plan_id <> 'free'
             and v_cur.current_period_end is not null
             and v_cur.current_period_end + admin.grace_interval(p_vendor) > p_at;

  if v_grace and p_plan = v_cur.plan_id and p_cycle = v_cur.billing_cycle and v_cur.scheduled_plan_id is null then
    -- The same plan again, paid late: a renewal from the day the last period ended, so
    -- the grace days aren't free days.
    v_kind := 'renewal';
    v_start := v_cur.current_period_end;
    v_end := v_cur.current_period_end + v_step;
  elsif not v_active then
    v_kind := 'new';
    v_start := p_at;
    v_end := p_at + v_step;
  else
    select * into v_cur_plan from public.subscription_plans where id = v_cur.plan_id;
    if p_plan = v_cur.plan_id and p_cycle = v_cur.billing_cycle then
      v_kind := 'renewal';
    elsif (v_plan.sort_order > v_cur_plan.sort_order and not (v_cur.billing_cycle = 'yearly' and p_cycle = 'monthly'))
       or (p_plan = v_cur.plan_id and v_cur.billing_cycle = 'monthly' and p_cycle = 'yearly') then
      v_kind := 'upgrade';
    else
      v_kind := 'downgrade';
    end if;

    if v_kind in ('renewal', 'downgrade') and v_cur.scheduled_plan_id is not null then
      return jsonb_build_object('ok', false, 'reason', 'already_scheduled', 'kind', v_kind,
        'scheduled_plan_id', v_cur.scheduled_plan_id, 'scheduled_from', v_cur.scheduled_from);
    end if;

    -- The next period is paid already: a renewal ran the period end on past the current period.
    v_cur_step := case v_cur.billing_cycle when 'yearly' then interval '1 year' else interval '1 month' end;
    if v_kind in ('renewal', 'downgrade') and v_cur.current_period_end - v_cur_step > p_at then
      return jsonb_build_object('ok', false, 'reason', 'already_scheduled', 'kind', v_kind,
        'paid_until', v_cur.current_period_end);
    end if;

    if v_kind = 'upgrade' then
      v_start := p_at;
      v_end := p_at + v_step;
      -- The unused share of every paid, uncredited, unrefunded invoice whose period isn't
      -- over. Once live payments have begun, only live invoices count: a demo or test-mode
      -- invoice took no real money and must not become real-money credit (S-7).
      select coalesce(sum(
               i.amount::numeric
               * extract(epoch from (i.billing_period_end - greatest(p_at, i.billing_period_start)))
               / nullif(extract(epoch from (i.billing_period_end - i.billing_period_start)), 0)), 0)
        into v_credit
        from public.subscription_invoices i
       where i.vendor_id = p_vendor
         and i.status = 'paid'
         and i.superseded_at is null
         and i.razorpay_refund_id is null
         and coalesce(i.refund_status, '') not in ('pending', 'processed')
         and i.amount > 0
         and i.billing_period_start is not null
         and i.billing_period_end > p_at
         and (not coalesce(v_live, false) or i.payment_mode = 'live');
    else
      v_start := v_cur.current_period_end;
      v_end := v_cur.current_period_end + v_step;
    end if;
  end if;

  -- A credit never pays out: beyond the new plan's price it is not carried.
  v_credit := least(floor(v_credit), v_list);
  return jsonb_build_object(
    'ok', true, 'kind', v_kind, 'plan_id', p_plan, 'plan_name', v_plan.name, 'billing_cycle', p_cycle,
    'list_rupees', v_list, 'credit_rupees', v_credit::integer, 'charge_rupees', v_list - v_credit::integer,
    'period_start', v_start, 'period_end', v_end, 'starts_now', v_start <= p_at, 'in_grace', v_grace,
    'current_plan_id', case when v_active or v_grace then v_cur.plan_id end,
    'current_billing_cycle', case when v_active or v_grace then v_cur.billing_cycle end,
    'current_period_end', case when v_active or v_grace then v_cur.current_period_end end);
end
$function$
;

-- Self-check: an active monthly plan ending in 20 days may renew; one ending in 50 days may not.
do $$
declare
  v uuid := gen_random_uuid();
  q jsonb;
begin
  -- Nothing is written: a quote is a read. Rows are made and dropped in a sub-transaction rolled back below.
  begin
    insert into public.vendor_subscriptions (vendor_id, plan_id, billing_cycle, status, current_period_start, current_period_end, auto_renew)
    select vp.id, 'basic', 'monthly', 'active', now() - interval '10 days', now() + interval '20 days', false
      from public.vendor_profiles vp
     where not exists (select 1 from public.vendor_subscriptions s where s.vendor_id = vp.id)
     limit 1
    returning vendor_id into v;
    if v is null then
      raise notice 'one-period-ahead self-check skipped: no seller without a subscription';
      raise exception using errcode = 'P0002', message = 'skip';
    end if;
    q := admin.subscription_quote(v, 'basic', 'monthly', now());
    if (q ->> 'kind') is distinct from 'renewal' or not (q ->> 'ok')::boolean then
      raise exception 'one-period-ahead self-check: a renewal 20 days before the end was refused: %', q;
    end if;
    update public.vendor_subscriptions set current_period_end = now() + interval '50 days' where vendor_id = v;
    q := admin.subscription_quote(v, 'basic', 'monthly', now());
    if (q ->> 'reason') is distinct from 'already_scheduled' then
      raise exception 'one-period-ahead self-check: a second period ahead was allowed: %', q;
    end if;
    q := admin.subscription_quote(v, 'gold', 'monthly', now());
    if (q ->> 'kind') is distinct from 'upgrade' or not (q ->> 'ok')::boolean then
      raise exception 'one-period-ahead self-check: an upgrade was refused: %', q;
    end if;
    raise exception using errcode = 'P0002', message = 'rollback';
  exception when sqlstate 'P0002' then
    null;  -- the rows above are undone
  end;
end $$;
