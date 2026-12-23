import { assertEquals } from "jsr:@std/assert@1.0.13";
import { keyNumbersFrom } from "../sec/key_numbers.ts";
import { nextResults } from "../sec/results_dates.ts";
import { salesQuartersFrom } from "../sec/sales_quarters.ts";
import {
  calendarQuarters,
  CONTRACTS,
  factsFile,
  type Period,
  reportsOf,
  type TestFact,
  weekQuarters,
} from "../sec/sales_testdata.ts";
import type { CompanySecRow } from "../sec/store.ts";
import { salesOf } from "./sales.ts";

function rowOf(facts: TestFact[], resultsDates: string[] = [], tag = CONTRACTS): CompanySecRow {
  const file = factsFile({ [tag]: facts });
  return {
    ticker: "T",
    cik: "1",
    companyName: "T",
    filings: [],
    filingsFetchedAt: "2026-12-22T00:00:00.000Z",
    keyNumbers: keyNumbersFrom(file),
    numbersAccession: null,
    numbersFetchedAt: null,
    resultsDates,
    quarters: salesQuartersFrom(file),
  };
}
const nextOf = (quarters: Period[]) => {
  const next = salesOf(rowOf(reportsOf(quarters)))?.next;
  return next && [next.start, next.end, next.year_ago_end];
};

// 2023 to the third quarter of 2026.
const SALES = [38, 39, 40, 41, 40, 42, 41, 44, 43, 46, 46.4, 45.8, 46, 49, 50.2];

Deno.test("sales: the newest quarter, the next one, and eight quarters of growth", () => {
  const sales = salesOf(rowOf(reportsOf(calendarQuarters(2023, SALES)), ["2026-10-28T20:05:00.000Z"]))!;
  assertEquals(sales.currency, "USD");
  assertEquals(sales.last, {
    start: "2026-07-01",
    end: "2026-09-30",
    sales: 50.2,
    year_ago: 46.4,
    year_ago_start: "2025-07-01",
    year_ago_end: "2025-09-30",
    growth: 8.2,
    filed: "2026-10-30",
  });
  assertEquals([sales.next?.start, sales.next?.end, sales.next?.year_ago_start, sales.next?.year_ago_end], [
    "2026-10-01",
    "2026-12-31",
    "2025-10-01",
    "2025-12-31",
  ]);
  assertEquals(Math.round(sales.next!.year_ago! * 10) / 10, 45.8);
  assertEquals(sales.awaiting, false);
  assertEquals(sales.growth, [7.3, 7.5, 9.5, 13.2, 4.1, 7, 6.5, 8.2]);
});

Deno.test("sales: the next quarter ends on a month's end or on the company's weekday", () => {
  const flat = (n: number) => Array.from({ length: n }, () => 1);
  assertEquals(nextOf(calendarQuarters(2024, flat(11))), ["2026-10-01", "2026-12-31", "2025-12-31"]);
  // Quarters to the end of February, over a leap day.
  const months: Period[] = [];
  for (let i = 0; i < 11; i++) {
    const day = (shift: number) => new Date(Date.UTC(2021, 5 + i * 3 + shift, shift ? 0 : 1)).toISOString();
    months.push([day(0).slice(0, 10), day(3).slice(0, 10), 1]);
  }
  assertEquals(nextOf(months.slice(0, 7)), ["2023-03-01", "2023-05-31", "2022-05-31"]);
  assertEquals(nextOf(months.slice(0, 10)), ["2023-12-01", "2024-02-29", "2023-02-28"]);
  // Apple: Saturdays.
  const weeks = (start: string, rows: number[]) =>
    nextOf(weekQuarters(start, rows.map((w) => [w, 1] as [number, number])));
  assertEquals(weeks("2024-09-29", [13, 13, 13, 13, 13, 13, 13, 13]), [
    "2026-09-27",
    "2026-12-26",
    "2025-12-27",
  ]);
  // After a quarter of 14 weeks the year before is 53 weeks away; a year later the long quarter is not repeated.
  assertEquals(weeks("2021-09-26", [13, 13, 13, 13, 14]), ["2023-01-01", "2023-04-01", "2022-03-26"]);
  assertEquals(weeks("2021-09-26", [13, 13, 13, 13, 14, 13, 13, 13]), [
    "2023-10-01",
    "2023-12-30",
    "2022-12-31",
  ]);
  // A fourth quarter of 16 weeks comes next.
  assertEquals(weeks("2023-12-31", [12, 12, 12, 16, 12, 12, 12])?.slice(0, 2), ["2025-09-07", "2025-12-27"]);
  // No year before to go by: three months more.
  const young = reportsOf(calendarQuarters(2025, flat(5))).filter((f) => f.accn !== "r-2025-06-30");
  assertEquals(salesOf(rowOf(young))?.next, {
    start: "2026-04-01",
    end: "2026-06-30",
    year_ago: null,
    year_ago_start: null,
    year_ago_end: null,
  });
});

Deno.test("sales: no growth between 13 and 14 weeks, from nothing, or over a missing quarter", () => {
  const apple = weekQuarters("2021-09-26", [
    [13, 100],
    [13, 100],
    [13, 0],
    [13, 100],
    [14, 110],
    [13, 96],
    [13, 90],
    [13, 105],
  ]);
  assertEquals(salesOf(rowOf(reportsOf(apple)))?.growth, [null, null, null, null, null, -4, null, 5]);
  const long = salesOf(rowOf(reportsOf(apple.slice(0, 5))))!;
  assertEquals([long.last.sales, long.last.year_ago, long.last.growth], [110, 100, null]);

  const missing = reportsOf(calendarQuarters(2023, SALES)).filter((f) => f.accn !== "r-2026-03-31");
  assertEquals(salesOf(rowOf(missing))?.growth, [7.3, 7.5, 9.5, 13.2, 4.1, null, 6.5, 8.2]);
});

Deno.test("sales: a bank between its results in January and its yearly report in February", () => {
  const all = reportsOf(calendarQuarters(2024, [38, 39, 40, 41, 40, 42, 41, 44, 43, 46, 47, 48]));
  const results = [
    "2027-01-14T12:00:00.000Z",
    "2026-10-13T11:00:00.000Z",
    "2026-07-14T11:00:00.000Z",
    "2026-04-14T11:00:00.000Z",
    "2026-01-13T12:00:00.000Z",
  ];
  const seen = (known: string, dates: string[]) => {
    const sales = salesOf(rowOf(all.filter((f) => f.filed <= known), dates, "Revenues"))!;
    return [sales.last.end, sales.next?.end, sales.awaiting];
  };
  assertEquals(seen("2027-01-10", results.slice(1)), ["2026-09-30", "2026-12-31", false]);
  assertEquals(seen("2027-01-20", results), ["2026-09-30", "2026-12-31", true]);
  assertEquals(seen("2027-02-28", results), ["2026-12-31", "2027-03-31", false]);
  // From the day of the results on, the next ones are those of April.
  for (const now of ["2027-01-14T15:00:00Z", "2027-03-01T15:00:00Z"]) {
    assertEquals(nextResults("BANK", results, new Date(now)), { date: "2027-04-13", confirmed: false });
  }
});

Deno.test("sales: the year before the next quarter only under the same tag", () => {
  const facts = reportsOf(calendarQuarters(2024, [1, 1, 1, 1, 2, 2, 2, 2, 3, 3]));
  const changed = "2026-01-01";
  const file = factsFile({
    SalesRevenueNet: facts.filter((f) => f.filed < changed),
    [CONTRACTS]: facts.filter((f) => f.filed > changed),
  });
  const row = { ...rowOf(facts), keyNumbers: keyNumbersFrom(file), quarters: salesQuartersFrom(file) };
  const sales = salesOf(row)!;
  // The report under the new tag gives its own year before; the next quarter's is still under the old one.
  assertEquals([sales.last.end, sales.last.year_ago], ["2026-06-30", 2]);
  assertEquals([sales.next?.end, sales.next?.year_ago, sales.next?.year_ago_end], ["2026-09-30", null, null]);
});

Deno.test("sales: a very late report is not the results of the next quarter", () => {
  const late = reportsOf(calendarQuarters(2025, [1, 1, 1, 1, 1, 1]))
    .map((f) => (f.accn === "r-2026-06-30" ? { ...f, filed: "2026-10-05" } : f));
  const at = (results: string) => salesOf(rowOf(late, [results]))!;
  assertEquals(at("2026-10-05T20:00:00.000Z").next?.end, "2026-09-30");
  assertEquals(at("2026-10-05T20:00:00.000Z").awaiting, false);
  assertEquals(at("2026-11-05T21:00:00.000Z").awaiting, true);
});

Deno.test("sales: no line for a quarter that was reported without sales we can work out", () => {
  const facts = reportsOf(calendarQuarters(2024, [1, 1, 1, 1, 2, 2, 2, 2]));
  // The yearly report is in, the nine months it needs are not.
  const sales = salesOf(rowOf(
    facts.filter((f) => !(f.val === 6 && f.start === "2025-01-01")),
    ["2026-01-28T21:00:00.000Z"],
  ))!;
  assertEquals([sales.last.end, sales.next, sales.awaiting], ["2025-09-30", null, false]);
  // It gave quarters once and gives only years now.
  const once = facts.filter((f) => f.form === "10-K" || f.filed < "2024-12-01");
  assertEquals(salesOf(rowOf(once)), null);
  assertEquals(salesOf(undefined), null);
  assertEquals(salesOf({ ...rowOf(facts), quarters: undefined }), null);
});
