-- ─────────────────────────────────────────────────────────────────────────────
-- Notifications: who each notice is for (buyer-five fixes, 2026-12-02, problem 1).
--
-- The bell read every row an account owns, so a seller's notices (ads, KYC, plans, lead alerts) showed on the buyer
-- page, and Cosora staff alerts (embedding pipeline, billing incidents) showed on both. Each row now carries an
-- audience, set by one rule in the database (admin.notification_audience), and each side of the app reads its own:
--   buyer side  → buyer + account
--   seller side → seller + account
--   staff       → read by neither marketplace bell (the alerts stay where they are; Cosora-Admin has its own views)
--
-- Also: a row's own link, the account that set it off (actor), a dedupe key (one unread notice per key, bumped to the
-- top), the activity-notice writer admin.notify_activity() used by migration 20261202120100, its error log, and the
-- switch buyer_activity_notices (off).
--
-- No row is deleted and no existing writer changes (orchestrator, 2026-12-02): notify() callers need nothing new,
-- because a trigger fills the audience from the kind.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Columns ───────────────────────────────────────────────────────────────
alter table public.notifications
  add column if not exists audience   text,
  add column if not exists link       text,
  add column if not exists actor_id   uuid references public.profiles (id) on delete set null,
  add column if not exists dedupe_key text;

do $c$
begin
  if not exists (select 1 from pg_constraint where conname = 'notifications_audience_check') then
    alter table public.notifications add constraint notifications_audience_check
      check (audience in ('buyer', 'seller', 'account', 'staff'));
  end if;
  -- A path on Cosora, never another site: one leading slash, plain path and query characters.
  if not exists (select 1 from pg_constraint where conname = 'notifications_link_check') then
    alter table public.notifications add constraint notifications_link_check
      check (link is null or (link ~ '^/[A-Za-z0-9/_?=&.%-]*$' and link !~ '^//'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'notifications_dedupe_key_len') then
    alter table public.notifications add constraint notifications_dedupe_key_len
      check (dedupe_key is null or char_length(dedupe_key) <= 200);
  end if;
end
$c$;

-- ── 2. The audience rule: the one place the server maps a kind to a side ───────
create or replace function admin.notification_audience(p_kind text)
returns text
language sql
immutable
set search_path = ''
as $function$
  select case
    -- A buyer's own business: their requirements, quotes on them, sellers' messages and replies, sellers they follow.
    when p_kind in ('rfq_review', 'review_removed', 'quote_received', 'quote_revised', 'chat_message', 'review_reply',
                    'rfq_closing', 'followed_new_listings', 'followed_listings_digest') then 'buyer'
    -- The account itself, whichever side the person is on.
    when p_kind in ('account_suspended', 'account_reinstated', 'chat_locked', 'chat_resumed')
      or p_kind like 'support\_%' or p_kind like 'account\_deletion\_%' then 'account'
    -- Cosora staff alerts: neither marketplace bell shows them.
    when p_kind in ('billing_incident', 'system') then 'staff'
    -- A seller's business: listings, videos, catalogues, registration and KYC, plans and payments, ads and
    -- certificates, leads, the CRM and the account manager.
    when p_kind like 'ad\_%' or p_kind like 'certificate\_%' or p_kind like 'kyc\_%' or p_kind like 'registration\_%'
      or p_kind like 'product\_%' or p_kind like 'video\_%' or p_kind like 'catalogue\_%' or p_kind like 'listings\_%'
      or p_kind like 'subscription\_%' or p_kind like 'refund\_%' or p_kind like 'plan\_%'
      or p_kind like 'account\_manager\_%'
      or p_kind in ('autopay', 'lead_match', 'crm_follow_up', 'premises_photo_rejected') then 'seller'
    -- A kind this rule doesn't know yet: shown on both sides rather than lost.
    else 'account'
  end
$function$;
revoke all on function admin.notification_audience(text) from public, anon, authenticated;

-- ── 3. Filled on insert; existing rows backfilled ─────────────────────────────
create or replace function admin.notifications_set_audience()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  new.audience := coalesce(new.audience, admin.notification_audience(new.kind));
  return new;
end
$function$;
revoke all on function admin.notifications_set_audience() from public, anon, authenticated;

drop trigger if exists trg_notifications_audience on public.notifications;
create trigger trg_notifications_audience
  before insert on public.notifications
  for each row execute function admin.notifications_set_audience();

update public.notifications set audience = admin.notification_audience(kind) where audience is null;
-- The live-update hub's deferred trigger (trg_notifications_hub_flush) is queued by the update; ALTER TABLE refuses to
-- run with trigger events pending, so they fire now instead of at commit.
set constraints all immediate;
alter table public.notifications alter column audience set not null;

-- ── 4. Indexes ───────────────────────────────────────────────────────────────
create index if not exists notifications_audience_inbox_idx
  on public.notifications (profile_id, audience, created_at desc, id desc);
create index if not exists notifications_audience_unread_idx
  on public.notifications (profile_id, audience) where not read;
-- One open (unread) notice per key: a new event with the same key bumps it instead of adding a row.
create unique index if not exists notifications_open_dedupe_idx
  on public.notifications (profile_id, dedupe_key) where not read and dedupe_key is not null;
create index if not exists notifications_actor_id_idx
  on public.notifications (actor_id) where actor_id is not null;

-- ── 5. Error log for the activity triggers (migration 20261202120100) ─────────
-- A trigger that tells someone about a quote or a message must never fail the quote or the message: each one
-- catches everything and writes here. Pruned after 30 days by the job notify-failures-prune.
create table if not exists admin.notify_failures (
  id       bigint generated always as identity primary key,
  at       timestamptz not null default now(),
  source   text not null,
  ref      text,
  sqlstate text,
  message  text
);
create index if not exists notify_failures_at_idx on admin.notify_failures (at);
revoke all on table admin.notify_failures from public, anon, authenticated;

-- ── 6. The switch ────────────────────────────────────────────────────────────
insert into public.feature_flags (key, description, enabled)
values ('buyer_activity_notices',
        'In-app notices for buyers: quotes on their requirements, messages and review replies from sellers, a '
        'requirement closing within a day, and new listings from sellers they follow. Never email, WhatsApp or SMS.',
        false)
on conflict (key) do nothing;

-- ── 7. The writer for activity notices ───────────────────────────────────────
-- In-app only (nothing goes through notify_deliver). Titles are Cosora's fixed English; the body is only a seller's
-- brand name or the buyer's own requirement title, tidied by alert_text. Never a message body, never a price.
create or replace function admin.notify_activity(
  p_profile    uuid,
  p_kind       text,
  p_title      text,
  p_body       text,
  p_link       text,
  p_actor      uuid,
  p_dedupe_key text,
  p_audience   text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_body text;
begin
  if p_profile is null or p_kind is null or p_title is null then
    return;
  end if;
  -- The switch lists the RECIPIENT.
  if not admin.feature_on_for('buyer_activity_notices', p_profile) then
    return;
  end if;
  -- Not to a deleted (or missing) account, not to yourself, and not across a block either way.
  if coalesce((select p.account_status from public.profiles p where p.id = p_profile), 'deleted') = 'deleted' then
    return;
  end if;
  -- A burst (a seller sending ten messages in a row) bumps its open notice at most every 30 seconds: the notice is
  -- already unread at the top, and each bump is a row write and a live-update event.
  if p_dedupe_key is not null and exists (
       select 1 from public.notifications n
        where n.profile_id = p_profile and n.dedupe_key = p_dedupe_key and not n.read
          and n.kind = p_kind and n.created_at > now() - interval '30 seconds') then
    return;
  end if;
  if p_actor is not null then
    if p_actor = p_profile or public.chat_blocked_between(p_actor, p_profile) then
      return;
    end if;
    -- The cap counts rows, so it is checked under a lock per sender and recipient (never a global one).
    perform pg_advisory_xact_lock(hashtextextended('cosora.notify:' || p_actor::text || ':' || p_profile::text, 0));
    -- Bumping the open notice with this key is never capped; a new row is, at 20 per pair per 24 hours.
    if not exists (select 1 from public.notifications n
                    where n.profile_id = p_profile and n.dedupe_key = p_dedupe_key and not n.read)
       and (select count(*) from public.notifications n
             where n.profile_id = p_profile and n.actor_id = p_actor
               and n.created_at > now() - interval '24 hours') >= 20 then
      return;
    end if;
  end if;

  -- alert_text answers 'A new requirement' when nothing is left; here that would be a wrong line, so nothing instead.
  if nullif(btrim(coalesce(p_body, '')), '') is not null then
    v_body := admin.alert_text(p_body, 160);
    if v_body = 'A new requirement' and strpos(p_body, 'A new requirement') = 0 then
      v_body := null;
    end if;
  end if;

  insert into public.notifications as n (profile_id, kind, title, body, link, actor_id, dedupe_key, audience)
  values (p_profile, p_kind, left(p_title, 200), v_body, p_link, p_actor, p_dedupe_key,
          coalesce(p_audience, admin.notification_audience(p_kind)))
  on conflict (profile_id, dedupe_key) where not read and dedupe_key is not null
  do update set created_at = now(), kind = excluded.kind, title = excluded.title, body = excluded.body,
                link = excluded.link, actor_id = excluded.actor_id;
end
$function$;
revoke all on function admin.notify_activity(uuid, text, text, text, text, uuid, text, text) from public, anon, authenticated;

-- ── 8. Self-check ────────────────────────────────────────────────────────────
do $check$
declare
  v_missing bigint;
  f text;
begin
  select count(*) into v_missing from public.notifications where audience is null;
  if v_missing > 0 then
    raise exception 'self-check: % notifications have no audience', v_missing;
  end if;
  if not exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'notifications_open_dedupe_idx'
                   and indexdef ilike '%unique%' and indexdef ilike '%where%') then
    raise exception 'self-check: the open-notice dedupe index is missing';
  end if;
  if not exists (select 1 from pg_trigger where tgrelid = 'public.notifications'::regclass
                   and tgname = 'trg_notifications_update_columns' and not tgisinternal) then
    raise exception 'self-check: the notification update guard trigger is gone';
  end if;
  if not exists (select 1 from pg_trigger where tgrelid = 'public.notifications'::regclass
                   and tgname = 'trg_notifications_audience' and not tgisinternal) then
    raise exception 'self-check: the audience trigger is missing';
  end if;
  foreach f in array array['admin.notification_audience(text)',
                           'admin.notify_activity(uuid,text,text,text,text,uuid,text,text)',
                           'admin.notifications_set_audience()'] loop
    if has_function_privilege('anon', f, 'execute') or has_function_privilege('authenticated', f, 'execute') then
      raise exception 'self-check: a browser role can execute %', f;
    end if;
  end loop;
  if has_table_privilege('authenticated', 'admin.notify_failures', 'select')
     or has_table_privilege('anon', 'admin.notify_failures', 'select') then
    raise exception 'self-check: a browser role can read admin.notify_failures';
  end if;
  -- The rule's fixed points.
  if admin.notification_audience('billing_incident') <> 'staff' or admin.notification_audience('system') <> 'staff'
     or admin.notification_audience('rfq_review') <> 'buyer' or admin.notification_audience('quote_received') <> 'buyer'
     or admin.notification_audience('lead_match') <> 'seller' or admin.notification_audience('ad_approved') <> 'seller'
     or admin.notification_audience('certificate_delivered') <> 'seller'
     or admin.notification_audience('support_reply') <> 'account'
     or admin.notification_audience('account_deletion_scheduled') <> 'account'
     or admin.notification_audience('something_new') <> 'account' then
    raise exception 'self-check: admin.notification_audience maps a fixed kind wrongly';
  end if;
  -- Browsers read the new columns (table-level select grant), and can't write them (the update guard compares the
  -- whole row except read).
  if not has_column_privilege('authenticated', 'public.notifications', 'audience', 'select')
     or not has_column_privilege('authenticated', 'public.notifications', 'link', 'select') then
    raise exception 'self-check: browsers can''t read the new notification columns';
  end if;
  if not exists (select 1 from public.feature_flags where key = 'buyer_activity_notices') then
    raise exception 'self-check: the buyer_activity_notices switch is missing';
  end if;
end
$check$;

commit;

notify pgrst, 'reload schema';
