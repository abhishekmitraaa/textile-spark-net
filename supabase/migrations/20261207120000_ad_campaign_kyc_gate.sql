-- A paid ad campaign needs the seller's identity document approved by Cosora (Mitra, 2026-12-07, taking the
-- recommendation "add the KYC requirement (approved documents before a paid campaign) and keep the wizard as it is";
-- buyer ToDo "Consider simplifying the vendor ad-creation wizard, and gating new vendors on KYC").
--
-- The document: an approved PAN for a seller in India, an approved owner's passport or national ID for a seller
-- outside India (what registration asks each to send). A campaign is anything with a placement on a listing; the
-- Trusted Seal and the Verified Certificate on their own aren't campaigns and stay open, since buying them is how a
-- seller gets checked. checkAdOrder() (supabase/functions/_shared/adOrderChecks.ts) asks before money moves.
--
-- Behind the switch ad_campaign_kyc, created off as every new feature is (Cosora-Admin › Feature switches). While it
-- is off, or doesn't list the seller, nothing changes.

insert into public.feature_flags (key, description, enabled)
values ('ad_campaign_kyc',
        'Paid ad campaigns need the seller''s identity document approved: the PAN in India, the owner''s passport or national ID outside India (2026-12-07). The Trusted Seal and the Verified Certificate on their own are not gated.',
        false)
on conflict (key) do nothing;

create or replace function public.ad_campaign_kyc_ok(p_vendor uuid)
 returns boolean
 language sql
 stable security definer
 set search_path to ''
as $function$
  select not admin.feature_on_for('ad_campaign_kyc', p_vendor)
      or exists (
           select 1
             from public.vendor_documents d
             join public.vendor_profiles v on v.id = d.vendor_id
            where d.vendor_id = p_vendor
              and d.verified
              and d.doc_type = case when coalesce(v.country_code, 'IN') = 'IN' then 'pan' else 'owner_id' end)
$function$;
revoke all on function public.ad_campaign_kyc_ok(uuid) from public, anon, authenticated;
grant execute on function public.ad_campaign_kyc_ok(uuid) to service_role;

do $check$
begin
  if has_function_privilege('authenticated', 'public.ad_campaign_kyc_ok(uuid)', 'execute') then
    raise exception 'self-check: a browser can call ad_campaign_kyc_ok';
  end if;
  if not exists (select 1 from public.feature_flags where key = 'ad_campaign_kyc') then
    raise exception 'self-check: the ad_campaign_kyc switch is missing';
  end if;
end
$check$;
