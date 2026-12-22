import { assertEquals } from "jsr:@std/assert@1.0.13";
import { PostgresEvaluatorStore } from "../evaluators/store_pg.ts";
import { postgresLatestClose } from "../jobs/wiring.ts";
import { pricesLicensed } from "./price_licence.ts";
import { listWatchlistPrices } from "./watchlist.ts";

Deno.test("without a licence no feature reads a price, and the database is not even asked", async () => {
  Deno.env.delete("PRICE_DISPLAY_LICENSED");
  assertEquals(pricesLicensed(), false);
  // deno-lint-ignore no-explicit-any
  const sql: any = () => {
    throw new Error("a price was read");
  };
  sql.unsafe = sql;
  assertEquals(await postgresLatestClose(sql)("AAPL"), undefined);
  const closes = await new PostgresEvaluatorStore(sql)
    .latestClosePrices({ tickers: ["AAPL"], asOfDate: "2026-12-22", maxAgeDays: 7 });
  assertEquals(closes.size, 0);
  assertEquals(await listWatchlistPrices("user-1"), []);
});

Deno.test("only the word true opens prices", () => {
  try {
    for (const [value, open] of [["true", true], [" TRUE ", true], ["1", false], ["", false]] as const) {
      Deno.env.set("PRICE_DISPLAY_LICENSED", value);
      assertEquals(pricesLicensed(), open);
    }
  } finally {
    Deno.env.delete("PRICE_DISPLAY_LICENSED");
  }
});
