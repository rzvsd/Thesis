// Recent filings of a company in plain words, from the SEC submissions file. The wording follows
// jobs/data/company_filings.py. No filing text is copied: only the form, its item numbers, the time and the link.

export interface CompanyFiling {
  accession: string;
  form: string;
  title: string;
  accepted_at: string;
  period_end: string | null;
  url: string;
}

// SEC Form 8-K item numbers.
const ITEMS: Record<string, string> = {
  "1.01": "a material agreement",
  "1.02": "the end of a material agreement",
  "1.03": "bankruptcy or receivership",
  "1.05": "a material cybersecurity incident",
  "2.01": "a completed acquisition or sale of assets",
  "2.02": "results of operations",
  "2.03": "a new financial obligation",
  "2.04": "an event that speeds up a financial obligation",
  "2.05": "exit or disposal costs",
  "2.06": "a material impairment",
  "3.01": "a delisting notice or listing-rule failure",
  "3.02": "unregistered sales of equity",
  "3.03": "a change to shareholder rights",
  "4.01": "a change of auditor",
  "4.02": "earlier financial statements that can no longer be relied on",
  "5.01": "a change in control",
  "5.02": "a director or officer change",
  "5.03": "a change to its articles or bylaws",
  "5.07": "shareholder vote results",
  "7.01": "a Regulation FD disclosure",
  "8.01": "other events",
};

const PERIODIC: Record<string, string> = {
  "10-K": "Yearly report (10-K)",
  "10-Q": "Quarterly report (10-Q)",
  "20-F": "Yearly report (20-F)",
  "40-F": "Yearly report (40-F)",
};
// A correction to a yearly or quarterly report. It can change the numbers, so it is listed and they are read again.
const AMENDED: Record<string, string> = {
  "10-K/A": "Corrected yearly report (10-K/A)",
  "10-Q/A": "Corrected quarterly report (10-Q/A)",
  "20-F/A": "Corrected yearly report (20-F/A)",
  "40-F/A": "Corrected yearly report (40-F/A)",
};
const MAX_FILINGS = 30;

export function isPeriodic(form: string): boolean {
  return form in PERIODIC;
}

// The key numbers may differ after this filing.
export function carriesNumbers(form: string): boolean {
  return isPeriodic(form) || form in AMENDED;
}

// 6-K is listed but never alerted: foreign companies file one for almost anything. Nor are corrections: most only add
// a missing part.
export function isAlertWorthy(filing: CompanyFiling): boolean {
  return isPeriodic(filing.form) || filing.form === "8-K";
}

export function filingTitle(form: string, items: string): string | undefined {
  if (PERIODIC[form] ?? AMENDED[form]) return PERIODIC[form] ?? AMENDED[form];
  if (form === "6-K") return "Report by a foreign company (6-K)";
  if (form !== "8-K" && form !== "8-K/A") return undefined;
  const labels = items.split(",").map((code) => ITEMS[code.trim()]).filter((label) => label !== undefined);
  const kind = form === "8-K/A" ? "Corrected company news (8-K/A)" : "Company news (8-K)";
  if (labels.length === 0) return kind;
  return `${kind}: ${labels.slice(0, 2).join(" and ")}${labels.length > 2 ? " and more" : ""}`;
}

interface Recent {
  [column: string]: unknown;
}

function cell(recent: Recent, name: string, index: number): string {
  const column = recent[name];
  const value = Array.isArray(column) ? column[index] : undefined;
  return typeof value === "string" ? value.trim() : "";
}

export function companyNameFrom(submissions: unknown): string | undefined {
  const name = (submissions as { name?: unknown } | null)?.name;
  return typeof name === "string" && name.trim() ? name.trim() : undefined;
}

export function filingsFrom(submissions: unknown, cik10: string): CompanyFiling[] {
  const recent = (submissions as { filings?: { recent?: Recent } } | null)?.filings?.recent;
  const accessions = recent?.accessionNumber;
  if (!recent || !Array.isArray(accessions)) return [];
  const out: CompanyFiling[] = [];
  for (let i = 0; i < accessions.length; i++) {
    const accession = cell(recent, "accessionNumber", i);
    const form = cell(recent, "form", i).toUpperCase();
    const title = filingTitle(form, cell(recent, "items", i));
    const accepted = Date.parse(cell(recent, "acceptanceDateTime", i) || cell(recent, "filingDate", i));
    if (!title || !/^\d{10}-\d{2}-\d{6}$/.test(accession) || !Number.isFinite(accepted)) continue;
    const folder = `https://www.sec.gov/Archives/edgar/data/${Number(cell(recent, "cik", i) || cik10)}/${
      accession.replaceAll("-", "")
    }`;
    const document = cell(recent, "primaryDocument", i);
    out.push({
      accession,
      form,
      title,
      accepted_at: new Date(accepted).toISOString(),
      period_end: cell(recent, "reportDate", i) || null,
      url: `${folder}/${document || `${accession}-index.htm`}`,
    });
  }
  return out.sort((a, b) => b.accepted_at.localeCompare(a.accepted_at)).slice(0, MAX_FILINGS);
}
