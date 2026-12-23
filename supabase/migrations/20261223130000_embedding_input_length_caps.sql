-- Security audit deep-dive finding D1 (2026-12-23): bound the embedding input so one oversized,
-- token-dense description can't starve the shared embedding worker.
-- Full write-up: documentation/2026-12-23-security-pentest.md (D1).
--
-- THE PROBLEM
-- generate-embedding sends 20 jobs' search_text to OpenAI in ONE call (text-embedding-3-small,
-- 8,192-token hard limit). products.description and rfqs.description had NO length cap — unlike
-- rfq_submissions.description, which is already capped at 4,000. A vendor (products) or buyer
-- (rfqs) could write a ~30,000-character, digit-dense description (~10,000 tokens). The worker
-- truncates to 30,000 chars but still sends it, so the oversized input 400s the whole OpenAI
-- batch. A 400 is a request problem, not a rate limit, so the worker does NOT back it off: on
-- every tick it fails the 19 innocent jobs batched with it, until MAX_ATTEMPTS dead-letters it.
-- Proven in the deep-dive: one crafted row per minute for 20 minutes -> 0 of 60 legitimate
-- listings embedded (all dead-lettered with embedding = null). embedding-worker is scheduled and
-- active on production. Low severity (degrades a quality signal, self-heals once the attack
-- stops, no data/money/auth impact) — but a DB bound closes it at the source.
--
-- THE CAPS (both well above anything legitimate; the app already caps description input at 1,000)
--   * description  <= 8,000   on products and rfqs  — the named, dominant uncapped free-text field.
--   * search_text  <= 20,000  on products and rfqs  — the real guarantee: it bounds the TOTAL
--       embedding input regardless of which field is padded (name, fabric, colour, attributes…).
--       20,000 digit-chars is ~6,700 tokens, under 8,192, so the worker's OpenAI call can't 400
--       on length for digit-dense input.
-- Verified read-only on production 2026-12-23: max description 736 (products) / 52 (rfqs),
-- max search_text 1,141 / 115, and 0 rows exceed either cap — so nothing legitimate is rejected.
--
-- NOT A COMPLETE FIX ON ITS OWN for pathological sub-1-char/token scripts (dense CJK/emoji could
-- still exceed 8,192 tokens within 20,000 chars). The belt-and-suspenders is a worker change —
-- lower generate-embedding's MAX_CHARS from 30,000 to ~6,000 (prod's longest search_text is
-- 1,141, so this truncates nothing real yet guarantees <=6,000 tokens even at 1 token/char),
-- and/or send an oversized job as its own single-item OpenAI call so one bad row can never fail
-- its 19 batch-mates. That is an edge-function deploy, prepared separately on request.
--
-- NOT APPLIED: prepared for review (ask-before-merge; main deploys production). Confirm the
-- migration version against any parallel session before applying (house practice). Added
-- NOT VALID + VALIDATE so writes are guarded immediately under a weak lock.

begin;

alter table public.products drop constraint if exists products_description_len;
alter table public.products add constraint products_description_len
  check (description is null or length(description) <= 8000) not valid;
alter table public.products validate constraint products_description_len;

alter table public.products drop constraint if exists products_search_text_len;
alter table public.products add constraint products_search_text_len
  check (search_text is null or length(search_text) <= 20000) not valid;
alter table public.products validate constraint products_search_text_len;

alter table public.rfqs drop constraint if exists rfqs_description_len;
alter table public.rfqs add constraint rfqs_description_len
  check (description is null or length(description) <= 8000) not valid;
alter table public.rfqs validate constraint rfqs_description_len;

alter table public.rfqs drop constraint if exists rfqs_search_text_len;
alter table public.rfqs add constraint rfqs_search_text_len
  check (search_text is null or length(search_text) <= 20000) not valid;
alter table public.rfqs validate constraint rfqs_search_text_len;

-- Self-check: all four caps exist and are validated.
do $check$
begin
  if (select count(*) from pg_constraint
       where conrelid in ('public.products'::regclass, 'public.rfqs'::regclass)
         and conname in ('products_description_len', 'products_search_text_len',
                         'rfqs_description_len', 'rfqs_search_text_len')
         and contype = 'c'
         and convalidated) <> 4 then
    raise exception 'self-check: the four embedding-input length caps are not all present and validated';
  end if;
end
$check$;

commit;
