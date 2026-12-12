-- Seller Home counts a missing catalogue as /kyc does (2026-12-12; phone review of the seller pages,
-- documentation/analytics-test-plan-2026-12-12.md; Mitra: "start with the fixes").
--
-- A registration needs a product catalogue, or a first product instead (Seller Registration FAQ). /kyc counts it so:
-- missing while the seller has no catalogue file and no live or in-review listing. seller_home_summary()'s
-- review.documents_missing never counted it, so the same seller read "3 business documents are missing" on Seller Home
-- and "4 documents are missing" on /kyc. Counted inline: the function is SECURITY INVOKER and reads the seller's own
-- rows. Patched by anchored text (CRLF normalised), exactly once, re-runnable.

create or replace function pg_temp.patch_fn(p_fn regprocedure, p_old text, p_new text, p_tag text)
returns void language plpgsql as $$
declare d text := replace(pg_get_functiondef(p_fn), E'\r\n', E'\n');
begin
  if position(p_new in d) > 0 then return; end if;  -- already applied
  if (length(d) - length(replace(d, p_old, ''))) / length(p_old) <> 1 then
    raise exception '%: anchor not found exactly once in %', p_tag, p_fn;
  end if;
  execute replace(d, p_old, p_new);
end $$;

select pg_temp.patch_fn('public.seller_home_summary()'::regprocedure,
'                                 where not exists (select 1 from public.vendor_documents d
                                                    where d.vendor_id = me and d.doc_type = t.doc_type))
                             else 0 end,',
'                                 where not exists (select 1 from public.vendor_documents d
                                                    where d.vendor_id = me and d.doc_type = t.doc_type))
                               -- A catalogue, or a first product instead, as /kyc counts it (2026-12-12).
                               + case when not exists (select 1 from public.vendor_documents d
                                                        where d.vendor_id = me and d.doc_type = ''catalog'')
                                       and not exists (select 1 from own_products p where p.status in (''live'', ''under_review''))
                                      then 1 else 0 end
                             else 0 end,',
'seller home: catalogue');

do $$
begin
  if position('A catalogue, or a first product instead, as /kyc counts it' in pg_get_functiondef('public.seller_home_summary()'::regprocedure)) = 0 then
    raise exception 'seller home catalogue self-check: the patch is missing';
  end if;
end $$;
