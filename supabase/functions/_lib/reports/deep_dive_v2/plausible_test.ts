import { assertEquals } from "jsr:@std/assert@1.0.13";
import type { AnnualFacts } from "./fact_pack.ts";
import { plausible } from "./plausible.ts";

const year = (fiscal_year: number, more: Partial<AnnualFacts>): AnnualFacts => ({
  fiscal_year,
  period_end: `${fiscal_year}-12-31`,
  revenue: 1e9,
  net_income: 1e8,
  ...more,
});
const only = (rows: AnnualFacts[], field: "shares_outstanding" | "eps_diluted" | "gross_profit") =>
  plausible(rows).map((row) => row[field] ?? null);

Deno.test("a share count in thousands or a handful of shares is left out, the others stay", () => {
  const rows = [
    year(2021, { shares_outstanding: 145_000 }),
    year(2022, { shares_outstanding: 146e6 }),
    year(2023, { shares_outstanding: 147e6 }),
    year(2024, { shares_outstanding: 1 }),
    year(2025, { shares_outstanding: 149e6 }),
  ];
  assertEquals(only(rows, "shares_outstanding"), [null, 146e6, 147e6, null, 149e6]);
});

Deno.test("a share count that the profit per share denies is left out", () => {
  // The year before cannot be checked, but counts the same.
  // Levi: one of its two classes only, 37 million shares beside a profit that is divided by 385 million.
  const rows = [
    year(2023, { shares_outstanding: 36e6 }),
    year(2024, { shares_outstanding: 37e6, net_income: 281e6, eps_diluted: 0.73 }),
    year(2025, { shares_outstanding: 390e6, net_income: 281e6, eps_diluted: 0.73 }),
  ];
  assertEquals(only(rows, "shares_outstanding"), [null, null, 390e6]);
});

Deno.test("a small profit with a loss per share, and a real split of the count, are left as they are", () => {
  const rows = [
    year(2024, { shares_outstanding: 200e6, net_income: 3e6, eps_diluted: -0.23 }),
    year(2025, { shares_outstanding: 800e6, net_income: 80e6, eps_diluted: 0.1 }),
  ];
  assertEquals(only(rows, "shares_outstanding"), [200e6, 800e6]);
});

Deno.test("a profit per share of a million dollars is left out", () => {
  const rows = [
    year(2019, { eps_diluted: -1_137_931, net_income: -92e6 }),
    year(2025, { eps_diluted: 0.4, net_income: 2e9 }),
  ];
  assertEquals(only(rows, "eps_diluted"), [null, 0.4]);
});

Deno.test("all of the sales as gross profit is left out beside years with a real cost", () => {
  const margins = (...parts: number[]) =>
    parts.map((part, i) => year(2020 + i, { gross_profit: part * 1e9 }));
  assertEquals(only(margins(0.97, 0.07, 0.08), "gross_profit"), [null, 0.07e9, 0.08e9]);
  assertEquals(only(margins(0.96, 0.97, 0.98), "gross_profit"), [0.96e9, 0.97e9, 0.98e9]);
  // Matador: an oil company, where only the oil it buys in is a cost of sales.
  assertEquals(plausible(margins(0.97, 0.94), "1311").map((row) => row.gross_profit ?? null), [null, null]);
  assertEquals(only(margins(0.4, 0.62, 0.71), "gross_profit"), [0.4e9, 0.62e9, 0.71e9]);
});

Deno.test("no rows and empty rows do no harm", () => {
  assertEquals(plausible([]), []);
  assertEquals(plausible([{ fiscal_year: 2025, period_end: "2025-12-31" }]).length, 1);
});

Deno.test("the count of the year a company went public stays: its average was far lower", () => {
  const rows = [year(2025, { shares_outstanding: 37.3e6, net_income: -70e6, eps_diluted: -111.91 })];
  assertEquals(only(rows, "shares_outstanding"), [37.3e6]);
});

Deno.test("a ship owner that spends nothing on ships has no free cash flow here, a software company does", () => {
  const rows = [
    year(2025, { total_assets: 1.6e9, capex: 1e5, operating_cash_flow: 2.8e8, free_cash_flow: 2.799e8 }),
  ];
  assertEquals(plausible(rows, "4412")[0].free_cash_flow, undefined);
  assertEquals(plausible(rows, "7372")[0].free_cash_flow, 2.799e8);
  assertEquals(plausible([{ ...rows[0], capex: 5e7 }], "4412")[0].free_cash_flow, 2.799e8);
});

Deno.test("no sales beside a profit from the business is a gap, no sales beside a loss is a young company", () => {
  const rows = [
    year(2024, { revenue: 0, operating_income: 1.2e8 }),
    year(2025, { revenue: 0, operating_income: -1e8 }),
  ];
  assertEquals(plausible(rows).map((row) => row.revenue ?? null), [null, 0]);
});
