-- ─────────────────────────────────────────────────────────────────────────────
-- Buyer activity notices and notification audiences: SQL harness (buyer-five fixes, 2026-12-02, problem 1).
-- Migrations 20261202120000_notification_audience.sql and 20261202120100_buyer_activity_notices.sql.
--
-- LOCAL STACK ONLY. Everything runs in one transaction that is rolled back at the end.
--   docker exec -i supabase_db_localstack psql -U postgres -v ON_ERROR_STOP=1 < scripts/buyer-five/notifications_harness.sql
--
-- Uses the local stack's fixed accounts: buyer 1111…, seller 2222… (registered, "Local Textiles"), and a buyer with
-- no follows of its own (extra1, 02d5183b…) for the digest. Prints "ok" per check and raises on the first failure.
-- ─────────────────────────────────────────────────────────────────────────────
\set QUIET on
begin;

create temporary table h_ids (k text primary key, v uuid);
insert into h_ids values
  ('buyer',  '11111111-1111-1111-1111-111111111111'),
  ('seller', '22222222-2222-2222-2222-222222222222'),
  ('follower', '02d5183b-f984-4ca9-a7cb-684564e37789');

create or replace function pg_temp.ok(p_cond boolean, p_label text) returns void language plpgsql as $$
begin
  if not coalesce(p_cond, false) then
    raise exception 'FAIL: %', p_label;
  end if;
  raise notice 'ok  %', p_label;
end $$;
create or replace function pg_temp.id(p_k text) returns uuid language sql as $$ select v from h_ids where k = p_k $$;

-- The switch: on for the two buyers only.
update public.feature_flags
   set allow_profile_ids = array[pg_temp.id('buyer'), pg_temp.id('follower')], enabled = false
 where key = 'buyer_activity_notices';
-- A clean slate for the fixed seller and buyer pair, so earlier runs' rows don't count against the cap.
delete from public.notifications where profile_id in (pg_temp.id('buyer'), pg_temp.id('follower'));
update public.chat_blocks set unblocked_at = now()
 where unblocked_at is null
   and (blocker_id in (pg_temp.id('buyer'), pg_temp.id('seller'), pg_temp.id('follower'))
     or blocked_id in (pg_temp.id('buyer'), pg_temp.id('seller'), pg_temp.id('follower')));

-- ── 1. Audience ──────────────────────────────────────────────────────────────
select pg_temp.ok(not exists (select 1 from public.notifications where audience is null), 'every row has an audience');
select pg_temp.ok(not exists (select 1 from public.notifications
                               where audience in ('buyer', 'account')
                                 and (kind like 'ad\_%' or kind like 'kyc\_%' or kind like 'plan\_%'
                                   or kind in ('lead_match', 'listings_paused', 'billing_incident', 'system'))),
                  'a buyer-side read (buyer + account) holds no seller or staff kind');
select pg_temp.ok(not exists (select 1 from public.notifications
                               where audience in ('seller', 'account') and kind in ('rfq_review', 'billing_incident', 'system')),
                  'a seller-side read (seller + account) holds no buyer or staff kind');
select pg_temp.ok((select bool_and(audience = 'staff') from public.notifications where kind in ('billing_incident', 'system'))
                  is not false, 'staff alerts (billing_incident, system) are audience staff');
do $$ begin
  perform public.notify(pg_temp.id('buyer'), 'kyc_approved', 'Harness KYC', null, null);
  perform public.notify(pg_temp.id('buyer'), 'rfq_review', 'Harness RFQ review', null, null);
  perform public.notify(pg_temp.id('buyer'), 'support_reply', 'Harness support', null, null);
  perform public.notify(pg_temp.id('buyer'), 'billing_incident', 'Harness incident', null, null);
end $$;
select pg_temp.ok((select string_agg(kind || '=' || audience, ',' order by kind) from public.notifications
                    where profile_id = pg_temp.id('buyer') and title like 'Harness %')
                  = 'billing_incident=staff,kyc_approved=seller,rfq_review=buyer,support_reply=account',
                  'notify() rows get their audience from the trigger');
delete from public.notifications where profile_id = pg_temp.id('buyer') and title like 'Harness %';

-- ── 2. Quotes ────────────────────────────────────────────────────────────────
insert into public.rfqs (buyer_id, title, status, quantity) values (pg_temp.id('buyer'), 'Harness cotton poplin', 'active', 500);
insert into h_ids select 'rfq', id from public.rfqs where buyer_id = pg_temp.id('buyer') and title = 'Harness cotton poplin';
insert into public.quotes (rfq_id, vendor_id, price_per_unit, moq) values (pg_temp.id('rfq'), pg_temp.id('seller'), 100, 50);
insert into h_ids select 'quote', id from public.quotes where rfq_id = pg_temp.id('rfq') and vendor_id = pg_temp.id('seller');

select pg_temp.ok((select count(*) from public.notifications where profile_id = pg_temp.id('buyer') and kind = 'quote_received') = 1,
                  'a quote gives the buyer one notice');
select pg_temp.ok((select audience = 'buyer' and actor_id = pg_temp.id('seller')
                          and link = '/requirement/my-quotes?view=received&rfq=' || pg_temp.id('rfq')::text
                          and body = 'Local Textiles · Harness cotton poplin'
                          and title = 'New quote on your requirement'
                     from public.notifications where profile_id = pg_temp.id('buyer') and kind = 'quote_received'),
                  'the quote notice: audience, actor, deep link, brand and requirement title, no price');
update public.quotes set price_per_unit = 95 where id = pg_temp.id('quote');
update public.quotes set price_per_unit = 90 where id = pg_temp.id('quote');
update public.quotes set moq = 40 where id = pg_temp.id('quote');
select pg_temp.ok((select count(*) from public.notifications where profile_id = pg_temp.id('buyer')
                     and dedupe_key = 'quote:' || pg_temp.id('rfq') || ':' || pg_temp.id('seller')) = 1
                  and (select kind from public.notifications where profile_id = pg_temp.id('buyer')
                         and dedupe_key = 'quote:' || pg_temp.id('rfq') || ':' || pg_temp.id('seller') and not read) = 'quote_revised',
                  'three revisions leave one unread notice, now "updated"');
update public.notifications set read = true where profile_id = pg_temp.id('buyer') and kind like 'quote\_%';
update public.quotes set status = 'accepted' where id = pg_temp.id('quote');
select pg_temp.ok((select count(*) from public.notifications where profile_id = pg_temp.id('buyer') and kind like 'quote\_%' and not read) = 0,
                  'the buyer accepting the quote tells the buyer nothing');
update public.quotes set updated_at = now() where id = pg_temp.id('quote');
select pg_temp.ok((select count(*) from public.notifications where profile_id = pg_temp.id('buyer') and kind like 'quote\_%') = 1,
                  'an update that changes no terms writes nothing');

-- ── 3. Blocks, self, deleted accounts, the cap ───────────────────────────────
insert into public.chat_blocks (blocker_id, blocked_id) values (pg_temp.id('buyer'), pg_temp.id('seller'));
select admin.notify_activity(pg_temp.id('buyer'), 'quote_received', 'Blocked', 'x', '/', pg_temp.id('seller'), 'h:block');
select pg_temp.ok(not exists (select 1 from public.notifications where dedupe_key = 'h:block'), 'a blocked pair gets no notice');
update public.chat_blocks set unblocked_at = now() where blocker_id = pg_temp.id('buyer') and blocked_id = pg_temp.id('seller') and unblocked_at is null;
select admin.notify_activity(pg_temp.id('buyer'), 'quote_received', 'Self', 'x', '/', pg_temp.id('buyer'), 'h:self');
select pg_temp.ok(not exists (select 1 from public.notifications where dedupe_key = 'h:self'), 'nobody is told about their own action');
select admin.notify_activity(pg_temp.id('seller'), 'quote_received', 'Off', 'x', '/', pg_temp.id('buyer'), 'h:off');
select pg_temp.ok(not exists (select 1 from public.notifications where dedupe_key = 'h:off'), 'a recipient the switch doesn''t list gets nothing');
do $$ begin
  for i in 1..25 loop
    perform admin.notify_activity(pg_temp.id('buyer'), 'chat_message', 'Cap', 'x', '/', pg_temp.id('seller'), 'h:cap:' || i);
  end loop;
end $$;
select pg_temp.ok((select count(*) from public.notifications where profile_id = pg_temp.id('buyer') and actor_id = pg_temp.id('seller')
                     and created_at > now() - interval '24 hours') = 20,
                  'at most 20 new rows per sender and recipient a day');
select admin.notify_activity(pg_temp.id('buyer'), 'quote_revised', 'Cap bump', 'x', '/', pg_temp.id('seller'), 'h:cap:3');
select pg_temp.ok((select title from public.notifications where profile_id = pg_temp.id('buyer') and dedupe_key = 'h:cap:3') = 'Cap bump',
                  'bumping an open notice is not capped');
select admin.notify_activity(pg_temp.id('buyer'), 'chat_message', 'Link', 'call 98765 43210 or see evil.com/pay', '/', null, 'h:text');
select pg_temp.ok((select body from public.notifications where dedupe_key = 'h:text') = 'call or see',
                  'the body goes through alert_text (no number, no link)');
delete from public.notifications where profile_id = pg_temp.id('buyer') and dedupe_key like 'h:%';

-- ── 4. Messages ──────────────────────────────────────────────────────────────
insert into h_ids select 'conv', c.id from public.conversations c
 where pg_temp.id('buyer') in (c.user_a, c.user_b) and pg_temp.id('seller') in (c.user_a, c.user_b) limit 1;
update public.conversations set status = 'active' where id = pg_temp.id('conv');
delete from public.notifications where profile_id = pg_temp.id('buyer');
do $$ begin
  for i in 1..50 loop
    insert into public.messages (conversation_id, sender_id, body, kind) values (pg_temp.id('conv'), pg_temp.id('seller'), 'hello there ' || i, 'text');
  end loop;
end $$;
select pg_temp.ok((select count(*) from public.notifications where profile_id = pg_temp.id('buyer') and kind = 'chat_message') = 1,
                  '50 messages from a seller give one notice');
select pg_temp.ok((select link = '/chats/' || pg_temp.id('seller')::text and body = 'Local Textiles' and conversation_id is null
                     from public.notifications where profile_id = pg_temp.id('buyer') and kind = 'chat_message'),
                  'the message notice links to the chat and carries the brand, never the message');
insert into public.messages (conversation_id, sender_id, body, kind) values (pg_temp.id('conv'), pg_temp.id('buyer'), 'reply', 'text');
select pg_temp.ok(not exists (select 1 from public.notifications where profile_id = pg_temp.id('seller') and kind = 'chat_message'),
                  'a buyer''s message tells the seller nothing (not in this release)');
-- The buyer opens the chat: mark_conversation_read, as the buyer.
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.id('buyer'), 'role', 'authenticated')::text, true);
select pg_temp.id('conv') as conv_id \gset
set local role authenticated;
select public.mark_conversation_read(:'conv_id');
reset role;
select pg_temp.ok((select read from public.notifications where profile_id = pg_temp.id('buyer') and kind = 'chat_message'),
                  'opening the chat marks its notice read');
insert into public.messages (conversation_id, sender_id, body, kind) values (pg_temp.id('conv'), pg_temp.id('seller'), 'one more', 'text');
select pg_temp.ok((select count(*) from public.notifications where profile_id = pg_temp.id('buyer') and kind = 'chat_message' and not read) = 1,
                  'the next message after reading opens a new notice');

-- ── 5. Review replies ────────────────────────────────────────────────────────
insert into public.reviews (vendor_id, buyer_id, rating, body) values (pg_temp.id('seller'), pg_temp.id('buyer'), 5, 'Harness review');
insert into h_ids select 'review', id from public.reviews where buyer_id = pg_temp.id('buyer') and vendor_id = pg_temp.id('seller') and body = 'Harness review';
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.id('seller'), 'role', 'authenticated')::text, true);
select pg_temp.id('review') as review_id \gset
set local role authenticated;
select public.reply_to_review(:'review_id', 'Thank you');
reset role;
select pg_temp.ok((select count(*) from public.notifications where profile_id = pg_temp.id('buyer') and kind = 'review_reply'
                     and dedupe_key = 'review_reply:' || pg_temp.id('review') and link = '/profile/reviews') = 1,
                  'a reply to a store review notifies its author');
-- A product review: any live listing of a registered seller that isn't a sample.
insert into h_ids
select 'product', p.id from public.products p join public.vendor_profiles vp on vp.id = p.vendor_id and vp.onboarding_complete
 where p.status = 'live' and p.removed_at is null and p.vendor_id <> pg_temp.id('buyer')
   and not exists (select 1 from admin.sample_vendors s where s.vendor_id = p.vendor_id)
 order by p.id limit 1;
insert into h_ids select 'pseller', vendor_id from public.products where id = pg_temp.id('product');
insert into public.product_reviews (product_id, buyer_id, rating, body)
values (pg_temp.id('product'), pg_temp.id('buyer'), 4, 'Harness product review');
insert into h_ids select 'preview', id from public.product_reviews where buyer_id = pg_temp.id('buyer') and body = 'Harness product review';
select pg_temp.id('preview') as preview_id \gset
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.id('pseller'), 'role', 'authenticated')::text, true);
set local role authenticated;
select public.reply_to_product_review(:'preview_id', 'Thanks for buying');
reset role;
select pg_temp.ok((select actor_id = pg_temp.id('pseller')
                          and body = (select brand_name from public.vendor_profiles where id = pg_temp.id('pseller'))
                     from public.notifications
                    where profile_id = pg_temp.id('buyer') and dedupe_key = 'review_reply:' || pg_temp.id('preview')),
                  'a reply to a product review notifies its author, from the listing''s seller');

-- ── 6. Closing reminders ─────────────────────────────────────────────────────
select set_config('cosora.rfq_extend', 'on', true);
update public.rfqs set expires_at = now() + interval '12 hours' where id = pg_temp.id('rfq');
select admin.rfq_closing_reminders();
select admin.rfq_closing_reminders();
select pg_temp.ok((select count(*) from public.notifications where profile_id = pg_temp.id('buyer') and kind = 'rfq_closing') = 1
                  and (select count(*) from admin.rfq_closing_reminder_log where rfq_id = pg_temp.id('rfq')) = 1,
                  'the closing job run twice sends one reminder');
update public.notifications set read = true where profile_id = pg_temp.id('buyer') and kind = 'rfq_closing';
update public.rfqs set expires_at = now() + interval '20 hours' where id = pg_temp.id('rfq');  -- an extension: a new deadline
select admin.rfq_closing_reminders();
select pg_temp.ok((select count(*) from public.notifications where profile_id = pg_temp.id('buyer') and kind = 'rfq_closing' and not read) = 1
                  and (select count(*) from admin.rfq_closing_reminder_log where rfq_id = pg_temp.id('rfq')) = 2,
                  'a new deadline earns a new reminder');

-- ── 7. Followed sellers' new listings ────────────────────────────────────────
delete from public.follows where follower_id = pg_temp.id('follower');
delete from public.notifications where profile_id = pg_temp.id('follower');
create temporary table h_sellers as
select p.vendor_id, min(p.id::text)::uuid as product_id
  from public.products p
  join public.profiles pr on pr.id = p.vendor_id and pr.account_status = 'active'
  join public.vendor_profiles vp on vp.id = p.vendor_id
 where p.status = 'live' and p.removed_at is null and p.vendor_id <> pg_temp.id('follower')
   and not exists (select 1 from admin.sample_vendors s where s.vendor_id = p.vendor_id)
 group by p.vendor_id
 order by p.vendor_id
 limit 5;
select pg_temp.ok((select count(*) from h_sellers) = 5, 'found 5 sellers with live listings for the digest');
insert into public.follows (follower_id, vendor_id) select pg_temp.id('follower'), vendor_id from h_sellers;
insert into admin.product_first_live (product_id, vendor_id, first_live_at)
select product_id, vendor_id, now() - interval '1 hour' from h_sellers
on conflict (product_id) do update set first_live_at = excluded.first_live_at;
select admin.followed_listings_digest();
create temporary table h_first as
select kind, count(*) as n from public.notifications where profile_id = pg_temp.id('follower') group by kind;
select pg_temp.ok((select n from h_first where kind = 'followed_new_listings') = 3
                  and (select n from h_first where kind = 'followed_listings_digest') = 1
                  and (select count(*) from h_first) = 2,
                  'a follower of 5 sellers gets 3 notices and 1 digest');
select admin.followed_listings_digest();
select pg_temp.ok((select count(*) from public.notifications where profile_id = pg_temp.id('follower')) = 4,
                  'the digest run twice gives the same result');
select pg_temp.ok((select bool_and(link like '/vendor/%' and audience = 'buyer') from public.notifications
                    where profile_id = pg_temp.id('follower') and kind = 'followed_new_listings')
                  and (select link from public.notifications where profile_id = pg_temp.id('follower') and kind = 'followed_listings_digest') = '/home/followings',
                  'listing notices open the store; the digest opens Following');
-- A hidden follow and a block are left out.
delete from public.notifications where profile_id = pg_temp.id('follower');
delete from admin.followed_digest_log where follower_id = pg_temp.id('follower');
update public.follows set hidden_at = now() where follower_id = pg_temp.id('follower')
   and vendor_id = (select vendor_id from h_sellers order by vendor_id limit 1);
insert into public.chat_blocks (blocker_id, blocked_id)
select pg_temp.id('follower'), vendor_id from h_sellers order by vendor_id offset 1 limit 1;
select admin.followed_listings_digest();
select pg_temp.ok((select count(*) from public.notifications where profile_id = pg_temp.id('follower') and kind = 'followed_new_listings') = 3
                  and not exists (select 1 from public.notifications where profile_id = pg_temp.id('follower') and kind = 'followed_listings_digest'),
                  'a hidden follow and a blocked seller are left out (3 sellers: 3 notices, no digest)');

-- ── 8. A failing notice never fails the write ─────────────────────────────────
savepoint forced;
create or replace function admin.notify_activity(p_profile uuid, p_kind text, p_title text, p_body text, p_link text,
                                                 p_actor uuid, p_dedupe_key text, p_audience text default null)
returns void language plpgsql security definer set search_path = '' as $f$
begin raise exception 'harness: forced failure'; end $f$;
insert into public.quotes (rfq_id, vendor_id, price_per_unit)
select pg_temp.id('rfq'), h.vendor_id, 70 from h_sellers h order by h.vendor_id offset 4 limit 1;
insert into public.messages (conversation_id, sender_id, body, kind) values (pg_temp.id('conv'), pg_temp.id('seller'), 'still sent', 'text');
select pg_temp.ok((select count(*) from public.quotes where rfq_id = pg_temp.id('rfq')) = 2
                  and exists (select 1 from public.messages where conversation_id = pg_temp.id('conv') and body = 'still sent'),
                  'the quote and the message are written when the notice fails');
select pg_temp.ok((select count(*) from admin.notify_failures where message like '%forced failure%' and source in ('quote_insert', 'message')) = 2,
                  'the failures are logged in admin.notify_failures');
rollback to savepoint forced;

-- ── 9. Nothing leaves the app ────────────────────────────────────────────────
select pg_temp.ok(not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                               where n.nspname = 'admin'
                                 and p.proname in ('notify_activity', 'notify_quote_activity', 'notify_message_activity',
                                                   'notify_review_reply', 'rfq_closing_reminders', 'followed_listings_digest')
                                 and p.prosrc ~* 'notify_deliver|new\.body'),
                  'no notice function sends outside the app or reads a message body');

rollback;
\echo 'harness finished: all checks passed (rolled back)'
