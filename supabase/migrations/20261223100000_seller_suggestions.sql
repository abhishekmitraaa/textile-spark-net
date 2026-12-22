-- The seller-side suggestions Mitra chose on 2026-12-23 (documentation/vendor-side-check-2026-12-23.md, "do the following:
-- for the 1 ... for 4 ... do the 6, 8, 9, 10, 11, 13"). The database half of 1, 4, 8, 9 and 10; the rest is the app.
--
-- Every function replaced here is production's definition as read on 2026-12-23 (md5 of pg_get_functiondef, carriage
-- returns stripped: listing_edit_rereview dd89ba43…, products_pause_guard 69e622cd…, apply_product_cap 836bf6ef…,
-- vendor_type_from_labels fbe557a2…, my_product_cap 6bc16854…, vendor_set_live_products c031b61e…,
-- vendor_keep_products 44396ba6…), changed only where a comment says so. CREATE OR REPLACE keeps their grants.

begin;

-- ── 9. "Out of stock": a seller hides a live listing and brings it back, no review either way ─────────────────────
-- A listing the seller hides is 'paused', like one over the plan's limit, so every buyer page already leaves it out.
-- paused_by_seller tells the two apart: the plan never brings back a listing the seller hid, and the seller can't
-- bring back one the plan paused (that is "Choose which stay live").

alter table public.products add column if not exists paused_by_seller boolean not null default false;

comment on column public.products.paused_by_seller is
  'True while the seller has marked the listing out of stock (status paused). Set only by product_set_out_of_stock().';

-- 1 and 9. A live listing whose only change is its price stays live (Mitra, 2026-12-23: "make it so that the change in
-- pricing doesnt have to go under the review"). Pricing is the price, the price it is marked down from, the unit and the
-- currency. Anything else still sends it back to review, as before.
CREATE OR REPLACE FUNCTION admin.listing_edit_rereview()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_entity   text := case tg_table_name when 'products' then 'product' when 'product_videos' then 'product_video' else 'catalogue' end;
  v_skip     text[] := array['id', 'vendor_id', 'status', 'rejection_reason', 'created_at', 'embedding'];
  v_old      jsonb;
  v_new      jsonb;
  v_changes  jsonb;
  v_was      text := old.status::text;
  v_approved boolean;
begin
  if coalesce(current_setting('role', true), '') <> 'authenticated' or auth.uid() is distinct from old.vendor_id then
    return new;
  end if;

  v_skip := v_skip || case tg_table_name
    -- Moderation, the plan's pausing, the counts other people move, and the name that follows category_id.
    -- paused_by_seller (2026-12-23): marking a listing out of stock isn't an edit.
    when 'products' then array['flagged_at', 'flag_reason', 'removed_at', 'removed_reason', 'paused_at', 'paused_from',
                               'views_count', 'enquiries_count', 'sold_count', 'rating_avg', 'reviews_count', 'category_name',
                               'paused_by_seller']
    when 'product_videos' then array['likes_count', 'views_count', 'rating', 'reviews']
    else array[]::text[]
  end;
  select v_skip || coalesce(array_agg(a.attname::text), '{}')
    into v_skip
    from pg_catalog.pg_attribute a
   where a.attrelid = tg_relid and a.attnum > 0 and not a.attisdropped and a.attgenerated <> '';

  v_old := to_jsonb(old) - v_skip;
  v_new := to_jsonb(new) - v_skip;
  select jsonb_object_agg(k, jsonb_build_object('from', v_old -> k, 'to', v_new -> k))
    into v_changes
    from jsonb_object_keys(v_new) as k
   where (v_old -> k) is distinct from (v_new -> k);

  if v_changes is null then
    -- Sent back to review unchanged (the vendor app's Save, before its pictures are added).
    if v_was = 'live' and new.status::text = 'under_review' then
      perform admin.listing_edit_note(v_entity, old.id, old.vendor_id, v_was, '{}'::jsonb);
    end if;
    return new;
  end if;

  -- 2026-12-23: a live listing's new price goes out as it is, and nothing waits for review.
  if tg_table_name = 'products' and v_was = 'live' and new.status::text = 'live'
     and not exists (select 1 from jsonb_object_keys(v_changes) as k
                      where k not in ('price_value', 'compare_at_price', 'unit', 'currency')) then
    return new;
  end if;

  if v_was = 'live' and new.status::text = 'live' then
    new.status := 'under_review';
  end if;

  v_approved := v_was in ('live', 'rejected')
             or (v_was = 'paused' and to_jsonb(old) ->> 'paused_from' = 'live');
  if v_approved or exists (select 1 from admin.listing_edits e
                            where e.entity = v_entity and e.entity_id = old.id and e.resolved_at is null) then
    perform admin.listing_edit_note(v_entity, old.id, old.vendor_id, v_was, v_changes);
  end if;
  return new;
end
$function$;

-- 9. The pause columns stay the server's. Changed: paused_by_seller is guarded with them and cleared with them; an edit
-- of a paused listing marks it for review only when more than its price changed (1).
CREATE OR REPLACE FUNCTION public.products_pause_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if current_user = 'authenticated' then
    if tg_op = 'INSERT' then
      new.paused_at := null;
      new.paused_from := null;
      new.paused_by_seller := false;
    else
      if (new.paused_at, new.paused_from, new.paused_by_seller) is distinct from (old.paused_at, old.paused_from, old.paused_by_seller) then
        raise exception 'Listings are paused and resumed by your plan. Use "Choose which stay live" on your Products page.'
          using errcode = '42501';
      end if;
      if old.status::text = 'paused' and new.status::text = 'paused'
         and (to_jsonb(new) - array['status', 'paused_at', 'paused_from', 'paused_by_seller', 'fts', 'search_text', 'embedding',
                                    'price_value', 'compare_at_price', 'unit', 'currency', 'views_count', 'enquiries_count',
                                    'sold_count', 'rating_avg', 'reviews_count', 'category_name', 'parent_category_name'])
             is distinct from
             (to_jsonb(old) - array['status', 'paused_at', 'paused_from', 'paused_by_seller', 'fts', 'search_text', 'embedding',
                                    'price_value', 'compare_at_price', 'unit', 'currency', 'views_count', 'enquiries_count',
                                    'sold_count', 'rating_avg', 'reviews_count', 'category_name', 'parent_category_name']) then
        new.paused_from := 'under_review';
      end if;
    end if;
  end if;

  if new.status::text <> 'paused' then
    new.paused_at := null;
    new.paused_from := null;
    new.paused_by_seller := false;
  else
    new.paused_at := coalesce(new.paused_at, now());
    if new.paused_from is null then
      new.paused_from := case when tg_op = 'UPDATE' and old.status::text = 'live' then 'live' else 'under_review' end;
    end if;
  end if;
  return new;
end
$function$;

-- 9. The plan brings back only the listings it paused. Changed: "and not p.paused_by_seller" in the resume list.
CREATE OR REPLACE FUNCTION admin.apply_product_cap(p_vendor uuid, p_pause boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_plan    text;
  v_name    text;
  v_cap     integer;
  v_keep    uuid[];
  v_active  integer;
  v_paused  integer := 0;
  v_resumed integer := 0;
  v_room    integer;
begin
  if p_vendor is null then
    return jsonb_build_object('paused', 0, 'resumed', 0);
  end if;
  -- The cap trigger's lock: no listing is added while the limit is being applied.
  perform pg_advisory_xact_lock(hashtext(p_vendor::text));

  select e.plan_id into v_plan from admin.vendor_effective_plan(p_vendor, now()) e;
  select p.name, coalesce((p.limits ->> 'product_cap')::int, -1) into v_name, v_cap
    from public.subscription_plans p where p.id = coalesce(v_plan, 'free');
  v_cap := coalesce(v_cap, -1);
  select coalesce(s.keep_product_ids, '{}') into v_keep from public.vendor_subscriptions s where s.vendor_id = p_vendor;
  v_keep := coalesce(v_keep, '{}');

  select count(*) into v_active from public.products p
   where p.vendor_id = p_vendor and p.status::text in ('live', 'under_review');

  if coalesce(p_pause, true) and admin.feature_on_for('subscription_lifecycle', p_vendor)
     and v_cap >= 0 and v_active > v_cap then
    with ranked as (
      select p.id, p.status::text as was,
             row_number() over (order by array_position(v_keep, p.id) nulls last,
                                         (p.status::text = 'live') desc, p.views_count desc nulls last,
                                         p.created_at, p.id) as rn
        from public.products p
       where p.vendor_id = p_vendor and p.status::text in ('live', 'under_review')
    )
    update public.products p
       set status = 'paused'::public.product_status, paused_at = now(), paused_from = r.was
      from ranked r
     where p.id = r.id and r.rn > v_cap;
    get diagnostics v_paused = row_count;
  elsif v_cap < 0 or v_active < v_cap then
    v_room := case when v_cap < 0 then null else v_cap - v_active end;
    with ranked as (
      select p.id, p.paused_from,
             row_number() over (order by array_position(v_keep, p.id) nulls last,
                                         (p.paused_from = 'live') desc, p.views_count desc nulls last,
                                         p.paused_at, p.id) as rn
        from public.products p
       where p.vendor_id = p_vendor and p.status::text = 'paused' and not p.paused_by_seller
    )
    update public.products p
       set status = r.paused_from::public.product_status, paused_at = null, paused_from = null
      from ranked r
     where p.id = r.id and (v_room is null or r.rn <= v_room);
    get diagnostics v_resumed = row_count;
  end if;

  if v_paused > 0 then
    -- The picks were for this change; the next one starts from the most viewed again.
    update public.vendor_subscriptions set keep_product_ids = null
     where vendor_id = p_vendor and keep_product_ids is not null;
    perform public.notify(p_vendor, 'listings_paused',
      case when v_paused = 1 then '1 listing is paused' else v_paused || ' listings are paused' end,
      'Your ' || coalesce(v_name, 'Free') || ' plan allows ' || v_cap || case when v_cap = 1 then ' listing' else ' listings' end
        || '. The rest are hidden from buyers, not deleted. Choose which stay live from Products, or upgrade to bring them all back.', null);
    perform public.notify_deliver(p_vendor, 'listings_paused',
      jsonb_build_object(
        'name', (select coalesce(nullif(btrim(v.brand_name), ''), 'there') from public.vendor_profiles v where v.id = p_vendor),
        'plan_name', coalesce(v_name, 'Free'),
        'paused', case when v_paused = 1 then '1 listing is' else v_paused || ' listings are' end,
        'allowed', v_cap || case when v_cap = 1 then ' listing' else ' listings' end),
      'listings_paused:' || p_vendor || ':' || to_char(now() at time zone 'Asia/Kolkata', 'YYYY-MM-DD'),
      array['email']);
  elsif v_resumed > 0 then
    perform public.notify(p_vendor, 'listings_resumed',
      case when v_resumed = 1 then '1 paused listing is back' else v_resumed || ' paused listings are back' end,
      'Your ' || coalesce(v_name, 'Free') || ' plan has room for them. Listings you edited while they were paused go through review first.', null);
  end if;

  return jsonb_build_object('plan_id', coalesce(v_plan, 'free'), 'cap', v_cap, 'paused', v_paused, 'resumed', v_resumed);
end
$function$;

-- 9. The plan's own count and choices leave out a listing the seller marked out of stock: it isn't "paused by the plan"
-- (my_product_cap's paused count), it isn't the plan's to bring back (vendor_set_live_products), and it isn't kept
-- for a coming plan (vendor_keep_products). Changed only where "paused_by_seller" appears.
CREATE OR REPLACE FUNCTION public.my_product_cap()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_me     uuid := auth.uid();
  e        record;
  v_name   text;
  v_cap    integer;
  v_active integer;
  v_paused integer;
  v_keep   uuid[];
  v_on     boolean;
  v_grace  interval;
  n_plan   text;
  n_name   text;
  n_cap    integer;
  n_at     timestamptz;
  n_reason text;
begin
  if v_me is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  v_on := admin.feature_on_for('subscription_lifecycle', v_me);
  v_grace := admin.grace_interval(v_me);
  select * into e from admin.vendor_effective_plan(v_me, now());
  select p.name, coalesce((p.limits ->> 'product_cap')::int, -1) into v_name, v_cap
    from public.subscription_plans p where p.id = e.plan_id;
  v_cap := coalesce(v_cap, -1);
  select count(*) filter (where p.status::text in ('live', 'under_review')),
         count(*) filter (where p.status::text = 'paused' and not p.paused_by_seller)
    into v_active, v_paused
    from public.products p where p.vendor_id = v_me;
  select s.keep_product_ids into v_keep from public.vendor_subscriptions s where s.vendor_id = v_me;

  if v_on and e.status in ('active', 'grace') and e.plan_id <> 'free' then
    if e.scheduled_plan_id is not null then
      n_plan := e.scheduled_plan_id; n_at := e.scheduled_from; n_reason := 'downgrade';
    elsif not coalesce(e.auto_renew, false) and e.raw_period_end <= now() + interval '7 days' then
      n_plan := 'free'; n_at := e.raw_period_end + v_grace; n_reason := 'plan_end';
    end if;
    if n_plan is not null then
      select p.name, coalesce((p.limits ->> 'product_cap')::int, -1) into n_name, n_cap
        from public.subscription_plans p where p.id = n_plan;
      if coalesce(n_cap, -1) < 0 or v_active <= n_cap then
        n_plan := null;
      end if;
    end if;
  end if;

  return jsonb_build_object(
    'available', v_on,
    'plan_id', e.plan_id, 'plan_name', v_name, 'cap', v_cap,
    'active', v_active, 'paused', v_paused,
    'keep_ids', coalesce(to_jsonb(v_keep), '[]'::jsonb),
    'next', case when n_plan is not null then jsonb_build_object(
              'reason', n_reason, 'plan_id', n_plan, 'plan_name', n_name, 'cap', n_cap, 'at', n_at) end);
end
$function$

;
CREATE OR REPLACE FUNCTION public.vendor_set_live_products(p_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_me      uuid := auth.uid();
  v_ids     uuid[];
  v_plan    text;
  v_name    text;
  v_cap     integer;
  v_paused  integer := 0;
  v_resumed integer := 0;
begin
  if v_me is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if not exists (select 1 from public.vendor_profiles v where v.id = v_me) then
    raise exception 'Only a vendor can choose which listings are live.' using errcode = '42501';
  end if;
  select coalesce(array_agg(distinct x), '{}') into v_ids from unnest(coalesce(p_ids, '{}')) x where x is not null;
  if cardinality(v_ids) > 1000 then
    raise exception 'Choose 1,000 listings or fewer at a time.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext(v_me::text));

  if exists (select 1 from unnest(v_ids) x
              where not exists (select 1 from public.products p
                                 where p.id = x and p.vendor_id = v_me and p.status::text in ('live', 'under_review', 'paused')
                                   and not p.paused_by_seller)) then
    raise exception 'Choose from your own published, in-review or paused listings. One you marked out of stock comes back with Show again.' using errcode = '22023';
  end if;

  select e.plan_id into v_plan from admin.vendor_effective_plan(v_me, now()) e;
  select p.name, coalesce((p.limits ->> 'product_cap')::int, -1) into v_name, v_cap
    from public.subscription_plans p where p.id = coalesce(v_plan, 'free');
  v_cap := coalesce(v_cap, -1);
  if v_cap >= 0 and cardinality(v_ids) > v_cap then
    raise exception 'Your % plan allows % listing(s); you chose %. Choose fewer, or upgrade your plan.',
      coalesce(v_name, 'Free'), v_cap, cardinality(v_ids) using errcode = 'P0001';
  end if;

  update public.products p
     set status = 'paused'::public.product_status, paused_at = now(), paused_from = p.status::text
   where p.vendor_id = v_me and p.status::text in ('live', 'under_review') and p.id <> all (v_ids);
  get diagnostics v_paused = row_count;
  update public.products p
     set status = p.paused_from::public.product_status, paused_at = null, paused_from = null
   where p.vendor_id = v_me and p.status::text = 'paused' and not p.paused_by_seller and p.id = any (v_ids);
  get diagnostics v_resumed = row_count;
  update public.vendor_subscriptions set keep_product_ids = null where vendor_id = v_me and keep_product_ids is not null;

  return jsonb_build_object('cap', v_cap, 'live', cardinality(v_ids), 'paused', v_paused, 'resumed', v_resumed);
end
$function$

;
CREATE OR REPLACE FUNCTION public.vendor_keep_products(p_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_me  uuid := auth.uid();
  v_ids uuid[];
begin
  if v_me is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  select coalesce(array_agg(d.x order by d.ord), '{}') into v_ids
    from (select distinct on (t.x) t.x, t.ord
            from unnest(coalesce(p_ids, '{}')) with ordinality as t(x, ord)
           where t.x is not null
           order by t.x, t.ord) d;
  if cardinality(v_ids) > 500 then
    raise exception 'Choose 500 listings or fewer.' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(v_ids) x
              where not exists (select 1 from public.products p
                                 where p.id = x and p.vendor_id = v_me and p.status::text in ('live', 'under_review', 'paused')
                                   and not p.paused_by_seller)) then
    raise exception 'Choose from your own published, in-review or paused listings. One you marked out of stock comes back with Show again.' using errcode = '22023';
  end if;
  update public.vendor_subscriptions set keep_product_ids = nullif(v_ids, '{}') where vendor_id = v_me;
  if not found then
    raise exception 'There is no plan change coming to choose listings for.' using errcode = 'P0001';
  end if;
  return jsonb_build_object('kept', cardinality(v_ids));
end
$function$

;

-- 9. Mark a live listing out of stock, or show it again. Out of stock it is hidden from buyers and takes no plan slot;
-- shown again it is live at once (it was approved and nothing changed), or back in review if it was edited meanwhile.
create or replace function public.product_set_out_of_stock(p_product uuid, p_out boolean)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_uid  uuid := (select auth.uid());
  v      record;
  v_plan text;
  v_cap  integer;
  v_used integer;
begin
  if v_uid is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  select p.id, p.vendor_id, p.status::text as status, p.paused_from, p.paused_by_seller, p.removed_at
    into v from public.products p where p.id = p_product for update;
  if not found or v.vendor_id is distinct from v_uid then
    raise exception 'This listing isn''t yours' using errcode = '42501';
  end if;
  if not coalesce(public.account_is_active(v_uid), false) then
    raise exception 'Your account can''t change listings right now' using errcode = '42501';
  end if;
  if v.removed_at is not null then
    raise exception 'Cosora removed this listing, so it can''t be changed.' using errcode = '42501';
  end if;

  if coalesce(p_out, false) then
    if v.status <> 'live' then
      raise exception 'Only a live listing can be marked out of stock' using errcode = '22023';
    end if;
    update public.products set status = 'paused'::public.product_status, paused_by_seller = true where id = p_product;
  else
    if v.status <> 'paused' or not v.paused_by_seller then
      raise exception 'This listing isn''t marked out of stock' using errcode = '22023';
    end if;
    -- The plan's limit, as enforce_product_cap() checks it for a browser (it doesn't run inside this function).
    perform pg_advisory_xact_lock(hashtext(v.vendor_id::text));
    v_plan := public.vendor_cap_plan(v.vendor_id);
    select coalesce((limits ->> 'product_cap')::int, -1) into v_cap from public.subscription_plans where id = v_plan;
    v_cap := coalesce(v_cap, -1);
    select count(*) into v_used from public.products
     where vendor_id = v.vendor_id and status::text in ('under_review', 'live') and id <> p_product;
    if v_cap >= 0 and v_used >= v_cap then
      raise exception 'Your plan allows % listed products and you have %. Hide another listing or upgrade to show this one.', v_cap, v_used
        using errcode = 'P0001', hint = 'product_limit';
    end if;
    update public.products set status = coalesce(v.paused_from, 'under_review')::public.product_status where id = p_product;
  end if;

  return jsonb_build_object('id', p_product, 'status', (select status::text from public.products where id = p_product));
end
$$;

revoke all on function public.product_set_out_of_stock(uuid, boolean) from public, anon;
grant execute on function public.product_set_out_of_stock(uuid, boolean) to authenticated;

-- ── 4. Basic allows 15 listings (Mitra, 2026-12-23: "raise the basic to 15"; it allowed 10, as Free does) ──────────
-- The plans page copy moves with it, and a Basic seller with listings paused under the old limit gets them back, as
-- 20261218140000 did for Silver. A seller whose registration waits is skipped.

update public.subscription_plans
   set limits  = jsonb_set(limits, '{product_cap}', '15'::jsonb),
       display = jsonb_set(display, '{products}', '"15"'::jsonb)
 where id = 'basic';

do $$
declare
  v uuid;
begin
  for v in
    select distinct p.vendor_id
      from public.products p
     where p.status = 'paused' and not p.paused_by_seller
       and (select e.plan_id from admin.vendor_effective_plan(p.vendor_id, now()) e) = 'basic'
       and not public.registration_held(p.vendor_id)
  loop
    perform admin.apply_product_cap(v, false);
  end loop;
end $$;

-- ── 8. A photo or PDF with a quote ────────────────────────────────────────────────────────────────────────────────
-- One file per quote, in the private quote-files bucket under the seller's own folder. Whoever may read the quote may
-- read its file: the seller, the buyer whose requirement it answers, and Cosora's staff (quotes_select decides).

alter table public.quotes
  add column if not exists file_path text,
  add column if not exists file_name text;

alter table public.quotes drop constraint if exists quotes_file_own_folder;
alter table public.quotes add constraint quotes_file_own_folder
  check (file_path is null or (split_part(file_path, '/', 1) = vendor_id::text and file_path !~ '\.\.'));
alter table public.quotes drop constraint if exists quotes_file_name_length;
alter table public.quotes add constraint quotes_file_name_length
  check (file_name is null or char_length(file_name) between 1 and 120);

create index if not exists quotes_file_path_idx on public.quotes (file_path) where file_path is not null;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('quote-files', 'quote-files', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Not a definer function: the quotes it can see are the ones the reader may see (quotes_select).
create or replace function public.quote_file_read_allowed(p_name text)
returns boolean
language sql
stable
set search_path to ''
as $$
  select coalesce((storage.foldername(p_name))[1] = (select auth.uid())::text, false)
      or exists (select 1 from public.quotes q where q.file_path = p_name);
$$;

revoke all on function public.quote_file_read_allowed(text) from public, anon;
grant execute on function public.quote_file_read_allowed(text) to authenticated;

drop policy if exists quote_files_insert on storage.objects;
create policy quote_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'quote-files'
              and (storage.foldername(name))[1] = (select auth.uid())::text
              and (select public.account_not_deleted((select auth.uid()))));

drop policy if exists quote_files_read on storage.objects;
create policy quote_files_read on storage.objects for select to authenticated
  using (bucket_id = 'quote-files' and (select public.quote_file_read_allowed(name)));

drop policy if exists quote_files_owner_delete on storage.objects;
create policy quote_files_owner_delete on storage.objects for delete to authenticated
  using (bucket_id = 'quote-files' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ── 10. Business categories in one style: title case, singular (Mitra, 2026-12-23) ────────────────────────────────
-- Seven labels read "Embroidery manufacturers" beside "Garment Manufacturer". The saved labels are renamed with them,
-- in profiles and in registration drafts; vendor_type_from_labels() knows both spellings, so a label sent from an app
-- open since before the change still counts.

CREATE OR REPLACE FUNCTION public.vendor_type_from_labels(p_labels text[], p_business_type text)
 RETURNS TABLE(primary_type text, capabilities text[])
 LANGUAGE sql
 IMMUTABLE PARALLEL SAFE
 SET search_path TO ''
AS $function$
  with l as (select unnest(coalesce(p_labels, '{}'::text[])) as label),
  g as (
    select case
             when label in ('Garment Manufacturer', 'Fabric Manufacturer', 'Accessories Manufacturer', 'Embroidery manufacturers', 'Printing manufacturers', 'Luxury/premium wear manufacturers', 'Home Textile Manufacturers', 'Export-grade manufacturers', 'Leather Goods Manufacturer', 'Footwear Manufacturer', 'Uniforms / Corporate Wear', 'Sportswear / Athleisure Manufacturer', 'Private Label Manufacturer', 'Made-to-Order / Custom Manufacturing', 'Recycled fabric manufacturers', 'Sustainable & organic wear manufacturers',
                            -- 2026-12-23 spellings
                            'Embroidery Manufacturer', 'Printing Manufacturer', 'Luxury / Premium Wear Manufacturer', 'Home Textile Manufacturer', 'Export-Grade Manufacturer', 'Recycled Fabric Manufacturer', 'Sustainable & Organic Wear Manufacturer') then 1
             when label in ('Textile Trader', 'Garment Wholesaler', 'Fabric Wholesaler', 'Export House', 'Import / Trading Company', 'Multi-brand Distributor') then 2
             when label in ('Apparel Retail Store', 'Online Fashion Retailer', 'Multi-brand Outlet', 'Boutique / Designer Studio', 'Departmental Store') then 3
             when label in ('Logistics & Shipping', 'Quality Inspection / Testing Lab', 'Fashion Designer / Consultant', 'Sourcing Agent', 'Buying House') then 4
           end as grp
      from l
  )
  select coalesce(
           (select case min(grp) when 1 then 'manufacturer' when 2 then 'trader_wholesaler'
                                 when 3 then 'retailer' when 4 then 'service_provider' end
              from g where grp is not null),
           case when lower(btrim(coalesce(p_business_type, ''))) like 'manufactur%' then 'manufacturer' end),
         coalesce(array(
           select distinct c.cap
             from (select case l.label
                            when 'Private Label Manufacturer' then 'private_label'
                            when 'Made-to-Order / Custom Manufacturing' then 'made_to_order'
                            when 'Export-grade manufacturers' then 'export_ready'
                            when 'Export-Grade Manufacturer' then 'export_ready'
                            when 'Export House' then 'export_ready'
                            when 'Recycled fabric manufacturers' then 'sustainable'
                            when 'Recycled Fabric Manufacturer' then 'sustainable'
                            when 'Sustainable & organic wear manufacturers' then 'sustainable'
                            when 'Sustainable & Organic Wear Manufacturer' then 'sustainable'
                          end as cap
                     from l) c
            where c.cap is not null
            order by c.cap), '{}'::text[]);
$function$;

create temporary table _category_renames (old_label text primary key, new_label text not null) on commit drop;
insert into _category_renames values
  ('Embroidery manufacturers', 'Embroidery Manufacturer'),
  ('Printing manufacturers', 'Printing Manufacturer'),
  ('Luxury/premium wear manufacturers', 'Luxury / Premium Wear Manufacturer'),
  ('Home Textile Manufacturers', 'Home Textile Manufacturer'),
  ('Export-grade manufacturers', 'Export-Grade Manufacturer'),
  ('Recycled fabric manufacturers', 'Recycled Fabric Manufacturer'),
  ('Sustainable & organic wear manufacturers', 'Sustainable & Organic Wear Manufacturer');

-- In each profile's own order, a label kept once.
update public.vendor_profiles v
   set category = (select array_agg(x.label order by x.first)
                     from (select coalesce(r.new_label, c.label) as label, min(c.ord) as first
                             from unnest(v.category) with ordinality as c(label, ord)
                             left join _category_renames r on r.old_label = c.label
                            group by 1) x)
 where v.category && (select array_agg(old_label) from _category_renames);

update public.vendor_profiles v
   set business_type = r.new_label
  from _category_renames r
 where v.business_type = r.old_label;

-- A registration in progress keeps its picks (exact quoted labels only).
do $$
declare
  r record;
begin
  for r in select old_label, new_label from _category_renames loop
    update public.seller_registration_drafts
       set answers = replace(answers::text, to_jsonb(r.old_label)::text, to_jsonb(r.new_label)::text)::jsonb
     where answers::text like '%' || to_jsonb(r.old_label)::text || '%';
  end loop;
end $$;

-- ── Self-checks ───────────────────────────────────────────────────────────────────────────────────────────────────
do $$
begin
  if (select limits ->> 'product_cap' from public.subscription_plans where id = 'basic') <> '15'
     or (select display ->> 'products' from public.subscription_plans where id = 'basic') <> '15' then
    raise exception 'basic plan self-check: product_cap and display.products must both be 15';
  end if;
  if exists (select 1 from public.vendor_profiles
              where category && array['Embroidery manufacturers', 'Printing manufacturers', 'Luxury/premium wear manufacturers',
                                      'Home Textile Manufacturers', 'Export-grade manufacturers', 'Recycled fabric manufacturers',
                                      'Sustainable & organic wear manufacturers']) then
    raise exception 'category self-check: an old label is still saved on a profile';
  end if;
  if (select primary_type from public.vendor_type_from_labels(array['Embroidery Manufacturer'], null)) <> 'manufacturer'
     or (select capabilities from public.vendor_type_from_labels(array['Export-Grade Manufacturer'], null)) <> array['export_ready'] then
    raise exception 'vendor_type_from_labels self-check failed';
  end if;
  if not exists (select 1 from storage.buckets where id = 'quote-files' and not public) then
    raise exception 'quote-files bucket self-check: must exist and be private';
  end if;
end $$;

commit;
