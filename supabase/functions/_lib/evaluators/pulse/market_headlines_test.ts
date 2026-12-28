import { assertEquals } from "jsr:@std/assert@1.0.13";
import type { MarketPulseHeadlineItem } from "./contracts.ts";
import { isMarketWide, marketHeadlines, plainTitle } from "./market_headlines.ts";
import { MACRO } from "./official_testdata.ts";

// The titles are the real ones of the week before Christmas 2026.
const item = (headline: string, source_name: string, published_at: string): MarketPulseHeadlineItem => ({
  headline,
  source_name,
  published_at,
  source_url: "https://example.test/news",
  evidence: [],
});
const WEEK = [
  item("Isabel Schnabel: Interview with Frankfurter Allgemeine Zeitung", "ECB", "2026-12-24T07:00:00Z"),
  item("Personal Income and Outlays, November 2026", "BEA", "2026-12-23T13:30:00Z"),
  item(
    "GDP, (Third Estimate), Industries, Corporate Profits, State GDP, and State Personal Income, 3rd Quarter 2026",
    "BEA",
    "2026-12-23T13:30:00Z",
  ),
  item(
    "SEC Charges Broad Street Capital Markets, Its CEO, and Head Trader in Fraud Scheme",
    "SEC",
    "2026-12-21T16:52:41Z",
  ),
  item("EU natural gas storage levels are the lowest since 2012", "EIA", "2026-12-21T14:00:00Z"),
  item("Philip R. Lane: The December 2026 monetary policy decision", "ECB", "2026-12-21T00:00:00Z"),
  item("Apple Inc. published its quarterly report (10-Q)", "SEC EDGAR", "2026-12-23T00:00:00Z"),
];
const read = (cycleEnd: string, items = WEEK, observations: unknown[] = []) =>
  marketHeadlines({ items, observations: observations as never, cycleEnd });

Deno.test("market headlines: the big releases first, no court case, no speech, no single company", () => {
  assertEquals(read("2026-12-28T11:30:00Z").map((entry) => `${entry.title} | ${entry.source}`), [
    "What Americans earned and spent in November 2026 | US Bureau of Economic Analysis, 23 December",
    "How much the US economy grew from July to September 2026 | US Bureau of Economic Analysis, 23 December",
    "EU natural gas storage levels are the lowest since 2012 | US Energy Information Administration, 21 December",
  ]);
});

Deno.test("market headlines: nothing older than a week, and nothing from the future", () => {
  assertEquals(read("2026-12-30T11:30:00Z").map((entry) => entry.publishedAt.slice(0, 10)), [
    "2026-12-23",
    "2026-12-23",
  ]);
  assertEquals(read("2026-12-20T11:30:00Z"), []);
});

Deno.test("market headlines: prices and jobs with their number, and never last month's under a new date", () => {
  const december = [
    { registry_id: "BLS_CPI_U_ALL_ITEMS", value: 3.7, unit: "percent_yoy", period: "2026-12" },
    { registry_id: "BLS_UNEMPLOYMENT_RATE", value: 4, unit: "percent", period: "2026-12" },
  ];
  assertEquals(read("2027-01-14T11:30:00Z", [], december).map((entry) => entry.title), [
    "US consumer prices in December were 3.7% higher than a year earlier",
    "4.0% of US workers were without a job in December",
  ]);
  assertEquals(read("2027-01-14T11:30:00Z", [], MACRO.observations), []);
});

Deno.test("market headlines: titles", () => {
  assertEquals(
    plainTitle("Federal Reserve issues FOMC statement"),
    "The US central bank, the Fed, decided on interest rates",
  );
  assertEquals(
    plainTitle("Monetary policy decisions"),
    "The European Central Bank decided on interest rates",
  );
  const long = plainTitle(
    "Federal Reserve Board announces that its additional capital requirement for the largest and most complex banks will be maintained at 2026 levels through December 31, 2027",
  );
  assertEquals(long.length <= 140 && long.endsWith("…"), true);
  assertEquals(
    isMarketWide(item("Agencies issue exceptions to appraisal requirements", "Federal Reserve", "")),
    true,
  );
});
