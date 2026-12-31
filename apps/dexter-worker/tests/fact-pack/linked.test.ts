// Two years are compared only where one report gives both (src/fact-pack/linked.ts).
import assert from "node:assert/strict";
import test from "node:test";

import { type CompanyFactsJson, mapAnnualFacts } from "../../src/fact-pack/companyfacts";
import type { FieldName } from "../../src/fact-pack/fields";
import { type Given, linkQuarters, linkYears, type Printed, splitRatio } from "../../src/fact-pack/linked";
import { onNewestBasis } from "../../src/fact-pack/splits";
import type { AnnualFacts, QuarterFacts } from "../../src/fact-pack/types";

const M = 1_000_000;

/** What the reports say: [field, year of the figure, year of the report, value]. */
type Said = [FieldName, number, number, number, string?];
const reports = (said: Said[]) => (field: FieldName, end: string, only?: string): Given => {
  const given: Given = new Map();
  for (const [name, year, report, value, concept = "one"] of said) {
    if (name !== field || end !== `${year}-12-31` || (only && only !== concept)) continue;
    given.set(`r${report}`, { value, filed: `${report + 1}-02-01`, concept });
  }
  return given;
};
const rows = (from: number, values: Array<Partial<AnnualFacts>>): AnnualFacts[] =>
  values.map((value, i) => ({ fiscal_year: from + i, period_end: `${from + i}-12-31`, ...value }) as AnnualFacts);
const unlinked = (annual: AnnualFacts[]) => annual.map((row) => (row.unlinked ?? []).join(" "));

test("linked: a year stands beside the next one where a report gives both, and no amount is changed", () => {
  const annual = rows(2022, [{ revenue: 100 }, { revenue: 110 }, { revenue: 121 }, { revenue: 130 }]);
  linkYears(annual, reports([
    ["revenue", 2022, 2023, 100], ["revenue", 2023, 2023, 110],
    ["revenue", 2023, 2024, 110], ["revenue", 2024, 2024, 121],
    ["revenue", 2024, 2025, 121], ["revenue", 2025, 2025, 130]
  ]));
  assert.deepEqual(unlinked(annual), ["", "", "", ""]);
  assert.deepEqual(annual.map((row) => row.revenue), [100, 110, 121, 130]);
});

test("linked: a business sold since: the years that only older reports give are not put beside the newer ones", () => {
  // Dollar Tree: 26.3 billion with Family Dollar in the report on 2021, 15.4 billion without it in the report on 2024.
  const annual = rows(2020, [
    { revenue: 25_509, gross_profit: 7_788 }, { revenue: 26_321, gross_profit: 7_725 },
    { revenue: 15_411, gross_profit: 5_776 }, { revenue: 16_771, gross_profit: 5_998 }, { revenue: 17_579 }
  ]);
  linkYears(annual, reports([
    ["revenue", 2020, 2021, 25_509], ["revenue", 2021, 2021, 26_321],
    ["revenue", 2021, 2022, 26_321], ["revenue", 2022, 2022, 28_332],
    ["revenue", 2022, 2024, 15_411], ["revenue", 2023, 2024, 16_771], ["revenue", 2024, 2024, 17_579]
  ]));
  assert.deepEqual(unlinked(annual), ["revenue gross_profit", "revenue gross_profit", "", "", ""]);
  assert.equal(annual[1]!.revenue, 26_321);
});

test("linked: two amounts that no report prints together are not linked, even when each is right (Exelon, 2020)", () => {
  const annual = rows(2019, [{ revenue: 34_438 }, { revenue: 16_663 }, { revenue: 17_938 }]);
  linkYears(annual, reports([
    ["revenue", 2019, 2020, 34_438], ["revenue", 2020, 2020, 33_039],
    ["revenue", 2020, 2022, 16_663], ["revenue", 2021, 2022, 17_938]
  ]));
  assert.deepEqual(unlinked(annual), ["revenue", "", ""]);
});

test("linked: a small correction is the same way of counting, a year without a report between is not", () => {
  const profit = rows(2023, [{ net_income: 184.6 }, { net_income: 204.1 }, { net_income: 226.4 }]);
  // Trex: 205.4 in the report on 2023, 204.1 in the one on 2025.
  linkYears(profit, reports([
    ["net_income", 2023, 2024, 184.6], ["net_income", 2024, 2024, 205.4],
    ["net_income", 2024, 2025, 204.1], ["net_income", 2025, 2025, 226.4]
  ]));
  assert.deepEqual(unlinked(profit), ["", "", ""]);
  const gap = rows(2022, [{ net_income: 50 }, { net_income: 70 }]);
  gap[1]!.period_end = "2024-12-31";
  linkYears(gap, reports([["net_income", 2022, 2024, 50], ["net_income", 2024, 2024, 70]]));
  assert.deepEqual(unlinked(gap), ["net_income", ""]);
});

test("linked: under one name in the report, or the two years may mean two things", () => {
  const annual = rows(2024, [{ net_income: 90 }, { net_income: 100 }]);
  linkYears(annual, reports([["net_income", 2024, 2025, 90, "ProfitLoss"], ["net_income", 2025, 2025, 100, "NetIncomeLoss"]]));
  assert.deepEqual(unlinked(annual), ["net_income", ""]);
});

test("linked: free cash flow goes with the cash from the business and with the spending", () => {
  const annual = rows(2024, [
    { operating_cash_flow: 50, capex: 10, free_cash_flow: 40 }, { operating_cash_flow: 60, capex: 12, free_cash_flow: 48 }
  ]);
  linkYears(annual, reports([["operating_cash_flow", 2024, 2025, 50], ["operating_cash_flow", 2025, 2025, 60]]));
  assert.deepEqual(unlinked(annual), ["capex free_cash_flow", ""]);
});

test("linked: profit per share and its shares before a split link rows that are already past it", () => {
  // The rows are on the shares after a split of four for one; the report on 2024 gives both years before it.
  const annual = rows(2023, [{ eps_diluted: 0.5, shares_diluted: 400 }, { eps_diluted: 0.6, shares_diluted: 404 }, { eps_diluted: 0.7, shares_diluted: 410 }]);
  linkYears(annual, reports([
    ["eps_diluted", 2023, 2024, 2], ["eps_diluted", 2024, 2024, 2.4],
    ["eps_diluted", 2024, 2025, 0.6], ["eps_diluted", 2025, 2025, 0.7],
    ["shares_diluted", 2023, 2024, 100], ["shares_diluted", 2024, 2024, 101],
    ["shares_diluted", 2024, 2025, 404], ["shares_diluted", 2025, 2025, 410]
  ]));
  assert.deepEqual(unlinked(annual), ["", "", ""]);
  // A split of five for four, which the pack found by its own evidence: both years by one ratio.
  const small = rows(2024, [{ shares_diluted: 125 }, { shares_diluted: 126 }]);
  linkYears(small, reports([["shares_diluted", 2024, 2024, 100], ["shares_diluted", 2025, 2025, 126], ["shares_diluted", 2023, 2024, 99]]));
  assert.deepEqual(unlinked(small), ["shares_diluted", ""]);
  const five = rows(2023, [{ shares_diluted: 123.75 }, { shares_diluted: 125 }]);
  linkYears(five, reports([["shares_diluted", 2023, 2024, 99], ["shares_diluted", 2024, 2024, 100]]));
  assert.deepEqual(unlinked(five), ["", ""]);
  // Not a split: a third of the shares at the same profit is another company (Sirius XM after its merger).
  const other = rows(2024, [{ eps_diluted: 0.31 }, { eps_diluted: 2.4 }]);
  linkYears(other, reports([["eps_diluted", 2024, 2025, 2.96], ["eps_diluted", 2025, 2025, 2.4]]));
  assert.deepEqual(unlinked(other), ["eps_diluted", ""]);
});

test("linked: the average number of shares is read in the newest report, on the shares of today", () => {
  // Madrigal regrouped 35 shares into one: its older reports count 137.8 million, the newer ones 5.2 million.
  const annual = rows(2022, [{ shares_basic: 137_800_000 }, { shares_basic: 4_100_000 }, { shares_basic: 4_300_000 }, { shares_basic: 4_500_000 }]);
  linkYears(annual, reports([
    ["shares_basic", 2022, 2023, 3_937_143], ["shares_basic", 2023, 2023, 4_100_000],
    ["shares_basic", 2023, 2024, 4_100_000], ["shares_basic", 2024, 2024, 4_300_000],
    ["shares_basic", 2024, 2025, 4_300_000], ["shares_basic", 2025, 2025, 4_500_000]
  ]));
  assert.deepEqual(annual.map((row) => row.shares_basic), [3_937_143, 4_100_000, 4_300_000, 4_500_000]);
  assert.deepEqual(unlinked(annual), ["", "", "", ""]);
  // A split after the newest pair: the older pair is before it, and is brought onto the new shares.
  const split = rows(2023, [{ shares_basic: 100 * M }, { shares_basic: 101 * M }, { shares_basic: 410 * M }]);
  linkYears(split, reports([
    ["shares_basic", 2023, 2024, 100 * M], ["shares_basic", 2024, 2024, 101 * M],
    ["shares_basic", 2024, 2025, 404 * M], ["shares_basic", 2025, 2025, 410 * M]
  ]));
  assert.deepEqual(split.map((row) => row.shares_basic), [400 * M, 404 * M, 410 * M]);
  // The year's own report says something else that is no split: neither is believed.
  const odd = rows(2024, [{ shares_basic: 69 * M }, { shares_basic: 71 * M }]);
  linkYears(odd, reports([["shares_basic", 2024, 2025, 31 * M], ["shares_basic", 2025, 2025, 71 * M]]));
  assert.deepEqual([odd[0]!.shares_basic, unlinked(odd)[0]], [69 * M, "shares_basic"]);
});

test("linked: what counts as a split", () => {
  assert.deepEqual([2, 1.5, 4.02, 1 / 40, 0.1].map(splitRatio), [2, 1.5, 4, 1 / 40, 0.1]);
  // Small ones too: 5 for 4, 11 for 10, two of 3 for 2.
  assert.deepEqual([1.25, 1.1, 2.25, 0.8].map(splitRatio), [1.25, 1.1, 2.25, 0.8]);
  assert.deepEqual([1, 1.05, 3.08, 0, -2, 1.27].map(splitRatio), [undefined, undefined, undefined, undefined, undefined, undefined]);
});

test("linked: read from the SEC's file, a company that sold a part names its older years", () => {
  const report = (year: number) => ({ accn: `0000010795-${year - 1999}-000001`, form: "10-K", fy: year, fp: "FY", filed: `${year + 1}-02-25` });
  const year = (own: number, end: number, value: number) => ({ start: `${end}-01-01`, end: `${end}-12-31`, val: value * M, ...report(own) });
  const facts = (values: ReturnType<typeof year>[]) => ({ units: { USD: values } });
  const json: CompanyFactsJson = {
    cik: 10795,
    entityName: "Two Parts Inc.",
    facts: {
      "us-gaap": {
        Revenues: facts([
          year(2023, 2022, 18_870), year(2023, 2023, 19_372),
          year(2024, 2023, 19_372), year(2024, 2024, 20_178),
          year(2025, 2024, 16_820), year(2025, 2025, 18_544)
        ]),
        NetIncomeLoss: facts([
          year(2023, 2022, 1_779), year(2023, 2023, 1_484),
          year(2024, 2023, 1_484), year(2024, 2024, 1_705),
          year(2025, 2024, 1_705), year(2025, 2025, 1_678)
        ])
      }
    }
  };
  const annual = mapAnnualFacts(json).annual;
  assert.deepEqual(annual.map((row) => [row.fiscal_year, row.revenue! / M, row.unlinked ?? []]), [
    [2022, 18_870, ["revenue"]], [2023, 19_372, ["revenue"]], [2024, 16_820, []], [2025, 18_544, []]
  ]);
  assert.deepEqual(annual.map((row) => row.net_income! / M), [1_779, 1_484, 1_705, 1_678]);
});

test("linked: a split since the yearly report moves the average of the shares that were there with the other counts", () => {
  const split = [{ ratio: 2 }] as Parameters<typeof onNewestBasis>[1];
  const [row] = onNewestBasis(rows(2025, [{ shares_basic: 100 * M, shares_diluted: 102 * M, eps_diluted: 3 }]), split);
  assert.deepEqual([row!.shares_basic, row!.shares_diluted, row!.eps_diluted], [200 * M, 204 * M, 1.5]);
});

test("linked: cash and debt of a year end stand while no report gives the day another amount", () => {
  // Dollar Tree: 685 million of cash in the report on 2023, 425 million for the same day in the report on 2024.
  const sold = rows(2022, [{ cash: 640 }, { cash: 685 }, { cash: 1257 }]);
  linkYears(sold, reports([
    ["cash", 2022, 2022, 640], ["cash", 2022, 2023, 640], ["cash", 2023, 2023, 685],
    ["cash", 2023, 2024, 425], ["cash", 2024, 2024, 1257]
  ]));
  assert.deepEqual(unlinked(sold), ["cash", "cash", ""]);
  assert.deepEqual(sold.map((row) => row.cash), [640, 685, 1257]);

  // A note names the debt only in the year's own report: nothing says otherwise, so it stands.
  const note = rows(2023, [{ debt_total: 6081 }, { debt_total: 6262 }]);
  linkYears(note, reports([["debt_total", 2023, 2023, 6081], ["debt_total", 2024, 2024, 6262]]));
  assert.deepEqual(unlinked(note), ["", ""]);

  // A year without investments is no break, and the years before it are still tested.
  const none = rows(2022, [{ short_term_investments: 50 }, {}, { short_term_investments: 70 }]);
  linkYears(none, reports([["short_term_investments", 2022, 2022, 50], ["short_term_investments", 2024, 2024, 70]]));
  assert.deepEqual(unlinked(none), ["", "", ""]);
});

test("linked: cash, investments and debt are read as one figure, so a small part of it counted anew is no break", () => {
  // Crown Castle: 119 million of cash, 100 in the next report, beside 24 billion of debt.
  const large = rows(2024, [{ cash: 119, debt_total: 24000 }, { cash: 99, debt_total: 24300 }]);
  linkYears(large, reports([["cash", 2024, 2024, 119], ["cash", 2024, 2025, 100], ["cash", 2025, 2025, 99]]));
  assert.deepEqual(unlinked(large), ["", ""]);
  const alone = rows(2024, [{ cash: 119 }, { cash: 99 }]);
  linkYears(alone, reports([["cash", 2024, 2024, 119], ["cash", 2024, 2025, 100], ["cash", 2025, 2025, 99]]));
  assert.deepEqual(unlinked(alone), ["cash", ""]);
});

test("linked: the lines that make up a debt are read for both days in one report", () => {
  // The part due within a year was empty in the newer year, so only the older row names it.
  const annual = rows(2024, [
    { debt_total: 3692, concepts: { debt_total: "us-gaap:A + us-gaap:B" } },
    { debt_total: 3751, concepts: { debt_total: "us-gaap:A" } }
  ]);
  linkYears(annual, reports([
    ["debt_total", 2024, 2025, 3692, "us-gaap:A + us-gaap:B"], ["debt_total", 2025, 2025, 3751, "us-gaap:A + us-gaap:B"],
    // Added up anew, the newest report has another amount for the older day: the lines are what the row is made of.
    ["debt_total", 2024, 2025, 2483], ["debt_total", 2025, 2025, 3751]
  ]));
  assert.deepEqual(unlinked(annual), ["", ""]);
});

/** Quarters of two years, three each, and what the report on the newest one prints. */
const quarter = (year: number, n: 1 | 2 | 3, values: Partial<QuarterFacts>): QuarterFacts => ({
  label: `${year}-Q${n}`,
  fiscal_year: year,
  fiscal_quarter: n,
  period_start: `${year}-${["01-01", "04-01", "07-01"][n - 1]}`,
  period_end: `${year}-${["03-31", "06-30", "09-30"][n - 1]}`,
  filed: `${year}-11-01`,
  accession: `q${year}-${n}`,
  ...values
});
const three = (name: string, year: number, value: number): Printed =>
  ({ name, start: `${year}-07-01`, end: `${year}-09-30`, value });
const nine = (name: string, year: number, value: number): Printed =>
  ({ name, start: `${year}-01-01`, end: `${year}-09-30`, value });
const NAMES: Record<string, string[]> = {
  revenue: ["Revenues"],
  net_income: ["NetIncomeLoss"],
  operating_income: ["OperatingIncomeLoss"],
  eps_diluted: ["EarningsPerShareDiluted"],
  operating_cash_flow: ["NetCashProvidedByUsedInOperatingActivities"],
  capex: ["PaymentsToAcquirePropertyPlantAndEquipment"]
};
const inThird = (printed: Printed[]) => (report: string) => (report === "q2026-3" ? printed : []);

test("linked: a quarter stands beside the one a year before where its own report gives both", () => {
  // Bloom Energy: a loss of 0.10 a share is 100 in the SEC's file for the report of that quarter.
  const quarters = [
    quarter(2025, 3, { revenue: 500, eps_diluted: -100 }),
    quarter(2026, 3, { revenue: 600, eps_diluted: 0.78 })
  ];
  const names = (field: string) => NAMES[field] ?? [];
  linkQuarters(quarters, inThird([
    three("Revenues", 2025, 500), three("Revenues", 2026, 600),
    three("EarningsPerShareDiluted", 2025, -0.1), three("EarningsPerShareDiluted", 2026, 0.78)
  ]), names);
  assert.deepEqual(quarters.map((row) => row.unlinked), [undefined, ["eps_diluted"]]);
  assert.equal(quarters[0]!.eps_diluted, -100);

  // Both on the shares before a split that the rows are already past.
  const split = [quarter(2025, 3, { eps_diluted: 1 }), quarter(2026, 3, { eps_diluted: 1.5 })];
  linkQuarters(split, inThird([three("EarningsPerShareDiluted", 2025, 2), three("EarningsPerShareDiluted", 2026, 3)]), names);
  assert.equal(split[1]!.unlinked, undefined);

  // Another figure with the same two amounts says nothing about the profit, and a loss is not a profit of its size.
  const other = [quarter(2025, 3, { net_income: 100 }), quarter(2026, 3, { net_income: 120 })];
  linkQuarters(other, inThird([
    three("NetIncomeLoss", 2025, 50), three("NetIncomeLoss", 2026, 120),
    three("OperatingIncomeLoss", 2025, 100), three("OperatingIncomeLoss", 2026, 120)
  ]), names);
  assert.deepEqual(other[1]!.unlinked, ["net_income"]);
  const loss = [quarter(2025, 3, { net_income: -100 }), quarter(2026, 3, { net_income: 120 })];
  linkQuarters(loss, inThird([three("NetIncomeLoss", 2025, 100), three("NetIncomeLoss", 2026, 120)]), names);
  assert.deepEqual(loss[1]!.unlinked, ["net_income"]);
});

test("linked: the cash flows of a quarter are given as the months of the year so far", () => {
  const year = (at: number, flows: number[], spent: number[]) =>
    flows.map((flow, k) => quarter(at, (k + 1) as 1 | 2 | 3, { operating_cash_flow: flow, capex: spent[k]!, free_cash_flow: flow - spent[k]! }));
  const printed = [
    nine("NetCashProvidedByUsedInOperatingActivities", 2025, 60), nine("NetCashProvidedByUsedInOperatingActivities", 2026, 90),
    nine("PaymentsToAcquirePropertyPlantAndEquipment", 2025, -30), nine("PaymentsToAcquirePropertyPlantAndEquipment", 2026, -36)
  ];
  const fits = [...year(2025, [10, 20, 30], [10, 10, 10]), ...year(2026, [20, 30, 40], [12, 12, 12])];
  const names = (field: string) => NAMES[field] ?? [];
  linkQuarters(fits, inThird(printed), names);
  assert.equal(fits[5]!.unlinked, undefined);

  // Comfort Systems: the report counts the year before another way than its three quarters did.
  const anew = [...year(2025, [10, 20, 55], [10, 10, 10]), ...year(2026, [20, 30, 40], [12, 12, 12])];
  linkQuarters(anew, inThird(printed), names);
  assert.deepEqual(anew[5]!.unlinked, ["operating_cash_flow", "free_cash_flow"]);
  // A quarter whose year starts before the rows do cannot be added up: it is not compared.
  const short = anew.slice(1);
  linkQuarters(short, inThird(printed), names);
  assert.deepEqual(short[4]!.unlinked, ["operating_cash_flow", "free_cash_flow", "capex"]);
});
