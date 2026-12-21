-- Email verification by code (Mitra, 2026-12-21; documentation/email-verification-design-2026-12-21.md, plan
-- email-verification-plan-2026-12-21.md). A Verify button beside every email field sends a 6-digit code to the address;
-- the right code marks it verified. Verifying never blocks anything; with the switch on, Cosora emails an account only
-- at addresses it verified (by a code, or by its Google or email sign-in).
--
-- 1. Switch email_verification, OFF. Every changed function keeps today's behaviour while it is off.
-- 2. public.verified_emails (the proven addresses) and admin.email_codes (codes, kept 7 days for the daily limits).
-- 3. admin.email_norm() and admin.email_verified_for(): the one rule.
-- 4. public.issue_email_code() / public.discard_email_code(): the service role only (the email-verify edge function).
--    public.confirm_email_code() and public.my_email_verification(): a signed-in account, for itself.
-- 5. admin.contact_address() and public.support_receipt_target(): verified addresses only while the switch is on.
-- 6. public.admin_email_verified() uses the rule; public.anonymize_account() erases the account's addresses and codes;
--    admin.engagement_retention_run() deletes codes older than 7 days.
--
-- Sign-in is untouched: nothing here reads or writes auth.users except to read the confirmed sign-in email.
-- Bodies replaced in full are checked first against today's (md5 with carriage returns removed).
begin;

-- ── 1. The switch ──────────────────────────────────────────────────────────────────────────────────────────────────
insert into public.feature_flags (key, description, enabled) values
  ('email_verification', 'A Verify button beside every email field sends a 6-digit code to the address. On for an account: Cosora emails it only at addresses verified by a code or by its Google or email sign-in. Off: plain email fields, and emails go to the business email as typed (as before 2026-12-21).', false)
on conflict (key) do nothing;

-- ── 2. Tables ──────────────────────────────────────────────────────────────────────────────────────────────────────
create table public.verified_emails (
  profile_id  uuid not null references public.profiles (id) on delete cascade,
  email       text not null check (email = lower(btrim(email)) and char_length(email) between 3 and 254),
  verified_at timestamptz not null default now(),
  primary key (profile_id, email)
);
comment on table public.verified_emails is
  'Addresses an account proved with a code (20261221100000). Read through my_email_verification(); written only by confirm_email_code(). Erased by anonymize_account().';
alter table public.verified_emails enable row level security;
revoke all on public.verified_emails from public, anon, authenticated;

create table admin.email_codes (
  id            uuid primary key default gen_random_uuid(),
  profile_id    uuid not null references public.profiles (id) on delete cascade,
  email         text not null,
  code_hash     text not null,                         -- sha256(id || ':' || code); the code itself is never stored
  created_at    timestamptz not null default clock_timestamp(),
  expires_at    timestamptz not null,
  attempts      smallint not null default 0,
  used_at       timestamptz,
  superseded_at timestamptz
);
create index email_codes_profile_created_idx on admin.email_codes (profile_id, created_at desc);
create index email_codes_email_created_idx on admin.email_codes (email, created_at desc);
revoke all on admin.email_codes from public, anon, authenticated;

-- ── 3. The rule ────────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function admin.email_norm(p text)
returns text
language sql immutable set search_path = '' as $$
  select nullif(lower(btrim(p, E' \t\r\n')), '')
$$;
revoke all on function admin.email_norm(text) from public, anon, authenticated;

-- An address is verified for an account when the account confirmed it with a code, or it is the account's confirmed
-- sign-in email (Google or the email link proved it). Never the phone sign-in placeholder (…@phone.cosora.invalid).
create or replace function admin.email_verified_for(p_profile uuid, p_email text)
returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(
    admin.email_norm(p_email) is not null
    and (exists (select 1 from public.verified_emails v
                  where v.profile_id = p_profile and v.email = admin.email_norm(p_email))
         or exists (select 1 from auth.users u
                     where u.id = p_profile and u.email_confirmed_at is not null and u.email is not null
                       and u.email not ilike '%.invalid'
                       and lower(btrim(u.email)) = admin.email_norm(p_email))),
    false)
$$;
revoke all on function admin.email_verified_for(uuid, text) from public, anon, authenticated;

-- ── 4. Issue, discard, confirm, status ─────────────────────────────────────────────────────────────────────────────
-- For the email-verify edge function (service role): makes a code and hands it back to be emailed. Limits, under a
-- lock per account and per address: 60 seconds between codes and 5 a day per account; 3 a day per address across all
-- accounts, so nobody can flood someone else's inbox from many accounts.
create or replace function public.issue_email_code(p_profile uuid, p_email text)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_email   text := admin.email_norm(p_email);
  v_status  text;
  v_last    timestamptz;
  v_n       integer;
  v_id      uuid := gen_random_uuid();
  v_code    text;
  v_expires timestamptz := now() + interval '10 minutes';
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'issue_email_code is for the email-verify edge function only' using errcode = '42501';
  end if;
  if p_profile is null then
    return jsonb_build_object('status', 'deleted');
  end if;
  if not admin.feature_on_for('email_verification', p_profile) then
    return jsonb_build_object('status', 'switch_off');
  end if;
  -- A plain address only: no display name, list, quote or bracket a mail provider could read as another recipient.
  if v_email is null or char_length(v_email) > 254
     or v_email !~ '^[a-z0-9._%+''-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$'
     or v_email like '%.invalid' then
    return jsonb_build_object('status', 'invalid_email');
  end if;
  select p.account_status::text into v_status from public.profiles p where p.id = p_profile;
  if not found or v_status = 'deleted' then
    return jsonb_build_object('status', 'deleted');
  end if;

  perform pg_advisory_xact_lock(hashtext('email_code:' || p_profile::text));
  perform pg_advisory_xact_lock(hashtext('email_code_addr:' || v_email));

  if admin.email_verified_for(p_profile, v_email) then
    return jsonb_build_object('status', 'already_verified');
  end if;
  select max(c.created_at), count(*) into v_last, v_n
    from admin.email_codes c
   where c.profile_id = p_profile and c.created_at > now() - interval '24 hours';
  if v_last > now() - interval '60 seconds' then
    return jsonb_build_object('status', 'rate_limited',
      'retry_after', greatest(1, ceil(extract(epoch from (v_last + interval '60 seconds' - now()))))::int);
  end if;
  if v_n >= 5 then
    return jsonb_build_object('status', 'too_many_codes');
  end if;
  if (select count(*) from admin.email_codes c
       where c.email = v_email and c.created_at > now() - interval '24 hours') >= 3 then
    return jsonb_build_object('status', 'address_limit');
  end if;

  update admin.email_codes c set superseded_at = now()
   where c.profile_id = p_profile and c.used_at is null and c.superseded_at is null;
  -- 4 random bytes as an unsigned integer, mod 10^6 (bias < 0.03%), as issue_account_deletion_code.
  v_code := lpad(((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint) % 1000000)::text, 6, '0');
  insert into admin.email_codes (id, profile_id, email, code_hash, expires_at)
  values (v_id, p_profile, v_email, encode(extensions.digest(v_id::text || ':' || v_code, 'sha256'), 'hex'), v_expires);
  return jsonb_build_object('status', 'ok', 'id', v_id, 'code', v_code, 'expires_at', v_expires);
end
$$;
revoke all on function public.issue_email_code(uuid, text) from public, anon, authenticated;
grant execute on function public.issue_email_code(uuid, text) to service_role;

-- A code whose email couldn't be sent: it never existed, so it doesn't count toward the limits either.
create or replace function public.discard_email_code(p_id uuid)
returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'discard_email_code is for the email-verify edge function only' using errcode = '42501';
  end if;
  delete from admin.email_codes c where c.id = p_id and c.used_at is null;
end
$$;
revoke all on function public.discard_email_code(uuid) from public, anon, authenticated;
grant execute on function public.discard_email_code(uuid) to service_role;

-- The signed-in account types the code it was sent for an address. Five wrong tries lock the code.
create or replace function public.confirm_email_code(p_email text, p_code text)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_me    uuid := auth.uid();
  v_email text := admin.email_norm(p_email);
  v_code  text := regexp_replace(coalesce(p_code, ''), '\D', '', 'g');
  c       admin.email_codes;
begin
  if v_me is null or not public.account_not_deleted(v_me) then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if not admin.feature_on_for('email_verification', v_me) then
    return jsonb_build_object('status', 'switch_off');
  end if;
  perform pg_advisory_xact_lock(hashtext('email_code:' || v_me::text));
  if v_email is null then
    return jsonb_build_object('status', 'no_code');
  end if;
  if admin.email_verified_for(v_me, v_email) then
    return jsonb_build_object('status', 'verified');
  end if;
  select * into c from admin.email_codes x
   where x.profile_id = v_me and x.email = v_email and x.used_at is null and x.superseded_at is null
   order by x.created_at desc limit 1;
  if not found then
    return jsonb_build_object('status', 'no_code');
  end if;
  if c.attempts >= 5 then
    return jsonb_build_object('status', 'locked');
  end if;
  if c.expires_at <= now() then
    return jsonb_build_object('status', 'expired');
  end if;
  if v_code !~ '^\d{6}$' or encode(extensions.digest(c.id::text || ':' || v_code, 'sha256'), 'hex') <> c.code_hash then
    update admin.email_codes x set attempts = x.attempts + 1 where x.id = c.id;
    return jsonb_build_object('status', case when c.attempts + 1 >= 5 then 'locked' else 'invalid' end,
                              'attempts_left', greatest(0, 4 - c.attempts));
  end if;
  update admin.email_codes x set used_at = now() where x.id = c.id;
  insert into public.verified_emails (profile_id, email) values (v_me, v_email) on conflict do nothing;
  return jsonb_build_object('status', 'verified');
end
$$;
revoke all on function public.confirm_email_code(text, text) from public, anon, authenticated;
grant execute on function public.confirm_email_code(text, text) to authenticated;

-- What the email fields need, in one read: is the switch on for me, can Cosora send email at all, and which of my
-- addresses are verified (normalised, the confirmed sign-in email included).
create or replace function public.my_email_verification()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'switch_on',  admin.feature_on_for('email_verification', v_me),
    'email_live', admin.notification_channel_ready('email'),
    'verified',   coalesce((
      select jsonb_agg(s.e order by s.e) from (
        select v.email as e from public.verified_emails v where v.profile_id = v_me
        union
        select lower(btrim(u.email)) from auth.users u
         where u.id = v_me and u.email_confirmed_at is not null and u.email is not null and u.email not ilike '%.invalid'
      ) s), '[]'::jsonb));
end
$$;
revoke all on function public.my_email_verification() from public, anon, authenticated;
grant execute on function public.my_email_verification() to authenticated;

-- ── 5 and 6. Existing functions ────────────────────────────────────────────────────────────────────────────────────
do $guard$
begin
  if md5(replace((select prosrc from pg_proc where oid = 'admin.contact_address(uuid,text)'::regprocedure), E'\r', ''))
       <> '67b4545a190c44e8a2736d7c211c9d26'
  or md5(replace((select prosrc from pg_proc where oid = 'public.support_receipt_target(text,uuid)'::regprocedure), E'\r', ''))
       <> '387c59ffaa5b6a379c90c8b7cae21496'
  or md5(replace((select prosrc from pg_proc where oid = 'public.admin_email_verified(uuid[])'::regprocedure), E'\r', ''))
       <> 'a169f3e78e40ffc5dbd5c958468ddb44'
  or md5(replace((select prosrc from pg_proc where oid = 'public.anonymize_account(uuid)'::regprocedure), E'\r', ''))
       <> 'fb59bfd3cdfdf6f8093a28297719fc73'
  or md5(replace((select prosrc from pg_proc where oid = 'admin.engagement_retention_run(integer)'::regprocedure), E'\r', ''))
       <> 'c221c25269782fd7620abab189c9b610' then
    raise exception 'email_verification: a function this migration changes is not the version it was written for';
  end if;
end
$guard$;

-- Where Cosora emails someone. Switch on: a verified business email, else a verified profile email, else the confirmed
-- sign-in email. Switch off: the business email as typed, else the confirmed sign-in email (unchanged).
create or replace function admin.contact_address(p_profile uuid, p_channel text)
returns text
language plpgsql stable security definer set search_path = '' as $function$
declare
  v_vendor record;
  v_user   record;
  v_profile_email text;
begin
  select v.owner_email, v.phone, v.whatsapp into v_vendor from public.vendor_profiles v where v.id = p_profile;
  select u.email, u.email_confirmed_at, u.phone, u.phone_confirmed_at into v_user from auth.users u where u.id = p_profile;
  if p_channel = 'email' then
    if admin.feature_on_for('email_verification', p_profile) then
      -- Verified addresses only (2026-12-21, 20261221100000).
      if admin.email_verified_for(p_profile, v_vendor.owner_email) then
        return admin.email_norm(v_vendor.owner_email);
      end if;
      select p.email into v_profile_email from public.profiles p where p.id = p_profile;
      if admin.email_verified_for(p_profile, v_profile_email) then
        return admin.email_norm(v_profile_email);
      end if;
    elsif nullif(btrim(v_vendor.owner_email), '') ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
      return lower(btrim(v_vendor.owner_email));
    end if;
    if v_user.email_confirmed_at is not null and v_user.email is not null
       and v_user.email not ilike '%@phone.cosora.invalid' then
      return lower(v_user.email);
    end if;
    return null;
  elsif p_channel = 'whatsapp' then
    return coalesce(admin.phone_e164_digits(v_vendor.whatsapp), admin.phone_e164_digits(v_vendor.phone),
                    case when v_user.phone_confirmed_at is not null then admin.phone_e164_digits(v_user.phone) end);
  elsif p_channel = 'sms' then
    return coalesce(admin.phone_e164_digits(v_vendor.phone),
                    case when v_user.phone_confirmed_at is not null then admin.phone_e164_digits(v_user.phone) end);
  end if;
  return null;
end
$function$;
revoke all on function admin.contact_address(uuid, text) from public, anon, authenticated;

-- Receipts for feedback and fraud reports: with the switch on, the same rule as every other email, so a buyer who
-- signed in by phone and verified an email gets one. Off: the confirmed sign-in email only (unchanged).
create or replace function public.support_receipt_target(p_ticket_no text, p_user uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $function$
declare
  t       public.support_tickets;
  v_email text;
  v_conf  timestamptz;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'support_receipt_target is for the support-receipt edge function only' using errcode = '42501';
  end if;
  select * into t from public.support_tickets where ticket_no = p_ticket_no and requester_id = p_user;
  if not found or t.channel not in ('feedback', 'fraud_report') then
    return jsonb_build_object('status', 'not_found');
  end if;
  if exists (select 1 from public.support_events e where e.ticket_id = t.id and e.event = 'receipt_emailed') then
    return jsonb_build_object('status', 'already_sent');
  end if;
  if (select count(*) from public.support_events e where e.ticket_id = t.id and e.event = 'receipt_failed') >= 3 then
    return jsonb_build_object('status', 'send_failed');
  end if;
  if admin.feature_on_for('email_verification', p_user) then
    v_email := admin.contact_address(p_user, 'email');
    if v_email is null then
      return jsonb_build_object('status', 'no_email');
    end if;
  else
    select u.email, u.email_confirmed_at into v_email, v_conf from auth.users u where u.id = p_user;
    -- Phone sign-in accounts carry a placeholder address that reaches no one.
    if v_email is null or v_conf is null or v_email ilike '%@phone.cosora.invalid' then
      return jsonb_build_object('status', 'no_email');
    end if;
  end if;
  return jsonb_build_object('status', 'ok', 'ticket_id', t.id, 'ticket_no', t.ticket_no, 'channel', t.channel,
                            'language', t.language, 'email', v_email);
end
$function$;

-- Staff see "verified" by the same rule (a code, or the confirmed sign-in email).
create or replace function public.admin_email_verified(p_ids uuid[])
returns table (id uuid, email_verified boolean)
language plpgsql stable security definer set search_path = '' as $function$
begin
  if not coalesce(public.is_admin(), false)
     or public.admin_role() is null
     or public.admin_role() not in ('super_admin', 'support', 'manager', 'vendor_ops') then
    raise exception 'Reading account emails requires the super admin, support, manager or vendor operations role' using errcode = '42501';
  end if;
  return query
    select p.id,
           case when p.email is null or lower(p.email) like '%.invalid' then null
                else admin.email_verified_for(p.id, p.email)
           end
      from public.profiles p
     where p.id = any (coalesce(p_ids, '{}'::uuid[]));
end;
$function$;

-- anonymize_account() and the retention job: one line each, inserted at an anchor that must occur exactly once.
create or replace function pg_temp.insert_after(p_fn regprocedure, p_anchor text, p_line text)
returns void
language plpgsql as $$
declare
  d text := replace(pg_get_functiondef(p_fn), E'\r', '');
begin
  if (length(d) - length(replace(d, p_anchor, ''))) / length(p_anchor) <> 1 then
    raise exception 'email_verification: the anchor in % is not there exactly once', p_fn;
  end if;
  execute replace(d, p_anchor, p_anchor || p_line);
  if position(p_line in pg_get_functiondef(p_fn)) = 0 then
    raise exception 'email_verification: % was not changed', p_fn;
  end if;
end
$$;

select pg_temp.insert_after('public.anonymize_account(uuid)'::regprocedure,
  E'  delete from public.notifications   where profile_id  = p_user;\n',
  E'  delete from public.verified_emails where profile_id  = p_user;  -- email verification (20261221100000)\n'
  || E'  delete from admin.email_codes     where profile_id  = p_user;\n');

select pg_temp.insert_after('admin.engagement_retention_run(integer)'::regprocedure,
  E'  delete from admin.ad_view_minutes v where v.minute < now() - interval ''2 days'';\n',
  E'  -- Email verification codes (20261221100000): kept a week for the daily limits.\n'
  || E'  delete from admin.email_codes c\n'
  || E'   where c.id in (select x.id from admin.email_codes x where x.created_at < now() - interval ''7 days'' limit 50000);\n');

-- ── Self-checks ────────────────────────────────────────────────────────────────────────────────────────────────────
do $check$
begin
  if not exists (select 1 from public.feature_flags f where f.key = 'email_verification') then
    raise exception 'self-check: the switch is missing';
  end if;
  if has_function_privilege('authenticated', 'public.issue_email_code(uuid,text)', 'execute')
     or has_function_privilege('anon', 'public.issue_email_code(uuid,text)', 'execute')
     or has_function_privilege('authenticated', 'public.discard_email_code(uuid)', 'execute')
     or has_function_privilege('anon', 'public.confirm_email_code(text,text)', 'execute')
     or has_function_privilege('authenticated', 'admin.email_verified_for(uuid,text)', 'execute') then
    raise exception 'self-check: a browser role can run a service-only function';
  end if;
  if has_table_privilege('authenticated', 'public.verified_emails', 'select')
     or has_table_privilege('authenticated', 'public.verified_emails', 'insert')
     or has_table_privilege('anon', 'public.verified_emails', 'select') then
    raise exception 'self-check: a browser role can touch verified_emails';
  end if;
  if position('admin.email_verified_for' in pg_get_functiondef('admin.contact_address(uuid,text)'::regprocedure)) = 0
     or position('verified_emails' in pg_get_functiondef('public.anonymize_account(uuid)'::regprocedure)) = 0
     or position('email_codes' in pg_get_functiondef('admin.engagement_retention_run(integer)'::regprocedure)) = 0 then
    raise exception 'self-check: an existing function was not changed';
  end if;
end
$check$;

commit;
