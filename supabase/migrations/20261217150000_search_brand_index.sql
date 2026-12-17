-- Search by brand name, through an index (Mitra, 2026-12-17: "fix the speed issue with a stored brand name index").
-- 20261217140000 matched the phrase against every seller's name with two regular expressions on every search: 22–43 ms
-- over 8,631 sellers on the local stack, growing with every seller. Now each seller's name is turned once into its
-- search keys, kept in a GIN index on vendor_profiles, and a search looks its phrase's keys up in that index.
--
-- public.brand_name_words(text): the one normalisation, for brand names and phrases alike: lower-cased, apostrophes
-- dropped, every other run of non-letters/digits one space, trimmed (no LIKE wildcard survives it).
-- public.brand_search_keys(text): a name's keys.
--   'w:<words>'  the whole brand (as written, and without a possessive 's), 3 to 120 characters, up to 12 words;
--   'p:<text>'   every start of the brand from the start of one of its first 12 words, 2 to 120 characters
--                ("thread" in "ThreadOps Software" is 'p:thread'; "software" is 'p:software').
--   Bounded on purpose (security review, 2026-12-17): brand_name has no length limit and a seller's save computes the
--   keys, so unbounded they grew with words × length (a 3,000-character name ran for minutes). Only the name's first
--   500 characters are read, and a name gives at most 2 + 12 × 119 keys.
-- A phrase asks for 'w:' and each run of up to 12 of its words (among its first 50, 120 characters at most), and 'p:'
-- and the whole phrase (2 to 120 characters). Whether a match is whole comes from which keys found it, so a search
-- never computes a seller's keys (the index holds them). So the matches are 20261217140000's: whole brand (weight 2) = the brand is a run of the phrase's
-- words; brand word start (weight 1) = the phrase starts a word of the brand. Two edges differ, on purpose:
--   * a brand of more than 12 words or 120 characters, or found past the phrase's 50th word, is no longer a
--     whole-brand match, and a phrase of more than 120 characters starts no brand word; keeps keys and lookups small
--     (search is open to signed-out visitors);
--   * the possessive-free form also drops a brand's other apostrophes ("D'Souza's" is found by "dsouza", as the
--     phrase side always dropped them).
-- The index is an expression index, not a column: nothing to grant on vendor_profiles, nothing for the Admin Log, and
-- no browser can write it. Postgres computes it on every write to a seller's row with the writer's rights, so both
-- functions are executable by authenticated and service_role (a function a write calls must be; see moq_text in
-- documentation/claude.md).
--
-- match_products() keeps its signature, grants, lists, weights, lifts and order; only the brand list's lookup
-- changes. Base: 20261217140000 (production md5(prosrc) 1894915523e3ff69c33bd4f80cfb8e65).
-- Rollback: re-run 20261217140000's match_products; the index and functions can stay.
-- A later change to brand_search_keys() must be followed by `reindex index vendor_profiles_brand_search_keys_idx`:
-- the index holds the keys the old version made.

begin;

create or replace function public.brand_name_words(name text)
returns text
language sql
immutable strict parallel safe
set search_path = pg_catalog
as $$
  select btrim(regexp_replace(regexp_replace(lower(name), '[''’]', '', 'g'), '[^[:alnum:]]+', ' ', 'g'))
$$;

create or replace function public.brand_search_keys(name text)
returns text[]
language sql
immutable strict parallel safe
set search_path = pg_catalog
as $$
  with n as (
    -- The first 500 characters only: no brand needs more, and nothing below grows with the rest.
    select public.brand_name_words(left(name, 500)) as bn,
           -- Without a possessive 's ("Homey's" is also "homey"), then normalised the same way.
           public.brand_name_words(regexp_replace(lower(left(name, 500)), '[''’]s\M', '', 'g')) as bn0
  ),
  w as (
    select (string_to_array(n.bn, ' '))[1:12] as ws from n where n.bn <> ''
  ),
  -- The brand from the start of each of its first 12 words: "zentrovik weaves studio", "weaves studio", "studio".
  s as (
    select array_to_string(w.ws[i:], ' ') as suf from w, generate_subscripts(w.ws, 1) as i
  )
  select coalesce(array_agg(distinct k.key), '{}'::text[])
  from (
    select 'w:' || n.bn from n
     where length(n.bn) between 3 and 120 and array_length(string_to_array(n.bn, ' '), 1) <= 12
    union all
    select 'w:' || n.bn0 from n
     where length(n.bn0) between 3 and 120 and array_length(string_to_array(n.bn0, ' '), 1) <= 12
    union all
    select 'p:' || left(s.suf, len)
    from s, generate_series(2, least(length(s.suf), 120)) as len
    where substr(s.suf, len, 1) <> ' '          -- a phrase is trimmed, so it never ends in a space
  ) k(key)
$$;

revoke all on function public.brand_name_words(text) from public, anon;
revoke all on function public.brand_search_keys(text) from public, anon;
grant execute on function public.brand_name_words(text) to authenticated, service_role;
grant execute on function public.brand_search_keys(text) to authenticated, service_role;

create index if not exists vendor_profiles_brand_search_keys_idx
  on public.vendor_profiles using gin (public.brand_search_keys(brand_name));

CREATE OR REPLACE FUNCTION public.match_products(query text, query_embedding halfvec DEFAULT NULL::halfvec, match_count integer DEFAULT 40, boost_weight double precision DEFAULT 0.05, max_distance double precision DEFAULT 0.80)
 RETURNS TABLE(id uuid, score double precision, fts_rank integer, vec_rank integer, boost_tier integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  with params as (
    select
      nullif(trim(coalesce(query, '')), '')                  as qtext,
      greatest(coalesce(match_count, 40), 40)                as depth,
      60                                                     as rrf_k
  ),
  ts as (
    select websearch_to_tsquery('english', qtext) as tsq
    from params where qtext is not null
  ),
  fts_hits as (
    select s.id, row_number() over () as rank
    from (
      select p.id
      from public.products p
      cross join ts
      left join public.product_trend tr on tr.product_id = p.id
      -- status = 'live' is load-bearing: SECURITY DEFINER bypasses RLS, so this
      -- filter is the only thing keeping draft / under_review / rejected
      -- listings out of buyer search results.
      where p.status = 'live'
        and p.fts @@ ts.tsq
      order by ts_rank(p.fts, ts.tsq) desc, coalesce(tr.log2_score, '-infinity'::double precision) desc, p.id
      limit (select depth from params)
    ) s
  ),
  vec_hits as (
    select s.id, row_number() over () as rank
    from (
      select p.id
      from public.products p
      where p.status = 'live'
        and query_embedding is not null
        and p.embedding is not null
        -- The cutoff. Without it an unrelated query still returns the whole
        -- catalogue, because nearest-neighbour search always has a nearest.
        and (p.embedding <=> query_embedding) < max_distance
      order by p.embedding <=> query_embedding, p.id
      limit (select depth from params)
    ) s
  ),
  -- The phrase as words, normalised as brand names are (brand_name_words).
  qnorm as (
    select public.brand_name_words(left(qtext, 2000)) as qn
    from params where qtext is not null
  ),
  -- The keys the phrase asks for: 'w:' and every run of up to 12 of its words (first 50 words), and 'p:' and the
  -- whole phrase when it has 2+ characters. See brand_search_keys().
  qkeys as (
    select array(
             select 'w:' || array_to_string(x.ws[i:j], ' ')
             from generate_subscripts(x.ws, 1) as i, generate_subscripts(x.ws, 1) as j
             where j >= i and j - i < 12 and length(array_to_string(x.ws[i:j], ' ')) <= 120
           ) as wkeys,
           case when length(x.qn) between 2 and 120 then array['p:' || x.qn] else '{}'::text[] end as pkeys
    from (select q.qn, (string_to_array(q.qn, ' '))[1:50] as ws from qnorm q where q.qn <> '') x
  ),
  -- Sellers whose brand name matches the phrase, two lookups in vendor_profiles_brand_search_keys_idx:
  -- whole = the brand is a run of the phrase's words; otherwise the phrase starts a word of the brand.
  brands as (
    select b.id, bool_or(b.whole) as whole
    from (
      select vp.id, true as whole
      from qkeys q join public.vendor_profiles vp on public.brand_search_keys(vp.brand_name) && q.wkeys
      union all
      select vp.id, false
      from qkeys q join public.vendor_profiles vp on public.brand_search_keys(vp.brand_name) && q.pkeys
    ) b
    group by b.id
  ),
  brand_hits as (
    select s.id, s.whole, row_number() over () as rank
    from (
      select p.id, br.whole
      from brands br
      join public.products p on p.vendor_id = br.id
      left join public.product_trend tr on tr.product_id = p.id
      -- Live only, as above: this is a definer function.
      where p.status = 'live'
      order by br.whole desc, coalesce(tr.log2_score, '-infinity'::double precision) desc, p.created_at desc, p.id
      limit (select depth from params)
    ) s
  ),
  hits as (
    select f.id, 1.0 / ((select rrf_k from params) + f.rank) as part, f.rank as fts_rank, null::bigint as vec_rank
    from fts_hits f
    union all
    select v.id, 1.0 / ((select rrf_k from params) + v.rank), null, v.rank
    from vec_hits v
    union all
    select b.id, (case when b.whole then 2 else 1 end) * 1.0 / ((select rrf_k from params) + b.rank), null, null
    from brand_hits b
  ),
  fused as (
    select h.id, sum(h.part) as rrf, min(h.fts_rank) as fts_rank, min(h.vec_rank) as vec_rank
    from hits h
    group by h.id
  )
  select
    fu.id,
    (fu.rrf * (1 + boost_weight * bt.tier)
     -- Trade buyers: approved international sellers ×1.10 (Mitra, 2026-11-13). Read once per query.
     * case when (select admin.viewer_trade_buyer()) and vp.onboarding_complete and vp.country_code <> 'IN'
            then 1.10 else 1 end)::double precision as score,
    fu.fts_rank::int,
    fu.vec_rank::int,
    bt.tier::int
  from fused fu
  join public.products p on p.id = fu.id
  left join public.product_trend tr on tr.product_id = p.id
  left join public.vendor_profiles vp on vp.id = p.vendor_id
  left join public.subscription_plans sp on sp.id = vp.plan_id
  cross join lateral (
    select case
      when vp.plan_expires_at is not null and vp.plan_expires_at > now()
      then coalesce((sp.limits ->> 'search_boost_tier')::int, 0)
      else 0
    end as tier
  ) bt
  order by score desc, coalesce(tr.log2_score, '-infinity'::double precision) desc, fu.id
  limit coalesce(match_count, 40);
$function$;

-- Self-check.
do $$
declare
  v_vendor uuid;
  v_brand  text;
  v_n      int;
  v_bad    int;
  v_q      text;
  v_diff   int;
  v_phrases int := 0;
begin
  -- Still a definer function closed to browsers (search_products() is the public door).
  if not (select prosecdef from pg_proc
          where oid = 'public.match_products(text,halfvec,integer,double precision,double precision)'::regprocedure) then
    raise exception 'self-check: match_products is no longer SECURITY DEFINER';
  end if;
  if has_function_privilege('anon', 'public.match_products(text,halfvec,integer,double precision,double precision)', 'execute')
     or has_function_privilege('authenticated', 'public.match_products(text,halfvec,integer,double precision,double precision)', 'execute') then
    raise exception 'self-check: match_products is executable by a browser role';
  end if;
  -- A seller's own save computes the index: the writer must be able to run the key functions.
  if not has_function_privilege('authenticated', 'public.brand_search_keys(text)', 'execute')
     or not has_function_privilege('authenticated', 'public.brand_name_words(text)', 'execute') then
    raise exception 'self-check: sellers could not save their profile (key functions not executable)';
  end if;

  -- The index finds what 20261217140000's scan found. For phrases made from the sellers' own names (the name, its
  -- first word, its first two letters, the name inside a phrase, a possessive, the middle of a word), the sellers
  -- matched and whether the match is whole must be the same both ways. The reference below is 20261217140000's test
  -- with the new possessive-free form; brands of 13+ words are left out (different by design).
  for v_q in
    select distinct q from (
      select vp.brand_name as q from public.vendor_profiles vp
      union all select split_part(public.brand_name_words(vp.brand_name), ' ', 1) from public.vendor_profiles vp
      union all select left(public.brand_name_words(vp.brand_name), 2) from public.vendor_profiles vp
      union all select 'red ' || vp.brand_name || ' belts' from public.vendor_profiles vp
      union all select vp.brand_name || '''s' from public.vendor_profiles vp
      union all select substr(public.brand_name_words(vp.brand_name), 2, 4) from public.vendor_profiles vp
    ) t
    where q is not null and q !~ '[''’]' and q <> ''
    order by q
    limit 300
  loop
    v_phrases := v_phrases + 1;
    with qn as (select public.brand_name_words(v_q) as qn),
    old as (
      select vp.id,
             ((length(b.bn) >= 3 and (' ' || q.qn || ' ') like ('% ' || b.bn || ' %'))
              or (length(b.bn0) >= 3 and (' ' || q.qn || ' ') like ('% ' || b.bn0 || ' %'))) as whole,
             (length(q.qn) >= 2 and (' ' || b.bn) like ('% ' || q.qn || '%')) as starts
      from public.vendor_profiles vp
      cross join qn q
      cross join lateral (
        select public.brand_name_words(vp.brand_name) as bn,
               public.brand_name_words(regexp_replace(lower(vp.brand_name), '[''’]s\M', '', 'g')) as bn0
      ) b
      where vp.brand_name is not null and q.qn <> '' and b.bn <> ''
        and array_length(string_to_array(b.bn, ' '), 1) <= 12 and length(b.bn) <= 120
    ),
    old_hits as (select id, whole from old where whole or starts),
    k as (
      select array(select 'w:' || array_to_string(ws[i:j], ' ')
                   from generate_subscripts(ws, 1) i, generate_subscripts(ws, 1) j
                   where j >= i and j - i < 12 and length(array_to_string(ws[i:j], ' ')) <= 120) as wkeys,
             case when length(qn) between 2 and 120 then array['p:' || qn] else '{}'::text[] end as pkeys
      from (select qn, (string_to_array(qn, ' '))[1:50] as ws from qn where qn <> '') x
    ),
    new_hits as (
      select b.id, bool_or(b.whole) as whole
      from (
        select vp.id, true as whole from k join public.vendor_profiles vp on public.brand_search_keys(vp.brand_name) && k.wkeys
        union all
        select vp.id, false from k join public.vendor_profiles vp on public.brand_search_keys(vp.brand_name) && k.pkeys
      ) b
      join public.vendor_profiles vp on vp.id = b.id
      where array_length(string_to_array(public.brand_name_words(vp.brand_name), ' '), 1) <= 12
        and length(public.brand_name_words(vp.brand_name)) <= 120
      group by b.id
    )
    select count(*) into v_diff from (
      (select * from old_hits except select * from new_hits)
      union all
      (select * from new_hits except select * from old_hits)
    ) d;
    if v_diff > 0 then
      raise exception 'self-check: the brand index and the old scan disagree on the phrase "%" (% sellers)', v_q, v_diff;
    end if;
  end loop;
  raise notice 'self-check: % phrases matched the same sellers through the index', v_phrases;

  -- Keys stay bounded whatever a seller types (security review): a huge name gives at most 2 + 12 x 119 keys, fast.
  declare t0 timestamptz := clock_timestamp(); v_keys int;
  begin
    v_keys := cardinality(public.brand_search_keys(repeat('ab ', 100000)));
    if v_keys > 2 + 12 * 119 then
      raise exception 'self-check: a long brand name gives % keys', v_keys;
    end if;
    v_keys := cardinality(public.brand_search_keys(repeat('abcdefghij', 10000)));
    if v_keys > 2 + 12 * 119 then
      raise exception 'self-check: a long one-word brand name gives % keys', v_keys;
    end if;
    if clock_timestamp() - t0 > interval '2 seconds' then
      raise exception 'self-check: keys for long brand names took %', clock_timestamp() - t0;
    end if;
  end;

  -- A seller with a live listing and a brand name of at least 3 letters is found by that name, and every row is live.
  select vp.id, vp.brand_name into v_vendor, v_brand
  from public.vendor_profiles vp
  where length(public.brand_name_words(vp.brand_name)) >= 3
    and exists (select 1 from public.products p where p.vendor_id = vp.id and p.status = 'live')
  order by vp.id
  limit 1;
  if v_vendor is not null then
    select count(*) filter (where p.vendor_id = v_vendor), count(*) filter (where p.status <> 'live')
      into v_n, v_bad
    from public.match_products(v_brand, null, 200) m
    join public.products p on p.id = m.id;
    if v_n = 0 then
      raise exception 'self-check: searching the brand "%" finds none of its live listings', v_brand;
    end if;
    if v_bad > 0 then
      raise exception 'self-check: a search returned a listing that is not live';
    end if;
  end if;

  -- An empty phrase still returns nothing; a phrase of only punctuation finds no brand.
  if exists (select 1 from public.match_products('', null, 40)) or exists (select 1 from public.match_products(null, null, 40)) then
    raise exception 'self-check: an empty phrase returned rows';
  end if;
end $$;

commit;
