import { assertEquals } from "jsr:@std/assert@1.0.13";
import type { DayPrices } from "../sec/month_prices.ts";
import { sharePricesAdder } from "./share_prices.ts";
import type { AnalysisReport } from "./types.ts";

Deno.test("a new Deep Dive keeps the share prices of its day; without them it stays as it was", async () => {
  const day = (monthsAgo: number) => {
    const d = new Date();
    d.setUTCDate(15);
    d.setUTCMonth(d.getUTCMonth() - monthsAgo);
    return d.toISOString().slice(0, 10);
  };
  const prices: DayPrices = {
    points: Array.from({ length: 12 }, (_, i): [string, number] => [day(12 - i), 10 + i]),
    splits: [],
    days: "",
  };
  const report = { type: "deep_dive", ticker: "ZED" } as AnalysisReport;
  const add = (answer: () => Promise<DayPrices | undefined>, on = true) =>
    sharePricesAdder(answer, () => on)(report);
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
  const prices: DayPrices = { points, splits: [["2023-06-01", 2], ["2025-01-10", 4]], days: "" };
  const add = async (older: boolean) => {
    const fact_pack = { as_of: { period: "2024-FY", filed: "2024-11-01", older } };
    const report = { type: "deep_dive", ticker: "ZED", fact_pack } as unknown as AnalysisReport;
    const made = await sharePricesAdder(() => Promise.resolve(prices), () => true)(report);
    return (made as { month_prices?: { points: Array<[string, number]> } }).month_prices?.points;
  };
  const kept = await add(true);
  // 31 before the split of 2025, which nobody knew of yet: 4 times today's number.
  assertEquals([kept?.length, kept?.at(-1)], [22, ["2024-10-15", 124]]);
  assertEquals(kept?.[0], ["2023-01-15", 40]);
  // On the newest report the day it is made counts, and these prices are too old for that.
  assertEquals(await add(false), undefined);
});

const STORED: DayPrices = {
  points: [],
  splits: [["2026-06-01", 2]],
  // Fri 30 Jan, Mon 2 Feb, Fri 1 May 2026.
  days: "2026-01-30 10;3 11;88 13",
};
const filings = [
  { form: "10-Q", filing_date: "2026-05-01" },
  { form: "8-K", filing_date: "2026-04-30" },
  { form: "10-K", filing_date: "2026-02-03" },
  { form: "10-Q", filing_date: "2025-11-01" },
];
const dive = (filed: string, more: object = {}) =>
  ({
    type: "deep_dive",
    ticker: "ZED",
    fact_pack: { as_of: { filed }, filings, retrieved_at: "2026-05-02T00:00:00Z" },
    ...more,
  }) as unknown as AnalysisReport;
const added = async (report: AnalysisReport, answer = () => Promise.resolve<DayPrices | undefined>(STORED)) =>
  (await sharePricesAdder(answer, () => true)(report) as { report_prices?: { days: unknown } }).report_prices
    ?.days;

Deno.test("the price at the report and at those before it, on the share count of the report's day", async () => {
  assertEquals(await added(dive("2026-05-01")), [
    { filed: "2026-05-01", on: "2026-05-01", price: 26 },
    { filed: "2026-02-03", on: "2026-02-02", price: 22 },
  ]);
  // Nothing that came after an older report.
  assertEquals(await added(dive("2026-02-03")), [{ filed: "2026-02-03", on: "2026-02-02", price: 22 }]);
});

Deno.test("the report on the page has no price when the nearest is more than one trading day away", async () => {
  assertEquals(await added(dive("2026-05-05")), [
    { filed: "2026-05-01", on: "2026-05-01", price: 26 },
    { filed: "2026-02-03", on: "2026-02-02", price: 22 },
  ]);
});

Deno.test("a stored price of the very day is final, one of the day before is looked up again", async () => {
  let asked = 0;
  const answer = () => (asked++, Promise.resolve(STORED));
  const kept = (on: string, waiting?: true) =>
    dive("2026-05-01", {
      action_prices: { source: "SEC", end: "2026-04-30", days: [], waiting },
      month_prices: { points: [] },
      report_prices: { source: "SEC", days: [{ filed: "2026-05-01", on, price: 1 }] },
    });
  assertEquals(await added(kept("2026-05-01"), answer), [{
    filed: "2026-05-01",
    on: "2026-05-01",
    price: 1,
  }]);
  assertEquals(asked, 0);
  assertEquals((await added(kept("2026-04-30"), answer) as unknown[]).length, 2);
  assertEquals(asked, 1);
  // The same while prices of the month before the report can still come.
  await added(kept("2026-05-01", true), answer);
  assertEquals(asked, 2);
});

Deno.test("a share split since the last yearly report is marked", async () => {
  const split = { ...STORED, splits: [["2026-04-10", 2]] } as DayPrices;
  const marked = async (filed: string) => {
    const report = dive("2026-05-01");
    (report as unknown as { fact_pack: { annual?: unknown } }).fact_pack.annual = [{ filing_date: filed }];
    const out = await sharePricesAdder(() => Promise.resolve(split), () => true)(report);
    return (out as { report_prices?: { split_since_year?: true } }).report_prices?.split_since_year;
  };
  assertEquals(await marked("2026-02-03"), true);
  assertEquals(await marked("2026-04-20"), undefined);
});

Deno.test("the prices of the time before the report are added, also to a Deep Dive made before", async () => {
  const add = async (report: AnalysisReport, now: string) =>
    (await sharePricesAdder(() => Promise.resolve(STORED), () => true, () => new Date(now))(report) as {
      action_prices?: unknown;
    }).action_prices;
  const days = [["2026-01-30", 20], ["2026-02-02", 22]];
  assertEquals(await add(dive("2026-05-01"), "2026-05-10"), {
    source: "SEC",
    end: "2026-04-30",
    days,
    waiting: true,
  });
  assertEquals(await add(dive("2026-05-01"), "2026-08-01"), { source: "SEC", end: "2026-04-30", days });
  assertEquals(await add({ type: "deep_dive", ticker: "ZED" } as AnalysisReport, "2026-08-01"), undefined);
});
