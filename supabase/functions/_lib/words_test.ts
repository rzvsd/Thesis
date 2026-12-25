import { assertEquals, assertThrows } from "jsr:@std/assert@1.0.13";
import { assertNewWords } from "./testing/old_words.ts";
import { countCompanies, periodWords, pressureWord, reportWords, viewWord } from "./words.ts";

Deno.test("a report is named in words, with the SEC's form behind it", () => {
  assertEquals(reportWords("10-K"), "yearly report (10-K)");
  assertEquals(reportWords(" 10-q "), "quarterly report (10-Q)");
  assertEquals(reportWords("20-F"), "yearly report (20-F)");
  assertEquals(reportWords("10-K/A"), "corrected yearly report (10-K/A)");
  assertEquals(reportWords("6-K"), "report (6-K)");
  // What a Deep Dive without a known form says.
  assertEquals(reportWords("quarterly or annual report"), "latest report");
  assertEquals(reportWords(undefined), "latest report");
});

Deno.test("a period reads as in the app; one that cannot be read is shown as it is", () => {
  assertEquals(periodWords("2026Q3"), "Q3 FY26");
  assertEquals(periodWords("2026-Q1"), "Q1 FY26");
  assertEquals(periodWords("2025"), "FY2025");
  assertEquals(periodWords("FY2025"), "FY2025");
  assertEquals(periodWords("2025-FY"), "FY2025");
  assertEquals(periodWords("spring"), "spring");
});

Deno.test("small words: counts, the level of market pressure, the view of a Deep Dive", () => {
  assertEquals([countCompanies(1), countCompanies(3)], ["1 company", "3 companies"]);
  assertEquals(["elevated", "mixed", "stable", "partial"].map(pressureWord), [
    "high",
    "normal",
    "low",
    "not known",
  ]);
  assertEquals(["positive", "no_signal"].map(viewWord), ["positive", "unclear"]);
});

Deno.test("the old words are found", () => {
  assertThrows(() => assertNewWords(["AAPL kill switch fired"], "Alert"), Error, 'Alert says "kill switch"');
  assertThrows(() => assertNewWords(["Your Pulse is ready"], "Alert"));
  assertNewWords(["AAPL: warning line crossed", undefined], "Alert");
});
