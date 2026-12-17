-- Search finds a seller by its brand name (Mitra, 2026-12-17: the seller "Homey" had a live listing, but searching
-- "homey" found nothing). The submitted search, match_products(), read only a listing's own text (products.fts and
-- its embedding, both built from product_search_text()), which never holds the seller's name; the Brands tab of
-- Search Results groups those product results by seller, so it missed the brand too. Only the typing suggestions
-- (search_suggestions) knew store names.
--
-- Now match_products() has a third list beside words and meaning, "brand hits": the live listings of sellers whose
-- brand name matches the phrase, fused by the same reciprocal rank fusion (k = 60). Two kinds of match:
--   * whole brand (weight 2): the phrase is the brand name, or holds it as whole words ("homey belts" holds "Homey");
--     the brand must be at least 3 letters, so a one- or two-letter name doesn't match half of every phrase;
--   * brand word start (weight 1): the phrase starts a word of the brand name ("thread" finds "ThreadOps Software"),
--     at least 2 letters long.
-- Both sides are compared lower-cased, apostrophes dropped and every other run of non-letters/digits as one space,
-- so no LIKE wildcard can come from the phrase; a brand's possessive 's is optional ("Homey's" is found by "homey",
-- "homeys" and "homey's"). Within the list: whole-brand matches first, then recent demand
-- (product_trend), then newest, then id. Never an all-time counter.
-- The weight of 2 lets a whole-brand hit outrank one stray meaning hit (both would otherwise score 1/61). Plan and
-- trade lifts, the final order and the returned columns are unchanged; a brand-only hit has fts_rank and vec_rank
-- null. The function keeps its signature, so CREATE OR REPLACE keeps its grants (service_role, postgres only;
-- search_products() is the public door).
--
-- Base: production's definition read on 2026-12-17 (md5(prosrc) 12bf653836a5e5aa8e4a9326ecaedc12, the same on the
-- local stack). Rollback: re-run that definition (20261017190000_demand_everywhere.sql's match_products).

begin;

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
  -- The phrase as words: lower-cased, apostrophes dropped, every other run of non-letters/digits one space.
  qnorm as (
    select btrim(regexp_replace(regexp_replace(lower(qtext), '[''’]', '', 'g'), '[^[:alnum:]]+', ' ', 'g')) as qn
    from params where qtext is not null
  ),
  -- Sellers whose brand name matches the phrase. whole = the phrase is the brand or holds it as whole words, the
  -- brand read as written (bn) or without a possessive 's (bn0: "Homey's" is also "homey").
  brands as (
    select b.id, b.whole
    from (
      select vp.id, bn.bn,
             ((length(bn.bn) >= 3 and (' ' || q.qn || ' ') like ('% ' || bn.bn || ' %'))
              or (length(bn.bn0) >= 3 and (' ' || q.qn || ' ') like ('% ' || bn.bn0 || ' %'))) as whole,
             (length(q.qn) >= 2 and (' ' || bn.bn) like ('% ' || q.qn || '%'))                  as starts
      from public.vendor_profiles vp
      cross join qnorm q
      cross join lateral (
        select btrim(regexp_replace(regexp_replace(lower(vp.brand_name), '[''’]', '', 'g'), '[^[:alnum:]]+', ' ', 'g')) as bn,
               btrim(regexp_replace(regexp_replace(lower(vp.brand_name), '[''’]s\M', '', 'g'), '[^[:alnum:]]+', ' ', 'g')) as bn0
      ) bn
      where vp.brand_name is not null
        and q.qn <> ''
    ) b
    where b.bn <> '' and (b.whole or b.starts)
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

  -- A seller with a live listing and a brand name of at least 3 letters is found by that name, and every row is live.
  select vp.id, vp.brand_name into v_vendor, v_brand
  from public.vendor_profiles vp
  where length(btrim(regexp_replace(lower(vp.brand_name), '[^[:alnum:]]+', ' ', 'g'))) >= 3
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

  -- An empty phrase still returns nothing.
  if exists (select 1 from public.match_products('', null, 40)) or exists (select 1 from public.match_products(null, null, 40)) then
    raise exception 'self-check: an empty phrase returned rows';
  end if;
end $$;

commit;
