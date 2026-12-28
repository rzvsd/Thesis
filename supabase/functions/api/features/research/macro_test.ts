// Macro stress and sentiment. Behaviour from apps/product-api/tests/sentiment.test.ts.
import { assert, assertEquals } from "jsr:@std/assert@1.0.13";
import type { FearGreedSnapshot } from "../../../_lib/research/macro_stress.ts";
import { PRESSURE_HISTORY } from "../../../_lib/research/pressure.ts";
import { call, memoryDeps } from "../../../_lib/research/testing.ts";
import {
  macroStressCurrentHandler,
  macroStressHistoryHandler,
  sentimentCurrentHandler,
  sentimentHistoryHandler,
} from "./macro.ts";

function snapshot(date: string, score: number): FearGreedSnapshot {
  return {
    id: `fg-${date}`,
    market_date: date,
    score,
    label: "neutral",
    // Three scored inputs: the fewest that make an honest reading (fewer is insufficient_data, with no score).
    sub_scores: [
      {
        input_name: "BLS_CPI_U_ALL_ITEMS",
        provider: "bls",
        available: true,
        weight: 0.2,
        raw_value: 3.4,
        normalized_score: 55,
      },
      {
        input_name: "TREASURY_DAILY_10Y",
        provider: "treasury",
        available: true,
        weight: 0.2,
        raw_value: 4.2,
        normalized_score: 55,
      },
      {
        input_name: "BEA_REAL_GDP",
        provider: "bea",
        available: true,
        weight: 0.2,
        raw_value: 2.1,
        normalized_score: 25,
      },
    ],
    missing_inputs: [],
    calculated_at: `${date}T22:00:00.000Z`,
  };
}

Deno.test("macro stress and sentiment are 404 with their own codes when empty", async () => {
  const deps = memoryDeps();
  const macro = await call(macroStressCurrentHandler(deps), { path: "/v1/macro-stress/current" });
  assertEquals(macro.status, 404);
  assertEquals(macro.body.error, "macro_stress_not_found");
  const senti = await call(sentimentCurrentHandler(deps), { path: "/v1/sentiment/current" });
  assertEquals(senti.status, 404);
  assertEquals(senti.body.error, "sentiment_not_found");
});

Deno.test("macro stress current has the old fields plus a numeric score", async () => {
  const deps = memoryDeps();
  deps.store.fearGreed.push(snapshot("2026-11-19", 40), snapshot("2026-11-20", 55));
  const res = await call(macroStressCurrentHandler(deps), { path: "/v1/macro-stress/current" });
  assertEquals(res.status, 200);
  const d = res.body.data;
  assertEquals(d.as_of, "2026-11-20");
  for (
    const key of [
      "snapshot_id",
      "generated_at",
      "state",
      "summary",
      "no_material_change",
      "inputs",
      "omissions",
    ]
  ) {
    assert(key in d, key);
  }
  assertEquals(typeof d.score, "number");
  assert(typeof d.label === "string");
  assertEquals(d.market_date, "2026-11-20");
});

Deno.test("macro stress current with too few scored inputs sends no score, never a made-up 50", async () => {
  const deps = memoryDeps();
  const thin = snapshot("2026-11-20", 55);
  thin.sub_scores = thin.sub_scores.slice(0, 1);
  deps.store.fearGreed.push(thin);
  const res = await call(macroStressCurrentHandler(deps), { path: "/v1/macro-stress/current" });
  assertEquals(res.status, 200);
  assertEquals(res.body.data.state, "insufficient_data");
  assertEquals(res.body.data.score, null);
});

Deno.test("history routes return oldest first and validate days", async () => {
  const deps = memoryDeps();
  deps.store.fearGreed.push(
    snapshot("2026-11-20", 55),
    snapshot("2026-11-18", 40),
    snapshot("2026-11-19", 45),
  );
  const macro = await call(macroStressHistoryHandler(deps), { path: "/v1/macro-stress/history?days=2" });
  assertEquals(macro.body.data.map((s: { as_of: string }) => s.as_of), ["2026-11-19", "2026-11-20"]);
  const senti = await call(sentimentHistoryHandler(deps), { path: "/v1/sentiment/history" });
  assertEquals(senti.body.data.map((s: { score: number }) => s.score), [40, 45, 55]);
  assertEquals(senti.body.data[0].id, "fg-2026-11-18");
  for (
    const [h, max] of [[macroStressHistoryHandler(deps), 7300], [sentimentHistoryHandler(deps), 365]] as const
  ) {
    const bad = await call(h, { path: `/x?days=${max + 1}` });
    assertEquals(bad.status, 422);
    assertEquals(bad.body.error_message, `days must be an integer between 1 and ${max}.`);
  }
});

Deno.test("market pressure goes on from its built-in past to the stored days", async () => {
  const deps = { ...memoryDeps(), pressurePast: PRESSURE_HISTORY };
  const handler = macroStressCurrentHandler(deps);
  const before = await call(handler, { path: "/v1/macro-stress/current" });
  assertEquals(before.body.data.as_of, "2026-12-24");
  // A row from the first engine for a day the past covers is not used; the day after it is.
  deps.store.fearGreed.push(snapshot("2026-12-23", 40), snapshot("2026-12-28", 40));
  const now = await call(handler, { path: "/v1/macro-stress/current" });
  assertEquals(now.body.data.as_of, "2026-12-28");
  assertEquals(now.body.data.past.since, "2007-02-02");
  assertEquals(now.body.data.past.highest.market_date.slice(0, 4), "2008");
  assertEquals(now.body.data.past.year_ago.market_date, "2025-12-26");
  assert(now.body.data.past.higher_than >= 0 && now.body.data.past.higher_than <= 100);

  const read = async (days: number) =>
    (await call(macroStressHistoryHandler(deps), { path: `/v1/macro-stress/history?days=${days}` })).body
      .data as { as_of: string; score: number; inputs?: unknown[]; sub_scores: unknown[] }[];
  const month = await read(30);
  assertEquals([month.length, month.at(-1)?.as_of], [30, "2026-12-28"]);
  assert(month.every((day) => day.as_of !== "2026-12-23" || day.sub_scores.length === 7));
  const year = await read(365);
  assert(year.length >= 52 && year.length <= 54, `${year.length}`);
  const all = await read(7300);
  assertEquals([all[0].as_of.slice(0, 7), all.at(-1)?.as_of], ["2007-02", "2026-12-28"]);
  assertEquals(new Set(all.map((day) => day.as_of.slice(0, 7))).size, all.length);
  assert(all.every((day) => day.score >= 0 && day.score <= 100 && day.inputs === undefined));
});

Deno.test("market pressure compares with the stored days too, not only with the built-in past", async () => {
  const deps = { ...memoryDeps(), pressurePast: PRESSURE_HISTORY };
  const high = snapshot("2027-03-01", 1);
  high.sub_scores = high.sub_scores.map((s) => ({ ...s, normalized_score: 99 }));
  deps.store.fearGreed.push(high, snapshot("2027-12-20", 50), snapshot("2028-03-02", 40));
  const { past } =
    (await call(macroStressCurrentHandler(deps), { path: "/v1/macro-stress/current" })).body.data;
  assertEquals([past.highest.market_date, past.year_ago.market_date], ["2027-03-01", "2027-03-01"]);
});

Deno.test("macro stress history leaves out the days of made-up test numbers", async () => {
  const deps = memoryDeps();
  const read = (date: string, at: string): FearGreedSnapshot => {
    const day = snapshot(date, 55);
    return { ...day, sub_scores: day.sub_scores.map((s) => ({ ...s, retrieved_at: at })) };
  };
  deps.store.fearGreed.push(
    read("2026-12-21", "2026-04-17T00:00:00.000Z"),
    read("2026-12-22", "2026-12-23T19:18:33.365878Z"),
    read("2026-12-23", "2026-12-23T22:00:00.000Z"),
  );
  const macro = await call(macroStressHistoryHandler(deps), { path: "/v1/macro-stress/history" });
  assertEquals(macro.body.data.map((s: { as_of: string }) => s.as_of), ["2026-12-22", "2026-12-23"]);
});

Deno.test("sentiment current returns the raw snapshot", async () => {
  const deps = memoryDeps();
  deps.store.fearGreed.push(snapshot("2026-11-20", 55));
  const res = await call(sentimentCurrentHandler(deps), { path: "/v1/sentiment/current" });
  assertEquals(res.body.data, snapshot("2026-11-20", 55));
});
