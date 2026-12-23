import { assert, assertEquals } from "jsr:@std/assert@1.0.13";
import { buildMacroStressSnapshot, macroStressToLegacySnapshot, toAppMacroStress } from "./macro_stress.ts";
import { mapFearGreedSnapshot } from "./rows.ts";

const observations = [
  {
    registry_id: "TREASURY_DAILY_10Y",
    value: 4.9,
    category: "rates",
    retrieval: { retrieved_at: "2026-11-20T00:00:00Z" },
  },
  { registry_id: "TREASURY_DAILY_2Y", value: 4.6, category: "rates" },
  { registry_id: "BLS_CPI_U_ALL_ITEMS", value: 3.4, category: "inflation" },
  { registry_id: "BLS_UNEMPLOYMENT_RATE", value: 4.1, category: "labor" },
  { registry_id: "EIA_WTI_SPOT", value: 80, category: "energy" },
];

Deno.test("app shape keeps the macro stress fields and adds a numeric score", () => {
  const snap = buildMacroStressSnapshot({
    asOf: "2026-11-20",
    generatedAt: "2026-11-21T11:30:00Z",
    observations,
  });
  const legacy = macroStressToLegacySnapshot(snap);
  const app = toAppMacroStress(legacy);
  // old fields unchanged
  assertEquals(app.snapshot_id, legacy.id);
  assertEquals(app.as_of, "2026-11-20");
  assert(typeof app.state === "string" && typeof app.summary === "string");
  // fields the Android parser needs
  assertEquals(app.id, legacy.id);
  assertEquals(app.market_date, "2026-11-20");
  assert(app.score === null || (Number.isFinite(app.score) && app.score >= 0 && app.score <= 100));
  assert(["elevated_pressure", "balanced", "low_pressure", "insufficient_data"].includes(app.label));
  assertEquals(app.sub_scores.length, legacy.sub_scores.length);
});

Deno.test("no inputs gives insufficient_data and no score (never a made-up 50)", () => {
  const snap = buildMacroStressSnapshot({
    asOf: "2026-11-20",
    generatedAt: "2026-11-21T11:30:00Z",
    observations: [],
  });
  const app = toAppMacroStress(macroStressToLegacySnapshot(snap));
  assertEquals(app.label, "insufficient_data");
  assertEquals(app.score, null);
});

// Phone test T-07: the stored row's sub_scores as the evaluator store writes them (a jsonb string). The score, its
// word in the app and the summary sentence (which the Pulse reads) all come from one average, so they agree.
function storedRow(subScores: unknown[], asText: boolean) {
  return {
    id: "row-1",
    market_date: "2026-11-20",
    score: "45.00",
    label: "neutral",
    sub_scores: asText ? JSON.stringify(subScores) : subScores,
    missing_inputs: asText ? JSON.stringify([]) : [],
    calculated_at: "2026-11-23T20:13:24Z",
  };
}

const sub = (input_name: string, normalized_score: number, notes: string) => ({
  input_name,
  provider: input_name,
  available: true,
  weight: 0.2,
  normalized_score,
  raw_value: 1,
  retrieved_at: "2026-11-20T00:00:00Z",
  notes,
});

const elevatedInputs = [
  sub("TREASURY_DAILY_10Y", 55, "rates|official|10Y"),
  sub("TREASURY_DAILY_2Y", 85, "rates|official|2Y"),
  sub("BLS_CPI_U_ALL_ITEMS", 85, "inflation|official|CPI"),
  sub("BLS_UNEMPLOYMENT_RATE", 55, "labor|official|Unemployment"),
  sub("BEA_REAL_GDP", 25, "growth|official|GDP"),
];

for (const asText of [true, false]) {
  Deno.test(`stored row (${asText ? "jsonb string" : "jsonb array"}): inputs are read and score and summary agree`, () => {
    const legacy = mapFearGreedSnapshot(storedRow(elevatedInputs, asText));
    assertEquals(legacy.sub_scores.length, 5);
    const app = toAppMacroStress(legacy);
    // 55, 85, 85, 55, 25: average 61, the Balanced band (36-69), even with two inputs at high pressure.
    assertEquals(app.score, 61);
    assertEquals(app.state, "mixed");
    assertEquals(app.label, "balanced");
    assert(app.summary.startsWith("Macro pressure is mixed"), app.summary);
  });
}

Deno.test("an average in the top band is elevated in both the score and the summary", () => {
  const app = toAppMacroStress(mapFearGreedSnapshot(storedRow([
    sub("TREASURY_DAILY_2Y", 85, "rates|official|2Y"),
    sub("BLS_CPI_U_ALL_ITEMS", 85, "inflation|official|CPI"),
    sub("BLS_UNEMPLOYMENT_RATE", 85, "labor|official|Unemployment"),
    sub("TREASURY_DAILY_10Y", 55, "rates|official|10Y"),
  ], true)));
  assertEquals(app.state, "elevated");
  assertEquals(app.score, 77.5);
  assert(app.summary.startsWith("Macro pressure is elevated"), app.summary);
});

Deno.test("mixed and stable states match their score bands", () => {
  const mixed = toAppMacroStress(mapFearGreedSnapshot(storedRow([
    sub("TREASURY_DAILY_10Y", 55, "rates|official|10Y"),
    sub("BLS_CPI_U_ALL_ITEMS", 55, "inflation|official|CPI"),
    sub("BEA_REAL_GDP", 25, "growth|official|GDP"),
  ], true)));
  assertEquals(mixed.state, "mixed");
  assert(mixed.score !== null && mixed.score >= 36 && mixed.score <= 69, `mixed ${mixed.score}`);

  const stable = toAppMacroStress(mapFearGreedSnapshot(storedRow([
    sub("TREASURY_DAILY_10Y", 25, "rates|official|10Y"),
    sub("BLS_CPI_U_ALL_ITEMS", 55, "inflation|official|CPI"),
    sub("BEA_REAL_GDP", 25, "growth|official|GDP"),
  ], true)));
  assertEquals(stable.state, "stable");
  assert(stable.score !== null && stable.score <= 35, `stable ${stable.score}`);
});

Deno.test("consumer prices as a change over 12 months are judged as a rate, not as an index level", () => {
  const pressure = (value: number) =>
    buildMacroStressSnapshot({
      asOf: "2026-12-22",
      generatedAt: "2026-12-22T11:30:00Z",
      observations: [{
        registry_id: "BLS_CPI_U_ALL_ITEMS",
        value,
        unit: "percent_yoy",
        category: "inflation",
      }],
    }).inputs[0]!.pressure;
  assertEquals([pressure(2.1), pressure(2.8), pressure(4.2)], ["low", "medium", "high"]);
});
