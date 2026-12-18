-- A signed-out viewer's group (admin.ad_viewer_bucket, 20261218100000) comes only from the address Cloudflare sets
-- (push security review, 2026-12-18). Through the API a caller without cf-connecting-ip no longer falls back to
-- x-forwarded-for or its own session id, both of which it could choose; every such caller shares one group, which the
-- fold caps like any other. Signed in: the account, as before. Jobs and SQL tests (no request at all) still key on the
-- session they pass. Groups decide only how far one caller's views can push a rival back in the turns.
-- Rollback: 20261218100000's body of admin.ad_viewer_bucket.

begin;

create or replace function admin.ad_viewer_bucket(p_session text)
returns smallint
language plpgsql
stable security definer
set search_path to ''
as $function$
declare
  v_key     text := (select auth.uid())::text;
  v_headers text := nullif(current_setting('request.headers', true), '');
  v_ip      text;
  v_net     inet;
begin
  if v_key is null and v_headers is null then
    v_key := 'session:' || coalesce(left(p_session, 64), 'none');   -- no request: a job or a test
  elsif v_key is null then
    begin
      v_ip := nullif(btrim(v_headers::json ->> 'cf-connecting-ip'), '');
      v_net := v_ip::inet;
      v_ip := case when family(v_net) = 6 and not v_net << '::ffff:0:0/96'::inet
                   then host(network(set_masklen(v_net, 64))) else host(v_net) end;
    exception when others then
      v_ip := null;
    end;
    v_key := coalesce('ip:' || v_ip, 'unknown');
  end if;
  return (((hashtextextended(v_key, 0) % 64) + 64) % 64)::smallint;
end
$function$;

revoke all on function admin.ad_viewer_bucket(text) from public, anon, authenticated;

-- ── Self-check ──────────────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare
  v_b smallint[] := '{}';
begin
  for i in 1..20 loop
    perform set_config('request.headers', json_build_object('x-forwarded-for', i || '.0.0.1')::text, true);
    v_b := v_b || admin.ad_viewer_bucket('s' || i);
  end loop;
  if (select count(distinct x) from unnest(v_b) x) <> 1 then
    raise exception 'self-check: a caller without Cloudflare''s address chose its group';
  end if;
  perform set_config('request.headers', '{"cf-connecting-ip":"203.0.113.7","x-forwarded-for":"1.0.0.1"}', true);
  if admin.ad_viewer_bucket('a') <> admin.ad_viewer_bucket('b') then
    raise exception 'self-check: the session moved a Cloudflare address to another group';
  end if;
  perform set_config('request.headers', '', true);
  if has_function_privilege('anon', 'admin.ad_viewer_bucket(text)', 'execute') then
    raise exception 'self-check: a browser can call admin.ad_viewer_bucket';
  end if;
end
$$;

commit;
