// The Postgres ticker registry store. Runs only when THESIS_TEST_DB_URL is set (CI has no database).
// Rows use unique symbols and are removed. Stamps lie in 1999, so delistMissing touches only these rows.
import { assertEquals } from "jsr:@std/assert@1.0.13";
import { db } from "../store/common.ts";
import { symbolMovedAt } from "../sec/store.ts";
import { cleanup, dbTest, testSymbol } from "../store/profile_testdb.ts";
import { isSupportedTicker, searchTickers } from "../store/tickers.ts";
import { SEC_REGISTRY_FEED } from "./ticker_registry.ts";
import { postgresTickerRegistryStore } from "./ticker_registry_store.ts";

dbTest("registry store upserts active rows, counts a run and delists rows missing from it", async () => {
  const store = postgresTickerRegistryStore(db());
  const kept = testSymbol();
  const gone = testSymbol();
  const cls = `${kept.slice(0, 6)}.B`;
  const old = "1999-12-30T00:00:00.000Z";
  const run = "1999-12-31T00:00:00.000Z";
  try {
    await store.upsert([
      { symbol: gone, companyName: "Gone Corp", exchange: "NYSE", cik: null, sourceSymbol: gone },
      { symbol: kept, companyName: "Old Name", exchange: "NYSE", cik: 1, sourceSymbol: kept },
    ], old);
    const upserted = await store.upsert([
      { symbol: kept, companyName: "Kept Corp", exchange: "NASDAQ", cik: 42, sourceSymbol: kept },
      {
        symbol: cls,
        companyName: "Kept Class B",
        exchange: "NYSE",
        cik: 42,
        sourceSymbol: `${kept.slice(0, 6)}-B`,
      },
    ], run);
    assertEquals(upserted, 2);
    const rows = await db()`
      select symbol, company_name, exchange, listing_status, is_supported, source_feed, raw_payload
        from ticker_registry where symbol = any(${[kept, gone, cls]}::text[]) order by symbol`;
    const bySymbol = new Map(rows.map((r) => [String(r.symbol), r]));
    assertEquals(bySymbol.get(kept)?.company_name, "Kept Corp");
    assertEquals(bySymbol.get(kept)?.exchange, "NASDAQ");
    assertEquals(bySymbol.get(kept)?.source_feed, SEC_REGISTRY_FEED);
    // Its number changed in this run. That is remembered, also after the next runs.
    const changed = {
      cik: 42,
      source_symbol: kept,
      cik_before: 1,
      cik_changed_at: "1999-12-31T00:00:00+00:00",
    };
    assertEquals(bySymbol.get(kept)?.raw_payload, changed);
    assertEquals(await symbolMovedAt(kept), run);
    assertEquals(await symbolMovedAt(cls), undefined);
    assertEquals(bySymbol.get(cls)?.raw_payload, { cik: 42, source_symbol: `${kept.slice(0, 6)}-B` });

    assertEquals(await store.delistMissing(run, new Date().toISOString()), 1);
    const [goneRow] = await db()`select listing_status from ticker_registry where symbol = ${gone}`;
    assertEquals(goneRow.listing_status, "delisted");
    assertEquals(await isSupportedTicker(gone), false);
    assertEquals(await isSupportedTicker(`${kept.slice(0, 6)}-b`), true);
    assertEquals((await searchTickers("kept class", 25)).map((r) => r.symbol), [cls]);
    assertEquals((await store.countSynced(run)) >= 2, true);

    // Manual blocks survive a sync: is_supported stays false and suspended stays suspended.
    await db()`update ticker_registry set is_supported = false where symbol = ${kept}`;
    await db()`update ticker_registry set listing_status = 'suspended' where symbol = ${cls}`;
    await store.upsert([
      { symbol: kept, companyName: "Kept Corp", exchange: "NASDAQ", cik: 42, sourceSymbol: kept },
      { symbol: cls, companyName: "Kept Class B", exchange: "NYSE", cik: 42, sourceSymbol: cls },
    ], run);
    const blocked = await db()`
      select symbol, is_supported, listing_status from ticker_registry
       where symbol = any(${[kept, cls]}::text[]) order by symbol`;
    const [again] = await db()`select raw_payload from ticker_registry where symbol = ${kept}`;
    assertEquals(again.raw_payload, changed);
    const blockedBy = new Map(blocked.map((r) => [String(r.symbol), r]));
    assertEquals(blockedBy.get(kept)?.is_supported, false);
    assertEquals(blockedBy.get(cls)?.listing_status, "suspended");

    // A later run brings it back.
    await store.upsert([{
      symbol: gone,
      companyName: "Gone Corp",
      exchange: "NYSE",
      cik: null,
      sourceSymbol: gone,
    }], run);
    assertEquals(await isSupportedTicker(gone), true);
  } finally {
    await cleanup([], [kept, gone, cls]);
  }
});
