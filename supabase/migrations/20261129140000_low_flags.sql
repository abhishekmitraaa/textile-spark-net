-- securityflags.md, the Low rows (Mitra, 2026-11-29: "fix the task with lo proirity").
-- Plan: documentation/low-flags-plan-2026-11-29.md. Each part is independent; the self-check at the end covers all.
--
--  1. A manager grants only team roles, and never to a former super admin or manager (run-1 F10; Mitra: "the
--     managers should only be able to assign which are lower to them / team roles").
--  2. A like can't be moved to another video (run-1 F13): browsers lose UPDATE on video_likes.
--  3. A requirement photo can't be swapped after review (run-1 F17): storage_object_in_use() pins product-images
--     objects that a requirement or a requirement submission of the same buyer points at.
--  4. ad_category_benchmarks' guard is coalesced (run-1 F11): a signed-out caller gets null.
--  5. The carousel's public read honours starts_at.
--  6. Requirement and review photos written by a browser must be this project's Storage.
--  7. created_at is the server's on messages, profiles, buyer_profiles and vendor_documents (run-1 F15).
--  8. A review's display name comes from the author's profile, not the browser.
--  9. The Admin Log keeps that a seller's private field changed, never its value (Mitra: "Mask them").
-- 10. Staff read quotes, requirements, calls, listings and ads only in the roles whose Cosora-Admin section shows
--     them (audit run-2 F-04 read half; Mitra: "Narrow them now").
-- 11. Chat messages are at most 4,000 characters.
-- 12. The business-docs bucket takes PDFs and pictures up to 10 MB.
-- 13. Visitors can't select a buyer's PAN, GSTIN, street or pincode (RLS already returned no rows).
-- 14. The site-config and FAQ snapshot triggers call their own project, not production's address.
--
-- Functions are patched from their live text (pg_get_functiondef, CR stripped: production bodies carry CRLF), and
-- each anchor must be found exactly once, so a body that moved on since this file was written stops the migration.

create or replace function pg_temp.patch_function(p_fn regprocedure, p_from text, p_to text)
returns void
language plpgsql
as $$
declare
  v_def text := replace(pg_get_functiondef(p_fn), E'\r\n', E'\n');
  v_n   int  := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
begin
  if v_n = 0 and position(p_to in v_def) > 0 then
    return;  -- already patched (the file is run again)
  end if;
  if v_n <> 1 then
    raise exception 'patch %: anchor found % times: %', p_fn, v_n, p_from;
  end if;
  execute replace(v_def, p_from, p_to);
end
$$;

-- ── 1. Managers grant team roles only ───────────────────────────────────────────────────────────────────────────
-- Before: a manager could re-grant anyone whose admin row was inactive, a deactivated super admin or manager included.
select pg_temp.patch_function('public.admin_grant(uuid, public.admin_role_type)'::regprocedure,
  'and (not coalesce(v_prev_active, false) or admin.is_team_role(v_prev))',
  'and (v_prev is null or admin.is_team_role(v_prev))');

-- A manager isn't offered an account they couldn't grant.
select pg_temp.patch_function('public.admin_search_candidates(text)'::regprocedure,
  'and not exists (select 1 from admin.admin_users au where au.id = p.id and au.is_active)',
  'and not exists (select 1 from admin.admin_users au where au.id = p.id and au.is_active)
       and not (public.admin_role() = ''manager''
                and exists (select 1 from admin.admin_users au where au.id = p.id and not admin.is_team_role(au.admin_role)))');

-- ── 2. A like stays on its video ─────────────────────────────────────────────────────────────────────────────────
-- trg_video_likes_count counts inserts and deletes; an UPDATE of video_id moved a like without either, so one
-- account could add a like to any number of videos. The app only inserts and deletes.
revoke update on public.video_likes from anon, authenticated;

-- ── 3. Requirement photos are pinned once a requirement points at them ──────────────────────────────────────────
select pg_temp.patch_function('public.storage_object_in_use(text, text)'::regprocedure,
  E'when ''catalogues'' then',
  E'or exists ( -- a requirement photo (product-images/<buyer>/rfq/...), live or waiting for review (run-1 F17)
           select 1 from public.rfqs r, s
            where r.buyer_id::text = s.owner
              and (right(r.image, length(s.tail)) = s.tail
                   or exists (select 1 from unnest(r.images) u where right(u, length(s.tail)) = s.tail)))
      or exists (
           select 1 from public.rfq_submissions rs, s
            where rs.buyer_id::text = s.owner
              and (right(rs.image, length(s.tail)) = s.tail
                   or exists (select 1 from unnest(rs.images) u where right(u, length(s.tail)) = s.tail)))
    when ''catalogues'' then');

-- ── 4. ad_category_benchmarks answers its own seller or staff, never a signed-out caller ────────────────────────
select pg_temp.patch_function('public.ad_category_benchmarks'::regproc::oid::regprocedure,
  'if not (vid = auth.uid() or public.is_admin()) then return null; end if;',
  'if not coalesce(vid = auth.uid() or public.is_admin(), false) then return null; end if;');

-- ── 5. A carousel pick shows from its start ──────────────────────────────────────────────────────────────────────
alter policy hero_slides_public_read on public.hero_slides
  using ((ends_at is null or ends_at > now()) and (starts_at is null or starts_at <= now()));

-- ── 6. Browser-written photo addresses are this project's Storage ───────────────────────────────────────────────
-- Judged for a signed-in request's new or changed value (the request's role, as admin.image_urls_check does through
-- admin.trusted_caller); jobs, migrations and the service role aren't. Definer, because a browser can't reach the
-- admin schema. A moderator approving a submission copies pictures that were judged when the buyer sent them (no
-- pending submission on production holds an outside one, 2026-11-29). Two old requirements hold an outside address;
-- they stay until their buyer changes the picture.
create or replace function admin.photo_urls_check()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_new text[];
  v_old text[];
begin
  if admin.trusted_caller() then
    return new;
  end if;
  if tg_table_name = 'product_reviews' then
    v_new := coalesce(new.photos, '{}');
    v_old := case when tg_op = 'UPDATE' then coalesce(old.photos, '{}') end;
  else  -- rfqs, rfq_submissions
    v_new := coalesce(new.images, '{}') || coalesce(array[new.image], '{}');
    v_old := case when tg_op = 'UPDATE' then coalesce(old.images, '{}') || coalesce(array[old.image], '{}') end;
  end if;
  if (tg_op = 'INSERT' or v_new is distinct from v_old)
     and exists (select 1 from unnest(v_new) u where u is not null and u <> '' and not admin.own_storage_url(u)) then
    raise exception 'Pictures must be uploaded to Cosora.' using errcode = '22023', hint = 'outside_picture';
  end if;
  return new;
end
$function$;
revoke all on function admin.photo_urls_check() from public, anon, authenticated;

create or replace trigger trg_rfqs_photo_urls before insert or update of image, images on public.rfqs
  for each row execute function admin.photo_urls_check();
create or replace trigger trg_rfq_submissions_photo_urls before insert or update of image, images on public.rfq_submissions
  for each row execute function admin.photo_urls_check();
create or replace trigger trg_product_reviews_photo_urls before insert or update of photos on public.product_reviews
  for each row execute function admin.photo_urls_check();

-- ── 7. created_at is the server's ───────────────────────────────────────────────────────────────────────────────
-- public.created_at_guard() (live on rfqs and the review tables) acts only for a browser. A future-dated message
-- moved the other person's read marker; staff read the other three dates.
create or replace trigger trg_messages_created_at before insert or update on public.messages
  for each row execute function public.created_at_guard();
create or replace trigger trg_profiles_created_at before insert or update on public.profiles
  for each row execute function public.created_at_guard();
create or replace trigger trg_buyer_profiles_created_at before insert or update on public.buyer_profiles
  for each row execute function public.created_at_guard();
create or replace trigger trg_vendor_documents_created_at before insert or update on public.vendor_documents
  for each row execute function public.created_at_guard();

-- ── 8. A review's name is its author's ──────────────────────────────────────────────────────────────────────────
-- Same order the app used: the buyer's display name, else the account's name, else "Cosora Buyer" (never part of
-- an email). Invoker: the author reads their own buyer_profiles row and profiles' public name.
create or replace function admin.review_author_fill()
returns trigger
language plpgsql
set search_path to ''
as $function$
declare
  v_display text;
  v_company text;
  v_full    text;
begin
  if current_user <> 'authenticated' then
    return new;  -- anonymize_account() and other server writers keep their value
  end if;
  select nullif(btrim(bp.display_name), ''), nullif(btrim(bp.company), '')
    into v_display, v_company
    from public.buyer_profiles bp where bp.id = new.buyer_id;
  select nullif(btrim(p.full_name), '') into v_full from public.profiles p where p.id = new.buyer_id;
  new.reviewer_name := coalesce(v_display, v_full, 'Cosora Buyer');
  if tg_table_name = 'reviews' then
    new.reviewer_company := v_company;
  end if;
  return new;
end
$function$;
revoke all on function admin.review_author_fill() from public, anon, authenticated;

create or replace trigger trg_reviews_author before insert or update on public.reviews
  for each row execute function admin.review_author_fill();
create or replace trigger trg_product_reviews_author before insert or update on public.product_reviews
  for each row execute function admin.review_author_fill();
create or replace trigger trg_service_reviews_author before insert or update on public.service_reviews
  for each row execute function admin.review_author_fill();

-- ── 9. The Admin Log masks a seller's private fields ────────────────────────────────────────────────────────────
-- The eight fields admin_vendor_private() guards. A change is still recorded (who, when, which field); a value
-- that was there reads "[hidden]", an empty one stays null. No existing row holds one (checked 2026-11-29: the
-- log has no vendor_profiles rows), and the log is append-only, so nothing is rewritten.
create or replace function admin.audit_mask(p jsonb)
returns jsonb
language sql
immutable
set search_path to ''
as $$
  select case when p is null or p = 'null'::jsonb then p else to_jsonb('[hidden]'::text) end
$$;
-- Not revoked from PUBLIC: audit_row_change() (definer) calls it as its owner, and browsers can't reach schema admin.

select pg_temp.patch_function('admin.audit_row_change()'::regprocedure,
  E'  insert into admin.audit_log\n',
  E'  -- A seller''s private fields: that they changed, never their value (Mitra, 2026-11-29).\n'
  || E'  if tg_table_name = ''vendor_profiles'' then\n'
  || E'    select jsonb_object_agg(e.k, case\n'
  || E'             when e.k <> all (array[''pan'', ''owner_email'', ''phone'', ''whatsapp'', ''address_line'', ''area'', ''landmark'', ''postal_code'']) then e.v\n'
  || E'             when tg_op = ''UPDATE'' then jsonb_build_object(''from'', admin.audit_mask(e.v -> ''from''), ''to'', admin.audit_mask(e.v -> ''to''))\n'
  || E'             else admin.audit_mask(e.v) end)\n'
  || E'      into v_changes\n'
  || E'      from jsonb_each(v_changes) as e(k, v);\n'
  || E'  end if;\n\n'
  || E'  insert into admin.audit_log\n');

-- ── 10. Staff reads name their roles ────────────────────────────────────────────────────────────────────────────
-- Each read policy's bare is_admin() arm becomes the roles whose Cosora-Admin section reads the table
-- (SECTION_READ in Cosora-Admin's roles.ts, 2026-11-29). Products: the products section and the ad review queue
-- (it shows the promoted listing); videos: the videos section and the products page's details; catalogues: the
-- catalogues section; ads: the ads section. Cosora-Admin reads quotes, requirements and calls only through definer
-- functions; their arms keep the roles whose pages show them (support, requirement review, leads), and
-- rfq_attachment_read_allowed() (invoker) lets those staff open reference pictures.
do $reads$
declare
  v_bare constant text := '( SELECT is_admin() AS is_admin)';
  v_rec  record;
  v_qual text;
  v_n    int;
  v_role text;
begin
  for v_rec in
    select * from (values
      ('products',       'products_select',       'super_admin,product_moderator,manager,support,ads_moderator'),
      ('product_images', 'pimages_select',        'super_admin,product_moderator,manager,support,ads_moderator'),
      ('product_videos', 'pvideos_select',        'super_admin,product_moderator,manager,support'),
      ('catalogues',     'catalogues_select',     'super_admin,product_moderator,support'),
      ('advertisements', 'advertisements_select', 'super_admin,ads_moderator,support'),
      ('rfqs',           'rfqs_select',           'super_admin,support,product_moderator,manager,vendor_ops'),
      ('quotes',         'quotes_select',         'super_admin,support,product_moderator,manager,vendor_ops'),
      ('calls',          'calls_select',          'super_admin,support')
    ) as t(tbl, pol, roles)
  loop
    select pg_get_expr(p.polqual, p.polrelid) into v_qual
      from pg_policy p where p.polrelid = ('public.' || v_rec.tbl)::regclass and p.polname = v_rec.pol;
    if v_qual is null then
      raise exception 'policy %.% not found', v_rec.tbl, v_rec.pol;
    end if;
    v_role := '( SELECT admin_role() AS admin_role) = ANY (ARRAY['
              || (select string_agg(quote_literal(r) || '::admin_role_type', ', ') from unnest(string_to_array(v_rec.roles, ',')) r)
              || '])';
    if position('admin_role() AS admin_role) = ANY' in v_qual) > 0 then
      continue;  -- already narrowed
    end if;
    v_n := (length(v_qual) - length(replace(v_qual, v_bare, ''))) / length(v_bare);
    if v_n <> 1 then
      raise exception 'policy %.%: bare is_admin() found % times', v_rec.tbl, v_rec.pol, v_n;
    end if;
    v_qual := replace(v_qual, v_bare, '(' || v_bare || ' AND (' || v_role || '))');
    execute format('alter policy %I on public.%I using (%s)', v_rec.pol, v_rec.tbl, v_qual);
  end loop;
end
$reads$;

-- ── 11. Chat messages have a length ─────────────────────────────────────────────────────────────────────────────
do $msg$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.messages'::regclass and conname = 'messages_body_len') then
    alter table public.messages add constraint messages_body_len
      check (body is null or char_length(body) <= 4000) not valid;
  end if;
end
$msg$;
alter table public.messages validate constraint messages_body_len;

-- ── 12. KYC files: PDFs and pictures, 10 MB ─────────────────────────────────────────────────────────────────────
-- What registration, /kyc and the agreement signature upload (the app caps a document at 5 MB). Existing files stay.
update storage.buckets
   set file_size_limit = 10485760,
       allowed_mime_types = array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
 where id = 'business-docs';

-- ── 13. A buyer's tax ids and street aren't granted to visitors ─────────────────────────────────────────────────
-- Visitors held table-wide SELECT; RLS returns them no rows, so this only closes the grant. It becomes column SELECT
-- on everything else, so a visitor's select of other columns still answers [] as before (no signed-out page reads
-- the table; `select=*` as a visitor is refused from now on).
do $bp$
declare
  v_cols text;
begin
  if has_table_privilege('anon', 'public.buyer_profiles', 'SELECT') then
    select string_agg(quote_ident(a.attname), ', ' order by a.attnum) into v_cols
      from pg_attribute a
     where a.attrelid = 'public.buyer_profiles'::regclass and a.attnum > 0 and not a.attisdropped
       and a.attname not in ('pan', 'gstin', 'street', 'postal_code');
    revoke select on public.buyer_profiles from anon;
    execute format('grant select (%s) on public.buyer_profiles to anon', v_cols);
  end if;
end
$bp$;

-- ── 14. Snapshot triggers call their own project ────────────────────────────────────────────────────────────────
-- The address is the database setting cosora.functions_origin when one is set (the local stack:
-- `alter database postgres set cosora.functions_origin = 'http://supabase_kong_localstack:8000'`), else
-- admin.storage_origin, which is this project's own address. Before, the function named production's address, so a
-- copy of the database posted its own service key there. Whatever address a copy carries (the local stack's was
-- edited by hand) is replaced. A missing origin fails inside the existing handler: a warning, never a failed write.
do $origin$
declare
  v_fn   regprocedure;
  v_def  text;
  v_pat  constant text := 'url     := ''[^'']*/functions/v1/([a-z-]+-snapshot)'',';
begin
  foreach v_fn in array array['public.site_config_queue_snapshot()'::regprocedure, 'public.faqs_queue_snapshot()'::regprocedure] loop
    v_def := replace(pg_get_functiondef(v_fn), E'\r\n', E'\n');
    if position('cosora.functions_origin' in v_def) > 0 then
      continue;
    end if;
    if (select count(*) from regexp_matches(v_def, v_pat, 'g')) <> 1 then
      raise exception 'patch %: snapshot address not found once', v_fn;
    end if;
    execute regexp_replace(v_def, v_pat,
      'url     := coalesce(nullif(current_setting(''cosora.functions_origin'', true), ''''), '
      || '(select o.origin from admin.storage_origin o limit 1)) || ''/functions/v1/\1'',');
  end loop;
end
$origin$;

-- ── Self-check ──────────────────────────────────────────────────────────────────────────────────────────────────
do $check$
declare
  v_bad text;
begin
  if (select prosrc from pg_proc where oid = 'public.admin_grant(uuid, public.admin_role_type)'::regprocedure)
       not like '%v_prev is null or admin.is_team_role(v_prev)%' then
    raise exception 'self-check: admin_grant not patched';
  end if;
  if has_table_privilege('authenticated', 'public.video_likes', 'UPDATE')
     or has_column_privilege('authenticated', 'public.video_likes', 'video_id', 'UPDATE') then
    raise exception 'self-check: browsers can still move a like';
  end if;
  if (select prosrc from pg_proc where oid = 'public.storage_object_in_use(text, text)'::regprocedure) not like '%rfq_submissions%' then
    raise exception 'self-check: requirement photos not pinned';
  end if;
  if (select prosrc from pg_proc where oid = 'public.ad_category_benchmarks'::regproc::oid::regprocedure) not like '%if not coalesce(vid%' then
    raise exception 'self-check: ad_category_benchmarks guard not coalesced';
  end if;
  if (select pg_get_expr(polqual, polrelid) from pg_policy where polname = 'hero_slides_public_read') not like '%starts_at%' then
    raise exception 'self-check: hero_slides_public_read ignores starts_at';
  end if;
  select string_agg(c.relname || '.' || t.tgname, ', ') into v_bad
    from (values ('messages', 'trg_messages_created_at'), ('profiles', 'trg_profiles_created_at'),
                 ('buyer_profiles', 'trg_buyer_profiles_created_at'), ('vendor_documents', 'trg_vendor_documents_created_at'),
                 ('reviews', 'trg_reviews_author'), ('product_reviews', 'trg_product_reviews_author'),
                 ('service_reviews', 'trg_service_reviews_author'), ('rfqs', 'trg_rfqs_photo_urls'),
                 ('rfq_submissions', 'trg_rfq_submissions_photo_urls'), ('product_reviews', 'trg_product_reviews_photo_urls')) w(tbl, trg)
    join pg_class c on c.relname = w.tbl and c.relnamespace = 'public'::regnamespace
    left join pg_trigger t on t.tgrelid = c.oid and t.tgname = w.trg
   where t.oid is null;
  if v_bad is not null then
    raise exception 'self-check: triggers missing: %', v_bad;
  end if;
  if (select prosrc from pg_proc where oid = 'admin.audit_row_change()'::regprocedure) not like '%admin.audit_mask%' then
    raise exception 'self-check: Admin Log not masking';
  end if;
  select string_agg(tablename || '.' || policyname, ', ') into v_bad
    from pg_policies
   where schemaname = 'public' and cmd = 'SELECT'
     and tablename in ('products', 'product_images', 'product_videos', 'catalogues', 'advertisements', 'rfqs', 'quotes', 'calls')
     and qual like '%( SELECT is_admin() AS is_admin)%' and qual not like '%admin_role() AS admin_role) = ANY%';
  if v_bad is not null then
    raise exception 'self-check: bare staff read arms left: %', v_bad;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'messages_body_len' and convalidated) then
    raise exception 'self-check: message length not enforced';
  end if;
  if (select file_size_limit from storage.buckets where id = 'business-docs') is distinct from 10485760 then
    raise exception 'self-check: business-docs has no size limit';
  end if;
  if has_column_privilege('anon', 'public.buyer_profiles', 'pan', 'SELECT') then
    raise exception 'self-check: visitors can select a buyer''s PAN';
  end if;
  if exists (select 1 from pg_proc where proname in ('site_config_queue_snapshot', 'faqs_queue_snapshot')
               and prosrc like '%vxdhhgdfubqedfpwfyrb%') then
    raise exception 'self-check: a snapshot trigger still names production';
  end if;
  if has_function_privilege('authenticated', 'admin.review_author_fill()', 'EXECUTE')
     or has_function_privilege('authenticated', 'admin.photo_urls_check()', 'EXECUTE') then
    raise exception 'self-check: a trigger function is callable by browsers';
  end if;
end
$check$;
