-- A seller's business name changes only once Cosora approves it (Mitra, 2026-12-23: "if a brand wants to change its name
-- it should go to a re review and till the brand name change is accepted, it goes with the old name on the platform").
--
--   * The seller asks (request_brand_name_change). The live vendor_profiles.brand_name is not touched, so the store, the
--     cards, brand search and new invoices keep the old name until the decision.
--   * A browser can't write the name of an established seller directly (admin.brand_name_guard). "Established" is
--     admin.is_real_seller(): registered, exempt, a signed agreement, or any listing. That includes a registration waiting
--     for approval, so the name staff approve is the name that was sent. The registration form is unaffected:
--     submit_vendor_registration() runs as its owner, and refuses a seller who is registered or waiting.
--   * Staff approve or refuse one request by its id. Asking for another name while one waits gives the request a new id, so
--     a screen left open can't approve a name nobody read.
--
-- The guard's "is this a browser?" is current_user in the trigger's WHEN clause. admin.trusted_caller() would be wrong
-- here: it looks at session_user, which stays `authenticator` inside a definer function, so an admin's approval would be
-- treated as a browser's write.

begin;

create table if not exists admin.brand_name_requests (
  id          uuid primary key default gen_random_uuid(),
  vendor_id   uuid not null references public.vendor_profiles (id) on delete cascade,
  old_name    text,
  new_name    text not null check (char_length(new_name) between 2 and 120),
  status      text not null default 'pending' check (status in ('pending', 'approved', 'refused')),
  reason      text check (char_length(reason) <= 500),
  created_at  timestamptz not null default now(),
  decided_at  timestamptz,
  decided_by  uuid,
  check ((status = 'pending') = (decided_at is null)),
  check (status <> 'refused' or reason is not null)
);
create unique index if not exists brand_name_requests_one_pending on admin.brand_name_requests (vendor_id) where status = 'pending';
create index if not exists brand_name_requests_vendor_idx on admin.brand_name_requests (vendor_id, created_at desc);
create index if not exists brand_name_requests_queue_idx on admin.brand_name_requests (created_at, id) where status = 'pending';
revoke all on table admin.brand_name_requests from public, anon, authenticated;

-- A decision reaches the Admin Log, a refusal too (it changes nothing on the profile).
drop trigger if exists trg_admin_audit on admin.brand_name_requests;
create trigger trg_admin_audit after insert or delete or update on admin.brand_name_requests
  for each row execute function admin.audit_row_change('vendor_id');

create or replace function admin.brand_name_guard()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  -- Staff editing a seller's profile: vprofiles_update admits super admins and vendor ops only, and it is logged.
  if auth.uid() is distinct from old.id then
    return new;
  end if;
  if admin.is_real_seller(old.id) then
    raise exception 'Your business name changes once Cosora approves the new one. Ask for the change on your Business Profile.'
      using errcode = '42501', hint = 'brand_name_review';
  end if;
  return new;
end
$function$;
revoke all on function admin.brand_name_guard() from public, anon, authenticated;

drop trigger if exists trg_vendor_profiles_brand_name on public.vendor_profiles;
create trigger trg_vendor_profiles_brand_name
  before update on public.vendor_profiles
  for each row
  when (old.brand_name is distinct from new.brand_name and nullif(btrim(old.brand_name), '') is not null
        and current_user = 'authenticated')
  execute function admin.brand_name_guard();

-- ── The seller ──────────────────────────────────────────────────────────────
create or replace function public.request_brand_name_change(p_name text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_me   uuid := auth.uid();
  v_name text := admin.reg_text(p_name);
  v_old  text;
begin
  if v_me is null or not coalesce(public.account_is_active(v_me), false) then
    raise exception 'This account can''t change its business name.' using errcode = '42501';
  end if;
  if v_name is null or char_length(v_name) not between 2 and 120 then
    raise exception 'A business name is 2 to 120 characters.' using errcode = '22023';
  end if;
  -- The seller's row first, then the request: the same order as the decision, so the two can't deadlock.
  select v.brand_name into v_old from public.vendor_profiles v
   where v.id = v_me
     and (v.onboarding_complete or exists (select 1 from admin.registration_exempt e where e.vendor_id = v_me))
     for update;
  if not found then
    raise exception 'Finish your seller registration first.' using errcode = '42501';
  end if;
  if v_name = v_old then
    raise exception 'That is already your business name.' using errcode = '22023';
  end if;
  insert into admin.brand_name_requests as r (vendor_id, old_name, new_name)
  values (v_me, v_old, v_name)
  on conflict (vendor_id) where (status = 'pending') do update
     set id = gen_random_uuid(), old_name = excluded.old_name, new_name = excluded.new_name, created_at = now()
   where r.new_name is distinct from excluded.new_name;
  return public.my_brand_name_request();
end
$function$;

create or replace function public.withdraw_brand_name_change()
 returns void
 language sql
 security definer
 set search_path to ''
as $function$
  delete from admin.brand_name_requests r where r.vendor_id = auth.uid() and r.status = 'pending';
$function$;

-- The caller's latest request, or null. Buyers never see a name that is waiting.
create or replace function public.my_brand_name_request()
 returns jsonb
 language sql
 stable
 security definer
 set search_path to ''
as $function$
  select jsonb_build_object('status', r.status, 'new_name', r.new_name, 'reason', r.reason, 'decided_at', r.decided_at)
    from admin.brand_name_requests r
   where r.vendor_id = auth.uid()
   order by (r.status = 'pending') desc, r.created_at desc
   limit 1;
$function$;

-- ── Cosora-Admin › Registrations › Business names (super admin, vendor ops, support: as registrations) ──
create or replace function public.admin_brand_name_queue(p_limit integer default 50, p_after timestamptz default null, p_after_id uuid default null)
 returns table (id uuid, vendor_id uuid, live_name text, new_name text, created_at timestamptz, days_waiting integer,
                is_verified boolean, same_name integer)
 language plpgsql
 stable
 security definer
 set search_path to ''
as $function$
#variable_conflict use_column
begin
  perform admin.require_admin_role(array['super_admin', 'vendor_ops', 'support']::public.admin_role_type[]);
  return query
    select r.id, r.vendor_id, v.brand_name, r.new_name, r.created_at,
           floor(extract(epoch from now() - r.created_at) / 86400)::integer, v.is_verified,
           -- Other sellers already trading under this name: the case the review is for.
           (select count(*)::integer from public.vendor_profiles o
             where o.id <> r.vendor_id and lower(btrim(o.brand_name)) = lower(r.new_name))
      from admin.brand_name_requests r
      join public.vendor_profiles v on v.id = r.vendor_id
     where r.status = 'pending'
       and (p_after is null or (r.created_at, r.id) > (p_after, coalesce(p_after_id, '00000000-0000-0000-0000-000000000000'::uuid)))
     order by r.created_at, r.id
     limit least(greatest(coalesce(p_limit, 50), 1), 100);
end
$function$;

create or replace function public.admin_brand_name_decide(p_request uuid, p_approve boolean, p_reason text default null)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_vendor uuid;
  v_new    text;
  v_reason text := left(nullif(btrim(coalesce(p_reason, '')), ''), 500);
begin
  perform admin.require_admin_role(array['super_admin', 'vendor_ops', 'support']::public.admin_role_type[]);
  if p_request is null or p_approve is null then
    raise exception 'say which request, and approve or refuse' using errcode = '22023';
  end if;
  if not p_approve and v_reason is null then
    raise exception 'A refusal needs a reason the seller can act on' using errcode = '22023';
  end if;
  select r.vendor_id into v_vendor from admin.brand_name_requests r where r.id = p_request;
  perform 1 from public.vendor_profiles v where v.id = v_vendor for update;
  select r.new_name into v_new from admin.brand_name_requests r where r.id = p_request and r.status = 'pending' for update;
  if v_new is null then
    raise exception 'not_pending' using errcode = 'P0001';
  end if;

  perform set_config('cosora.audit_reason', coalesce(v_reason, 'business name approved'), true);
  update admin.brand_name_requests r
     set status = case when p_approve then 'approved' else 'refused' end, reason = v_reason,
         decided_at = now(), decided_by = auth.uid()
   where r.id = p_request;
  if p_approve then
    update public.vendor_profiles v set brand_name = v_new where v.id = v_vendor;
    -- Never tell a seller a name is live when it isn't.
    if (select v.brand_name from public.vendor_profiles v where v.id = v_vendor) is distinct from v_new then
      raise exception 'The new name was not saved' using errcode = 'P0001';
    end if;
    perform public.notify(v_vendor, 'registration_name_approved', 'Your new business name is live', 'Buyers now see it on your store and listings.', null);
  else
    perform public.notify(v_vendor, 'registration_name_refused', 'Your new business name wasn''t approved', v_reason, null);
  end if;
end
$function$;

-- The Registrations badge counts names too ("names"; the rest is the function as it was).
create or replace function public.admin_registration_queue_counts()
 returns jsonb
 language plpgsql
 stable
 security definer
 set search_path to ''
as $function$
declare
  v_cut timestamptz := now() - interval '5 days';
begin
  perform admin.require_admin_role(array['super_admin', 'vendor_ops', 'support', 'product_moderator']::public.admin_role_type[]);
  return jsonb_build_object(
    'approval', (select count(*) from public.vendor_registrations r where r.status = 'pending_review'),
    'documents', (select count(distinct d.vendor_id) from public.vendor_documents d where not d.verified and d.reviewed_at is null),
    'photos', (select count(*) from public.vendor_premises_photos ph where ph.status = 'under_review'),
    'names', (select count(*) from admin.brand_name_requests b where b.status = 'pending'),
    'overdue', (select count(*) from (
                  select r.vendor_id from public.vendor_registrations r where r.status = 'pending_review' and r.created_at < v_cut
                  union
                  select b.vendor_id from admin.brand_name_requests b where b.status = 'pending' and b.created_at < v_cut
                  union
                  select d.vendor_id from public.vendor_documents d
                   where not d.verified and d.reviewed_at is null and d.created_at < v_cut) o));
end
$function$;

do $grants$
declare f text;
begin
  foreach f in array array['public.request_brand_name_change(text)', 'public.withdraw_brand_name_change()', 'public.my_brand_name_request()',
                           'public.admin_brand_name_queue(integer, timestamptz, uuid)', 'public.admin_brand_name_decide(uuid, boolean, text)',
                           'public.admin_registration_queue_counts()'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end
$grants$;

-- Self-check. The whole flow through the API, signed in as a seller and as staff: tests/local/brand-name-review.spec.ts.
do $check$
begin
  if has_schema_privilege('authenticated', 'admin', 'usage') or has_table_privilege('authenticated', 'admin.brand_name_requests', 'select') then
    raise exception 'self-check: a browser can reach the requests table';
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_vendor_profiles_brand_name' and pg_get_triggerdef(oid) ~ 'CURRENT_USER') then
    raise exception 'self-check: the name guard is missing or doesn''t ask who is writing';
  end if;
  if has_function_privilege('anon', 'public.request_brand_name_change(text)', 'execute') then
    raise exception 'self-check: a visitor can ask for a name change';
  end if;
end
$check$;

commit;
