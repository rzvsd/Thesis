import assert from "node:assert/strict";
import test from "node:test";

import { loadConfig } from "../../src/config";
import { buildFactPack } from "../../src/fact-pack/build";
import { type CompanyFactsJson, mapAnnualFacts } from "../../src/fact-pack/companyfacts";
import { ingestBodyFromPack } from "../../src/fact-pack/ingest";
import { mapQuarterFacts, withoutMisdated } from "../../src/fact-pack/quarters";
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

/** What one report gives for the months from start to end. */
const change = (facts: CompanyFactsJson, name: string, report: number, start: string, end: string, value: number) => {
  for (const fact of facts.facts["us-gaap"]![name]!.units.USD!) {
    if (fact.accn === accession(report) && fact.start === start && fact.end === end) fact.val = value * M;
  }
};

test("quarters: sales and gross profit come from one report, and quarters counted the old way say so", () => {
  const facts = sampleFacts(7);
  // The newest 10-Q leaves out a part that was split off, also in the year before.
  change(facts, SALES, 6, "2025-07-01", "2025-09-30", 700);
  change(facts, SALES, 6, "2025-01-01", "2025-09-30", 1900);
  change(facts, SALES, 6, "2024-07-01", "2024-09-30", 600);
  change(facts, SALES, 6, "2024-01-01", "2024-09-30", 1650);
  change(facts, "CostOfRevenue", 6, "2024-07-01", "2024-09-30", 390);
  // The last yearly report gives the gross profit of that quarter, with the part in it.
  facts.facts["us-gaap"]!.GrossProfit = {
    units: {
      USD: [{
        start: "2024-07-01",
        end: "2024-09-30",
        val: 480 * M,
        accn: accession(3),
        fy: 2024,
        fp: "FY",
        form: "10-K",
        filed: "2025-02-14"
      }]
    }
  };
  const { quarters } = quartersOf(facts);
  const before = quarters.find((quarter) => quarter.label === "2024-Q3")!;
  assert.deepEqual([before.revenue, before.gross_profit], [600 * M, 210 * M]);
  assert.deepEqual(quarters.map((quarter) => quarter.recounted_since ?? 0), [1, 1, 0, 1, 1, 1, 0]);
});

test("quarters: nine months counted anew still go with a year that was counted that way from the start", () => {
  const facts = sampleFacts(8);
  change(facts, "NetIncomeLoss", 6, "2024-01-01", "2024-09-30", 460);
  const { quarters } = quartersOf(facts);
  assert.deepEqual([quarters[3]!.net_income, quarters[7]!.net_income], [280 * M, 310 * M]);
});

const CASH = "NetCashProvidedByUsedInOperatingActivities";

/** One more amount in the facts: a report of the sample by its number, or a later one by its day. */
const more = (facts: CompanyFactsJson, name: string, report: number | string, start: string, end: string, value: number) => {
  const all = facts.facts["us-gaap"]!;
  const own =
    typeof report === "number"
      ? all[SALES]!.units.USD!.find((fact) => fact.accn === accession(report))!
      : { accn: "0000999001-26-000900", fy: 2026, fp: "Q3", form: "10-Q", filed: report };
  (all[name] ??= { units: { USD: [] } }).units.USD!.push({ ...own, start, end, val: value * M });
};

test("quarters: two recounts in a row are not taken for one (DuPont, 2025)", () => {
  const facts = sampleFacts(8);
  // One part was sold before the third quarter's report, a second one before the yearly report.
  for (const [report, start, end, value] of [
    [2, "2024-01-01", "2024-09-30", 1757],
    [3, "2024-01-01", "2024-12-31", 2321],
    [6, "2025-01-01", "2025-09-30", 1260],
    [6, "2024-01-01", "2024-09-30", 1517],
    [7, "2025-01-01", "2025-12-31", 560],
    [7, "2024-01-01", "2024-12-31", 765]
  ] as const) {
    change(facts, CASH, report, start, end, value);
  }
  const cash = () => quartersOf(facts).quarters.filter((quarter) => quarter.fiscal_quarter === 4).map((quarter) => quarter.operating_cash_flow);
  // Never 560 - 1260. 2024 is as its own reports counted it.
  assert.deepEqual(cash(), [564 * M, undefined]);
  // A year later the nine months are given as the yearly report counted them.
  more(facts, CASH, "2026-11-03", "2026-01-01", "2026-09-30", 1042);
  more(facts, CASH, "2026-11-03", "2025-01-01", "2025-09-30", 473);
  assert.deepEqual(cash(), [564 * M, 87 * M]);
});

test("quarters: the whole year under the dates of its last quarter is not the quarter (L3Harris)", () => {
  const facts = sampleFacts(8);
  const sales = () => quartersOf(facts).quarters.map((quarter) => quarter.revenue);
  const before = sales();
  const all = facts.facts["us-gaap"]![SALES]!.units.USD!;
  const isYear = (year: number) => (fact: { start?: string; end: string }) =>
    fact.start === `${year}-01-01` && fact.end === `${year}-12-31`;
  // 2024: beside the year.
  all.push({ ...all.find(isYear(2024))!, start: "2024-10-01" });
  assert.deepEqual(sales(), before);
  // 2025: only there.
  all.find(isYear(2025))!.start = "2025-10-01";
  assert.deepEqual(sales(), [...before.slice(0, 7), undefined]);
});

test("quarters: sales under a name that is in thousands or counts too much (Plexus, Molson Coors)", () => {
  const facts = sampleFacts(8);
  const sales = () => quartersOf(facts).quarters.map((quarter) => quarter.revenue);
  const before = sales();
  const names = facts.facts["us-gaap"]!;
  const right = structuredClone(names[SALES]!);
  names.RevenueFromContractWithCustomerIncludingAssessedTax = right;
  // The months of the quarterly reports in thousands: the year minus them would be the year.
  for (const fact of names[SALES]!.units.USD!) if (fact.form === "10-Q") fact.val /= 1000;
  assert.deepEqual(sales(), before);
  // With the beer tax. The gross profit and the costs add up to the other name.
  const costs = names.CostOfRevenue!.units.USD!;
  names.GrossProfit = { units: { USD: right.units.USD!.map((fact, k) => ({ ...fact, val: fact.val - costs[k]!.val })) } };
  names[SALES] = { units: { USD: right.units.USD!.map((fact) => ({ ...fact, val: fact.val * 1.2 })) } };
  assert.deepEqual(sales(), before);
});

test("quarters: a year that a quarterly report gives is not the year (Comfort Systems, 2026)", () => {
  const facts = sampleFacts(8);
  const before = quartersOf(facts).quarters.map((quarter) => quarter.revenue);
  more(facts, SALES, "2026-04-23", "2025-01-01", "2025-12-31", 70);
  assert.deepEqual(quartersOf(facts).quarters.map((quarter) => quarter.revenue), before);
  // One that gives the year anew, a little changed, stays (MercadoLibre, 2024).
  const year = { start: "2023-01-01", end: "2023-12-31", val: 14_473, accn: "1", form: "10-K" };
  const anew = { ...year, val: 15_107, accn: "2", form: "10-Q" };
  assert.deepEqual(withoutMisdated([year, anew, { ...anew, val: 4_333 }], true), [year, anew]);
  // The same year rounded: the exact one stays alone (Palvella, 2025).
  const exact = { ...year, val: -86_971_000 };
  assert.deepEqual(withoutMisdated([exact, { ...anew, val: -87_000_000 }], false), [exact]);
});

test("quarters: a name that changed with the year is one figure (Freeport, 2026)", () => {
  const facts = sampleFacts(8);
  const cash = () => quartersOf(facts).quarters.map((quarter) => quarter.operating_cash_flow);
  const before = cash();
  const units = facts.facts["us-gaap"]![CASH]!.units;
  const older = new Set([0, 1, 2, 3].map(accession));
  facts.facts["us-gaap"]![`${CASH}ContinuingOperations`] = { units: { USD: units.USD!.filter((fact) => older.has(fact.accn)) } };
  units.USD = units.USD!.filter((fact) => !older.has(fact.accn));
  assert.deepEqual(cash(), before);
  // The new reports count something else than the old name.
  for (const fact of facts.facts["us-gaap"]![`${CASH}ContinuingOperations`]!.units.USD!) fact.val *= 2;
  assert.deepEqual(cash().slice(-4), before.slice(-4));
  assert.ok(!cash().includes(before[0]! * 2));
});

test("quarters: the part of others is taken off all of the profit, unless the year shows that it is already", () => {
  const profits = (perShare: number) => {
    const facts = sampleFacts(8);
    const all = facts.facts["us-gaap"]!;
    all.ProfitLoss = all.NetIncomeLoss!;
    delete all.NetIncomeLoss;
    const part = all.ProfitLoss.units.USD!.map((fact) => ({ ...fact, val: fact.val / 10 }));
    all.NetIncomeLossAttributableToNoncontrollingInterest = { units: { USD: part } };
    const years = all.ProfitLoss.units.USD!.filter((fact) => fact.start!.endsWith("-01-01") && fact.end.endsWith("-12-31"));
    const aYear = (value: (profit: number) => number) => years.map((fact) => ({ ...fact, val: value(fact.val) }));
    all.EarningsPerShareDiluted = { units: { "USD/shares": aYear((profit) => (profit * perShare) / (100 * M)) } };
    all.WeightedAverageNumberOfDilutedSharesOutstanding = { units: { shares: aYear(() => 100 * M) } };
    return quartersOf(facts).quarters.map((quarter) => quarter.net_income);
  };
  const all = quartersOf(sampleFacts(8)).quarters.map((quarter) => quarter.net_income!);
  assert.deepEqual(profits(0.9), all.map((profit) => profit * 0.9));
  assert.deepEqual(profits(1), all);
});

test("quarters: a recount that hardly touches one quarter is still seen (CVS, 2023)", () => {
  const facts = sampleFacts(8);
  change(facts, "NetIncomeLoss", 6, "2024-01-01", "2024-09-30", 400);
  change(facts, "NetIncomeLoss", 7, "2024-01-01", "2024-12-31", 650);
  assert.equal(quartersOf(facts).quarters[7]!.net_income, 310 * M);
});

test("quarters: an amount rounded to whole millions is no recount (Workday, 2024)", () => {
  const facts = sampleFacts(8);
  for (const fact of facts.facts["us-gaap"]!.NetIncomeLoss!.units.USD!) fact.val /= 10;
  change(facts, "NetIncomeLoss", 3, "2024-01-01", "2024-12-31", 74.4);
  assert.equal(quartersOf(facts).quarters[7]!.net_income, 31 * M);
});

test("quarters: an amount that another report gives with the other sign is not subtracted (Starbucks, 2024)", () => {
  const facts = sampleFacts(8);
  more(facts, CASH, 6, "2025-01-01", "2025-06-30", -410);
  const { quarters } = quartersOf(facts);
  assert.deepEqual([quarters[6]!.operating_cash_flow, quarters[7]!.operating_cash_flow], [undefined, 350 * M]);
});

test("quarters: where the main name leaves a gap, another name helps only with three months of its own", () => {
  const facts = sampleFacts(8);
  change(facts, SALES, 7, "2024-01-01", "2024-12-31", 4300);
  change(facts, CASH, 7, "2024-01-01", "2024-12-31", 700);
  more(facts, `${CASH}ContinuingOperations`, 6, "2025-01-01", "2025-09-30", 500);
  more(facts, `${CASH}ContinuingOperations`, 7, "2025-01-01", "2025-12-31", 900);
  assert.equal(quartersOf(facts).quarters[7]!.operating_cash_flow, undefined);
  more(facts, "Revenues", 7, "2025-10-01", "2025-12-31", 1450);
  assert.equal(quartersOf(facts).quarters[7]!.revenue, 1450 * M);
});

test("quarters: cash with a sold part in it does not stand beside sales without it (DuPont, 2024)", () => {
  const facts = sampleFacts(7);
  for (const [start, sales] of [["2024-07-01", 600], ["2024-01-01", 1650]] as const) {
    change(facts, SALES, 6, start, "2024-09-30", sales);
  }
  const before = quartersOf(facts).quarters[2]!;
  assert.deepEqual([before.revenue, before.operating_cash_flow], [600 * M, 200 * M]);
  change(facts, CASH, 6, "2024-01-01", "2024-09-30", 300);
  const { quarters } = quartersOf(facts);
  assert.deepEqual([quarters[2]!.revenue, quarters[2]!.operating_cash_flow], [600 * M, undefined]);
  // The quarter before has both the old way.
  assert.deepEqual([quarters[1]!.revenue, quarters[1]!.operating_cash_flow], [1100 * M, 190 * M]);
});

test("quarters: after a move of the fiscal year the name follows the day the report counts from", () => {
  const facts = sampleFacts(7);
  for (const concept of Object.values(facts.facts["us-gaap"]!)) {
    for (const [unit, list] of Object.entries(concept.units)) {
      concept.units[unit] = list.filter((fact) => fact.accn !== accession(4));
      for (const fact of concept.units[unit]!) {
        if (fact.accn !== accession(5) && fact.accn !== accession(6)) continue;
        Object.assign(fact, { fy: 2026, fp: fact.accn === accession(5) ? "Q1" : "Q2" });
        if (fact.start === "2025-01-01") fact.start = "2025-04-01";
      }
    }
  }
  assert.deepEqual(quartersOf(facts).quarters.map((quarter) => quarter.label), ["2026-Q1", "2026-Q2"]);
});

test("a first report on four months is no quarter: the Deep Dive is about the last full year", async () => {
  const sec = sampleSec(5);
  const pack = await buildFactPack("BOLT", {
    clientOptions: {
      ...FAST,
      fetchImpl: async (url: string, init?: RequestInit) =>
        new Response((await (await sec(url, init)).text()).replaceAll("2025-03-31", "2025-04-30"))
    }
  });
  assert.equal(pack?.latest_filing?.period_label, "2024-FY");
  assert.equal(pack?.quarters?.at(-1)?.label, "2024-Q4");
  // The list of filings still has the newer report, and goes back a full year from the report that is used.
  assert.equal(pack?.filings[0]?.accession, accession(4));
  assert.equal(pack?.filings.at(-1)?.accession, accession(0));
});

test("a report whose numbers the SEC never took up: the Deep Dive is about the newest period with numbers", async () => {
  const sec = sampleSec(6);
  const without = async (url: string, init?: RequestInit) => {
    const response = await sec(url, init);
    if (!url.includes("companyfacts")) return response;
    const facts = (await response.json()) as CompanyFactsJson;
    for (const concepts of Object.values(facts.facts)) {
      for (const concept of Object.values(concepts!)) {
        for (const [unit, list] of Object.entries(concept.units)) {
          concept.units[unit] = list.filter((fact) => fact.accn !== accession(5));
        }
      }
    }
    return new Response(JSON.stringify(facts));
  };
  const on = async (day: string) => {
    const now = () => new Date(`${day}T12:00:00Z`);
    const pack = await buildFactPack("BOLT", { now, clientOptions: { ...FAST, fetchImpl: without } });
    return [pack?.latest_filing?.period_label, pack?.newer_report];
  };
  // Filed on 1 August: in the first days the numbers can still come.
  assert.deepEqual(await on("2025-08-03"), ["2025-Q2", undefined]);
  // The page can say that there is a newer one.
  assert.deepEqual(await on("2025-08-20"), [
    "2025-Q1",
    { form: "10-Q", filing_date: "2025-08-01", period_end: "2025-06-30" }
  ]);
});

test("a yearly report of which the SEC took up only the share count: the Deep Dive is about the quarter before", async () => {
  const sec = sampleSec(8);
  const without = async (url: string, init?: RequestInit) => {
    const response = await sec(url, init);
    if (!url.includes("companyfacts")) return response;
    const facts = (await response.json()) as CompanyFactsJson;
    const own = { accn: accession(7), fy: 2025, fp: "FY", form: "10-K", filed: "2026-02-13" };
    for (const concept of Object.values(facts.facts["us-gaap"]!)) {
      for (const [unit, list] of Object.entries(concept.units)) {
        concept.units[unit] = list.filter((fact) => fact.accn !== own.accn);
      }
    }
    facts.facts.dei = {
      EntityCommonStockSharesOutstanding: { units: { shares: [{ end: "2026-02-01", val: 300 * M, ...own }] } }
    };
    return new Response(JSON.stringify(facts));
  };
  const on = async (day: string) => {
    const now = () => new Date(`${day}T12:00:00Z`);
    const pack = await buildFactPack("BOLT", { now, clientOptions: { ...FAST, fetchImpl: without } });
    return pack?.latest_filing?.period_label;
  };
  assert.deepEqual([await on("2026-02-15"), await on("2026-03-20")], ["2025-FY", "2025-Q3"]);
});

test("quarters: a split since the yearly report moves the older quarters to the new shares", () => {
  const facts = sampleFacts(6);
  const eps = facts.facts["us-gaap"]!.EarningsPerShareDiluted!.units["USD/shares"]!;
  for (const fact of eps) if (fact.accn === accession(5)) fact.val /= 10;
  const { quarters, splitsSinceYear } = quartersOf(facts);
  assert.deepEqual(splitsSinceYear.map((split) => split.ratio), [10]);
  assert.deepEqual([quarters[1]!.eps_diluted, quarters[5]!.eps_diluted], [0.053, 0.063]);
});

test("a split since the yearly report: the years sent to the server are on the new shares too (Booking, 2026)", async () => {
  const pack = (await build())!;
  const [row] = pack.annual.slice(-1);
  Object.assign(row!, { eps_diluted: 165.57, shares_outstanding: 31 * M });
  const last = () => ingestBodyFromPack(pack).snapshots.at(-1)!.data;
  assert.deepEqual([last().eps_diluted, last().shares_outstanding], [165.57, 31 * M]);
  pack.quarter_splits = [{ ratio: 25, effective_fiscal_year: 2026, evidence: "restatement", concept: "us-gaap:EarningsPerShareDiluted" }];
  assert.deepEqual([last().eps_diluted, last().shares_outstanding], [165.57 / 25, 775 * M]);
});

test("quarters: a report filed just after a split was announced still counts the old shares (CrowdStrike, 2026)", () => {
  const facts = sampleFacts(6);
  const gaap = facts.facts["us-gaap"]!;
  const eps = gaap.EarningsPerShareDiluted!.units["USD/shares"]!;
  for (const fact of eps) if (fact.accn === accession(5)) fact.val /= 10;
  const before = eps.find((fact) => fact.accn === accession(4))!;
  const last = eps.find((fact) => fact.accn === accession(5))!;
  const day = new Date(Date.parse(before.filed) - 86_400_000).toISOString().slice(0, 10);
  gaap.StockholdersEquityNoteStockSplitConversionRatio1 = {
    units: { pure: [{ end: day, val: 10, accn: last.accn, fy: 2025, fp: "Q2", form: "10-Q", filed: last.filed }] }
  };
  const { quarters, splitsSinceYear } = quartersOf(facts);
  assert.deepEqual(splitsSinceYear.map((split) => split.ratio), [10]);
  assert.deepEqual([quarters[1]!.eps_diluted, quarters[5]!.eps_diluted], [0.053, 0.063]);
});

test("quarters: a profit that a later report counts anew takes its profit per share with it", () => {
  const facts = sampleFacts(6);
  const gaap = facts.facts["us-gaap"]!;
  // The second quarter of 2024, as the report of a year later gives it.
  const set = (name: string, unit: string, change: (value: number) => number) => {
    for (const fact of gaap[name]!.units[unit]!) {
      if (fact.accn === accession(5) && fact.end === "2024-06-30") fact.val = change(fact.val);
    }
  };
  const eps = gaap.EarningsPerShareDiluted!.units["USD/shares"]!;
  const count = eps.map((fact) => ({ ...fact, val: 300 * M }));
  gaap.WeightedAverageNumberOfDilutedSharesOutstanding = { units: { shares: count } };
  set("EarningsPerShareDiluted", "USD/shares", (value) => value - 0.13);
  assert.equal(quartersOf(facts).quarters[1]!.eps_diluted, 0.53, "the profit is the same");
  set("NetIncomeLoss", "USD", (value) => value - 40 * M);
  const row = quartersOf(facts).quarters[1]!;
  assert.deepEqual([row.net_income, row.eps_diluted], [120 * M, 0.4]);
  set("WeightedAverageNumberOfDilutedSharesOutstanding", "shares", () => 30 * M);
  assert.equal(quartersOf(facts).quarters[1]!.eps_diluted, 0.4, "after a split");
  set("WeightedAverageNumberOfDilutedSharesOutstanding", "shares", () => 28 * M);
  assert.equal(quartersOf(facts).quarters[1]!.eps_diluted, undefined, "on other shares, after a merger");
});

test("quarters: a split that the yearly report already counts is not counted again (Netflix, 2025)", () => {
  // Between the third quarter and the yearly report. Only the next quarterly report shows it in an older quarter.
  const facts = sampleFacts(5);
  const gaap = facts.facts["us-gaap"]!;
  const eps = gaap.EarningsPerShareDiluted!.units["USD/shares"]!;
  gaap.WeightedAverageNumberOfDilutedSharesOutstanding = {
    units: { shares: eps.map((fact) => ({ ...fact, val: (fact.accn >= accession(3) ? 3000 : 300) * M })) }
  };
  for (const fact of eps) if (fact.accn >= accession(3)) fact.val = Math.round(fact.val * 100) / 1000;
  const { quarters, splitsSinceYear } = quartersOf(facts);
  assert.deepEqual(splitsSinceYear, []);
  assert.deepEqual([quarters[0]!.eps_diluted, quarters[4]!.eps_diluted], [0.05, 0.057]);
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
