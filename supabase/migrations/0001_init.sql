-- 0001_init: per-user settings, portfolio positions and watchlist, locked down with row level security.
-- Schema only, no data. Only signed-in users (role "authenticated") can touch their own rows; anon gets nothing.

-- One row per user: display currency preference.
create table user_settings (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  currency text not null default 'EUR' check (currency in ('EUR','USD','GBP','JPY','KRW')),
  updated_at timestamptz not null default now()
);

-- A holding the user owns: what, how many, bought at what price and when.
create table portfolio_positions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  ticker text not null,
  region text not null check (region in ('US','EU')),
  currency text not null,
  quantity numeric not null check (quantity > 0),
  buy_price numeric not null check (buy_price >= 0),
  buy_date date not null,
  created_at timestamptz not null default now()
);
create index portfolio_positions_user_id_idx on portfolio_positions (user_id);

-- A ticker the user follows without owning it; one entry per ticker per user.
create table watchlist_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  ticker text not null,
  region text not null check (region in ('US','EU')),
  created_at timestamptz not null default now(),
  unique (user_id, ticker)
);
create index watchlist_items_user_id_idx on watchlist_items (user_id);

alter table user_settings enable row level security;
alter table portfolio_positions enable row level security;
alter table watchlist_items enable row level security;

-- Each user can read and write only rows where user_id is their own id.
create policy own_rows on user_settings for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy own_rows on portfolio_positions for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy own_rows on watchlist_items for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
