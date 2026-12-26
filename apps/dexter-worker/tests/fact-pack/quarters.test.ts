import assert from "node:assert/strict";
import test from "node:test";

import { loadConfig } from "../../src/config";
import { buildFactPack } from "../../src/fact-pack/build";
import { type CompanyFactsJson, mapAnnualFacts } from "../../src/fact-pack/companyfacts";
import { ingestBodyFromPack } from "../../src/fact-pack/ingest";
import { mapQuarterFacts } from "../../src/fact-pack/quarters";
import type { FactPack } from "../../src/fact-pack/types";
import { runAnalysisPipeline } from "../../src/pipeline";
import { accession, sampleFacts, sampleSec } from "../section-sources/sample";
import { FAST } from "./sec-samples";

const M = 1_000_000;
const SALES = "RevenueFromContractWithCustomerExcludingAssessedTax";
const quartersOf = (facts: CompanyFactsJson) => mapQuarterFacts(facts, mapAnnualFacts(facts), 9);
const build = (period?: string, quarters = 8) =>
  buildFactPack("BOLT", {
    ...(period ? { period } : {}),
    clientOptions: { ...FAST, fetchImpl: sampleSec(quarters) }
  });

test("quarters: fourth quarters and cash flows are worked out, and the four add up to the year", () => {
  const facts = sampleFacts(8);
  const { quarters } = quartersOf(facts);
  assert.deepEqual(
    quarters.map((quarter) => quarter.label),
    ["2024-Q1", "2024-Q2", "2024-Q3", "2024-Q4", "2025-Q1", "2025-Q2", "2025-Q3", "2025-Q4"]
  );
  const last = quarters[7]!;
  assert.deepEqual([last.period_start, last.period_end, last.filed], ["2025-10-01", "2025-12-31", "2026-02-13"]);
  assert.equal(last.revenue, 1800 * M);
  assert.equal(last.gross_profit, 720 * M);
  assert.equal(last.free_cash_flow, 280 * M);
  assert.equal(quarters[5]!.free_cash_flow, 165 * M);
  // No share counts to work it out from: a gap, not the year minus nine months.
  assert.equal(last.eps_diluted, undefined);
  for (const field of ["revenue", "net_income", "operating_cash_flow", "capex"] as const) {
    const sum = quarters.slice(4).reduce((all, quarter) => all + quarter[field]!, 0);
    assert.equal(sum, mapAnnualFacts(facts).annual[1]![field], field);
  }
});

test("quarters: the name comes from the place in the year, not from the tags of the report", () => {
  const facts = sampleFacts(7);
  for (const concept of Object.values(facts.facts["us-gaap"]!)) {
    for (const fact of Object.values(concept.units).flat()) if (fact.accn === accession(6)) Object.assign(fact, { fy: 2026, fp: "Q1" });
  }
  assert.equal(quartersOf(facts).quarters.at(-1)?.label, "2025-Q3");
});

test("quarters: a year counted anew leaves a gap where its nine months are not", () => {
  const facts = sampleFacts(8);
  for (const fact of facts.facts["us-gaap"]![SALES]!.units.USD!) {
    if (fact.start === "2024-01-01" && fact.end === "2024-12-31" && fact.accn === accession(7)) fact.val = 4300 * M;
  }
  const { quarters } = quartersOf(facts);
  assert.equal(quarters[7]!.revenue, undefined);
  // The year before still stands as its own reports gave it.
  assert.equal(quarters[3]!.revenue, 1500 * M);
});

test("quarters: a split since the yearly report moves the older quarters to the new shares", () => {
  const facts = sampleFacts(6);
  const eps = facts.facts["us-gaap"]!.EarningsPerShareDiluted!.units["USD/shares"]!;
  for (const fact of eps) if (fact.accn === accession(5)) fact.val /= 10;
  const { quarters, splitsSinceYear } = quartersOf(facts);
  assert.deepEqual(splitsSinceYear.map((split) => split.ratio), [10]);
  assert.deepEqual([quarters[1]!.eps_diluted, quarters[5]!.eps_diluted], [0.053, 0.063]);
});

test("a period: the pack stands on the day its report was filed", async () => {
  const older = await build("2025-Q2");
  assert.ok(older);
  assert.deepEqual(older.as_of, { period: "2025-Q2", filed: "2025-08-01", older: true });
  assert.equal(older.latest_filing?.accession, accession(5));
  assert.equal(older.latest_filing?.period_label, "2025-Q2");
  assert.equal(older.quarters?.at(-1)?.label, "2025-Q2");
  assert.deepEqual(older.annual.map((row) => row.fiscal_year), [2024]);
  const days = JSON.stringify({ ...older, retrieved_at: "" }).match(/20\d\d-\d\d-\d\d/g) ?? [];
  assert.ok(days.every((day) => day <= "2025-08-01"));
});

test("a period: a fourth quarter rests on the yearly report and is not the newest name the server keeps", async () => {
  const pack = await build("2025-Q4");
  assert.deepEqual(pack?.as_of, { period: "2025-Q4", filed: "2026-02-13", older: false });
  assert.deepEqual([pack?.latest_filing?.fiscal_period, pack?.latest_filing?.period_label], ["FY", "2025-Q4"]);
  assert.equal(ingestBodyFromPack(pack!).latest_period, "2025-FY");
  assert.equal((await build())?.as_of, undefined);
  assert.equal((await build())?.quarters?.length, 8);
});

test("a period the company has no report on gives no pack", async () => {
  for (const period of ["2026-Q1", "2026-FY", "2020-FY", "soon"]) assert.equal(await build(period), null);
});

test("an older period: nothing of today is asked for or sent", async (t) => {
  const asked: string[] = [];
  t.mock.method(globalThis, "fetch", (url: string) => {
    asked.push(String(url));
    return Promise.resolve(new Response("{}", { status: 404 }));
  });
  const config = loadConfig({
    ...process.env,
    DEXTER_FIXTURE_MODE: "false",
    DEXTER_AI_CALLS: "false",
    DEXTER_FACT_PACK: "on",
    THESIS_API_URL: "https://api.example.test",
    THESIS_INTERNAL_TOKEN: "runner-token"
  });
  const run = async (period?: string) => {
    const report = await runAnalysisPipeline(
      {
        request_id: "r",
        type: "deep_dive",
        ticker: "BOLT",
        job_id: "j",
        requested_at: "2026-03-15T12:00:00.000Z",
        ...(period ? { period } : {})
      },
      config,
      { factPack: { secFetch: sampleSec(8), build: { clientOptions: FAST } } }
    );
    return (report as typeof report & { fact_pack?: FactPack }).fact_pack;
  };
  assert.equal((await run("2024-FY"))?.latest_filing?.period_label, "2024-FY");
  assert.deepEqual(asked, []);
  await run();
  assert.ok(asked.length > 0);
});
