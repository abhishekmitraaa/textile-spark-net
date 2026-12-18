#!/usr/bin/env bash
# Two approvals at the same moment for the last free place: one must start now, the other later. Without the lock in
# approve_ad_campaign() both would start (run with NOLOCK=1 to see it fail). LOCAL STACK ONLY: it commits fixtures titled
# [ADRACE], and removes them at the end. bash scripts/ads/cap-race.sh
set -u
P="docker exec -i supabase_db_localstack psql -U postgres -v ON_ERROR_STOP=1 -qAt"
V=22222222-2222-2222-2222-222222222222
CLAIMS='{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}'
clean() { $P <<SQL >/dev/null
set session_replication_role = replica;
delete from public.notifications where profile_id = '$V' and title like 'Your campaign was approved%' and created_at > now() - interval '10 minutes';
delete from admin.ad_review_log where ad_id in (select id from public.advertisements where title = '[ADRACE]');
delete from public.advertisements where title = '[ADRACE]';
delete from public.products where name = '[ADRACE]';
update public.feature_flags set enabled = false, allow_profile_ids = '{}' where key = 'ad_place_cap';
SQL
}
trap clean EXIT
clean
$P <<SQL || exit 1
set session_replication_role = replica;
update public.feature_flags set enabled = false, allow_profile_ids = array['$V']::uuid[] where key = 'ad_place_cap';
do \$\$ declare c uuid; p uuid; n int := 0; begin
  select id into c from public.categories where name = 'Polybags' and parent_id is not null limit 1;
  loop
    n := n + 1; exit when n > 100;
    p := gen_random_uuid();
    insert into public.products (id, vendor_id, name, status, price_value, category_id) values (p, '$V', '[ADRACE]', 'live', 100, c);
    if admin.ad_next_start('{brandAd}', array[c], interval '7 days', now(), null, 1) > now() then
      -- One place left: two campaigns wait for it.
      insert into public.advertisements (vendor_id, product_id, title, placement, status, starts_at, ends_at)
      select '$V', p, '[ADRACE]', 'brandAd', 'pending_review', now(), now() + interval '7 days' from generate_series(1, 2);
      exit;
    end if;
    insert into public.advertisements (vendor_id, product_id, title, placement, status, starts_at, ends_at)
    values ('$V', p, '[ADRACE]', 'brandAd', 'active', now() - interval '1 day', now() + interval '6 days');
  end loop;
end \$\$;
SQL
IDS=($($P -c "select id from public.advertisements where title = '[ADRACE]' and status = 'pending_review' order by id" | tr -d '\r'))
[ "${#IDS[@]}" = 2 ] || { echo "FAIL | the fixtures: ${#IDS[@]} waiting campaigns"; exit 1; }
if [ "${NOLOCK:-}" ]; then   # the same function with the lock taken out, under another name
  $P -c "do \$\$ begin execute replace(replace(pg_get_functiondef('public.approve_ad_campaign(uuid,text)'::regprocedure),
    'perform pg_advisory_xact_lock(hashtextextended(''cosora.ad_places'', 0));', ''), 'public.approve_ad_campaign', 'admin._adrace_approve'); end \$\$" || exit 1
  trap 'clean; $P -c "drop function if exists admin._adrace_approve(uuid, text)" >/dev/null' EXIT
  F=admin._adrace_approve
else F=public.approve_ad_campaign; fi
approve() { printf "begin; select set_config('request.jwt.claims', '%s', true); select 'RESULT ' || $F('%s', null); select pg_sleep(%s); commit;" "$CLAIMS" "$1" "$2" | $P | grep -o 'RESULT .*'; }
approve "${IDS[0]}" 3 > "${TMPDIR:-/tmp}/adrace.a" & A=$!
sleep 1
approve "${IDS[1]}" 0 > "${TMPDIR:-/tmp}/adrace.b" & B=$!
wait $A $B
GOT="$(cat "${TMPDIR:-/tmp}/adrace.a" "${TMPDIR:-/tmp}/adrace.b" | sort | tr -d '\r' | tr '\n' ' ')"
rm -f "${TMPDIR:-/tmp}/adrace.a" "${TMPDIR:-/tmp}/adrace.b"
[ "$GOT" = "RESULT active RESULT scheduled " ] && echo "PASS | two approvals at once, one place left | $GOT" || { echo "FAIL | two approvals at once, one place left | $GOT"; exit 1; }
