-- Vendor subscriptions review 2026-12-05: the High items (documentation/subs-review-fixes-plan-2026-12-05.md).
--
-- VS-H1 An unpaid upgrade order kept the credit it was priced with however late it was paid: subscription_fulfil()
--       valued the credit as of the order's creation. It now values it as of the later of the creation and 24 hours
--       ago, so a late payment whose credit has since run down is refused (price_changed: the money is recorded and a
--       billing incident opens for a refund).
-- VS-H2 admin.lead_alert_fanout() took its sellers from match_rfq_vendors(max x 4), which orders before plans, so in a
--       busy category a VIP seller could fall out, and Basic digest-only sellers could use every place. The pool is now
--       every paid seller listing in the category plus the vector-near ones, and places go VIP first, then sellers told
--       as it happens, then digest-only (Mitra, 2026-12-05: "Instant first").
-- VS-H3 Lead alerts and Vendor Settings said email went out where nothing can send it. A channel is live only once the
--       dispatcher has reported it configured (admin.notification_channel_ready).
-- VS-H4 A seller's message or call request reached nobody: public.admin_am_inbox_status() feeds a count in
--       Cosora-Admin. A call request whose day has passed no longer stays booked.
--
-- Patched bodies were read on production and the local stack on 2026-12-05 and are identical (md5, CR stripped).

do $guard$
declare
  r record;
begin
  for r in
    select * from (values
      ('public.subscription_fulfil(text,text,text)', '519ba377890176013969b395b773dd96'),
      ('admin.lead_alert_fanout(uuid)', 'd3fdc6a713e1ca20ef8c248ad5387b7d'),
      ('public.my_lead_alerts(integer)', '08afb1dd0516f3874d783c1f273ef8ca'),
      ('public.my_contact_channels()', 'dc9b4a718521b144fd28f356279a03a4'),
      ('public.am_request_callback(date,text,text)', 'ee7457e026044fb4b379b7c8f9489d68'),
      ('public.my_account_manager()', 'b6b812d4fa79c24841cb8ade9ddefc61')) as t(fn, want)
  loop
    if (select md5(replace(p.prosrc, E'\r', '')) from pg_proc p where p.oid = r.fn::regprocedure) is distinct from r.want then
      raise exception 'subs_review_high: % changed since 2026-12-05; re-read it before applying', r.fn;
    end if;
  end loop;
end
$guard$;

-- A one-line patch of a function body, refused unless the line is there exactly once.
create or replace function pg_temp.patch(p_fn text, p_old text, p_new text)
returns void
language plpgsql
as $$
declare
  d text := replace(pg_get_functiondef(p_fn::regprocedure), E'\r', '');
begin
  if (length(d) - length(replace(d, p_old, ''))) / length(p_old) <> 1 then
    raise exception 'subs_review_high: the text to patch in % is not there exactly once', p_fn;
  end if;
  execute replace(d, p_old, p_new);
end
$$;

-- VS-H1 -----------------------------------------------------------------------------------------------------------
select pg_temp.patch('public.subscription_fulfil(text,text,text)',
  'q := admin.subscription_quote(o.vendor_id, o.plan_id, o.billing_cycle, o.created_at);',
  'q := admin.subscription_quote(o.vendor_id, o.plan_id, o.billing_cycle, greatest(o.created_at, now() - interval ''1 day''));  -- an order keeps its price a day (VS-H1, 20261205150000)');

-- VS-H3 -----------------------------------------------------------------------------------------------------------
create or replace function admin.notification_channel_ready(p_channel text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  -- What notification-dispatch reported on its last run: it has the provider's keys for this channel.
  select coalesce((select (s.configured ->> p_channel)::boolean from admin.notification_dispatcher_state s limit 1), false)
$$;
revoke all on function admin.notification_channel_ready(text) from public, anon, authenticated;

select pg_temp.patch('public.my_lead_alerts(integer)',
  'when ''digest'' then exists (select 1 from cron.job j',
  'when ''digest'' then admin.notification_channel_ready(''email'') and exists (select 1 from cron.job j');
select pg_temp.patch('public.my_lead_alerts(integer)',
  'else exists (select 1 from admin.notification_templates t where t.key = ''lead_alert'' and t.channel = c and t.active)',
  'else admin.notification_channel_ready(c) and exists (select 1 from admin.notification_templates t where t.key = ''lead_alert'' and t.channel = c and t.active)');

create or replace function public.my_contact_channels()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'delivery_on', public.feature_on('notification_delivery'),
    'email', admin.mask_address(admin.contact_address(v_me, 'email'), 'email'),
    'whatsapp', admin.mask_address(admin.contact_address(v_me, 'whatsapp'), 'whatsapp'),
    'sms', admin.mask_address(admin.contact_address(v_me, 'sms'), 'sms'),
    -- Whether Cosora can send on the channel at all today (VS-H3): a page says "emailed" only then.
    'email_live', admin.notification_channel_ready('email'),
    'whatsapp_live', admin.notification_channel_ready('whatsapp'),
    'sms_live', admin.notification_channel_ready('sms'),
    'consent', jsonb_build_object(
      'whatsapp', coalesce((select c.opted_in from public.contact_consent c where c.profile_id = v_me and c.channel = 'whatsapp'), false),
      'sms', coalesce((select c.opted_in from public.contact_consent c where c.profile_id = v_me and c.channel = 'sms'), false)));
end
$$;

-- VS-H4 -----------------------------------------------------------------------------------------------------------
create or replace function public.am_request_callback(p_date date, p_window text, p_note text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me    uuid := admin.am_vendor();
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_id    uuid;
begin
  if p_date is null or p_date < v_today or p_date > v_today + 30 then
    raise exception 'Choose a day in the next 30 days.' using errcode = '22023';
  end if;
  if p_window not in ('morning', 'afternoon', 'evening') then
    raise exception 'Choose morning, afternoon or evening.' using errcode = '22023';
  end if;
  if p_note is not null and char_length(p_note) > 280 then
    raise exception 'A note is up to 280 characters.' using errcode = '22023';
  end if;
  perform admin.am_lock(v_me);
  -- A request whose day has passed was missed; it no longer holds the seller's one open booking (VS-H4).
  update public.account_manager_callbacks c
     set status = 'missed', handled_at = now()
   where c.vendor_id = v_me and c.status = 'requested' and c.preferred_date < v_today;
  if exists (select 1 from public.account_manager_callbacks c where c.vendor_id = v_me and c.status = 'requested') then
    raise exception 'You already have a call booked. Cancel it to choose another time.' using errcode = 'P0001';
  end if;
  insert into public.account_manager_callbacks (vendor_id, preferred_date, time_window, note)
  values (v_me, p_date, p_window, nullif(btrim(coalesce(p_note, '')), ''))
  returning id into v_id;
  return v_id;
end
$$;

select pg_temp.patch('public.my_account_manager()',
  'select * into c from public.account_manager_callbacks x where x.vendor_id = v_me and x.status = ''requested'';',
  'select * into c from public.account_manager_callbacks x where x.vendor_id = v_me and x.status = ''requested''
     and x.preferred_date >= (now() at time zone ''Asia/Kolkata'')::date;  -- a passed day isn''t a booking (VS-H4)');

create or replace function public.admin_am_inbox_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := admin.am_staff();
begin
  -- What waits for the caller among the sellers they serve (admin.am_serves): messages the team hasn't read and
  -- open call requests. Cosora-Admin's sidebar shows it beside My vendors.
  return jsonb_build_object(
    'unread', (select count(*) from public.account_manager_threads t
                where t.last_vendor_at > coalesce(t.staff_read_at, '-infinity'::timestamptz)
                  and admin.am_serves(v_me, t.vendor_id)),
    'callbacks', (select count(*) from public.account_manager_callbacks c
                   where c.status = 'requested' and admin.am_serves(v_me, c.vendor_id)),
    'callbacks_due', (select count(*) from public.account_manager_callbacks c
                       where c.status = 'requested' and c.preferred_date <= (now() at time zone 'Asia/Kolkata')::date
                         and admin.am_serves(v_me, c.vendor_id)));
end
$$;
revoke all on function public.admin_am_inbox_status() from public, anon;
grant execute on function public.admin_am_inbox_status() to authenticated;

-- VS-H2 -----------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION admin.lead_alert_fanout(p_rfq uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  r        public.rfqs;
  cfg      admin.lead_alert_config;
  m        record;
  s        public.lead_alert_settings;
  v_plan   text[];
  v_now    text[];
  v_ext    text[];
  v_sent   text[];
  v_res    jsonb;
  v_held   text;
  v_id     uuid;
  v_cat    text;
  v_title  text;
  v_qty    text;
  v_clock  time := (now() at time zone 'Asia/Kolkata')::time;
  v_before integer;
  v_wait   text;
  v_open   boolean;
  n        integer := 0;
begin
  select * into r from public.rfqs where id = p_rfq;
  if not found or r.status::text <> 'active' or r.vendor_id is not null or r.removed_at is not null then
    return 0;
  end if;
  select * into cfg from admin.lead_alert_config;
  if r.created_at < now() - make_interval(hours => cfg.max_age_hours) then
    return 0;
  end if;
  -- One buyer's fan-outs run one at a time. The buyer's daily cap and a requirement's total
  -- count what earlier fan-outs wrote, so two running together would each find room: a
  -- buyer posting several requirements in the same instant would pass the cap with all of
  -- them. The lock is the buyer's own, so one account can't hold up anyone else's post. (The
  -- vendor's hourly cap is counted without a lock across buyers: fan-outs from different
  -- buyers that overlap can exceed it by as many as overlap.) The wait is bounded: a
  -- fan-out that can't start within three seconds raises, which its callers record and the
  -- daily run retries.
  v_wait := current_setting('lock_timeout');
  perform set_config('lock_timeout', '3s', true);
  perform pg_advisory_xact_lock(hashtextextended('cosora.lead_alert_fanout:' || r.buyer_id::text, 0));
  perform set_config('lock_timeout', v_wait, true);

  -- One buyer can't use alerts to reach vendors at will: past buyer_daily_cap requirements
  -- that raised alerts in 24 hours, the next ones tell nobody (they are still on Leads).
  if (select count(*) from admin.lead_alert_runs x join public.rfqs q on q.id = x.rfq_id
       where q.buyer_id = r.buyer_id and x.rfq_id <> p_rfq and x.alerted > 0 and x.ran_at > now() - interval '24 hours') >= cfg.buyer_daily_cap then
    insert into admin.lead_alert_runs (rfq_id, with_embedding, skipped) values (p_rfq, r.embedding is not null, 'buyer_cap')
    on conflict (rfq_id) do update set ran_at = now(), skipped = 'buyer_cap', error = null;
    return 0;
  end if;
  insert into admin.lead_alert_runs (rfq_id, with_embedding) values (p_rfq, r.embedding is not null)
  on conflict (rfq_id) do update
     set ran_at = now(), with_embedding = admin.lead_alert_runs.with_embedding or excluded.with_embedding, error = null;
  -- Both passes together tell at most max_vendors vendors.
  select count(*) into v_before from admin.lead_alerts a where a.rfq_id = p_rfq;

  select c.name into v_cat from public.categories c where c.id = r.category_id;
  v_title := admin.alert_text(coalesce(nullif(btrim(r.title), ''), r.product_name), 120);
  v_qty := case when r.quantity is not null and r.quantity > 0 then r.quantity::text else null end;
  -- "Others (custom)" is every seller's category (2026-10-17): asked once, not per listing.
  v_open := r.category_id is not null and public.rfq_category_is_open(r.category_id);

  -- Who may be told (VS-H2, 20261205150000). The pool is every seller with a paid plan who lists in the category, and
  -- the sellers whose catalogue is nearest the requirement (match_rfq_vendors, which stops at its limit). The places
  -- go to VIP first, then sellers their plan tells as it happens, then digest-only sellers (Mitra, 2026-12-05:
  -- "Instant first"); within each, the closest match with Standing as a small push, then the bigger plan. The pool is
  -- ranked on the cached plan and cut to max_vendors x 4 before the checks per seller, so a busy category costs no
  -- more than a quiet one; the checks then read the plan in force.
  for m in
    with listers as (
      select pr.vendor_id from public.products pr
       where pr.status = 'live' and pr.category_id = r.category_id
      union
      select pr.vendor_id from public.products pr
       where v_open and pr.status = 'live'
    ), cat as (
      select v.id as vendor_id,
             case when r.embedding is not null and v.catalog_embedding is not null
                  then (1 - (v.catalog_embedding operator(extensions.<=>) r.embedding))::double precision end as similarity
        from listers l
        join public.vendor_profiles v on v.id = l.vendor_id
        join public.vendor_subscriptions vs on vs.vendor_id = v.id and vs.status = 'active' and vs.plan_id <> 'free'
    ), pool as (
      select distinct on (u.vendor_id) u.vendor_id, u.similarity, u.category_match, u.score
        from (select c.vendor_id, c.similarity, true as category_match,
                     (0.7 * coalesce(c.similarity, 0) + 0.3)::double precision as score
                from cat c
              union all
              select x.vendor_id, x.similarity, x.category_match, x.score
                from public.match_rfq_vendors(p_rfq, cfg.max_vendors * 4) x) u
       order by u.vendor_id, u.category_match desc, u.score desc
    ), ranked as (
      -- Ranked on the subscription row's plan (cheap; the grace days keep it active); the plan in force is read below.
      select pool.*
        from pool
        join public.vendor_subscriptions vs on vs.vendor_id = pool.vendor_id and vs.status = 'active'
        join public.subscription_plans pl on pl.id = vs.plan_id
        left join admin.vendor_standing w on w.vendor_id = pool.vendor_id
       where (pool.category_match or coalesce(pool.similarity, 0) >= cfg.min_similarity)
         and jsonb_array_length(coalesce(pl.limits -> 'lead_alert_channels', '[]'::jsonb)) > 0
       order by coalesce((pl.limits ->> 'lead_alert_priority')::boolean, false) desc,
                exists (select 1 from jsonb_array_elements_text(pl.limits -> 'lead_alert_channels') ch where ch <> 'digest') desc,
                pool.score + 0.1 * coalesce(w.standing, 0.5) desc, pl.sort_order desc, pool.vendor_id
       limit cfg.max_vendors * 4
    )
    select x.vendor_id, x.category_match, x.score, e.plan_id, p.limits
      from ranked x
      cross join lateral admin.vendor_effective_plan(x.vendor_id, now()) e
      join public.subscription_plans p on p.id = e.plan_id
     where x.vendor_id <> r.buyer_id
       and not public.chat_blocked_between(x.vendor_id, r.buyer_id)
       and jsonb_array_length(coalesce(p.limits -> 'lead_alert_channels', '[]'::jsonb)) > 0
       and admin.feature_on_for('lead_alerts', x.vendor_id)
       and public.vendor_account_in_good_standing(x.vendor_id)
       and public.overseas_rfq_visible(r.overseas, r.overseas_vip_until, admin.vendor_overseas_tier(x.vendor_id))
     order by coalesce((p.limits ->> 'lead_alert_priority')::boolean, false) desc,
              exists (select 1 from jsonb_array_elements_text(p.limits -> 'lead_alert_channels') ch where ch <> 'digest') desc,
              x.score + 0.1 * public.vendor_standing(x.vendor_id) desc,  -- Standing, 20261115110000
              p.sort_order desc, x.vendor_id
  loop
    exit when v_before + n >= cfg.max_vendors;
    select * into s from public.lead_alert_settings ls where ls.vendor_id = m.vendor_id;
    -- 2026-10-17: a seller's own category filter doesn't skip "Others (custom)": it is meant for every seller.
    if s.category_ids is not null and not public.rfq_category_is_open(r.category_id)
       and (r.category_id is null or not (r.category_id = any (s.category_ids))) then
      continue;
    end if;

    v_plan := array(select jsonb_array_elements_text(m.limits -> 'lead_alert_channels'));
    v_now := array(select c from unnest(v_plan) c where c <> 'digest');
    v_held := null;
    if not coalesce(s.instant, true) then
      v_now := '{}'; v_held := 'off';
    elsif cardinality(v_now) = 0 then
      v_held := 'digest_only';
    elsif (select count(*) from admin.lead_alerts a
            where a.vendor_id = m.vendor_id and a.created_at > now() - interval '1 hour' and cardinality(a.channels) > 0) >= cfg.hourly_cap then
      v_now := '{}'; v_held := 'rate_limit';
    elsif s.quiet_start is not null and (
            (s.quiet_start <= s.quiet_end and v_clock >= s.quiet_start and v_clock < s.quiet_end)
            or (s.quiet_start > s.quiet_end and (v_clock >= s.quiet_start or v_clock < s.quiet_end))) then
      -- Quiet hours: the bell still rings; nothing is sent to a phone or inbox.
      v_now := array(select c from unnest(v_now) c where c = 'app'); v_held := 'quiet_hours';
    end if;

    v_id := null;
    insert into admin.lead_alerts (rfq_id, vendor_id, score, category_match, plan_id, held)
    values (p_rfq, m.vendor_id, m.score, m.category_match, m.plan_id, v_held)
    on conflict (rfq_id, vendor_id) do nothing
    returning id into v_id;
    if v_id is null then
      continue;   -- told on the first pass
    end if;
    n := n + 1;

    -- The row records what actually went out: the bell, and each channel a message was
    -- queued on (not one that is waiting for a template, a consent or an address).
    v_sent := '{}';
    if 'app' = any (v_now) then
      perform public.notify(m.vendor_id, 'lead_match', 'New requirement: ' || v_title,
        coalesce(v_cat || '. ', '') || coalesce('Quantity ' || v_qty || '. ', '') || 'Open your leads to send a quote.', null);
      v_sent := array['app'];
    end if;
    v_ext := array(select c from unnest(v_now) c where c <> 'app');
    if cardinality(v_ext) > 0 then
      -- The vendor's own name, Cosora's category and a number: nothing the buyer wrote.
      v_res := public.notify_deliver(m.vendor_id, 'lead_alert',
        jsonb_build_object(
          'name', (select coalesce(nullif(btrim(v.brand_name), ''), 'there') from public.vendor_profiles v where v.id = m.vendor_id),
          'category', coalesce(v_cat, 'Uncategorised'), 'quantity', coalesce(v_qty, 'not given')),
        'lead_alert:' || p_rfq || ':' || m.vendor_id, v_ext);
      v_sent := v_sent || array(select t.k from jsonb_each_text(coalesce(v_res -> 'channels', '{}'::jsonb)) as t(k, v)
                                 where t.v = 'queued' order by t.k);
    end if;
    if cardinality(v_sent) > 0 then
      update admin.lead_alerts set channels = v_sent where id = v_id;
    end if;
  end loop;
  if n > 0 then
    update admin.lead_alert_runs set alerted = alerted + n where rfq_id = p_rfq;
  end if;
  return n;
end
$function$;
revoke all on function admin.lead_alert_fanout(uuid) from public, anon, authenticated;

-- Self-check ------------------------------------------------------------------------------------------------------
do $check$
begin
  if position('now() - interval ''1 day''' in (select prosrc from pg_proc where oid = 'public.subscription_fulfil(text,text,text)'::regprocedure)) = 0
     or position('notification_channel_ready' in (select prosrc from pg_proc where oid = 'public.my_lead_alerts(integer)'::regprocedure)) = 0
     or position('preferred_date >=' in (select prosrc from pg_proc where oid = 'public.my_account_manager()'::regprocedure)) = 0
     or position('Instant first' in (select prosrc from pg_proc where oid = 'admin.lead_alert_fanout(uuid)'::regprocedure)) = 0 then
    raise exception 'subs_review_high: a patch is missing';
  end if;
  if has_function_privilege('anon', 'public.admin_am_inbox_status()', 'execute')
     or has_function_privilege('authenticated', 'admin.notification_channel_ready(text)', 'execute')
     or has_function_privilege('authenticated', 'admin.lead_alert_fanout(uuid)', 'execute') then
    raise exception 'subs_review_high: a grant is wider than intended';
  end if;
end
$check$;
