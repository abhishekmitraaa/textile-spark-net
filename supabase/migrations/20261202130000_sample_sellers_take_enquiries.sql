-- Sample sellers take chats and requests (2026-12-02; documentation/buyer-five-fixes-plan-2026-12-02.md section 4).
--
-- Chat on a sample listing said "This seller isn't taking calls or messages on Cosora yet", and 280 of 281 live
-- listings are samples, so Chat and Call looked broken across the site. The owner's decision: open Chat and Call.
-- A chat or a request sent to a sample seller is saved and nobody answers (their accounts are banned). They still have
-- no phone or WhatsApp number, and reviews of them stay refused. scripts/samples/remove-sample-listings.sql removes
-- what testers send them, and must run before Cosora opens to customers.
--
-- admin.refuse_sample_contact() stays: the two review triggers use it.

begin;

drop trigger if exists trg_conversations_no_sample on public.conversations;
drop trigger if exists trg_rfqs_no_sample on public.rfqs;

comment on table admin.sample_vendors is
  'Sample sellers whose listings show how Cosora looks (2026-11-24). Chats and requests to them are saved and never answered (2026-12-02); reviews of them are refused (admin.refuse_sample_contact). Remove them all with scripts/samples/remove-sample-listings.sql.';

-- Self-check.
do $check$
begin
  if exists (select 1 from pg_trigger where tgname in ('trg_conversations_no_sample', 'trg_rfqs_no_sample')) then
    raise exception 'sample_sellers_take_enquiries: a contact guard is still there';
  end if;
  if (select count(*) from pg_trigger where tgname in ('trg_reviews_no_sample', 'trg_product_reviews_no_sample')) <> 2 then
    raise exception 'sample_sellers_take_enquiries: a review guard is missing';
  end if;
end
$check$;

commit;
