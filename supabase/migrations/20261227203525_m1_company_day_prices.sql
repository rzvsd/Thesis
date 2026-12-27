-- The closing prices behind company_month_prices, for every day that the SEC's files hold one, about six years back. A
-- Deep Dive takes from them the price of the day its report came out (DECISIONS D27).
-- Text, because it is a tenth of the size of json: "2026-10-30 270.37;3 269.05;..." is the first day and its price, then
-- the days since the one before and the price. On today's share count, like the monthly prices.
-- Additive only (AGENTS rule 8).
alter table app.company_month_prices add column if not exists days text not null default '';
