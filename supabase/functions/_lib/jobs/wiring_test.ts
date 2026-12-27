// latestClose against a real Postgres with M3's market_prices_daily table, only when TEST_DB_URL is set.
import { assertEquals } from "jsr:@std/assert@1.0.13";
import postgres from "npm:postgres@3.4.5";
import { knownPeriods, newestNumbersMissing, postgresLatestClose } from "./wiring.ts";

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
