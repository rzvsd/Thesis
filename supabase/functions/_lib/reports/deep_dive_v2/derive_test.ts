import { assert, assertAlmostEquals, assertEquals } from "jsr:@std/assert@1.0.13";
import { cagr, cleanSplitRatio, derive, type Derived } from "./derive.ts";
import type { AnnualFacts } from "./fact_pack.ts";
import { sampleAppleFacts } from "./testdata_apple.ts";

const B = 1e9;

function bridgeSum(d: Derived): number {
  return (d.epsBridge?.steps ?? []).reduce((s, x) => s + x.value, 0);
}

function assertShape(d: Derived) {
  const n = d.years.length;
  for (
    const a of [
      d.revenue,
      d.netIncome,
      d.fcf,
      d.ocf,
      d.eps,
      d.shares,
      d.grossMargin,
      d.opMargin,
      d.netMargin,
      d.fcfMargin,
      d.cash,
      d.debt,
      d.netCash,
      d.buybacks,
      d.dividends,
      d.taxRate,
      d.labels,
    ]
  ) assertEquals(a.length, n);
  assertEquals(d.checks.length, 4);
  assertEquals(d.checks.map((c) => c.key), ["revenue_growth", "op_margin", "fcf_conversion", "share_count"]);
  assertEquals(d.scorecard.map((s) => s.key), ["profitability", "growth", "health"]);
  for (const s of d.scorecard) {
    if (s.score !== null) {
      assert(s.score >= 0 && s.score <= 10);
      assertEquals(Math.round(s.score * 10) / 10, s.score);
    }
    assert(s.basis.length > 0);
  }
  for (const c of d.checks) {
    assert(Number.isFinite(c.threshold));
    if (c.current === null) assertEquals(c.passes, null);
    assert(c.why.length > 0);
  }
  // Page text rules: no em dashes, no exclamation marks, no advice words.
  const text = JSON.stringify([d.scorecard, d.checks, d.epsBridge]);
  assert(!/[—!]/.test(text), text);
  assert(
    !/\b(buy|sell|hold|upside|downside|target|cheap|expensive|undervalued|overvalued|recommend|should)\b/i
      .test(text),
  );
}

// The Apple-like series from the task: revenue, net income and split-adjusted diluted shares only.
const REV = [233.7, 215.6, 229.2, 265.6, 260.2, 274.5, 365.8, 394.3, 383.3, 391.0, 416.2];
const NI = [53.4, 45.7, 48.4, 59.5, 55.3, 57.4, 94.7, 99.8, 97.0, 93.7, 112.0];
const DIL = [23.17, 22.00, 21.01, 19.82, 18.60, 17.53, 16.86, 16.33, 15.81, 15.41, 15.00];
function appleLike(): AnnualFacts[] {
  return REV.map((r, i) => ({
    fiscal_year: 2015 + i,
    period_end: `${2015 + i}-09-30`,
    revenue: r * B,
    net_income: NI[i] * B,
    eps_diluted: Number((NI[i] / DIL[i]).toFixed(2)),
    shares_diluted: DIL[i] * B,
  }));
}

Deno.test("Apple-like 11-year series: growth, shares and fallbacks", () => {
  const d = derive(appleLike());
  assertShape(d);
  assertEquals(d.years[0], 2015);
  assertEquals(d.labels[10], "FY2025");
  assertEquals(d.latest.fiscal_year, 2025);
  assertEquals(d.prior?.fiscal_year, 2024);
  assertEquals(d.first.fiscal_year, 2015);
  assertAlmostEquals(d.growth.revenueYoY as number, (416.2 / 391.0 - 1) * 100, 1e-9);
  assertAlmostEquals(d.growth.revenueCagrAll as number, (Math.pow(416.2 / 233.7, 1 / 10) - 1) * 100, 1e-9);
  assertAlmostEquals(d.growth.revenueCagr5 as number, (Math.pow(416.2 / 274.5, 1 / 5) - 1) * 100, 1e-9);
  // Shares fall back to diluted when outstanding is missing.
  assertEquals(d.shares[0], 23.17 * B);
  assertAlmostEquals(d.sharesChangeAll as number, (15.0 / 23.17 - 1) * 100, 1e-9);
  assertAlmostEquals(d.sharesChange1y as number, (15.0 / 15.41 - 1) * 100, 1e-9);
  assertEquals(d.eps[0], 2.30);
  assertEquals(d.eps[10], 7.47);
  assertEquals(d.eps[9], 6.08);
  assertAlmostEquals(d.growth.epsCagrAll as number, (Math.pow(7.47 / 2.30, 1 / 10) - 1) * 100, 1e-9);
  assertAlmostEquals(d.netMargin[10] as number, 112.0 / 416.2 * 100, 1e-9);
  // No cash flow, margins or balance sheet: those stay null, nothing is invented.
  assertEquals(d.fcf.every((v) => v === null), true);
  assertEquals(d.grossMargin[10], null);
  assertEquals(d.netCash[10], null);
  assertEquals(d.growth.fcfCagr5, null);
  assertEquals(d.cashReturn5.ratio, null);
  assertEquals(d.epsBridge, null);
  // Growth scores from revenue CAGR; the rest are not disclosed.
  const growth = d.scorecard.find((s) => s.key === "growth");
  assertEquals(growth?.score, Math.round(((d.growth.revenueCagrAll as number) + 5) / 20 * 100) / 10);
  assertEquals(d.scorecard.find((s) => s.key === "profitability")?.score, null);
  // The line rests on a usual year of the nine to 2024: 5.5 - 4.
  const rc = d.checks[0];
  assertEquals(rc.threshold, 1.5);
  assertEquals(rc.passes, true);
  assertEquals(d.checks[1].passes, null);
  assertEquals(d.checks[2].passes, null);
  assertEquals(d.checks[3].passes, true);
});

Deno.test("sample Apple facts: the full set of derived numbers", () => {
  const d = derive(sampleAppleFacts());
  assertShape(d);
  assertAlmostEquals(d.grossMargin[10] as number, 195.201 / 416.161 * 100, 1e-9);
  assertAlmostEquals(
    d.marginChange1y.gross as number,
    195.201 / 416.161 * 100 - 180.683 / 391.035 * 100,
    1e-9,
  );
  assertAlmostEquals(d.fcf[10] as number, (111.482 - 12.715) * B, 1);
  assertAlmostEquals(d.cash[10] as number, (35.934 + 96.486) * B, 1);
  assertAlmostEquals(d.netCash[10] as number, (35.934 + 96.486 - 98.657) * B, 1);
  assertAlmostEquals(d.taxRate[9] as number, 29.749 / 123.485 * 100, 1e-9);
  assertAlmostEquals(d.growth.fcfYoY as number, ((111.482 - 12.715) / (118.254 - 9.447) - 1) * 100, 1e-9);
  // Cash returned over FY2021-FY2025.
  assertAlmostEquals(d.cashReturn5.fcf as number, 511.554 * B, 1);
  assertAlmostEquals(d.cashReturn5.buybacks as number, 438.583 * B, 1);
  assertAlmostEquals(d.cashReturn5.dividends as number, 74.988 * B, 1);
  assertAlmostEquals(d.cashReturn5.ratio as number, (438.583 + 74.988) / 511.554, 1e-9);
  assertAlmostEquals(d.fcfToNetIncomeAll.ratio as number, 882.192 / 816.854, 1e-9);
  // EPS bridge from 6.08 to 7.47, steps sum exactly to the change.
  const br = d.epsBridge;
  assert(br);
  assertEquals([br.from, br.to], [6.08, 7.47]);
  assertAlmostEquals(bridgeSum(d), 7.47 - 6.08, 1e-9);
  const keys = br.steps.map((s) => s.key);
  assertEquals(keys.slice(0, 4), ["sales", "margin", "tax", "shares"]);
  const byKey = Object.fromEntries(br.steps.map((s) => [s.key, s.value]));
  assert(byKey.tax > 0.6, "the FY2024 tax charge dropping out does much of the work");
  assert(byKey.sales > 0 && byKey.shares > 0);
  for (const s of br.steps) assertEquals(Math.round(s.value * 100) / 100, s.value);
  // Scorecard and checks.
  const score = Object.fromEntries(d.scorecard.map((s) => [s.key, s.score]));
  assertEquals(score.profitability, Math.round(Math.min(10, (133.05 / 416.161 * 100) / 35 * 10) * 10) / 10);
  assertEquals(score.health, 10);
  assertEquals(d.checks.map((c) => c.passes), [true, true, true, true]);
  assertEquals(d.checks[3].direction, "below");
  // This year set the line of the next one, not its own.
  assertEquals(d.nextLines[0].next, 2.3);
  assertEquals(d.checks[0].threshold, 1.5);
});

Deno.test("EPS bridge omits 'other' when the steps already add up", () => {
  const facts: AnnualFacts[] = [
    {
      fiscal_year: 2024,
      period_end: "2024-12-31",
      revenue: 1000,
      operating_income: 200,
      pretax_income: 200,
      income_tax: 40,
      net_income: 160,
      shares_diluted: 100,
      eps_diluted: 1.6,
    },
    {
      fiscal_year: 2025,
      period_end: "2025-12-31",
      revenue: 1100,
      operating_income: 242,
      pretax_income: 242,
      income_tax: 48.4,
      net_income: 193.6,
      shares_diluted: 80,
      eps_diluted: 2.42,
    },
  ];
  const d = derive(facts);
  assertShape(d);
  const br = d.epsBridge;
  assert(br);
  assertEquals(br.steps.map((s) => s.key), ["sales", "margin", "tax", "shares"]);
  assertEquals(br.steps.map((s) => s.value), [0.16, 0.18, 0, 0.48]);
  assertAlmostEquals(bridgeSum(d), 0.82, 1e-9);
});

Deno.test("EPS bridge labels follow the sign and still sum exactly", () => {
  const facts: AnnualFacts[] = [
    {
      fiscal_year: 2024,
      period_end: "2024-12-31",
      revenue: 1000,
      operating_income: 200,
      pretax_income: 210,
      income_tax: 30,
      net_income: 180,
      shares_diluted: 100,
      eps_diluted: 1.8,
    },
    {
      fiscal_year: 2025,
      period_end: "2025-12-31",
      revenue: 900,
      operating_income: 150,
      pretax_income: 140,
      income_tax: 35,
      net_income: 105,
      shares_diluted: 110,
      eps_diluted: 0.95,
    },
  ];
  const d = derive(facts);
  const br = d.epsBridge;
  assert(br);
  const labels = Object.fromEntries(br.steps.map((s) => [s.key, s.label]));
  assertEquals(labels.sales, "Lower sales");
  assertEquals(labels.margin, "Narrower margin");
  assertEquals(labels.tax, "Higher tax rate");
  assertEquals(labels.shares, "More shares");
  assertAlmostEquals(bridgeSum(d), 0.95 - 1.8, 1e-9);
});

Deno.test("sparse two-year data", () => {
  const facts: AnnualFacts[] = [
    { fiscal_year: 2024, period_end: "2024-06-30", revenue: 50e6, net_income: 2e6, shares_basic: 10e6 },
    {
      fiscal_year: 2025,
      period_end: "2025-06-30",
      revenue: 60e6,
      net_income: 3e6,
      shares_basic: 10.5e6,
      operating_income: 6e6,
      cash: 8e6,
      debt_total: 2e6,
    },
  ];
  const d = derive(facts);
  assertShape(d);
  assertAlmostEquals(d.growth.revenueYoY as number, 20, 1e-9);
  assertAlmostEquals(d.growth.revenueCagrAll as number, 20, 1e-9);
  assertEquals(d.growth.revenueCagr5, null);
  assertEquals(d.growth.fcfCagr5, null);
  assertEquals(d.cashReturn5, { fcf: null, buybacks: null, dividends: null, ratio: null });
  assertEquals(d.netCash, [null, 6e6]);
  assertEquals(d.scorecard.find((s) => s.key === "health")?.score, 10);
  assertEquals(d.scorecard.find((s) => s.key === "profitability")?.score, 2.9); // 10% margin
  assertEquals(d.scorecard.find((s) => s.key === "growth")?.score, 10); // 20% a year, capped
  // One year of growth is no usual year: the line is zero, and no next one is told. The margin has one (10 - 3).
  assertEquals(d.checks[0].threshold, 0);
  assertEquals(d.nextLines.map((line) => [line.key, line.next]), [["op_margin", 7]]);
  assertEquals(d.checks[0].passes, true);
  // No earlier operating margin: the margin line cannot be set, so the check is not counted.
  assertEquals(d.checks[1].passes, null);
  assertEquals(d.checks[1].current, null);
  assertEquals(d.checks[2].passes, null);
  assertAlmostEquals(d.checks[3].current as number, 5, 1e-9);
  assertEquals(d.checks[3].passes, false);
});

Deno.test("loss-maker with negative free cash flow keeps its lines at zero", () => {
  const facts: AnnualFacts[] = [2020, 2021, 2022, 2023, 2024, 2025].map((y, i) => ({
    fiscal_year: y,
    period_end: `${y}-12-31`,
    revenue: (100 + 20 * i) * 1e6,
    gross_profit: (30 + 5 * i) * 1e6,
    operating_income: (-40 + 2 * i) * 1e6,
    pretax_income: (-42 + 2 * i) * 1e6,
    income_tax: 0,
    net_income: (-42 + 2 * i) * 1e6,
    operating_cash_flow: (-30 + i) * 1e6,
    capex: 10e6,
    cash: 200e6 - 40e6 * i,
    debt_total: 150e6,
    shares_basic: (50 + 5 * i) * 1e6,
  }));
  const d = derive(facts);
  assertShape(d);
  assertEquals(d.fcf[5], -35e6);
  assertEquals(d.growth.fcfCagr5, null);
  assertEquals(d.growth.fcfYoY, null);
  assertEquals(d.growth.netIncomeYoY, null);
  assertEquals(d.epsBridge, null); // prior pretax loss
  assertEquals(d.fcfToNetIncomeAll.ratio, null);
  assertEquals(d.cashReturn5.ratio, null);
  assertEquals(d.scorecard.find((s) => s.key === "profitability")?.score, 0);
  assertEquals(d.scorecard.find((s) => s.key === "health")?.score, 0); // net debt, negative FCF
  assertEquals(d.checks[2].passes, null);
  assertEquals(d.checks[3].passes, false); // shares rose 9%
  // Not reported, so not shown: never profit over shares (Berkshire Hathaway, Clearway).
  assertEquals(d.eps[0], null);
});

Deno.test("health band scales net debt in years of free cash flow", () => {
  const facts: AnnualFacts[] = [{
    fiscal_year: 2025,
    period_end: "2025-12-31",
    operating_cash_flow: 120,
    capex: 20,
    cash: 50,
    debt_total: 250,
  }];
  const d = derive(facts);
  assertEquals(d.scorecard.find((s) => s.key === "health")?.score, 5); // 2 years of FCF
  assert(d.scorecard[2].basis.includes("2.0 years"));
});

Deno.test("missing fields everywhere: nulls, never a throw", () => {
  const facts: AnnualFacts[] = [2021, 2022, 2023, 2024, 2025].map((y) => ({
    fiscal_year: y,
    period_end: `${y}-12-31`,
  }));
  const d = derive(facts);
  assertShape(d);
  for (
    const a of [
      d.revenue,
      d.netIncome,
      d.fcf,
      d.ocf,
      d.eps,
      d.shares,
      d.grossMargin,
      d.opMargin,
      d.netMargin,
      d.fcfMargin,
      d.cash,
      d.debt,
      d.netCash,
      d.buybacks,
      d.dividends,
      d.taxRate,
    ]
  ) assert(a.every((v) => v === null));
  assertEquals(Object.values(d.growth).every((v) => v === null), true);
  assertEquals(d.sharesChange1y, null);
  assertEquals(d.sharesChangeAll, null);
  assertEquals(d.marginChange1y, { gross: null, op: null });
  assertEquals(d.cashReturn5, { fcf: null, buybacks: null, dividends: null, ratio: null });
  assertEquals(d.fcfToNetIncomeAll, { fcf: null, netIncome: null, ratio: null });
  assertEquals(d.epsBridge, null);
  assert(d.scorecard.every((s) => s.score === null));
  assert(d.checks.every((c) => c.passes === null && c.current === null));
  assertEquals(d.checks[0].threshold, 0);
});

Deno.test("empty, unsorted, duplicated and junk input", () => {
  const empty = derive([]);
  assertShape(empty);
  assertEquals(empty.years, []);
  assertEquals(empty.prior, null);
  const junk = derive(null as unknown as AnnualFacts[]);
  assertEquals(junk.years, []);

  const d = derive([
    { fiscal_year: 2025, period_end: "2025-12-31", revenue: 120 },
    { fiscal_year: 2023, period_end: "2023-12-31", revenue: 100 },
    { fiscal_year: 2024, period_end: "2024-12-31", revenue: 90 },
    { fiscal_year: 2024, period_end: "2024-12-31", revenue: 110 },
    { fiscal_year: "x", period_end: "" } as unknown as AnnualFacts,
    { fiscal_year: 2022, period_end: "2022-12-31", revenue: NaN },
  ]);
  assertEquals(d.years, [2022, 2023, 2024, 2025]);
  assertEquals(d.revenue, [null, 100, 110, 120]);
  assertAlmostEquals(d.growth.revenueCagrAll as number, (Math.pow(1.2, 1 / 2) - 1) * 100, 1e-9);
  assertEquals(d.scorecard[1].basis.includes("from FY2023 to FY2025"), true);
});

Deno.test("cagr only between positive endpoints", () => {
  assertAlmostEquals(cagr(100, 121, 2) as number, 10, 1e-9);
  assertEquals(cagr(-100, 121, 2), null);
  assertEquals(cagr(100, -121, 2), null);
  assertEquals(cagr(0, 121, 2), null);
  assertEquals(cagr(100, 121, 0), null);
  assertEquals(cagr(null, 121, 2), null);
});

Deno.test("scorecard bands clamp to 0 and 10", () => {
  const d = derive([
    { fiscal_year: 2015, period_end: "2015-12-31", revenue: 1000 },
    { fiscal_year: 2025, period_end: "2025-12-31", revenue: 300, operating_income: 200 },
  ]);
  assertEquals(d.scorecard[0].score, 10); // 66.7% margin
  assertEquals(d.scorecard[1].score, 0); // about -11% a year
  assert(d.scorecard[1].basis.includes("−"));
});

Deno.test("operating margin line comes from the years before the latest, so it can trip", () => {
  const row = (y: number, op: number): AnnualFacts => ({
    fiscal_year: y,
    period_end: `${y}-12-31`,
    revenue: 100,
    operating_income: op,
  });
  const d = derive([row(2021, 30), row(2022, 32), row(2023, 34), row(2024, 34), row(2025, 25)]);
  const c = d.checks[1];
  assertEquals(c.threshold, 30); // a usual year of FY2021 to FY2024 has 33, minus 3
  assertEquals(c.current, 25);
  assertEquals(c.passes, false);
  assert(c.why.includes("FY2021 to FY2024"));
  // A missing buyback year means the five-year sum and the payout ratio are not disclosed.
  const e = derive([2021, 2022, 2023, 2024, 2025].map((y) => ({
    fiscal_year: y,
    period_end: `${y}-12-31`,
    revenue: 100,
    operating_cash_flow: 20,
    capex: 5,
    dividends: 3,
    buybacks: y === 2023 ? undefined : 4,
  })));
  assertEquals(e.cashReturn5.buybacks, null);
  assertEquals(e.cashReturn5.dividends, 15);
  assertEquals(e.cashReturn5.ratio, null);
});

Deno.test("a skipped fiscal year gives no one-year change, no EPS bridge", () => {
  // FY2020, FY2022, FY2025: the row before FY2025 is FY2022, which is not "the year before".
  const row = (y: number, rev: number): AnnualFacts => ({
    fiscal_year: y,
    period_end: `${y}-12-31`,
    revenue: rev * B,
    gross_profit: rev * 0.4 * B,
    operating_income: rev * 0.2 * B,
    pretax_income: rev * 0.2 * B,
    income_tax: rev * 0.04 * B,
    net_income: rev * 0.16 * B,
    eps_diluted: rev * 0.016,
    operating_cash_flow: rev * 0.25 * B,
    capex: rev * 0.05 * B,
    cash: 50 * B,
    debt_total: 10 * B,
    shares_outstanding: (12 - y + 2020) * B,
    shares_diluted: (12 - y + 2020) * B,
  });
  const d = derive([row(2020, 100), row(2022, 200), row(2025, 300)]);
  assertShape(d);
  assertEquals(d.years, [2020, 2022, 2025]);
  assertEquals(d.prior, null);
  assertEquals(d.priorIndex, null);
  assertEquals(d.growth.revenueYoY, null); // not 50% "on the year"
  assertEquals(d.growth.netIncomeYoY, null);
  assertEquals(d.growth.epsYoY, null);
  assertEquals(d.growth.fcfYoY, null);
  assertEquals(d.sharesChange1y, null);
  assertEquals(d.marginChange1y, { gross: null, op: null });
  assertEquals(d.epsBridge, null);
  const sales = d.checks.find((c) => c.key === "revenue_growth");
  assertEquals(sales?.current, null);
  assertEquals(sales?.passes, null);
  assert(sales?.why.startsWith("This needs sales for FY2025 and the fiscal year before it."));
  assertEquals(d.checks.find((c) => c.key === "share_count")?.passes, null);
  // Multi-year figures still use the real distance in years.
  assertAlmostEquals(d.growth.revenueCagrAll as number, (Math.pow(3, 1 / 5) - 1) * 100, 1e-9);
  // The margin line averages only years within five of the latest.
  const op = d.checks.find((c) => c.key === "op_margin");
  assert(op?.why.includes("FY2020 to FY2022"));

  // With the year before on record, the same history gives the one-year change and the bridge again.
  const e = derive([row(2020, 100), row(2022, 200), row(2024, 250), row(2025, 300)]);
  assertEquals(e.prior?.fiscal_year, 2024);
  assertEquals(e.priorIndex, 2);
  assertAlmostEquals(e.growth.revenueYoY as number, 20, 1e-9);
  assert(e.epsBridge);
});

// ---------------------------------------------------------------- stock splits

/** A flat year: sales 1000, net profit `ni`, `shares` diluted and outstanding, EPS as reported. */
function shareRow(y: number, shares: number, ni = 160): AnnualFacts {
  return {
    fiscal_year: y,
    period_end: `${y}-12-31`,
    revenue: 1000,
    operating_income: 200,
    pretax_income: 200,
    income_tax: 40,
    net_income: ni,
    eps_diluted: ni / shares,
    shares_diluted: shares,
    shares_outstanding: shares,
  };
}

Deno.test("clean split ratios: within 3%, 3-for-2 or more either way", () => {
  assertEquals(cleanSplitRatio(2.05), 2);
  assertEquals(cleanSplitRatio(0.335), 1 / 3);
  assertEquals(cleanSplitRatio(1.5), 1.5);
  assertEquals(cleanSplitRatio(1.3), null);
  assertEquals(cleanSplitRatio(1.1), null);
  assertEquals(cleanSplitRatio(0), null);
});

Deno.test("a split between adjacent years is found and earlier years are rescaled to the latest basis", () => {
  const d = derive([shareRow(2022, 80), shareRow(2023, 80), shareRow(2024, 320), shareRow(2025, 320)]);
  assertEquals(d.splits, [{ ratio: 4, fiscalYear: 2024, source: "detected" }]);
  assertEquals(d.shares, [320, 320, 320, 320]);
  assertEquals(d.eps, [0.5, 0.5, 0.5, 0.5]);
  assertEquals(d.sharesChangeAll, 0);
  assertEquals(d.growth.epsCagrAll, 0);
  // A reverse split the same way.
  const r = derive([shareRow(2024, 1000), shareRow(2025, 100)]);
  assertEquals(r.splits, [{ ratio: 0.1, fiscalYear: 2025, source: "detected" }]);
  assertEquals(r.sharesChange1y, 0);
  assertEquals(r.checks.find((c) => c.key === "share_count")?.passes, true);
});

Deno.test("no split: a 30% issue, a merger paid in shares, a skipped year, or a share count EPS does not follow", () => {
  const issue = derive([shareRow(2024, 100), shareRow(2025, 130)]);
  assertEquals(issue.splits, []);
  assertAlmostEquals(issue.sharesChange1y as number, 30, 1e-9);
  assertEquals(issue.checks.find((c) => c.key === "share_count")?.passes, false);
  // Shares and profit both doubled, and equity grew by the business bought with the new shares: a real issue.
  const merger = derive([{ ...shareRow(2024, 100, 160), equity: 1000 }, {
    ...shareRow(2025, 200, 320),
    equity: 4500,
  }]);
  assertEquals(merger.splits, []);
  assertAlmostEquals(merger.sharesChange1y as number, 100, 1e-9);
  // FY2023 then FY2025: not adjacent.
  assertEquals(derive([shareRow(2023, 80), shareRow(2025, 160)]).splits, []);
  // The share count doubled but reported EPS stayed level against flat profit: the figures disagree.
  const odd = derive([shareRow(2024, 100), { ...shareRow(2025, 200), eps_diluted: 1.6 }]);
  assertEquals(odd.splits, []);
});

Deno.test("splits the pack lists are trusted: rows are not rescaled again and nothing is re-detected", () => {
  const listed = [{
    ratio: 4,
    effective_fiscal_year: 2024,
    evidence: "restatement" as const,
    concept: "us-gaap:WeightedAverageNumberOfDilutedSharesOutstanding",
  }];
  const rows = [shareRow(2023, 320), shareRow(2024, 320), shareRow(2025, 320)];
  const d = derive(rows, listed);
  assertEquals(d.splits, [{ ratio: 4, fiscalYear: 2024, source: "pack" }]);
  assertEquals(d.shares, [320, 320, 320]);
  // A step in rows of a pack that lists splits is left as it is.
  const e = derive([shareRow(2023, 80), shareRow(2024, 160), shareRow(2025, 160)], listed);
  assertEquals(e.shares, [80, 160, 160]);
  assertEquals(e.splits.map((x) => x.source), ["pack"]);
  // A listed split outside the rows is no note.
  assertEquals(derive(rows, [{ ...listed[0], effective_fiscal_year: 2023 }]).splits, []);
});

Deno.test("the EPS bridge across a split shows no share step", () => {
  const d = derive([shareRow(2024, 80), shareRow(2025, 320)]);
  assert(d.epsBridge);
  assertEquals(d.epsBridge.from, 0.5);
  assertEquals(d.epsBridge.to, 0.5);
  assertEquals(d.epsBridge.steps.find((x) => x.key === "shares")?.value, 0);
  assertAlmostEquals(bridgeSum(d), 0, 1e-9);
});

Deno.test("a split after a strong year is still a split: profit growth does not hide it", () => {
  // 2-for-1 with profit up 50%: EPS 2.00 to 1.50, shares 100 to 200. EPS times shares matches profit.
  const strong = (y: number, shares: number, ni: number, equity?: number): AnnualFacts => ({
    ...shareRow(y, shares, ni),
    ...(equity === undefined ? {} : { equity }),
  });
  for (
    const rows of [
      [strong(2024, 100, 200), strong(2025, 200, 300)],
      [strong(2024, 100, 200, 2000), strong(2025, 200, 300, 2300)],
      [strong(2024, 100, 200), strong(2025, 300, 290)],
    ]
  ) {
    const d = derive(rows);
    assertEquals(d.splits.length, 1);
    assertAlmostEquals(d.sharesChange1y as number, 0, 1e-9);
    assertEquals(d.checks.find((c) => c.key === "share_count")?.passes, true);
    assert(d.epsBridge);
    assertEquals(d.epsBridge.steps.find((x) => x.key === "shares")?.value, 0);
  }
});

Deno.test("shares sold for cash are no split even when the count lands on a clean ratio", () => {
  // A lossmaker doubles its share count in an offering: equity rises by the cash raised, not by profit.
  const loss = (y: number, shares: number, ni: number, equity: number): AnnualFacts => ({
    ...shareRow(y, shares, ni),
    equity,
  });
  const d = derive([loss(2024, 100, -50, 500), loss(2025, 205, -55, 970)]);
  assertEquals(d.splits, []);
  assertAlmostEquals(d.sharesChange1y as number, 105, 1e-9);
  assertEquals(d.checks.find((c) => c.key === "share_count")?.passes, false);
  // An issue during the year: the year-end count doubled, the weighted count rose by half.
  const midYear = derive([shareRow(2024, 100), { ...shareRow(2025, 150), shares_outstanding: 200 }]);
  assertEquals(midYear.splits, []);
});

Deno.test("the EPS bridge names the share step for what the count did, also at a loss", () => {
  const row = (y: number, shares: number, ni: number): AnnualFacts => ({
    fiscal_year: y,
    period_end: `${y}-12-31`,
    revenue: 1000,
    operating_income: 100,
    pretax_income: 100,
    income_tax: 20,
    net_income: ni,
    eps_diluted: ni / shares,
    shares_diluted: shares,
  });
  const loss = derive([row(2024, 100, -50), row(2025, 110, -55)]);
  assert(loss.epsBridge);
  const step = loss.epsBridge.steps.find((x) => x.key === "shares");
  assert(step && step.value > 0);
  assertEquals(step.label, "More shares");
  const profit = derive([row(2024, 100, 50), row(2025, 110, 55)]);
  assertEquals(profit.epsBridge?.steps.find((x) => x.key === "shares")?.label, "More shares");
  const buyback = derive([row(2024, 110, -50), row(2025, 100, -55)]);
  assertEquals(buyback.epsBridge?.steps.find((x) => x.key === "shares")?.label, "Fewer shares");
});

Deno.test("growth rests only on years whose sales are counted like the latest one's", () => {
  // Becton Dickinson: without a part it sold, given back to fiscal 2024.
  const rows = appleLike().map((row) => row.fiscal_year < 2023 ? { ...row, recounted_since: 1 } : row);
  const all = derive(appleLike()).growth, d = derive(rows);
  assertEquals(d.revenue, derive(appleLike()).revenue);
  assertEquals(d.alike.revenue.slice(0, 8), Array(8).fill(null));
  assertEquals([d.growth.revenueCagr5, d.growth.fcfCagr5], [null, null]);
  assert(all.revenueCagr5 !== null);
  assertEquals(d.growth.revenueCagrAll, cagr(383.3 * B, 416.2 * B, 2));
  assertEquals(d.growth.revenueYoY, all.revenueYoY);
  assertEquals(d.growth.epsCagrAll, all.epsCagrAll);
  assert(d.scorecard.find((s) => s.key === "growth")!.basis.includes("from FY2023 to FY2025"));

  // Counted anew in the latest year alone: no growth at all, and no bridge.
  const last = derive(
    appleLike().map((row) => row.fiscal_year < 2025 ? { ...row, recounted_since: 1 } : row),
  );
  assertEquals(
    [last.growth.revenueYoY, last.growth.revenueCagrAll, last.marginChange1y.op, last.epsBridge],
    [null, null, null, null],
  );
});

Deno.test("the bridge says 'on average' when the count at the end of the year went the other way", () => {
  const row = (
    fiscal_year: number,
    eps_diluted: number,
    shares_diluted: number,
    shares_outstanding: number,
  ) => ({
    fiscal_year,
    period_end: `${fiscal_year}-12-31`,
    revenue: 1e9,
    operating_income: 2e8,
    pretax_income: 2e8,
    income_tax: 4e7,
    net_income: 1.6e8,
    eps_diluted,
    shares_diluted,
    shares_outstanding,
  });
  const label = (end: number) =>
    derive([row(2024, 1.6, 100e6, 100e6), row(2025, 1.68, 95e6, end)]).epsBridge?.steps
      .find((one) => one.key === "shares")?.label;
  assertEquals(label(104e6), "Fewer shares on average");
  assertEquals(label(94e6), "Fewer shares");
});

Deno.test("the page follows one kind of share count, and no count from before a long gap", () => {
  const shares = (counts: Array<[number | undefined, number | undefined]>) =>
    derive(counts.map(([shares_outstanding, shares_diluted], i) => ({
      fiscal_year: 2016 + i,
      period_end: `${2016 + i}-12-31`,
      shares_outstanding,
      shares_diluted,
    }))).shares;
  // Bunge: an average of 152 beside a count of 143 is no fall. The averages are followed: a report prints two of them.
  assertEquals(shares([[undefined, 152e6], [undefined, 153e6], [143e6, 151e6], [134e6, 142e6]]), [
    152e6,
    153e6,
    151e6,
    142e6,
  ]);
  assertEquals(shares([[143e6, 151e6], [134e6, 142e6], [undefined, 140e6]]), [151e6, 142e6, 140e6]);
  // One year missing is a gap in the file, two are another time (Bloom Energy).
  assertEquals(shares([[1, 90e6], [1, undefined], [1, 95e6], [1, 96e6]]), [90e6, null, 95e6, 96e6]);
  assertEquals(shares([[1, 10e6], [1, undefined], [1, undefined], [1, 225e6], [1, 230e6]]), [
    null,
    null,
    null,
    225e6,
    230e6,
  ]);
  // Only counts from the covers: each is of another report, so they are not put side by side.
  assertEquals(shares([[90e6, undefined], [95e6, undefined], [140e6, undefined]]), [null, null, 140e6]);
  // The shares that were there come first: the other average jumps when a loss turns into a profit.
  const basic = derive([[100e6, 100e6], [101e6, 109e6]].map(([shares_basic, shares_diluted], i) => ({
    fiscal_year: 2024 + i,
    period_end: `${2024 + i}-12-31`,
    shares_basic,
    shares_diluted,
  })));
  assertEquals(basic.shares, [100e6, 101e6]);
  assertAlmostEquals(basic.sharesChange1y as number, 1, 1e-9);
});
