-- ─────────────────────────────────────────────────────────────────────────────
-- Buyer activity notices (buyer-five fixes, 2026-12-02, problem 1). Needs 20261202120000_notification_audience.sql.
--
-- Until now nothing a seller did told the buyer anything: no quote, message, reply, deadline or follow event wrote a
-- notice. These triggers and jobs write in-app notices only, through admin.notify_activity() (switch
-- buyer_activity_notices, per recipient; off until Cosora turns it on):
--
--   quote_received           a quote on the buyer's requirement                  quote:<rfq>:<vendor>
--   quote_revised            the seller changed an open quote (same key: bumps the unread notice)
--   chat_message             a registered seller wrote to the buyer              chat:<conversation> (one per burst)
--   (read)                   opening the chat marks that notice read, so the bell and the chat badge agree
--   review_reply             the seller answered the buyer's review              review_reply:<review>
--   rfq_closing              the buyer's open requirement closes within a day    (hourly job)
--   followed_new_listings    a followed seller's listing went live              (daily job, up to 3 a day)
--   followed_listings_digest more than 3 followed sellers did                    (daily job, one notice)
--
-- "Nothing one user wrote leaves the app": nothing here goes through notify_deliver (no email, WhatsApp or SMS). Titles
-- are Cosora's fixed English (src/i18n/external-strings.json translates them); a body is only a seller's brand name or
-- the buyer's own requirement title, tidied by alert_text. Never a message body, never a price.
--
-- Every trigger catches everything into admin.notify_failures and returns: a notice must never fail the quote,
-- message, read or reply that set it off.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Quotes ───────────────────────────────────────────────────────────────
create or replace function admin.notify_quote_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_rfq   record;
  v_brand text;
  v_link  text;
begin
  begin
    if tg_op = 'UPDATE' then
      -- A revision of an open quote only: the buyer accepting or rejecting it isn't news to the buyer.
      if new.status not in ('pending', 'shortlisted') or old.status is distinct from new.status then
        return new;
      end if;
      if (new.price_per_unit, new.moq, new.lead_time, new.sampling_cost, new.sample_timeline, new.fabric, new.comment,
          new.currency)
         is not distinct from
         (old.price_per_unit, old.moq, old.lead_time, old.sampling_cost, old.sample_timeline, old.fabric, old.comment,
          old.currency) then
        return new;
      end if;
    end if;

    select r.id, r.buyer_id, r.vendor_id, r.title into v_rfq from public.rfqs r where r.id = new.rfq_id;
    if not found then
      return new;
    end if;
    select vp.brand_name into v_brand from public.vendor_profiles vp where vp.id = new.vendor_id;
    v_link := '/requirement/my-quotes?view=' || case when v_rfq.vendor_id is not null then 'direct' else 'received' end
              || '&rfq=' || v_rfq.id::text;

    perform admin.notify_activity(
      v_rfq.buyer_id,
      case when tg_op = 'INSERT' then 'quote_received' else 'quote_revised' end,
      case when tg_op = 'INSERT' then 'New quote on your requirement' else 'A seller updated their quote' end,
      concat_ws(' · ', nullif(btrim(v_brand), ''), nullif(btrim(v_rfq.title), '')),
      v_link,
      new.vendor_id,
      'quote:' || v_rfq.id::text || ':' || new.vendor_id::text);
  exception when others then
    insert into admin.notify_failures (source, ref, sqlstate, message)
    values ('quote_' || lower(tg_op), new.id::text, sqlstate, left(sqlerrm, 500));
  end;
  return new;
end
$function$;
revoke all on function admin.notify_quote_activity() from public, anon, authenticated;

drop trigger if exists trg_quotes_notify_insert on public.quotes;
create trigger trg_quotes_notify_insert
  after insert on public.quotes
  for each row execute function admin.notify_quote_activity();

drop trigger if exists trg_quotes_notify_revised on public.quotes;
create trigger trg_quotes_notify_revised
  after update of price_per_unit, moq, lead_time, sampling_cost, sample_timeline, fabric, comment, currency
  on public.quotes
  for each row execute function admin.notify_quote_activity();

-- ── 2. Messages from a seller ────────────────────────────────────────────────
-- The message body is never read here (the self-check below refuses a version that does).
create or replace function admin.notify_message_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_other uuid;
  v_brand text;
begin
  begin
    if new.kind not in ('text', 'image', 'file', 'audio', 'contact') or new.quote_id is not null then
      return new;
    end if;
    select case when c.user_a = new.sender_id then c.user_b else c.user_a end into v_other
      from public.conversations c where c.id = new.conversation_id;
    if v_other is null then
      return new;
    end if;
    -- Only a registered seller's messages tell the buyer (sellers get no message notices in this release).
    select vp.brand_name into v_brand from public.vendor_profiles vp
     where vp.id = new.sender_id and vp.onboarding_complete;
    if not found then
      return new;
    end if;
    -- Sample sellers are shown to illustrate Cosora: never told, never telling.
    if exists (select 1 from admin.sample_vendors s where s.vendor_id in (new.sender_id, v_other)) then
      return new;
    end if;

    perform admin.notify_activity(
      v_other, 'chat_message', 'New message from a seller',
      nullif(btrim(v_brand), ''),
      '/chats/' || new.sender_id::text,
      new.sender_id,
      'chat:' || new.conversation_id::text);
  exception when others then
    insert into admin.notify_failures (source, ref, sqlstate, message)
    values ('message', new.id::text, sqlstate, left(sqlerrm, 500));
  end;
  return new;
end
$function$;
revoke all on function admin.notify_message_activity() from public, anon, authenticated;

drop trigger if exists trg_messages_notify on public.messages;
create trigger trg_messages_notify
  after insert on public.messages
  for each row execute function admin.notify_message_activity();

-- Opening the chat (mark_conversation_read) marks its open notice read, so the bell and the chat badge agree.
create or replace function admin.notify_conversation_read()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  begin
    update public.notifications n
       set read = true
     where n.profile_id = new.user_id
       and n.dedupe_key = 'chat:' || new.conversation_id::text
       and not n.read;
  exception when others then
    insert into admin.notify_failures (source, ref, sqlstate, message)
    values ('conversation_read', new.conversation_id::text, sqlstate, left(sqlerrm, 500));
  end;
  return new;
end
$function$;
revoke all on function admin.notify_conversation_read() from public, anon, authenticated;

drop trigger if exists trg_conversation_reads_notify on public.conversation_reads;
create trigger trg_conversation_reads_notify
  after insert or update on public.conversation_reads
  for each row execute function admin.notify_conversation_read();

-- ── 3. Review replies ────────────────────────────────────────────────────────
create or replace function admin.notify_review_reply()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_vendor uuid;
  v_brand  text;
begin
  begin
    if new.reply_body is null or new.reply_body is not distinct from old.reply_body then
      return new;
    end if;
    if tg_table_name = 'product_reviews' then
      select p.vendor_id into v_vendor from public.products p where p.id = (to_jsonb(new) ->> 'product_id')::uuid;
    else
      v_vendor := (to_jsonb(new) ->> 'vendor_id')::uuid;
    end if;
    select vp.brand_name into v_brand from public.vendor_profiles vp where vp.id = v_vendor;

    perform admin.notify_activity(
      new.buyer_id, 'review_reply', 'A seller replied to your review',
      nullif(btrim(v_brand), ''),
      '/profile/reviews',
      v_vendor,
      'review_reply:' || new.id::text);
  exception when others then
    insert into admin.notify_failures (source, ref, sqlstate, message)
    values ('review_reply:' || tg_table_name, new.id::text, sqlstate, left(sqlerrm, 500));
  end;
  return new;
end
$function$;
revoke all on function admin.notify_review_reply() from public, anon, authenticated;

drop trigger if exists trg_reviews_notify_reply on public.reviews;
create trigger trg_reviews_notify_reply
  after update of reply_body on public.reviews
  for each row execute function admin.notify_review_reply();

drop trigger if exists trg_product_reviews_notify_reply on public.product_reviews;
create trigger trg_product_reviews_notify_reply
  after update of reply_body on public.product_reviews
  for each row execute function admin.notify_review_reply();

-- ── 4. A requirement closing within a day (hourly) ───────────────────────────
-- The window is extend_rfq_deadline's: a buyer may extend once the deadline is a day away. One reminder per deadline;
-- an extension sets a new deadline, which earns a new one.
create table if not exists admin.rfq_closing_reminder_log (
  rfq_id     uuid not null references public.rfqs (id) on delete cascade,
  expires_at timestamptz not null,
  sent_at    timestamptz not null default now(),
  primary key (rfq_id, expires_at)
);
revoke all on table admin.rfq_closing_reminder_log from public, anon, authenticated;

create or replace function admin.rfq_closing_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  r record;
  v_sent integer := 0;
begin
  for r in
    select q.id, q.buyer_id, q.title, q.expires_at
      from public.rfqs q
      join public.feature_flags ff on ff.key = 'buyer_activity_notices'
     where q.status = 'active'
       and q.vendor_id is null
       and q.removed_at is null
       and q.expires_at > now()
       and q.expires_at <= now() + interval '1 day'
       and (ff.enabled or q.buyer_id = any (ff.allow_profile_ids))
       and not exists (select 1 from admin.rfq_closing_reminder_log l
                        where l.rfq_id = q.id and l.expires_at = q.expires_at)
     order by q.expires_at
     limit 500
  loop
    begin
      insert into admin.rfq_closing_reminder_log (rfq_id, expires_at) values (r.id, r.expires_at)
      on conflict do nothing;
      if found then
        perform admin.notify_activity(
          r.buyer_id, 'rfq_closing', 'Your requirement closes within a day',
          nullif(btrim(r.title), ''),
          '/requirement/my-quotes?view=received&rfq=' || r.id::text,
          null,
          'rfq_closing:' || r.id::text);
        v_sent := v_sent + 1;
      end if;
    exception when others then
      insert into admin.notify_failures (source, ref, sqlstate, message)
      values ('rfq_closing', r.id::text, sqlstate, left(sqlerrm, 500));
    end;
  end loop;
  return v_sent;
end
$function$;
revoke all on function admin.rfq_closing_reminders() from public, anon, authenticated;

-- ── 5. New listings from sellers a buyer follows (daily digest) ──────────────
-- When a listing first went live. No change to products' columns, grants or audit.
create table if not exists admin.product_first_live (
  product_id    uuid primary key references public.products (id) on delete cascade,
  vendor_id     uuid not null references public.profiles (id) on delete cascade,
  first_live_at timestamptz not null default now()
);
create index if not exists product_first_live_at_idx on admin.product_first_live (first_live_at);
revoke all on table admin.product_first_live from public, anon, authenticated;

-- Listings live (or paused by a plan) before today are not news: recorded as first live when they were made.
insert into admin.product_first_live (product_id, vendor_id, first_live_at)
select p.id, p.vendor_id, p.created_at from public.products p where p.status in ('live', 'paused')
on conflict do nothing;

create or replace function admin.product_first_live_record()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  begin
    if new.status = 'live' and (tg_op = 'INSERT' or old.status is distinct from new.status) then
      insert into admin.product_first_live (product_id, vendor_id) values (new.id, new.vendor_id)
      on conflict do nothing;
    end if;
  exception when others then
    insert into admin.notify_failures (source, ref, sqlstate, message)
    values ('product_first_live', new.id::text, sqlstate, left(sqlerrm, 500));
  end;
  return new;
end
$function$;
revoke all on function admin.product_first_live_record() from public, anon, authenticated;

drop trigger if exists trg_products_first_live on public.products;
create trigger trg_products_first_live
  after insert or update of status on public.products
  for each row execute function admin.product_first_live_record();

create table if not exists admin.followed_digest_log (
  follower_id uuid not null references public.profiles (id) on delete cascade,
  vendor_id   uuid not null references public.profiles (id) on delete cascade,
  day         date not null,
  at          timestamptz not null default now(),
  primary key (follower_id, vendor_id, day)
);
create index if not exists followed_digest_log_day_idx on admin.followed_digest_log (day);
revoke all on table admin.followed_digest_log from public, anon, authenticated;

-- Set-based: one pass over the follows of sellers with a listing first live in the last 24 hours. A follower gets up to
-- 3 individual notices a day (the sellers with the newest listings first); with more, the rest go in one digest
-- notice. The log makes a second run the same day add nothing.
create or replace function admin.followed_listings_digest()
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_day   date := (now() at time zone 'Asia/Kolkata')::date;
  v_rows  integer := 0;
  v_n     integer;
begin
  if to_regclass('pg_temp.fd_pairs') is null then
    create temporary table fd_pairs (
      follower_id uuid, vendor_id uuid, brand text, newest timestamptz, rn integer, total integer
    ) on commit drop;
  end if;
  truncate pg_temp.fd_pairs;

  insert into pg_temp.fd_pairs (follower_id, vendor_id, brand, newest, rn, total)
  select x.follower_id, x.vendor_id, x.brand, x.newest,
         row_number() over (partition by x.follower_id order by x.newest desc, x.vendor_id)::integer,
         count(*) over (partition by x.follower_id)::integer
    from (
      select f.follower_id, f.vendor_id, vp.brand_name as brand, max(fl.first_live_at) as newest
        from admin.product_first_live fl
        join public.products p on p.id = fl.product_id and p.status = 'live' and p.removed_at is null
        join public.follows f on f.vendor_id = fl.vendor_id and f.hidden_at is null and f.follower_id <> fl.vendor_id
        join public.profiles fp on fp.id = f.follower_id and fp.account_status = 'active'
        join public.profiles vpr on vpr.id = fl.vendor_id and vpr.account_status = 'active'
        join public.vendor_profiles vp on vp.id = fl.vendor_id
        join public.feature_flags ff on ff.key = 'buyer_activity_notices'
       where fl.first_live_at > now() - interval '24 hours'
         and (ff.enabled or f.follower_id = any (ff.allow_profile_ids))
         and not exists (select 1 from admin.sample_vendors s where s.vendor_id = fl.vendor_id)
         and not exists (select 1 from public.chat_blocks b
                          where b.unblocked_at is null
                            and ((b.blocker_id = f.follower_id and b.blocked_id = fl.vendor_id)
                              or (b.blocker_id = fl.vendor_id and b.blocked_id = f.follower_id)))
         and not exists (select 1 from admin.followed_digest_log l
                          where l.follower_id = f.follower_id and l.vendor_id = fl.vendor_id and l.day = v_day)
       group by f.follower_id, f.vendor_id, vp.brand_name
    ) x;

  -- Followers already told today count what they got: 3 individual notices a day at most.
  update pg_temp.fd_pairs d
     set rn = d.rn + coalesce((select count(*) from admin.followed_digest_log l
                                where l.follower_id = d.follower_id and l.day = v_day), 0)::integer
   where true;

  -- Up to 3 individual notices.
  insert into public.notifications as n (profile_id, kind, title, body, link, actor_id, dedupe_key, audience)
  select d.follower_id, 'followed_new_listings', 'New listings from a seller you follow',
         nullif(admin.alert_text(d.brand, 120), 'A new requirement'), '/vendor/' || d.vendor_id::text, d.vendor_id,
         'followed:' || d.vendor_id::text, 'buyer'
    from pg_temp.fd_pairs d
   where d.rn <= 3
  on conflict (profile_id, dedupe_key) where not read and dedupe_key is not null
  do update set created_at = now(), title = excluded.title, body = excluded.body, link = excluded.link;
  get diagnostics v_n = row_count;
  v_rows := v_rows + v_n;

  -- One digest for the rest: the brand names, newest first.
  insert into public.notifications as n (profile_id, kind, title, body, link, actor_id, dedupe_key, audience)
  select d.follower_id, 'followed_listings_digest', 'Sellers you follow added new listings',
         nullif(admin.alert_text(string_agg(d.brand, ', ' order by d.newest desc), 160), 'A new requirement'),
         '/home/followings', null, 'followed_digest', 'buyer'
    from pg_temp.fd_pairs d
   where d.rn > 3
   group by d.follower_id
  on conflict (profile_id, dedupe_key) where not read and dedupe_key is not null
  do update set created_at = now(), title = excluded.title, body = excluded.body, link = excluded.link;
  get diagnostics v_n = row_count;
  v_rows := v_rows + v_n;

  insert into admin.followed_digest_log (follower_id, vendor_id, day)
  select d.follower_id, d.vendor_id, v_day from pg_temp.fd_pairs d
  on conflict do nothing;

  return v_rows;
end
$function$;
revoke all on function admin.followed_listings_digest() from public, anon, authenticated;

-- ── 6. Housekeeping ──────────────────────────────────────────────────────────
create or replace function admin.notify_failures_prune()
returns void
language sql
security definer
set search_path = ''
as $function$
  delete from admin.notify_failures where at < now() - interval '30 days';
  delete from admin.followed_digest_log where day < (now() at time zone 'Asia/Kolkata')::date - 30;
  delete from admin.rfq_closing_reminder_log where expires_at < now() - interval '30 days';
$function$;
revoke all on function admin.notify_failures_prune() from public, anon, authenticated;

-- ── 7. Jobs ──────────────────────────────────────────────────────────────────
do $job$
begin
  if exists (select 1 from cron.job where jobname = 'rfq-closing-reminders') then
    perform cron.unschedule('rfq-closing-reminders');
  end if;
  perform cron.schedule('rfq-closing-reminders', '17 * * * *', 'select admin.rfq_closing_reminders();');
  -- 12:30 UTC is 18:00 in India.
  if exists (select 1 from cron.job where jobname = 'followed-listings-digest') then
    perform cron.unschedule('followed-listings-digest');
  end if;
  perform cron.schedule('followed-listings-digest', '30 12 * * *', 'select admin.followed_listings_digest();');
  if exists (select 1 from cron.job where jobname = 'notify-failures-prune') then
    perform cron.unschedule('notify-failures-prune');
  end if;
  perform cron.schedule('notify-failures-prune', '41 3 * * *', 'select admin.notify_failures_prune();');
end
$job$;

-- ── 8. Self-check ────────────────────────────────────────────────────────────
do $check$
declare
  t record;
  f text;
begin
  for t in select * from (values
      ('public.quotes', 'trg_quotes_notify_insert', 'admin.notify_quote_activity()'),
      ('public.quotes', 'trg_quotes_notify_revised', 'admin.notify_quote_activity()'),
      ('public.messages', 'trg_messages_notify', 'admin.notify_message_activity()'),
      ('public.conversation_reads', 'trg_conversation_reads_notify', 'admin.notify_conversation_read()'),
      ('public.reviews', 'trg_reviews_notify_reply', 'admin.notify_review_reply()'),
      ('public.product_reviews', 'trg_product_reviews_notify_reply', 'admin.notify_review_reply()'),
      ('public.products', 'trg_products_first_live', 'admin.product_first_live_record()')) v(tbl, trg, fn)
  loop
    if not exists (select 1 from pg_trigger where tgrelid = t.tbl::regclass and tgname = t.trg and not tgisinternal) then
      raise exception 'self-check: trigger % on % is missing', t.trg, t.tbl;
    end if;
    if not exists (select 1 from pg_proc p where p.oid = t.fn::regprocedure and p.prosecdef
                     and exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%')) then
      raise exception 'self-check: % is not a definer function with a search path', t.fn;
    end if;
  end loop;

  if not exists (select 1 from public.feature_flags where key = 'buyer_activity_notices' and not enabled) then
    raise exception 'self-check: the buyer_activity_notices switch is missing or on';
  end if;
  if (select count(*) from cron.job where jobname in ('rfq-closing-reminders', 'followed-listings-digest',
                                                      'notify-failures-prune')) <> 3 then
    raise exception 'self-check: a notice job is missing';
  end if;
  if (select prosrc from pg_proc where oid = 'admin.notify_message_activity()'::regprocedure) ~* 'new\.body' then
    raise exception 'self-check: the message notice reads the message body';
  end if;

  foreach f in array array['admin.notify_activity(uuid,text,text,text,text,uuid,text,text)',
                           'admin.notify_quote_activity()', 'admin.notify_message_activity()',
                           'admin.notify_conversation_read()', 'admin.notify_review_reply()',
                           'admin.rfq_closing_reminders()', 'admin.product_first_live_record()',
                           'admin.followed_listings_digest()', 'admin.notify_failures_prune()'] loop
    if (select prosrc from pg_proc where oid = f::regprocedure) ~* 'notify_deliver' then
      raise exception 'self-check: % sends outside the app (notify_deliver)', f;
    end if;
    if has_function_privilege('anon', f, 'execute') or has_function_privilege('authenticated', f, 'execute') then
      raise exception 'self-check: a browser role can execute %', f;
    end if;
  end loop;
end
$check$;

commit;
