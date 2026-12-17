-- Supplier Agreement 2026-12-v2 (Mitra, 2026-12-17: "fix the wording of the agreement"). Clause 1 said sellers agree to
-- "Cosora's commission and payment terms", but Cosora takes no commission and registration's banner says "0%
-- commission"; v2 names "the fees for the plans and services you buy from Cosora" (src/lib/supplierAgreement.ts).
--
--   * submit_vendor_registration() accepts 2026-12-v2 and, while tabs opened before the release are still about,
--     2026-09-v1, and records the version the seller was shown (it stored its own constant before). Anything else is
--     refused as before.
--   * sign_supplier_agreement() (/kyc, for a registered seller with no agreement on file) records 2026-12-v2.
--   * Sellers who signed 2026-09-v1 keep that record; nothing asks them to sign again.
-- Each body is the live one with only these lines changed; guarded on both bodies as of 2026-12-17.

begin;

do $v2$
declare
  def text;
  out text;
begin
  -- submit_vendor_registration
  def := pg_get_functiondef('public.submit_vendor_registration(uuid, jsonb)'::regprocedure);
  if md5(replace(def, E'\r', '')) <> 'a8ca76e33204478605a1724cd59abbb4' then
    raise exception 'guard: submit_vendor_registration is not the 2026-12-17 body';
  end if;
  out := def;
  if (length(out) - length(replace(out, $q$c_agreement constant text := '2026-09-v1';$q$, ''))) / length($q$c_agreement constant text := '2026-09-v1';$q$) <> 1
     or (length(out) - length(replace(out, $q$or v_contract ->> 'agreement_version' is distinct from c_agreement$q$, ''))) / length($q$or v_contract ->> 'agreement_version' is distinct from c_agreement$q$) <> 1
     or (length(out) - length(replace(out, $q$vc.agreement_version = c_agreement) then$q$, ''))) / length($q$vc.agreement_version = c_agreement) then$q$) <> 1
     or (length(out) - length(replace(out, $q$values (v_uid, v_sign, v_contract ->> 'signature_path', c_agreement);$q$, ''))) / length($q$values (v_uid, v_sign, v_contract ->> 'signature_path', c_agreement);$q$) <> 1 then
    raise exception 'guard: submit_vendor_registration lines not found exactly once';
  end if;
  out := replace(out, $q$c_agreement constant text := '2026-09-v1';$q$, $q$c_agreement constant text := '2026-12-v2';$q$);
  out := replace(out, $q$or v_contract ->> 'agreement_version' is distinct from c_agreement$q$,
                      $q$or coalesce(v_contract ->> 'agreement_version', '') not in (c_agreement, '2026-09-v1')$q$);
  out := replace(out, $q$vc.agreement_version = c_agreement) then$q$,
                      $q$vc.agreement_version = v_contract ->> 'agreement_version') then$q$);
  out := replace(out, $q$values (v_uid, v_sign, v_contract ->> 'signature_path', c_agreement);$q$,
                      $q$values (v_uid, v_sign, v_contract ->> 'signature_path', v_contract ->> 'agreement_version');$q$);
  execute out;

  -- sign_supplier_agreement
  def := pg_get_functiondef('public.sign_supplier_agreement(text, text)'::regprocedure);
  if md5(replace(def, E'\r', '')) <> 'cf3fa91928c359e5a6c8a4d0e0a7e6e6' then
    raise exception 'guard: sign_supplier_agreement is not the 2026-12-17 body';
  end if;
  if position($q$c_agreement constant text := '2026-09-v1';$q$ in def) = 0 then
    raise exception 'guard: sign_supplier_agreement has no version constant';
  end if;
  execute replace(def, $q$c_agreement constant text := '2026-09-v1';$q$, $q$c_agreement constant text := '2026-12-v2';$q$);
end
$v2$;

-- Self-check.
do $check$
declare
  s text := pg_get_functiondef('public.submit_vendor_registration(uuid, jsonb)'::regprocedure);
  k text := pg_get_functiondef('public.sign_supplier_agreement(text, text)'::regprocedure);
begin
  if position($q$'2026-12-v2'$q$ in s) = 0 or position($q$not in (c_agreement, '2026-09-v1')$q$ in s) = 0
     or position($q$'signature_path', v_contract ->> 'agreement_version')$q$ in s) = 0 then
    raise exception 'self-check: submit_vendor_registration does not take v2';
  end if;
  if position($q$'2026-12-v2'$q$ in k) = 0 then
    raise exception 'self-check: sign_supplier_agreement does not record v2';
  end if;
  if not (select prosecdef from pg_proc where oid = 'public.submit_vendor_registration(uuid, jsonb)'::regprocedure)
     or not (select prosecdef from pg_proc where oid = 'public.sign_supplier_agreement(text, text)'::regprocedure) then
    raise exception 'self-check: a function lost SECURITY DEFINER';
  end if;
  if has_function_privilege('anon', 'public.submit_vendor_registration(uuid, jsonb)', 'EXECUTE')
     or has_function_privilege('anon', 'public.sign_supplier_agreement(text, text)', 'EXECUTE') then
    raise exception 'self-check: anon can call a registration function';
  end if;
end
$check$;

commit;
