// The years and quarters of a company that a Deep Dive can be made for (DECISIONS D21), from the figures Thesis keeps.
import { secClient } from "./client.ts";
import { type CompanyDeps, numbersRead, readCompany } from "./company.ts";
import { type CompanyFiling, isPeriodic } from "./filings.ts";
import type { CompanyHistory, QuarterHistory } from "./history.ts";
import { pgCompanySecStore } from "./store.ts";

export interface Period {
  period: string; // "2025-FY" or "2026-Q2", in the company's own fiscal year
  fiscal_year: number;
  fiscal_quarter: number | null;
  period_start: string | null;
  period_end: string;
  filed: string | null;
}

export interface PeriodList {
  // What a Deep Dive without a period is about, as far as the SEC's numbers go. null: there is none.
  newest: string | null;
  years: Period[]; // newest first
  quarters: Period[]; // newest first
}

export interface CompanyPeriods extends PeriodList {
  company: string;
  // The SEC, or only its numbers, could not be read just now: the lists are older, or empty because nothing was kept yet.
  stale: boolean;
}

// The SEC shows a report's own pages since about then. The numbers of an older one cannot be checked (D22), so there is
// no Deep Dive on it.
const PAGES_SINCE = "2011-01-01";
const YEARS = 6;
const QUARTERS = 8;
const MAX_AGE_MS = 6 * 3600_000;
const DAY = 86_400_000;
const YEAR_AND_REPORT_MS = 490 * DAY;

export function periodsFrom(
  history: CompanyHistory | null | undefined,
  quarterHistory: QuarterHistory | null | undefined,
): PeriodList {
  const hasFigures = (row: { revenue: number | null; net_income: number | null }) =>
    row.revenue !== null || row.net_income !== null;
  const years = (history?.years ?? []).filter((year) => year.filed && hasFigures(year));
  const firstFiled = years[0]?.filed ?? null;
  // The page needs one full year that was out by then.
  const quarters = (quarterHistory?.quarters ?? [])
    .filter((quarter) => hasFigures(quarter) && firstFiled !== null && firstFiled <= quarter.filed);
  const list: PeriodList = {
    newest: null,
    years: years.filter((year) => year.filed! >= PAGES_SINCE).slice(-YEARS).reverse().map((year) => {
      const before = history!.years[history!.years.indexOf(year) - 1]?.period_end;
      const length = before ? (Date.parse(year.period_end) - Date.parse(before)) / DAY : 0;
      return {
        period: `${year.fiscal_year}-FY`,
        fiscal_year: year.fiscal_year,
        fiscal_quarter: null,
        // Not known for the first year, nor after a change of the fiscal year.
        period_start: length >= 350 && length <= 380
          ? new Date(Date.parse(before!) + DAY).toISOString().slice(0, 10)
          : null,
        period_end: year.period_end,
        filed: year.filed,
      };
    }),
    quarters: quarters.filter((quarter) => quarter.filed >= PAGES_SINCE).slice(-QUARTERS).reverse().map((
      quarter,
    ) => ({
      period: quarter.period,
      fiscal_year: quarter.fiscal_year,
      fiscal_quarter: quarter.fiscal_quarter,
      period_start: quarter.period_start,
      period_end: quarter.period_end,
      filed: quarter.filed,
    })),
  };
  const [year, quarter] = [list.years[0], list.quarters[0]];
  // A yearly report is named after its year, not after its fourth quarter.
  list.newest = (quarter && (!year || quarter.period_end > year.period_end) ? quarter : year)?.period ?? null;
  return list;
}

// A newer yearly or quarterly report is out than the newest one listed: the SEC does not have its numbers yet.
export function isBehind(list: PeriodList, filings: CompanyFiling[]): boolean {
  const have = [list.years[0]?.period_end ?? "", list.quarters[0]?.period_end ?? ""].sort().at(-1)!;
  if (have === "") return false;
  // A foreign company sends so many 6-Ks that its yearly report leaves the kept list. It has four months for that report.
  if (!filings.some((f) => isPeriodic(f.form)) && filings.some((f) => f.form === "6-K")) {
    const newest = filings.map((f) => f.accepted_at).sort().at(-1)!;
    return Date.parse(newest) - Date.parse(have) > YEAR_AND_REPORT_MS;
  }
  return filings.some((f) =>
    isPeriodic(f.form) && f.period_end !== null &&
    // A period that ends after its report was filed is a slip.
    f.period_end <= f.accepted_at.slice(0, 10) &&
    Date.parse(f.period_end) - Date.parse(have) > 10 * DAY
  );
}

let pgDeps: CompanyDeps | undefined;

// undefined: not a company Thesis knows.
export async function companyPeriods(
  ticker: string,
  deps: CompanyDeps = pgDeps ??= { store: pgCompanySecStore, sec: secClient(), now: () => new Date() },
): Promise<CompanyPeriods | undefined> {
  const found = await readCompany(deps, ticker, MAX_AGE_MS, { withHistory: true });
  if (found.kind === "unknown") return undefined;
  return {
    company: found.name,
    stale: found.stale || (found.row !== undefined && !numbersRead(found.row)),
    ...periodsFrom(found.row?.history, found.row?.quarterHistory),
  };
}
