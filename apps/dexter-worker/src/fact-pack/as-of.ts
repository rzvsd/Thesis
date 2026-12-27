// A Deep Dive on one period (DECISIONS D21): finds the report that first gave the period, and cuts the SEC files off at
// the day it was filed, so the builder sees only what the company had published by then.
import { type AnnualMapping, type CompanyFactsJson, days, type XbrlFact } from "./companyfacts.ts";
import { fiscalQuarters, reportsIndex } from "./quarters.ts";
import { SEC_URLS } from "./sec-client.ts";
import type { RecentFiling, SubmissionsJson } from "./submissions.ts";

const PERIOD = /^(\d{4})-(FY|Q[1-4])$/;
const PERIODIC = /^(10-K|10-Q|20-F|40-F)$/;

export interface AskedPeriod {
  label: string;
  fiscal_year: number;
  fiscal_period: "FY" | "Q1" | "Q2" | "Q3";
  period_end: string;
  filed: string;
  accession: string;
  form: string;
}

/** The period with its report, or null: not a period of this company, or not in the SEC's files yet. */
export function findPeriod(json: CompanyFactsJson, mapping: AnnualMapping, label: string): AskedPeriod | null {
  const [, year, part] = PERIOD.exec(label) ?? [];
  if (!year || !part) return null;
  if (part === "FY") {
    const k = mapping.annual.findIndex((row) => row.fiscal_year === Number(year));
    const row = mapping.annual[k];
    // A year known only from a later year's report has no report of its own.
    if (!row?.accession || !row.filing_date || mapping.annual[k + 1]?.accession === row.accession) return null;
    return {
      label,
      fiscal_year: row.fiscal_year,
      fiscal_period: "FY",
      period_end: row.period_end,
      filed: row.filing_date,
      accession: row.accession,
      form: row.form ?? "10-K"
    };
  }
  const quarter = fiscalQuarters(reportsIndex(json), mapping).find((entry) => entry.label === label);
  if (!quarter) return null;
  return {
    label,
    fiscal_year: quarter.fiscal_year,
    fiscal_period: quarter.fiscal_quarter === 4 ? "FY" : (part as "Q1" | "Q2" | "Q3"),
    period_end: quarter.period_end,
    filed: quarter.filed,
    accession: quarter.accession,
    form: quarter.form
  };
}

/** The company facts as they stood at the end of that day. */
export function factsUntil(json: CompanyFactsJson, day: string): CompanyFactsJson {
  const facts: CompanyFactsJson["facts"] = {};
  for (const [taxonomy, concepts] of Object.entries(json.facts)) {
    const kept: CompanyFactsJson["facts"][string] = {};
    for (const [name, concept] of Object.entries(concepts)) {
      const units: Record<string, XbrlFact[]> = {};
      for (const [unit, list] of Object.entries(concept?.units ?? {})) {
        const until = Array.isArray(list) ? list.filter((fact) => fact?.filed <= day) : [];
        if (until.length > 0) units[unit] = until;
      }
      if (Object.keys(units).length > 0) kept[name] = { ...concept, units };
    }
    facts[taxonomy] = kept;
  }
  return { ...json, facts };
}

/** With fewer years to count from, the cut file can name a fiscal year one off: the names of the whole file hold. */
export function withYearsOf(cut: AnnualMapping, whole: AnnualMapping): AnnualMapping {
  const named = new Map(whole.annual.map((row) => [row.period_end, row.fiscal_year]));
  const shared = [...cut.annual].reverse().find((row) => named.has(row.period_end));
  const off = shared ? named.get(shared.period_end)! - shared.fiscal_year : 0;
  if (off === 0) return cut;
  return {
    ...cut,
    annual: cut.annual.map((row) => ({ ...row, fiscal_year: row.fiscal_year + off })),
    restatements: cut.restatements.map((change) => ({ ...change, fiscal_year: change.fiscal_year + off })),
    splits: cut.splits.map((split) => ({ ...split, effective_fiscal_year: split.effective_fiscal_year + off }))
  };
}

/** The yearly and quarterly reports behind the facts, for days the list of recent filings no longer reaches. */
function filingsOfFacts(json: CompanyFactsJson, cik10: string): RecentFiling[] {
  const reports = new Map<string, RecentFiling>();
  for (const concept of Object.values(json.facts["us-gaap"] ?? json.facts["ifrs-full"] ?? {})) {
    for (const fact of Object.values(concept.units).flat()) {
      if (!fact.start || fact.end > fact.filed || !/^(10-K|10-Q|20-F|40-F)(\/A)?$/.test(fact.form)) continue;
      const seen = reports.get(fact.accn);
      if (seen && seen.period_end! >= fact.end) continue;
      reports.set(fact.accn, {
        form: fact.form,
        filing_date: fact.filed,
        period_end: fact.end,
        accession: fact.accn,
        url: SEC_URLS.archive(cik10, fact.accn)
      });
    }
  }
  return [...reports.values()];
}

/** The filings up to that day, newest first. `whole` is false when the company news (8-K) of the year before it is no
 *  longer in the list. */
export function filingsUntil(
  filings: RecentFiling[],
  submissions: SubmissionsJson,
  cut: CompanyFactsJson,
  cik10: string,
  day: string
): { filings: RecentFiling[]; whole: boolean } {
  const until = filings.filter((filing) => filing.filing_date <= day);
  const oldest = (submissions.filings?.recent?.filingDate ?? []).reduce((min, date) => (date < min ? date : min), "9999");
  // A company with no older pages is there in full, however young it is.
  const whole = (submissions.filings?.files ?? []).length === 0 || days(oldest, day) >= 365;
  if (whole) return { filings: until, whole };
  const known = new Set(until.map((filing) => filing.accession));
  const more = filingsOfFacts(cut, cik10).filter((filing) => !known.has(filing.accession));
  return {
    filings: [...until, ...more].sort((a, b) =>
      a.filing_date < b.filing_date ? 1 : a.filing_date > b.filing_date ? -1 : 0
    ),
    whole
  };
}

/** Has the company published a yearly or quarterly report on a later period since? */
export function hasNewerReport(filings: RecentFiling[], asked: AskedPeriod): boolean {
  return filings.some(
    (filing) =>
      PERIODIC.test(filing.form) &&
      filing.filing_date > asked.filed &&
      (!filing.period_end || days(asked.period_end, filing.period_end) > 20)
  );
}
