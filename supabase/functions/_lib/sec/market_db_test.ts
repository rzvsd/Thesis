// Runs only when THESIS_TEST_DB_URL points at a Postgres with the migrations (CI has none).
import { assertEquals } from "jsr:@std/assert@1.0.13";
import { db } from "../store/common.ts";
import { type InsiderRow, pgInsiderStore } from "./insider_store.ts";
import type { MonthPrices } from "./month_prices.ts";
import { pgMonthPriceStore } from "./month_prices_pg.ts";

Deno.test({
  name: "postgres: boss trade reports and month prices",
  ignore: !Deno.env.get("THESIS_TEST_DB_URL"),
  sanitizeResources: false,
  sanitizeOps: false,
  fn: async () => {
    const sql = db();
    const cik = "9999999942";
    try {
      const row: InsiderRow = {
        cik,
        reports: [{
          accession: "a",
          filed: "2026-12-22",
          url: "https://www.sec.gov/x",
          trades: [{
            job: "Board member",
            side: "sold",
            on: "2026-12-21",
            shares: 5,
            price: 2.5,
            planned: true,
          }],
        }],
        complete: false,
        partial: true,
        checkedAt: "2026-12-26T12:00:00.000Z",
      };
      assertEquals(await pgInsiderStore.get(cik), undefined);
      await pgInsiderStore.save(row);
      assertEquals(await pgInsiderStore.get(cik), row);
      await pgInsiderStore.save({ ...row, complete: true, reports: [] });
      assertEquals(await pgInsiderStore.get(cik), { ...row, complete: true, reports: [] });

      const prices: MonthPrices = {
        points: [["2026-10-30", 1.5], ["2026-11-27", 2]],
        splits: [["2026-11-02", 4]],
      };
      assertEquals(await pgMonthPriceStore.get("ZZPRI"), undefined);
      assertEquals(await pgMonthPriceStore.save("209911a", [{ ticker: "ZZPRI", ...prices }]), 1);
      assertEquals(await pgMonthPriceStore.get("ZZPRI"), prices);
      assertEquals((await pgMonthPriceStore.withDays("ZZPRI"))?.days, "");
      const days = "2026-10-30 1.5;3 1.6";
      await pgMonthPriceStore.save("209911a", [{ ticker: "ZZPRI", ...prices, days }]);
      assertEquals(await pgMonthPriceStore.withDays("ZZPRI"), { ...prices, days });
      await pgMonthPriceStore.save("209911b", [{
        ticker: "ZZPRI",
        points: prices.points.slice(1),
        splits: [],
      }]);
      assertEquals(await pgMonthPriceStore.get("ZZPRI"), { points: [["2026-11-27", 2]], splits: [] });
      // A company that the new file gave nothing loses its old prices.
      await pgMonthPriceStore.save("209911a", [{ ticker: "ZZOLD", ...prices }]);
      await pgMonthPriceStore.finish("209911b");
      await pgMonthPriceStore.finish("209911b");
      assertEquals(await pgMonthPriceStore.get("ZZOLD"), undefined);
      assertEquals((await pgMonthPriceStore.get("ZZPRI"))?.points.length, 1);
      assertEquals(await pgMonthPriceStore.file(), "209911b");

      await sql`
        insert into ticker_registry (symbol, company_name, exchange, listing_status, source_feed,
                                     source_updated_at, last_synced_at, raw_payload)
        values ('ZZPRI', 'Zed Inc', 'NYSE', 'active', 'test', now(), now(), '{"cik": 42}'),
               ('ZZPRN', 'No CIK Inc', 'NYSE', 'active', 'test', now(), now(), '{}')`;
      assertEquals((await pgMonthPriceStore.companies()).filter((c) => c.symbol.startsWith("ZZPR")), [
        { symbol: "ZZPRI", cik: 42 },
      ]);
    } finally {
      await sql`delete from company_insider_reports where cik = ${cik}`;
      await sql`delete from company_month_prices where ticker in ('ZZPRI', 'ZZOLD')`;
      await sql`delete from month_price_files where file = '209911b'`;
      await sql`delete from ticker_registry where symbol in ('ZZPRI', 'ZZPRN')`;
    }
  },
});
