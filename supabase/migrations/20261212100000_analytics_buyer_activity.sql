-- Seller Analytics counts buyers, and its funnel counts what a seller could quote on (2026-12-12;
-- documentation/analytics-test-plan-2026-12-12.md, Mitra: "fix all the bugs discovered").
--
-- Found by the synthetic test suite (tests/local/analytics-synthetic.spec.ts):
--  · A seller opening their own listing or store was recorded as a visit, and their own searches and taps too: on the
--    synthetic seller, 10 product views for 9 by buyers, 9 visitors for 8, a "Direct" source and a place on the buyer
--    map that were the seller. log_engagement_event() now records nothing a seller does about their own business; the
--    readers (vendor_engagement_summary, vendor_buyer_geography, admin.engagement_rollup_day) leave out what was
--    recorded before. Nothing else reads a seller's own events: Cosora-Admin reads none of the seller-side buttons.
--  · The Lead to Order funnel read requirements through rfqs_select, which hides a requirement once it lapses (the
--    daily lapse job closes it 7 days after posting). So for 30 days, 90 days and a year it counted only the
--    requirements still open, and showed more quotes sent than requirements (3 requirements, 4 quotes on 90 days).
--    vendor_lead_funnel() returns, for the last 365 days, every requirement the seller could quote on when it was
--    posted: open ones (with the overseas rule as rfqs_select writes it) and ones sent to them, not their own, not
--    removed by moderation, not from a buyer either side blocked. Times and a direct flag only: no ids, titles or
--    buyers. One jsonb value, so PostgREST's 1,000-row cap can't cut it.
--
-- Patches by anchored text normalise CRLF first (claude.md, 2026-11-20), each anchor exactly once, re-runnable.

create or replace function pg_temp.patch_fn(p_fn regprocedure, p_old text, p_new text, p_tag text)
returns void language plpgsql as $$
declare d text := replace(pg_get_functiondef(p_fn), E'\r\n', E'\n');
begin
  if position(p_new in d) > 0 then return; end if;  -- already applied
  if (length(d) - length(replace(d, p_old, ''))) / length(p_old) <> 1 then
    raise exception '%: anchor not found exactly once in %', p_tag, p_fn;
  end if;
  execute replace(d, p_old, p_new);
end $$;

-- ── The logger: nothing a seller does about their own business ────────────────────────────────────────────────────
select pg_temp.patch_fn('public.log_engagement_event(text,uuid,uuid,uuid,text,text,text,text)'::regprocedure,
'  if not exists (select 1 from public.vendor_profiles vp where vp.id = v_vendor) then
    return;
  end if;
',
'  if not exists (select 1 from public.vendor_profiles vp where vp.id = v_vendor) then
    return;
  end if;

  -- A seller looking at their own listings or store, searching for them or pressing their own buttons is not buyer
  -- engagement (2026-12-12, analytics test plan): it was counted as views, visitors and a place on the buyer map.
  if auth.uid() = v_vendor then
    return;
  end if;
',
'logger: own activity');

-- ── The readers: leave out what was recorded before ─────────────────────────────────────────────────────────────
select pg_temp.patch_fn('public.vendor_engagement_summary(integer)'::regprocedure,
'     where e.vendor_id = v_uid and e.created_at >= v_raw_start
',
'     where e.vendor_id = v_uid and e.created_at >= v_raw_start
       and e.viewer_id is distinct from v_uid  -- the seller''s own activity (2026-12-12)
',
'summary: own activity');

select pg_temp.patch_fn('public.vendor_buyer_geography(uuid,integer)'::regprocedure,
'    where e.vendor_id = vid
      and e.created_at > cutoff
',
'    where e.vendor_id = vid
      and e.created_at > cutoff
      and e.viewer_id is distinct from vid  -- the seller''s own visits (2026-12-12)
',
'geography: own activity');

select pg_temp.patch_fn('admin.engagement_rollup_day(date)'::regprocedure,
'     where e.created_at >= v_from and e.created_at < v_to and e.vendor_id is not null
  ), shown as (',
'     where e.created_at >= v_from and e.created_at < v_to and e.vendor_id is not null
       and e.viewer_id is distinct from e.vendor_id  -- the seller''s own activity (2026-12-12)
  ), shown as (',
'rollup: own activity');

select pg_temp.patch_fn('admin.engagement_rollup_day(date)'::regprocedure,
'     and e.vendor_id is not null and e.event_type = ''product_view''
',
'     and e.vendor_id is not null and e.event_type = ''product_view''
     and e.viewer_id is distinct from e.vendor_id
',
'rollup reach: own activity');

-- ── The funnel's first stage ─────────────────────────────────────────────────────────────────────────────────────
create or replace function public.vendor_lead_funnel()
returns jsonb
language sql
stable
security definer
set search_path to ''
as $$
  -- [[epoch seconds, sent to me], …] for the last 365 days, oldest first.
  with me as (select (select auth.uid()) as uid, (select public.my_overseas_tier()) as tier,
                     (select public.my_block_peers())::uuid[] as blocked,
                     (select public.my_quoted_rfq_ids())::uuid[] as quoted)
  select coalesce(jsonb_agg(jsonb_build_array(floor(extract(epoch from r.created_at))::bigint, r.vendor_id is not null)
                            order by r.created_at), '[]'::jsonb)
    from public.rfqs r, me
   where me.uid is not null
     and r.created_at >= now() - interval '365 days'
     and r.buyer_id <> me.uid
     and r.removed_at is null
     and not coalesce(r.buyer_id = any (me.blocked), false)
     and (r.vendor_id = me.uid
          or (r.vendor_id is null
              and (not r.overseas or me.tier = 'vip'
                   or (me.tier = 'gold' and (r.overseas_vip_until is null or now() >= r.overseas_vip_until))
                   or r.id = any (me.quoted))))
$$;
revoke all on function public.vendor_lead_funnel() from public, anon;
grant execute on function public.vendor_lead_funnel() to authenticated;
comment on function public.vendor_lead_funnel() is
  'Seller Analytics'' Lead to Order: [epoch, sent to me] for each requirement the caller could quote on when it was posted, last 365 days (2026-12-12).';

-- ── Self-check ───────────────────────────────────────────────────────────────────────────────────────────────────
do $$
begin
  if position('if auth.uid() = v_vendor then' in pg_get_functiondef('public.log_engagement_event(text,uuid,uuid,uuid,text,text,text,text)'::regprocedure)) = 0
     or position('e.viewer_id is distinct from v_uid' in pg_get_functiondef('public.vendor_engagement_summary(integer)'::regprocedure)) = 0
     or position('e.viewer_id is distinct from vid' in pg_get_functiondef('public.vendor_buyer_geography(uuid,integer)'::regprocedure)) = 0
     or (length(pg_get_functiondef('admin.engagement_rollup_day(date)'::regprocedure))
         - length(replace(pg_get_functiondef('admin.engagement_rollup_day(date)'::regprocedure), 'e.viewer_id is distinct from e.vendor_id', '')))
        / length('e.viewer_id is distinct from e.vendor_id') <> 2 then
    raise exception 'analytics buyer-activity self-check: a patch is missing';
  end if;
  if has_function_privilege('anon', 'public.vendor_lead_funnel()', 'execute')
     or not has_function_privilege('authenticated', 'public.vendor_lead_funnel()', 'execute') then
    raise exception 'analytics buyer-activity self-check: vendor_lead_funnel grants';
  end if;
end $$;
