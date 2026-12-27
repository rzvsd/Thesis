// SAMPLE DATA, for tests only: four healthy years of a made-up company. Every test is met.
import type { AnnualFacts } from "../reports/deep_dive_v2/fact_pack.ts";

const SALES = [600, 800, 1000, 1600];

export function yearsLike(
  last: { inventory?: Array<number | undefined>; receivables?: Array<number | undefined> },
): AnnualFacts[] {
  return SALES.map((sales, i) => {
    const row: AnnualFacts = {
      fiscal_year: 2023 + i,
      period_end: `${2023 + i}-12-31`,
      revenue: sales,
      gross_profit: sales * 0.6,
      operating_income: sales * 0.3,
      net_income: sales * 0.2,
      operating_cash_flow: sales * 0.25,
      capex: sales * 0.05,
      free_cash_flow: sales * 0.2,
      cash: 100,
      debt_total: 50,
      shares_diluted: 100,
      eps_diluted: sales * 0.2 / 100,
    };
    for (const field of ["inventory", "receivables"] as const) {
      const value = last[field]?.[i - 2];
      if (value !== undefined) row[field] = value;
    }
    return row;
  });
}
