// The yearly figures behind Compare and the DCF tool, for any US company: up to eleven fiscal years with margins, cash,
// debt and shares. They are read with the Deep Dive's own code (fact_pack, derive.ts), so a company shows the same
// figures here as in its Deep Dive. A figure the company did not report is null, never a guess.
import { derive } from "../reports/deep_dive_v2/derive.ts";
import { type CompanyFactsJson, mapAnnualFacts } from "./fact_pack/companyfacts.ts";

export interface HistoryYear {
  fiscal_year: number;
  period_end: string;
  revenue: number | null;
  // Percent of revenue.
  gross_margin: number | null;
  operating_margin: number | null;
  net_income: number | null;
  free_cash_flow: number | null;
  // Cash and short-term investments.
  cash: number | null;
  debt: number | null;
  // On the latest basis: a stock split does not look like new shares.
  shares: number | null;
  eps: number | null;
}

export interface CompanyHistory {
  currency: string;
  years: HistoryYear[]; // oldest first
}

const PERCENT_DIGITS = 4;

export function historyFrom(companyFacts: unknown): CompanyHistory | null {
  if (!(companyFacts as Partial<CompanyFactsJson> | null)?.facts) return null;
  const { annual, currency, splits } = mapAnnualFacts(companyFacts as CompanyFactsJson);
  if (annual.length === 0) return null;
  const d = derive(annual, splits);
  const ends = new Map(annual.map((row) => [row.fiscal_year, row.period_end]));
  const percent = (value: number | null) => value === null ? null : Number(value.toFixed(PERCENT_DIGITS));
  return {
    currency,
    years: d.years.map((year, i) => ({
      fiscal_year: year,
      period_end: ends.get(year) ?? "",
      revenue: d.revenue[i],
      gross_margin: percent(d.grossMargin[i]),
      operating_margin: percent(d.opMargin[i]),
      net_income: d.netIncome[i],
      free_cash_flow: d.fcf[i],
      cash: d.cash[i],
      debt: d.debt[i],
      shares: d.shares[i],
      eps: d.eps[i],
    })),
  };
}
