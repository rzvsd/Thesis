// The yearly and quarterly figures behind Compare, the DCF tool and the list of periods, for any US company: up to eleven
// fiscal years and twelve quarters with margins, cash, debt and shares. They are read with the Deep Dive's own code (fact_pack, derive.ts), so a company shows the same
// figures here as in its Deep Dive. A figure the company did not report is null, never a guess.
import { derive } from "../reports/deep_dive_v2/derive.ts";
import { onNewestBasis } from "./fact_pack/splits.ts";
import { quartersOf, splitSinceYear, yearsOf } from "./key_numbers.ts";

interface Figures {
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

export interface HistoryYear extends Figures {
  fiscal_year: number;
  period_end: string;
  // The day of the year's own report. null: the year is only known from a later report.
  filed: string | null;
  // How many times the company has counted its sales anew since, for example without a part it split off. Growth between
  // two years, or two quarters, is only real when this is the same for both.
  recounted_since: number;
}

export interface HistoryQuarter extends Figures {
  // "2026-Q2", in the company's own fiscal year.
  period: string;
  fiscal_year: number;
  fiscal_quarter: number;
  period_start: string;
  period_end: string;
  filed: string;
  recounted_since: number;
}

export interface CompanyHistory {
  currency: string;
  // Only when the share was split since the newest yearly report: new shares for one old share. `shares` and `eps` of the
  // years are already on the new count.
  split_since_year?: number;
  years: HistoryYear[]; // oldest first
}

export interface QuarterHistory {
  currency: string;
  quarters: HistoryQuarter[]; // oldest first
}

const PERCENT_DIGITS = 4;

const percent = (value: number | null) => value === null ? null : Number(value.toFixed(PERCENT_DIGITS));

export function historyFrom(companyFacts: unknown): CompanyHistory | null {
  const mapping = yearsOf(companyFacts);
  if (!mapping) return null;
  const { annual, currency, splits } = mapping;
  const split = splitSinceYear(companyFacts);
  const d = derive(onNewestBasis(annual, quartersOf(companyFacts).splitsSinceYear), splits);
  const rows = new Map(annual.map((row, i) => [row.fiscal_year, {
    end: row.period_end,
    // The same report gives the year after too: it is not this year's own.
    filed: annual[i + 1]?.accession === row.accession ? null : row.filing_date ?? null,
    recounts: row.recounted_since ?? 0,
  }]));
  return {
    currency,
    ...(split === 1 ? {} : { split_since_year: split }),
    years: d.years.map((year, i) => ({
      fiscal_year: year,
      period_end: rows.get(year)?.end ?? "",
      filed: rows.get(year)?.filed ?? null,
      recounted_since: rows.get(year)?.recounts ?? 0,
      revenue: d.revenue[i],
      gross_margin: percent(d.grossMargin[i]),
      operating_margin: percent(d.opMargin[i]),
      net_income: d.netIncome[i],
      free_cash_flow: d.fcf[i],
      cash: d.cash[i],
      debt: d.debt[i],
      shares: d.shares[i],
      // Counted anew after a split, it can come out as 4.696000000000001.
      eps: d.eps[i] === null ? null : Number(d.eps[i].toFixed(4)),
    })),
  };
}

// null: the company gives no quarters (most foreign ones).
export function quarterHistoryFrom(companyFacts: unknown): QuarterHistory | null {
  const mapping = yearsOf(companyFacts);
  if (!mapping) return null;
  const { quarters } = quartersOf(companyFacts);
  if (quarters.length === 0) return null;
  const ofSales = (part: number | undefined, sales: number | undefined) =>
    percent(part !== undefined && sales !== undefined && sales > 0 ? (part / sales) * 100 : null);
  return {
    currency: mapping.currency,
    quarters: quarters.map((q) => ({
      period: q.label,
      fiscal_year: q.fiscal_year,
      fiscal_quarter: q.fiscal_quarter,
      period_start: q.period_start,
      period_end: q.period_end,
      filed: q.filed,
      recounted_since: q.recounted_since ?? 0,
      revenue: q.revenue ?? null,
      gross_margin: ofSales(q.gross_profit, q.revenue),
      operating_margin: ofSales(q.operating_income, q.revenue),
      net_income: q.net_income ?? null,
      free_cash_flow: q.free_cash_flow ?? null,
      cash: q.cash === undefined ? null : q.cash + (q.short_term_investments ?? 0),
      debt: q.debt_total ?? null,
      shares: q.shares_outstanding ?? null,
      eps: q.eps_diluted ?? null,
    })),
  };
}
