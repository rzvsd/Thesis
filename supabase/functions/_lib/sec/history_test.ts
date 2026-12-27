import { assertEquals } from "jsr:@std/assert@1.0.13";
import { historyFrom } from "./history.ts";

const REPORT = { accn: "0000000042-26-000001", form: "10-K", filed: "2026-02-10", fy: 2025 };
const OLDER = { accn: "0000000042-25-000001", form: "10-K", filed: "2025-02-10", fy: 2024 };
const year = (y: number, val: number, report: object) => ({
  start: `${y}-01-01`,
  end: `${y}-12-31`,
  val,
  ...report,
});
const day = (y: number, val: number, report: object) => ({ end: `${y}-12-31`, val, ...report });
type Make = (y: number, val: number, report: object) => object;
const two = (make: Make, unit: string, now: number, before: number) => ({
  units: { [unit]: [make(2024, before, OLDER), make(2024, before, REPORT), make(2025, now, REPORT)] },
});

Deno.test("history: the Deep Dive's figures by year, margins in percent, cash with short-term investments", () => {
  const history = historyFrom({
    cik: 42,
    entityName: "Zed Inc",
    facts: {
      "us-gaap": {
        Revenues: two(year, "USD", 200, 160),
        GrossProfit: two(year, "USD", 90, 64),
        OperatingIncomeLoss: two(year, "USD", 25, 16),
        NetIncomeLoss: two(year, "USD", 20, 12),
        NetCashProvidedByUsedInOperatingActivities: two(year, "USD", 30, 20),
        PaymentsToAcquirePropertyPlantAndEquipment: two(year, "USD", 10, 25),
        CashAndCashEquivalentsAtCarryingValue: two(day, "USD", 40, 30),
        ShortTermInvestments: two(day, "USD", 5, 5),
        WeightedAverageNumberOfDilutedSharesOutstanding: two(year, "shares", 9, 10),
      },
    },
  });
  assertEquals(history?.currency, "USD");
  assertEquals(history?.years.map((y) => [y.fiscal_year, y.period_end, y.revenue]), [
    [2024, "2024-12-31", 160],
    [2025, "2025-12-31", 200],
  ]);
  const { fiscal_year: _, period_end: __, filed, ...newest } = history!.years[1];
  assertEquals(filed, "2026-02-10");
  assertEquals(history!.years[0].filed, "2025-02-10");
  assertEquals(newest, {
    revenue: 200,
    gross_margin: 45,
    operating_margin: 12.5,
    net_income: 20,
    free_cash_flow: 20,
    cash: 45,
    // Not reported: a gap, not zero.
    debt: null,
    shares: 9,
    eps: 2.22,
    recounted_since: 0,
  });
  assertEquals(history!.years[0].free_cash_flow, -5);
});

Deno.test("history: nothing to read is null", () => {
  for (const empty of [null, {}, { facts: {} }, { facts: { "us-gaap": {} } }]) {
    assertEquals(historyFrom(empty), null);
  }
});

Deno.test("history: a year whose sales the company has counted anew since says so (DuPont, 2022)", () => {
  // Without the parts it split off in 2025, its report for 2025 gives 6,614 for 2023.
  const report = (y: number, filed: string) => ({
    accn: `0000000042-${y - 1999}-000001`,
    form: "10-K",
    filed,
    fy: y,
  });
  const [old, now] = [report(2024, "2025-02-14"), report(2025, "2026-02-17")];
  const history = historyFrom({
    cik: 42,
    entityName: "Two Parts Inc",
    facts: {
      "us-gaap": {
        Revenues: {
          units: {
            USD: [
              year(2022, 13017, old),
              year(2023, 12068, old),
              year(2024, 12386, old),
              year(2023, 6614, now),
              year(2024, 6719, now),
              year(2025, 6849, now),
            ],
          },
        },
      },
    },
  });
  assertEquals(history!.years.map((y) => [y.fiscal_year, y.revenue, y.recounted_since]), [
    [2022, 13017, 1],
    [2023, 6614, 0],
    [2024, 6719, 0],
    [2025, 6849, 0],
  ]);
});
