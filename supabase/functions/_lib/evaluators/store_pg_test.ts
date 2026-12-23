import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.13";
import type { Sql } from "../../_shared/db.ts";
import { PostgresEvaluatorStore } from "./store_pg.ts";
import { inList } from "./store_pg_base.ts";

// postgres.js reads a `$1::jsonb` parameter's type from the server and JSON-encodes the JS value again, so a
// JSON.stringify string arrives as a jsonb string scalar ("cannot call jsonb_to_recordset on a non-array").
// Casting through text keeps the string as the JSON text it already is.

function fakeSql(answers: unknown[][] = []) {
  const queries: Array<{ text: string; params: unknown[] }> = [];
  const client = {
    unsafe(text: string, params: unknown[] = []) {
      queries.push({ text, params });
      const rows = answers.shift() ?? [];
      return Promise.resolve(Object.assign(rows, { count: rows.length }));
    },
  };
  return { sql: () => client as unknown as Sql, queries };
}

Deno.test("price upsert passes its rows as text cast to jsonb", async () => {
  const { sql, queries } = fakeSql();
  const store = new PostgresEvaluatorStore(sql);
  await store.upsertMarketPrices([
    {
      ticker: "AAPL",
      marketDate: "2026-12-01",
      close: 283.1,
      provider: "massive",
      retrievedAt: "2026-12-02T21:45:00Z",
    },
  ]);
  assertEquals(queries.length, 1);
  assertStringIncludes(queries[0]!.text, "jsonb_to_recordset($1::text::jsonb)");
  assertEquals(typeof queries[0]!.params[0], "string");
});

Deno.test("ticker lists are cast through text", async () => {
  assertEquals(
    inList("ticker", "$1"),
    "($1::text::jsonb is null or ticker in (select jsonb_array_elements_text($1::text::jsonb)))",
  );
  const { sql, queries } = fakeSql([[{ ticker: "AAPL", close: "283.10", market_date: "2026-12-01" }]]);
  const store = new PostgresEvaluatorStore(sql);
  Deno.env.set("PRICE_DISPLAY_LICENSED", "true");
  const out = await store.latestClosePrices({ tickers: ["aapl"], asOfDate: "2026-12-02", maxAgeDays: 7 })
    .finally(() => Deno.env.delete("PRICE_DISPLAY_LICENSED"));
  assertEquals(out.get("AAPL"), 283.1);
  assertStringIncludes(queries[0]!.text, "jsonb_array_elements_text($1::text::jsonb)");
});
