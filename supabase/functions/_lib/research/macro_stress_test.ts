import { assert, assertEquals } from "jsr:@std/assert@1.0.13";
import {
  buildMacroStressSnapshot,
  fillFromLast,
  legacySnapshotToMacroStress,
  macroStressToLegacySnapshot,
  pressureDaySnapshot,
  toAppMacroStress,
} from "./macro_stress.ts";
import { PRESSURE_HISTORY, pressurePoints } from "./pressure.ts";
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
    // Rates 70 (55 and 85), prices 85, jobs 55, growth 25: the parts count the same, so two yields are not twice as heavy.
    assertEquals(app.score, 58.75);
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
  assertEquals(app.score, 80);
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

Deno.test("points say in how many of 100 weeks since 2007 the number was lower", () => {
  // Prices rose 9.1% in June 2022, the most in those years, and fell over the year to July 2009.
  assert(pressurePoints("BLS_CPI_U_ALL_ITEMS", 9.1)! > 99);
  assert(pressurePoints("BLS_CPI_U_ALL_ITEMS", -2.1)! < 1);
  const two = pressurePoints("BLS_CPI_U_ALL_ITEMS", 2)!;
  assert(two > 35 && two < 60, `${two}`);
  // A small step in a number is a small step in points, not a jump from 25 to 55.
  assert(
    Math.abs(pressurePoints("TREASURY_DAILY_10Y", 3.74)! - pressurePoints("TREASURY_DAILY_10Y", 3.76)!) < 2,
  );
  // No scale for what is not one of the numbers, came in another unit or is not a number.
  assertEquals(pressurePoints("EIA_WTI_SPOT", 80), null);
  assertEquals(pressurePoints("BLS_CPI_U_ALL_ITEMS", 312, "index"), null);
  assertEquals(pressurePoints("MARKET_STRESS", NaN), null);
});

Deno.test("the score of a known crisis is high and of a calm year low", () => {
  const on = (date: string) =>
    toAppMacroStress(pressureDaySnapshot(PRESSURE_HISTORY.find((day) => day.date >= date)!)).score!;
  assert(on("2008-10-24") >= 70, `${on("2008-10-24")}`);
  assert(on("2022-10-07") >= 70, `${on("2022-10-07")}`);
  assert(on("2021-02-12") < 36, `${on("2021-02-12")}`);
  assert(PRESSURE_HISTORY.every((day) => Object.values(day.values).every(Number.isFinite)));
});

Deno.test("each of the five parts is a fifth of the score, however many numbers it has", () => {
  const day = pressureDaySnapshot(PRESSURE_HISTORY.at(-1)!);
  const weights = Object.fromEntries(day.sub_scores.map((s) => [s.input_name, s.weight]));
  assertEquals(weights.TREASURY_DAILY_2Y, 0.1);
  assertEquals(weights.MARKET_STRESS, 0.2);
  const sum = day.sub_scores.reduce((total, s) => total + s.weight * s.normalized_score!, 0);
  assert(Math.abs(sum - toAppMacroStress(day).score!) < 0.01);
});

Deno.test("a number that could not be read keeps its last value until the next one is due", () => {
  const last = legacySnapshotToMacroStress(pressureDaySnapshot({
    date: "2026-12-24",
    values: PRESSURE_HISTORY.at(-1)!.values,
  })).inputs;
  const today = [
    { registry_id: "TREASURY_DAILY_2Y", value: 4.9, unit: "percent" },
    { registry_id: "BLS_CPI_U_ALL_ITEMS", unit: "percent_yoy", missing_fields: [{}] },
  ];
  const filled = fillFromLast(today, last, "2026-12-28");
  assertEquals(filled.length, 7);
  assertEquals(filled.find((o) => o.registry_id === "TREASURY_DAILY_2Y")?.value, 4.9);
  const cpi = filled.find((o) => o.registry_id === "BLS_CPI_U_ALL_ITEMS");
  assertEquals([cpi?.value, cpi?.retrieval?.retrieved_at], [3.7, "2026-12-24T22:00:00.000Z"]);
  // Three weeks later the daily numbers are too old to stand in; the monthly ones still are the newest there are.
  const later = fillFromLast(today, last, "2027-01-15").map((o) => o.registry_id).sort();
  assertEquals(later, [
    "BLS_CPI_U_ALL_ITEMS",
    "BLS_UNEMPLOYMENT_RATE",
    "TREASURY_DAILY_2Y",
    "UNEMPLOYMENT_RISE",
  ]);
  // A day on which nothing came in stays a day without a reading.
  assertEquals(fillFromLast([today[1]], last, "2026-12-28"), [today[1]]);
});
