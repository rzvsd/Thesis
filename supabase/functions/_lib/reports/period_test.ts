import { assertEquals } from "jsr:@std/assert@1.0.13";
import { comparePeriods, parsePeriod, periodName, periodOfFingerprint } from "./period.ts";

Deno.test("period: a year or a quarter, and nothing else", () => {
  assertEquals(["2025-FY", " 2026-q4 "].map(parsePeriod), ["2025-FY", "2026-Q4"]);
  assertEquals(["2025", "2025-Q5", "FY2025", "", null, 2025].map(parsePeriod), Array(6).fill(undefined));
});

Deno.test("period: read from a report's fingerprint", () => {
  assertEquals(periodOfFingerprint("AAPL|2.1|2025-FY"), "2025-FY");
  assertEquals(periodOfFingerprint("AAPL|2.1|LATEST_UNKNOWN"), undefined);
  assertEquals(periodOfFingerprint(undefined), undefined);
});

Deno.test("period: in order, a year at the end of its fourth quarter", () => {
  const sorted = ["2026-Q1", "2025-FY", "2025-Q3", "2024-FY"].sort((a, b) => comparePeriods(a, b)!);
  assertEquals(sorted, ["2024-FY", "2025-Q3", "2025-FY", "2026-Q1"]);
  assertEquals(comparePeriods("2025-Q4", "2025-FY"), 0);
  assertEquals([comparePeriods("2025-Q4", undefined), comparePeriods("LATEST_UNKNOWN", "2025-FY")], [
    undefined,
    undefined,
  ]);
  assertEquals(["2025-FY", "2026-Q2"].map(periodName), ["2025", "Q2 2026"]);
});
