-- 0004_grok_briefs: the Grok section of the newsletter. The site owner pastes the output of their Grok bot (the bot runs inside the Grok app,
-- there is no API to read), the site parses it into items and stores one row per brief. Everyone can read; only the owner can write.
-- Safe to run more than once. Run it once in the Supabase SQL editor.

create table if not exists public.grok_briefs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  title text null check (char_length(title) <= 120),
  -- the parsed items: [{ "title": "...", "summary": "...", "url": "https://..." }], 1 to 20 of them
  items jsonb not null check (case when jsonb_typeof(items) = 'array' then jsonb_array_length(items) between 1 and 20 else false end),
  -- what the owner pasted, kept so a brief can be re-read or re-parsed
  raw_text text null check (char_length(raw_text) <= 8000)
);

create index if not exists grok_briefs_created_at_idx on public.grok_briefs (created_at desc);

alter table public.grok_briefs enable row level security;

-- Anyone, signed in or not, can read the briefs.
drop policy if exists grok_briefs_read on public.grok_briefs;
create policy grok_briefs_read on public.grok_briefs for select to anon, authenticated using (true);

-- Only the owner can write. The check reads the email in the signed-in user's token (Google sign-in, so it is verified).
-- OWNER EMAIL: if the owner changes, replace the address below in all three policies and in src/features/discover/profile.ts (keep it lowercase here).
drop policy if exists grok_briefs_owner_insert on public.grok_briefs;
create policy grok_briefs_owner_insert on public.grok_briefs for insert to authenticated
  with check (lower(auth.jwt() ->> 'email') = 'zadigcolin76@gmail.com');

drop policy if exists grok_briefs_owner_update on public.grok_briefs;
create policy grok_briefs_owner_update on public.grok_briefs for update to authenticated
  using (lower(auth.jwt() ->> 'email') = 'zadigcolin76@gmail.com')
  with check (lower(auth.jwt() ->> 'email') = 'zadigcolin76@gmail.com');

drop policy if exists grok_briefs_owner_delete on public.grok_briefs;
create policy grok_briefs_owner_delete on public.grok_briefs for delete to authenticated
  using (lower(auth.jwt() ->> 'email') = 'zadigcolin76@gmail.com');

-- Newer Supabase projects do not grant API access to new tables (see 0003_grants.sql). Reading is open to everyone; writing is granted to
-- signed-in users, and the policies above let only the owner's rows through.
grant usage on schema public to anon, authenticated;
grant select on table public.grok_briefs to anon, authenticated;
grant insert, update, delete on table public.grok_briefs to authenticated;
