// Unit tests for the copied logic: what-if DCF, scenario stress scoring and the row mappers.
import { assertNewWords } from "../testing/old_words.ts";
import { assert, assertEquals } from "jsr:@std/assert@1.0.13";
import { mapCalendarEvent, mapFearGreedSnapshot, mapNameRelationship, mapWarRoomRecord } from "./rows.ts";
import { runScenarioStressEvaluation, scenarioStressImpactLevelFromScore } from "./scenario_stress.ts";
import { MemoryResearchStore } from "./memory_store.ts";
import { testStressReader } from "./testing.ts";
import { computeScenarioResponse } from "./what_if.ts";

const valuation = {
  fair_value_mid: 100,
  fair_value_low: 80,
  fair_value_high: 120,
  spot_price: 90,
  assumptions: {
    methodology: "deterministic_dcf" as const,
    projection_years: 5,
    terminal_growth_rate: 0.02,
    wacc: 0.09,
    beta: 1.1,
  },
};

Deno.test("what-if keeps the base, drops beta and rescales the fair value", () => {
  const res = computeScenarioResponse("r1", valuation, { wacc: 0.1 });
  assertEquals(res.deterministic_model, "phase6_deterministic_v1");
  assertEquals(res.base.fair_value_mid, 100);
  assertEquals("beta" in res.base.assumptions, false);
  assert(res.scenario.fair_value_mid! < 100);
  assertEquals(res.scenario.assumptions.wacc, 0.1);
  assertEquals(res.omissions.map((o) => o.omission_code), ["market_beta_omitted", "legacy_beta_ignored"]);
  assertNewWords(res.omissions.map((o) => o.omission_text), "what a what-if leaves out");
  // Same assumptions give the same value.
  assertEquals(computeScenarioResponse("r1", valuation, {}).scenario.fair_value_mid, 100);
});

Deno.test("what-if without a base mid is degraded", () => {
  const res = computeScenarioResponse("r1", {
    ...valuation,
    fair_value_mid: undefined,
    spot_price: undefined,
  }, {});
  assertEquals(res.scenario.fair_value_mid, undefined);
  assert(res.scenario.degraded_reason);
  assert(res.omissions.some((o) => o.omission_code === "spot_reference_unavailable"));
});

Deno.test("scenario run: scores with their figure and report, and says which names have none", async () => {
  assertEquals(scenarioStressImpactLevelFromScore(0.9), "critical");
  assertEquals(scenarioStressImpactLevelFromScore(0.1), "none");
  const store = new MemoryResearchStore();
  store.watchlists.set("u", ["NVDA", "FUND", "NEW"]);
  const run = (scenarioId: "ai_hype_burst" | "rates_higher_for_longer", asOf: string) =>
    runScenarioStressEvaluation(store, testStressReader, {
      userId: "u",
      scenarioId,
      asOf,
      nowIso: "2026-11-20T12:00:00.000Z",
    });
  const res = await run("ai_hype_burst", "2026-11-20");
  assertEquals([res.run.totalNames, res.run.impactedNames, res.run.criticalNames], [3, 1, 1]);
  assertEquals(res.impacts.map((i) => [i.ticker, i.stressScore, i.rationale, i.evidenceRefs]), [
    ["NVDA", 0.95, "Sales are 8 times what they were three years ago.", ["https://www.sec.gov/nvda.htm"]],
  ]);
  assert(res.impacts.every((i) => i.scenarioRunId === res.run.id));
  assertEquals(store.runs.length, 1);
  // A name that could not be read is said, not scored.
  assertEquals(res.run.status, "degraded");
  assert(res.run.summary.includes("lack the figures: FUND."), res.run.summary);
  assert(res.run.summary.includes("Not read yet: NEW."), res.run.summary);
  assertEquals(res.suggestions.map((s) => s.conditionText.startsWith("Watch for signs that ")), [true]);

  // The day of the run changes nothing: there is no random part.
  assertEquals((await run("ai_hype_burst", "2026-11-21")).impacts[0].stressScore, 0.95);

  // Hardly touched: shown with its figure, not counted as affected, nothing to watch.
  const rates = await run("rates_higher_for_longer", "2026-11-20");
  assertEquals([rates.impacts[0].impactLevel, rates.run.impactedNames, rates.suggestions.length], [
    "none",
    0,
    0,
  ]);
});

Deno.test("row mappers turn postgres.js Dates and numeric strings into the old values", () => {
  const fg = mapFearGreedSnapshot({
    id: "fg1",
    market_date: new Date("2026-11-20T00:00:00.000Z"),
    score: "42.50",
    label: "fear",
    sub_scores: [],
    missing_inputs: ["x"],
    calculated_at: new Date("2026-11-21T11:30:00.000Z"),
  });
  assertEquals(fg.market_date, "2026-11-20");
  assertEquals(fg.score, 42.5);
  assertEquals(fg.calculated_at, "2026-11-21T11:30:00.000Z");

  const rel = mapNameRelationship({
    relationship_id: "r",
    user_id: "u",
    source_ticker: "AAPL",
    target_ticker: "TSM",
    relationship_type: "supplier",
    confidence: "0.8",
    state: "active",
    source_report_id: "rep",
    created_at: new Date("2026-01-01T00:00:00.000Z"),
    updated_at: new Date("2026-01-02T00:00:00.000Z"),
    suppressed_at: null,
  });
  assertEquals(rel.confidence, 0.8);
  assertEquals(rel.suppressedAt, undefined);

  const ev = mapCalendarEvent({
    id: "e",
    ticker: "AAPL",
    event_type: "earnings",
    event_date: new Date("2026-08-01T00:00:00.000Z"),
    provider: "p",
    retrieved_at: new Date("2026-07-31T00:00:00.000Z"),
    timing_state: "confirmed",
    source_state: null,
    reason_text: null,
  });
  assertEquals(ev.eventDate, "2026-08-01");
  assertEquals(ev.sourceState, "derived");

  const room = mapWarRoomRecord({
    id: "w",
    user_id: "u",
    ticker: "AAPL",
    earnings_event_id: "e",
    event_date: new Date("2026-08-01T00:00:00.000Z"),
    state: "preparing",
    current_cadence_min: 30,
    cadence_state: {
      latest_cycle_status: "timeout",
      latest_runtime_min: 3,
      updated_at: "2026-08-01T10:00:00.000Z",
    },
    prepared_at: new Date("2026-07-30T00:00:00.000Z"),
    updated_at: new Date("2026-08-01T10:00:00.000Z"),
  });
  assertEquals(room.eventDate, "2026-08-01");
  assertEquals(room.state, "pre");
  assertEquals(room.currentCadenceMin, 30);
  assertEquals(room.lastCycleStatus, "timeout");
  assertEquals(room.lastRuntimeMin, 3);
  assertEquals(room.lastLagMin, undefined);
});
