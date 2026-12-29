// Builds the Deep Dive fact pack for one ticker from SEC data (docs/deep-dive/SPEC.md section 7).
// Three requests: the ticker map, submissions and company facts. buildFactPack never throws: on any failure it
// logs and returns null, and the Deep Dive goes on without a pack.
import process from "node:process";
import { logInfo, logWarn } from "../logging.ts";
import { type AskedPeriod, factsUntil, filingsUntil, findPeriod, hasNewerReport, withYearsOf } from "./as-of.ts";
import { FactIndex, mapAnnualFacts, type AnnualMapping, type CompanyFactsJson } from "./companyfacts.ts";
import { mapQuarterFacts } from "./quarters.ts";
import { SEC_URLS, SecClient, SecHttpError, SecUnavailableError, type SecClientOptions } from "./sec-client.ts";
import {
  filingsWindow,
  latestPeriodicFiling,
  periodLabel,
  type RecentFiling,
  recentFilings,
  type SubmissionsJson
} from "./submissions.ts";
import { joinFacts, joinSubmissions, numberBefore } from "./successors.ts";
import { resolveCik } from "./ticker-cik.ts";
import type { AnnualFacts, FactPack, LatestFiling, QuarterFacts } from "./types.ts";
import type { Restated } from "../../../../supabase/functions/_lib/figure_check/check.ts";

export interface BuildFactPackDeps {
  client?: SecClient;
  clientOptions?: SecClientOptions;
  now?: () => Date;
  jobId?: string;
  /** "2024-FY" or "2025-Q2": the pack as it stood when that period's report was filed. Without one: the newest. */
  period?: string;
  /** Gets the SEC company facts the pack was built from, cut off like the pack itself. */
  onCompanyFacts?: (facts: CompanyFactsJson) => void;
  /** Gets the yearly figures that a later report gave anew, with that report, for the number check (figure_check). */
  onRestated?: (restated: Restated[]) => void;
  /** Gets the page of every report the SEC lists for the company, by the report's number. */
  onDocuments?: (documents: Map<string, string>) => void;
  /** Called when there is no pack because the SEC did not answer, and not because it has nothing on the company. */
  onSecDown?: () => void;
}

/** Data the pack does not fill yet, whatever the company (SPEC section 3). */
export const ALWAYS_MISSING = ["segments", "regions", "owners", "price_at_filing"];

/** The AnnualFacts fields the latest year is checked for. */
export const ANNUAL_FIELDS = [
  "revenue",
  "gross_profit",
  "operating_income",
  "pretax_income",
  "income_tax",
  "net_income",
  "eps_diluted",
  "operating_cash_flow",
  "capex",
  "free_cash_flow",
  "buybacks",
  "dividends",
  "stock_comp",
  "cash",
  "short_term_investments",
  "debt_total",
  "shares_outstanding",
  "shares_diluted",
  "equity",
  "total_assets"
] as const satisfies ReadonlyArray<keyof AnnualFacts>;

/** Nine quarters: two years, and the same quarter a year before the oldest one shown. */
const QUARTERS = 9;

const EMPTY_MAPPING: AnnualMapping = {
  taxonomy: null,
  currency: "USD",
  annual: [],
  restatements: [],
  unmapped: [],
  splits: [],
  droppedCurrencies: []
};

/** "4-for-1", "3-for-2", "1-for-10". */
export function splitRatioText(ratio: number): string {
  const forward = ratio >= 1 ? ratio : 1 / ratio;
  for (const base of [1, 2, 3, 4]) {
    const top = forward * base;
    if (Math.abs(top - Math.round(top)) < 1e-6) {
      return ratio >= 1 ? `${Math.round(top)}-for-${base}` : `${base}-for-${Math.round(top)}`;
    }
  }
  return `${forward}-for-1`;
}

function reason(error: unknown): string {
  if (error instanceof SecHttpError) return `sec_http_${error.status}`;
  return error instanceof Error ? error.message.slice(0, 200) : String(error).slice(0, 200);
}

/** A quarter's own report can carry a wrong year or quarter: its place in the fiscal year names it. */
function namedLike(latest: LatestFiling, quarters: QuarterFacts[]): LatestFiling {
  const quarter = quarters.find((entry) => entry.period_end === latest.period_end);
  if (!quarter || latest.fiscal_period === "FY" || quarter.fiscal_quarter === 4) return latest;
  const fiscalPeriod = `Q${quarter.fiscal_quarter}` as const;
  return {
    ...latest,
    fiscal_year: quarter.fiscal_year,
    fiscal_period: fiscalPeriod,
    period_label: periodLabel(quarter.fiscal_year, fiscalPeriod)
  };
}

const LATE_MS = 7 * 86_400_000;

/** Whether the newest report gives a Deep Dive nothing to lead with. FedEx moved its fiscal year, and its first report
 *  after that is on four months. And the SEC takes up a report's numbers within days, but for some companies never
 *  (Duke, the second and third quarter of 2026) or only its count of shares (Toyota's yearly report of 2026). */
function hasNoNumbers(
  latest: LatestFiling,
  facts: CompanyFactsJson,
  years: AnnualFacts[],
  quarters: QuarterFacts[],
  now: Date
): boolean {
  const isQuarter = latest.form.startsWith("10-Q");
  const row = (isQuarter ? quarters : years).find((entry) => entry.period_end === latest.period_end);
  if (row && (row.revenue !== undefined || row.net_income !== undefined)) return false;
  const isTakenUp = isQuarter && new FactIndex(facts).fiscalInfoForAccession(latest.accession) !== null;
  return isTakenUp || now.getTime() - Date.parse(latest.filing_date) > LATE_MS;
}

/** The newest period with numbers: a quarter after the last full year, or that year. */
function newestWithNumbers(lastYear: AnnualFacts, quarters: QuarterFacts[]): string {
  const quarter = quarters.filter((entry) => entry.revenue !== undefined || entry.net_income !== undefined).at(-1);
  const isLater = quarter && quarter.fiscal_quarter !== 4 && quarter.period_end > lastYear.period_end;
  return isLater ? quarter.label : `${lastYear.fiscal_year}-FY`;
}

/** The asked period's report as the pack's latest filing. */
function filingOf(asked: AskedPeriod, filings: RecentFiling[], cik10: string): LatestFiling {
  const { primaryDocument: _document, ...report } = filings.find((filing) => filing.accession === asked.accession) ?? {
    accession: asked.accession,
    url: SEC_URLS.archive(cik10, asked.accession)
  };
  void _document;
  return {
    ...report,
    form: asked.form,
    filing_date: asked.filed,
    period_end: asked.period_end,
    fiscal_year: asked.fiscal_year,
    fiscal_period: asked.fiscal_period,
    period_label: asked.label
  };
}

function restatedIn({ annual, restatements }: AnnualMapping): Restated[] {
  return restatements.flatMap(({ fiscal_year, field, accession, form, filed }) => {
    const end = annual.find((row) => row.fiscal_year === fiscal_year)?.period_end;
    return end ? [{ figure_end: end, field, accession, form, filed, period_end: "" }] : [];
  });
}

async function buildOrThrow(ticker: string, deps: BuildFactPackDeps): Promise<FactPack | null> {
  const client =
    deps.client ?? new SecClient({ userAgent: process.env.SEC_USER_AGENT, ...deps.clientOptions });
  const match = await resolveCik(client, ticker);
  if (!match) {
    logWarn("Fact pack skipped: ticker not in the SEC ticker map", { job_id: deps.jobId, ticker });
    return null;
  }

  const read = (cik: string) =>
    Promise.all([
      client.getJson<SubmissionsJson>(SEC_URLS.submissions(cik)),
      client.getJson<CompanyFactsJson>(SEC_URLS.companyFacts(cik)).catch((error: unknown) => {
        // A company with no XBRL filings yet (a recent IPO) has no company facts file.
        if (error instanceof SecHttpError && error.status === 404) return null;
        throw error;
      })
    ]);
  const before = numberBefore(match.cik);
  let [submissions, facts] = await read(match.cik);
  if (before) {
    const [olderSubmissions, olderFacts] = await read(before);
    submissions = joinSubmissions(submissions, olderSubmissions, match.cik);
    facts = joinFacts(facts, olderFacts);
  }

  let mapping = facts ? mapAnnualFacts(facts) : EMPTY_MAPPING;
  let filings = recentFilings(submissions, match.cik);
  deps.onDocuments?.(new Map(filings.flatMap(({ accession, url }) => (url ? [[accession, url] as const] : []))));
  let hasNews = true;
  let latest: LatestFiling | null = null;
  // The newest report, when that is another one than the Deep Dive is about.
  let newest: LatestFiling | null = null;
  let asOf: FactPack["as_of"];
  let quarters: ReturnType<typeof mapQuarterFacts> = { quarters: [], splitsSinceYear: [] };
  if (deps.period) {
    const asked = facts && findPeriod(facts, mapping, deps.period);
    if (!facts || !asked) {
      logWarn("Fact pack skipped: no report on this period", { job_id: deps.jobId, ticker, period: deps.period });
      return null;
    }
    asOf = { period: asked.label, filed: asked.filed, older: hasNewerReport(filings, asked) };
    facts = factsUntil(facts, asked.filed);
    mapping = withYearsOf(mapAnnualFacts(facts), mapping);
    const until = filingsUntil(filings, submissions, facts, match.cik, asked.filed);
    filings = until.filings;
    hasNews = until.whole;
    latest = filingOf(asked, filings, match.cik);
    quarters = mapQuarterFacts(facts, mapping, QUARTERS);
  } else {
    latest = latestPeriodicFiling(filings, facts ? new FactIndex(facts) : null, mapping.annual);
    if (facts) quarters = mapQuarterFacts(facts, mapping, QUARTERS);
    newest = latest = latest && namedLike(latest, quarters.quarters);
    const lastYear = mapping.annual[mapping.annual.length - 1];
    const now = (deps.now ?? (() => new Date()))();
    if (latest && facts && lastYear && hasNoNumbers(latest, facts, mapping.annual, quarters.quarters, now)) {
      const lead = findPeriod(facts, mapping, newestWithNumbers(lastYear, quarters.quarters));
      if (lead) latest = filingOf(lead, filings, match.cik);
    }
  }
  if (facts) deps.onCompanyFacts?.(facts);
  deps.onRestated?.(restatedIn(mapping));

  const missing = [...ALWAYS_MISSING];
  if (!facts) missing.push("xbrl_facts");
  else if (!mapping.taxonomy) missing.push("xbrl_mapping");
  if (mapping.taxonomy === "ifrs-full") missing.push("ifrs_mapping");
  if (mapping.annual.length === 0) missing.push("annual");
  if (mapping.droppedCurrencies.length > 0) missing.push("history_before_currency_change");
  if (!latest) missing.push("latest_filing");
  if (!hasNews) missing.push("company_news");
  const lastYear = mapping.annual[mapping.annual.length - 1];
  if (lastYear) {
    for (const field of ANNUAL_FIELDS) {
      if (lastYear[field] === undefined) missing.push(field);
    }
  }

  const sources: FactPack["sources"] = [
    { name: "SEC EDGAR company facts (XBRL)", url: SEC_URLS.companyFacts(match.cik) },
    ...(before ? [{ name: "The same, under the company's number before", url: SEC_URLS.companyFacts(before) }] : []),
    { name: "SEC EDGAR submissions", url: SEC_URLS.submissions(match.cik) }
  ];
  if (latest?.url) sources.push({ name: `${latest.form} filed ${latest.filing_date}`, url: latest.url });
  for (const change of mapping.restatements) {
    sources.push({
      name: `FY${change.fiscal_year} ${change.field} restated in ${change.form} filed ${change.filed}`,
      url: SEC_URLS.archive(match.cik, change.accession)
    });
  }
  for (const split of mapping.splits) {
    sources.push({
      name: `${splitRatioText(split.ratio)} stock split from FY${split.effective_fiscal_year}${
        split.filed ? `, shown in the filing of ${split.filed}` : ""
      }; earlier per-share values and share counts adjusted`,
      url: split.accession ? SEC_URLS.archive(match.cik, split.accession) : SEC_URLS.companyFacts(match.cik)
    });
  }

  const pack: FactPack = {
    version: 1,
    source: "sec_companyfacts",
    ticker: ticker.trim().toUpperCase(),
    cik: match.cik,
    entity_name: facts?.entityName || submissions.name || match.title,
    currency: mapping.currency,
    ...(submissions.fiscalYearEnd ? { fiscal_year_end: submissions.fiscalYearEnd } : {}),
    ...(submissions.sic ? { sic: String(submissions.sic) } : {}),
    ...(submissions.sicDescription ? { sic_description: submissions.sicDescription } : {}),
    ...(submissions.stateOfIncorporation ? { state_of_incorporation: submissions.stateOfIncorporation } : {}),
    retrieved_at: (deps.now ?? (() => new Date()))().toISOString(),
    latest_filing: latest,
    annual: mapping.annual,
    ...(mapping.splits.length > 0 ? { splits: mapping.splits } : {}),
    ...(asOf ? { as_of: asOf } : {}),
    ...(newest && latest && newest.accession !== latest.accession
      ? {
          newer_report: { form: newest.form, filing_date: newest.filing_date, period_end: newest.period_end }
        }
      : {}),
    ...(quarters.quarters.length > 0 ? { quarters: quarters.quarters } : {}),
    ...(quarters.splitsSinceYear.length > 0 ? { quarter_splits: quarters.splitsSinceYear } : {}),
    filings: filingsWindow(filings, latest, newest ?? latest),
    price_at_filing: null,
    missing,
    sources
  };

  logInfo("Fact pack built", {
    job_id: deps.jobId,
    ticker: pack.ticker,
    cik: pack.cik,
    years: pack.annual.length,
    quarters: pack.quarters?.length ?? 0,
    latest_period: latest?.period_label,
    restatements: mapping.restatements.length,
    splits: mapping.splits.length,
    sec_requests: client.requestCount
  });
  return pack;
}

/** The fact pack for a ticker, or null when SEC has nothing usable or a request failed. Never throws. */
export async function buildFactPack(ticker: string, deps: BuildFactPackDeps = {}): Promise<FactPack | null> {
  try {
    if (typeof ticker !== "string" || ticker.trim().length === 0) return null;
    return await buildOrThrow(ticker, deps);
  } catch (error) {
    logWarn("Fact pack build failed", { job_id: deps.jobId, ticker, reason: reason(error) });
    if (error instanceof SecUnavailableError || (error instanceof SecHttpError && error.status !== 404)) {
      deps.onSecDown?.();
    }
    return null;
  }
}
