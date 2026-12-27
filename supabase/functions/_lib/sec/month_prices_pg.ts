// app.company_month_prices and app.month_price_files (month_prices.ts).
import { db } from "../store/common.ts";
import type { MonthPrice, MonthPriceStore, PriceSplit } from "./month_prices.ts";

export const pgMonthPriceStore: MonthPriceStore = {
  async get(ticker) {
    const [row] = await db()`select points, splits from company_month_prices where ticker = ${ticker}`;
    if (!row) return undefined;
    return {
      points: Array.isArray(row.points) ? row.points as MonthPrice[] : [],
      splits: Array.isArray(row.splits) ? row.splits as PriceSplit[] : [],
    };
  },

  async withDays(ticker) {
    const [row] = await db()`select points, splits, days from company_month_prices where ticker = ${ticker}`;
    if (!row) return undefined;
    return {
      points: Array.isArray(row.points) ? row.points as MonthPrice[] : [],
      splits: Array.isArray(row.splits) ? row.splits as PriceSplit[] : [],
      days: String(row.days ?? ""),
    };
  },

  async save(file, rows) {
    // JSON goes in as text cast to jsonb: a jsonb parameter would be encoded twice (store.ts).
    const written = await db()`
      insert into company_month_prices (ticker, points, splits, days, file, updated_at)
      select x.ticker, x.points, x.splits, coalesce(x.days, ''), ${file}, now()
        from jsonb_to_recordset(${
      JSON.stringify(rows)
    }::text::jsonb) as x(ticker text, points jsonb, splits jsonb, days text)
      on conflict (ticker) do update set
        points = excluded.points, splits = excluded.splits, days = excluded.days, file = excluded.file, updated_at = now()
      returning ticker`;
    return written.length;
  },

  async file() {
    const [row] = await db()`select max(file) as file from month_price_files`;
    return row?.file ? String(row.file) : null;
  },

  async finish(file) {
    await db()`delete from company_month_prices where file <> ${file}`;
    await db()`
      insert into month_price_files (file, stored_at) values (${file}, now())
      on conflict (file) do update set stored_at = now()`;
  },

  async companies() {
    const rows = await db()`
      select symbol, raw_payload->>'cik' as cik from ticker_registry
       where is_supported = true and listing_status = 'active' and raw_payload->>'cik' ~ '^[0-9]{1,10}$'
       order by symbol`;
    return rows.map((row) => ({ symbol: String(row.symbol), cik: Number(row.cik) }));
  },
};
