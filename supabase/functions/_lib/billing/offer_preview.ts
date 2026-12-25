// What the screen that sells a Deep Dive says about the company before it is paid: how many of the report's four tests
// fail, and three plain numbers. It counts with the report's own code (the same facts, the same tests), so the screen
// never promises something the report then does not show. Which test failed is left out: that is in the report.
import { derive } from "../reports/deep_dive_v2/derive.ts";
import { checkCounts } from "../reports/deep_dive_v2/story.ts";
import { cik10, type SecClient } from "../sec/client.ts";
import { type CompanyFactsJson, mapAnnualFacts } from "../sec/fact_pack/companyfacts.ts";
import { plainName } from "../today/company_words.ts";

export interface OfferPreview {
  ticker: string;
  company: string;
  // Of the four tests: how many fail, and how many the filings hold no numbers for.
  tests: { on: number; unknown: number };
  currency: string;
  // Newest full year. A number the company did not report is null.
  sales: number | null;
  // Net profit out of every 100 of sales.
  profit_per_100: number | null;
  // The oldest year on record, at most ten years back.
  sales_before: { years: number; value: number } | null;
}

export interface OfferPreviewDeps {
  company(ticker: string): Promise<{ name: string; cik?: string } | undefined>;
  sec: Pick<SecClient, "companyFacts">;
}

// undefined: nothing to say about this company. Throws SecError when the SEC cannot be read.
export async function offerPreview(d: OfferPreviewDeps, ticker: string): Promise<OfferPreview | undefined> {
  const known = await d.company(ticker);
  const cik = cik10(known?.cik);
  if (!known || !cik) return undefined;
  const facts = await d.sec.companyFacts(cik);
  return facts ? previewOf(ticker, known.name, facts as CompanyFactsJson) : undefined;
}

export function previewOf(ticker: string, name: string, facts: CompanyFactsJson): OfferPreview | undefined {
  const { annual, currency, splits } = mapAnnualFacts(facts);
  const d = derive(annual, splits);
  const newest = d.years.length - 1;
  if (newest < 0) return undefined;
  const counts = checkCounts(d);
  const sales = d.revenue[newest];
  const profit = d.netIncome[newest];
  const then = d.revenue.findIndex((v, i) => v !== null && d.years[newest] - d.years[i] <= 10);
  const years = then < 0 ? 0 : d.years[newest] - d.years[then];
  return {
    ticker,
    company: plainName(ticker, name),
    tests: { on: counts.bad, unknown: counts.none },
    currency,
    sales,
    profit_per_100: sales !== null && sales > 0 && profit !== null ? Math.round(profit / sales * 100) : null,
    sales_before: years > 0 ? { years, value: d.revenue[then]! } : null,
  };
}
