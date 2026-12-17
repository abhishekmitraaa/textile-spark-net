#!/usr/bin/env bash
# How many page views' ads one database can answer (LOCAL STACK ONLY; ad-rotation-personalised-plan-2026-12-18.md §7).
# Seeds 1,000 running campaigns and 200 buyers with 100 viewed listings each, times each kind of call with pgbench, and
# removes it all. It commits while it runs: don't start it while another session is testing on the same stack.
#     bash scripts/ads/bench.sh [clients=8] [seconds=10]
set -euo pipefail
export MSYS_NO_PATHCONV=1  # Git Bash would turn /tmp into a Windows path
C=${1:-8}; S=${2:-10}; DB=supabase_db_localstack
sql() { docker exec -i $DB psql -U postgres -v ON_ERROR_STOP=1 -qAt "$@"; }
clean() {
  sql <<'SQL'
set session_replication_role = replica;
delete from admin.ad_turns where ad_id in (select id from advertisements where title = '[ADBENCH]');
delete from admin.ad_view_buckets where ad_id in (select id from advertisements where title = '[ADBENCH]');
delete from admin.ad_place_views where ad_id in (select id from advertisements where title = '[ADBENCH]');
delete from admin.ad_view_queue q where exists (select 1 from advertisements a where a.title = '[ADBENCH]' and a.id = q.ads[1]);
delete from recently_viewed where product_id in (select id from products where name = '[ADBENCH]');
delete from advertisements where title = '[ADBENCH]';
delete from products where name = '[ADBENCH]';
delete from search_query_embeddings where query_norm = normalise_search_query('adbench words');
update feature_flags set enabled = false where key in ('ad_rotation', 'ad_personalised');
SQL
}
trap clean EXIT
clean
sql <<'SQL'
set session_replication_role = replica;
create temp table c as select id, row_number() over (order by name) - 1 as n, count(*) over () as t from categories where parent_id is not null;
create temp table v as select ('[' || string_agg(round((random() - 0.5)::numeric, 4)::text, ',') || ']')::extensions.halfvec as e, g from generate_series(1, 50) g, generate_series(1, 1536) d group by g;
insert into products (id, vendor_id, name, status, price_value, category_id, embedding)
  select gen_random_uuid(), '22222222-2222-2222-2222-222222222222', '[ADBENCH]', 'live', 100, c.id, v.e
    from generate_series(1, 1000) x join c on c.n = x % c.t join v on v.g = 1 + x % 50;
insert into advertisements (vendor_id, product_id, title, placement, status, starts_at, ends_at)
  select vendor_id, id, '[ADBENCH]', (array['openListing','searchListing','featuredProduct','storePromotion','wholesalerPick','brandAd'])[1 + (row_number() over ())::int % 6],
         'active', now() - random() * interval '10 days', now() + interval '5 days' from products where name = '[ADBENCH]';
insert into recently_viewed (buyer_id, product_id, viewed_at)
  select b.id, p.id, now() - random() * interval '60 days'
    from (select id, row_number() over (order by id) n from buyer_profiles order by id limit 200) b
    cross join lateral (select id from products where name = '[ADBENCH]' and b.n > 0 order by md5(b.id::text || id::text) limit 100) p;
insert into search_query_embeddings (query_norm, embedding) select normalise_search_query('adbench words'), e from v where g = 1;
update feature_flags set enabled = true where key in ('ad_rotation', 'ad_personalised');
analyze products; analyze advertisements; analyze recently_viewed;
select admin.ad_turns_refresh(true);
analyze admin.ad_turns;
SQL
BUYERS=$(sql -c "select string_agg(quote_literal(id), ',' order by id) from (select id from buyer_profiles order by id limit 200) b")
ADS=$(sql -c "select string_agg(quote_literal(id), ',') from (select id from advertisements where title = '[ADBENCH]' limit 8) a")
CAT=$(sql -c "select id from categories where name = 'Denim' and parent_id is not null")
LOGIN="\\set b random(1, 200)
select set_config('request.jwt.claims', json_build_object('sub', (array[$BUYERS])[:b], 'role', 'authenticated')::text, false);"
run() { # name, script
  docker exec -i $DB sh -c "cat > /tmp/adbench.sql" <<< "$2"
  docker exec $DB pgbench -U postgres -n -c "$C" -j "$C" -T "$S" -f /tmp/adbench.sql postgres 2>&1 |
    awk -v n="$1" '/latency average/ {l=$4} /^tps/ {printf "%-46s %7.2f ms  %8.0f a second\n", n, l, $3}'
}
echo "$C connections, $S s each, 1,000 running campaigns"
run "nothing (the two round trips alone)" "$LOGIN
select 1;"
run "a buyer's ads, by their interests and activity" "$LOGIN
select count(*) from ads_for_place('newArrivalsSponsored');"
run "a buyer's product page" "$LOGIN
select count(*) from ads_for_place('productPage', array['$CAT']::uuid[]);"
run "a search" "$LOGIN
select count(*) from ads_for_place('searchResultsSponsored', array['$CAT']::uuid[], 'adbench words');"
run "a visitor (before the edge cache)" "select count(*) from ads_for_place('newArrivalsSponsored');"
run "a page's views recorded (8 ads)" "$LOGIN
select ad_impressions(array[$ADS]::uuid[], 'newArrivalsSponsored', null);"
echo "-- before: what each of those cost until now"
run "active_ads()" "$LOGIN
select count(*) from active_ads(12, null, array['openListing'], null);"
run "search_ads()" "$LOGIN
select count(*) from search_ads('adbench words', 12, array['searchListing','featuredProduct'], null);"
run "ad_impressions(), old (8 ads, visitors)" "\\set s random(1, 100000)
select set_config('request.jwt.claims', '', false);
select ad_impressions(p_ads => array[$ADS]::uuid[], p_session => 's' || :s);"
echo "-- the two jobs, once a minute"
sql -c "\\timing on" -c "select 'views waiting: ' || count(*) from admin.ad_view_queue" -c "select 'folded: ' || admin.ad_impressions_fold()" -c "select 'steps moved: ' || admin.ad_turns_refresh(true)" | grep -vE '^$'
