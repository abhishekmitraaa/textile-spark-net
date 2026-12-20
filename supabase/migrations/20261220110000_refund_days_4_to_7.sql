-- Refund notices say "4–7 business days" (Mitra, 2026-12-20), as the Refund & Cancellation Policy now does. They said
-- "5–7 working days". Only that phrase changes: each function is rebuilt from the body the database has, so its rules,
-- grants and settings stay exactly as they are.
begin;

do $do$
declare
  f regprocedure;
begin
  foreach f in array array[
    'public.ad_order_refund_record(text,text,text,text,bigint)'::regprocedure,
    'public.admin_refund_guarantee_close(uuid,text)'::regprocedure
  ] loop
    execute replace(pg_get_functiondef(f), '5–7 working days', '4–7 business days');
    if position('4–7 business days' in pg_get_functiondef(f)) = 0 then
      raise exception 'self-check: % does not say 4–7 business days', f;
    end if;
  end loop;
  if exists (select 1 from pg_proc where prosrc like '%5–7 working days%') then
    raise exception 'self-check: a function still says 5–7 working days';
  end if;
end
$do$;

commit;
