-- The Investment Autopsy for several purchases of one company (DECISIONS D25): one row per person, company and day. Takes
-- the place of app.company_purchases, which holds one row per company and was never filled. Additive only (AGENTS rule 8).
-- RLS on, no grants to anon or authenticated. Apply BEFORE deploying the api.
create table if not exists app.company_purchase_days (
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
  primary key (user_id, ticker, bought_on)
);
alter table app.company_purchase_days enable row level security;
revoke all on app.company_purchase_days from public, anon, authenticated;
grant select, insert, update, delete on app.company_purchase_days to thesis_api;
