import { assertEquals } from "jsr:@std/assert@1.0.13";
import { assertNewWords } from "../testing/old_words.ts";
import { buildOppositeCaseReportRecord } from "./conviction.ts";
import type { AnalysisReport } from "./types.ts";

const build = (extra: Record<string, unknown>) =>
  buildOppositeCaseReportRecord({
    report: {
      report_id: "r1",
      type: "deep_dive",
      ticker: "AAPL",
      generated_at: "2026-12-01T00:00:00Z",
      sections: [],
      ...extra,
    } as unknown as AnalysisReport,
    userId: "u1",
    sourceReportId: "r1",
    nowIso: "2026-12-25T00:00:00Z",
  });

Deno.test("the other side: plain sentences from what the Deep Dive says", () => {
  const record = build({
    signal: { value: "positive", reasons: ["Sales from services grow every year."] },
    valuation: { fair_value_mid: 210 },
  });
  assertEquals(
    record.oppositeCaseSummary,
    "The strongest case against the AAPL story: the facts behind it may not last. The Deep Dive is positive about the company.",
  );
  assertEquals(record.keyPoints.map((p) => p.summary), [
    "Ask if this stays true: Sales from services grow every year.",
    "The Deep Dive puts the value of a share near 210. It is lower if the guesses behind it are too hopeful.",
    "Even if the story is right, the share price may wait for newer proof.",
  ]);
});

Deno.test("the other side: says so when the Deep Dive has no reason, view or value, in the app's words", () => {
  const record = build({});
  assertEquals(record.keyPoints[0].summary, "The Deep Dive has few facts, so be careful with both sides.");
  assertNewWords([
    record.thesisSummary,
    record.oppositeCaseSummary,
    ...record.keyPoints.flatMap((p) => [p.title, p.summary]),
    ...record.decisiveFactors,
  ], "The other side");
});
