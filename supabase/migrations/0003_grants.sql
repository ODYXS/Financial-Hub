-- 0003_grants: let signed-in users reach their tables. 0001 turned on row level security and wrote the policies, but never granted table
-- privileges, and newer Supabase projects do not grant them to the API roles by default, so every request failed with
-- "permission denied for table ...". Row level security still limits each user to their own rows (policy own_rows); anon gets nothing.
-- Safe to run more than once.

grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.user_settings, public.portfolio_positions, public.watchlist_items to authenticated;

revoke all on table public.user_settings, public.portfolio_positions, public.watchlist_items from anon;
