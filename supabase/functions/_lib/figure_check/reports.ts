// Which reports a pack is checked against, and how their printed pages are fetched.
import { type Page, pageList, parsePage, type Statement, statementsIn } from "./page.ts";
import { filerOf } from "../sec/fact_pack/successors.ts";
import type { Pages } from "./find.ts";
import type { CheckablePack, CheckedReport } from "./types.ts";

// Gets a page of the SEC as text; throws when it cannot. Spacing the requests is its work.
export type Read = (url: string) => Promise<string>;

export interface Report extends CheckedReport {
  pages: Pages;
}

export type Wanted = Omit<CheckedReport, "url">;

// Ten reach the balance sheet of the tenth year: it is on the page of no later report.
export const MAX_REPORTS = 10;

// The SEC opens filed reports only to a caller that says who it is, with a contact address (SEC_USER_AGENT). The address
// that stands in for a missing one is nobody's.
export const hasContactAddress = (agent: string | undefined) =>
  /[^\s@<(]+@[^\s@]+\.[a-z]{2,}/i.test(agent ?? "") && !/@example\./i.test(agent ?? "");

const folder = (cik: string, accession: string) =>
  `https://www.sec.gov/Archives/edgar/data/${Number(filerOf(cik, accession))}/${
    accession.replaceAll("-", "")
  }`;

export async function loadReport(read: Read, cik: string, wanted: Wanted): Promise<Report> {
  const base = folder(cik, wanted.accession);
  const listed = statementsIn(pageList(await read(`${base}/FilingSummary.xml`)));
  const pages: Pages = {};
  await Promise.all(listed.map(async ({ file, name, on }) => {
    const page: Page | null = parsePage(await read(`${base}/${file}`), name);
    if (page) pages[on as Statement] = page;
  }));
  return { ...wanted, url: `${base}/${wanted.accession}-index.htm`, pages };
}

// Best first: the report the Deep Dive is about, the newest yearly one, the quarters of the last year, then every second
// yearly report back (each prints three years of sales and cash flow, and two balance sheets).
export function reportsFor(pack: CheckablePack): Wanted[] {
  const out: Wanted[] = [];
  const add = (one: Wanted | undefined) => {
    if (one?.accession && !out.some((seen) => seen.accession === one.accession)) out.push(one);
  };
  const latest = pack.latest_filing;
  if (latest) {
    add({
      accession: latest.accession,
      form: latest.form,
      filed: latest.filing_date,
      period_end: latest.period_end,
    });
  }
  const years = pack.annual.map((row) => ({
    accession: row.accession ?? "",
    form: row.form ?? "10-K",
    filed: row.filing_date ?? "",
    period_end: row.period_end,
  })).reverse();
  const quarters = (pack.quarters ?? []).map((row) => ({
    accession: row.accession ?? "",
    form: row.fiscal_quarter === 4 ? "10-K" : "10-Q",
    filed: row.filed,
    period_end: row.period_end,
  })).reverse();
  add(years[0]);
  quarters.slice(0, 4).forEach(add);
  years.filter((_, k) => k === 2 || k === 4).forEach(add);
  add(quarters[4]);
  years.filter((_, k) => k >= 6 && k % 2 === 0).forEach(add);
  return out.slice(0, MAX_REPORTS);
}
