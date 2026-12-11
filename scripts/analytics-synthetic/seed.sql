-- Synthetic data for the Seller Analytics test suite (documentation/analytics-test-plan-2026-12-12.md).
-- LOCAL STACK ONLY. Run by tests/local/analytics-synthetic.spec.ts, which sets these psql variables first:
--   :'vendor' (the synthetic seller), :'b1' … :'b6' (synthetic buyers), :'cat_a', :'cat_b' (two category ids).
-- Every id below is derived from the seller's id, so scripts/analytics-synthetic/cleanup.sql finds it all.
-- Dates are fixed India days back from today, never on a window's edge: day 0 is a few minutes ago, day k (k >= 1)
-- is noon India time k days ago. Triggers are off while seeding (session_replication_role = replica): this is a
-- fixture, written as the rows would stand, not through the app's write paths.

set session_replication_role = replica;

create or replace function pg_temp.d(k int) returns timestamptz language sql stable as $$
  select case when k = 0 then now() - interval '3 minutes'
              else (((now() at time zone 'Asia/Kolkata')::date - k) + time '12:00') at time zone 'Asia/Kolkata' end
$$;
create or replace function pg_temp.id(v text, tag text) returns uuid language sql immutable as $$
  select md5(v || ':' || tag)::uuid
$$;

-- ── The seller ─────────────────────────────────────────────────────────────
insert into public.vendor_profiles (id, brand_name, city, state, country, country_code, business_type, onboarding_complete)
values (:'vendor', 'Synthetic Analytics Textiles', 'Surat', 'Gujarat', 'India', 'IN', 'Manufacturer', true)
on conflict (id) do update set brand_name = excluded.brand_name, city = excluded.city, state = excluded.state,
  onboarding_complete = true;

-- ── Buyers: saved cities (geography) ───────────────────────────────────────
insert into public.buyer_profiles (id, display_name, city, state, country, country_code)
values (:'b1', 'Synth Buyer 1', 'Surat', 'Gujarat', 'India', 'IN'),
       (:'b2', 'Synth Buyer 2', 'Surat', 'Gujarat', 'India', 'IN'),
       (:'b3', 'Synth Buyer 3', 'Surat', 'Gujarat', 'India', 'IN'),
       (:'b4', 'Synth Buyer 4', 'Mumbai', 'Maharashtra', 'India', 'IN'),
       (:'b5', 'Synth Buyer 5', 'Mumbai', 'Maharashtra', 'India', 'IN'),
       (:'b6', 'Synth Buyer 6', 'Delhi', 'Delhi', 'India', 'IN')
on conflict (id) do update set city = excluded.city, state = excluded.state;

-- ── Listings: 3 live, 1 in review, 1 paused. Lifetime views 245, enquiries 14. ──
insert into public.products (id, vendor_id, name, status, category_id, category_name, views_count, enquiries_count,
                             price_value, unit, created_at, paused_at, paused_from)
values (pg_temp.id(:'vendor', 'p1'), :'vendor', 'SYN Cotton Kurta', 'live', :'cat_a', 'Kurtas', 120, 9, 450, 'piece', pg_temp.d(90), null, null),
       (pg_temp.id(:'vendor', 'p2'), :'vendor', 'SYN Silk Saree With A Deliberately Long Name For Narrow Screens', 'live', :'cat_b', 'Sarees', 80, 4, 2400, 'piece', pg_temp.d(90), null, null),
       (pg_temp.id(:'vendor', 'p3'), :'vendor', 'SYN Denim Jacket', 'live', :'cat_a', 'Kurtas', 40, 1, 1200, 'piece', pg_temp.d(90), null, null),
       (pg_temp.id(:'vendor', 'p4'), :'vendor', 'SYN Linen Shirt', 'under_review', :'cat_a', 'Kurtas', 0, 0, 800, 'piece', pg_temp.d(5), null, null),
       (pg_temp.id(:'vendor', 'p5'), :'vendor', 'SYN Wool Shawl', 'paused', :'cat_b', 'Sarees', 5, 0, 1500, 'piece', pg_temp.d(90), now(), 'live')
on conflict (id) do nothing;

-- ── Visit-level events ─────────────────────────────────────────────────────
-- e(k, type, viewer, session, product tag, source, query, cta)
create or replace function pg_temp.e(k int, t text, viewer uuid, sess text, ptag text, src text, q text, cta text, vend uuid)
returns void language sql as $$
  insert into public.engagement_events (event_type, vendor_id, product_id, viewer_id, session_id, source, query_text, cta_name, created_at)
  values (t, vend, case when ptag is null then null else pg_temp.id(vend::text, ptag) end, viewer, sess, src, q, cta, pg_temp.d(k))
$$;

-- product views (13 by buyers in 90 days: 9 in the last 7 days)
select pg_temp.e(0, 'product_view', :'b1', null, 'p1', 'organic_search', null, null, :'vendor');
select pg_temp.e(0, 'product_view', :'b2', null, 'p1', 'organic_search', null, null, :'vendor');
select pg_temp.e(0, 'product_view', :'b3', null, 'p2', 'direct', null, null, :'vendor');
select pg_temp.e(0, 'product_view', null, 'synth-s1', 'p1', 'category_browse', null, null, :'vendor');
select pg_temp.e(2, 'product_view', :'b1', null, 'p2', 'ad', null, null, :'vendor');
select pg_temp.e(2, 'product_view', :'b4', null, 'p3', 'recommendation', null, null, :'vendor');
select pg_temp.e(5, 'product_view', :'b5', null, 'p1', 'organic_search', null, null, :'vendor');
select pg_temp.e(5, 'product_view', null, 'synth-s2', 'p2', 'direct', null, null, :'vendor');
select pg_temp.e(5, 'product_view', null, null, 'p2', 'direct', null, null, :'vendor');
select pg_temp.e(20, 'product_view', :'b6', null, 'p1', 'external', null, null, :'vendor');
select pg_temp.e(20, 'product_view', :'b2', null, 'p2', 'organic_search', null, null, :'vendor');
select pg_temp.e(60, 'product_view', :'b3', null, 'p1', 'direct', null, null, :'vendor');
select pg_temp.e(60, 'product_view', :'b4', null, 'p2', 'direct', null, null, :'vendor');
-- store visits
select pg_temp.e(1, 'profile_view', :'b1', null, null, 'ad', null, null, :'vendor');
select pg_temp.e(1, 'profile_view', :'b2', null, null, 'direct', null, null, :'vendor');
select pg_temp.e(25, 'profile_view', :'b3', null, null, 'ad', null, null, :'vendor');
-- ads
select pg_temp.e(0, 'ad_click', :'b1', null, null, 'ad', null, null, :'vendor');
select pg_temp.e(3, 'ad_click', :'b2', null, null, 'ad', null, null, :'vendor');
select pg_temp.e(0, 'ad_impression', :'b1', null, null, 'ad', null, null, :'vendor');
select pg_temp.e(0, 'ad_impression', :'b2', null, null, 'ad', null, null, :'vendor');
-- searches: "cotton kurta" by 3 buyers (shown), "silk saree" by 2 (hidden), one signed out (hidden)
select pg_temp.e(1, 'search_impression', :'b1', null, null, null, 'Cotton  Kurta', null, :'vendor');
select pg_temp.e(1, 'search_impression', :'b2', null, null, null, 'cotton kurta', null, :'vendor');
select pg_temp.e(1, 'search_impression', :'b3', null, null, null, 'cotton kurta', null, :'vendor');
select pg_temp.e(1, 'search_click', :'b1', null, 'p1', 'organic_search', 'cotton kurta', null, :'vendor');
select pg_temp.e(4, 'search_impression', :'b1', null, null, null, 'silk saree', null, :'vendor');
select pg_temp.e(4, 'search_impression', :'b2', null, null, null, 'silk saree', null, :'vendor');
select pg_temp.e(4, 'search_impression', null, 'synth-s3', null, null, 'rare term', null, :'vendor');
-- buttons buyers tapped
select pg_temp.e(0, 'cta_click', :'b1', null, 'p1', null, null, 'message', :'vendor');
select pg_temp.e(3, 'cta_click', :'b2', null, 'p2', null, null, 'message', :'vendor');
select pg_temp.e(2, 'cta_click', :'b3', null, 'p1', null, null, 'view_reviews', :'vendor');
-- the seller's own activity: none of it is buyer engagement
select pg_temp.e(0, 'product_view', :'vendor', null, 'p1', 'direct', null, null, :'vendor');
select pg_temp.e(0, 'profile_view', :'vendor', null, null, 'direct', null, null, :'vendor');
select pg_temp.e(0, 'cta_click', :'vendor', null, null, null, null, 'promote_product', :'vendor');
select pg_temp.e(1, 'search_impression', :'vendor', null, null, null, 'cotton kurta', null, :'vendor');

-- daily totals beyond the 90 raw days (the 1-year window): 5 + 5 views, 3 + 3 visitors
insert into admin.engagement_daily (vendor_id, day, event_type, source, cta_name, term, events, signed_out_events)
values (:'vendor', (now() at time zone 'Asia/Kolkata')::date - 100, 'product_view', 'direct', '', '', 5, 1),
       (:'vendor', (now() at time zone 'Asia/Kolkata')::date - 200, 'product_view', 'organic_search', '', '', 5, 0)
on conflict do nothing;
insert into admin.engagement_daily_reach (vendor_id, day, product_view_visitors)
values (:'vendor', (now() at time zone 'Asia/Kolkata')::date - 100, 3),
       (:'vendor', (now() at time zone 'Asia/Kolkata')::date - 200, 3)
on conflict do nothing;

-- ── Chats: answered in 2 h, answered in 40 h, unanswered 30 h, unanswered 2 h ──
insert into public.conversations (id, user_a, user_b, created_at, status)
select pg_temp.id(:'vendor', 'c' || n), least(:'vendor'::uuid, b), greatest(:'vendor'::uuid, b), now() - interval '5 days', 'active'
  from (values (1, :'b1'::uuid), (2, :'b2'::uuid), (3, :'b3'::uuid), (4, :'b4'::uuid)) x(n, b)
on conflict (id) do nothing;
insert into public.messages (conversation_id, sender_id, body, kind, created_at)
values (pg_temp.id(:'vendor', 'c1'), :'b1', 'Synthetic question 1', 'text', now() - interval '50 hours'),
       (pg_temp.id(:'vendor', 'c1'), :'vendor', 'Synthetic answer 1', 'text', now() - interval '48 hours'),
       (pg_temp.id(:'vendor', 'c2'), :'b2', 'Synthetic question 2', 'text', now() - interval '100 hours'),
       (pg_temp.id(:'vendor', 'c2'), :'vendor', 'Synthetic answer 2', 'text', now() - interval '60 hours'),
       (pg_temp.id(:'vendor', 'c3'), :'b3', 'Synthetic question 3', 'text', now() - interval '30 hours'),
       (pg_temp.id(:'vendor', 'c4'), :'b4', 'Synthetic question 4', 'text', now() - interval '2 hours');

-- ── Requirements and quotes (funnel, order value) ─────────────────────────
-- r1 open day 1 qty 100 → q1 accepted ₹250 (₹25,000); r2 sent to the seller day 3 qty 50 → q2 pending;
-- r3 open day 10 no qty → q3 accepted ₹300 (unpriced); r4 open day 40 qty 20 → q4 accepted ₹1,000 (₹20,000);
-- r5 open day 2, not quoted. Each takes quotes for 7 days from posting, as trg_rfqs_deadline sets; r3 and r4 are past
-- it, so they are closed and lapsed, as the daily lapse job leaves them (and as rfqs_select then hides them).
insert into public.rfqs (id, buyer_id, title, quantity, status, vendor_id, created_at, expires_at, attributes)
values (pg_temp.id(:'vendor', 'r1'), :'b1', 'SYN need cotton kurtas', 100, 'active', null, pg_temp.d(1), pg_temp.d(1) + interval '7 days', '{}'),
       (pg_temp.id(:'vendor', 'r2'), :'b2', 'SYN request to this seller', 50, 'active', :'vendor', pg_temp.d(3), pg_temp.d(3) + interval '7 days', '{}'),
       (pg_temp.id(:'vendor', 'r3'), :'b3', 'SYN no quantity given', null, 'closed', null, pg_temp.d(10), pg_temp.d(10) + interval '7 days', '{}'),
       (pg_temp.id(:'vendor', 'r4'), :'b4', 'SYN older requirement', 20, 'closed', null, pg_temp.d(40), pg_temp.d(40) + interval '7 days', '{}'),
       (pg_temp.id(:'vendor', 'r5'), :'b5', 'SYN not quoted', 10, 'active', null, pg_temp.d(2), pg_temp.d(2) + interval '7 days', '{}')
on conflict (id) do nothing;
update public.rfqs set lapsed_at = expires_at where id in (pg_temp.id(:'vendor', 'r3'), pg_temp.id(:'vendor', 'r4'));
insert into public.quotes (id, rfq_id, vendor_id, price_per_unit, status, created_at)
values (pg_temp.id(:'vendor', 'q1'), pg_temp.id(:'vendor', 'r1'), :'vendor', 250, 'accepted', pg_temp.d(1)),
       (pg_temp.id(:'vendor', 'q2'), pg_temp.id(:'vendor', 'r2'), :'vendor', 400, 'pending', pg_temp.d(3)),
       (pg_temp.id(:'vendor', 'q3'), pg_temp.id(:'vendor', 'r3'), :'vendor', 300, 'accepted', pg_temp.d(10)),
       (pg_temp.id(:'vendor', 'q4'), pg_temp.id(:'vendor', 'r4'), :'vendor', 1000, 'accepted', pg_temp.d(40))
on conflict (id) do nothing;

-- ── Calls: 3 in the last 7 days, 2 in the 7 before ─────────────────────────
insert into public.calls (id, buyer_id, vendor_id, direction, product_context, created_at)
values (pg_temp.id(:'vendor', 'k1'), :'b1', :'vendor', 'outgoing', 'SYN Cotton Kurta', pg_temp.d(0)),
       (pg_temp.id(:'vendor', 'k2'), :'b2', :'vendor', 'outgoing', 'SYN Cotton Kurta', pg_temp.d(3)),
       (pg_temp.id(:'vendor', 'k3'), :'b3', :'vendor', 'outgoing', null, pg_temp.d(5)),
       (pg_temp.id(:'vendor', 'k4'), :'b4', :'vendor', 'outgoing', 'SYN Silk Saree', pg_temp.d(10)),
       (pg_temp.id(:'vendor', 'k5'), :'b1', :'vendor', 'outgoing', 'SYN Silk Saree', pg_temp.d(12))
on conflict (id) do nothing;

-- ── Reviews: store 5, 4 (this week), 3 (the week before); listings p1 5 + 5, p2 3 ──
insert into public.reviews (id, vendor_id, buyer_id, rating, body, reviewer_name, created_at)
values (pg_temp.id(:'vendor', 'v1'), :'vendor', :'b1', 5, 'Synthetic review', 'Synth Buyer 1', pg_temp.d(2)),
       (pg_temp.id(:'vendor', 'v2'), :'vendor', :'b2', 4, 'Synthetic review', 'Synth Buyer 2', pg_temp.d(3)),
       (pg_temp.id(:'vendor', 'v3'), :'vendor', :'b3', 3, 'Synthetic review', 'Synth Buyer 3', pg_temp.d(10))
on conflict (id) do nothing;
insert into public.product_reviews (id, product_id, buyer_id, rating, body, reviewer_name, created_at)
values (pg_temp.id(:'vendor', 'w1'), pg_temp.id(:'vendor', 'p1'), :'b1', 5, 'Synthetic', 'Synth Buyer 1', pg_temp.d(2)),
       (pg_temp.id(:'vendor', 'w2'), pg_temp.id(:'vendor', 'p1'), :'b2', 5, 'Synthetic', 'Synth Buyer 2', pg_temp.d(3)),
       (pg_temp.id(:'vendor', 'w3'), pg_temp.id(:'vendor', 'p2'), :'b3', 3, 'Synthetic', 'Synth Buyer 3', pg_temp.d(4))
on conflict (id) do nothing;
update public.vendor_profiles set reviews_count = 3, rating_avg = 4.0 where id = :'vendor';

-- ── Ads: a1 (p1) live since day 4 with ₹1,500 paid for it; a2 (p2) ended; ₹600 paid with no listing ──
insert into public.advertisements (id, vendor_id, product_id, title, placement, status, impressions, clicks,
                                   starts_at, ends_at, created_at)
values (pg_temp.id(:'vendor', 'a1'), :'vendor', pg_temp.id(:'vendor', 'p1'), 'SYN Kurta Spotlight', 'openListing', 'active', 500, 25,
        pg_temp.d(4), now() + interval '10 days', pg_temp.d(4)),
       (pg_temp.id(:'vendor', 'a2'), :'vendor', pg_temp.id(:'vendor', 'p2'), 'SYN Saree Store Push', 'storePromotion', 'expired', 1200, 40,
        pg_temp.d(60), pg_temp.d(45), pg_temp.d(60))
on conflict (id) do nothing;
insert into public.ad_orders (order_id, vendor_id, spec, amount, status, created_at, paid_at, payment_mode)
values ('synth_' || left(:'vendor', 8) || '_1', :'vendor',
        jsonb_build_object('items', jsonb_build_array(jsonb_build_object('productId', pg_temp.id(:'vendor', 'p1')))),
        150000, 'paid', pg_temp.d(4), pg_temp.d(4), 'test'),
       ('synth_' || left(:'vendor', 8) || '_2', :'vendor', '{}'::jsonb, 60000, 'paid', pg_temp.d(30), pg_temp.d(30), 'test')
on conflict (order_id) do nothing;

set session_replication_role = origin;
