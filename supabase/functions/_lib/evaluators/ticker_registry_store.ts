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
           -- Manual edits win: is_supported and a suspended status are never turned back on, and a row from
           -- another feed (seeded by hand) keeps its data; it is only stamped as seen in this run.
           company_name = case when ticker_registry.source_feed = $2
             then excluded.company_name else ticker_registry.company_name end,
           exchange = case when ticker_registry.source_feed = $2
             then excluded.exchange else ticker_registry.exchange end,
           listing_status = case
             when ticker_registry.source_feed <> $2 or ticker_registry.listing_status = 'suspended'
               then ticker_registry.listing_status
             else 'active' end,
           is_supported = ticker_registry.is_supported,
           source_feed = ticker_registry.source_feed,
           source_updated_at = case when ticker_registry.source_feed = $2
             then excluded.source_updated_at else ticker_registry.source_updated_at end,
           last_synced_at = excluded.last_synced_at,
           raw_payload = case when ticker_registry.source_feed = $2
             -- The SEC number this symbol had before, and since when it has the new one: the company has a new
             -- number (sec/fact_pack/successors.ts needs it then), or the symbol went to another company.
             then excluded.raw_payload || case
               when (ticker_registry.raw_payload->>'cik') <> (excluded.raw_payload->>'cik')
               then jsonb_build_object('cik_before', ticker_registry.raw_payload->'cik',
                                       'cik_changed_at', excluded.last_synced_at)
               when ticker_registry.raw_payload ? 'cik_before'
               then jsonb_build_object('cik_before', ticker_registry.raw_payload->'cik_before',
                                       'cik_changed_at', ticker_registry.raw_payload->'cik_changed_at')
               else '{}'::jsonb end
             -- The company page and filing alerts need the SEC number, also for a row seeded by hand.
             when jsonb_typeof(ticker_registry.raw_payload) = 'object' and not ticker_registry.raw_payload ? 'cik'
             then ticker_registry.raw_payload || jsonb_build_object('cik', excluded.raw_payload->'cik')
             else ticker_registry.raw_payload end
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
        // Every row this run stamped. An SEC row in the run is never delisted (upsert reactivates it), so a
        // delisted SEC row here was stamped by delistMissing, not by the run, and is left out.
        `select count(*)::int as n from ticker_registry
          where last_synced_at >= $2::timestamptz and (source_feed <> $1 or listing_status <> 'delisted')`,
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
