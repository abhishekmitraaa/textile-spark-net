-- The daily registration-uploads sweep runs again, and its check is a job of its own (Cosora-Admin review 2026-12-04,
-- AR2-H1; Mitra, 2026-12-05: "start fixing the high ones").
--
-- The job from 20261129100000_registration_uploads_sweep.sql failed every day on production from 2026-12-01:
--   select status, found, ran_at into v_bad from admin.registration_upload_sweeps ...
-- In PL/pgSQL `found` is also the built-in variable, so Postgres refused the column as ambiguous. The error rolled the
-- whole block back, and net.http_post only sends once its transaction commits, so the sweep function was never called
-- (admin.registration_upload_sweeps holds one manual dry run, 2026-11-28). Raising after the post can never work for
-- the same reason: any check that fails would cancel the run it is checking.
--
-- Now, as account-deletion-sweep does:
--   registration-uploads-sweep        53 3 * * *  posts to the sweep function and nothing else;
--   registration-uploads-sweep-alarm  23 4 * * *  30 minutes later, fails (so System Health's job list shows it) when no
--                                                 real run was recorded in the last 25 hours, or the last one was
--                                                 "braked", "error" or "partial".
-- The address is the project's own, as 20261202100000 does for the thumbnail queue: cosora.functions_origin when set
-- (the local stack's gateway), else admin.storage_origin. The old text named the Sydney project and was rewritten by
-- hand on the region move.
--
-- What the sweep deletes is unchanged (30 days, at most 50 a run, braked above that). On production nothing was due on
-- 2026-12-05 (registration_uploads_sweep_due(51) returned 0), so the first run deletes nothing.

select cron.unschedule(j.jobid)
  from cron.job j
 where j.jobname in ('registration-uploads-sweep', 'registration-uploads-sweep-alarm');

select cron.schedule('registration-uploads-sweep', '53 3 * * *', $job$
  do $do$
  declare
    v_key text;
  begin
    select decrypted_secret into v_key from vault.decrypted_secrets where name = 'service_role_key';
    if v_key is null then
      raise exception 'registration-uploads-sweep: Vault secret service_role_key is missing, so unused registration uploads are not being removed';
    end if;
    perform net.http_post(
      url     := coalesce(nullif(current_setting('cosora.functions_origin', true), ''),
                          (select o.origin from admin.storage_origin o limit 1)) || '/functions/v1/registration-uploads-sweep',
      headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key),
      body    := '{}'::jsonb,
      timeout_milliseconds := 120000
    );
  end
  $do$;
$job$);

select cron.schedule('registration-uploads-sweep-alarm', '23 4 * * *', $job$
  do $do$
  declare
    v_last record;
  begin
    select r.ran_at, r.status, r.found as n_found, r.deleted as n_deleted
      into v_last
      from admin.registration_upload_sweeps r
     where r.ran_at > now() - interval '25 hours'
       and not r.dry_run
     order by r.ran_at desc
     limit 1;
    if not found then
      raise exception 'registration-uploads-sweep: no run was recorded in the last 25 hours, so unused registration uploads are not being removed (see cron.job_run_details and the function''s logs)';
    end if;
    if v_last.status in ('braked', 'error', 'partial') then
      raise exception 'registration-uploads-sweep: the run at % was "%" (% due, % deleted); see admin.registration_upload_sweeps',
        v_last.ran_at, v_last.status, v_last.n_found, v_last.n_deleted;
    end if;
  end
  $do$;
$job$);

-- Self-check: both jobs exist, neither names a project's address, and the alarm no longer reads a bare "found" column.
do $check$
declare
  v_sweep text;
  v_alarm text;
begin
  select command into v_sweep from cron.job where jobname = 'registration-uploads-sweep';
  select command into v_alarm from cron.job where jobname = 'registration-uploads-sweep-alarm';
  if v_sweep is null or v_alarm is null then
    raise exception 'registration uploads sweep: a job is missing';
  end if;
  if v_sweep ~ 'https://[a-z]+\.supabase\.co' then
    raise exception 'registration uploads sweep: the job names a project address';
  end if;
  if v_sweep ~* 'raise exception ''registration-uploads-sweep: the run' then
    raise exception 'registration uploads sweep: the posting job must not check runs (a raise cancels the post)';
  end if;
  if v_alarm ~ 'select status, found' then
    raise exception 'registration uploads sweep: the alarm still reads the ambiguous column';
  end if;
end
$check$;
