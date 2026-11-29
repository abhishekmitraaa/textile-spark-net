-- Region move: the vault secrets and the scheduled jobs (29 on 2026-11-29).
--   psql -v svc=<new service key> -v blog=<blog secret> -v active=<true|false> [-v bunny=<Bunny account key>]
-- bunny: the CDN purge key (trg_image_cdn_purge). Pass it only after the Storage copy: with it set, every file the copy
-- overwrites would ask Bunny to purge the live site's copy. A rehearsal leaves it out.
begin;
select vault.create_secret(:'svc', 'service_role_key', 'This project''s service key, read by the scheduled jobs that call edge functions') is not null as svc_saved;
select vault.create_secret(:'blog', 'blog_revalidate_secret', 'Shared with the blog''s Vercel project (revalidation)') is not null as blog_saved;
\if :{?bunny}
select vault.create_secret(:'bunny', 'bunny_account_api_key', 'Bunny account API key: CDN purge (migration 20261129150000)') is not null as bunny_saved;
\endif
-- cron-jobs.sql is generated from production at the move (the runbook, step 7).
\i /work/cron-jobs.sql
select count(*) filter (where cron.alter_job(jobid, active := :'active'::boolean) is null) as jobs_set from cron.job;
commit;
