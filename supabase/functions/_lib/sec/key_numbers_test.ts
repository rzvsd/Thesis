import { assertEquals } from "jsr:@std/assert@1.0.13";
import { keyNumbersFrom } from "./key_numbers.ts";

const R24 = { accn: "a-24", form: "10-K", filed: "2024-11-01", fy: 2024 };
const R25 = { accn: "a-25", form: "10-K", filed: "2025-10-31", fy: 2025 };
const Q1 = { accn: "q-26", form: "10-Q", filed: "2026-01-30", fy: 2026 };
const Y23 = { start: "2022-09-25", end: "2023-09-30" };
const Y24 = { start: "2023-10-01", end: "2024-09-28" };
const Y25 = { start: "2024-09-29", end: "2025-09-27" };
const usd = (...facts: unknown[]) => ({ units: { USD: facts } });
const file = (gaap: Record<string, unknown>, other: Record<string, unknown> = {}) => ({
  facts: { "us-gaap": gaap, ...other },
});

Deno.test("values belong to their period, a later filing corrects an earlier one, gaps are null", () => {
  const n = keyNumbersFrom(file({
    // The company moved to another revenue concept and restated 2024 in its 2025 report.
    Revenues: usd({ ...Y23, ...R24, val: 80 }, { ...Y24, ...R24, val: 100 }),
    RevenueFromContractWithCustomerExcludingAssessedTax: usd(
      { ...Y24, ...R25, val: 101 },
      { ...Y25, ...R25, val: 120 },
      { start: "2025-06-29", end: "2025-09-27", ...R25, val: 33 },
    ),
    NetIncomeLoss: usd({ ...Y24, ...R24, val: 20 }, { ...Y25, ...R25, val: 25 }),
    NetCashProvidedByUsedInOperatingActivities: usd({ ...Y25, ...R25, val: 30 }),
    PaymentsToAcquirePropertyPlantAndEquipment: usd({ ...Y25, ...R25, val: 8 }),
    Assets: usd({ end: Y25.end, ...R25, val: 500 }),
  }))!;
  assertEquals(n.currency, "USD");
  assertEquals(n.years.map((y) => [y.fiscal_year, y.revenue, y.net_income]), [
    [2023, 80, null],
    [2024, 101, 20],
    [2025, 120, 25],
  ]);
  const last = n.years[2];
  assertEquals([last.free_cash_flow, last.total_assets, last.cash], [22, 500, null]);
  assertEquals(n.quarter, null);
});

Deno.test("earnings per share: only years in the newest report, so a split is not read as a fall", () => {
  const eps = (...facts: unknown[]) => ({ units: { "USD/shares": facts } });
  const n = keyNumbersFrom(file({
    NetIncomeLoss: usd({ ...Y23, ...R24, val: 1 }, { ...Y24, ...R25, val: 2 }, { ...Y25, ...R25, val: 3 }),
    // Four for one split in 2025: the 2024 report still says 8.00 and 6.00.
    EarningsPerShareDiluted: eps(
      { ...Y23, ...R24, val: 6 },
      { ...Y24, ...R24, val: 8 },
      { ...Y24, ...R25, val: 2 },
      { ...Y25, ...R25, val: 2.5 },
    ),
  }))!;
  assertEquals(n.years.map((y) => y.eps_diluted), [null, 2, 2.5]);
});

Deno.test("earnings per share of what the company goes on with count only when nothing was sold off", () => {
  const perShare = (sold: number) =>
    keyNumbersFrom(file({
      NetIncomeLoss: usd({ ...Y25, ...R25, val: 30 }),
      IncomeLossFromDiscontinuedOperationsNetOfTax: usd({ ...Y25, ...R25, val: sold }),
      IncomeLossFromContinuingOperationsPerDilutedShare: {
        units: { "USD/shares": [{ ...Y25, ...R25, val: (30 - sold) / 10 }] },
      },
      WeightedAverageNumberOfDilutedSharesOutstanding: { units: { shares: [{ ...Y25, ...R25, val: 10 }] } },
    }))!.years[0].eps_diluted;
  assertEquals([perShare(0), perShare(6)], [3, null]);
});

Deno.test("the profit is without the part of others, in the year and in the newest quarter", () => {
  const now = { start: "2025-09-28", end: "2025-12-27", ...Q1 };
  const n = keyNumbersFrom(file({
    Revenues: usd({ ...Y25, ...R25, val: 120 }, { ...now, val: 40 }),
    ProfitLoss: usd({ ...Y25, ...R25, val: 30 }, { ...now, val: 9 }),
    NetIncomeLossAttributableToNoncontrollingInterest: usd({ ...Y25, ...R25, val: 3 }, { ...now, val: 1 }),
  }))!;
  assertEquals([n.years[0].net_income, n.quarter!.net_income], [27, 8]);
});

Deno.test("newest quarter comes with the same quarter a year ago, never a nine-month figure", () => {
  const n = keyNumbersFrom(file({
    Revenues: usd(
      { ...Y25, ...R25, val: 120 },
      { start: "2025-09-28", end: "2025-12-27", ...Q1, val: 40 },
      { start: "2024-09-29", end: "2024-12-28", ...Q1, val: 35 },
      { start: "2025-03-30", end: "2025-12-27", ...Q1, val: 99 },
    ),
  }))!;
  assertEquals(n.quarter, {
    period_end: "2025-12-27",
    revenue: 40,
    revenue_year_ago: 35,
    net_income: null,
    net_income_year_ago: null,
  });
});

Deno.test("a foreign company is read in its own currency, not in a one-year dollar translation", () => {
  const f25 = { ...R25, form: "20-F" };
  const n = keyNumbersFrom({
    facts: {
      "ifrs-full": {
        Revenue: {
          units: {
            USD: [{ ...Y25, ...f25, val: 130 }],
            EUR: [{ ...Y24, ...f25, val: 110 }, { ...Y25, ...f25, val: 120 }],
          },
        },
      },
    },
  })!;
  assertEquals([n.currency, n.years.map((y) => y.revenue)], ["EUR", [110, 120]]);
});

Deno.test("no numbers, or not the file we expect: null", () => {
  for (
    const bad of [
      null,
      {},
      { facts: {} },
      { facts: { dei: {} } },
      file({ Revenues: { units: { USD: "x" } } }),
    ]
  ) {
    assertEquals(keyNumbersFrom(bad), null);
  }
});

Deno.test("sales: the total of a utility or a broker, and never only a bank's fees, in the year and the quarter", () => {
  const NOW = { start: "2025-09-28", end: "2025-12-27", ...Q1 };
  const AGO = { start: "2024-09-29", end: "2024-12-28", ...Q1 };
  const sales = (tags: Record<string, [year: number, now: number, ago: number]>) => {
    const n = keyNumbersFrom(file({
      NetIncomeLoss: usd({ ...Y25, ...R25, val: 5 }, { ...NOW, val: 1 }, { ...AGO, val: 1 }),
      ...Object.fromEntries(
        Object.entries(tags).map(([tag, [year, now, ago]]) => [
          tag,
          usd({ ...Y25, ...R25, val: year }, { ...NOW, val: now }, { ...AGO, val: ago }),
        ]),
      ),
    }))!;
    return [n.years[0].revenue, n.quarter!.revenue, n.quarter!.revenue_year_ago];
  };
  const CONTRACTS = "RevenueFromContractWithCustomerExcludingAssessedTax";
  // American Express for 2025 and its autumn quarter, in millions.
  assertEquals(
    sales({ [CONTRACTS]: [41304, 11232, 10415], RevenuesNetOfInterestExpense: [72229, 20062, 18426] }),
    [72229, 20062, 18426],
  );
  assertEquals(
    sales({ [CONTRACTS]: [136, 34, 33], InterestAndDividendIncomeOperating: [4693, 1200, 1150] }),
    [
      null,
      null,
      null,
    ],
  );
});

Deno.test("profit: a company's own part, in the year and the quarter", () => {
  // Simon Property for 2025 and its summer quarter, in millions. It never uses the name NetIncomeLoss.
  const NOW = { start: "2025-09-28", end: "2025-12-27", ...Q1 };
  const AGO = { start: "2024-09-29", end: "2024-12-28", ...Q1 };
  const tag = (year: number, now: number, ago: number) =>
    usd({ ...Y25, ...R25, val: year }, { ...NOW, val: now }, { ...AGO, val: ago });
  const n = keyNumbersFrom(file({
    Revenues: tag(6365, 1799, 1602),
    ProfitLoss: tag(5364, 565, 703),
    NetIncomeLossAttributableToNoncontrollingInterest: tag(737, 65, 96),
    NetIncomeLossAvailableToCommonStockholdersBasic: tag(4624, 499, 606),
  }))!;
  assertEquals([n.years[0].net_income, n.quarter!.net_income, n.quarter!.net_income_year_ago], [
    4624,
    499,
    606,
  ]);
});
