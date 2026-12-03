-- LOCAL STACK ONLY. Run by tests/local/global-setup.ts before the browser specs.
--
-- The local database is never reset between runs, and the specs leave their fixtures behind. By 2026-12-03 the review
-- queues held 314 listings, 211 premises photos and 48 registrations from earlier runs, so a run's own item sat past
-- the first page and its spec failed. This steps earlier runs' leftovers (accounts @cosora.test) out of the queues and
-- the open lists. Nothing is deleted.
set session_replication_role = replica;  -- no guards, notices or counters for rows nobody will look at again

create temp table leftover_accounts as
  select id from auth.users where email like '%@cosora.test';

-- Listings too: hundreds of old test listings crowd the buyer feeds, brand rows and rankings a spec reads.
update public.products set status = 'draft'
 where status in ('under_review', 'live') and vendor_id in (select id from leftover_accounts);
update public.vendor_profiles set plan_expires_at = null, ad_verified_until = null
 where id in (select id from leftover_accounts) and (plan_expires_at is not null or ad_verified_until is not null);
update public.vendor_subscriptions set status = 'expired'
 where status = 'active' and vendor_id in (select id from leftover_accounts);
update public.vendor_premises_photos set status = 'rejected', rejection_reason = 'Left by an earlier local run'
 where status = 'under_review' and vendor_id in (select id from leftover_accounts);
update public.catalogues set status = 'rejected'
 where status = 'under_review' and vendor_id in (select id from leftover_accounts);
update public.vendor_registrations set status = 'rejected', reason = 'Left by an earlier local run'
 where status = 'pending_review' and vendor_id in (select id from leftover_accounts);
update public.advertisements set status = 'archived'
 where status in ('pending_review', 'scheduled', 'active') and vendor_id in (select id from leftover_accounts);
update public.product_videos set status = 'draft'
 where status <> 'draft' and vendor_id in (select id from leftover_accounts);
update public.rfq_submissions set state = 'rejected'
 where state = 'pending' and buyer_id in (select id from leftover_accounts);

reset session_replication_role;
