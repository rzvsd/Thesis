// Watchlist rows (app.watchlists, M1). SQL from PostgresStore in apps/product-api.
import { db, newId, nowIso } from "./common.ts";
import { pricesLicensed } from "./price_licence.ts";

export async function listWatchlistTickers(userId: string): Promise<string[]> {
  const rows = await db()`
    select ticker from watchlists where user_id = ${userId} order by ticker asc`;
  return rows.map((row) => String(row.ticker));
}

// Adding a ticker that is already there only refreshes added_at. Returns the updated list.
export async function addWatchlistTicker(userId: string, ticker: string): Promise<string[]> {
  await db()`
    insert into watchlists (id, user_id, ticker, added_at)
    values (${newId()}, ${userId}, ${ticker.trim().toUpperCase()}, ${nowIso()})
    on conflict (user_id, ticker) do update set added_at = excluded.added_at`;
  return listWatchlistTickers(userId);
}

export async function removeWatchlistTicker(userId: string, ticker: string): Promise<string[]> {
  await db()`delete from watchlists where user_id = ${userId} and ticker = ${ticker.trim().toUpperCase()}`;
  return listWatchlistTickers(userId);
}

// The newest daily close of each followed name, with the close before it, from app.market_prices_daily (filled by
// the daily price job, jobs/data/run_prices.py). A close older than PRICE_MAX_AGE_DAYS is stale and left out, as is
// a name with no close at all: with no licensed provider configured (PRICE_PROVIDER "none", Decisions/ph7 ADR-001)
// the table is empty and the list is empty, so the app shows no price rather than a wrong one.
export const PRICE_MAX_AGE_DAYS = 7;

export interface WatchlistPrice {
  ticker: string;
  close: number;
  marketDate: string;
  previousClose: number | null;
  previousDate: string | null;
  provider: string;
}

export async function listWatchlistPrices(
  userId: string,
  asOf: Date = new Date(),
): Promise<WatchlistPrice[]> {
  if (!pricesLicensed()) return [];
  const day = asOf.toISOString().slice(0, 10);
  const rows = await db()`
    select w.ticker, p.close, p.market_date::text as market_date, p.provider,
           prev.close as previous_close, prev.market_date::text as previous_date
      from watchlists w
      join lateral (
        select m.close, m.market_date, m.provider from market_prices_daily m
         where m.ticker = w.ticker
           and m.market_date <= ${day}::date
           and m.market_date >= ${day}::date - ${PRICE_MAX_AGE_DAYS}::int
         order by m.market_date desc limit 1
      ) p on true
      left join lateral (
        select m.close, m.market_date from market_prices_daily m
         where m.ticker = w.ticker
           and m.market_date < p.market_date
           and m.market_date >= p.market_date - ${PRICE_MAX_AGE_DAYS}::int
         order by m.market_date desc limit 1
      ) prev on true
     where w.user_id = ${userId}
     order by w.ticker asc`;
  return rows.flatMap((row) => {
    const close = Number(row.close);
    if (!Number.isFinite(close) || close <= 0) return [];
    const previous = row.previous_close == null ? NaN : Number(row.previous_close);
    const hasPrevious = Number.isFinite(previous) && previous > 0;
    return [{
      ticker: String(row.ticker),
      close,
      marketDate: String(row.market_date),
      previousClose: hasPrevious ? previous : null,
      previousDate: hasPrevious ? String(row.previous_date) : null,
      provider: String(row.provider),
    }];
  });
}

// The company name of each followed name, from the ticker registry (phone re-test R-4): a newly followed name has no
// report yet, so the app had only the ticker. Symbols are stored in registry spelling (BRK.B) on both sides.
export async function listWatchlistCompanies(userId: string): Promise<Record<string, string>> {
  const rows = await db()`
    select w.ticker, r.company_name
      from watchlists w
      join ticker_registry r on r.symbol = w.ticker
     where w.user_id = ${userId}
       and coalesce(trim(r.company_name), '') <> ''`;
  const out: Record<string, string> = {};
  for (const row of rows) out[String(row.ticker)] = String(row.company_name).trim();
  return out;
}
