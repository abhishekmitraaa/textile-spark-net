-- ─────────────────────────────────────────────────────────────────────────────
-- EMAIL VERIFICATION HARNESS (2026-12-21; migration 20261221100000, design email-verification-design-2026-12-21.md).
-- The rule, issuing and confirming codes, the limits, who Cosora emails with the switch on and off, and deletion.
-- Everything rolls back. Run on the local stack:
--   docker exec -i supabase_db_localstack psql -U postgres -d postgres -q < scripts/email-verify/email-verify.sql 2>&1 | grep -E "PASS|FAIL|ERROR"
-- ─────────────────────────────────────────────────────────────────────────────
\set ON_ERROR_STOP off
begin;
create function pg_temp.ok(label text, pass boolean, detail text default '') returns void
language plpgsql as $$
begin
  raise notice '%: % %', case when coalesce(pass, false) then 'PASS' else 'FAIL' end, label, coalesce(detail, '');
end $$;

-- A throwaway account. p_email null = a phone sign-in (the placeholder address, as otp-dev-verify makes them).
create function pg_temp.new_user(tag text, p_email text default null) returns uuid
language plpgsql as $$
declare u uuid := gen_random_uuid();
begin
  insert into auth.users (id, email, email_confirmed_at, aud, role, raw_user_meta_data, is_sso_user, is_anonymous,
                          created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  values (u, coalesce(p_email, left(u::text, 8) || '@phone.cosora.invalid'), now(), 'authenticated', 'authenticated',
          jsonb_build_object('full_name', 'Harness ' || tag), false, false, now(), now(), '', '', '', '');
  return u;
end $$;

create function pg_temp.as_user(u uuid) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end $$;
create function pg_temp.as_service() returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claim.role', 'service_role', true);
end $$;

-- Issue as the edge function would (service role); answers the whole jsonb.
create function pg_temp.issue(u uuid, e text) returns jsonb
language plpgsql as $$
declare r jsonb;
begin
  perform pg_temp.as_service();
  r := public.issue_email_code(u, e);
  perform pg_temp.as_user(null);
  return r;
end $$;
create function pg_temp.confirm(u uuid, e text, c text) returns jsonb
language plpgsql as $$
declare r jsonb;
begin
  perform pg_temp.as_user(u);
  r := public.confirm_email_code(e, c);
  return r;
end $$;
-- Past the 60-second wait, without sleeping: age this account's codes.
create function pg_temp.age(u uuid, secs int) returns void
language sql as $$ update admin.email_codes set created_at = created_at - make_interval(secs => secs) where profile_id = u $$;

-- The switch: on for the run (the migration ships it off).
update public.feature_flags set enabled = true where key = 'email_verification';

do $t$
declare
  g uuid := pg_temp.new_user('google', 'Ananya.Shah@Gmail.com');   -- a Google sign-in
  p uuid := pg_temp.new_user('phone');                              -- a phone sign-in
  r jsonb; code text;
begin
  -- ── The rule ──────────────────────────────────────────────────────────────
  perform pg_temp.ok('rule: the confirmed sign-in email counts, case and spaces ignored',
    admin.email_verified_for(g, '  ananya.shah@gmail.com '));
  perform pg_temp.ok('rule: another address does not', not admin.email_verified_for(g, 'other@gmail.com'));
  perform pg_temp.ok('rule: the phone placeholder never counts',
    not admin.email_verified_for(p, (select email from auth.users where id = p)));
  perform pg_temp.ok('rule: empty is not verified', not admin.email_verified_for(p, '  '));

  -- ── Issue: refusals ───────────────────────────────────────────────────────
  perform pg_temp.ok('issue: a bad address', pg_temp.issue(p, 'not-an-email') ->> 'status' = 'invalid_email');
  perform pg_temp.ok('issue: a placeholder address', pg_temp.issue(p, 'x@phone.cosora.invalid') ->> 'status' = 'invalid_email');
  perform pg_temp.ok('issue: a list of addresses', pg_temp.issue(p, 'a@b.com,victim@c.com') ->> 'status' = 'invalid_email');
  perform pg_temp.ok('issue: a display name with brackets', pg_temp.issue(p, '"x"<victim@c.com>') ->> 'status' = 'invalid_email');
  perform pg_temp.ok('issue: a comma inside the domain', pg_temp.issue(p, 'a@b.com,c') ->> 'status' = 'invalid_email');
  perform pg_temp.ok('issue: the sign-in email is already verified',
    pg_temp.issue(g, 'ANANYA.SHAH@gmail.com') ->> 'status' = 'already_verified');

  -- ── Issue then confirm ────────────────────────────────────────────────────
  r := pg_temp.issue(p, ' Owner@Biz.IN ');
  perform pg_temp.ok('issue: ok with a 6-digit code', r ->> 'status' = 'ok' and (r ->> 'code') ~ '^\d{6}$', r::text);
  code := r ->> 'code';
  perform pg_temp.ok('issue: the code is stored only as a hash',
    not exists (select 1 from admin.email_codes c where c.profile_id = p and c.code_hash like '%' || code || '%'));
  perform pg_temp.ok('issue: the address is stored normalised',
    exists (select 1 from admin.email_codes c where c.profile_id = p and c.email = 'owner@biz.in'));
  perform pg_temp.ok('issue: a second code within 60 s is rate_limited',
    pg_temp.issue(p, 'owner@biz.in') ->> 'status' = 'rate_limited');

  r := pg_temp.confirm(p, 'owner@biz.in', lpad(((code::int + 1) % 1000000)::text, 6, '0'));
  perform pg_temp.ok('confirm: a wrong code leaves 4 tries', r ->> 'status' = 'invalid' and (r ->> 'attempts_left')::int = 4, r::text);
  perform pg_temp.ok('confirm: the code for another address is no_code',
    pg_temp.confirm(p, 'someone@else.in', code) ->> 'status' = 'no_code');
  perform pg_temp.ok('confirm: the right code, typed in other case, verifies',
    pg_temp.confirm(p, 'OWNER@biz.in', code) ->> 'status' = 'verified');
  perform pg_temp.ok('confirm: the address is now verified', admin.email_verified_for(p, 'owner@biz.in'));
  perform pg_temp.ok('confirm: a used code is not used again (already verified answers verified, no new row)',
    pg_temp.confirm(p, 'owner@biz.in', code) ->> 'status' = 'verified'
    and (select count(*) from public.verified_emails v where v.profile_id = p) = 1);
  perform pg_temp.as_user(p);
  perform pg_temp.ok('status: my_email_verification lists it',
    (public.my_email_verification() -> 'verified') ? 'owner@biz.in');
  perform pg_temp.as_user(g);
  perform pg_temp.ok('status: and lists the Google sign-in email for that account',
    (public.my_email_verification() -> 'verified') ? 'ananya.shah@gmail.com');
end $t$;

-- Five wrong tries lock a code; an expired code says so; a new code supersedes the old.
do $t$
declare
  u uuid := pg_temp.new_user('locks');
  r jsonb; code text; i int;
begin
  code := pg_temp.issue(u, 'lock@biz.in') ->> 'code';
  for i in 1..4 loop perform pg_temp.confirm(u, 'lock@biz.in', '000000'); end loop;
  r := pg_temp.confirm(u, 'lock@biz.in', case when code = '111111' then '222222' else '111111' end);
  perform pg_temp.ok('locks: the fifth wrong try locks', r ->> 'status' = 'locked', r::text);
  perform pg_temp.ok('locks: even the right code is refused now', pg_temp.confirm(u, 'lock@biz.in', code) ->> 'status' = 'locked');

  perform pg_temp.age(u, 61);
  code := pg_temp.issue(u, 'late@biz.in') ->> 'code';
  update admin.email_codes set expires_at = now() - interval '1 second' where profile_id = u and email = 'late@biz.in';
  perform pg_temp.ok('expiry: an expired code answers expired', pg_temp.confirm(u, 'late@biz.in', code) ->> 'status' = 'expired');

  perform pg_temp.age(u, 61);
  code := pg_temp.issue(u, 'first@biz.in') ->> 'code';
  perform pg_temp.age(u, 61);
  perform pg_temp.issue(u, 'second@biz.in');
  perform pg_temp.ok('supersede: the older code answers no_code', pg_temp.confirm(u, 'first@biz.in', code) ->> 'status' = 'no_code');
end $t$;

-- Daily limits: 5 per account; 3 per address across accounts.
do $t$
declare
  u uuid := pg_temp.new_user('daily');
  a uuid; i int; r jsonb;
begin
  for i in 1..5 loop
    perform pg_temp.age(u, 61);
    r := pg_temp.issue(u, 'd' || i || '@biz.in');
  end loop;
  perform pg_temp.age(u, 61);
  perform pg_temp.ok('limits: the sixth code in a day is too_many_codes', pg_temp.issue(u, 'd6@biz.in') ->> 'status' = 'too_many_codes');
  perform pg_temp.age(u, 86400);
  perform pg_temp.ok('limits: a day later it is allowed again', pg_temp.issue(u, 'd7@biz.in') ->> 'status' = 'ok');

  for i in 1..3 loop
    a := pg_temp.new_user('flood' || i);
    perform pg_temp.issue(a, 'victim@inbox.in');
  end loop;
  a := pg_temp.new_user('flood4');
  perform pg_temp.ok('limits: the 4th code for one address in a day is address_limit',
    pg_temp.issue(a, 'Victim@Inbox.in') ->> 'status' = 'address_limit');
end $t$;

-- A failed send is discarded and doesn't count.
do $t$
declare u uuid := pg_temp.new_user('discard'); r jsonb;
begin
  r := pg_temp.issue(u, 'gone@biz.in');
  perform pg_temp.as_service();
  perform public.discard_email_code((r ->> 'id')::uuid);
  perform pg_temp.ok('discard: the code is gone', not exists (select 1 from admin.email_codes c where c.id = (r ->> 'id')::uuid));
  perform pg_temp.ok('discard: and the 60-second wait doesn''t apply', pg_temp.issue(u, 'gone@biz.in') ->> 'status' = 'ok');
end $t$;

-- Browser roles can't reach the service functions or the tables.
do $t$
declare u uuid := pg_temp.new_user('roles'); failed boolean;
begin
  perform pg_temp.as_user(u);
  begin
    set local role authenticated;
    perform public.issue_email_code(u, 'x@biz.in');
    failed := false;
  exception when others then failed := true;
  end;
  reset role;
  perform pg_temp.ok('roles: a signed-in browser cannot issue a code', failed);
  perform pg_temp.ok('roles: no browser privilege on verified_emails',
    not has_table_privilege('authenticated', 'public.verified_emails', 'select')
    and not has_table_privilege('authenticated', 'public.verified_emails', 'insert'));
  perform pg_temp.ok('roles: confirm and status are callable when signed in',
    has_function_privilege('authenticated', 'public.confirm_email_code(text,text)', 'execute')
    and has_function_privilege('authenticated', 'public.my_email_verification()', 'execute')
    and not has_function_privilege('anon', 'public.confirm_email_code(text,text)', 'execute'));
end $t$;

-- Who Cosora emails: the switch decides.
do $t$
declare
  v uuid := pg_temp.new_user('seller', 'seller.signin@gmail.com');
  b uuid := pg_temp.new_user('phonebuyer');
  code text; r jsonb; t public.support_tickets;
begin
  insert into public.vendor_profiles (id, owner_email) values (v, 'Typo@Biz.in')
  on conflict (id) do update set owner_email = excluded.owner_email;

  update public.feature_flags set enabled = false where key = 'email_verification';
  perform pg_temp.ok('contact (switch off): the business email as typed',
    admin.contact_address(v, 'email') = 'typo@biz.in', admin.contact_address(v, 'email'));
  update public.feature_flags set enabled = true where key = 'email_verification';
  perform pg_temp.ok('contact (switch on): an unverified business email is skipped for the sign-in email',
    admin.contact_address(v, 'email') = 'seller.signin@gmail.com', admin.contact_address(v, 'email'));
  code := pg_temp.issue(v, 'typo@biz.in') ->> 'code';
  perform pg_temp.confirm(v, 'typo@biz.in', code);
  perform pg_temp.ok('contact (switch on): once verified, the business email',
    admin.contact_address(v, 'email') = 'typo@biz.in', admin.contact_address(v, 'email'));

  -- A phone sign-in buyer: nothing until a profile email is verified.
  update public.profiles set email = 'Buyer@Shop.in' where id = b;
  perform pg_temp.ok('contact (switch on): an unverified profile email reaches no one', admin.contact_address(b, 'email') is null);
  code := pg_temp.issue(b, 'buyer@shop.in') ->> 'code';
  perform pg_temp.confirm(b, 'buyer@shop.in', code);
  perform pg_temp.ok('contact (switch on): a verified profile email',
    admin.contact_address(b, 'email') = 'buyer@shop.in', admin.contact_address(b, 'email'));

  -- Receipts follow the same rule while the switch is on.
  insert into public.support_tickets (requester_id, requester_side, channel, category, subject, language)
  values (b, 'buyer', 'feedback', (select sc.code from public.support_categories sc limit 1), 'Harness', 'en') returning * into t;
  perform pg_temp.as_service();
  r := public.support_receipt_target(t.ticket_no, b);
  perform pg_temp.ok('receipt (switch on): a phone sign-in buyer with a verified email gets one',
    r ->> 'status' = 'ok' and r ->> 'email' = 'buyer@shop.in', r::text);
  update public.feature_flags set enabled = false where key = 'email_verification';
  r := public.support_receipt_target(t.ticket_no, b);
  perform pg_temp.ok('receipt (switch off): unchanged, no_email for a phone sign-in', r ->> 'status' = 'no_email', r::text);
  update public.feature_flags set enabled = true where key = 'email_verification';

  -- Staff see the same "verified" (admin_email_verified reads the rule).
  perform pg_temp.ok('staff: admin_email_verified''s body calls the rule',
    position('admin.email_verified_for' in pg_get_functiondef('public.admin_email_verified(uuid[])'::regprocedure)) > 0);
end $t$;

-- With the switch off: no codes at all.
do $t$
declare u uuid := pg_temp.new_user('off');
begin
  update public.feature_flags set enabled = false where key = 'email_verification';
  perform pg_temp.ok('switch off: issue answers switch_off', pg_temp.issue(u, 'x@biz.in') ->> 'status' = 'switch_off');
  perform pg_temp.ok('switch off: confirm answers switch_off', pg_temp.confirm(u, 'x@biz.in', '123456') ->> 'status' = 'switch_off');
  update public.feature_flags set enabled = true where key = 'email_verification';
end $t$;

-- Deleting an account erases its verified addresses and codes.
do $t$
declare u uuid := pg_temp.new_user('deleted'); code text;
begin
  code := pg_temp.issue(u, 'bye@biz.in') ->> 'code';
  perform pg_temp.confirm(u, 'bye@biz.in', code);
  perform pg_temp.age(u, 61);
  perform pg_temp.issue(u, 'bye2@biz.in');
  perform pg_temp.as_service();
  perform public.anonymize_account(u);
  perform pg_temp.ok('deletion: verified_emails rows are gone', not exists (select 1 from public.verified_emails v where v.profile_id = u));
  perform pg_temp.ok('deletion: codes are gone', not exists (select 1 from admin.email_codes c where c.profile_id = u));
end $t$;

-- The retention job removes codes older than a week.
do $t$
declare u uuid := pg_temp.new_user('old');
begin
  perform pg_temp.issue(u, 'old@biz.in');
  update admin.email_codes set created_at = now() - interval '8 days' where profile_id = u;
  perform admin.engagement_retention_run(0);
  perform pg_temp.ok('retention: codes older than 7 days are deleted', not exists (select 1 from admin.email_codes c where c.profile_id = u));
end $t$;

rollback;
