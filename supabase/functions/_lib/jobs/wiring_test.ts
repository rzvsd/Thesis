// latestClose against a real Postgres with M3's market_prices_daily table, only when TEST_DB_URL is set.
import { assertEquals } from "jsr:@std/assert@1.0.13";
import postgres from "npm:postgres@3.4.5";
import type { MonthPrices } from "../sec/month_prices.ts";
import type { AnalysisReport } from "./types.ts";
import { knownPeriods, monthPricesAdder, newestNumbersMissing, postgresLatestClose } from "./wiring.ts";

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

Deno.test("an older period keeps the prices up to its own report, on the share count of that day", async () => {
  const points = Array.from({ length: 30 }, (_, i): [string, number] => {
    const month = new Date(Date.UTC(2023, i, 15));
    return [month.toISOString().slice(0, 10), 10 + i];
  });
  const prices: MonthPrices = { points, splits: [["2023-06-01", 2], ["2025-01-10", 4]] };
  const add = async (older: boolean) => {
    const fact_pack = { as_of: { period: "2024-FY", filed: "2024-11-01", older } };
    const report = { type: "deep_dive", ticker: "ZED", fact_pack } as unknown as AnalysisReport;
    const made = await monthPricesAdder(() => Promise.resolve(prices), () => true)(report);
    return (made as { month_prices?: { points: Array<[string, number]> } }).month_prices?.points;
  };
  const kept = await add(true);
  // 31 before the split of 2025, which nobody knew of yet: 4 times today's number.
  assertEquals([kept?.length, kept?.at(-1)], [22, ["2024-10-15", 124]]);
  assertEquals(kept?.[0], ["2023-01-15", 40]);
  // On the newest report the day it is made counts, and these prices are too old for that.
  assertEquals(await add(false), undefined);
});

Deno.test("a period exists when the company's lists have it, and is unknown while the SEC is out of reach", async () => {
  const entry = (period: string) => ({
    period,
    fiscal_year: 2025,
    fiscal_quarter: null,
    period_start: null,
    period_end: "2025-12-31",
    filed: "2026-02-01",
  });
  const lists = (stale: boolean) => () =>
    Promise.resolve({
      company: "X",
      stale,
      newest: "2025-FY",
      years: [entry("2025-FY")],
      quarters: [entry("2025-Q4")],
    });
  const ask = async (periods: Parameters<typeof knownPeriods>[0], period: string) => {
    const known = await knownPeriods(periods, "X");
    return [known.newest, known.has(period), known.stale];
  };
  assertEquals(await ask(lists(false), "2025-Q4"), ["2025-FY", true, false]);
  assertEquals(await ask(lists(true), "2031-FY"), ["2025-FY", false, true]);
  assertEquals(await ask(() => Promise.resolve(undefined), "2025-FY"), [undefined, false, false]);
  assertEquals(await ask(() => Promise.reject(new Error("db")), "2025-FY"), [undefined, false, true]);
});

Deno.test("the newest report is out before its numbers", async () => {
  const filing = (form: string, day: string, period_end: string) => ({
    accession: day,
    form,
    title: form,
    accepted_at: `${day}T12:00:00.000Z`,
    period_end,
    url: "",
  });
  const [q3, q2] = [filing("10-Q", "2026-10-30", "2026-09-30"), filing("10-Q", "2026-07-30", "2026-06-30")];
  const known = { newest: "2026-Q2", newestEnd: "2026-06-30", has: () => true, stale: false };
  const ask = (filings: Array<typeof q3>, numbersTo: string | null, filedAt: string, k = known) =>
    newestNumbersMissing(
      // deno-lint-ignore no-explicit-any
      () => Promise.resolve({ filings, checks: numbersTo ? { period_end: numbersTo } as any : null }),
      "X",
      k,
      filedAt,
    );
  assertEquals(await ask([q3, q2], "2026-06-30", q3.accepted_at), true);
  assertEquals(await ask([q2], "2026-06-30", q2.accepted_at), false);
  // An 8-K brings no numbers.
  const news = filing("8-K", "2026-11-20", "2026-11-19");
  assertEquals(await ask([news, q2], "2026-06-30", q2.accepted_at), false);
  // Published after our copy of the list was read.
  assertEquals(await ask([q2], "2026-06-30", q3.accepted_at), true);
  // The numbers are there but make no period of their own (FedEx).
  assertEquals(await ask([q3, q2], "2026-09-30", q3.accepted_at), false);
  assertEquals(await ask([q3, q2], null, q3.accepted_at, { ...known, newestEnd: "2026-09-30" }), false);
  assertEquals(
    await newestNumbersMissing(() => Promise.reject(new Error("db")), "X", known, undefined),
    false,
  );
});
