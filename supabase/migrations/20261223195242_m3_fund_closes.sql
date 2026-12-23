-- Closing prices of US funds from IEX's free historical files (DECISIONS D8). Additive only (AGENTS rule 8). RLS on,
-- no grants to anon or authenticated. Kept apart from app.market_prices_daily, whose source may not be shown, so the
-- two never mix and this one can be taken out on its own (the api's IEX_FUNDS switch).
create table if not exists app.fund_closes_daily (
  symbol text not null,
  market_date date not null,
  close numeric not null check (close > 0),
  -- Time of the last trade of the regular session on the IEX exchange, which is the close here.
  traded_at timestamp with time zone not null,
  retrieved_at timestamp with time zone not null default now(),
  primary key (market_date, symbol)
);
alter table app.fund_closes_daily enable row level security;
revoke all on app.fund_closes_daily from public, anon, authenticated;
grant select, insert, update, delete on app.fund_closes_daily to thesis_api;
