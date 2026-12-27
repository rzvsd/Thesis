-- The Investment Autopsy (DECISIONS D25): when a person bought a company's share, at what price and why, and what
-- Thesis read from the SEC for it. One row per person and company. Additive only (AGENTS rule 8). RLS on, no grants to
-- anon or authenticated. Apply BEFORE deploying the api.
create table if not exists app.company_purchases (
  user_id text not null references app.users(id) on delete cascade,
  ticker text not null,
  bought_on date not null,
  -- Dollars for one share, as typed. Null: the monthly price of the SEC is used.
  paid numeric check (paid > 0),
  reason text not null default '' check (length(reason) <= 1000),
  reason_on date,
  price_now numeric check (price_now > 0),
  price_now_on date,
  -- The company as known on that day and its news since, with the keys of what they were made from.
  work jsonb,
  -- The text an AI wrote from the finished page.
  story jsonb,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  primary key (user_id, ticker)
);
alter table app.company_purchases enable row level security;
revoke all on app.company_purchases from public, anon, authenticated;
grant select, insert, update, delete on app.company_purchases to thesis_api;

-- What the api spent on AI texts, by month. The api takes money from here before it asks, so a month's limit holds.
create table if not exists app.ai_spend (
  month text not null check (month ~ '^\d{4}-\d{2}$'),
  purpose text not null,
  usd numeric not null default 0,
  questions integer not null default 0,
  updated_at timestamp with time zone not null default now(),
  primary key (month, purpose)
);
alter table app.ai_spend enable row level security;
revoke all on app.ai_spend from public, anon, authenticated;
grant select, insert, update on app.ai_spend to thesis_api;
