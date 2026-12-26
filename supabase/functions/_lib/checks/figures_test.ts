import { assertEquals } from "jsr:@std/assert@1.0.13";
import { historyFrom } from "../sec/history.ts";
import { calendarQuarters, CONTRACTS, factsFile, reportsOf, type TestFact } from "../sec/sales_testdata.ts";
import { checkFiguresFrom } from "./figures.ts";
import { AAPL, ASML, UNH } from "./figures_testdata.ts";
import type { Metric } from "./metrics.ts";

const figures = (file: unknown) => checkFiguresFrom(file, historyFrom(file));
// value, basis, the one before
const read = (file: unknown) =>
  Object.fromEntries(
    (figures(file)?.metrics ?? []).map((m) => [m.metric, [m.value, m.basis, m.previous_value]]),
  );
const none = [null, null, null];

// Twelve quarters from 2024; the newest is the fourth quarter of 2026 unless cut.
const quarters = (values: number[]) => reportsOf(calendarQuarters(2024, values));
const twelve = (of: (i: number) => number) => Array.from({ length: 12 }, (_, i) => of(i));
// As cash flow is reported: only the year so far, never a quarter on its own after the first.
const soFar = (facts: TestFact[]) => facts.filter((f) => f.start.endsWith("-01-01"));
const until = (facts: TestFact[], day: string) => facts.filter((f) => f.filed <= day);

Deno.test("figures, Apple's real numbers: the fourth quarter is the year minus nine months", () => {
  const f = figures(AAPL)!;
  assertEquals([f.currency, f.period_end, f.filed], ["USD", "2026-09-26", "2026-11-03"]);
  assertEquals(read(AAPL), {
    sales_growth: [11.7, "quarter", 16.4],
    profit_growth: [11.8, "quarter", 27.1],
    gross_margin: [47.9, "quarter", 50.1],
    operating_margin: [31.1, "quarter", 32.6],
    net_margin: [26.8, "quarter", 27.2],
    // 145,097 - 9,041, as its yearly report says.
    free_cash_flow: [136056, "twelve_months", 136683],
  });
  assertEquals(f.metrics[0].previous_period_end, "2026-06-27");
});

Deno.test("figures, UnitedHealth's real numbers: the cost of what it sells is not its whole cost", () => {
  const got = read(UNH);
  // Sales of 112,694 minus a cost of 13,707 would be a gross margin of 88%.
  assertEquals(got.gross_margin, none);
  // 6,563 and 4,110 of 112,694.
  assertEquals([got.operating_margin[0], got.net_margin[0]], [5.8, 3.6]);
});

Deno.test("figures, ASML's real numbers: a company with only yearly reports", () => {
  const f = figures(ASML)!;
  assertEquals([f.currency, f.period_end], ["EUR", "2025-12-31"]);
  assertEquals(read(ASML), {
    sales_growth: [15.6, "year", 2.6],
    profit_growth: [26.9, "year", -3.4],
    gross_margin: [52.8, "year", 51.3],
    operating_margin: [34.6, "year", 31.9],
    net_margin: [29.4, "year", 26.8],
    free_cash_flow: [11085, "year", 9099],
  });
});

Deno.test("figures: free cash flow of the last twelve months, from reports that give the year so far", () => {
  const cash = soFar(quarters(twelve((i) => (i + 1) * 10e6)));
  const spent = soFar(quarters(twelve(() => 4e6)));
  const file = (day: string) =>
    factsFile({
      NetIncomeLoss: until(quarters(twelve(() => 1e6)), day),
      NetCashProvidedByUsedInOperatingActivities: until(cash, day),
      PaymentsToAcquirePropertyPlantAndEquipment: until(spent, day),
    });
  // To September 2026: quarters 8 to 11 give 80 + 90 + 100 + 110, minus 16. One quarter earlier: 340 - 16.
  assertEquals(read(file("2026-11-30")).free_cash_flow, [364, "twelve_months", 324]);
  assertEquals(read(file("2027-12-31")).free_cash_flow, [404, "twelve_months", 364]);

  // The new report counts the year before in another way: last year and this one do not add up.
  const changed = cash.map((f) =>
    f.accn.endsWith("2026-09-30") && f.end === "2025-09-30" ? { ...f, val: 90e6 } : f
  );
  const mixed = factsFile({
    NetIncomeLoss: until(quarters(twelve(() => 1e6)), "2026-11-30"),
    NetCashProvidedByUsedInOperatingActivities: until(changed, "2026-11-30"),
    PaymentsToAcquirePropertyPlantAndEquipment: until(spent, "2026-11-30"),
  });
  assertEquals(read(mixed).free_cash_flow, none);
});

Deno.test("figures: a loss, growth from a loss, and a number the company stopped giving", () => {
  const got = read(factsFile({
    Revenues: quarters(twelve(() => 200)),
    NetIncomeLoss: quarters(twelve((i) => i === 11 ? 30 : -20)),
    OperatingIncomeLoss: until(quarters(twelve(() => 50)), "2025-12-31"),
    CostOfRevenue: quarters(twelve(() => 80)),
  }));
  assertEquals(got.net_margin, [15, "quarter", -10]);
  assertEquals(got.profit_growth, none);
  assertEquals(got.operating_margin, none);
  assertEquals(got.gross_margin, [60, "quarter", 60]);
  assertEquals(got.sales_growth, [0, "quarter", 0]);
});

Deno.test("figures: a bank's fees are not its sales, so it has no margins", () => {
  const got = read(factsFile({
    [CONTRACTS]: quarters(twelve(() => 100)),
    InterestIncomeExpenseNet: quarters(twelve(() => 300)),
    NetIncomeLoss: quarters(twelve((i) => 100 + 10 * i)),
  }));
  const empty: Metric[] = [
    "sales_growth",
    "gross_margin",
    "operating_margin",
    "net_margin",
    "free_cash_flow",
  ];
  for (const metric of empty) assertEquals(got[metric], none, metric);
  assertEquals(got.profit_growth, [23.5, "quarter", 25]);
});

Deno.test("figures: nothing to read is no figures", () => {
  for (const file of [null, {}, { facts: {} }, factsFile({})]) assertEquals(figures(file), null);
});

Deno.test("figures: the rules of the yearly figures hold for a quarter too", () => {
  const each = (n: number) => soFar(quarters(twelve(() => n * 1e6)));
  const file = (tags: Record<string, number>) =>
    read(factsFile(Object.fromEntries(Object.entries(tags).map(([tag, n]) => [tag, each(n)]))));
  const pretax =
    "IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest";
  // MetLife: its sales less all its costs are the profit before tax, so the 1,826 is from a note.
  const metlife = {
    Revenues: 20_522,
    BenefitsLossesAndExpenses: 17_522,
    [pretax]: 3000,
    OperatingIncomeLoss: 1826,
  };
  assertEquals(file(metlife).operating_margin, none);
  assertEquals(file({ ...metlife, OperatingIncomeLoss: 3000 }).operating_margin[0], 14.6);
  // A fund of Blackstone: the "operating" profit leaves out most of the costs.
  assertEquals(
    file({ Revenues: 1792, CostsAndExpenses: 2448, OperatingIncomeLoss: 1466 }).operating_margin,
    none,
  );
  // Tenet: 960 of the profit belongs to other owners of its hospitals.
  const tenet = { Revenues: 5000, ProfitLoss: 2367, NetIncomeLossAttributableToNoncontrollingInterest: 960 };
  assertEquals(
    file({ ...tenet, NetIncomeLossAvailableToCommonStockholdersBasic: 1407 }).net_margin[0],
    28.1,
  );
  assertEquals(file(tenet).net_margin[0], 47.3);
  // More gross profit than sales.
  assertEquals(file({ Revenues: 29, GrossProfit: 46 }).gross_margin, none);
  // Eli Lilly names all it spends on plants "other"; EOG only a part.
  const cash = { NetIncomeLoss: 1, NetCashProvidedByUsedInOperatingActivities: 100 };
  const other = { ...cash, PaymentsToAcquireOtherPropertyPlantAndEquipment: 30 };
  assertEquals(file(other).free_cash_flow[0], 280);
  assertEquals(file({ ...other, PaymentsToAcquireOilAndGasPropertyAndEquipment: 40 }).free_cash_flow, none);
});
