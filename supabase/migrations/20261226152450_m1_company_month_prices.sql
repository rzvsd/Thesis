-- One share price a month per company, from the SEC's "fails to deliver" files, corrected for share splits. A shared
-- cache of public figures, never user data. The licensed security number (CUSIP) of those files is never stored.
-- Additive only (AGENTS rule 8). RLS on, no grants to anon or authenticated.
create table if not exists app.company_month_prices (
  ticker text primary key,
  -- [["2026-11-27", 358.54], ...]: day of the price and dollars, oldest first, at most 121.
  points jsonb not null check (jsonb_typeof(points) = 'array'),
  -- [["2020-09-02", 4], ...]: the splits the prices were corrected for.
  splits jsonb not null default '[]'::jsonb check (jsonb_typeof(splits) = 'array'),
  -- The newest SEC file read, such as 202611b.
  file text not null,
  updated_at timestamp with time zone not null default now()
);
alter table app.company_month_prices enable row level security;
revoke all on app.company_month_prices from public, anon, authenticated;
grant select, insert, update, delete on app.company_month_prices to thesis_api;

-- The SEC files that were stored to their end, so a run that broke off is done again.
create table if not exists app.month_price_files (
  file text primary key,
  stored_at timestamp with time zone not null default now()
);
alter table app.month_price_files enable row level security;
revoke all on app.month_price_files from public, anon, authenticated;
grant select, insert, update, delete on app.month_price_files to thesis_api;
