-- The checks a person sets on a company, such as "Operating margin above 40%". One row per user and company, with or
-- without following it. Additive only (AGENTS rule 8). RLS on, no grants to anon or authenticated.
-- Apply BEFORE deploying the api: the filing sweep reads this table, and without it nobody gets alerts about filings.
create table if not exists app.company_checks (
  user_id text not null references app.users(id) on delete cascade,
  ticker text not null,
  -- [{ "id", "metric", "direction", "limit" }], in the order the person gave them.
  checks jsonb not null check (jsonb_typeof(checks) = 'array' and jsonb_array_length(checks) between 1 and 5),
  -- Last day of the newest results the person has seen these checks on, or was told about. Null: not known when saved.
  seen_period_end date,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  primary key (user_id, ticker)
);
alter table app.company_checks enable row level security;
revoke all on app.company_checks from public, anon, authenticated;
grant select, insert, update, delete on app.company_checks to thesis_api;

-- The filing sweep looks up who has checks on a company.
create index if not exists idx_company_checks_ticker on app.company_checks (ticker);
