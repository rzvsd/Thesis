// Postgres store for the ticker registry sync (app.ticker_registry, M3's table). Rules in ticker_registry.ts.
import type { Sql } from "../../_shared/db.ts";
import { type RegistryRow, SEC_REGISTRY_FEED, type TickerRegistryStore } from "./ticker_registry.ts";

export function postgresTickerRegistryStore(sql: Sql): TickerRegistryStore {
  return {
    async upsert(rows: RegistryRow[], syncedAt: string): Promise<number> {
      // One JSON text cast through text, as in financials_store.ts (a $1::jsonb parameter is encoded twice).
      const result = await sql.unsafe(
        `insert into ticker_registry (symbol, company_name, exchange, listing_status, is_supported, source_feed,
           source_updated_at, last_synced_at, raw_payload)
         select x.symbol, x.company_name, x.exchange, 'active', true, $2, $3::timestamptz, $3::timestamptz,
                jsonb_build_object('cik', x.cik, 'source_symbol', x.source_symbol)
           from jsonb_to_recordset($1::text::jsonb)
             as x(symbol text, company_name text, exchange text, cik bigint, source_symbol text)
         on conflict (symbol) do update set
           company_name = excluded.company_name,
           exchange = excluded.exchange,
           listing_status = 'active',
           is_supported = true,
           source_feed = excluded.source_feed,
           source_updated_at = excluded.source_updated_at,
           last_synced_at = excluded.last_synced_at,
           raw_payload = excluded.raw_payload
         returning symbol`,
        [
          JSON.stringify(rows.map((row) => ({
            symbol: row.symbol,
            company_name: row.companyName,
            exchange: row.exchange,
            cik: row.cik,
            source_symbol: row.sourceSymbol,
          }))),
          SEC_REGISTRY_FEED,
          syncedAt,
        ],
      );
      return result.length;
    },

    async countSynced(syncedAt: string): Promise<number> {
      const [row] = await sql.unsafe(
        `select count(*)::int as n from ticker_registry
          where source_feed = $1 and listing_status = 'active' and last_synced_at >= $2::timestamptz`,
        [SEC_REGISTRY_FEED, syncedAt],
      );
      return Number(row?.n ?? 0);
    },

    async delistMissing(syncedAt: string, nowIso: string): Promise<number> {
      const rows = await sql.unsafe(
        `update ticker_registry
            set listing_status = 'delisted', last_synced_at = $3::timestamptz
          where source_feed = $1 and listing_status = 'active' and last_synced_at < $2::timestamptz
          returning symbol`,
        [SEC_REGISTRY_FEED, syncedAt, nowIso],
      );
      return rows.length;
    },
  };
}
