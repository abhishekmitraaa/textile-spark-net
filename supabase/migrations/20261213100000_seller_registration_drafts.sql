-- Seller registration drafts (Mitra, 2026-12-13; documentation/registration-resume-plan-2026-12-13.md).
-- A seller who leaves the registration part-way continues where they left it, on any device: the typed answers are kept
-- on the account. Files are not: documents and photos are still uploaded only at Submit.
--
-- The draft goes when the seller becomes registered, when the account is deleted, and after 180 days untouched.

create table if not exists public.seller_registration_drafts (
  vendor_id uuid primary key references public.profiles (id) on delete cascade,
  step smallint not null default 1 check (step between 1 and 9),
  answers jsonb not null default '{}'::jsonb
    check (jsonb_typeof(answers) = 'object' and octet_length(answers::text) <= 32768),
  updated_at timestamptz not null default now()
);

alter table public.seller_registration_drafts enable row level security;

revoke all on public.seller_registration_drafts from public, anon, authenticated;
grant select, insert, update, delete on public.seller_registration_drafts to authenticated;

drop policy if exists seller_registration_drafts_select on public.seller_registration_drafts;
create policy seller_registration_drafts_select on public.seller_registration_drafts
  for select to authenticated
  using (vendor_id = (select auth.uid()));

drop policy if exists seller_registration_drafts_insert on public.seller_registration_drafts;
create policy seller_registration_drafts_insert on public.seller_registration_drafts
  for insert to authenticated
  with check (vendor_id = (select auth.uid()) and (select public.account_not_deleted((select auth.uid()))));

drop policy if exists seller_registration_drafts_update on public.seller_registration_drafts;
create policy seller_registration_drafts_update on public.seller_registration_drafts
  for update to authenticated
  using (vendor_id = (select auth.uid()))
  with check (vendor_id = (select auth.uid()) and (select public.account_not_deleted((select auth.uid()))));

drop policy if exists seller_registration_drafts_delete on public.seller_registration_drafts;
create policy seller_registration_drafts_delete on public.seller_registration_drafts
  for delete to authenticated
  using (vendor_id = (select auth.uid()) and (select public.account_not_deleted((select auth.uid()))));

-- The time is the server's.
create or replace function admin.seller_registration_draft_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists trg_seller_registration_drafts_touch on public.seller_registration_drafts;
create trigger trg_seller_registration_drafts_touch
  before insert or update on public.seller_registration_drafts
  for each row execute function admin.seller_registration_draft_touch();

-- Registered: the draft has done its job.
create or replace function admin.seller_registration_draft_done()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.onboarding_complete and (tg_op = 'INSERT' or not coalesce(old.onboarding_complete, false)) then
    delete from public.seller_registration_drafts where vendor_id = new.id;
  end if;
  return null;
end;
$$;
revoke all on function admin.seller_registration_draft_done() from public, anon, authenticated;
drop trigger if exists trg_vendor_profiles_registration_draft_done on public.vendor_profiles;
create trigger trg_vendor_profiles_registration_draft_done
  after insert or update of onboarding_complete on public.vendor_profiles
  for each row execute function admin.seller_registration_draft_done();

-- A deleted account keeps nothing it typed here (the draft can hold a PAN and an address).
create or replace function admin.seller_registration_draft_account_deleted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.account_status = 'deleted' and old.account_status is distinct from 'deleted' then
    delete from public.seller_registration_drafts where vendor_id = new.id;
  end if;
  return null;
end;
$$;
revoke all on function admin.seller_registration_draft_account_deleted() from public, anon, authenticated;
drop trigger if exists trg_profiles_registration_draft_deleted on public.profiles;
create trigger trg_profiles_registration_draft_deleted
  after update of account_status on public.profiles
  for each row execute function admin.seller_registration_draft_account_deleted();

-- Untouched for 180 days: gone.
create or replace function admin.seller_registration_drafts_prune()
returns integer
language sql
security definer
set search_path = ''
as $$
  with d as (
    delete from public.seller_registration_drafts where updated_at < now() - interval '180 days' returning 1
  )
  select count(*)::integer from d;
$$;
revoke all on function admin.seller_registration_drafts_prune() from public, anon, authenticated;

select cron.unschedule(j.jobid) from cron.job j where j.jobname = 'seller-registration-drafts-prune';
select cron.schedule('seller-registration-drafts-prune', '47 3 * * *', $job$ select admin.seller_registration_drafts_prune(); $job$);

-- Self-check.
do $$
begin
  if not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
                 where n.nspname = 'public' and c.relname = 'seller_registration_drafts' and c.relrowsecurity) then
    raise exception 'seller_registration_drafts: RLS is not on';
  end if;
  if has_table_privilege('anon', 'public.seller_registration_drafts', 'select') then
    raise exception 'seller_registration_drafts: anon can read it';
  end if;
  if (select count(*) from pg_policy where polrelid = 'public.seller_registration_drafts'::regclass) <> 4 then
    raise exception 'seller_registration_drafts: expected 4 policies';
  end if;
  if not exists (select 1 from cron.job where jobname = 'seller-registration-drafts-prune') then
    raise exception 'seller_registration_drafts: the prune job is missing';
  end if;
end $$;
