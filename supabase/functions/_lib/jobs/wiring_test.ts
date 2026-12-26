// latestClose against a real Postgres with M3's market_prices_daily table, only when TEST_DB_URL is set.
import { assertEquals } from "jsr:@std/assert@1.0.13";
import postgres from "npm:postgres@3.4.5";
import type { MonthPrices } from "../sec/month_prices.ts";
import type { AnalysisReport } from "./types.ts";
import { monthPricesAdder, postgresLatestClose } from "./wiring.ts";

const url = Deno.env.get("TEST_DB_URL");

Deno.test({
  name: "latestClose reads the newest close no older than 5 days, else undefined",
  ignore: !url,
  sanitizeResources: false,
  sanitizeOps: false,
  fn: async () => {
    const sql = postgres(url!, {
      prepare: false,
      max: 2,
      connection: { search_path: "app, extensions, public" },
    });
    const ticker = `T${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    Deno.env.set("PRICE_DISPLAY_LICENSED", "true");
    try {
      await sql`insert into market_prices_daily (ticker, market_date, close, provider) values
        (${ticker}, '2026-11-20', 101.5, 'test'), (${ticker}, '2026-11-23', 103.25, 'test'),
        (${ticker}, '2026-11-26', 999, 'test')`;
      const at = (iso: string) => postgresLatestClose(sql, () => new Date(iso));
      assertEquals(await at("2026-11-24T12:00:00Z")(ticker.toLowerCase()), 103.25);
      assertEquals(await at("2026-11-21T12:00:00Z")(ticker), 101.5);
      assertEquals(await at("2026-12-10T12:00:00Z")(ticker), undefined);
      assertEquals(await at("2026-11-24T12:00:00Z")("NOPE"), undefined);
    } finally {
      Deno.env.delete("PRICE_DISPLAY_LICENSED");
      await sql`delete from market_prices_daily where ticker = ${ticker}`;
      await sql.end();
    }
  },
});

Deno.test("latestClose returns undefined when the query fails", async () => {
  const failing = (() => Promise.reject(new Error("relation does not exist"))) as unknown as Parameters<
    typeof postgresLatestClose
  >[0];
  Deno.env.set("PRICE_DISPLAY_LICENSED", "true");
  try {
    assertEquals(await postgresLatestClose(failing)("AAPL"), undefined);
  } finally {
    Deno.env.delete("PRICE_DISPLAY_LICENSED");
  }
});

Deno.test("a new Deep Dive keeps the share prices of its day; without them it stays as it was", async () => {
  const day = (monthsAgo: number) => {
    const d = new Date();
    d.setUTCDate(15);
    d.setUTCMonth(d.getUTCMonth() - monthsAgo);
    return d.toISOString().slice(0, 10);
  };
  const prices: MonthPrices = {
    points: Array.from({ length: 12 }, (_, i): [string, number] => [day(12 - i), 10 + i]),
    splits: [],
  };
  const report = { type: "deep_dive", ticker: "ZED" } as AnalysisReport;
  const add = (answer: () => Promise<MonthPrices | undefined>, on = true) =>
    monthPricesAdder(answer, () => on)(report);
  assertEquals(
    await add(() => Promise.resolve(prices)),
    { ...report, month_prices: { source: "SEC", points: prices.points } } as unknown as AnalysisReport,
  );
  assertEquals(await add(() => Promise.resolve(prices), false), report);
  assertEquals(await add(() => Promise.resolve(undefined)), report);
  assertEquals(await add(() => Promise.reject(new Error("no table"))), report);
});
