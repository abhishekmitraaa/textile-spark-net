-- Requirement review says what staff can keep to, and Cosora-Admin raises an overdue alert (Cosora-Admin review
-- 2026-12-04, AR2-M4; Mitra, 2026-12-05: "Honest wording + overdue alert").
--
-- Buyers were told review "usually takes 3–5 minutes", but every requirement is checked by a person, and on
-- 2026-12-05 two had waited 18 days. The buyer app now says "a few hours on working days"; a requirement waiting
-- longer than 4 hours is overdue. admin_rfq_review_status() gives Cosora-Admin the waiting count, how many are overdue
-- and the oldest, for the alert every reviewer sees on every page. admin_rfq_pending_count() stays for the panel
-- build that still calls it.

create or replace function public.admin_rfq_review_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform admin.require_rfq_reviewer();
  return (
    select jsonb_build_object(
      'pending', count(*),
      'overdue', count(*) filter (where s.created_at < now() - interval '4 hours'),
      'overdue_hours', 4,
      'oldest_at', min(s.created_at))
      from public.rfq_submissions s
     where s.state = 'pending'
  );
end
$$;

revoke all on function public.admin_rfq_review_status() from public, anon;
grant execute on function public.admin_rfq_review_status() to authenticated;

do $check$
begin
  if has_function_privilege('anon', 'public.admin_rfq_review_status()', 'execute') then
    raise exception 'admin_rfq_review_status: visitors must not call it';
  end if;
end
$check$;
