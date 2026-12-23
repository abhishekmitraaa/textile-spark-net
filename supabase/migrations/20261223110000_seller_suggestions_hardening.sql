-- Hardening of 20261223100000_seller_suggestions (released 2026-12-23), from the automated security review of that push.
--
-- 1. A quote's photo or PDF can't be swapped once a quote names it. The seller could delete their own file and upload a
--    new one at the same path after the buyer accepted (the delete policy only checked the folder), or save a quote naming
--    a path and upload the file later. storage_object_in_use() now knows the bucket, and both policies ask it, as the
--    product photo, catalogue, video and KYC buckets do (F-01, 2026-11-25).
--    A quote names only a file that is already there (quote_file_must_exist): a signed upload address got before the quote
--    was saved can't put a file on it later, after the buyer accepted. And a file a quote names can't be removed, moved
--    or overwritten by anyone, the storage service included (quote_file_pinned, a trigger on storage.objects, so a
--    signed upload address with upsert can't replace it either). Both take a lock on the path, so a quote saved while
--    its file is being deleted can't slip between the two checks.
-- 2. Changing a quote's file is a revision like any other: it moves updated_at and tells the buyer (quote_revised). The
--    app's accept now matches updated_at too, so a revision between the buyer looking and accepting is caught, a file
--    swapped and swapped back included. A seller's change puts an accepted or shortlisted quote back to pending (as
--    before, enforce_quote_update_roles), and now the buyer is told so: notify_quote_activity skipped every update
--    whose status changed, which hid exactly that case.
-- 6. A seller can't delete a quote the buyer accepted or shortlisted (quotes_delete_guard): deleting was the last way to
--    take one away unseen.
-- 4. A quote a seller saves gets the database's id and time (quotes_server_identity). A seller could delete a quote and
--    save it again under the same id and time, with a new file at the same path, and a buyer's accept of the old one
--    would have matched it.
-- 3. A live listing's price edit stays live only when the unit is one the form offers and the currency is "₹". unit and
--    currency are free text in the table, so a seller writing through the API could put words a buyer reads (a phone
--    number, a link) there and skip review. The same holds for a listing the seller marked out of stock.
--
-- Every function replaced here is production's definition as read on 2026-12-23 after 20261223100000 (md5 of
-- pg_get_functiondef, carriage returns stripped: storage_object_in_use 2decf075…, quotes_touch_updated_at 54b8c14e…,
-- admin.notify_quote_activity 81a7c848…, admin.listing_edit_rereview 60528966…, products_pause_guard e468edf7…), changed
-- only where a comment says so. CREATE OR REPLACE keeps their grants.

begin;

-- ── 3. The units the listing form offers (unitOptionsFor in src/lib/uploadForm.ts; the plurals are registration's old
--       ones). A new unit goes here with moqWithUnit() and public.moq_text(). ──────────────────────────────────────────
create or replace function public.listing_unit_known(p_unit text)
returns boolean
language sql
immutable
set search_path to ''
as $$
  select p_unit is null
      or p_unit in ('yard', 'meter', 'kg', 'piece', 'dozen', 'set', 'pair', 'litre', 'cone', 'roll', 'carton', 'pack',
                    'project', 'hour', 'day', 'month', 'pieces', 'meters', 'sets', 'pairs');
$$;
revoke all on function public.listing_unit_known(text) from public, anon;
grant execute on function public.listing_unit_known(text) to authenticated, service_role;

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
  -- Hardened (20261223110000): a changed unit must be one the form offers and a changed currency "₹"; both are free text
  -- in the table, and words a buyer reads go through review.
  if tg_table_name = 'products' and v_was = 'live' and new.status::text = 'live'
     and not exists (select 1 from jsonb_object_keys(v_changes) as k
                      where k not in ('price_value', 'compare_at_price', 'unit', 'currency'))
     and (not (v_changes ? 'unit') or public.listing_unit_known(v_new ->> 'unit'))
     and (not (v_changes ? 'currency') or coalesce(v_new ->> 'currency', '₹') = '₹') then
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
      -- Hardened (20261223110000): a unit the form doesn't offer, or a currency other than "₹", is an edit for review too.
      if old.status::text = 'paused' and new.status::text = 'paused'
         and ((to_jsonb(new) - array['status', 'paused_at', 'paused_from', 'paused_by_seller', 'fts', 'search_text', 'embedding',
                                     'price_value', 'compare_at_price', 'unit', 'currency', 'views_count', 'enquiries_count',
                                     'sold_count', 'rating_avg', 'reviews_count', 'category_name', 'parent_category_name'])
              is distinct from
              (to_jsonb(old) - array['status', 'paused_at', 'paused_from', 'paused_by_seller', 'fts', 'search_text', 'embedding',
                                     'price_value', 'compare_at_price', 'unit', 'currency', 'views_count', 'enquiries_count',
                                     'sold_count', 'rating_avg', 'reviews_count', 'category_name', 'parent_category_name'])
              or (new.unit is distinct from old.unit and not public.listing_unit_known(new.unit))
              or (new.currency is distinct from old.currency and coalesce(new.currency, '₹') <> '₹')) then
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

-- ── 1. A quote's file is pinned once a quote names it ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.storage_object_in_use(p_bucket text, p_name text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with s as (select '/storage/v1/object/public/' || p_bucket || '/' || p_name as tail,
                    split_part(p_name, '/', 1) as owner)
  select case p_bucket
    when 'product-images' then exists (
      select 1 from public.product_images pi join public.products p on p.id = pi.product_id, s
       where right(pi.url, length(s.tail)) = s.tail and p.vendor_id::text = s.owner)
    or exists ( -- a requirement photo (product-images/<buyer>/rfq/...), live or waiting for review (run-1 F17)
           select 1 from public.rfqs r, s
            where r.buyer_id::text = s.owner
              and (right(r.image, length(s.tail)) = s.tail
                   or exists (select 1 from unnest(r.images) u where right(u, length(s.tail)) = s.tail)))
      or exists (
           select 1 from public.rfq_submissions rs, s
            where rs.buyer_id::text = s.owner
              and (right(rs.image, length(s.tail)) = s.tail
                   or exists (select 1 from unnest(rs.images) u where right(u, length(s.tail)) = s.tail)))
    when 'catalogues' then exists (
      select 1 from public.catalogues c, s
       where c.vendor_id::text = s.owner
         and (right(c.file_url, length(s.tail)) = s.tail or right(c.cover_url, length(s.tail)) = s.tail))
    when 'product-videos' then exists (
      select 1 from public.product_videos v, s
       where v.vendor_id::text = s.owner
         and (right(v.video_url, length(s.tail)) = s.tail or right(v.thumbnail_url, length(s.tail)) = s.tail))
    when 'product-files' then exists (
      select 1 from public.product_documents d join public.products p on p.id = d.product_id, s
       where d.path = p_name and p.vendor_id::text = s.owner)
    -- F-01: any KYC document (in review or verified), any archived verified document, and any signed agreement pins
    -- its object.
    when 'business-docs' then (
      exists (
        select 1 from public.vendor_documents vd, s
         where vd.vendor_id::text = s.owner
           and (vd.file_url = p_name or right(vd.file_url, length(p_name) + 1) = '/' || p_name))
      or exists (
        select 1 from admin.vendor_documents_archive va, s
         where va.vendor_id::text = s.owner
           and (va.file_url = p_name or right(va.file_url, length(p_name) + 1) = '/' || p_name))
      or exists (
        select 1 from public.vendor_contracts vc, s
         where vc.vendor_id::text = s.owner
           and (vc.signature_url = p_name or right(vc.signature_url, length(p_name) + 1) = '/' || p_name)))
    -- 20261223110000: a quote's photo or PDF, whatever the quote's status.
    when 'quote-files' then exists (
      select 1 from public.quotes q, s
       where q.vendor_id::text = s.owner and q.file_path = p_name)
    else false
  end
$function$;

-- Upload only to a path no quote names yet (no file appearing on an accepted quote later), and delete only a file no
-- quote names (removeQuoteFile() runs when the quote failed to save, so it still works). There is no update policy for
-- the bucket, so nothing overwrites a file in place.
drop policy if exists quote_files_insert on storage.objects;
create policy quote_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'quote-files'
              and (storage.foldername(name))[1] = (select auth.uid())::text
              and (select public.account_not_deleted((select auth.uid())))
              and not public.storage_object_in_use(bucket_id, name));

drop policy if exists quote_files_owner_delete on storage.objects;
create policy quote_files_owner_delete on storage.objects for delete to authenticated
  using (bucket_id = 'quote-files'
         and (storage.foldername(name))[1] = (select auth.uid())::text
         and not public.storage_object_in_use(bucket_id, name));

create or replace function public.quote_file_must_exist()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  if new.file_path is not null and (tg_op = 'INSERT' or new.file_path is distinct from old.file_path) then
    -- The same lock as quote_file_pinned(): a delete of the file running now finishes first, and is seen.
    perform pg_advisory_xact_lock(hashtextextended('quote-files/' || new.file_path, 0));
    if not exists (select 1 from storage.objects o where o.bucket_id = 'quote-files' and o.name = new.file_path) then
      raise exception 'Upload the file before saving the quote.' using errcode = '23514';
    end if;
  end if;
  return new;
end
$$;
revoke all on function public.quote_file_must_exist() from public, anon, authenticated;

create or replace trigger trg_quotes_file_exists
  before insert or update of file_path on public.quotes
  for each row execute function public.quote_file_must_exist();

-- A file a quote names stays as it was: not deleted, moved or overwritten, whoever asks.
create or replace function public.quote_file_pinned()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('quote-files/' || old.name, 0));
  if exists (select 1 from public.quotes q where q.file_path = old.name)
     or (tg_op = 'UPDATE' and new.bucket_id = 'quote-files' and new.name <> old.name
         and exists (select 1 from public.quotes q where q.file_path = new.name)) then
    raise exception 'This file belongs to a quote, so it can''t be changed or removed.' using errcode = '42501';
  end if;
  return case tg_op when 'DELETE' then old else new end;
end
$$;
revoke all on function public.quote_file_pinned() from public, anon, authenticated;

create or replace trigger trg_quote_file_pinned
  before delete or update of name, bucket_id, version on storage.objects
  for each row when (old.bucket_id = 'quote-files')
  execute function public.quote_file_pinned();

-- ── 4. A saved quote's id and time are the database's ──────────────────────────────────────────────────────────────
create or replace function public.quotes_server_identity()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  if current_user = 'authenticated' then
    new.id := gen_random_uuid();
    new.created_at := now();
  end if;
  return new;
end
$$;
revoke all on function public.quotes_server_identity() from public, anon, authenticated;

create or replace trigger trg_quotes_server_identity
  before insert on public.quotes
  for each row execute function public.quotes_server_identity();

-- ── 2. A new file is a revision ───────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.quotes_touch_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'INSERT' then
    new.updated_at := null;
  -- 20261223110000: the quote's file (file_path, file_name) counts as a change of terms.
  elsif (new.price_per_unit, new.price_inr, new.moq, new.lead_time, new.sampling_cost, new.sample_timeline,
         new.fabric, new.comment, new.currency, new.file_path, new.file_name)
        is distinct from
        (old.price_per_unit, old.price_inr, old.moq, old.lead_time, old.sampling_cost, old.sample_timeline,
         old.fabric, old.comment, old.currency, old.file_path, old.file_name) then
    new.updated_at := now();
  else
    new.updated_at := old.updated_at;
  end if;
  return new;
end
$function$;

CREATE OR REPLACE FUNCTION admin.notify_quote_activity()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_rfq      record;
  v_brand    text;
  v_link     text;
  v_accepted boolean := false;
begin
  begin
    if tg_op = 'UPDATE' then
      -- What the seller does only: the buyer's own decisions (accept, shortlist, reject) aren't news to the buyer.
      -- 20261223110000: a revision is any change of terms, the INR price and the file included; and a seller taking an
      -- accepted or shortlisted quote back to pending is told even with no term changed (enforce_quote_update_roles lets
      -- a seller set pending). This used to return early whenever the status changed, which hid both.
      if (new.price_per_unit, new.price_inr, new.moq, new.lead_time, new.sampling_cost, new.sample_timeline, new.fabric,
          new.comment, new.currency, new.file_path, new.file_name)
         is not distinct from
         (old.price_per_unit, old.price_inr, old.moq, old.lead_time, old.sampling_cost, old.sample_timeline, old.fabric,
          old.comment, old.currency, old.file_path, old.file_name)
         and not (old.status in ('accepted', 'shortlisted') and new.status = 'pending'
                  and auth.uid() is not distinct from old.vendor_id) then
        return new;
      end if;
      if new.status not in ('pending', 'shortlisted') then
        return new;
      end if;
      v_accepted := old.status = 'accepted';
    end if;

    select r.id, r.buyer_id, r.vendor_id, r.title into v_rfq from public.rfqs r where r.id = new.rfq_id;
    if not found then
      return new;
    end if;
    select vp.brand_name into v_brand from public.vendor_profiles vp where vp.id = new.vendor_id;
    v_link := '/requirement/my-quotes?view=' || case when v_rfq.vendor_id is not null then 'direct' else 'received' end
              || '&rfq=' || v_rfq.id::text;

    perform admin.notify_activity(
      v_rfq.buyer_id,
      case when tg_op = 'INSERT' then 'quote_received' else 'quote_revised' end,
      case when tg_op = 'INSERT' then 'New quote on your requirement'
           when v_accepted then 'A seller changed a quote you accepted'
           else 'A seller updated their quote' end,
      concat_ws(' · ', nullif(btrim(v_brand), ''), nullif(btrim(v_rfq.title), '')),
      v_link,
      new.vendor_id,
      -- Its own key for "a quote you accepted changed": a later routine revision neither overwrites it nor, within 30
      -- seconds, drops it (notify_activity's burst rule is per key).
      case when v_accepted then 'quote_accepted_changed:' else 'quote:' end || v_rfq.id::text || ':' || new.vendor_id::text);
  exception when others then
    insert into admin.notify_failures (source, ref, sqlstate, message)
    values ('quote_' || lower(tg_op), new.id::text, sqlstate, left(sqlerrm, 500));
  end;
  return new;
end
$function$;

-- Every update (5, below): a column list misses a status a BEFORE trigger changed.
create or replace trigger trg_quotes_notify_revised
  after update on public.quotes for each row execute function admin.notify_quote_activity();

-- ── 5. Every seller update is seen, and the accepted-quote notice isn't capped ───────────────────────────────────────
-- enforce_quote_update_roles puts an accepted quote back to pending on any other column a seller writes; a trigger
-- watching named columns missed that when the seller wrote a column outside the list. The notice trigger now runs on
-- every update (the function returns early unless a term changed or the seller took the quote back), a browser's
-- updated_at alone no longer counts as a change, and the accepted-quote notice is outside notify_activity's 20-a-day cap
-- per seller and buyer. Production's bodies as read on 2026-12-23: enforce_quote_update_roles 0801e2f3…,
-- admin.notify_activity d01f7efa…; changed only where a comment says so.
CREATE OR REPLACE FUNCTION public.enforce_quote_update_roles()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_uid    uuid := auth.uid();
  v_vendor boolean;
  v_owner  boolean;
begin
  if current_user <> 'authenticated' then
    return new;
  end if;
  if coalesce(public.is_admin(), false) then
    return new;
  end if;

  if new.id is distinct from old.id
     or new.rfq_id is distinct from old.rfq_id
     or new.vendor_id is distinct from old.vendor_id
     or new.created_at is distinct from old.created_at then
    raise exception 'A quote''s request, vendor and creation time can''t be changed'
      using errcode = '42501';
  end if;

  v_vendor := old.vendor_id = v_uid;
  v_owner  := coalesce(public.owns_rfq(old.rfq_id), false);

  -- Revised terms go back to the buyer. updated_at is the database's (quotes_touch_updated_at), so a browser's
  -- updated_at alone changes nothing and doesn't move the quote (20261223110000).
  -- Revised terms go back to the buyer. Without this a vendor could raise the
  -- price of a quote the buyer had accepted, and it would stay "accepted" at a
  -- price nobody agreed to (and count in Total Order Value).
  if v_vendor and not v_owner
     and (to_jsonb(new) - array['status', 'updated_at']) is distinct from (to_jsonb(old) - array['status', 'updated_at']) then
    new.status := 'pending';
  end if;

  if new.status is distinct from old.status
     and not (v_owner or (v_vendor and new.status = 'pending')) then
    raise exception 'Only the buyer who posted the request can shortlist, accept or reject a quote'
      using errcode = '42501';
  end if;

  if not v_vendor and (to_jsonb(new) - array['status', 'updated_at']) is distinct from (to_jsonb(old) - array['status', 'updated_at']) then
    raise exception 'Only the vendor who sent a quote can change its price or terms'
      using errcode = '42501';
  end if;

  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION admin.notify_activity(p_profile uuid, p_kind text, p_title text, p_body text, p_link text, p_actor uuid, p_dedupe_key text, p_audience text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    -- 20261223110000: except the notice that a quote the buyer accepted changed ('quote_accepted_changed:'): a seller
    -- could fill the cap first and then take the quote back silently. Each one needs the buyer to have accepted again.
    if not exists (select 1 from public.notifications n
                    where n.profile_id = p_profile and n.dedupe_key = p_dedupe_key and not n.read)
       and coalesce(p_dedupe_key, '') not like 'quote\_accepted\_changed:%'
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

-- ── 6. A seller can't delete a quote the buyer accepted or shortlisted ────────────────────────────────────────────
-- Deleting was the one way left to take an accepted quote away without the buyer being told (the app offers no delete;
-- quotes_delete lets a seller delete their own). An accepted quote is also the order Total Order Value counts. The seller
-- changes it instead, which puts it back to pending and tells the buyer (5); a pending or rejected one can still go.
-- Only the seller's own delete is refused: staff, jobs and cascades pass.
create or replace function public.quotes_delete_guard()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  if current_user = 'authenticated' and auth.uid() is not distinct from old.vendor_id
     and old.status::text in ('accepted', 'shortlisted') then
    raise exception 'The buyer has accepted or shortlisted this quote, so it can''t be deleted. Change it instead, and the buyer will be told.'
      using errcode = '42501';
  end if;
  return old;
end
$$;
revoke all on function public.quotes_delete_guard() from public, anon, authenticated;

create or replace trigger trg_quotes_delete_guard
  before delete on public.quotes
  for each row execute function public.quotes_delete_guard();

-- ── Self-checks ───────────────────────────────────────────────────────────────────────────────────────────────────
do $$
begin
  if not public.listing_unit_known('piece') or not public.listing_unit_known(null) or public.listing_unit_known('call me') then
    raise exception 'listing_unit_known self-check failed';
  end if;
  if position('quote-files' in pg_get_functiondef('public.storage_object_in_use(text,text)'::regprocedure)) = 0 then
    raise exception 'storage_object_in_use self-check: no quote-files branch';
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and policyname = 'quote_files_owner_delete'
                  and qual like '%storage_object_in_use%')
     or not exists (select 1 from pg_policies where schemaname = 'storage' and policyname = 'quote_files_insert'
                     and with_check like '%storage_object_in_use%') then
    raise exception 'quote-files policy self-check failed';
  end if;
  if pg_get_triggerdef((select oid from pg_trigger where tgname = 'trg_quotes_notify_revised')) like '%UPDATE OF%' then
    raise exception 'trg_quotes_notify_revised self-check: must watch every update';
  end if;
  if exists (select 1 from pg_policies where schemaname = 'storage' and cmd = 'UPDATE' and permissive = 'PERMISSIVE'
              and coalesce(qual, '') || coalesce(with_check, '') like '%quote-files%') then
    raise exception 'quote-files must have no update policy';
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_quotes_file_exists' and tgrelid = 'public.quotes'::regclass)
     or not exists (select 1 from pg_trigger where tgname = 'trg_quote_file_pinned' and tgrelid = 'storage.objects'::regclass)
     or not exists (select 1 from pg_trigger where tgname = 'trg_quotes_server_identity' and tgrelid = 'public.quotes'::regclass)
     or not exists (select 1 from pg_trigger where tgname = 'trg_quotes_delete_guard' and tgrelid = 'public.quotes'::regclass) then
    raise exception 'quote file triggers self-check: missing';
  end if;
end $$;

commit;
