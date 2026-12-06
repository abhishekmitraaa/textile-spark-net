-- A paid ad campaign needs the seller's identity document approved, behind the ad_campaign_kyc switch (Mitra,
-- 2026-12-07, taking the recommendation "add the KYC requirement (approved documents before a paid campaign) and keep
-- the wizard as it is"; migration 20261207120000_ad_campaign_kyc_gate.sql). Local stack; rolls back.
--   docker exec -i supabase_db_localstack psql -U postgres -v ON_ERROR_STOP=1 < scripts/ads/campaign-kyc-gate.sql
begin;
-- Fixture writes skip the review guard (they stand in for Cosora's own approval).
set local session_replication_role = replica;
do $t$
declare
  v_in  uuid := '22222222-2222-2222-2222-222222222222';
  v_pan uuid;
begin
  update public.vendor_profiles set country_code = 'IN' where id = v_in;
  delete from public.vendor_documents where vendor_id = v_in and doc_type in ('pan', 'owner_id');

  -- 1. switch off: everyone passes
  update public.feature_flags set enabled = false, allow_profile_ids = '{}' where key = 'ad_campaign_kyc';
  if public.ad_campaign_kyc_ok(v_in) is not true then raise exception 'FAIL 1: refused with the switch off'; end if;
  raise notice 'ok 1: switch off, no gate';

  -- 2. switch on, no approved PAN: refused
  update public.feature_flags set enabled = true where key = 'ad_campaign_kyc';
  if public.ad_campaign_kyc_ok(v_in) is not false then raise exception 'FAIL 2: passed without an approved PAN'; end if;
  insert into public.vendor_documents (vendor_id, doc_type, file_url, detail)
  values (v_in, 'pan', v_in || '/kyc/pan.jpg', '{}') returning id into v_pan;
  if public.ad_campaign_kyc_ok(v_in) is not false then raise exception 'FAIL 2: passed with a PAN still in review'; end if;
  raise notice 'ok 2: no approved PAN, refused';

  -- 3. approved PAN: passes
  update public.vendor_documents set verified = true, reviewed_at = now() where id = v_pan;
  if public.ad_campaign_kyc_ok(v_in) is not true then raise exception 'FAIL 3: refused with an approved PAN'; end if;
  raise notice 'ok 3: approved PAN passes';

  -- 4. outside India: the owner's ID is the document
  update public.vendor_profiles set country_code = 'AE' where id = v_in;
  if public.ad_campaign_kyc_ok(v_in) is not false then raise exception 'FAIL 4: outside India passed without an owner ID'; end if;
  insert into public.vendor_documents (vendor_id, doc_type, file_url, detail, verified, reviewed_at)
  values (v_in, 'owner_id', v_in || '/kyc/id.jpg', '{"kind": "passport"}', true, now());
  if public.ad_campaign_kyc_ok(v_in) is not true then raise exception 'FAIL 4: refused with an approved owner ID'; end if;
  raise notice 'ok 4: outside India needs the owner ID';

  -- 5. browsers can't call it
  if has_function_privilege('authenticated', 'public.ad_campaign_kyc_ok(uuid)', 'execute') then
    raise exception 'FAIL 5: a browser can call ad_campaign_kyc_ok';
  end if;
  raise notice 'ok 5: service role only';
end
$t$;
rollback;
