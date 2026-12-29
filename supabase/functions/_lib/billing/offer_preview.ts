// What the screen that sells a Deep Dive says about the company before it is paid: how many of the report's four tests
// fail, three plain numbers, and which questions the report answers. It counts with the report's own code (the same facts,
// the same tests), so the screen never promises something the report then does not show. It never names the light that is
// on: that is in the report (DECISIONS D9, D24).
import { caseAgainst, type QuestionKey, questionsOf } from "../before_buy/argument.ts";
import { derive } from "../reports/deep_dive_v2/derive.ts";
import type { BuilderKind } from "../reports/deep_dive_v2/judge.ts";
import { checkCounts } from "../reports/deep_dive_v2/story.ts";
import { cik10, type SecClient } from "../sec/client.ts";
import { type CompanyFactsJson, mapAnnualFacts } from "../sec/fact_pack/companyfacts.ts";
import type { FinancialKind } from "../sec/financial.ts";
import { plainName } from "../today/company_words.ts";

export interface OfferPreview {
  ticker: string;
  company: string;
  // What was asked for, or null. For a quarter the numbers are still those of a full year: the newest one the company
  // had reported by then. fiscal_year says which.
  period: string | null;
  fiscal_year: number;
  // Of the four tests: how many fail, and how many the filings hold no numbers for.
  tests: { on: number; unknown: number };
  // What the report answers from these numbers.
  questions: QuestionKey[];
  currency: string;
  // That full year. A number the company did not report is null.
  sales: number | null;
  // Net profit out of every 100 of sales.
  profit_per_100: number | null;
  // The oldest year on record that was counted the same way, at most ten years back.
  sales_before: { years: number; value: number } | null;
}

export interface OfferPreviewDeps {
  company(ticker: string): Promise<{ name: string; cik?: string } | undefined>;
  sec: Pick<SecClient, "companyFacts">;
  // A bank or the like: the test on cash is not used for it (D34).
  kind?(ticker: string): Promise<FinancialKind | null>;
  // A power company or a landlord: the same, and for a landlord the one on shares too (D40).
  builder?(ticker: string): Promise<BuilderKind | null>;
}

// undefined: nothing to say about this company. Throws SecError when the SEC cannot be read.
export async function offerPreview(
  d: OfferPreviewDeps,
  ticker: string,
  period?: string,
): Promise<OfferPreview | undefined> {
  const known = await d.company(ticker);
  const cik = cik10(known?.cik);
  if (!known || !cik) return undefined;
  const facts = await d.sec.companyFacts(cik);
  return facts
    ? previewOf(
      ticker,
      known.name,
      facts as CompanyFactsJson,
      period,
      await d.kind?.(ticker),
      await d.builder?.(ticker),
    )
    : undefined;
}

// The company's numbers as they stood when it reported that year, as in the Deep Dive itself (DECISIONS D21).
function factsAt(facts: CompanyFactsJson, period: string): CompanyFactsJson | undefined {
  const [year, part] = period.split("-");
  const fiscalYear = Number(year) - (part === "FY" || part === "Q4" ? 0 : 1);
  const { annual } = mapAnnualFacts(facts);
  const row = annual.find((r) => r.fiscal_year === fiscalYear);
  if (row && row === annual.at(-1)) return facts;
  const day = row?.filing_date;
  if (!day) return undefined;
  const cut = structuredClone(facts);
  for (const concepts of Object.values(cut.facts ?? {})) {
    for (const concept of Object.values(concepts ?? {})) {
      for (const [unit, list] of Object.entries(concept.units ?? {})) {
        concept.units![unit] = list.filter((fact) => fact.filed <= day);
      }
    }
  }
  return cut;
}

export function previewOf(
  ticker: string,
  name: string,
  all: CompanyFactsJson,
  period?: string,
  kind: FinancialKind | null = null,
  builder: BuilderKind | null = null,
): OfferPreview | undefined {
  const facts = period ? factsAt(all, period) : all;
  if (!facts) return undefined;
  const { annual, currency, splits } = mapAnnualFacts(facts);
  const d = derive(annual, splits, kind, { builder });
  const newest = d.years.length - 1;
  if (newest < 0) return undefined;
  const counts = checkCounts(d);
  const sales = d.revenue[newest];
  const profit = d.netIncome[newest];
  // Only years that were counted like the newest one: the report calls nothing else growth.
  const before = d.alike.revenue;
  const then = before.findIndex((v, i) => v !== null && d.years[newest] - d.years[i] <= 10);
  const years = then < 0 ? 0 : d.years[newest] - d.years[then];
  return {
    ticker,
    company: plainName(ticker, name),
    period: period ?? null,
    fiscal_year: d.years[newest],
    tests: { on: counts.bad, unknown: counts.none },
    questions: questionsOf(d, caseAgainst(d, null)),
    currency,
    sales,
    profit_per_100: sales !== null && sales > 0 && profit !== null ? Math.round(profit / sales * 100) : null,
    sales_before: years > 0 ? { years, value: before[then]! } : null,
  };
}
