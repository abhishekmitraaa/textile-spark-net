-- GST on ad purchases, and documents for them (Mitra, 2026-12-06: "start the GST work and billing";
-- documentation/ad-gst-invoices-plan-2026-12-06.md).
--
-- GST is added on top of ad prices, as on plans: razorpay-create-order charges list − code + 18% (adAmounts,
-- _shared/discounts.ts) and stores the taxable value and the GST on the order. This migration:
--   1. ad_orders.taxable_paise / gst_paise, with amount = taxable + GST whenever they are set (orders priced before
--      this change have neither, keep their receipt page and get no document);
--   2. public.ad_invoices: one frozen document per paid ad order, issued by ad_order_fulfil() in the transaction that
--      marks the order paid, by the plans' rules (subscription_fulfil): supplier and recipient as they stand, place of
--      supply, CGST + SGST inside Haryana or IGST, a tax invoice when the billing details are set (a live payment
--      without them gets a receipt and a billing incident), test documents for Razorpay test mode. One number series
--      with the plans (Mitra: "one shared series"): admin.next_document_number('tax_invoice', <prefix>, …);
--   3. public.ad_credit_notes: a processed refund (ad_order_refund_record) reverses the document in its own
--      proportion, numbered in the plans' credit-note series;
--   4. admin.billing_entity.ad_sac_code, the SAC on ad documents (sac_code stays the plans'), saved by
--      admin_billing_entity_save();
--   5. the billing details themselves, from the company facts on the site (src/lib/company.ts), with the prefix CSR
--      (Mitra, 2026-12-06), when none are set. Written by this migration as the database owner, so the Admin Log row
--      names no person. The SAC codes stay empty until Mitra gives them.

begin;

-- ── 0. The functions replaced are the ones read on 2026-12-06 (or this file's own) ──────────────────────────
do $guard$
declare
  f record;
begin
  for f in
    select * from (values
      ('public.ad_order_fulfil(text,jsonb)', 'e4ac6b9b1248b9f7ed9df4e6d27b2f96', 'ad_invoice_issue'),
      ('public.ad_order_refund_record(text,text,text,text,bigint)', 'f36a874de3c61ac726b985661266285e', 'ad_credit_note_issue'),
      ('public.admin_billing_entity_save(jsonb,text)', '635fa4c7c69e6468820b02de87d809ab', 'ad_sac_code')
    ) v(fn, md5, mine)
  loop
    if (select md5(replace(prosrc, chr(13), '')) from pg_proc where oid = f.fn::regprocedure) <> f.md5
       and (select position(f.mine in prosrc) = 0 from pg_proc where oid = f.fn::regprocedure) then
      raise exception '% has changed since this migration was written', f.fn;
    end if;
  end loop;
end
$guard$;

-- ── 1. The order's taxable value and GST ────────────────────────────────────────────────────────────────────
alter table public.ad_orders
  add column if not exists taxable_paise bigint check (taxable_paise >= 0),
  add column if not exists gst_paise bigint check (gst_paise >= 0);
alter table public.ad_orders drop constraint if exists ad_orders_gst_split;
alter table public.ad_orders add constraint ad_orders_gst_split
  check ((taxable_paise is null) = (gst_paise is null) and (taxable_paise is null or taxable_paise + gst_paise = amount));
comment on column public.ad_orders.taxable_paise is
  'What GST was charged on (list − discount), in paise; null on orders priced before GST on ads (2026-12-06).';
comment on column public.ad_orders.gst_paise is 'The GST charged on top, in paise (18%, _shared/gst.ts).';

-- ── 2. The SAC on ad documents ──────────────────────────────────────────────────────────────────────────────
alter table admin.billing_entity
  add column if not exists ad_sac_code text check (ad_sac_code is null or ad_sac_code ~ '^[0-9]{6}$');
comment on column admin.billing_entity.ad_sac_code is 'The SAC printed on ad documents; sac_code is the plans''.';

-- ── 3. Documents ────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.ad_invoices (
  id              uuid primary key default gen_random_uuid(),
  order_id        text not null unique references public.ad_orders (order_id) on delete restrict,
  vendor_id       uuid not null references auth.users (id) on delete cascade,
  invoice_number  text not null unique,
  document_type   text not null check (document_type in ('tax_invoice', 'receipt', 'test', 'demo')),
  payment_mode    text not null check (payment_mode in ('live', 'test', 'demo', 'free')),
  supplier        jsonb,
  recipient       jsonb not null,
  place_of_supply text,
  supply_type     text not null check (supply_type in ('intra', 'inter')),
  sac_code        text,
  lines           jsonb not null,
  gross_paise     bigint not null check (gross_paise >= 0),
  discount_paise  bigint not null default 0 check (discount_paise >= 0),
  discount_code   text,
  taxable_paise   bigint not null check (taxable_paise >= 0),
  cgst_paise      bigint not null default 0 check (cgst_paise >= 0),
  sgst_paise      bigint not null default 0 check (sgst_paise >= 0),
  igst_paise      bigint not null default 0 check (igst_paise >= 0),
  total_paise     bigint not null check (total_paise >= 0),
  created_at      timestamptz not null default now(),
  check (total_paise = taxable_paise + cgst_paise + sgst_paise + igst_paise),
  check (gross_paise - discount_paise = taxable_paise)
);
create index if not exists ad_invoices_vendor_idx on public.ad_invoices (vendor_id, created_at desc);
alter table public.ad_invoices enable row level security;
revoke all on public.ad_invoices from public, anon, authenticated;
grant select on public.ad_invoices to authenticated;
drop policy if exists ad_invoices_select on public.ad_invoices;
create policy ad_invoices_select on public.ad_invoices
  for select to authenticated
  using (vendor_id = (select auth.uid())
         or ((select public.is_admin())
             and (select public.admin_role()) = any (array['super_admin', 'finance_admin', 'support']::public.admin_role_type[])));
comment on table public.ad_invoices is
  'The document for each paid ad order (2026-12-06), issued by ad_order_fulfil(); numbered with the plans'' invoices. Never edited: a refund issues an ad_credit_notes row.';

create table if not exists public.ad_credit_notes (
  id                 uuid primary key default gen_random_uuid(),
  invoice_id         uuid not null references public.ad_invoices (id) on delete restrict,
  vendor_id          uuid not null references auth.users (id) on delete cascade,
  credit_note_number text not null unique,
  taxable_paise      bigint not null check (taxable_paise >= 0),
  cgst_paise         bigint not null default 0 check (cgst_paise >= 0),
  sgst_paise         bigint not null default 0 check (sgst_paise >= 0),
  igst_paise         bigint not null default 0 check (igst_paise >= 0),
  total_paise        bigint not null check (total_paise > 0),
  razorpay_refund_id text,
  reason             text not null,
  created_at         timestamptz not null default now(),
  check (total_paise = taxable_paise + cgst_paise + sgst_paise + igst_paise)
);
create index if not exists ad_credit_notes_invoice_idx on public.ad_credit_notes (invoice_id);
create index if not exists ad_credit_notes_vendor_idx on public.ad_credit_notes (vendor_id, created_at desc);
alter table public.ad_credit_notes enable row level security;
revoke all on public.ad_credit_notes from public, anon, authenticated;
grant select on public.ad_credit_notes to authenticated;
drop policy if exists ad_credit_notes_select on public.ad_credit_notes;
create policy ad_credit_notes_select on public.ad_credit_notes
  for select to authenticated
  using (vendor_id = (select auth.uid())
         or ((select public.is_admin())
             and (select public.admin_role()) = any (array['super_admin', 'finance_admin', 'support']::public.admin_role_type[])));
comment on table public.ad_credit_notes is 'A credit note for each processed refund of an ad document (2026-12-06).';

-- Issued documents are not edited from a browser, admins included; a correction is a credit note (as S-3 for plans).
create or replace function admin.ad_document_immutable()
returns trigger
language plpgsql set search_path = '' as $function$
begin
  if current_user in ('authenticated', 'anon') then
    raise exception 'an issued document can''t be changed or deleted; a refund issues a credit note'
      using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end
$function$;
drop trigger if exists trg_ad_invoices_immutable on public.ad_invoices;
create trigger trg_ad_invoices_immutable before update or delete on public.ad_invoices
  for each row execute function admin.ad_document_immutable();
drop trigger if exists trg_ad_credit_notes_immutable on public.ad_credit_notes;
create trigger trg_ad_credit_notes_immutable before update or delete on public.ad_credit_notes
  for each row execute function admin.ad_document_immutable();

-- ── 4. Issuing the document ─────────────────────────────────────────────────────────────────────────────────
-- The plans' rules (subscription_fulfil, read 2026-12-06), for an ad order. Called inside ad_order_fulfil() after the
-- order is marked paid. Returns the document's id, or null for an order priced before GST on ads.
create or replace function admin.ad_invoice_issue(p_order_id text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  o           public.ad_orders;
  v_entity    admin.billing_entity;
  v_has_entity boolean := false;
  vp          record;
  v_rec_gstin text;
  v_pos       text;
  v_supply    text;
  v_cgst      bigint := 0;
  v_sgst      bigint := 0;
  v_igst      bigint := 0;
  v_doc       text;
  v_number    text;
  v_supplier  jsonb;
  v_recipient jsonb;
  v_lines     jsonb;
  v_inv       uuid;
begin
  select * into o from public.ad_orders where order_id = p_order_id;
  if not found or o.taxable_paise is null then
    return null;
  end if;
  select i.id into v_inv from public.ad_invoices i where i.order_id = p_order_id;
  if found then
    return v_inv;
  end if;

  select * into v_entity from admin.billing_entity;
  v_has_entity := found;
  select v.brand_name, v.owner_name, v.owner_email, v.address_line, v.area, v.landmark, v.city, v.state,
         v.state_code, v.postal_code, v.gstin, v.country, v.country_code
    into vp
    from public.vendor_profiles v where v.id = o.vendor_id;

  v_rec_gstin := upper(btrim(coalesce(vp.gstin, '')));  -- the seller's saved GSTIN only
  if not public.gstin_is_valid(v_rec_gstin) then
    v_rec_gstin := null;
  end if;
  -- Place of supply: the recipient's GSTIN state, else its address state, else Cosora's.
  v_pos := coalesce((select s.code from public.india_states s where s.gst_code = substr(v_rec_gstin, 1, 2)),
                    vp.state_code,
                    case when v_has_entity then v_entity.state_code end);
  v_supply := case when not v_has_entity or v_pos is null or v_pos = v_entity.state_code then 'intra' else 'inter' end;
  -- A seller outside India: no Indian place of supply, so IGST.
  if vp.country_code is not null and vp.country_code <> 'IN' then
    v_pos := null;
    v_supply := 'inter';
  end if;
  if v_supply = 'intra' then
    v_cgst := o.gst_paise / 2;
    v_sgst := o.gst_paise - v_cgst;
  else
    v_igst := o.gst_paise;
  end if;

  v_doc := case o.payment_mode
             when 'demo' then 'demo'
             when 'test' then 'test'
             else case when v_has_entity then 'tax_invoice' else 'receipt' end
           end;
  -- One series with the plans' documents (Mitra, 2026-12-06).
  v_number := admin.next_document_number(v_doc,
    case v_doc when 'tax_invoice' then v_entity.invoice_prefix when 'receipt' then 'RCT' when 'test' then 'TST' else 'DMO' end,
    now());

  if v_has_entity then
    v_supplier := jsonb_build_object(
      'legal_name', v_entity.legal_name, 'trade_name', v_entity.trade_name,
      'address', concat_ws(', ', v_entity.address_line1, v_entity.address_line2),
      'city', v_entity.city, 'state_code', v_entity.state_code,
      'state_name', (select s.name from public.india_states s where s.code = v_entity.state_code),
      'gst_state_code', (select s.gst_code from public.india_states s where s.code = v_entity.state_code),
      'postal_code', v_entity.postal_code, 'gstin', v_entity.gstin, 'pan', v_entity.pan,
      'email', v_entity.email, 'phone', v_entity.phone);
  end if;
  v_recipient := jsonb_build_object(
    'name', coalesce(nullif(btrim(vp.brand_name), ''), nullif(btrim(vp.owner_name), ''), 'Vendor'),
    'owner_name', vp.owner_name,
    'address', nullif(concat_ws(', ', nullif(btrim(vp.address_line), ''), nullif(btrim(vp.area), ''), nullif(btrim(vp.landmark), '')), ''),
    'city', vp.city, 'state', vp.state, 'state_code', vp.state_code,
    'gst_state_code', (select s.gst_code from public.india_states s where s.code = vp.state_code),
    'postal_code', vp.postal_code, 'gstin', v_rec_gstin, 'email', vp.owner_email,
    'country', vp.country, 'country_code', coalesce(vp.country_code, 'IN'));

  -- What was bought, as the order stored it (the price table may change later; the money is the order's).
  v_lines := jsonb_build_object(
    'placements', coalesce(o.spec -> 'placementIds', '[]'::jsonb),
    'days', o.spec -> 'days',
    'products', jsonb_array_length(case when jsonb_typeof(o.spec -> 'items') = 'array' then o.spec -> 'items' else '[]'::jsonb end),
    'messages', o.spec -> 'messages',
    'campaign', o.spec ->> 'campaignLabel');

  insert into public.ad_invoices
    (order_id, vendor_id, invoice_number, document_type, payment_mode, supplier, recipient, place_of_supply, supply_type,
     sac_code, lines, gross_paise, discount_paise, discount_code, taxable_paise, cgst_paise, sgst_paise, igst_paise,
     total_paise)
  values
    (o.order_id, o.vendor_id, v_number, v_doc, coalesce(o.payment_mode, 'test'), v_supplier, v_recipient, v_pos, v_supply,
     case when v_has_entity then v_entity.ad_sac_code end, v_lines, o.taxable_paise + coalesce(o.discount_paise, 0),
     coalesce(o.discount_paise, 0), o.discount_code, o.taxable_paise, v_cgst, v_sgst, v_igst, o.amount)
  returning id into v_inv;

  if v_doc = 'receipt' and o.payment_mode = 'live' then
    perform admin.billing_incident_open('invoice_incomplete', o.vendor_id, o.order_id, o.razorpay_payment_id,
      jsonb_build_object('ad_invoice_id', v_inv, 'invoice_number', v_number,
                         'note', 'Set Cosora''s billing details, then issue a tax invoice for this ad payment.'));
  end if;
  return v_inv;
end
$function$;
revoke all on function admin.ad_invoice_issue(text) from public, anon, authenticated;

-- ad_order_fulfil as read on 2026-12-06, with the document issued at the end of the same transaction.
create or replace function public.ad_order_fulfil(p_order_id text, p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order public.ad_orders%rowtype;
  v_extra text;
  v_count integer;
  v_invoice uuid;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'ad_order_fulfil: no campaigns to publish' using errcode = '22023';
  end if;

  select * into v_order
    from public.ad_orders o
   where o.order_id = p_order_id and o.status = 'created'
     for update;
  if not found then
    return jsonb_build_object('claimed', false, 'count', 0);
  end if;

  select k into v_extra
    from jsonb_array_elements(p_rows) e, jsonb_object_keys(e) k
   where k not in ('vendor_id', 'product_id', 'title', 'image_url', 'daily_budget', 'placement',
                   'status', 'starts_at', 'ends_at', 'target_categories', 'target_cities',
                   'target_states', 'target_countries', 'ad_order_id')
   limit 1;
  if v_extra is not null then
    raise exception 'ad_order_fulfil: unknown campaign field %', v_extra using errcode = '22023';
  end if;

  if exists (select 1 from jsonb_array_elements(p_rows) e
              where (e ->> 'vendor_id') is distinct from v_order.vendor_id::text) then
    raise exception 'ad_order_fulfil: a campaign is not for the order''s vendor' using errcode = '22023';
  end if;

  -- SH-095 (2026-11-17): a campaign promotes one of the order's vendor's own listings, or none (the seal and the
  -- certificate). A listing of someone else's is refused, so the paid order goes to refund review (adPublish.ts).
  if exists (select 1 from jsonb_array_elements(p_rows) e
              where nullif(e ->> 'product_id', '') is not null
                and not exists (select 1 from public.products p
                                 where p.id = (e ->> 'product_id')::uuid and p.vendor_id = v_order.vendor_id)) then
    raise exception 'ad_order_fulfil: a campaign promotes a listing that isn''t the vendor''s' using errcode = '22023';
  end if;

  update public.ad_orders
     set status = 'paid', paid_at = now()
   where order_id = p_order_id;

  insert into public.advertisements
         (vendor_id, product_id, title, image_url, daily_budget, placement, status,
          starts_at, ends_at, target_categories, target_cities, target_states,
          target_countries, ad_order_id)
  select v_order.vendor_id,
         nullif(e ->> 'product_id', '')::uuid,
         e ->> 'title',
         e ->> 'image_url',
         (e ->> 'daily_budget')::numeric,
         e ->> 'placement',
         coalesce(e ->> 'status', 'draft'),
         (e ->> 'starts_at')::timestamptz,
         (e ->> 'ends_at')::timestamptz,
         nullif(e -> 'target_categories', 'null'::jsonb),
         nullif(e -> 'target_cities', 'null'::jsonb),
         coalesce((select array_agg(x) from jsonb_array_elements_text(
                     case when jsonb_typeof(e -> 'target_states') = 'array' then e -> 'target_states' else '[]'::jsonb end) x),
                  '{}'::text[]),
         coalesce((select array_agg(x) from jsonb_array_elements_text(
                     case when jsonb_typeof(e -> 'target_countries') = 'array' then e -> 'target_countries' else '[]'::jsonb end) x),
                  '{}'::text[]),
         p_order_id
    from jsonb_array_elements(p_rows) e;
  get diagnostics v_count = row_count;

  -- The document (2026-12-06): issued with the claim, so a paid order never lacks one.
  v_invoice := admin.ad_invoice_issue(p_order_id);

  return jsonb_build_object('claimed', true, 'count', v_count,
                            'discount_redemption_id', v_order.discount_redemption_id,
                            'invoice_id', v_invoice,
                            'invoice_number', (select i.invoice_number from public.ad_invoices i where i.id = v_invoice));
end
$function$;

-- ── 5. A processed refund issues a credit note ───────────────────────────────────────────────────────────────
create or replace function admin.ad_credit_note_issue(p_order_id text, p_refund_paise bigint, p_refund_ref text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  inv       public.ad_invoices;
  v_refund  bigint;
  v_taxable bigint;
  v_tax     bigint;
  v_cgst    bigint := 0;
  v_sgst    bigint := 0;
  v_igst    bigint := 0;
  v_id      uuid;
begin
  select * into inv from public.ad_invoices where order_id = p_order_id;
  if not found or inv.total_paise <= 0 then
    return null;
  end if;
  v_refund := least(coalesce(p_refund_paise, inv.total_paise), inv.total_paise);
  if v_refund <= 0 then
    return null;
  end if;
  -- The refund reverses taxable value and tax in the document's own proportion.
  v_taxable := round(inv.taxable_paise::numeric * v_refund / inv.total_paise);
  v_tax := v_refund - v_taxable;
  if inv.supply_type = 'inter' then
    v_igst := v_tax;
  else
    v_cgst := v_tax / 2;
    v_sgst := v_tax - v_cgst;
  end if;
  insert into public.ad_credit_notes
    (invoice_id, vendor_id, credit_note_number, taxable_paise, cgst_paise, sgst_paise, igst_paise, total_paise,
     razorpay_refund_id, reason)
  values (inv.id, inv.vendor_id,
          admin.next_document_number('credit_' || inv.document_type,
            case inv.document_type when 'tax_invoice' then 'CN' when 'receipt' then 'RCN' when 'test' then 'TCN' else 'DCN' end,
            now()),
          v_taxable, v_cgst, v_sgst, v_igst, v_refund, p_refund_ref, 'Refund of ' || inv.invoice_number)
  returning id into v_id;
  return v_id;
end
$function$;
revoke all on function admin.ad_credit_note_issue(text, bigint, text) from public, anon, authenticated;

-- ad_order_refund_record as read on 2026-12-06, with the credit note when a refund is first processed.
create or replace function public.ad_order_refund_record(p_order_id text, p_payment_ref text, p_refund_ref text,
                                                         p_status text, p_amount_paise bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  o public.ad_orders;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'ad_order_refund_record is for the payment functions only' using errcode = '42501';
  end if;
  if p_status not in ('pending', 'processed', 'failed') then
    raise exception 'unknown refund status %', p_status using errcode = '22023';
  end if;
  select * into o from public.ad_orders where order_id = p_order_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'unknown_order');
  end if;
  update public.ad_orders
     set refund_status = p_status,
         razorpay_payment_id = coalesce(p_payment_ref, razorpay_payment_id),
         razorpay_refund_id = coalesce(p_refund_ref, razorpay_refund_id),
         refunded_paise = coalesce(p_amount_paise, refunded_paise),
         refunded_at = case when p_status = 'processed' then coalesce(refunded_at, now()) else refunded_at end,
         status = case when p_status = 'processed' then 'refunded' else status end
   where order_id = o.order_id;
  if p_status = 'processed' and o.refund_status is distinct from 'processed' then
    -- The document's credit note (2026-12-06): issued once, when the refund is first processed.
    perform admin.ad_credit_note_issue(o.order_id, coalesce(p_amount_paise, o.refunded_paise, o.amount),
                                       coalesce(p_refund_ref, o.razorpay_refund_id));
    perform public.notify(o.vendor_id, 'refund_processed', 'Your ad payment was refunded',
      format('We refunded ₹%s for an ad order. A refund usually reaches your account in 5–7 working days.',
             to_char(coalesce(p_amount_paise, o.refunded_paise, o.amount) / 100.0, 'FM99,99,99,990.00')),
      null);
  end if;
  return jsonb_build_object('ok', true);
end
$function$;

-- ── 6. Saving the billing details takes the ad SAC too ───────────────────────────────────────────────────────
create or replace function public.admin_billing_entity_save(p jsonb, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if not coalesce(public.is_admin() and public.admin_role() in ('super_admin', 'finance_admin'), false) then
    raise exception 'not authorized: billing details are for super admins and finance' using errcode = '42501';
  end if;
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'say why the billing details are changing' using errcode = '22023';
  end if;
  perform set_config('cosora.audit_reason', left(btrim(p_reason), 500), true);
  insert into admin.billing_entity as b (id, legal_name, trade_name, address_line1, address_line2, city, state_code,
                                         postal_code, gstin, pan, sac_code, ad_sac_code, invoice_prefix, email, phone,
                                         updated_at, updated_by)
  values (true,
          btrim(p ->> 'legal_name'), nullif(btrim(p ->> 'trade_name'), ''), btrim(p ->> 'address_line1'),
          nullif(btrim(p ->> 'address_line2'), ''), btrim(p ->> 'city'), upper(btrim(p ->> 'state_code')),
          btrim(p ->> 'postal_code'), upper(btrim(p ->> 'gstin')), upper(btrim(p ->> 'pan')),
          nullif(btrim(p ->> 'sac_code'), ''), nullif(btrim(p ->> 'ad_sac_code'), ''),
          coalesce(nullif(upper(btrim(p ->> 'invoice_prefix')), ''), 'INV'),
          nullif(btrim(p ->> 'email'), ''), nullif(btrim(p ->> 'phone'), ''), now(), auth.uid())
  on conflict (id) do update
     set legal_name = excluded.legal_name, trade_name = excluded.trade_name,
         address_line1 = excluded.address_line1, address_line2 = excluded.address_line2,
         city = excluded.city, state_code = excluded.state_code, postal_code = excluded.postal_code,
         gstin = excluded.gstin, pan = excluded.pan, sac_code = excluded.sac_code, ad_sac_code = excluded.ad_sac_code,
         invoice_prefix = excluded.invoice_prefix, email = excluded.email, phone = excluded.phone,
         updated_at = now(), updated_by = auth.uid();
  perform set_config('cosora.audit_reason', '', true);
  return public.admin_billing_entity();
end
$function$;

-- ── 7. Cosora's billing details, when none are set (Mitra, 2026-12-06: "Yes, fill it in") ───────────────────
-- The company facts on the site (src/lib/company.ts); prefix CSR. The SAC codes wait for Mitra.
do $fill$
begin
  perform set_config('cosora.audit_reason',
    'Filled from the company details on the site, prefix CSR (Mitra, 2026-12-06, migration 20261206100000)', true);
  insert into admin.billing_entity (id, legal_name, trade_name, address_line1, address_line2, city, state_code,
                                    postal_code, gstin, pan, sac_code, ad_sac_code, invoice_prefix, email, phone)
  values (true, 'Fearce Textiles Private Limited', 'Cosora',
          'Innov8 Orchid Center 3rd floor, Orchid Center', 'Golf Course Road, SEC-53', 'Gurugram', 'HR',
          '122022', '06AAFCF7943P1ZZ', 'AAFCF7943P', null, null, 'CSR', 'teamcosora@gmail.com', '+917904840367')
  on conflict (id) do nothing;
  perform set_config('cosora.audit_reason', '', true);
end
$fill$;

-- ── 8. Self-check ────────────────────────────────────────────────────────────────────────────────────────────
do $check$
begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'admin' and p.proname in ('ad_invoice_issue', 'ad_credit_note_issue') and not p.prosecdef) then
    raise exception 'self-check: the document functions must be security definer';
  end if;
  if has_function_privilege('authenticated', 'admin.ad_invoice_issue(text)', 'execute') then
    raise exception 'self-check: a browser can issue a document';
  end if;
  if has_table_privilege('authenticated', 'public.ad_invoices', 'insert')
     or has_table_privilege('authenticated', 'public.ad_invoices', 'update')
     or has_table_privilege('anon', 'public.ad_invoices', 'select') then
    raise exception 'self-check: ad_invoices is writable from a browser, or readable signed out';
  end if;
  if not exists (select 1 from admin.billing_entity where gstin is not null) then
    raise exception 'self-check: no billing details';
  end if;
end
$check$;

commit;
