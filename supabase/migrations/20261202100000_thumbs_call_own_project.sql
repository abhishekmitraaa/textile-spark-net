-- The product-thumbnail queue calls its own project (Mitra, 2026-12-02: "fix these now"; follow-up to
-- 20261129140000_low_flags.sql part 14, "the local test database no longer calls production").
--
-- admin.queue_product_thumbs, admin.queue_product_thumb_url and admin.queue_product_photo_removal named the project's
-- product-thumbs address in their text. The region move (2026-11-30) rewrote it to Mumbai's on production, but every
-- copy of the database still posts its own service key to whichever project the text names: the local stack's copy
-- still names Sydney. They now take the address the snapshot triggers use: the database setting
-- cosora.functions_origin when set (the local stack sets it to its own gateway), else admin.storage_origin, which is
-- this project's address. On production that is the same address as before, so nothing changes there.
--
-- Only the call's address changes. The storage-address checks in the same functions are left as they are.
-- Patched from the live text (CR stripped; the address must be found exactly once), so a body that moved on stops it.

do $origin$
declare
  v_fn  regprocedure;
  v_def text;
  v_pat constant text := 'url     := ''[^'']*/functions/v1/product-thumbs'',';
begin
  -- Whichever of the three a copy has (the local stack lacks queue_product_thumb_url); the self-check below proves
  -- none is left naming an address.
  for v_fn in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'admin'
       and p.proname in ('queue_product_thumbs', 'queue_product_thumb_url', 'queue_product_photo_removal')
  loop
    v_def := replace(pg_get_functiondef(v_fn), E'\r\n', E'\n');
    if position('cosora.functions_origin' in v_def) > 0 then
      continue;  -- already patched (the file is run again)
    end if;
    if (select count(*) from regexp_matches(v_def, v_pat, 'g')) <> 1 then
      raise exception 'patch %: product-thumbs address not found once', v_fn;
    end if;
    execute regexp_replace(v_def, v_pat,
      'url     := coalesce(nullif(current_setting(''cosora.functions_origin'', true), ''''), '
      || '(select o.origin from admin.storage_origin o limit 1)) || ''/functions/v1/product-thumbs'',');
  end loop;
end
$origin$;

-- Self-check: no function calls an edge function by a written-in project address any more.
do $check$
declare
  v_bad text;
begin
  select string_agg(n.nspname || '.' || p.proname, ', ') into v_bad
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'admin')
     and p.prosrc ~ 'https://[a-z]+\.supabase\.co/functions/v1/';
  if v_bad is not null then
    raise exception 'self-check: functions still name a project''s edge-function address: %', v_bad;
  end if;
end
$check$;
