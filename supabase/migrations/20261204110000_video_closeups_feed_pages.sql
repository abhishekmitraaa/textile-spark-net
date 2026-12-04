-- Video Closeups in pages (2026-12-04, todo "Page the Video Closeups feed").
--
-- video_closeups_feed(p_limit) returns at most 60 videos and the reel asked for 30, so it ended at 30 however many
-- were live. This adds video_closeups_feed(p_limit, p_offset) beside it: the same order (the tagged listing's recent
-- demand with the video's own age, documentation/ranking.md 4.7), from a position. The reel reads its first page as
-- before and the next ones as the viewer nears the end.
--
-- The one-argument function stays, unchanged: the first page still uses it, and so does a tab running an older app.
-- Neither has a default for the other's argument, so PostgREST never finds two candidates for one call.
-- An offset keeps working as demand moves between pages; the reel drops a video it already holds.

begin;

create or replace function public.video_closeups_feed(p_limit integer, p_offset integer)
returns table(video_id uuid)
language sql
stable
security definer
set search_path = ''
as $function$
  select s.id
    from (
      select v.id, v.created_at,
             coalesce(t.log2_score, '-infinity'::double precision) as a,
             ln(10.0) / ln(2.0)
               + extract(epoch from (v.created_at - timestamptz '2026-10-17 00:00:00+05:30')) / 604800.0 as b
        from public.product_videos v
        left join public.products x on x.id = v.product_id and x.status = 'live'
        left join public.product_trend t on t.product_id = x.id
       where v.status = 'live'
    ) s
   order by case
              when s.a = '-infinity'::double precision then s.b
              when least(s.a, s.b) - greatest(s.a, s.b) < -1000 then greatest(s.a, s.b)
              else greatest(s.a, s.b) + ln(1 + power(2.0, least(s.a, s.b) - greatest(s.a, s.b))) / ln(2.0)
            end desc,
            s.created_at desc, s.id
   limit least(greatest(coalesce(p_limit, 30), 1), 60)
  offset least(greatest(coalesce(p_offset, 0), 0), 10000);
$function$;
revoke all on function public.video_closeups_feed(integer, integer) from public;
grant execute on function public.video_closeups_feed(integer, integer) to anon, authenticated;

do $check$
begin
  -- From the start, the paged function is the old one, row for row.
  if exists (
    select 1 from (select video_id, row_number() over () as n from public.video_closeups_feed(60)) a
    full join (select video_id, row_number() over () as n from public.video_closeups_feed(60, 0)) b using (n)
     where a.video_id is distinct from b.video_id) then
    raise exception 'self-check: video_closeups_feed(60, 0) differs from video_closeups_feed(60)';
  end if;
  if exists (select 1 from pg_proc where oid = 'public.video_closeups_feed(integer, integer)'::regprocedure and not prosecdef) then
    raise exception 'self-check: video_closeups_feed(integer, integer) must be security definer';
  end if;
end
$check$;

commit;
