// Closing prices of US funds, read from IEX's files by a job each night (jobs/data/run_iex.py) and used by the daily
// job for the Pulse's market numbers. Rules and the store of app.fund_closes_daily. The switch is in fund_prices.ts.
import type { Sql } from "../../_shared/db.ts";
import { logInfo } from "../../_shared/log.ts";
import { fundPricesOn } from "../store/fund_prices.ts";
import { type EvalResult, ok, validation } from "./result.ts";
import { addDaysToIsoDate, isPlainRecord, normalizeDateInput } from "./util.ts";

export interface FundClose {
  symbol: string;
  marketDate: string;
  close: number;
  tradedAt: string;
}

export interface FundClosesStore {
  /** Writes the rows, over older ones of the same day. Returns how many. */
  upsert(rows: FundClose[]): Promise<number>;
  /** The rows of the days from `from` to `to`, oldest first. */
  list(from: string, to: string): Promise<FundClose[]>;
}

export interface FundClosesDeps {
  store: FundClosesStore;
  now: () => Date;
}

/** Enough to hold the last two trading days over any run of holidays. */
const DAYS_BACK = 10;
const MAX_ROWS = 100;
const symbolPattern = /^[A-Z][A-Z.]{0,7}$/;

/** GET: the closes up to `as_of` (default today), and if fund prices are switched on at all. */
export async function listFundCloses(deps: FundClosesDeps, query: URLSearchParams): Promise<EvalResult> {
  const asked = query.get("as_of");
  const asOf = asked === null ? deps.now().toISOString().slice(0, 10) : normalizeDateInput(asked);
  if (!asOf) return validation("as_of must be in YYYY-MM-DD format.");
  if (!fundPricesOn()) return ok({ enabled: false, closes: [] });
  const rows = await deps.store.list(addDaysToIsoDate(asOf, -DAYS_BACK), asOf);
  return ok({
    enabled: true,
    closes: rows.map((row) => ({
      symbol: row.symbol,
      market_date: row.marketDate,
      close: row.close,
      traded_at: row.tradedAt,
    })),
  });
}

/** POST body: { market_date, closes: [{ symbol, close, traded_at }] }. All rows must be right, or none is stored. */
export async function ingestFundCloses(
  deps: FundClosesDeps,
  body: Record<string, unknown>,
): Promise<EvalResult> {
  const marketDate = normalizeDateInput(body.market_date);
  if (!marketDate || marketDate > deps.now().toISOString().slice(0, 10)) {
    return validation("market_date must be a past day in YYYY-MM-DD format.");
  }
  if (!Array.isArray(body.closes) || body.closes.length === 0 || body.closes.length > MAX_ROWS) {
    return validation(`closes must be an array of 1 to ${MAX_ROWS} entries.`);
  }
  const rows = new Map<string, FundClose>();
  for (const entry of body.closes) {
    const { symbol, close, traded_at } = isPlainRecord(entry) ? entry : {} as Record<string, unknown>;
    if (
      typeof symbol !== "string" || !symbolPattern.test(symbol) || typeof close !== "number" ||
      !Number.isFinite(close) || close <= 0 || typeof traded_at !== "string" ||
      !Number.isFinite(Date.parse(traded_at))
    ) return validation("Each close needs a symbol, a close above 0 and a traded_at time.");
    rows.set(symbol, { symbol, marketDate, close, tradedAt: new Date(traded_at).toISOString() });
  }
  if (!fundPricesOn()) return ok({ status: "off", market_date: marketDate, stored: 0 });
  const stored = await deps.store.upsert([...rows.values()]);
  logInfo("Fund closes stored", { market_date: marketDate, stored });
  return ok({ status: "ok", market_date: marketDate, stored });
}

export function postgresFundClosesStore(sql: Sql): FundClosesStore {
  return {
    async upsert(rows: FundClose[]): Promise<number> {
      const written = await sql.unsafe(
        // One JSON text cast through text, as in financials_store.ts (a $1::jsonb parameter is encoded twice).
        `insert into fund_closes_daily (symbol, market_date, close, traded_at)
         select x.symbol, x.market_date::date, x.close::numeric, x.traded_at::timestamptz
           from jsonb_to_recordset($1::text::jsonb)
             as x(symbol text, market_date text, close text, traded_at text)
         on conflict (market_date, symbol) do update set
           close = excluded.close, traded_at = excluded.traded_at, retrieved_at = now()
         returning symbol`,
        [
          JSON.stringify(rows.map((row) => ({
            symbol: row.symbol,
            market_date: row.marketDate,
            close: String(row.close),
            traded_at: row.tradedAt,
          }))),
        ],
      );
      return written.length;
    },

    async list(from: string, to: string): Promise<FundClose[]> {
      const rows = await sql.unsafe(
        `select symbol, to_char(market_date, 'YYYY-MM-DD') as market_date, close::float8 as close, traded_at
           from fund_closes_daily
          where market_date between $1::date and $2::date
          order by market_date, symbol`,
        [from, to],
      );
      return rows.map((row) => ({
        symbol: String(row.symbol),
        marketDate: String(row.market_date),
        close: Number(row.close),
        tradedAt: new Date(row.traded_at).toISOString(),
      }));
    },
  };
}
