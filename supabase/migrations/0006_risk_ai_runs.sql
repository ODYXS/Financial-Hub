-- 0006_risk_ai_runs: the daily AI risk check on the dashboard. One row per signed-in user per day (the calendar day in Europe/Paris, computed
-- by the Worker) holding the AI answer, so the check runs at most once a day per account and a reload shows the same answer.
-- The Worker writes with the user's own token, never a service key: row level security lets each user read and add only their own rows, and
-- the primary key (user_id, run_on) refuses a second row for the same day (409 to the Worker). There is no update and no delete policy, so a
-- user cannot clear the day to run it again. Safe to run more than once. Run it once in the Supabase SQL editor.

create table if not exists public.risk_ai_runs (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  run_on date not null,
  created_at timestamptz not null default now(),
  answer text not null check (char_length(answer) <= 4000),
  provider text not null,
  primary key (user_id, run_on)
);

alter table public.risk_ai_runs enable row level security;

-- Each signed-in user can read and add only rows where user_id is their own id. No update or delete policy for users.
drop policy if exists risk_ai_runs_select_own on public.risk_ai_runs;
create policy risk_ai_runs_select_own on public.risk_ai_runs for select to authenticated using (auth.uid() = user_id);

drop policy if exists risk_ai_runs_insert_own on public.risk_ai_runs;
create policy risk_ai_runs_insert_own on public.risk_ai_runs for insert to authenticated with check (auth.uid() = user_id);

-- Newer Supabase projects do not grant API access to new tables (see 0003_grants.sql); older ones grant everything by default, so start from
-- nothing. Signed-in users may read and insert (the policies above still limit them to their own rows); anon gets nothing.
revoke all on table public.risk_ai_runs from anon, authenticated;
grant usage on schema public to authenticated;
grant select, insert on table public.risk_ai_runs to authenticated;

-- Optional clean-up, NOT scheduled here: rows older than 30 days can be purged with pg_cron (enable Cron first, see 0005). To schedule it:
--   select cron.schedule('risk-ai-runs-purge', '30 3 * * *',
--     $$ delete from public.risk_ai_runs where run_on < (now() at time zone 'Europe/Paris')::date - 30 $$);
-- To stop it: select cron.unschedule('risk-ai-runs-purge');
