-- =============================================================================
-- Synthetic load-test population: create (performance audit 2026-11-29, R-13; Mitra: "Do all 3").
--
-- NOT a migration: keep it out of supabase/migrations/. Remove the population afterwards with
-- scripts/loadtest-cleanup.sql (same email pattern and [LOADTEST] tags; set cosora.loadtest_expected_users to 60).
--
-- WHAT IT CREATES (all tagged, all reachable only from each other)
--   40 buyers  loadtest-buyer-1..40@cosora.test   onboarded, Terms accepted (buyer_signup_required is on)
--   20 sellers loadtest-vendor-1..20@cosora.test  registered through admin.registration_exempt (never a signed
--                                                  contract: vendor_contracts is append-only and the cleanup refuses one)
--   60 live listings "[LOADTEST] …", 3 per seller (they show in the public feed until the cleanup)
--   80 requests "[LOADTEST] …", 2 per buyer, each ADDRESSED TO A TEST SELLER (rfqs.vendor_id): admin.lead_alert_fanout
--      returns at once for a request with a vendor_id, so no real seller is ever alerted
--   40 conversations, each buyer with one test seller
-- The shared password comes from the setting cosora.loadtest_password (never a literal: documentation/claude.md);
-- prepend `select set_config('cosora.loadtest_password', '<LOADTEST_PASSWORD>', false);` in a copy outside the repo.
-- Accounts are written straight into auth.users with '' (not NULL) in every token column, or GoTrue's password grant
-- fails with "Database error querying schema" (technicalimplementation.md, "The load-test population").
-- =============================================================================

begin;

do $pre$
begin
  if coalesce(current_setting('cosora.loadtest_password', true), '') = '' then
    raise exception 'set cosora.loadtest_password first';
  end if;
  if exists (select 1 from auth.users where email ~ '^loadtest-(buyer|vendor)-[0-9]+@cosora\.test$') then
    raise exception 'a load-test population already exists: run scripts/loadtest-cleanup.sql first';
  end if;
end
$pre$;

create temp table lt_new (n int not null, kind text not null, id uuid not null default gen_random_uuid(), email text not null) on commit drop;
insert into lt_new (n, kind, email) select g, 'buyer', format('loadtest-buyer-%s@cosora.test', g) from generate_series(1, 40) g;
insert into lt_new (n, kind, email) select g, 'vendor', format('loadtest-vendor-%s@cosora.test', g) from generate_series(1, 20) g;

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                        confirmation_token, recovery_token, email_change_token_new, email_change,
                        phone_change, phone_change_token, email_change_token_current, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email,
       extensions.crypt(current_setting('cosora.loadtest_password'), extensions.gen_salt('bf')), now(),
       '{"provider":"email","providers":["email"]}'::jsonb,
       jsonb_build_object('full_name', format('[LOADTEST] %s %s', initcap(kind), n),
                          'active_role', case kind when 'vendor' then 'seller' else 'buyer' end),
       now(), now(), '', '', '', '', '', '', '', ''
  from lt_new;

insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select id::text, id, jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true), 'email', now(), now(), now()
  from lt_new;

-- Buyers: finished sign-up with the current Terms.
update public.profiles p set onboarded = true, terms_version = public.buyer_terms_version(), terms_accepted_at = now()
  from lt_new l where l.kind = 'buyer' and p.id = l.id;
insert into public.terms_acceptances (profile_id, terms_version, accepted_at, source)
select id, public.buyer_terms_version(), now(), 'signup' from lt_new where kind = 'buyer';

-- Sellers: a store, registered through the exemption list.
insert into public.vendor_profiles (id, brand_name, onboarding_complete, city, state_code, country_code)
select id, format('[LOADTEST] Vendor %s', n), true, 'Tiruppur', 'TN', 'IN' from lt_new where kind = 'vendor'
on conflict (id) do update set brand_name = excluded.brand_name, onboarding_complete = true,
  city = excluded.city, state_code = excluded.state_code, country_code = excluded.country_code;
insert into admin.registration_exempt (vendor_id, reason)
select id, '[LOADTEST] synthetic load-test seller (2026-11-29), removed by scripts/loadtest-cleanup.sql' from lt_new where kind = 'vendor';

-- Listings: three each, live, in leaf categories.
with cats as (
  select c.id, row_number() over (order by c.id) - 1 as i
    from public.categories c
   where c.parent_id is not null and not exists (select 1 from public.categories k where k.parent_id = c.id)
   order by c.id limit 12
)
insert into public.products (vendor_id, name, description, price_value, currency, moq, unit, category_id, status, location)
select v.id, format('[LOADTEST] Cotton shirt %s-%s', v.n, k), '[LOADTEST] synthetic listing for a load test',
       199 + k * 10, 'INR', 100, 'pieces', (select id from cats where i = (v.n * 3 + k) % 12), 'live', 'Tiruppur'
  from lt_new v cross join generate_series(1, 3) k
 where v.kind = 'vendor';

-- Requests: two per buyer, each addressed to one test seller (never fanned out to real sellers).
insert into public.rfqs (buyer_id, vendor_id, title, product_name, quantity, description, status)
select b.id, v.id, format('[LOADTEST] Request %s-%s', b.n, k), 'Cotton shirts', 100 * k,
       '[LOADTEST] synthetic request for a load test', 'active'
  from lt_new b cross join generate_series(1, 2) k
  join lt_new v on v.kind = 'vendor' and v.n = ((b.n + k - 2) % 20) + 1
 where b.kind = 'buyer';

-- Conversations: each buyer with one test seller.
insert into public.conversations (user_a, user_b, status)
select least(b.id, v.id), greatest(b.id, v.id), 'active'
  from lt_new b join lt_new v on v.kind = 'vendor' and v.n = ((b.n - 1) % 20) + 1
 where b.kind = 'buyer';

-- What was made, and a check that no request can reach a real seller.
do $check$
declare
  v_open integer;
begin
  select count(*) into v_open from public.rfqs r join lt_new l on l.id = r.buyer_id where r.vendor_id is null;
  if v_open > 0 then raise exception 'a [LOADTEST] request is open to the marketplace'; end if;
end
$check$;
select (select count(*) from lt_new) users,
       (select count(*) from public.profiles p join lt_new l using (id)) profiles,
       (select count(*) from public.vendor_profiles v join lt_new l using (id)) vendor_profiles,
       (select count(*) from public.products p join lt_new l on l.id = p.vendor_id where p.status = 'live') live_products,
       (select count(*) from public.rfqs r join lt_new l on l.id = r.buyer_id) rfqs,
       (select count(*) from public.conversations c join lt_new l on l.id = c.user_a or l.id = c.user_b where l.kind = 'buyer') conversations;

commit;
