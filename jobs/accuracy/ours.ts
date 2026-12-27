// The figures Thesis shows for a company, made with Thesis's own code from the SEC company facts file.
import { mapAnnualFacts } from "../../supabase/functions/_lib/sec/fact_pack/companyfacts.ts";
import type { CompanyFactsJson } from "../../supabase/functions/_lib/sec/fact_pack/companyfacts.ts";
import { keyNumbersFrom } from "../../supabase/functions/_lib/sec/key_numbers.ts";
import { salesQuartersFrom } from "../../supabase/functions/_lib/sec/sales_quarters.ts";

export interface Ours {
  figure: string;
  end: string;
  // 12, or 3 for a quarter.
  months: number;
  value: number | null;
  // The SEC's name for the number. Empty: not kept.
  tag: string;
}

export const FIGURES = [
  "revenue",
  "gross_profit",
  "operating_income",
  "pretax_income",
  "income_tax",
  "net_income",
  "eps_diluted",
  "shares_diluted",
  "operating_cash_flow",
  "capex",
  "buybacks",
  "dividends",
  "stock_comp",
  "cash",
  "short_term_investments",
  "debt_total",
  "equity",
  "total_assets",
  "inventory",
  "receivables",
] as const;

export interface Company {
  currency: string;
  years: Ours[]; // the newest two years
  quarter: Ours[];
  // Each year where the company page and the Deep Dive disagree. Should stay empty.
  disagree: string[];
  // Every yearly figure, to compare the code before and after a change.
  all: Record<string, number | null>;
}

export function oursFrom(json: CompanyFactsJson): Company {
  const { annual, currency } = mapAnnualFacts(json);
  const key = keyNumbersFrom(json);
  const sales = salesQuartersFrom(json);
  const all: Company["all"] = {};
  for (const row of annual) {
    for (
      const figure of [
        ...FIGURES,
        "free_cash_flow",
        "shares_outstanding",
      ] as const
    ) {
      all[`${row.period_end} ${figure}`] = row[figure] ?? null;
    }
  }
  for (const [name, value] of Object.entries(key?.quarter ?? {})) {
    if (typeof value === "number") {
      all[`${key!.quarter!.period_end} quarter ${name}`] = value;
    }
  }
  for (const q of sales) all[`${q.end} quarter sales`] = q.sales;

  const years = annual.slice(-2).flatMap((row) =>
    FIGURES.map((figure) => ({
      figure,
      end: row.period_end,
      months: 12,
      value: row[figure] ?? null,
      tag: row.concepts?.[figure] ?? "",
    }))
  );
  const quarter: Ours[] = [];
  if (key?.quarter) {
    const { period_end: end, revenue, net_income } = key.quarter;
    quarter.push({
      figure: "revenue",
      end,
      months: 3,
      value: revenue,
      tag: "",
    });
    quarter.push({
      figure: "net_income",
      end,
      months: 3,
      value: net_income,
      tag: "",
    });
    const newest = sales[sales.length - 1];
    if (newest?.end === end) {
      quarter.push({
        figure: "revenue",
        end,
        months: 3,
        value: newest.sales,
        tag: `us-gaap:${newest.tag}`,
      });
    }
  }
  const disagree = (key?.years ?? []).flatMap((year) => {
    const row = annual.find((r) => r.period_end === year.period_end);
    return ([
      "revenue",
      "net_income",
      "operating_income",
      "free_cash_flow",
      "cash",
      "equity",
    ] as const)
      .filter((figure) => (row?.[figure] ?? null) !== year[figure])
      .map((figure) => `${year.period_end} ${figure}`);
  });
  return { currency, years, quarter, disagree, all };
}
