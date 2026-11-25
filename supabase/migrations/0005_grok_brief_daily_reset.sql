-- 0005_grok_brief_daily_reset: every day at 11:55 Paris time, delete the Grok briefs (so the owner posts a fresh one after that).
-- Needs the pg_cron extension (Supabase dashboard, Integrations, Cron, or `create extension if not exists pg_cron;`). Run once in the SQL editor.
-- pg_cron schedules in UTC (GMT) and Paris is UTC+1 in winter and UTC+2 in summer, so the job fires at BOTH 09:55 and 10:55 UTC and the
-- delete only does anything when the Paris clock reads 11:55. That keeps it right across the summer-time change.
-- The job runs with the rights of the user who creates it (the SQL editor user), which owns the table, so it is not blocked by row level security.
-- To change the time or the zone, edit the schedule and the HH24:MI test below; to stop it: select cron.unschedule('grok-brief-daily-reset');

select cron.schedule(
  'grok-brief-daily-reset',
  '55 9,10 * * *',
  $$ delete from public.grok_briefs where to_char(now() at time zone 'Europe/Paris', 'HH24:MI') = '11:55' $$
);

-- Check that it exists:        select jobid, jobname, schedule, active from cron.job;
-- See how the runs went:       select status, return_message, start_time from cron.job_run_details order by start_time desc limit 5;
