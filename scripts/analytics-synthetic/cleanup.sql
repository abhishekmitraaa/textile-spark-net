-- Removes every row the Seller Analytics test suite made (documentation/analytics-test-plan-2026-12-12.md).
-- LOCAL STACK ONLY. Finds the synthetic accounts by their e-mail (analytics-synth-*@cosora.test), so it needs no
-- variables and is safe to run again.
-- The fixture's own rows go with triggers off (guards that refuse a browser's delete, such as the review aggregate,
-- would otherwise stop a fixture's removal); the accounts go last with triggers on, so the database's own cascades
-- remove anything a test wrote through the app (notifications, reads, follows…).

begin;
create temp table synth on commit drop as
  select id from auth.users where email like 'analytics-synth-%@cosora.test';

set local session_replication_role = replica;
delete from public.engagement_events where vendor_id in (select id from synth) or viewer_id in (select id from synth);
delete from admin.engagement_daily where vendor_id in (select id from synth);
delete from admin.engagement_daily_reach where vendor_id in (select id from synth);
delete from public.messages where conversation_id in
  (select id from public.conversations where user_a in (select id from synth) or user_b in (select id from synth));
delete from public.conversations where user_a in (select id from synth) or user_b in (select id from synth);
delete from public.quotes where vendor_id in (select id from synth)
   or rfq_id in (select id from public.rfqs where buyer_id in (select id from synth));
delete from public.rfqs where buyer_id in (select id from synth) or vendor_id in (select id from synth);
delete from public.calls where vendor_id in (select id from synth) or buyer_id in (select id from synth);
delete from public.reviews where vendor_id in (select id from synth) or buyer_id in (select id from synth);
delete from public.product_reviews where buyer_id in (select id from synth)
   or product_id in (select id from public.products where vendor_id in (select id from synth));
delete from public.ad_orders where vendor_id in (select id from synth);
delete from public.advertisements where vendor_id in (select id from synth);
delete from public.products where vendor_id in (select id from synth);
delete from public.buyer_profiles where id in (select id from synth);
delete from public.vendor_profiles where id in (select id from synth);

set local session_replication_role = origin;
delete from auth.users where id in (select id from synth);

select 'left: ' || (select count(*) from auth.users where email like 'analytics-synth-%@cosora.test')
  || ' accounts, ' || (select count(*) from public.products where name like 'SYN %') || ' SYN listings, '
  || (select count(*) from public.engagement_events e where not exists (select 1 from public.vendor_profiles v where v.id = e.vendor_id))
  || ' orphan events';
commit;
