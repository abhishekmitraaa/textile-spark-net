-- The private documents bucket takes spreadsheet catalogues again (2026-12-03).
--
-- 20261129140000 narrowed business-docs to PDFs and pictures ("what registration, /kyc and the agreement signature
-- upload"). Registration and /kyc also upload the seller's catalogue as Excel or CSV (CATALOGUE_ACCEPT in
-- src/lib/queries/vendorOnboarding.ts, as the Seller Registration FAQ says). Since that release those uploads were
-- refused (415 invalid_mime_type), and a registration carrying one could not be submitted.
--
-- Adds exactly the three spreadsheet types the app accepts. Size limit, privacy and policies are unchanged.

begin;

update storage.buckets
   set allowed_mime_types = array['application/pdf', 'image/jpeg', 'image/png', 'image/webp',
                                  'application/vnd.ms-excel',
                                  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                                  'text/csv']
 where id = 'business-docs';

do $check$
begin
  if not exists (select 1 from storage.buckets where id = 'business-docs' and not public
                   and file_size_limit = 10485760 and cardinality(allowed_mime_types) = 7) then
    raise exception 'self-check: business-docs is not private, 10 MB and the seven types';
  end if;
end
$check$;

commit;
