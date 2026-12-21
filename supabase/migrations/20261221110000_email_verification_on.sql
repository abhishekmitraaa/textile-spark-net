-- Email verification on for everyone (Mitra, 2026-12-21: "Release it and turn it on for everyone").
-- From now on every email field has its Verify button, and Cosora emails an account only at an address it verified by a
-- code or by its Google or email sign-in (20261221100000, option B). Sellers whose business email isn't verified get no
-- Cosora email until they verify; Seller Home tells them. Off again: set enabled = false on the Feature switches page.
-- A migration's switch flip leaves no Admin Log row (only the Feature switches page writes one).
begin;

update public.feature_flags set enabled = true, updated_at = now() where key = 'email_verification';

do $check$
begin
  if not coalesce((select f.enabled from public.feature_flags f where f.key = 'email_verification'), false) then
    raise exception 'self-check: email_verification is not on';
  end if;
end
$check$;

commit;
