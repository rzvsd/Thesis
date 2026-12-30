// What the number check says about a Deep Dive (`report.fact_pack.check`), and the parts of the pack it looks at.
// Used by the Deep Dive run (Node), by the server and by jobs/accuracy (Deno).

export type FigureStatus =
  | "same" // as printed
  | "worked_out" // printed in parts that add up to it: a fourth quarter is the year minus nine months
  | "different" // the report prints another amount, or our own numbers contradict each other. Not shown.
  | "not_found" // no line that surely is this one
  | "missing"; // the report prints it and we do not have it

export interface CheckedFigure {
  // "2025-FY", "2026-Q2"
  period: string;
  field: string;
  status: FigureStatus;
  // For "different" and "missing" only.
  printed?: number;
  ours?: number;
  label?: string;
  // Which of our own checks failed, when it was not the report.
  why?: string;
}

export interface CheckedReport {
  accession: string;
  form: string;
  filed: string;
  period_end: string;
  url: string;
}

export interface PackCheck {
  version: 1;
  checked_at: string;
  // false: no report could be opened, only our own sums were checked.
  done: boolean;
  // Why not, or why a part of the reports is not there: "no_contact_address", "sec_refused", "no_pages", "out_of_time", "no_report", "failed".
  why?: string;
  reports: CheckedReport[];
  figures: CheckedFigure[];
  counts: { shown: number; checked: number; worked_out: number; left_out: number };
  // What the balance sheets print, taken over into the pack (DECISIONS D38). Absent in checks made before.
  balances?: PrintedBalance[];
}

export interface PrintedField {
  value: number;
  // The printed lines it is the sum of. None: the balance sheet has no such line.
  lines: string[];
}

export interface PrintedBalance {
  period: string;
  accession: string;
  cash?: PrintedField;
  short_term_investments?: PrintedField;
  debt_total?: PrintedField;
}

export interface PackRow {
  period_end: string;
  fiscal_year: number;
  accession?: string;
  form?: string;
  as_reported?: { eps_diluted?: number; shares_diluted?: number; shares_outstanding?: number };
  // Fields taken out because they differ from the report.
  left_out?: string[];
}

export interface PackQuarter extends PackRow {
  label: string;
  fiscal_quarter: number;
  period_start: string;
  filed: string;
  recounted_since?: number;
}

export interface Split {
  ratio: number;
  // The day of the first report that counts in the new shares.
  filed?: string;
}

export interface CheckablePack {
  cik: string;
  currency: string;
  annual: Array<PackRow & { filing_date?: string }>;
  quarters?: PackQuarter[];
  splits?: Split[];
  quarter_splits?: Split[];
  latest_filing: {
    accession: string;
    form: string;
    filing_date: string;
    period_end: string;
    period_label: string;
  } | null;
  check?: PackCheck;
  // Only there in packs from D24 on.
  customers?: unknown;
  // What an AI read in the reports, where that is switched on (DECISIONS D40).
  reading?: { review?: { objections: unknown[] } };
  reading_failed?: true;
}

export const YEAR_FIELDS = [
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
  "free_cash_flow",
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
  "shares_outstanding",
] as const;

export const QUARTER_FIELDS = [
  "revenue",
  "gross_profit",
  "operating_income",
  "net_income",
  "eps_diluted",
  "operating_cash_flow",
  "capex",
  "free_cash_flow",
  "cash",
  "short_term_investments",
  "debt_total",
  "shares_outstanding",
] as const;

export const valueOf = (row: object, field: string): number | undefined => {
  const value = (row as Record<string, unknown>)[field];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
};

export const yearLabel = (row: PackRow) => `${row.fiscal_year}-FY`;
