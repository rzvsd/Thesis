import { assertEquals } from "jsr:@std/assert@1.0.13";
import { assertNewWords } from "../testing/old_words.ts";
import { storyReason } from "../words.ts";
import { buildCoherenceFindings } from "./coherence.ts";
import type { ConvictionJournalEntryRecord } from "./types.ts";

function entry(
  id: string,
  ticker: string,
  extra: Partial<ConvictionJournalEntryRecord>,
): ConvictionJournalEntryRecord {
  return {
    id,
    userId: "u1",
    ticker,
    eventType: "kill_switch_alert_fired",
    sourceType: "alert_ledger",
    sourceId: id,
    eventAt: "2026-10-10T00:00:00Z",
    title: `${ticker}: warning line crossed`,
    summary: storyReason.weaker,
    thesisSnapshot: {},
    evidenceRefs: [],
    createdAt: "2026-10-10T00:00:00Z",
    updatedAt: "2026-10-10T00:00:00Z",
    ...extra,
  };
}

Deno.test("monthly review: two alerts with the same fixed sentence are not two companies with the same story", () => {
  assertEquals(buildCoherenceFindings([entry("a", "AAPL", {}), entry("b", "MSFT", {})]), []);
});

Deno.test("monthly review: two Deep Dives with the same story are named, in the app's words", () => {
  const story = { eventType: "deep_dive_generated", sourceType: "report" } as const;
  const findings = buildCoherenceFindings([
    entry("a", "AAPL", {
      ...story,
      summary: "Cloud demand lifts margins.",
      thesisSnapshot: { signal_value: "positive" },
    }),
    entry("b", "MSFT", {
      ...story,
      summary: "Cloud demand lifts margins too.",
      thesisSnapshot: { signal_value: "negative" },
    }),
  ]);
  assertEquals(findings.map((f) => f.summary), [
    "The stories of AAPL and MSFT share these words: cloud, demand, lifts. Check that you do not count on the same thing twice.",
    "The latest Deep Dive on AAPL is positive and the one on MSFT is negative. Check if both can be true at the same time.",
  ]);
  assertNewWords(findings.flatMap((f) => [f.title, f.summary]), "Monthly review");
});
