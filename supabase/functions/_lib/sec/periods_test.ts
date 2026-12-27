import { assertEquals } from "jsr:@std/assert@1.0.13";
import { historyFrom, quarterHistoryFrom } from "./history.ts";
import { isBehind, periodsFrom } from "./periods.ts";
import { calendarQuarters, CONTRACTS, factsFile, reportsOf, weekQuarters } from "./sales_testdata.ts";

const sales = (n: number) => Array.from({ length: n }, (_, i) => 100 + i);
const listOf = (file: unknown) => periodsFrom(historyFrom(file), quarterHistoryFrom(file));

Deno.test("periods: newest first, six years and eight quarters at most, each with its own report's day", () => {
  const file = factsFile({ [CONTRACTS]: reportsOf(calendarQuarters(2016, sales(38))) });
  const list = listOf(file);
  assertEquals(list.newest, "2025-Q2");
  assertEquals(list.years.map((p) => p.period), [
    "2024-FY",
    "2023-FY",
    "2022-FY",
    "2021-FY",
    "2020-FY",
    "2019-FY",
  ]);
  assertEquals(list.years[0], {
    period: "2024-FY",
    fiscal_year: 2024,
    fiscal_quarter: null,
    period_start: "2024-01-01",
    period_end: "2024-12-31",
    filed: "2025-02-19",
  });
  assertEquals(list.quarters.length, 8);
  assertEquals(list.quarters[2], {
    period: "2024-Q4",
    fiscal_year: 2024,
    fiscal_quarter: 4,
    period_start: "2024-10-01",
    period_end: "2024-12-31",
    filed: "2025-02-19",
  });
  const kept = quarterHistoryFrom(file)!.quarters;
  assertEquals([kept.length, kept[11].revenue, kept[9].revenue], [12, 137, 135]);
});

Deno.test("periods: after a yearly report the newest one is the year; no quarter before the first yearly report", () => {
  const list = listOf(factsFile({ [CONTRACTS]: reportsOf(calendarQuarters(2024, sales(8))) }));
  assertEquals(list.newest, "2025-FY");
  assertEquals(list.quarters.map((p) => p.period), ["2025-Q4", "2025-Q3", "2025-Q2", "2025-Q1", "2024-Q4"]);
  assertEquals(periodsFrom(null, undefined), { newest: null, years: [], quarters: [] });
});

Deno.test("periods: a newer report whose numbers are not at the SEC yet is not listed, and that is said (TSMC, Duke)", () => {
  const list = listOf(factsFile({ [CONTRACTS]: reportsOf(calendarQuarters(2024, sales(8))) }));
  const filing = (form: string, period_end: string, accepted: string) => ({
    accession: "a",
    form,
    title: "",
    accepted_at: `${accepted}T20:05:00Z`,
    period_end,
    url: "",
  });
  const known = filing("10-K", "2025-12-31", "2026-02-19");
  assertEquals(isBehind(list, [known]), false);
  assertEquals(isBehind(list, [filing("20-F", "2026-12-31", "2027-04-16"), known]), true);
  // News is no report, and a period cannot end after its report came out.
  assertEquals(isBehind(list, [filing("8-K", "2026-05-01", "2026-05-01"), known]), false);
  assertEquals(isBehind(list, [filing("10-Q", "2062-03-31", "2026-05-01"), known]), false);
  // A foreign company whose kept list has only news: its next yearly report has to be out.
  assertEquals(isBehind(list, [filing("6-K", "2027-04-10", "2027-04-10")]), false);
  assertEquals(isBehind(list, [filing("6-K", "2027-12-10", "2027-12-10")]), true);
  // Nothing listed at all: there is nothing to be behind of.
  assertEquals(isBehind(periodsFrom(null, null), [known]), false);
});

Deno.test("periods: none whose report is from before the SEC showed the pages of a report", () => {
  const list = listOf(factsFile({ [CONTRACTS]: reportsOf(calendarQuarters(2008, sales(14))) }));
  assertEquals(list.years.map((p) => [p.period, p.filed]), [["2010-FY", "2011-02-19"]]);
  assertEquals(list.quarters.map((p) => p.period), ["2011-Q2", "2011-Q1", "2010-Q4"]);
  const old = listOf(factsFile({ [CONTRACTS]: reportsOf(calendarQuarters(2007, sales(8))) }));
  assertEquals(old, { newest: null, years: [], quarters: [] });
});

Deno.test("periods: a fourth quarter of 16 and 17 weeks keeps its place in the year", () => {
  const year: Array<[number, number]> = [[12, 100], [12, 110], [12, 120], [16, 200]];
  const long: Array<[number, number]> = [[12, 105], [12, 115], [12, 125], [17, 230]];
  const quarters = quarterHistoryFrom(
    factsFile({ [CONTRACTS]: reportsOf(weekQuarters("2023-01-01", [...year, ...long, [12, 108]])) }),
  )!.quarters;
  assertEquals(quarters.map((q) => [q.period, q.revenue]).slice(3), [
    ["2023-Q4", 200],
    ["2024-Q1", 105],
    ["2024-Q2", 115],
    ["2024-Q3", 125],
    ["2024-Q4", 230],
    ["2025-Q1", 108],
  ]);
});
